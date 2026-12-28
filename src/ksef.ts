import { computeTotals, lineNet, normaliseVat } from './calc';
import { dec, formatCents, formatDec, roundRatio, SCALE } from './decimal';
import type { Address, InvoiceInput, Party, Totals, VatSpec } from './model';
import type { Issue } from './validate';
import { el, serialise } from './xml';

// Poland's KSeF: structured invoice FA(3) (schema 1-0E, mandatory since February 2026),
// generated from the same JSON invoice. FA(3) is a national format, not EN 16931:
// VAT is reported as totals per rate band (P_13_x net, P_14_x VAT) and the
// "Adnotacje" block carries the statutory annotations.

export const FA3_NS = 'http://crd.gov.pl/wzor/2025/06/25/13775/';
export const FA3_FORM = { systemCode: 'FA (3)', schemaVersion: '1-0E', value: 'FA' } as const;

/** Polish tax id (NIP) check digit: weights 6,5,7,2,3,4,5,6,7, sum mod 11. */
export function isNip(nip: string): boolean {
  if (!/^\d{10}$/.test(nip)) return false;
  const w = [6, 5, 7, 2, 3, 4, 5, 6, 7];
  const s = w.reduce((acc, x, i) => acc + x * Number(nip[i]), 0) % 11;
  return s !== 10 && s === Number(nip[9]);
}

/** "PL5260250274" or "526-025-02-74" → "5260250274". */
const nipOf = (vatId?: string) => (vatId ?? '').toUpperCase().replace(/^PL/, '').replace(/[\s-]/g, '');

/**
 * FA(3) rate code and band for an EN 16931 VAT category and rate.
 * Bands: 1 = 23/22 %, 2 = 8/7 %, 3 = 5 %, 4 = 4/3 % (taxi flat rate),
 * then the zero-rated, exempt, out-of-scope and reverse-charge totals.
 */
export function plRate(vat: VatSpec): { code: string; net: string; vat?: string } | undefined {
  const r = vat.rate;
  switch (vat.category) {
    case 'S':
      if (r === 23 || r === 22) return { code: String(r), net: 'P_13_1', vat: 'P_14_1' };
      if (r === 8 || r === 7) return { code: String(r), net: 'P_13_2', vat: 'P_14_2' };
      if (r === 5) return { code: '5', net: 'P_13_3', vat: 'P_14_3' };
      if (r === 4 || r === 3) return { code: String(r), net: 'P_13_4', vat: 'P_14_4' };
      return undefined;
    case 'Z':
      return { code: '0 KR', net: 'P_13_6_1' };
    case 'K':
      return { code: '0 WDT', net: 'P_13_6_2' };
    case 'G':
      return { code: '0 EX', net: 'P_13_6_3' };
    case 'E':
      return { code: 'zw', net: 'P_13_7' };
    case 'O':
      return { code: 'np I', net: 'P_13_8' };
    case 'AE':
      return { code: 'oo', net: 'P_13_10' };
    default:
      return undefined;
  }
}

const BAND_ORDER = ['P_13_1', 'P_13_2', 'P_13_3', 'P_13_4', 'P_13_5', 'P_13_6_1', 'P_13_6_2', 'P_13_6_3', 'P_13_7', 'P_13_8', 'P_13_9', 'P_13_10', 'P_13_11'];
const EU = new Set([
  'AT',
  'BE',
  'BG',
  'CY',
  'CZ',
  'DE',
  'DK',
  'EE',
  'EL',
  'GR',
  'ES',
  'FI',
  'FR',
  'HR',
  'HU',
  'IE',
  'IT',
  'LT',
  'LU',
  'LV',
  'MT',
  'NL',
  'PT',
  'RO',
  'SE',
  'SI',
  'SK',
  'XI',
]);

/** Polish-specific checks on top of the EN 16931 engine rules. */
export function checkPoland(inv: InvoiceInput): Issue[] {
  const errors: Issue[] = [];
  const err = (rule: string, path: string, message: string) => errors.push({ rule, path, message });
  if (!isNip(nipOf(inv.seller?.vatId))) err('KSEF-NIP', 'seller.vatId', "KSeF needs the seller's Polish NIP (PL + 10 digits with a valid check digit).");
  const bv = (inv.buyer?.vatId ?? '').toUpperCase();
  if (bv.startsWith('PL') && !isNip(nipOf(bv))) err('KSEF-NIP', 'buyer.vatId', "The buyer's Polish NIP fails its check digit.");
  if (inv.currency !== 'PLN' && inv.taxCurrency?.code !== 'PLN')
    err('KSEF-PLN', 'taxCurrency', 'Invoices in a foreign currency must also give the VAT in PLN: taxCurrency { code: "PLN", rate } (the NBP rate).');
  if (inv.allowances?.length || inv.charges?.length)
    err('KSEF-AC', 'allowances', 'FA(3) has no document-level allowances or charges that change the VAT base; put discounts and surcharges on the lines.');
  (inv.lines ?? []).forEach((l, i) => {
    if (l?.vat && !plRate(normaliseVat(l.vat)))
      err(
        'KSEF-RATE',
        `lines[${i}].vat`,
        `VAT ${l.vat.category} ${l.vat.rate ?? ''}% is not a Polish rate (23, 22, 8, 7, 5, 4, 3, 0, exempt, reverse charge, out of scope).`,
      );
  });
  if (inv.type === 'credit-note' && !inv.precedingInvoice)
    err('KSEF-KOR', 'precedingInvoice', 'A correction (KOR) must reference the corrected invoice: number and issue date.');
  if (inv.precedingInvoice && !inv.precedingInvoice.issueDate) err('KSEF-KOR', 'precedingInvoice.issueDate', 'Give the issue date of the corrected invoice.');
  return errors;
}

export interface Fa3Result {
  xml: string;
  totals: Totals;
}

/**
 * Builds FA(3) XML. Call validateInvoice() and checkPoland() first. A credit note
 * becomes a correction (KOR) using the difference method: lines and totals are negative.
 */
export function toFa3(inv: InvoiceInput, opts: { now?: Date; systemInfo?: string } = {}): Fa3Result {
  const totals = computeTotals(inv);
  const kor = inv.type === 'credit-note';
  const sign = kor ? -1n : 1n;
  const money = (cents: bigint) => formatCents(sign * cents);
  const now = (opts.now ?? new Date()).toISOString().replace(/\.\d{3}Z$/, 'Z');
  const rateIn = inv.taxCurrency?.code === 'PLN' ? dec(inv.taxCurrency.rate) : undefined;

  // Net and VAT per FA(3) band.
  const bands = new Map<string, { net: bigint; vat: bigint; vatField?: string }>();
  for (const b of totals.breakdown) {
    const r = plRate(normaliseVat(b.vat))!;
    const cur = bands.get(r.net) ?? { net: 0n, vat: 0n, vatField: r.vat };
    cur.net += b.taxable;
    cur.vat += b.tax;
    bands.set(r.net, cur);
  }
  const bandEls = BAND_ORDER.flatMap((name) => {
    const b = bands.get(name);
    if (!b) return [];
    const out = [el(name, money(b.net))];
    if (b.vatField) {
      out.push(el(b.vatField, money(b.vat)));
      // VAT converted to PLN for foreign-currency invoices (P_14_xW).
      if (rateIn !== undefined) out.push(el(`${b.vatField}W`, formatCents(sign * roundRatio(b.vat * rateIn, SCALE))));
    }
    return out;
  });

  const exempt = totals.breakdown.find((b) => b.vat.category === 'E');
  const exemptReason = exempt ? normaliseVat(exempt.vat).exemptionReason : undefined;
  const reverse = totals.breakdown.some((b) => b.vat.category === 'AE');
  const p = inv.payment;
  const means = { '10': '1', '48': '2', '54': '2', '55': '2', '20': '4', '30': '6', '31': '6', '58': '6', '42': '6', '68': '7' } as Record<string, string>;

  const root = el('Faktura', [
    el('Naglowek', [
      el('KodFormularza', FA3_FORM.value, { kodSystemowy: FA3_FORM.systemCode, wersjaSchemy: FA3_FORM.schemaVersion }),
      el('WariantFormularza', '3'),
      el('DataWytworzeniaFa', now),
      el('SystemInfo', opts.systemInfo ?? 'eu-einvoice'),
    ]),
    el('Podmiot1', [
      el('DaneIdentyfikacyjne', [el('NIP', nipOf(inv.seller.vatId)), el('Nazwa', inv.seller.name)]),
      address('Adres', inv.seller.address),
      inv.seller.contact && el('DaneKontaktowe', [el('Email', inv.seller.contact.email), el('Telefon', inv.seller.contact.phone)]),
    ]),
    el('Podmiot2', [
      el('DaneIdentyfikacyjne', [...buyerId(inv.buyer), el('Nazwa', inv.buyer.name)]),
      address('Adres', inv.buyer.address),
      inv.buyer.contact && el('DaneKontaktowe', [el('Email', inv.buyer.contact.email), el('Telefon', inv.buyer.contact.phone)]),
      // Not a local government unit (JST) or a VAT group member (GV).
      el('JST', '2'),
      el('GV', '2'),
    ]),
    el('Fa', [
      el('KodWaluty', inv.currency),
      el('P_1', inv.issueDate),
      el('P_2', inv.number),
      inv.period?.start && inv.period.end
        ? el('OkresFa', [el('P_6_Od', inv.period.start), el('P_6_Do', inv.period.end)])
        : inv.delivery?.date && inv.delivery.date !== inv.issueDate && el('P_6', inv.delivery.date),
      ...bandEls,
      el('P_15', money(totals.taxInclusive)),
      rateIn !== undefined && el('KursWalutyZ', formatDec(rateIn, 0)),
      el('Adnotacje', [
        el('P_16', inv.cashAccounting ? '1' : '2'), // cash accounting method
        el('P_17', '2'), // self-billing
        el('P_18', reverse ? '1' : '2'), // reverse charge
        el('P_18A', '2'), // split payment
        el('Zwolnienie', exempt ? [el('P_19', '1'), el('P_19A', exemptReason ?? 'Zwolnienie z podatku VAT')] : [el('P_19N', '1')]),
        el('NoweSrodkiTransportu', [el('P_22N', '1')]),
        el('P_23', '2'), // simplified triangular procedure
        el('PMarzy', [el('P_PMarzyN', '1')]),
      ]),
      el('RodzajFaktury', kor ? 'KOR' : 'VAT'),
      kor && el('PrzyczynaKorekty', inv.note ?? 'Korekta'),
      kor && el('TypKorekty', '1'),
      kor &&
        el('DaneFaKorygowanej', [
          el('DataWystFaKorygowanej', inv.precedingInvoice!.issueDate),
          el('NrFaKorygowanej', inv.precedingInvoice!.number),
          ...(inv.precedingInvoice!.ksefNumber ? [el('NrKSeF', '1'), el('NrKSeFFaKorygowanej', inv.precedingInvoice!.ksefNumber)] : [el('NrKSeFN', '1')]),
        ]),
      !kor && inv.note && el('DodatkowyOpis', [el('Klucz', 'Uwagi'), el('Wartosc', inv.note)]),
      ...inv.lines.map((l, i) => {
        const r = plRate(normaliseVat(l.vat))!;
        const qty = dec(l.quantity);
        const base = dec(l.priceBaseQuantity ?? 1);
        return el('FaWiersz', [
          el('NrWierszaFa', String(i + 1)),
          el('P_7', l.description ? `${l.name} – ${l.description}` : l.name),
          el('Indeks', l.sellerItemId),
          el('P_8A', unitPl(l.unitCode)),
          el('P_8B', formatDec(kor ? -qty : qty, 0)),
          el('P_9A', formatDec((dec(l.unitPrice) * SCALE) / base)),
          el('P_11', money(lineNet(l))),
          el('P_12', r.code),
        ]);
      }),
      p &&
        el('Platnosc', [
          inv.dueDate && el('TerminPlatnosci', [el('Termin', inv.dueDate)]),
          el('FormaPlatnosci', means[p.meansCode ?? '30'] ?? '6'),
          p.iban && el('RachunekBankowy', [el('NrRB', p.iban.replace(/\s+/g, '').toUpperCase()), el('SWIFT', p.bic)]),
        ]),
      (inv.orderReference || inv.contractReference) &&
        el('WarunkiTransakcji', [
          inv.contractReference && el('Umowy', [el('NrUmowy', inv.contractReference)]),
          inv.orderReference && el('Zamowienia', [el('NrZamowienia', inv.orderReference)]),
        ]),
    ]),
  ])!;
  root.attrs = { xmlns: FA3_NS };
  return { xml: `<?xml version="1.0" encoding="UTF-8"?>\n${serialise(root)}\n`, totals };
}

function address(name: string, a: Address | undefined) {
  if (!a) return null;
  const line2 = [a.postalCode, a.city].filter(Boolean).join(' ');
  return el(name, [
    el('KodKraju', a.country),
    el('AdresL1', [a.street, a.additionalStreet].filter(Boolean).join(', ') || line2),
    el('AdresL2', a.street ? line2 : undefined),
  ]);
}

/** Buyer identification: Polish NIP, EU VAT number, other tax id, or none. */
function buyerId(p: Party) {
  const v = (p.vatId ?? '').toUpperCase().replace(/\s+/g, '');
  if (v.startsWith('PL') || /^\d{10}$/.test(v)) return [el('NIP', nipOf(v))];
  const cc = v.slice(0, 2);
  if (v && EU.has(cc)) return [el('KodUE', cc), el('NrVatUE', v.slice(2))];
  if (v || p.companyId) return [el('KodKraju', p.address.country), el('NrID', v || p.companyId!)];
  return [el('BrakID', '1')];
}

function unitPl(code?: string): string {
  return (
    (
      {
        C62: 'szt.',
        H87: 'szt.',
        EA: 'szt.',
        HUR: 'godz.',
        DAY: 'dni',
        MON: 'mies.',
        KGM: 'kg',
        MTR: 'm',
        LTR: 'l',
        MTK: 'm2',
        MTQ: 'm3',
        KWH: 'kWh',
        SET: 'kpl.',
      } as Record<string, string>
    )[code ?? 'C62'] ?? code!
  );
}
