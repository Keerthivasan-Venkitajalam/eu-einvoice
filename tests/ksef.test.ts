import { describe, expect, it } from 'vitest';
import { checkPoland, isNip, toFa3 } from '../src/ksef';
import { validateInvoice } from '../src/validate';
import { fa3Xsd } from './conformance';
import { poland, polandCorrection, polandEur } from './fixtures';

const now = new Date('2026-10-14T10:00:00Z');

describe.each(Object.entries({ poland, polandEur, polandCorrection }))('KSeF FA(3): %s', (_n, inv) => {
  it('passes the engine and Polish checks', () => {
    expect(validateInvoice(inv).errors).toEqual([]);
    expect(checkPoland(inv)).toEqual([]);
  });
  it('is valid against the official FA(3) schema', async () => expect(await fa3Xsd(toFa3(inv, { now }).xml)).toEqual([]));
});

describe('FA(3) content', () => {
  it('reports net and VAT per Polish rate band', () => {
    const { xml } = toFa3(poland, { now });
    expect(xml).toContain('<P_13_1>2160.00</P_13_1>');
    expect(xml).toContain('<P_14_1>496.80</P_14_1>');
    expect(xml).toContain('<P_13_2>850.00</P_13_2>');
    expect(xml).toContain('<P_14_2>68.00</P_14_2>');
    expect(xml).toContain('<P_13_7>1500.00</P_13_7>');
    expect(xml).toContain('<P_19A>art. 43 ust. 1 pkt 29 lit. b ustawy o VAT</P_19A>');
    expect(xml).toContain('<P_15>5074.80</P_15>');
  });
  it('a foreign-currency WDT carries the EU VAT number and the PLN rate', () => {
    const { xml } = toFa3(polandEur, { now });
    expect(xml).toContain('<KodUE>DE</KodUE>');
    expect(xml).toContain('<P_13_6_2>2455.00</P_13_6_2>');
    expect(xml).toContain('<KursWalutyZ>4.2715</KursWalutyZ>');
  });
  it('a correction is KOR with negative differences', () => {
    const { xml } = toFa3(polandCorrection, { now });
    expect(xml).toContain('<RodzajFaktury>KOR</RodzajFaktury>');
    expect(xml).toContain('<NrFaKorygowanej>FV/2026/10/0042</NrFaKorygowanej>');
    expect(xml).toContain('<P_15>-93.96</P_15>');
  });
  it('checks NIPs and Polish constraints', () => {
    expect(isNip('5260250274')).toBe(true);
    expect(isNip('5260250275')).toBe(false);
    const rules = checkPoland({
      ...poland,
      seller: { ...poland.seller, vatId: 'PL1234567890' },
      currency: 'EUR',
      lines: [{ ...poland.lines[0], vat: { category: 'S', rate: 19 } }],
    }).map((e) => e.rule);
    expect(rules).toEqual(expect.arrayContaining(['KSEF-NIP', 'KSEF-PLN', 'KSEF-RATE']));
  });
});

describe('the FA(3) schema harness itself', () => {
  it('catches a missing mandatory element and a bad rate code', async () => {
    const { xml } = toFa3(poland, { now });
    expect((await fa3Xsd(xml.replace(/\s*<JST>2<\/JST>/, ''))).length).toBeGreaterThan(0);
    expect((await fa3Xsd(xml.replace('<P_12>23</P_12>', '<P_12>19</P_12>'))).length).toBeGreaterThan(0);
    expect((await fa3Xsd(xml.replace('<NIP>5260250274</NIP>', '<NIP>52602502</NIP>'))).length).toBeGreaterThan(0);
  });
});
