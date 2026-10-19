import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { toCii } from '../src/cii';
import { SandboxAccessPoint } from '../src/transport';
import { domestic, facturx, xrechnung } from './fixtures';

const app = createApp({ transport: new SandboxAccessPoint(50), apiKeys: ['k'], log: () => {} });
const auth = { authorization: 'Bearer k' };
const post = (path: string, body: string | Uint8Array, type = 'application/json') =>
  app.request(path, { method: 'POST', headers: { ...auth, 'content-type': type }, body });

describe('API: formats', () => {
  it('generates CII for XRechnung', async () => {
    const res = await post('/v1/invoices/cii', JSON.stringify(xrechnung));
    expect(res.status).toBe(200);
    const xml = await res.text();
    expect(xml).toContain('<rsm:CrossIndustryInvoice');
    expect(xml).toContain('urn:xeinkauf.de:kosit:xrechnung_3.0');
  });

  it('rejects an XRechnung without the German mandatory data', async () => {
    const res = await post('/v1/invoices/cii', JSON.stringify({ ...xrechnung, buyerReference: undefined }));
    expect(res.status).toBe(422);
    expect(((await res.json()) as any).errors.map((e: any) => e.rule)).toContain('BR-DE-15');
  });

  it('generates a Factur-X PDF and validates it back as inbound', async () => {
    const res = await post('/v1/invoices/facturx', JSON.stringify(facturx));
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/pdf');
    expect(res.headers.get('content-disposition')).toContain('FX-2026-0001.pdf');
    const pdf = new Uint8Array(await res.arrayBuffer());
    const check: any = await (await post('/v1/inbound/validate', pdf, 'application/pdf')).json();
    expect(check).toMatchObject({ valid: true, syntax: 'facturx', profile: 'en16931', errors: [] });
  });

  it('catches a tampered total in an inbound CII invoice', async () => {
    const xml = toCii({ ...domestic, profile: 'en16931' }).xml.replace(/<ram:DuePayableAmount>[^<]+</, '<ram:DuePayableAmount>1.00<');
    const check: any = await (await post('/v1/inbound/validate', xml, 'application/xml')).json();
    expect(check.syntax).toBe('cii');
    expect(check.errors.map((e: any) => e.rule)).toContain('BR-CO-16');
  });

  it('keeps the old UBL routes working', async () => {
    const { toUbl } = await import('../src/ubl');
    const r: any = await (await post('/v1/ubl/parse', toUbl(domestic).xml, 'application/xml')).json();
    expect(r.syntax).toBe('ubl');
    expect(r.invoice.number).toBe(domestic.number);
  });
});
