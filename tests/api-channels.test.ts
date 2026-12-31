import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { toInvoiceResponse } from '../src/invoice-response';
import { invoiceVerificationUrl } from '../src/ksef-qr';
import { SqliteStore } from '../src/store';
import { SandboxAccessPoint, type AccessPointProvider, type OutboundDocument } from '../src/transport';
import { domestic, poland, romania } from './fixtures';

/** Records what it was given and answers like a clearance platform. */
class FakeClearance implements AccessPointProvider {
  sent: OutboundDocument[] = [];
  constructor(readonly name: string) {}
  async send(doc: OutboundDocument) {
    this.sent.push(doc);
    return { transportId: `${this.name}-1`, status: 'queued' as const };
  }
  async status(transportId: string) {
    return { transportId, status: 'delivered' as const, detail: `${this.name} accepted` };
  }
}

const post = (app: ReturnType<typeof createApp>, path: string, body: unknown) =>
  app.request(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

describe('API: clearance channels', () => {
  const anaf = new FakeClearance('anaf');
  const ksef = new FakeClearance('ksef');
  const app = createApp({ transport: new SandboxAccessPoint(50), clearance: { anaf, ksef }, log: () => {} });

  it('sends CIUS-RO invoices to ANAF by default and tracks their status there', async () => {
    const res = await post(app, '/v1/invoices/send', romania);
    expect(res.status).toBe(202);
    const r: any = await res.json();
    expect(r).toMatchObject({ channel: 'anaf', status: 'queued' });
    expect(anaf.sent[0].xml).toContain('CIUS-RO:1.0.1');
    const st: any = await (await app.request(`/v1/invoices/${r.id}`)).json();
    expect(st).toMatchObject({ channel: 'anaf', status: 'delivered' });
    expect(st.history.at(-1).detail).toBe('anaf accepted');
  });

  it('checks an invoice for Poland before it is written', async () => {
    const good: any = await (await post(app, '/v1/invoices/validate?format=ksef', poland)).json();
    expect([good.valid, !!good.totals.payable]).toEqual([true, true]);
    const wrong = { ...poland, seller: { ...poland.seller, vatId: 'PL5260250275' } };
    const bad: any = await (await post(app, '/v1/invoices/validate?format=ksef', wrong)).json();
    expect(bad.valid).toBe(false);
    expect(bad.errors.map((e: any) => e.path)).toContain('seller.vatId');
  });

  it('sends FA(3) to KSeF with ?channel=ksef, after the Polish checks', async () => {
    const res = await post(app, '/v1/invoices/send?channel=ksef', poland);
    expect(res.status).toBe(202);
    expect(ksef.sent[0].xml).toContain('<KodFormularza kodSystemowy="FA (3)" wersjaSchemy="1-0E">FA</KodFormularza>');
    const bad: any = await (await post(app, '/v1/invoices/send?channel=ksef', { ...poland, seller: { ...poland.seller, vatId: 'PL5260250275' } })).json();
    expect(bad.errors.map((e: any) => e.rule)).toContain('KSEF-NIP');
  });

  it('generates FA(3) on its own', async () => {
    const res = await post(app, '/v1/invoices/ksef', poland);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('<P_2>FV/2026/10/0042</P_2>');
  });

  it('returns the KSeF verification QR (KOD I) with the FA(3) XML', async () => {
    const r: any = await (await post(app, '/v1/invoices/ksef?format=json', poland)).json();
    expect(r.verification.url).toBe(invoiceVerificationUrl({ env: 'test', sellerNip: '5260250274', issueDate: '2026-10-14', xml: r.xml }));
    expect(r.verification.label).toBe('OFFLINE');
    expect(r.verification.svg).toContain('>OFFLINE</text>');
  });

  it('serves the QR of a sent invoice, captioned with its KSeF number once assigned', async () => {
    const numbered = new (class extends FakeClearance {
      override async status(transportId: string) {
        return { transportId, status: 'delivered' as const, detail: 'KSeF number 5260250274-20261014-0100A0B1C2D3-4E' };
      }
    })('ksef');
    const prodApp = createApp({ transport: new SandboxAccessPoint(50), clearance: { ksef: numbered }, ksefEnv: 'prod', log: () => {} });
    const sent: any = await (await post(prodApp, '/v1/invoices/send?channel=ksef', poland)).json();
    const before: any = await (await prodApp.request(`/v1/invoices/${sent.id}/ksef-qr?format=json`)).json();
    expect(before.label).toBe('OFFLINE');
    expect(before.url).toBe(invoiceVerificationUrl({ env: 'prod', sellerNip: '5260250274', issueDate: '2026-10-14', xml: numbered.sent[0].xml }));
    await prodApp.request(`/v1/invoices/${sent.id}`); // refreshes the status from KSeF
    const after = await prodApp.request(`/v1/invoices/${sent.id}/ksef-qr`);
    expect(after.headers.get('content-type')).toBe('image/svg+xml');
    expect(await after.text()).toContain('>5260250274-20261014-0100A0B1C2D3-4E</text>');
    const peppol: any = await (await post(app, '/v1/invoices/send', domestic)).json();
    expect((await app.request(`/v1/invoices/${peppol.id}/ksef-qr`)).status).toBe(409);
  });

  it('keeps Peppol as the default and explains unconfigured channels', async () => {
    expect(((await (await post(app, '/v1/invoices/send', domestic)).json()) as any).channel).toBe('peppol');
    const bare = createApp({ transport: new SandboxAccessPoint(50), log: () => {} });
    const res = await post(bare, '/v1/invoices/send', romania);
    expect(res.status).toBe(501);
    expect((await post(app, '/v1/invoices/send?channel=fax', domestic)).status).toBe(400);
    expect((await post(app, '/v1/invoices/send?channel=anaf', domestic)).status).toBe(422);
  });
});

describe('SQLite store migration', () => {
  it('adds the channel column to databases created before it existed', () => {
    const path = join(mkdtempSync(join(tmpdir(), 'einv-')), 'old.db');
    const old = new DatabaseSync(path);
    old.exec(`CREATE TABLE invoices (id TEXT PRIMARY KEY, number TEXT NOT NULL, document_type TEXT NOT NULL, sender TEXT NOT NULL, receiver TEXT NOT NULL,
      created_at TEXT NOT NULL, transport_id TEXT NOT NULL, status TEXT NOT NULL, xml TEXT NOT NULL, idempotency_key TEXT UNIQUE);
      INSERT INTO invoices VALUES ('a', 'INV-1', 'invoice', 's', 'r', '2026-01-01T00:00:00Z', 't', 'delivered', '<x/>', NULL);`);
    old.close();
    const store = new SqliteStore(path);
    expect(store.get('a')).toMatchObject({ number: 'INV-1', channel: 'peppol' });
    store.save({
      id: 'b',
      number: 'RO-1',
      documentType: 'invoice',
      sender: 's',
      receiver: 'r',
      createdAt: '2026-10-14T00:00:00Z',
      transportId: '3828',
      status: 'queued',
      history: [],
      xml: '<x/>',
      channel: 'anaf',
    });
    expect(store.get('b')!.channel).toBe('anaf');
    store.close();
  });
});

describe('API: Peppol Invoice Response', () => {
  const store = new SqliteStore(join(mkdtempSync(join(tmpdir(), 'einv-')), 'ir.db'));
  const app = createApp({ transport: new SandboxAccessPoint(50), store, log: () => {} });
  const response = (code: string, extra: Record<string, unknown> = {}) => ({
    id: `IR-${code}`,
    issueDate: '2026-10-16',
    sender: { endpoint: domestic.buyer.endpoint, name: domestic.buyer.name },
    receiver: { endpoint: domestic.seller.endpoint, name: domestic.seller.name },
    code,
    invoice: { id: domestic.number, issueDate: domestic.issueDate },
    ...extra,
  });

  it('generates T111 XML and enforces the T111 rules', async () => {
    const ok = await post(app, '/v1/invoice-responses', response('AP'));
    expect(ok.status).toBe(200);
    expect(await ok.text()).toContain('<cbc:ResponseCode>AP</cbc:ResponseCode>');
    const bad: any = await (await post(app, '/v1/invoice-responses', response('RE'))).json();
    expect(bad.errors.map((e: any) => e.rule)).toEqual(['PEPPOL-T111-R001']);
  });

  it("records a buyer's response on the invoice it answers", async () => {
    const sent: any = await (await post(app, '/v1/invoices/send', domestic)).json();
    const xml = (await (
      await post(app, '/v1/invoice-responses', response('UQ', { clarifications: [{ type: 'reason', code: 'REF', text: 'PO missing' }] }))
    ).text()) as string;
    const r: any = await (await app.request('/v1/inbound/invoice-response', { method: 'POST', body: xml })).json();
    expect(r).toMatchObject({ valid: true, invoiceId: sent.id, response: { code: 'UQ' } });
    const ap = (await (await post(app, '/v1/invoice-responses', response('AP'))).text()) as string;
    await app.request('/v1/inbound/invoice-response', { method: 'POST', body: ap });
    const inv: any = await (await app.request(`/v1/invoices/${sent.id}`)).json();
    expect(inv.businessStatus).toEqual({ code: 'AP', meaning: 'Accepted: approved for payment' });
    expect(inv.history.map((h: any) => h.detail)).toContain(
      'Invoice Response UQ (Under query: processing is on hold until the seller answers): REF References incorrect — PO missing',
    );
  });

  it('does not attach responses from other parties, and refuses other documents', async () => {
    const stranger = toInvoiceResponse({
      ...(response('AP') as any),
      id: 'IR-X',
      sender: { endpoint: { scheme: '0106', id: '12345678' }, name: 'Someone else' },
    });
    expect(((await (await app.request('/v1/inbound/invoice-response', { method: 'POST', body: stranger })).json()) as any).invoiceId).toBeNull();
    expect((await app.request('/v1/inbound/invoice-response', { method: 'POST', body: '<Invoice/>' })).status).toBe(400);
  });
});
