import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { deliveryDateWarnings, FACTURX_PROFILES, toCii } from '../src/cii';
import { toFacturX } from '../src/facturx';
import { SandboxAccessPoint } from '../src/transport';
import { facturxXsd } from './conformance';
import { domestic, exempt, exportG, facturx, intraCommunity, notSubject, reverseCharge } from './fixtures';

describe.each(FACTURX_PROFILES)('Factur-X profile %s', (profile) => {
  it('is valid against the profile XSD', async () => {
    for (const inv of [domestic, facturx]) expect(await facturxXsd(toCii({ ...inv, profile: 'en16931' }, { facturx: profile }).xml, profile)).toEqual([]);
  });
});

it('MINIMUM keeps only document-level data', () => {
  const xml = toCii({ ...domestic, profile: 'en16931' }, { facturx: 'MINIMUM' }).xml;
  expect(xml).not.toContain('IncludedSupplyChainTradeLineItem');
  expect(xml).not.toContain('ApplicableTradeTax');
  expect(xml).toContain('<ram:DuePayableAmount>2391.55</ram:DuePayableAmount>');
});

const jar = join(import.meta.dirname, '..', 'vendor', 'Mustang-CLI-2.26.0.jar');
const java = (() => {
  try {
    execFileSync('java', ['-version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();
describe.runIf(java && existsSync(jar))('Mustang', () => {
  it.each(FACTURX_PROFILES)(
    '%s passes PDF/A-3b and the profile rules',
    async (profile) => {
      const file = join(mkdtempSync(join(tmpdir(), 'fx-')), 'invoice.pdf');
      writeFileSync(file, (await toFacturX(domestic, { profile })).pdf);
      const out = execFileSync('java', ['-jar', jar, '--action', 'validate', '--source', file, '--no-notices'], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      });
      expect(out).toContain('isCompliant=true');
      expect(out).toMatch(/<failed>0<\/failed>/);
      expect(out).toMatch(/<\/xml>\s*<summary status="valid"\/>/);
    },
    120_000,
  );
});

describe.runIf(java && existsSync(jar))('Mustang, text the fonts cannot draw', () => {
  it('stays PDF/A-3b compliant with CJK, emoji and combining characters', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'fx-')), 'invoice.pdf');
    const inv = { ...domestic, note: '漢字のメモ 🙂 — Ǆ ẞ', lines: [{ ...domestic.lines[0], name: 'Workshop 研修 🎨', description: 'été ✓' }] };
    const { pdf, xml } = await toFacturX(inv);
    expect(xml).toContain('Workshop 研修 🎨');
    writeFileSync(file, pdf);
    const out = execFileSync('java', ['-jar', jar, '--action', 'validate', '--source', file, '--no-notices'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    expect(out).toContain('isCompliant=true');
  }, 120_000);
});

describe('API', () => {
  const app = createApp({ transport: new SandboxAccessPoint(50), log: () => {} });
  it('generates any profile and checks MINIMUM inbound at document level', async () => {
    const res = await app.request('/v1/invoices/facturx?profile=MINIMUM', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(facturx),
    });
    expect(res.status).toBe(200);
    const pdf = new Uint8Array(await res.arrayBuffer());
    const check: any = await (await app.request('/v1/inbound/validate', { method: 'POST', headers: { 'content-type': 'application/pdf' }, body: pdf })).json();
    expect(check).toMatchObject({ valid: true, syntax: 'facturx', facturxProfile: 'MINIMUM' });
    expect(check.warnings[0].rule).toBe('FX-HEADER-ONLY');
  });
  it('rejects unknown profiles', async () => {
    const res = await app.request('/v1/invoices/facturx?profile=COMFORT', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(facturx),
    });
    expect(res.status).toBe(400);
  });
});

describe('Factur-X 1.09 rules', () => {
  const exempted = { exempt, exportG, intraCommunity, notSubject, reverseCharge };
  it('EXTENDED repeats the VAT exemption reason on lines; EN16931 does not', () => {
    const ext = toCii({ ...exempt, profile: 'en16931' }, { facturx: 'EXTENDED' }).xml;
    const line = ext.slice(ext.indexOf('<ram:IncludedSupplyChainTradeLineItem>'), ext.indexOf('<ram:ApplicableHeaderTradeAgreement>'));
    expect(line).toContain('<ram:ExemptionReason>');
    const en = toCii({ ...exempt, profile: 'en16931' }, { facturx: 'EN16931' }).xml;
    expect(en.slice(0, en.indexOf('<ram:ApplicableHeaderTradeAgreement>'))).not.toContain('<ram:ExemptionReason>');
  });
  it.each(Object.keys(exempted))('EXTENDED %s is valid against the XSD', async (name) => {
    const inv = exempted[name as keyof typeof exempted];
    expect(await facturxXsd(toCii({ ...inv, profile: 'en16931' }, { facturx: 'EXTENDED' }).xml, 'EXTENDED')).toEqual([]);
  });
  it.runIf(java && existsSync(jar)).each(Object.keys(exempted))(
    'EXTENDED %s passes the 1.09 exemption-reason rules (BR-FXEXT-*-08rev)',
    async (name) => {
      const inv = exempted[name as keyof typeof exempted];
      const file = join(mkdtempSync(join(tmpdir(), 'fx-')), 'invoice.pdf');
      writeFileSync(file, (await toFacturX({ ...inv, delivery: { ...inv.delivery, date: inv.issueDate } }, { profile: 'EXTENDED' })).pdf);
      const out = execFileSync('java', ['-jar', jar, '--action', 'validate', '--source', file, '--no-notices'], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      });
      expect(out).not.toMatch(/08rev/);
      // With a delivery date there is nothing left to warn about.
      expect(out).toMatch(/<failed>0<\/failed>/);
    },
    120_000,
  );
  it('warns when neither a delivery date nor a period is given', async () => {
    expect(deliveryDateWarnings(domestic)).toEqual([]);
    expect(deliveryDateWarnings({ ...exempt, delivery: undefined, period: undefined }).map((w) => w.rule)).toEqual(['FX-DELIVERY-DATE']);
    const app = createApp({ transport: new SandboxAccessPoint(50), log: () => {} });
    const post = (path: string, body: unknown) =>
      app.request(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const noDate = { ...exempt, profile: 'en16931', delivery: undefined, period: undefined };
    const cii: any = await (await post('/v1/invoices/cii?format=json', noDate)).json();
    expect(cii.warnings.map((w: any) => w.rule)).toContain('FX-DELIVERY-DATE');
    expect((await post('/v1/invoices/facturx', noDate)).headers.get('x-invoice-warnings')).toContain('FX-DELIVERY-DATE');
    expect((await post('/v1/invoices/facturx', domestic)).headers.get('x-invoice-warnings')).toBeNull();
  });
});
