import { DEFAULT_EXEMPTIONS } from './codes';
import { centsFrom, dec, roundRatio, SCALE } from './decimal';
import type { InvoiceInput, Line, Totals, VatSpec } from './model';

/**
 * EN 16931 has one breakdown per VAT category and rate, so different exemption reasons under one
 * of them are joined. A code only survives when every part has the same one.
 */
function mergeReasons(a: VatSpec, b: VatSpec): VatSpec {
  if (a.exemptionReason === b.exemptionReason && a.exemptionReasonCode === b.exemptionReasonCode) return a;
  const texts = [a, b].flatMap((v) => (v.exemptionReason ?? v.exemptionReasonCode ?? '').split('; ')).filter(Boolean);
  const out = { ...a, exemptionReason: [...new Set(texts)].join('; ') || undefined };
  if (a.exemptionReasonCode !== b.exemptionReasonCode) delete out.exemptionReasonCode;
  return out;
}

/** Fills in defaults the client may omit: exemption reasons for AE/K/G/O, line ids. */
export function normaliseVat(vat: VatSpec): VatSpec {
  const def = DEFAULT_EXEMPTIONS[vat.category];
  const out: VatSpec = { ...vat };
  if (vat.category === 'O') delete out.rate;
  else if (['Z', 'E', 'AE', 'K', 'G'].includes(vat.category) && out.rate === undefined) out.rate = 0;
  if (def && !out.exemptionReason && !out.exemptionReasonCode) {
    out.exemptionReason = def.reason;
    out.exemptionReasonCode = def.code;
  }
  return out;
}

const vatKey = (v: VatSpec) => `${v.category}|${v.rate === undefined ? '' : dec(v.rate).toString()}`;

/** BT-131: quantity × (net price ÷ base quantity) − line allowances + line charges, rounded to cents. */
export function lineNet(line: Line): bigint {
  const qty = dec(line.quantity);
  const price = dec(line.unitPrice);
  const base = dec(line.priceBaseQuantity ?? 1);
  // qty·price/base in cents = qty·price·100 / (base·SCALE)
  const gross = roundRatio(qty * price * 100n, base * SCALE);
  const allowances = (line.allowances ?? []).reduce((s, a) => s + centsFrom(a.amount), 0n);
  const charges = (line.charges ?? []).reduce((s, c) => s + centsFrom(c.amount), 0n);
  return gross - allowances + charges;
}

/** Computes every EN 16931 total from the lines, allowances and charges. */
export function computeTotals(inv: InvoiceInput): Totals {
  const lines = inv.lines.map((l, i) => ({ id: l.id ?? String(i + 1), net: lineNet(l) }));
  const lineExtension = lines.reduce((s, l) => s + l.net, 0n);
  const allowanceTotal = (inv.allowances ?? []).reduce((s, a) => s + centsFrom(a.amount), 0n);
  const chargeTotal = (inv.charges ?? []).reduce((s, c) => s + centsFrom(c.amount), 0n);

  // BG-23: one breakdown per VAT category and rate.
  const groups = new Map<string, { vat: VatSpec; taxable: bigint }>();
  const add = (vat: VatSpec, amount: bigint) => {
    const v = normaliseVat(vat);
    const key = vatKey(v);
    const g = groups.get(key) ?? { vat: v, taxable: 0n };
    g.vat = mergeReasons(g.vat, v);
    g.taxable += amount;
    groups.set(key, g);
  };
  inv.lines.forEach((l, i) => {
    add(l.vat, lines[i].net);
  });
  for (const a of inv.allowances ?? []) if (a.vat) add(a.vat, -centsFrom(a.amount));
  for (const c of inv.charges ?? []) if (c.vat) add(c.vat, centsFrom(c.amount));

  const breakdown = [...groups.values()].map(({ vat, taxable }) => {
    // BR-CO-17: VAT amount = taxable amount × rate / 100, rounded to two decimals.
    const tax = vat.rate === undefined ? 0n : roundRatio(taxable * dec(vat.rate), 100n * SCALE);
    return { vat: vat as Totals['breakdown'][number]['vat'], taxable, tax };
  });

  const taxExclusive = lineExtension - allowanceTotal + chargeTotal;
  const taxTotal = breakdown.reduce((s, b) => s + b.tax, 0n);
  const taxInclusive = taxExclusive + taxTotal;
  const prepaid = inv.prepaidAmount ? centsFrom(inv.prepaidAmount) : 0n;
  // BT-111: total VAT in the accounting currency.
  const taxTotalAccounting = inv.taxCurrency ? roundRatio(taxTotal * dec(inv.taxCurrency.rate), SCALE) : undefined;
  return {
    taxTotalAccounting,
    lines,
    lineExtension,
    allowanceTotal,
    chargeTotal,
    taxExclusive,
    taxTotal,
    taxInclusive,
    prepaid,
    payable: taxInclusive - prepaid,
    breakdown,
  };
}
