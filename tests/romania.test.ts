import { describe, expect, it } from 'vitest';
import { toUbl } from '../src/ubl';
import { parseUbl } from '../src/parse';
import { validateInvoice } from '../src/validate';
import { schematron, ublXsd } from './conformance';
import { normalised } from './normalise';
import { romania, romaniaEur } from './fixtures';

// RO e-Factura checked with ANAF's official CIUS-RO Schematron 1.0.9 (which includes
// the EN 16931 rules), SHA-256-pinned in scripts/fetch-rules.mjs.
describe.each(Object.entries({ romania, romaniaEur }))('CIUS-RO: %s', (_n, inv) => {
  const { xml } = toUbl(inv);
  it('is accepted by the engine', () => expect(validateInvoice(inv)).toMatchObject({ valid: true, errors: [] }));
  it('declares CIUS-RO 1.0.1', () => expect(xml).toContain('urn:efactura.mfinante.ro:CIUS-RO:1.0.1'));
  it('is schema-valid', async () => expect(await ublXsd(xml)).toEqual([]));
  it('passes the ANAF CIUS-RO Schematron', () => expect(schematron('cius-ro.sef.json', xml).filter((f) => f.flag === 'fatal')).toEqual([]));
  it('round-trips', () => {
    const { taxCurrency, ...parsed } = parseUbl(xml).invoice;
    const { taxCurrency: expected, ...want } = normalised(inv);
    expect(parsed).toEqual(want);
    expect(taxCurrency?.code).toBe(expected?.code);
  });
});

describe('CIUS-RO rules', () => {
  it('EUR invoices carry the VAT total in RON', () => {
    const { xml, totals } = toUbl(romaniaEur);
    expect(xml).toContain('<cbc:TaxCurrencyCode>RON</cbc:TaxCurrencyCode>');
    expect(totals.taxTotalAccounting).toBe(0n);
  });

  it('the ANAF harness catches a Bucharest city that is not a sector (BR-RO-101)', () => {
    const bad = { ...romania, buyer: { ...romania.buyer, address: { ...romania.buyer.address, city: 'București' } } };
    expect(schematron('cius-ro.sef.json', toUbl(bad).xml).map((f) => f.id)).toContain('BR-RO-101');
  });

  it('reports the Romanian rules as JSON errors before generating XML', () => {
    const bad = {
      ...romania,
      number: 'FACT-A',
      currency: 'EUR',
      buyer: { ...romania.buyer, vatId: undefined, address: { ...romania.buyer.address, subdivision: 'B', city: 'București' } },
    };
    const ids = validateInvoice(bad).errors.map((e) => e.rule);
    expect(ids).toEqual(expect.arrayContaining(['BR-RO-010', 'BR-RO-030', 'BR-RO-111', 'BR-RO-120']));
  });
});
