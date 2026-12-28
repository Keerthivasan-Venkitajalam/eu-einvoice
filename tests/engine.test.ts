import { describe, expect, it } from 'vitest';
import { computeTotals, lineNet } from '../src/calc';
import { centsFrom, dec, formatCents, roundRatio } from '../src/decimal';
import { isBelgianEnterpriseNumber, isBelgianVat, isIban, smlHostname } from '../src/identifiers';
import { totalsJson } from '../src/app';
import { toCii } from '../src/cii';
import { parseUbl } from '../src/parse';
import { parseCii } from '../src/parse-cii';
import { toUbl } from '../src/ubl';
import { validateInvoice } from '../src/validate';
import { domestic, exempt, intraCommunity, notSubject, reverseCharge, seller } from './fixtures';

describe('decimal arithmetic', () => {
  it('is exact where floats are not', () => {
    expect(formatCents(centsFrom(0.1) + centsFrom(0.2))).toBe('0.30');
    expect(formatCents(centsFrom(1.005))).toBe('1.01'); // 1.005 * 100 = 100.49999… in floats
    expect(dec('12.5')).toBe(12_500_000_000n);
    expect(() => dec('1e')).toThrow();
  });

  it('rounds like XPath round(): half towards +infinity', () => {
    expect(roundRatio(5n, 2n)).toBe(3n);
    expect(roundRatio(-5n, 2n)).toBe(-2n);
    expect(roundRatio(-7n, 2n)).toBe(-3n);
  });
});

describe('totals (EN 16931 calculation model)', () => {
  it('computes line nets with base quantities and line allowances', () => {
    expect(formatCents(lineNet(domestic.lines[1]))).toBe('0.50'); // 3 × 0.3333 = 0.9999 → 1.00, − 0.50
    expect(formatCents(lineNet(domestic.lines[3]))).toBe('31.00'); // 2500 × 12.40 / 1000
  });

  it('matches the hand-computed domestic invoice', () => {
    const t = totalsJson(computeTotals(domestic));
    expect(t).toMatchObject({
      lineExtension: '2091.46',
      allowanceTotal: '25.00',
      chargeTotal: '12.50',
      taxExclusive: '2078.96',
      taxTotal: '412.59',
      taxInclusive: '2491.55',
      prepaid: '100.00',
      payable: '2391.55',
    });
    expect(t.vatBreakdown).toEqual([
      { category: 'S', rate: 21, taxable: '1919.00', tax: '402.99' },
      { category: 'S', rate: 6, taxable: '159.96', tax: '9.60' },
    ]);
  });

  it('fills exemption reasons and zero rates for exempt categories', () => {
    const t = computeTotals(reverseCharge);
    expect(t.breakdown[0].vat).toMatchObject({ category: 'AE', rate: 0, exemptionReasonCode: 'VATEX-EU-AE' });
    expect(formatCents(t.taxTotal)).toBe('0.00');
    expect(computeTotals(notSubject).breakdown[0].vat.rate).toBeUndefined();
  });
});

describe('identifiers', () => {
  it('checks Belgian enterprise and VAT numbers', () => {
    expect(isBelgianEnterpriseNumber('0123456749')).toBe(true);
    expect(isBelgianEnterpriseNumber('0123456748')).toBe(false);
    expect(isBelgianEnterpriseNumber('123456749')).toBe(false);
    expect(isBelgianVat('BE0765432146')).toBe(true);
    expect(isBelgianVat('BE0765432147')).toBe(false);
  });

  it('checks IBANs', () => {
    expect(isIban('BE68 5390 0754 7034')).toBe(true);
    expect(isIban('NL91ABNA0417164300')).toBe(true);
    expect(isIban('BE68539007547035')).toBe(false);
  });

  it('derives the Peppol SML hostname', () => {
    const a = smlHostname('0208', '0123456749');
    expect(a).toMatch(/^[A-Z2-7]{52}\.iso6523-actorid-upis\.edelivery\.tech\.ec\.europa\.eu$/);
    expect(smlHostname('9925', 'be0123456749')).toBe(smlHostname('9925', 'BE0123456749')); // case-insensitive
    expect(smlHostname('0208', '0123456749', 'acc.edelivery.tech.ec.europa.eu')).toContain('.acc.');
  });
});

describe('validation rules', () => {
  const rules = (inv: unknown) => validateInvoice(inv).errors.map((e) => e.rule);
  const clone = <T>(x: T): T => structuredClone(x);

  it('accepts the valid fixtures without errors', () => {
    for (const inv of [domestic, reverseCharge, intraCommunity, exempt, notSubject]) {
      expect(validateInvoice(inv).errors).toEqual([]);
    }
  });

  it('rejects non-objects', () => {
    expect(rules(null)).toEqual(['SCHEMA']);
    expect(rules([])).toEqual(['SCHEMA']);
  });

  it.each([
    ['BR-02', (i: any) => (i.number = '')],
    ['BR-03', (i: any) => (i.issueDate = '2026-02-30')],
    ['BR-05', (i: any) => (i.currency = 'EURO')],
    [
      'PEPPOL-EN16931-R003',
      (i: any) => {
        delete i.buyerReference;
        delete i.orderReference;
      },
    ],
    ['BR-06', (i: any) => (i.seller.name = ' ')],
    ['BR-11', (i: any) => (i.buyer.address.country = 'XX')],
    ['PEPPOL-EN16931-R010', (i: any) => delete i.buyer.endpoint],
    ['BE-0208', (i: any) => (i.seller.endpoint.id = '0123.456.749')],
    ['BE-VAT', (i: any) => (i.buyer.vatId = 'BE0765432147')],
    ['BR-16', (i: any) => (i.lines = [])],
    ['BR-25', (i: any) => (i.lines[0].name = '')],
    ['BR-27', (i: any) => (i.lines[0].unitPrice = -1)],
    ['BR-S-05', (i: any) => (i.lines[0].vat = { category: 'S', rate: 0 })],
    ['BR-CO-04', (i: any) => (i.lines[0].vat = { category: 'X' })],
    ['BR-42', (i: any) => (i.lines[1].allowances = [{ amount: 1 }])],
    ['BR-DEC-24', (i: any) => (i.lines[1].allowances = [{ amount: 1.001, reason: 'x' }])],
    ['BR-33', (i: any) => (i.allowances = [{ amount: 1, vat: { category: 'S', rate: 21 } }])],
    ['BR-32', (i: any) => (i.allowances = [{ amount: 1, reason: 'x' }])],
    ['ENGINE-IBAN', (i: any) => (i.payment.iban = 'BE68539007547035')],
    [
      'BR-CO-25',
      (i: any) => {
        delete i.dueDate;
        delete i.payment.terms;
      },
    ],
    [
      'ENGINE-LINEID',
      (i: any) => {
        i.lines[0].id = 'A';
        i.lines[1].id = 'A';
      },
    ],
    ['BR-29', (i: any) => (i.period = { start: '2026-09-30', end: '2026-09-01' })],
    ['BR-57', (i: any) => (i.delivery = { date: '2026-09-30', address: { city: 'Gent' } })],
    [
      'BR-CO-26',
      (i: any) => {
        i.seller = { ...i.seller, vatId: undefined, companyId: undefined };
      },
    ],
  ])('reports %s', (rule, mutate) => {
    const inv = clone(domestic);
    mutate(inv);
    expect(rules(inv)).toContain(rule);
  });

  it('rejects malformed document-level dates with a path', () => {
    const check = (mutate: (i: any) => void, path: string) => {
      const inv = clone(domestic);
      mutate(inv);
      expect(validateInvoice(inv).errors).toContainEqual(expect.objectContaining({ rule: 'SCHEMA', path }));
    };
    check((i) => (i.period = { start: '2026-13-01' }), 'period.start');
    check((i) => (i.delivery = { ...i.delivery, date: 'soon' }), 'delivery.date');
    check((i) => (i.precedingInvoice = { number: 'X', issueDate: '14-10-2026' }), 'precedingInvoice.issueDate');
  });

  it('applies VAT category rules', () => {
    expect(rules({ ...clone(reverseCharge), buyer: { ...reverseCharge.buyer, vatId: undefined } })).toContain('BR-AE-02');
    expect(rules({ ...clone(intraCommunity), delivery: undefined })).toEqual(expect.arrayContaining(['BR-IC-11', 'BR-IC-12']));
    const mixed = clone(notSubject);
    mixed.lines.push({ name: 'x', quantity: 1, unitPrice: 1, vat: { category: 'S', rate: 21 } });
    expect(rules(mixed)).toContain('BR-O-11');
    expect(rules({ ...clone(exempt), lines: [{ name: 'x', quantity: 1, unitPrice: 1, vat: { category: 'E' } }] })).toContain('BR-E-10');
    expect(rules({ ...clone(domestic), seller: { ...seller, vatId: undefined } })).toContain('BR-S-02');
  });

  it('warns rather than fails on unusual but legal input', () => {
    const inv = clone(domestic);
    inv.dueDate = '2026-10-01';
    const r = validateInvoice(inv);
    expect(r.valid).toBe(true);
    expect(r.warnings.map((w) => w.rule)).toContain('ENGINE-DUE');
  });

  it('checks codes against the complete official lists', () => {
    const inv = clone(domestic) as any;
    inv.lines[0].unitCode = 'PCS';
    inv.lines[1].vat = { category: 'E', exemptionReasonCode: 'VATEX-NOPE' };
    inv.allowances[0].reasonCode = 'AA';
    inv.charges[0].reasonCode = '95';
    inv.currency = 'BGN'; // Bulgaria joined the euro in January 2026
    inv.buyer.endpoint = { scheme: '9999', id: '1' };
    expect(rules(inv)).toEqual(expect.arrayContaining(['BR-CL-23', 'BR-CL-22', 'BR-CL-19', 'BR-CL-20', 'BR-05', 'BR-CL-25']));
    // Uncommon but listed.
    expect(rules({ ...clone(domestic), lines: [{ name: 'Barrels', quantity: 2, unitCode: 'BLL', unitPrice: 80, vat: { category: 'S', rate: 21 } }] })).toEqual(
      [],
    );
  });

  it('joins different exemption reasons under one VAT category', () => {
    const inv = clone(exempt);
    inv.lines[0].vat = { category: 'E', exemptionReason: 'Education', exemptionReasonCode: 'VATEX-EU-132' };
    inv.lines[1].vat = { category: 'E', exemptionReason: 'Health care' };
    const e = computeTotals(inv).breakdown.find((b) => b.vat.category === 'E')!;
    expect(e.vat).toMatchObject({ exemptionReason: 'Education; Health care' });
    expect(e.vat.exemptionReasonCode).toBeUndefined();
  });

  it('accepts a local tax number instead of a VAT number (BT-32), in both syntaxes', () => {
    const inv = { ...clone(domestic), seller: { ...seller, vatId: undefined, taxId: '22/815/08150' } };
    expect(validateInvoice(inv).errors).toEqual([]);
    expect(parseUbl(toUbl(inv).xml).invoice.seller.taxId).toBe('22/815/08150');
    expect(parseCii(toCii(inv).xml).invoice.seller.taxId).toBe('22/815/08150');
  });
});
