import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  checkInvoiceResponse,
  describeResponse,
  type InvoiceResponseInput,
  InvoiceResponseParseError,
  parseInvoiceResponse,
  toInvoiceResponse,
} from '../src/invoice-response';
import { schematron, ublXsd } from './conformance';

const examples = join(import.meta.dirname, '..', 'vendor', 'peppol-ir', 'examples');
const fatal = (xml: string) => schematron('peppol-t111.sef.json', xml).filter((a) => a.flag === 'fatal');

const buyer = { endpoint: { scheme: '0208', id: '0123456749' }, name: 'Brouwerij De Leeuw BV', identifier: { scheme: '0208', id: '0123456749' } };
const seller = { endpoint: { scheme: '0208', id: '0765432146' }, name: 'Atelier Mertens BV' };
const base: InvoiceResponseInput = {
  id: 'IR-2026-0001',
  issueDate: '2026-10-15',
  sender: buyer,
  receiver: seller,
  code: 'AB',
  invoice: { id: 'INV-2026-0042', issueDate: '2026-10-14' },
};

const cases: Record<string, InvoiceResponseInput> = {
  acknowledged: base,
  accepted: { ...base, code: 'AP', note: 'Approved for payment' },
  'under query': {
    ...base,
    code: 'UQ',
    issueTime: '09:30:00',
    sender: { ...buyer, contact: { name: 'Accounts payable', email: 'ap@deleeuw.example' } },
    clarifications: [
      { type: 'reason', code: 'REF', text: 'The order reference is missing.', conditions: [{ attributeId: 'BT-13', description: 'PO-778' }] },
      { type: 'action', code: 'PIN' },
    ],
  },
  rejected: {
    ...base,
    code: 'RE',
    clarifications: [
      { type: 'reason', code: 'LEG', text: 'Our VAT number is wrong.' },
      { type: 'action', code: 'NIN' },
    ],
  },
  'partially paid': {
    ...base,
    code: 'PD',
    effectiveDate: '2026-10-30',
    clarifications: [{ type: 'reason', code: 'PPD', text: '500.00 EUR paid, 120.00 EUR withheld.' }],
  },
  'credit note requested': {
    ...base,
    code: 'CA',
    invoice: { id: 'INV-2026-0042', typeCode: '380' },
    clarifications: [
      { type: 'reason', code: 'QTY', text: 'Delivered 2 units, invoiced 5.' },
      { type: 'action', code: 'CNP' },
    ],
    issuer: { name: 'Factoring NV', identifier: { scheme: '0208', id: '0765432146' } },
  },
};

describe.each(Object.entries(cases))('Invoice Response: %s', (_n, input) => {
  const xml = toInvoiceResponse(input);
  it('passes the input checks', () => expect(checkInvoiceResponse(input).errors).toEqual([]));
  it('is valid against the UBL 2.1 ApplicationResponse schema', async () => expect(await ublXsd(xml, 'application-response')).toEqual([]));
  it('passes the Peppol T111 Schematron', () => expect(fatal(xml)).toEqual([]));
  it('reads back to the same content', () => expect(parseInvoiceResponse(xml)).toMatchObject(JSON.parse(JSON.stringify(input))));
});

describe('the official Peppol examples', () => {
  const files = readdirSync(examples).filter((f) => f.endsWith('.xml'));
  it('are all present (13 use cases and the full example)', () => expect(files.length).toBe(14));
  it.each(files)('%s: parses, passes our checks, and survives a round trip through the Schematron', (f) => {
    const xml = readFileSync(join(examples, f), 'utf8');
    expect(fatal(xml)).toEqual([]);
    const parsed = parseInvoiceResponse(xml);
    expect(checkInvoiceResponse(parsed).errors).toEqual([]);
    expect(fatal(toInvoiceResponse(parsed))).toEqual([]);
  });
  it('reads the rejection use case', () => {
    const r = parseInvoiceResponse(readFileSync(join(examples, 'T111-uc004a-Invoice is rejected.xml'), 'utf8'));
    expect(r).toMatchObject({ code: 'RE', invoice: { id: 'inv021', typeCode: '380' }, sender: { endpoint: { scheme: '0196', id: '6963495890' } } });
    expect(describeResponse(r)).toBe(
      'Invoice Response RE (Rejected: will not be processed): REF References incorrect — A textual explanation for why the invoice is being rejected. E.g. PO reference is missing.',
    );
  });
});

describe('T111 rules on the input', () => {
  const rules = (r: InvoiceResponseInput) => checkInvoiceResponse(r).errors.map((e) => e.rule);
  it('R001: CA, UQ and RE need a clarification', () => {
    for (const code of ['CA', 'UQ', 'RE'] as const) expect(rules({ ...base, code })).toContain('PEPPOL-T111-R001');
    // …and the Schematron agrees.
    expect(fatal(toInvoiceResponse({ ...base, code: 'RE' })).map((a) => a.id)).toContain('PEPPOL-T111-R001');
  });
  it('R004/R005: PPD only with PD, and with an explanation', () => {
    expect(rules({ ...base, code: 'AP', clarifications: [{ type: 'reason', code: 'PPD', text: 'x' }] })).toContain('PEPPOL-T111-R005');
    expect(rules({ ...base, code: 'PD', clarifications: [{ type: 'reason', code: 'PPD' }] })).toContain('PEPPOL-T111-R004');
  });
  it('R006/R007: codes must come from the list they claim', () => {
    expect(rules({ ...base, code: 'RE', clarifications: [{ type: 'action', code: 'REF' }] })).toContain('PEPPOL-T111-R006');
    expect(rules({ ...base, code: 'RE', clarifications: [{ type: 'reason', code: 'NIN' }] })).toContain('PEPPOL-T111-R007');
    expect(fatal(toInvoiceResponse({ ...base, code: 'RE', clarifications: [{ type: 'action', code: 'REF' }] })).map((a) => a.id)).toContain('PEPPOL-T111-R006');
  });
  it('R002: an "other" clarification should be explained', () => {
    const r = checkInvoiceResponse({ ...base, code: 'RE', clarifications: [{ type: 'reason', code: 'OTH' }] });
    expect(r.valid).toBe(true);
    expect(r.warnings.map((w) => w.rule)).toEqual(['PEPPOL-T111-R002']);
  });
  it('rejects unknown codes, missing parties and bad dates', () => {
    expect(rules({ ...base, code: 'XX' as never })).toContain('PEPPOL-T111-B03001');
    expect(rules({ ...base, sender: { ...buyer, endpoint: { scheme: '', id: '' } } })).toContain('PEPPOL-T111-B00801');
    expect(rules({ ...base, issueDate: '15.10.2026' })).toContain('PEPPOL-T111-B00104');
    expect(rules({ ...base, receiver: { ...seller, endpoint: { scheme: '0208', id: '0123456789' } } })).toContain('PEPPOL-COMMON-R043');
  });
  it('a text-only status explains but does not clarify CA, UQ or RE', () => {
    expect(rules({ ...base, code: 'IP', clarifications: [{ type: 'reason', text: 'Goods not received yet.' }] })).toEqual([]);
    expect(rules({ ...base, code: 'UQ', clarifications: [{ type: 'reason', text: 'Why?' }] })).toContain('PEPPOL-T111-R001');
    expect(rules({ ...base, code: 'IP', clarifications: [{ type: 'reason' }] })).toContain('IR-EMPTY');
  });
  it('refuses documents that are not Invoice Responses', () => {
    expect(() => parseInvoiceResponse('<Invoice/>')).toThrow(InvoiceResponseParseError);
    expect(() => parseInvoiceResponse(toInvoiceResponse(base).replace(':invoice_response:3', ':order_response:3'))).toThrow(/CustomizationID/);
  });
});
