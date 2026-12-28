import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { kpdName, prepareCroatian, searchKpd } from '../src/croatia';
import { isOib } from '../src/identifiers';
import type { InvoiceInput } from '../src/model';
import { parseUbl } from '../src/parse';
import { SandboxAccessPoint } from '../src/transport';
import { toUbl } from '../src/ubl';
import { validateInvoice } from '../src/validate';
import { type Assertion, cenSchematron, croatianExtensionXsd, croatianSchematron, ublXsd, VENDOR } from './conformance';
import { CROATIA, croatia, croatiaCreditNote, croatiaNoVat, croatiaPassThrough, domestic } from './fixtures';

// Everything here is checked against the validators the Croatian Tax Administration
// publishes: 13 March 2026 for invoices of 2026, 21 December 2026 for those of 2027.

const fatal = (found: Assertion[]) => found.filter((f) => f.flag === 'fatal');
const ids = (xml: string, date: string) => [...new Set(fatal(croatianSchematron(xml, date)).map((f) => f.id))].sort();
const clone = <T>(x: T): T => structuredClone(x);

describe.each(Object.entries(CROATIA))('%s', (_name, inv) => {
  const { xml } = toUbl(inv);

  it('has no errors in the engine', () => expect(validateInvoice(inv).errors).toEqual([]));
  it('is valid UBL 2.1, extension included', async () => {
    expect(await ublXsd(xml, inv.type === 'credit-note')).toEqual([]);
    expect(await croatianExtensionXsd(xml)).toEqual([]);
  });
  it('passes the EN 16931 rules', () => expect(fatal(cenSchematron(xml))).toEqual([]));
  it('passes the Croatian validators', () => {
    expect(fatal(croatianSchematron(xml, inv.issueDate))).toEqual([]);
  });
  it('survives a round trip', () => {
    const back = parseUbl(xml).invoice;
    expect(toUbl(back).xml).toBe(xml);
    expect(validateInvoice(back).errors).toEqual([]);
  });
});

it('the 2026 validator accepts the same invoices, dated 2026', () => {
  for (const inv of Object.values(CROATIA)) {
    const dated: InvoiceInput = { ...clone(inv), issueDate: '2026-12-01', dueDate: '2026-12-31', delivery: { date: '2026-12-01' } };
    if (dated.precedingInvoice) dated.precedingInvoice.issueDate = '2026-11-20';
    expect(fatal(croatianSchematron(toUbl(dated).xml, dated.issueDate))).toEqual([]);
  }
});

describe('the extension block', () => {
  it('is left out when EN 16931 says everything', () => {
    expect(toUbl(croatia).xml).not.toContain('ext:UBLExtensions');
  });

  it('separates amounts outside VAT from the taxable amount', () => {
    const { xml, totals } = toUbl(croatiaPassThrough);
    // 48 × 0.65 = 31.20 taxed, 300.00 exempt; 48 × 0.07 + 9.36 + 5.30 = 18.02 outside VAT.
    expect(xml).toContain('<hrextac:OutOfScopeOfVATAmount currencyID="EUR">18.02</hrextac:OutOfScopeOfVATAmount>');
    expect(xml).toMatch(/<hrextac:HRLegalMonetaryTotal>\s*<cbc:TaxExclusiveAmount currencyID="EUR">331.20</);
    expect(xml).toContain('<hrextac:HRObracunPDVPoNaplati>Obračun po naplaćenoj naknadi</hrextac:HRObracunPDVPoNaplati>');
    expect(xml).toContain('#HR:POVNAK#Povratna naknada');
    expect(totals.taxExclusive).toBe(34922n);
  });
});

describe('official examples', () => {
  const dir = join(VENDOR, 'hr', 'examples');
  const files = readdirSync(dir).filter((f) => f.endsWith('.xml'));

  // The examples are dated 2025 and use placeholder OIBs and IBANs without valid check digits,
  // so the Croatian rules reject them as published. These are replaced here, consistently.
  const OIB: Record<string, string> = {};
  const spare = ['48201937567', '50933177428', '73055182642', '20644179382', '12345678903', '98765432106'];
  const repaired = (xml: string) =>
    xml
      .replace(/\b(HR)?(\d{11})\b(?=<)/g, (all, prefix = '', id) => {
        if (isOib(id)) return all;
        OIB[id] ??= spare[Object.keys(OIB).length % spare.length];
        return prefix + OIB[id];
      })
      .replace(/(?<=<cbc:ID>)HRX+(?=<)/g, 'HR1210010051863000160')
      .replace(/\b2025-(\d\d-\d\d)(?=<)/g, '2026-$1');

  // The engine writes invoices (380) and credit notes (381). Three examples are other types:
  // an advance invoice (386), its reversal (384) and a lease (394).
  const typeOf = (file: string) => /<cbc:(?:Invoice|CreditNote)TypeCode>(\d+)/.exec(readFileSync(join(dir, file), 'utf8'))![1];
  const written = files.filter((f) => ['380', '381'].includes(typeOf(f)));

  it('there are twenty, seventeen of them of a type the engine writes', () => {
    expect([files.length, written.length]).toEqual([20, 17]);
    for (const f of files) expect(parseUbl(readFileSync(join(dir, f), 'utf8')).invoice.profile).toBe('hr');
  });

  it.each(written)('%s can be read, checked and written again', (file) => {
    const xml = repaired(readFileSync(join(dir, file), 'utf8'));
    const { invoice } = parseUbl(xml);
    expect(invoice.profile).toBe('hr');
    const written = toUbl(invoice).xml;
    expect(validateInvoice(invoice).errors).toEqual([]);
    expect(ids(written, invoice.issueDate)).toEqual([]);
    expect(fatal(cenSchematron(written))).toEqual([]);
    const amount = (x: string, tag: string) => new RegExp(`<${tag}[^>]*>([^<]+)`).exec(x)?.[1];
    for (const tag of ['cbc:PayableAmount', 'cbc:TaxInclusiveAmount', 'hrextac:OutOfScopeOfVATAmount'])
      expect(Number(amount(written, tag) ?? 0), tag).toBe(Number(amount(xml, tag) ?? 0));
  });
});

describe('one fault at a time: the engine and the official validator name the same rules', () => {
  const faults: Array<[string, InvoiceInput, (i: any) => void]> = [
    ['number with a space', croatia, (i) => (i.number = '14 P1 1')],
    ['no time of issue', croatia, (i) => delete i.issueTime],
    ['time without seconds', croatia, (i) => (i.issueTime = '09:41')],
    ['issued before 2026', croatia, (i) => Object.assign(i, { issueDate: '2025-12-31', delivery: undefined })],
    ['no operator', croatia, (i) => delete i.seller.operator],
    ['operator OIB with a wrong check digit', croatia, (i) => (i.seller.operator.id = '73055182643')],
    ['no KPD code', croatia, (i) => delete i.lines[1].classifications],
    ['a KPD code that does not exist', croatia, (i) => (i.lines[1].classifications[0].code = '99.99.99')],
    ['a KPD code withdrawn on 1 January 2027', croatia, (i) => (i.lines[1].classifications[0].code = '66.12.04')],
    ['unknown business process', croatia, (i) => (i.process = 'P13')],
    ['VAT at 20 %', croatia, (i) => (i.lines[1].vat = { category: 'S', rate: 20, label: 'HR:PDV20' })],
    ['a label that does not exist', croatiaNoVat, (i) => (i.lines[0].vat.label = 'HR:X')],
    ['buyer without a VAT number', croatia, (i) => delete i.buyer.vatId],
    ['buyer OIB with a wrong check digit', croatia, (i) => (i.buyer.vatId = 'HR50933177429')],
    ['correction without the date of the invoice', croatiaCreditNote, (i) => delete i.precedingInvoice.issueDate],
  ];
  it.each(faults)('%s', (_what, base, change) => {
    const inv = clone(base);
    change(inv);
    const engine = [...new Set(validateInvoice(inv).errors.map((e) => e.rule))].filter((r) => r.startsWith('HR-')).sort();
    const all = ids(toUbl(inv).xml, inv.issueDate).filter((r) => r.startsWith('HR-'));
    // A missing date (HR-BR-6) also fails the rule on its range (HR-BR-45); the engine says it once.
    const official = all.filter((r) => r !== 'HR-BR-45' || !all.includes('HR-BR-6'));
    expect(official.length).toBeGreaterThan(0);
    expect(engine).toEqual(official);
  });

  it('asks for both electronic addresses', () => {
    const inv = clone(croatia) as any;
    inv.seller = { ...inv.seller, endpoint: undefined, vatId: 'SI12345678', address: { ...inv.seller.address, country: 'SI' } };
    inv.buyer = { ...inv.buyer, endpoint: undefined, vatId: 'SI12345678', address: { ...inv.buyer.address, country: 'SI' } };
    expect(validateInvoice(inv).errors.map((e) => e.rule)).toEqual(expect.arrayContaining(['HR-BR-7', 'HR-BR-10']));
  });
});

describe('KPD 2025 codes', () => {
  it('follow the date of the invoice', () => {
    expect(kpdName('66.12.04', '2026-12-31')).toBeTruthy();
    expect(kpdName('66.12.04', '2027-01-01')).toBeUndefined();
    const soon = { ...clone(croatia), issueDate: '2026-12-31', delivery: undefined };
    soon.lines[0].classifications = [{ scheme: 'CG', code: '66.12.04' }];
    const r = validateInvoice(soon);
    expect(r.errors).toEqual([]);
    expect(r.warnings.map((w) => w.rule)).toContain('HR-KPD-2027');
  });

  it('are found by number and by everyday words, with or without accents', () => {
    expect(searchKpd('62.20.2', '2027-01-05')).toEqual([{ code: '62.20.20', name: 'Usluge savjetovanja o sustavima i softveru' }]);
    expect(searchKpd('prevođenje', '2027-01-05').map((k) => k.code)).toContain('74.30.01');
    expect(searchKpd('prevodenje', '2027-01-05')).toEqual(searchKpd('prevođenje', '2027-01-05'));
    expect(searchKpd('frizer', '2027-01-05')[0].code).toMatch(/^96\.21/);
    expect(searchKpd('', '2027-01-05')).toEqual([]);
  });
});

describe('API', () => {
  const app = createApp({ transport: new SandboxAccessPoint(1), apiKeys: ['k'], log: () => {} });
  const headers = { authorization: 'Bearer k', 'content-type': 'application/json' };
  const post = (path: string, body: unknown) => app.request(path, { method: 'POST', headers, body: JSON.stringify(body) });

  it('looks up product codes', async () => {
    const res = await app.request('/v1/codes/kpd?q=kava&date=2027-01-05&limit=3', { headers });
    const body = (await res.json()) as any;
    expect(body.items).toHaveLength(3);
    expect(body.items[0]).toEqual({ code: '01.27.01', name: 'Kava u zrnu, nepržena' });
    expect((await app.request('/v1/codes/kpd?q=kava&date=tomorrow', { headers })).status).toBe(400);
  });

  it('writes Croatian UBL, and says that CII and sending are not available', async () => {
    expect((await post('/v1/invoices/ubl', croatia)).status).toBe(200);
    const cii = await post('/v1/invoices/cii', croatia);
    expect(cii.status).toBe(422);
    expect(((await cii.json()) as any).errors[0].rule).toBe('HR-UBL');
    expect((await post('/v1/invoices/send', croatia)).status).toBe(501);
  });
});

it('leaves other profiles alone', () => {
  const { xml } = toUbl({
    ...domestic,
    issueTime: '10:00:00',
    process: 'P1',
    cashAccounting: true,
    seller: { ...domestic.seller, operator: { name: 'x', id: 'y' } },
  });
  expect(xml).not.toMatch(/IssueTime|SellerContact|hrextac|HR:PDV/);
  expect(prepareCroatian(croatiaNoVat).seller.endpoint).toEqual({ scheme: '9934', id: '20644179382' });
});
