import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import type { InvoiceInput, Party } from '../src/model';
import { parseUbl } from '../src/parse';
import { SandboxAccessPoint } from '../src/transport';
import { toUbl } from '../src/ubl';
import { validateInvoice } from '../src/validate';
import { peppolSchematron, VENDOR } from './conformance';
import { buyerBE, domestic, seller as sellerBE } from './fixtures';

// The engine's Peppol identifier and national rules against the official Peppol BIS Billing
// 3.1.0 Schematron: for every country a valid invoice, then one fault at a time. Both must
// report the same rules, so the engine is neither laxer nor stricter than the network.

const P = (name: string, country: string, more: Partial<Party>, street = 'Main street 1', postalCode = '1000'): Party => ({
  name,
  address: { street, city: 'City', postalCode, country },
  ...more,
});
const contact = { name: 'Erika Muster', phone: '+49 30 123456', email: 'erika@example.com' };

const pairs: Record<string, { seller: Party; buyer: Party; rate: number; iban: string; bic?: string; more?: Partial<InvoiceInput> }> = {
  BE: { seller: sellerBE, buyer: buyerBE, rate: 21, iban: 'BE68539007547034' },
  NL: {
    seller: P('Tulp B.V.', 'NL', { vatId: 'NL123456789B01', companyId: '12345678', companyIdScheme: '0106', endpoint: { scheme: '0106', id: '12345678' } }),
    buyer: P('Molen B.V.', 'NL', {
      vatId: 'NL987654321B01',
      companyId: '87654321',
      companyIdScheme: '0106',
      endpoint: { scheme: '9944', id: 'NL987654321B01' },
    }),
    rate: 21,
    iban: 'NL91ABNA0417164300',
  },
  DE: {
    seller: P('Nord GmbH', 'DE', { vatId: 'DE811569869', contact, endpoint: { scheme: '9930', id: 'DE811569869' } }),
    buyer: P('Süd GmbH', 'DE', { vatId: 'DE123456789', endpoint: { scheme: '9930', id: 'DE123456789' } }),
    rate: 19,
    iban: 'DE02120300000000202051',
  },
  SK: {
    seller: P('Tatry s.r.o.', 'SK', { vatId: 'SK2020202020', endpoint: { scheme: '0245', id: '2020202020' } }),
    buyer: P('Dunaj s.r.o.', 'SK', { vatId: 'SK2121212121', endpoint: { scheme: '0245', id: '2121212121' } }),
    rate: 23,
    iban: 'SK3112000000198742637541',
  },
  NO: {
    seller: P('Fjord AS', 'NO', {
      vatId: 'NO923609016MVA',
      taxId: 'Foretaksregisteret',
      companyId: '923609016',
      companyIdScheme: '0192',
      endpoint: { scheme: '0192', id: '923609016' },
    }),
    buyer: P('Fjell AS', 'NO', { companyId: '974760673', companyIdScheme: '0192', endpoint: { scheme: '0192', id: '974760673' } }),
    rate: 25,
    iban: 'NO9386011117947',
  },
  DK: {
    seller: P('Klit ApS', 'DK', { vatId: 'DK12345674', companyId: 'DK12345674', companyIdScheme: '0184', endpoint: { scheme: '0184', id: 'DK12345674' } }),
    buyer: P('Hav ApS', 'DK', { companyId: '87654321', companyIdScheme: '0184', endpoint: { scheme: '0184', id: '87654321' } }),
    rate: 25,
    iban: 'DK5000400440116243',
    more: { payment: { meansCode: '58', iban: 'DK5000400440116243', bic: 'DABADKKK' } },
  },
  SE: {
    seller: P('Skog AB', 'SE', {
      vatId: 'SE556036079301',
      taxId: 'Godkänd för F-skatt',
      companyId: '5560360793',
      endpoint: { scheme: '0007', id: '5560360793' },
    }),
    buyer: P('Sjö AB', 'SE', { vatId: 'SE556012579001', endpoint: { scheme: '0007', id: '5560125790' } }),
    rate: 25,
    iban: 'SE4550000000058398257466',
  },
  IT: {
    seller: P('Colle S.r.l.', 'IT', { vatId: 'IT00743110157', taxId: '00743110157', endpoint: { scheme: '0211', id: 'IT00743110157' } }),
    buyer: P('Mare S.r.l.', 'IT', { vatId: 'IT00743110157', endpoint: { scheme: '0201', id: 'ABC123' } }),
    rate: 22,
    iban: 'IT60X0542811101000000123456',
  },
  IS: {
    seller: P('Hraun ehf.', 'IS', { vatId: 'IS12345', companyId: '5402696029', companyIdScheme: '0196', endpoint: { scheme: '0196', id: '5402696029' } }),
    buyer: P('Jokull ehf.', 'IS', { companyId: '5501692829', companyIdScheme: '0196', endpoint: { scheme: '0196', id: '5501692829' } }),
    rate: 24,
    iban: 'IS140159260076545510730339',
  },
  LU: {
    seller: P('Mosel S.à r.l.', 'LU', {
      vatId: 'LU26375245',
      companyId: '19952400110',
      companyIdScheme: '0240',
      endpoint: { scheme: '9938', id: 'LU26375245' },
    }),
    buyer: P('Sauer S.A.', 'LU', { vatId: 'LU10000356', endpoint: { scheme: '9938', id: 'LU10000356' } }),
    rate: 17,
    iban: 'LU280019400644750000',
  },
};

const invoiceFor = (country: string): InvoiceInput => {
  const { seller, buyer, rate, iban, bic, more } = pairs[country];
  return structuredClone({
    number: 'N-1',
    issueDate: '2027-03-01',
    dueDate: '2027-03-31',
    currency: 'EUR',
    buyerReference: 'REF-1',
    seller,
    buyer,
    payment: { meansCode: '30', iban, bic },
    lines: [{ name: 'Work', quantity: 2, unitPrice: 50, vat: { category: 'S', rate } }],
    ...more,
  });
};

/** Rules both sides know: the engine names the Belgian ones by itself. */
const ALIAS: Record<string, string> = { 'BE-0208': 'PEPPOL-COMMON-R043', 'BE-9925': 'PEPPOL-COMMON-R062', 'BE-VAT': 'PEPPOL-COMMON-R062' };
const scope = /^(PEPPOL-COMMON-R|PEPPOL-EN16931-(CL008|R110|R111|R061|P01)|(NL|DE|SK|NO|DK|SE|IT|IS|GR)-R-)/;
const known = (ids: string[]) => [...new Set(ids.map((id) => ALIAS[id] ?? id).filter((id) => scope.test(id)))].sort();

const compare = (inv: InvoiceInput) => {
  const mine = validateInvoice(inv);
  const all = peppolSchematron(toUbl(inv).xml);
  // A missing phone or email is an error (DE-R-006, 007); the official rules also warn about its
  // format (DE-R-027, 028), which the engine does not repeat.
  const missing = (rule: string) => all.some((f) => f.id === rule);
  const official = all.filter((f) => !(f.id === 'DE-R-027' && missing('DE-R-006')) && !(f.id === 'DE-R-028' && missing('DE-R-007')));
  return {
    engine: { errors: known(mine.errors.map((e) => e.rule)), warnings: known(mine.warnings.map((e) => e.rule)) },
    official: {
      errors: known(official.filter((f) => f.flag === 'fatal').map((f) => f.id)),
      warnings: known(official.filter((f) => f.flag !== 'fatal').map((f) => f.id)),
    },
  };
};

describe.each(Object.keys(pairs))('%s, domestic', (country) => {
  it('is valid for the engine and for the official rules', () => {
    const inv = invoiceFor(country);
    const mine = validateInvoice(inv);
    expect([mine.errors, mine.warnings]).toEqual([[], []]);
    const { official } = compare(inv);
    expect(official).toEqual({ errors: [], warnings: [] });
  });
});

type Fault = [country: string, what: string, change: (i: any) => void];
const drop = (o: any, ...keys: string[]) => {
  for (const k of keys) delete o[k];
};
const FAULTS: Fault[] = [
  ['BE', 'endpoint check digits', (i) => (i.buyer.endpoint.id = '0765432147')],
  ['BE', 'GLN with a wrong check digit', (i) => (i.buyer.endpoint = { scheme: '0088', id: '0614141000006' })],
  ['BE', 'GLN too short', (i) => (i.buyer.endpoint = { scheme: '0088', id: '614141000005' })],
  ['BE', 'address scheme that Peppol removed', (i) => (i.buyer.endpoint = { scheme: '0037', id: '003712345678' })],
  ['BE', 'email address scheme', (i) => (i.buyer.endpoint = { scheme: 'EM', id: 'a@b.example' })],
  [
    'BE',
    'line period before the invoice period',
    (i) => {
      i.period = { start: '2027-02-01', end: '2027-02-28' };
      i.lines[0].period = { start: '2027-01-31', end: '2027-03-01' };
    },
  ],
  ['BE', 'VATEX code of another category', (i) => (i.lines[0].vat = { category: 'E', exemptionReasonCode: 'VATEX-EU-AE' })],
  ['BE', 'direct debit without a mandate', (i) => (i.payment.meansCode = '59')],
  ['NL', 'KVK with 9 digits', (i) => (i.seller.endpoint.id = '123456789')],
  ['NL', 'VAT number without the B', (i) => (i.seller.vatId = 'NL12345678901')],
  ['NL', 'address scheme 9944 with a bad number', (i) => (i.buyer.endpoint.id = 'NL987654321')],
  ['NL', 'OIN with 8 digits', (i) => (i.seller.companyIdScheme = '0190')],
  ['NL', 'no seller street', (i) => drop(i.seller.address, 'street')],
  ['NL', 'no buyer post code', (i) => drop(i.buyer.address, 'postalCode')],
  ['NL', 'seller company number without a scheme', (i) => drop(i.seller, 'companyIdScheme')],
  ['NL', 'buyer company number with a Belgian scheme', (i) => Object.assign(i.buyer, { companyId: '0765432146', companyIdScheme: '0208' })],
  ['NL', 'no payment details', (i) => drop(i, 'payment')],
  ['NL', 'payment means 31', (i) => (i.payment.meansCode = '31')],
  ['NL', 'order line without an order', (i) => (i.lines[0].orderLineReference = '1')],
  ['NL', 'credit note without the invoice', (i) => (i.type = 'credit-note')],
  ['DE', 'no contact', (i) => drop(i.seller, 'contact')],
  ['DE', 'contact with a name only', (i) => (i.seller.contact = { name: 'Erika' })],
  ['DE', 'no cities', (i) => [drop(i.seller.address, 'city'), drop(i.buyer.address, 'city')]],
  ['DE', 'no post codes', (i) => [drop(i.seller.address, 'postalCode'), drop(i.buyer.address, 'postalCode')]],
  ['DE', 'delivery address without city and post code', (i) => (i.delivery = { address: { street: 'Weg 1', country: 'DE' } })],
  ['DE', 'order reference only', (i) => [drop(i, 'buyerReference'), Object.assign(i, { orderReference: 'O-1' })]],
  ['DE', 'no payment details', (i) => drop(i, 'payment')],
  ['DE', 'credit transfer without an account', (i) => drop(i.payment, 'iban')],
  ['SK', 'no streets', (i) => [drop(i.seller.address, 'street'), drop(i.buyer.address, 'street')]],
  ['SK', 'no city and post code', (i) => [drop(i.seller.address, 'city', 'postalCode'), drop(i.buyer.address, 'city', 'postalCode')]],
  ['NO', 'VAT number without MVA', (i) => (i.seller.vatId = 'NO923609016')],
  ['NO', 'organisation number with a wrong check digit', (i) => (i.buyer.endpoint.id = '974760674')],
  ['NO', 'no Foretaksregisteret', (i) => drop(i.seller, 'taxId')],
  ['DK', 'no CVR number', (i) => drop(i.seller, 'companyId', 'companyIdScheme')],
  ['DK', 'CVR numbers without a scheme', (i) => [drop(i.seller, 'companyIdScheme'), drop(i.buyer, 'companyIdScheme')]],
  ['DK', 'CVR with 7 digits', (i) => (i.buyer.endpoint.id = '8765432')],
  ['DK', 'payment means 30', (i) => (i.payment.meansCode = '30')],
  ['DK', 'payment means 42 without a registration number', (i) => (i.payment = { meansCode: '42', iban: 'DK5000400440116243' })],
  ['DK', 'P number with letters', (i) => (i.buyer.endpoint = { scheme: '0096', id: 'P123456789' })],
  ['DK', 'SE number without DK', (i) => (i.buyer.endpoint = { scheme: '0198', id: '87654321' })],
  ['SE', 'VAT number with 10 digits', (i) => (i.seller.vatId = 'SE5560360793')],
  ['SE', 'organisation number with a hyphen', (i) => (i.seller.companyId = '556036-0793')],
  ['SE', 'organisation number with a wrong check digit', (i) => (i.seller.companyId = '5560360794')],
  ['SE', 'endpoint with a wrong check digit', (i) => (i.buyer.endpoint.id = '5560125791')],
  ['SE', 'VAT at 10 %', (i) => (i.lines[0].vat.rate = 10)],
  ['SE', 'other text instead of F-skatt', (i) => (i.seller.taxId = 'F-skatt')],
  ['SE', 'payment means 31', (i) => (i.payment.meansCode = '31')],
  ['IT', 'no address', (i) => (i.seller.address = { country: 'IT' })],
  ['IT', 'codice fiscale too short', (i) => (i.seller.taxId = '0074311')],
  ['IT', 'partita IVA with a wrong check digit', (i) => (i.seller.endpoint.id = 'IT00743110158')],
  ['IT', 'IPA code with 5 characters', (i) => (i.buyer.endpoint.id = 'ABC12')],
  ['IT', 'malformed codice fiscale', (i) => (i.buyer.endpoint = { scheme: '0210', id: 'RSSMRA' })],
  ['IS', 'no kennitala', (i) => [drop(i.seller, 'companyId', 'companyIdScheme'), drop(i.buyer, 'companyId', 'companyIdScheme')]],
  ['IS', 'no streets', (i) => [drop(i.seller.address, 'street'), drop(i.buyer.address, 'street')]],
  ['IS', 'payment means 42 with an IBAN', (i) => (i.payment.meansCode = '42')],
  ['LU', 'VAT number with wrong check digits', (i) => (i.seller.vatId = 'LU26375246')],
  ['LU', 'matricule with a wrong check digit', (i) => (i.seller.companyId = '19952400113')],
];

describe('the official examples of Peppol BIS Billing 3.1.0', () => {
  const dir = join(VENDOR, 'peppol-3.1.0', 'examples');
  const app = createApp({ transport: new SandboxAccessPoint(1), log: () => {} });
  it.each(readdirSync(dir))('%s is accepted, and still passes after a round trip', async (file) => {
    const xml = readFileSync(join(dir, file), 'utf8');
    const res = await app.request('/v1/inbound/validate', { method: 'POST', headers: { 'content-type': 'application/xml' }, body: xml });
    const checked = (await res.json()) as any;
    expect(checked.errors).toEqual([]);
    expect(checked.valid).toBe(true);
    expect(peppolSchematron(toUbl(parseUbl(xml).invoice).xml).filter((f) => f.flag === 'fatal')).toEqual([]);
  });
});

describe('one fault at a time: the engine and the official Schematron name the same rules', () => {
  it.each(FAULTS)('%s: %s', (country, _what, change) => {
    const inv = invoiceFor(country);
    change(inv);
    const { engine, official } = compare(inv);
    expect(engine).toEqual(official);
    expect(official.errors.length + official.warnings.length).toBeGreaterThan(0);
  });

  it('tells Greek sellers that the MARK number is missing', () => {
    const inv = { ...structuredClone(domestic), seller: P('Aigaio A.E.', 'GR', { vatId: 'EL094259216', endpoint: { scheme: '9933', id: '094259216' } }) };
    expect(compare(inv).official.errors).toContain('GR-R-004-1');
    expect(validateInvoice(inv).errors.map((e) => e.rule)).toEqual(['GR-R-004-1']);
  });

  it('only warns about malformed identifiers outside Peppol', () => {
    const inv = { ...invoiceFor('NL'), profile: 'en16931' as const };
    inv.seller.companyId = '1234';
    const r = validateInvoice(inv);
    expect(r.errors).toEqual([]);
    expect(r.warnings.map((w) => w.rule)).toEqual(['PEPPOL-COMMON-R054']);
  });
});
