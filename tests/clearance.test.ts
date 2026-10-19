import { createDecipheriv, createHash, privateDecrypt, constants, X509Certificate } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AnafEFactura, KsefClient } from '../src/clearance';
import { toFa3 } from '../src/ksef';
import { toUbl } from '../src/ubl';
import { fa3Xsd } from './conformance';
import { poland, romania, romaniaEur } from './fixtures';

type Call = { method: string; url: URL; headers: Record<string, string>; body?: string };
function mockFetch(handler: (c: Call) => { status?: number; body: string | object; type?: string }) {
  const calls: Call[] = [];
  const f = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const c: Call = {
      method: init.method ?? 'GET',
      url: new URL(String(input)),
      headers: Object.fromEntries(new Headers(init.headers).entries()),
      body: init.body ? String(init.body) : undefined,
    };
    calls.push(c);
    const r = handler(c);
    const body = typeof r.body === 'string' ? r.body : JSON.stringify(r.body);
    const status = r.status ?? 200;
    return new Response(status === 204 ? null : body, {
      status,
      headers: { 'content-type': r.type ?? (typeof r.body === 'string' ? 'application/xml' : 'application/json') },
    });
  }) as typeof fetch;
  return { f, calls };
}

// Response bodies as published in ANAF's e-Factura API specification (upload, stareMesaj).
const ANAF = {
  ok: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<header xmlns="mfp:anaf:dgti:spv:respUploadFisier:v1" dateResponse="202108051140" ExecutionStatus="0" index_incarcare="3828"/>',
  noRight:
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<header xmlns="mfp:anaf:dgti:spv:respUploadFisier:v1" dateResponse="202210121034" ExecutionStatus="1">\n<Errors errorMessage="Nu aveti drept in SPV pentru CIF=1234"/>\n</header>',
  stare: (s: string, id?: string) =>
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<header xmlns="mfp:anaf:dgti:efactura:stareMesajFactura:v1" stare="${s}"${id ? ` id_descarcare="${id}"` : ''}/>`,
  limit:
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<header xmlns="mfp:anaf:dgti:efactura:stareMesajFactura:v1">\n<Errors errorMessage="S-au facut deja 20 descarcari de mesaj in cursul zilei"/>\n</header>',
};
const doc = (xml: string, documentType: 'invoice' | 'credit-note' = 'invoice') => ({ id: 'x1', xml, sender: '', receiver: '', documentType });

describe('ANAF RO e-Factura client', () => {
  it('uploads UBL with the CIF, then follows the processing state', async () => {
    let state = 'in prelucrare';
    const { f, calls } = mockFetch((c) =>
      c.url.pathname.endsWith('/upload') ? { body: ANAF.ok } : { body: ANAF.stare(state, state === 'ok' ? '1234' : undefined) },
    );
    const anaf = new AnafEFactura({ env: 'test', cif: '18547290', accessToken: 'tkn', fetch: f });
    const r = await anaf.send(doc(toUbl(romania).xml));
    expect(r).toMatchObject({ transportId: '3828', status: 'queued' });
    expect(calls[0].url.href).toBe('https://api.anaf.ro/test/FCTEL/rest/upload?standard=UBL&cif=18547290');
    expect(calls[0].headers.authorization).toBe('Bearer tkn');
    expect(calls[0].body).toContain('CIUS-RO:1.0.1');
    expect(await anaf.status('3828')).toMatchObject({ status: 'sent' });
    state = 'ok';
    expect(await anaf.status('3828')).toMatchObject({ status: 'delivered', detail: 'Accepted by ANAF; download id 1234' });
    expect(calls[1].url.search).toBe('?id_incarcare=3828');
  });

  it('marks foreign buyers (extern=DA) and credit notes (standard=CN)', async () => {
    const { f, calls } = mockFetch(() => ({ body: ANAF.ok }));
    const anaf = new AnafEFactura({ env: 'prod', cif: '18547290', accessToken: 't', fetch: f });
    await anaf.send(doc(toUbl(romaniaEur).xml));
    await anaf.send(doc(toUbl({ ...romania, type: 'credit-note', precedingInvoice: { number: 'FCJ-2026-0153', issueDate: '2026-10-14' } }).xml, 'credit-note'));
    expect(calls[0].url.searchParams.get('extern')).toBe('DA');
    expect(calls[0].url.host + calls[0].url.pathname).toBe('api.anaf.ro/prod/FCTEL/rest/upload');
    expect(calls[1].url.searchParams.get('standard')).toBe('CN');
    expect(calls[1].url.searchParams.get('extern')).toBeNull();
  });

  it('reports refusals, rejections and rate limits', async () => {
    let body = ANAF.noRight;
    const { f } = mockFetch(() => ({ body }));
    const anaf = new AnafEFactura({ env: 'test', cif: '1234', accessToken: 't', fetch: f });
    expect(await anaf.send(doc(toUbl(romania).xml))).toMatchObject({ status: 'failed', detail: 'Nu aveti drept in SPV pentru CIF=1234' });
    body = ANAF.stare('nok', '123');
    expect(await anaf.status('9')).toMatchObject({ status: 'failed' });
    body = ANAF.stare('XML cu erori nepreluat de sistem');
    expect(await anaf.status('9')).toMatchObject({ status: 'failed', detail: 'XML cu erori nepreluat de sistem' });
    body = ANAF.limit;
    expect(await anaf.status('9')).toMatchObject({ status: 'sent', detail: expect.stringContaining('20 descarcari') });
  });

  it('refreshes the OAuth token when given refresh credentials', async () => {
    const { f, calls } = mockFetch((c) =>
      c.url.host === 'logincert.anaf.ro' ? { body: { access_token: 'fresh', expires_in: 3600, refresh_token: 'r2' } } : { body: ANAF.ok },
    );
    const anaf = new AnafEFactura({ env: 'test', cif: '18547290', refresh: { clientId: 'id', clientSecret: 's', refreshToken: 'r1' }, fetch: f });
    await anaf.send(doc(toUbl(romania).xml));
    await anaf.send(doc(toUbl(romania).xml));
    expect(calls.filter((c) => c.url.host === 'logincert.anaf.ro')).toHaveLength(1);
    expect(new URLSearchParams(calls[0].body).get('grant_type')).toBe('refresh_token');
    expect(calls[1].headers.authorization).toBe('Bearer fresh');
  });
});

describe('KSeF 2.0 client (against a mock that implements the documented crypto)', () => {
  const certPem = readFileSync(join(import.meta.dirname, 'keys', 'ksef-test-cert.pem'), 'utf8');
  const keyPem = readFileSync(join(import.meta.dirname, 'keys', 'ksef-test-key.pem'), 'utf8');
  const certB64 = Buffer.from(new X509Certificate(certPem).raw).toString('base64');
  const oaepDecrypt = (b64: string) =>
    privateDecrypt({ key: keyPem, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, Buffer.from(b64, 'base64'));

  function ksefServer(opts: { invoiceCode?: number } = {}) {
    const seen: { token?: string; xml?: string } = {};
    let sessionKey: Buffer | undefined;
    let iv: Buffer | undefined;
    let authPolls = 0;
    const m = mockFetch((c) => {
      const p = c.url.pathname.replace('/v2', '');
      const bearer = c.headers.authorization;
      const body = c.body ? JSON.parse(c.body) : undefined;
      if (p === '/security/public-key-certificates')
        return {
          body: ['KsefTokenEncryption', 'SymmetricKeyEncryption'].map((u, i) => ({
            certificate: certB64,
            certificateId: `c${i}`,
            publicKeyId: `k${i}`,
            usage: [u],
            validFrom: '2025-01-01T00:00:00Z',
            validTo: '2030-01-01T00:00:00Z',
          })),
        };
      if (p === '/auth/challenge')
        return { body: { challenge: '20261014-CR-ABC', timestamp: '2026-10-14T10:00:00.123Z', timestampMs: 1791972000123, clientIp: '127.0.0.1' } };
      if (p === '/auth/ksef-token') {
        seen.token = oaepDecrypt(body.encryptedToken).toString('utf8');
        expect(body).toMatchObject({ challenge: '20261014-CR-ABC', contextIdentifier: { type: 'Nip', value: '5260250274' }, publicKeyId: 'k0' });
        return { status: 202, body: { referenceNumber: 'AU-1', authenticationToken: { token: 'auth-tkn', validUntil: '2026-10-14T11:00:00Z' } } };
      }
      if (p === '/auth/AU-1') {
        expect(bearer).toBe('Bearer auth-tkn');
        return {
          body: {
            status:
              authPolls++ < 1 ? { code: 100, description: 'Uwierzytelnianie w toku' } : { code: 200, description: 'Uwierzytelnianie zakończone sukcesem' },
          },
        };
      }
      if (p === '/auth/token/redeem')
        return {
          body: {
            accessToken: { token: 'access-tkn', validUntil: '2099-01-01T00:00:00Z' },
            refreshToken: { token: 'refresh', validUntil: '2099-01-01T00:00:00Z' },
          },
        };
      expect(bearer).toBe('Bearer access-tkn');
      if (p === '/sessions/online') {
        expect(body.formCode).toEqual({ systemCode: 'FA (3)', schemaVersion: '1-0E', value: 'FA' });
        sessionKey = oaepDecrypt(body.encryption.encryptedSymmetricKey);
        iv = Buffer.from(body.encryption.initializationVector, 'base64');
        return { status: 201, body: { referenceNumber: 'SO-1', validUntil: '2026-10-14T12:00:00Z' } };
      }
      if (p === '/sessions/online/SO-1/invoices') {
        const enc = Buffer.from(body.encryptedInvoiceContent, 'base64');
        const d = createDecipheriv('aes-256-cbc', sessionKey!, iv!);
        const plain = Buffer.concat([d.update(enc), d.final()]);
        const h = (b: Buffer) => createHash('sha256').update(b).digest('base64');
        expect(body).toMatchObject({ invoiceHash: h(plain), invoiceSize: plain.length, encryptedInvoiceHash: h(enc), encryptedInvoiceSize: enc.length });
        seen.xml = plain.toString('utf8');
        return { status: 202, body: { referenceNumber: 'EE-1' } };
      }
      if (p === '/sessions/online/SO-1/close') return { status: 204, body: '' };
      if (p === '/sessions/SO-1/invoices/EE-1') {
        const code = opts.invoiceCode ?? 200;
        return {
          body: {
            ordinalNumber: 1,
            referenceNumber: 'EE-1',
            invoiceHash: '',
            invoicingDate: '2026-10-14T10:00:05Z',
            ksefNumber: code === 200 ? '5260250274-20261014-0100A0B1C2D3-4E' : undefined,
            status:
              code === 200
                ? { code: 200, description: 'Sukces' }
                : { code, description: 'Błąd weryfikacji semantyki dokumentu faktury', details: ['Niepoprawna wartość P_15'] },
          },
        };
      }
      throw new Error(`unexpected ${c.method} ${p}`);
    });
    return { ...m, seen, closed: () => m.calls.some((c) => c.url.pathname.endsWith('/close')) };
  }

  it('authenticates with an encrypted KSeF token, sends an encrypted FA(3) and gets a KSeF number', async () => {
    const srv = ksefServer();
    const ksef = new KsefClient({ env: 'test', nip: '5260250274', token: 'KSEF-TOKEN-123', fetch: srv.f, sleep: async () => {} });
    const xml = toFa3(poland).xml;
    const r = await ksef.send(doc(xml));
    expect(srv.seen.token).toBe('KSEF-TOKEN-123|1791972000123');
    expect(srv.seen.xml).toBe(xml);
    expect(await fa3Xsd(srv.seen.xml!)).toEqual([]);
    expect(srv.closed()).toBe(true);
    expect(r).toMatchObject({ transportId: 'SO-1/EE-1', status: 'queued' });
    expect(srv.calls[0].url.origin).toBe('https://api-test.ksef.mf.gov.pl');
    expect(await ksef.status('SO-1/EE-1')).toMatchObject({ status: 'delivered', detail: 'KSeF number 5260250274-20261014-0100A0B1C2D3-4E' });
    // The access token is reused: one authentication for both calls.
    expect(srv.calls.filter((c) => c.url.pathname.endsWith('/auth/challenge'))).toHaveLength(1);
  });

  it('reports KSeF rejections with their reasons', async () => {
    const srv = ksefServer({ invoiceCode: 450 });
    const ksef = new KsefClient({ env: 'test', nip: '5260250274', token: 't', fetch: srv.f, sleep: async () => {} });
    const r = await ksef.send(doc(toFa3(poland).xml));
    expect(await ksef.status(r.transportId)).toMatchObject({
      status: 'failed',
      detail: '450 Błąd weryfikacji semantyki dokumentu faktury: Niepoprawna wartość P_15',
    });
  });
});
