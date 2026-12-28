// Croatia's eRačun (Fiskalizacija 2.0): the HR CIUS 2025 with its extension. On top of
// EN 16931 it asks for the time of issue, the person issuing (operator), a product code
// from the KPD 2025 classification on every line, a national VAT label, and an extension
// block that separates amounts outside VAT. Specification and validators:
// https://porezna.gov.hr/fiskalizacija/bezgotovinski-racuni/eracun
import { centsFrom, dec, formatCents, formatDec, roundRatio, SCALE } from './decimal';
import { computeTotals, lineNet, normaliseVat } from './calc';
import { isOib } from './identifiers';
import KPD from './kpd.json' with { type: 'json' };
import type { AllowanceCharge, InvoiceInput, Party, VatSpec } from './model';
import { el, type XNode } from './xml';

type Report = (rule: string, path: string, message: string) => void;
const blank = (s: unknown) => typeof s !== 'string' || s.trim() === '';

// ---------- KPD 2025 ----------

/** The amended classification applies from this date (Narodne novine 119/2026). */
export const KPD_CHANGE = '2027-01-01';
const current = new Map(KPD.current.split('\n').map((l) => l.split('\t') as [string, string]));
const removed = new Map(Object.entries(KPD.removed));
const added = new Set(KPD.added);

/** The name of a KPD code in force on a date, or undefined when the code does not exist then. */
export function kpdName(code: string, date: string): string | undefined {
  if (date < KPD_CHANGE) return removed.get(code) ?? (added.has(code) ? undefined : current.get(code));
  return current.get(code);
}

const fold = (s: string) => s.toLowerCase().replaceAll('đ', 'd').normalize('NFD').replace(/\p{M}/gu, '');

/** Finds KPD codes by number or by words of their Croatian name, best matches first. */
export function searchKpd(query: string, date: string, limit = 20): Array<{ code: string; name: string }> {
  const list = date < KPD_CHANGE ? [...current, ...removed].filter(([code]) => !added.has(code)) : [...current];
  const q = fold(query).trim();
  if (/^[\d.]+$/.test(q))
    return list
      .filter(([code]) => code.startsWith(q))
      .map(([code, name]) => ({ code, name }))
      .sort((a, b) => a.code.localeCompare(b.code))
      .slice(0, limit);
  const words = q.split(/[^\p{L}\d]+/u).filter((w) => w.length > 1);
  if (!words.length) return [];
  // Croatian words change their endings: "softver" should find "softvera", "usluga" find "usluge".
  const terms = words.map((w) => {
    const stem = w.length > 5 ? w.slice(0, -2) : w.length > 3 ? w.slice(0, -1) : w;
    return { w, stem, start: new RegExp(`(^|[^\\p{L}])${stem}`, 'u') };
  });
  const find = (every: boolean) => {
    const hits: Array<{ code: string; name: string; score: number }> = [];
    for (const [code, name] of list) {
      const text = fold(name);
      const scores = terms.map(({ w, stem, start }) => (start.test(text) ? (text.includes(w) ? 3 : 2) : text.includes(stem) ? 1 : 0));
      if (every ? scores.includes(0) : !scores.some((s) => s > 1)) continue;
      // Subcontracting positions share their names with the real product, so they come last.
      const score = scores.reduce<number>((a, b) => a + b, 0) - name.length / 400 - (text.startsWith('podugovarateljski') ? 2 : 0);
      hits.push({ code, name, score });
    }
    return hits;
  };
  // Every word if possible, any of them otherwise.
  const all = find(true);
  const some = all.length ? all : find(false);
  // Nothing at all: the word may be built on a listed one ("programiranje" on "programski").
  if (!some.length && words.some((w) => w.length > 6))
    return searchKpd(
      words
        .filter((w) => w.length > 6)
        .map((w) => w.slice(0, 6))
        .join(' '),
      date,
      limit,
    );
  return some
    .sort((a, b) => b.score - a.score || a.code.localeCompare(b.code))
    .slice(0, limit)
    .map(({ code, name }) => ({ code, name }));
}

// ---------- VAT labels (HR-TB-2) ----------

/** Amounts passed on outside VAT: category E in EN 16931, O in the Croatian breakdown. */
const PASS_THROUGH: Record<string, { scheme: string; reason?: string }> = {
  'HR:POVNAK': { scheme: 'OTH', reason: 'Povratna naknada' },
  'HR:PP': { scheme: 'LOC', reason: 'Porez na potrošnju' },
  'HR:PPMV': { scheme: 'CAR', reason: 'Posebni porez na motorna vozila' },
  'HR:N': { scheme: 'VAT' },
};
const LABELS: Record<string, string> = { Z: 'HR:Z', K: 'HR:K', G: 'HR:G', AE: 'HR:AE', E: 'HR:E', O: 'HR:O' };
const REASONS: Record<string, string> = {
  AE: 'Prijenos porezne obveze',
  K: 'Isporuka unutar EU',
  G: 'Izvoz',
  O: 'Ne podliježe oporezivanju PDV-om',
};
const VAT_RATES = [25, 13, 5];

export function croatianVat(raw: VatSpec): VatSpec {
  const vat = normaliseVat(raw);
  const label = raw.label ?? (vat.category === 'S' ? `HR:PDV${vat.rate}` : LABELS[vat.category]);
  if (label) vat.label = label;
  if (!raw.exemptionReason) {
    const reason = PASS_THROUGH[label ?? '']?.reason ?? REASONS[vat.category];
    if (reason) vat.exemptionReason = reason;
  }
  return vat;
}

const oibOf = (p: Party) => [p.vatId, p.taxId].map((id) => id?.replace(/^HR/, '')).find((id) => id && isOib(id));

/** Fills in what follows from the rest of a Croatian invoice: labels, reasons, process and OIB-based addresses. */
export function prepareCroatian(inv: InvoiceInput): InvoiceInput {
  const party = (p: Party): Party => {
    if (!p || typeof p !== 'object' || p.address?.country !== 'HR') return p;
    const oib = oibOf(p);
    if (!oib) return p;
    return { ...p, endpoint: p.endpoint ?? { scheme: '9934', id: oib }, companyId: p.companyId ?? oib };
  };
  const vat = (v: VatSpec) => (v && typeof v === 'object' && typeof v.category === 'string' ? croatianVat(v) : v);
  const ac = (a: AllowanceCharge) => (a?.vat ? { ...a, vat: vat(a.vat) } : a);
  return {
    ...inv,
    process: inv.process ?? (inv.type !== 'credit-note' ? 'P1' : inv.precedingInvoice ? 'P10' : 'P9'),
    seller: party(inv.seller),
    buyer: party(inv.buyer),
    ...(Array.isArray(inv.lines) ? { lines: inv.lines.map((l) => (l && typeof l === 'object' ? { ...l, vat: vat(l.vat) } : l)) } : {}),
    ...(Array.isArray(inv.allowances) ? { allowances: inv.allowances.map(ac) } : {}),
    ...(Array.isArray(inv.charges) ? { charges: inv.charges.map(ac) } : {}),
  };
}

/** "#HR:PP#Porez na potrošnju": how pass-through amounts are named outside the Croatian block. */
export const tagged = (vat: VatSpec | undefined, reason: string | undefined) =>
  vat?.label && vat.label in PASS_THROUGH && reason ? `#${vat.label}#${reason}` : reason;
export const untagged = (reason: string | undefined) => reason?.replace(/^#HR:[A-Z]+#/, '');

/** The invoice whose exemption reasons are tagged, for the EN 16931 breakdown. */
export function withTaggedReasons(inv: InvoiceInput): InvoiceInput {
  const vat = (v: VatSpec): VatSpec => ({ ...v, exemptionReason: tagged(v, v.exemptionReason) });
  const ac = (a: AllowanceCharge) => (a.vat ? { ...a, vat: vat(a.vat) } : a);
  return { ...inv, lines: inv.lines.map((l) => ({ ...l, vat: vat(l.vat) })), allowances: inv.allowances?.map(ac), charges: inv.charges?.map(ac) };
}

// ---------- extension block ----------

export const HR_NS = {
  ext: 'urn:oasis:names:specification:ubl:schema:xsd:CommonExtensionComponents-2',
  hrextac: 'urn:mfin.gov.hr:schema:xsd:HRExtensionAggregateComponents-1',
};
export const CASH_ACCOUNTING = 'Obračun po naplaćenoj naknadi';

/** ext:UBLExtensions with HRFISK20Data; only when there is something the core invoice cannot say. */
export function croatianExtension(inv: InvoiceInput): XNode | null {
  const groups = new Map<string, { vat: VatSpec; taxable: bigint }>();
  const add = (vat: VatSpec, amount: bigint) => {
    const key = [vat.category, vat.rate, vat.label, vat.exemptionReason, vat.exemptionReasonCode].join('|');
    const g = groups.get(key) ?? { vat, taxable: 0n };
    g.taxable += amount;
    groups.set(key, g);
  };
  for (const l of inv.lines) add(l.vat, lineNet(l));
  for (const a of inv.allowances ?? []) if (a.vat) add(a.vat, -centsFrom(a.amount));
  for (const c of inv.charges ?? []) if (c.vat) add(c.vat, centsFrom(c.amount));

  const exempt = [...groups.values()].some((g) => g.vat.category === 'E');
  if (!exempt && !inv.cashAccounting) return null;

  const money = (name: string, cents: bigint) => el(name, formatCents(cents), { currencyID: inv.currency });
  const subtotals = [...groups.values()].map(({ vat, taxable }) => {
    const outside = PASS_THROUGH[vat.label ?? ''];
    const category = outside ? 'O' : vat.category;
    return { vat, category, scheme: outside?.scheme ?? 'VAT', taxable, tax: vat.rate ? roundRatio(taxable * dec(vat.rate), 100n * SCALE) : 0n };
  });
  const outOfScope = subtotals.filter((s) => s.category === 'O').reduce((sum, s) => sum + s.taxable, 0n);

  return el('ext:UBLExtensions', [
    el('ext:UBLExtension', [
      el('ext:ExtensionContent', [
        el('hrextac:HRFISK20Data', [
          inv.cashAccounting && el('hrextac:HRObracunPDVPoNaplati', CASH_ACCOUNTING),
          exempt &&
            el('hrextac:HRTaxTotal', [
              money(
                'cbc:TaxAmount',
                subtotals.reduce((sum, s) => sum + s.tax, 0n),
              ),
              ...subtotals.map((s) =>
                el('hrextac:HRTaxSubtotal', [
                  money('cbc:TaxableAmount', s.taxable),
                  money('cbc:TaxAmount', s.tax),
                  el('hrextac:HRTaxCategory', [
                    el('cbc:ID', s.category),
                    el('cbc:Name', s.vat.label),
                    el('cbc:Percent', formatDec(dec(s.vat.rate ?? 0))),
                    el('cbc:TaxExemptionReasonCode', s.vat.exemptionReasonCode),
                    el('cbc:TaxExemptionReason', s.vat.exemptionReason),
                    el('hrextac:HRTaxScheme', [el('cbc:ID', s.scheme)]),
                  ]),
                ]),
              ),
            ]),
          exempt &&
            el('hrextac:HRLegalMonetaryTotal', [
              money('cbc:TaxExclusiveAmount', computeTotals(inv).taxExclusive - outOfScope),
              money('hrextac:OutOfScopeOfVATAmount', outOfScope),
            ]),
        ]),
      ]),
    ]),
  ]);
}

// ---------- rules ----------

/** HR CIUS 2025 rules (HR-BR-…) for client-supplied data. Runs on the prepared invoice. */
export function checkCroatia(inv: InvoiceInput, err: Report, warn: Report) {
  const credit = inv.type === 'credit-note';
  if (typeof inv.number === 'string' && /\s/.test(inv.number))
    err('HR-BR-1', 'number', 'A Croatian invoice number must not contain spaces, for example 12-P1-1.');
  if (typeof inv.issueDate === 'string' && inv.issueDate < '2026-01-01') err('HR-BR-40', 'issueDate', 'eRačun in this format starts on 1 January 2026.');
  if (typeof inv.issueTime !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(inv.issueTime))
    err('HR-BR-2', 'issueTime', 'A Croatian invoice needs the time of issue as HH:MM:SS, for example 14:05:00.');
  if (typeof inv.process !== 'string' || !/^(P[1-9]|P1[0-2]|P99:.{1,196})$/.test(inv.process))
    err('HR-BR-34', 'process', 'The business process must be P1 to P12, or P99: followed by the code the buyer uses.');
  if (inv.precedingInvoice && !inv.precedingInvoice.issueDate)
    err('HR-BR-6', 'precedingInvoice.issueDate', 'Croatia also needs the issue date of the invoice being corrected.');
  if ((inv.contractReference?.length ?? 0) > 1024) err('HR-BR-43', 'contractReference', 'At most 1,024 characters in Croatia.');

  for (const [key, label, rule] of [
    ['seller', 'Seller', 'HR-BR-7'],
    ['buyer', 'Buyer', 'HR-BR-10'],
  ] as const) {
    const p = inv[key];
    if (!p || typeof p !== 'object') continue;
    if (p.address?.country === 'HR')
      for (const field of ['vatId', 'taxId'] as const)
        if (p[field] !== undefined && !isOib(String(p[field]).replace(/^HR/, '')))
          err('HR-BR-53', `${key}.${field}`, `${label} OIB is not valid. It has 11 digits, and the last one is a check digit.`);
    if (!p.endpoint) err(rule, `${key}.endpoint`, `${label} electronic address is required: scheme 9934 with the OIB.`);
  }
  const op = inv.seller?.operator;
  if (blank(op?.name)) err('HR-BR-37', 'seller.operator.name', 'Croatia needs the name of the person issuing the invoice (operator).');
  if (blank(op?.id) || !isOib(op!.id)) err('HR-BR-9', 'seller.operator.id', 'Croatia needs the valid OIB of the person issuing the invoice (operator).');

  const label = (v: VatSpec | undefined, path: string) => {
    if (!v || typeof v !== 'object') return;
    if (v.category === 'S' && !VAT_RATES.includes(v.rate ?? 0)) err('HR-BR-CL-1', `${path}.rate`, 'Croatian VAT rates are 25, 13 and 5 %.');
    else if (v.category !== 'S' && v.label && v.label !== LABELS[v.category] && !(v.category === 'E' && v.label in PASS_THROUGH))
      err('HR-BR-CL-1', `${path}.label`, `${v.label} does not go with VAT category ${v.category}. HR:POVNAK, HR:PP, HR:PPMV and HR:N go with category E.`);
    else if (v.category === 'S' && v.label !== `HR:PDV${v.rate}`) err('HR-BR-CL-1', `${path}.label`, `The label for ${v.rate} % VAT is HR:PDV${v.rate}.`);
    if (['L', 'M'].includes(v.category)) err('HR-BR-CL-1', `${path}.category`, 'This VAT category is not used in Croatia.');
    if (!inv.buyer?.vatId && ['S', 'Z', 'E', 'AE'].includes(v.category))
      err(
        `HR-BR-${v.category}-${path.startsWith('lines') ? 1 : path.startsWith('allowances') ? 2 : 3}`,
        'buyer.vatId',
        'Croatia needs the buyer VAT number: HR and the OIB.',
      );
  };
  (Array.isArray(inv.allowances) ? inv.allowances : []).forEach((a, i) => {
    label(a?.vat, `allowances[${i}].vat`);
  });
  (Array.isArray(inv.charges) ? inv.charges : []).forEach((c, i) => {
    label(c?.vat, `charges[${i}].vat`);
  });

  const date = typeof inv.issueDate === 'string' ? inv.issueDate : KPD_CHANGE;
  (Array.isArray(inv.lines) ? inv.lines : []).forEach((l, i) => {
    if (!l || typeof l !== 'object') return;
    const path = `lines[${i}]`;
    label(l.vat, `${path}.vat`);
    if ((l.name?.length ?? 0) > 1024) err('HR-BR-46', `${path}.name`, 'At most 1,024 characters in Croatia.');
    if ((l.description?.length ?? 0) > 4096) err('HR-BR-47', `${path}.description`, 'At most 4,096 characters in Croatia.');
    const at = (l.classifications ?? []).findIndex((c) => c?.scheme === 'CG');
    if (at < 0) {
      if (!credit) err('HR-BR-25', `${path}.classifications`, 'Each line needs a KPD 2025 product code: { scheme: "CG", code: "62.20.20" }.');
      return;
    }
    const code = String(l.classifications![at].code ?? '');
    if (kpdName(code, date)) {
      if (date < KPD_CHANGE && removed.has(code))
        warn('HR-KPD-2027', `${path}.classifications[${at}].code`, `KPD ${code} is withdrawn on 1 January 2027. Choose another code for later invoices.`);
      return;
    }
    err(
      'HR-BR-CL-2',
      `${path}.classifications[${at}].code`,
      removed.has(code)
        ? `KPD ${code} was withdrawn on 1 January 2027.`
        : added.has(code)
          ? `KPD ${code} exists only from 1 January 2027.`
          : `${code || 'This'} is not a KPD 2025 code. Codes have six digits, for example 62.20.20.`,
    );
  });
}
