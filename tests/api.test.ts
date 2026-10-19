import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { SandboxAccessPoint } from '../src/transport';
import { toUbl } from '../src/ubl';
import { domestic, reverseCharge } from './fixtures';

const app = createApp({
  transport: new SandboxAccessPoint(50),
  apiKeys: ['test-key'],
  lookup: async (scheme, id) => ({ participant: `${scheme}:${id}`, registered: true, smpUrl: 'https://smp.example', documentTypes: ['invoice'] }),
  log: () => {},
});
const auth = { authorization: 'Bearer test-key', 'content-type': 'application/json' };
const json = async (r: Promise<Response> | Response): Promise<any> => (await r).json();
const post = (path: string, body: unknown, headers: Record<string, string> = auth) =>
  app.request(path, { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body) });

describe('API', () => {
  it('requires an API key', async () => {
    expect((await post('/v1/invoices/validate', domestic, { 'content-type': 'application/json' })).status).toBe(401);
    expect((await app.request('/health')).status).toBe(200);
  });

  it('validates and returns totals', async () => {
    const res = await post('/v1/invoices/validate', domestic);
    const body = await json(res);
    expect(body.valid).toBe(true);
    expect(body.totals.payable).toBe('2391.55');
  });

  it('returns 400 on malformed JSON and 422 with rule ids on invalid invoices', async () => {
    expect((await post('/v1/invoices/ubl', '{nope')).status).toBe(400);
    const res = await post('/v1/invoices/ubl', { ...domestic, lines: [] });
    expect(res.status).toBe(422);
    expect((await json(res)).errors[0]).toMatchObject({ rule: 'BR-16', path: 'lines' });
  });

  it('generates UBL as XML or JSON', async () => {
    const xml = await (await post('/v1/invoices/ubl', reverseCharge)).text();
    expect(xml).toContain('<cbc:TaxExemptionReasonCode>VATEX-EU-AE</cbc:TaxExemptionReasonCode>');
    const asJson = await json(post('/v1/invoices/ubl?format=json', reverseCharge));
    expect(asJson.totals.payable).toBe('1375.00');
  });

  it('parses and validates inbound UBL, catching wrong totals', async () => {
    const { xml } = toUbl(domestic);
    const parsed = await json(post('/v1/ubl/parse', xml, { ...auth, 'content-type': 'application/xml' }));
    expect(parsed.invoice.number).toBe('INV-2026-0042');
    const ok = await json(post('/v1/ubl/validate', xml, { ...auth, 'content-type': 'application/xml' }));
    expect(ok.valid).toBe(true);
    const bad = xml.replace(/<cbc:PayableAmount currencyID="EUR">[^<]+/, '<cbc:PayableAmount currencyID="EUR">9.99');
    const res = await json(post('/v1/ubl/validate', bad, { ...auth, 'content-type': 'application/xml' }));
    expect(res.valid).toBe(false);
    expect(res.errors.map((e: any) => e.rule)).toContain('BR-CO-16');
    const junk = await json(post('/v1/ubl/validate', '<oops', { ...auth, 'content-type': 'application/xml' }));
    expect(junk.valid).toBe(false);
  });

  it('checks participant identifiers', async () => {
    const good = await json(app.request('/v1/participants/0208:0123456749?lookup=true', { headers: auth }));
    expect(good).toMatchObject({ wellFormed: true, network: { registered: true } });
    const bad = await json(app.request('/v1/participants/0208:0123456748', { headers: auth }));
    expect(bad.wellFormed).toBe(false);
  });

  it('sends through the access point and tracks delivery', async () => {
    const res = await post('/v1/invoices/send', domestic);
    expect(res.status).toBe(202);
    const { id, status } = await json(res);
    expect(status).toBe('queued');
    await new Promise((r) => setTimeout(r, 80));
    const tracked = await json(app.request(`/v1/invoices/${id}`, { headers: auth }));
    expect(tracked.status).toBe('delivered');
    expect(tracked.history.map((h: any) => h.status)).toEqual(['queued', 'delivered']);
    const ubl = await (await app.request(`/v1/invoices/${id}/ubl`, { headers: auth })).text();
    expect(ubl).toContain('INV-2026-0042');
  });

  it('serves an OpenAPI document', async () => {
    const doc = await json(app.request('/openapi.json'));
    expect(doc.openapi).toBe('3.1.0');
    expect(Object.keys(doc.paths)).toContain('/v1/invoices/ubl');
  });
});
