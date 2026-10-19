import { normaliseVat } from '../src/calc';
import type { InvoiceInput } from '../src/model';

/** What the parser should give back: the input with engine defaults applied. */
export function normalised(inv: InvoiceInput, profile: InvoiceInput['profile'] = 'peppol'): InvoiceInput {
  const copy = structuredClone(inv) as any;
  copy.type ??= 'invoice';
  copy.profile = inv.profile ?? profile;
  const fixVat = (v: any) => {
    const n: any = normaliseVat(v);
    for (const k of Object.keys(n)) if (n[k] === undefined) delete n[k];
    return n;
  };
  copy.lines = copy.lines.map((l: any, i: number) => {
    const { exemptionReason: _r, exemptionReasonCode: _c, ...vat } = fixVat(l.vat);
    return {
      ...l,
      id: l.id ?? String(i + 1),
      unitCode: l.unitCode ?? 'C62',
      vat,
      allowances: l.allowances?.map((a: any) => ({ ...a })),
    };
  });
  for (const l of copy.lines) if (!l.allowances) delete l.allowances;
  for (const key of ['allowances', 'charges'])
    if (copy[key]) copy[key] = copy[key].map((a: any) => ({ ...a, vat: (({ exemptionReason: _r, exemptionReasonCode: _c, ...v }) => v)(fixVat(a.vat)) }));
  if (copy.payment) {
    copy.payment.meansCode ??= '30';
    if (copy.payment.iban) copy.payment.iban = copy.payment.iban.replace(/\s+/g, '');
  }
  for (const p of [copy.seller, copy.buyer]) if (p.vatId === undefined) delete p.vatId;
  return copy;
}
