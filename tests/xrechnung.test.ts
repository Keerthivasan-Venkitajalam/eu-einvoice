import { describe, expect, it } from 'vitest';
import { toCii } from '../src/cii';
import { toUbl } from '../src/ubl';
import { validateInvoice } from '../src/validate';
import { ciiXsd, schematron, ublXsd } from './conformance';
import { xrechnung } from './fixtures';

// XRechnung 3.0 checked with the KoSIT rules (release 2.6.0, XRechnung 3.0.2)
// on top of the CEN EN 16931 rules, in both syntaxes.

describe('XRechnung', () => {
  it('the engine accepts the invoice', () => {
    expect(validateInvoice(xrechnung)).toMatchObject({ valid: true, errors: [] });
  });

  describe('UBL', () => {
    const { xml } = toUbl(xrechnung);
    it('declares XRechnung 3.0', () => expect(xml).toContain('urn:xeinkauf.de:kosit:xrechnung_3.0'));
    it('is schema-valid', async () => expect(await ublXsd(xml)).toEqual([]));
    it('passes CEN EN 16931', () => expect(schematron('en16931-ubl.sef.json', xml).filter((f) => f.flag === 'fatal')).toEqual([]));
    it('passes KoSIT XRechnung (BR-DE)', () => expect(schematron('xrechnung-ubl.sef.json', xml).filter((f) => f.flag === 'fatal')).toEqual([]));
  });

  describe('CII', () => {
    const { xml } = toCii(xrechnung);
    it('is schema-valid', async () => expect(await ciiXsd(xml)).toEqual([]));
    it('passes CEN EN 16931', () => expect(schematron('en16931-cii.sef.json', xml).filter((f) => f.flag === 'fatal')).toEqual([]));
    it('passes KoSIT XRechnung (BR-DE)', () => expect(schematron('xrechnung-cii.sef.json', xml).filter((f) => f.flag === 'fatal')).toEqual([]));
  });

  it('the KoSIT harness catches a missing seller contact (BR-DE-2)', () => {
    const { xml } = toUbl({ ...xrechnung, seller: { ...xrechnung.seller, contact: undefined } });
    expect(schematron('xrechnung-ubl.sef.json', xml).map((f) => f.id)).toContain('BR-DE-2');
  });

  it('reports the German rules as JSON errors before generating XML', () => {
    const bad = { ...xrechnung, buyerReference: undefined, seller: { ...xrechnung.seller, contact: { name: 'J' } }, payment: { meansCode: '58' } };
    const ids = validateInvoice(bad).errors.map((e) => e.rule);
    expect(ids).toEqual(expect.arrayContaining(['BR-DE-15', 'BR-DE-6', 'BR-DE-7', 'BR-DE-23-a']));
  });

  it('Peppol rules are not applied to plain EN 16931 invoices', () => {
    const { errors } = validateInvoice({
      ...xrechnung,
      profile: 'en16931',
      buyerReference: undefined,
      seller: { ...xrechnung.seller, endpoint: undefined },
      buyer: { ...xrechnung.buyer, endpoint: undefined },
    });
    expect(errors).toEqual([]);
  });
});
