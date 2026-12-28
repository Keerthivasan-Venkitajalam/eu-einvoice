import { computeTotals, normaliseVat } from './calc';
import { ALLOWANCE_REASONS, CHARGE_REASONS, EAS, isCountry, isCurrency, PAYMENT_MEANS, UNITS, VAT_CATEGORIES, VATEX } from './codes';
import { checkCroatia, prepareCroatian } from './croatia';
import { hasAtMostTwoDecimals } from './decimal';
import { isBelgianVat, isBic, isIban, isVatIdShape } from './identifiers';
import type { Address, AllowanceCharge, InvoiceInput, Line, Party, VatSpec } from './model';
import { checkPeppol, identifierIssue } from './peppol-rules';
import { PROFILES, profileOf, type Profile } from './profiles';

export interface Issue {
  /** EN 16931 (BR-…), Peppol (PEPPOL-…) or engine rule id. */
  rule: string;
  /** JSON path into the input, e.g. lines[2].vat.rate */
  path: string;
  message: string;
}

export interface ValidationResult {
  valid: boolean;
  errors: Issue[];
  warnings: Issue[];
}

const isDate = (s: unknown): s is string => {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(s);
};
const isNum = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
const blank = (s: unknown) => typeof s !== 'string' || s.trim() === '';

/**
 * Checks an invoice before UBL is generated. Covers the EN 16931 business
 * rules that apply to data a client supplies (totals are computed by the
 * engine, so the BR-CO arithmetic rules hold by construction), the Peppol BIS
 * 3.0 rules including the national ones, the XRechnung, CIUS-RO and HR CIUS rules
 * for those profiles, and the check digits of company identifiers. The official Schematrons remain the authority;
 * the test suite runs them against the generated documents.
 */
export function validateInvoice(input: unknown): ValidationResult {
  const errors: Issue[] = [];
  const warnings: Issue[] = [];
  const err = (rule: string, path: string, message: string) => errors.push({ rule, path, message });
  const warn = (rule: string, path: string, message: string) => warnings.push({ rule, path, message });

  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    err('SCHEMA', '', 'The request body must be a JSON object.');
    return { valid: false, errors, warnings };
  }
  const profile = profileOf((input as InvoiceInput).profile);
  const inv = profile === 'hr' ? prepareCroatian(input as InvoiceInput) : (input as InvoiceInput);

  if (inv.type !== undefined && inv.type !== 'invoice' && inv.type !== 'credit-note') err('SCHEMA', 'type', 'type must be "invoice" or "credit-note".');
  if (inv.profile !== undefined && !PROFILES.includes(inv.profile)) err('SCHEMA', 'profile', `profile must be one of ${PROFILES.join(', ')}.`);
  if (blank(inv.number)) err('BR-02', 'number', 'An invoice must have an invoice number.');
  if (!isDate(inv.issueDate)) err('BR-03', 'issueDate', 'An invoice must have a valid issue date (YYYY-MM-DD).');
  if (inv.dueDate !== undefined && !isDate(inv.dueDate)) err('SCHEMA', 'dueDate', 'dueDate must be YYYY-MM-DD.');
  if (isDate(inv.dueDate) && isDate(inv.issueDate) && inv.type !== 'credit-note' && inv.dueDate < inv.issueDate)
    warn('ENGINE-DUE', 'dueDate', 'The due date is before the issue date.');
  if (blank(inv.currency) || !isCurrency(inv.currency)) err('BR-05', 'currency', 'The currency must be an ISO 4217 code such as EUR.');
  if (inv.period && typeof inv.period === 'object') {
    if (inv.period.start !== undefined && !isDate(inv.period.start)) err('SCHEMA', 'period.start', 'period.start must be YYYY-MM-DD.');
    if (inv.period.end !== undefined && !isDate(inv.period.end)) err('SCHEMA', 'period.end', 'period.end must be YYYY-MM-DD.');
    // BR-29: the invoicing period end date must not precede its start date.
    if (isDate(inv.period.start) && isDate(inv.period.end) && inv.period.end < inv.period.start)
      err('BR-29', 'period', 'The invoicing period end date is before its start date.');
  }

  // PEPPOL-EN16931-R003: buyer reference or purchase order reference.
  if (profile === 'peppol' && blank(inv.buyerReference) && blank(inv.orderReference))
    err('PEPPOL-EN16931-R003', 'buyerReference', 'Peppol requires a buyer reference or an order reference.');
  // BR-DE-15: the buyer reference (for public buyers, the Leitweg-ID) is mandatory.
  if (profile === 'xrechnung' && blank(inv.buyerReference))
    err('BR-DE-15', 'buyerReference', 'XRechnung requires the buyer reference (BT-10), e.g. the Leitweg-ID for public buyers.');

  for (const [key, label] of [
    ['seller', 'Seller'],
    ['buyer', 'Buyer'],
  ] as const) {
    checkParty(inv[key], key, label, profile, err, warn);
  }
  if (profile === 'xrechnung') checkXRechnung(inv, err, warn);
  if (profile === 'ro') checkRomania(inv, err);
  if (profile === 'hr') checkCroatia(inv, err, warn);
  if (inv.taxCurrency !== undefined) {
    if (!inv.taxCurrency || !isCurrency(inv.taxCurrency.code ?? ''))
      err('BR-CL-05', 'taxCurrency.code', 'taxCurrency.code must be an ISO 4217 code such as RON.');
    else if (inv.taxCurrency.code === inv.currency)
      err('PEPPOL-EN16931-R005', 'taxCurrency.code', 'The VAT accounting currency must differ from the invoice currency.');
    if (!isNum(inv.taxCurrency?.rate) || inv.taxCurrency.rate <= 0)
      err('ENGINE-RATE', 'taxCurrency.rate', 'taxCurrency.rate must be a positive exchange rate.');
  }
  if (
    inv.seller &&
    inv.buyer &&
    typeof inv.seller === 'object' &&
    typeof inv.buyer === 'object' &&
    inv.seller.endpoint &&
    inv.buyer.endpoint &&
    inv.seller.endpoint.scheme === inv.buyer.endpoint.scheme &&
    inv.seller.endpoint.id === inv.buyer.endpoint.id
  )
    warn('ENGINE-SELF', 'buyer.endpoint', 'Seller and buyer have the same Peppol address.');

  if (inv.type === 'credit-note' && !inv.precedingInvoice) warn('BR-55', 'precedingInvoice', 'A credit note should reference the invoice it corrects.');
  if (inv.precedingInvoice?.issueDate !== undefined && !isDate(inv.precedingInvoice.issueDate))
    err('SCHEMA', 'precedingInvoice.issueDate', 'precedingInvoice.issueDate must be YYYY-MM-DD.');

  if (inv.delivery && typeof inv.delivery === 'object') {
    if (inv.delivery.date !== undefined && !isDate(inv.delivery.date)) err('SCHEMA', 'delivery.date', 'delivery.date must be YYYY-MM-DD.');
    const da = inv.delivery.address;
    // BR-57: a deliver-to address, when given, must carry the deliver-to country code.
    if (da && typeof da === 'object' && (blank(da.country) || !isCountry(da.country)))
      err('BR-57', 'delivery.address.country', 'A deliver-to address must give the country as an ISO 3166-1 alpha-2 code.');
  }

  // BR-CO-26: the buyer must be able to identify the seller by its identifier (BT-29), legal registration id (BT-30) or VAT id (BT-31).
  if (inv.seller && typeof inv.seller === 'object' && blank(inv.seller.vatId) && blank(inv.seller.companyId) && blank(inv.seller.partyId))
    err('BR-CO-26', 'seller.vatId', 'The seller needs a VAT identifier (BT-31) or a legal registration id (BT-30) so the buyer can identify it.');

  if (!Array.isArray(inv.lines) || inv.lines.length === 0) {
    err('BR-16', 'lines', 'An invoice must have at least one line.');
  } else {
    const ids = new Set<string>();
    inv.lines.forEach((l, i) => {
      checkLine(l, `lines[${i}]`, err, warn);
      const id = l?.id ?? String(i + 1);
      if (ids.has(id)) err('ENGINE-LINEID', `lines[${i}].id`, `Line id ${id} is used twice.`);
      ids.add(id);
    });
  }

  for (const [i, a] of (inv.allowances ?? []).entries()) checkDocAllowance(a, `allowances[${i}]`, false, err);
  for (const [i, c] of (inv.charges ?? []).entries()) checkDocAllowance(c, `charges[${i}]`, true, err);
  if (inv.prepaidAmount !== undefined && (!isNum(inv.prepaidAmount) || !hasAtMostTwoDecimals(inv.prepaidAmount)))
    err('BR-DEC-16', 'prepaidAmount', 'prepaidAmount must be a number with at most two decimals.');

  checkPayment(inv, err, warn);
  if (errors.length === 0) checkVatRules(inv, err, warn);
  if (errors.length === 0 && profile === 'peppol') checkPeppol(inv, err, warn);

  return { valid: errors.length === 0, errors, warnings };
}

type Report = (rule: string, path: string, message: string) => void;

function checkParty(p: Party | undefined, path: string, label: string, profile: Profile, err: Report, warn: Report) {
  const seller = path === 'seller';
  if (!p || typeof p !== 'object') {
    err(seller ? 'BR-06' : 'BR-07', path, `${label} details are required.`);
    return;
  }
  if (blank(p.name)) err(seller ? 'BR-06' : 'BR-07', `${path}.name`, `${label} name is required.`);
  if (!p.address || typeof p.address !== 'object') {
    err(seller ? 'BR-08' : 'BR-10', `${path}.address`, `${label} postal address is required.`);
  } else if (blank(p.address.country) || !isCountry(p.address.country)) {
    err(seller ? 'BR-09' : 'BR-11', `${path}.address.country`, `${label} country must be an ISO 3166-1 alpha-2 code.`);
  } else if (seller && blank(p.address.city)) {
    warn('ENGINE-ADDR', `${path}.address.city`, 'Seller city is missing.');
  }

  // Peppol rejects malformed identifiers; elsewhere they are most likely a typing mistake.
  const identifier = (scheme: string | undefined, id: string | undefined, at: string) => {
    const r = identifierIssue(scheme, id);
    if (r) (!r.soft && (profile === 'peppol' || scheme === '0208') ? err : warn)(r.rule, at, r.message);
  };

  // PEPPOL-EN16931-R010 / R020 (also enforced by XRechnung 3.0): electronic addresses.
  if (!p.endpoint || blank(p.endpoint.id) || blank(p.endpoint.scheme)) {
    if (p.endpoint || profile === 'peppol' || profile === 'xrechnung')
      err(seller ? 'PEPPOL-EN16931-R020' : 'PEPPOL-EN16931-R010', `${path}.endpoint`, `${label} electronic address (endpoint scheme and id) is required.`);
  } else {
    if (!EAS.has(p.endpoint.scheme)) err('BR-CL-25', `${path}.endpoint.scheme`, `${p.endpoint.scheme} is not in the list of electronic address schemes (EAS).`);
    identifier(p.endpoint.scheme, p.endpoint.id, `${path}.endpoint.id`);
    if (p.endpoint.scheme === '9925' && !isBelgianVat(p.endpoint.id.toUpperCase()))
      err('BE-9925', `${path}.endpoint.id`, 'A 9925 endpoint must be a valid Belgian VAT number (BE + 10 digits).');
  }

  if (p.vatId !== undefined) {
    if (!isVatIdShape(p.vatId)) err('BR-CO-09', `${path}.vatId`, 'A VAT identifier must start with a two-letter country prefix.');
    else if (p.vatId.startsWith('BE') && !isBelgianVat(p.vatId)) err('BE-VAT', `${path}.vatId`, 'This Belgian VAT number fails its check digits.');
  }
  identifier(p.companyIdScheme, p.companyId, `${path}.companyId`);
  identifier(p.partyIdScheme, p.partyId, `${path}.partyId`);
  if (p.partyIdScheme !== undefined && !/^\d{4}$/.test(p.partyIdScheme))
    err('BR-CL-10', `${path}.partyIdScheme`, 'The scheme of a party identifier is a four-digit ISO 6523 code, such as 0088 for a GLN.');
  if (p.contact?.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.contact.email))
    warn('ENGINE-EMAIL', `${path}.contact.email`, 'The email address looks invalid.');
}

function checkVat(v: VatSpec | undefined, path: string, err: Report) {
  if (!v || typeof v !== 'object' || !VAT_CATEGORIES.has(v.category)) {
    err('BR-CO-04', `${path}.category`, 'Each line needs a VAT category: S, Z, E, AE, K, G, O, L or M.');
    return;
  }
  if (v.rate !== undefined && !isNum(v.rate)) err('SCHEMA', `${path}.rate`, 'rate must be a number.');
  if (v.category === 'S' && !(isNum(v.rate) && v.rate > 0)) err('BR-S-05', `${path}.rate`, 'Standard-rated (S) VAT needs a rate above 0.');
  if (['Z', 'E', 'AE', 'K', 'G'].includes(v.category) && isNum(v.rate) && v.rate !== 0)
    err(`BR-${v.category}-05`, `${path}.rate`, `VAT category ${v.category} must have a rate of 0.`);
  if (v.category === 'O' && v.rate !== undefined) err('BR-O-05', `${path}.rate`, 'Category O (not subject to VAT) must not have a rate.');
  if (v.exemptionReasonCode !== undefined && !VATEX.has(v.exemptionReasonCode.toUpperCase()))
    err('BR-CL-22', `${path}.exemptionReasonCode`, `${v.exemptionReasonCode} is not a VATEX code. Use one such as VATEX-EU-132, or give the reason as text.`);
}

function checkLine(l: Line, path: string, err: Report, _warn: Report) {
  if (!l || typeof l !== 'object') {
    err('SCHEMA', path, 'Each line must be an object.');
    return;
  }
  if (blank(l.name)) err('BR-25', `${path}.name`, 'Each line needs an item name.');
  if (!isNum(l.quantity)) err('BR-22', `${path}.quantity`, 'Each line needs a numeric quantity.');
  if (!isNum(l.unitPrice)) err('BR-26', `${path}.unitPrice`, 'Each line needs a numeric net price.');
  else if (l.unitPrice < 0) err('BR-27', `${path}.unitPrice`, 'The item net price must not be negative.');
  if (l.priceBaseQuantity !== undefined && !(isNum(l.priceBaseQuantity) && l.priceBaseQuantity > 0))
    err('ENGINE-BASEQTY', `${path}.priceBaseQuantity`, 'priceBaseQuantity must be a positive number.');
  if (l.unitCode !== undefined) {
    if (!UNITS.has(l.unitCode)) err('BR-CL-23', `${path}.unitCode`, 'unitCode must be a UN/ECE Recommendation 20 or 21 code, such as C62, HUR or KGM.');
  }
  checkVat(l.vat, `${path}.vat`, err);
  for (const [key, label] of [
    ['allowances', 'allowance'],
    ['charges', 'charge'],
  ] as const) {
    (l[key] ?? []).forEach((a, j) => {
      const p = `${path}.${key}[${j}]`;
      if (!isNum(a.amount) || !hasAtMostTwoDecimals(a.amount))
        err(key === 'allowances' ? 'BR-DEC-24' : 'BR-DEC-27', `${p}.amount`, `Line ${label} amounts need at most two decimals.`);
      if (!blank(a.reasonCode) && !(key === 'allowances' ? ALLOWANCE_REASONS : CHARGE_REASONS).has(a.reasonCode!))
        err(key === 'allowances' ? 'BR-CL-19' : 'BR-CL-20', `${p}.reasonCode`, `${a.reasonCode} is not a ${label} reason code.`);
      if (blank(a.reason) && blank(a.reasonCode)) err(key === 'allowances' ? 'BR-42' : 'BR-44', p, `A line ${label} needs a reason or reason code.`);
    });
  }
  if (l.period) {
    if (l.period.start && !isDate(l.period.start)) err('SCHEMA', `${path}.period.start`, 'Dates must be YYYY-MM-DD.');
    if (l.period.end && !isDate(l.period.end)) err('SCHEMA', `${path}.period.end`, 'Dates must be YYYY-MM-DD.');
    if (l.period.start && l.period.end && l.period.end < l.period.start) err('BR-30', `${path}.period`, 'The line period end is before its start.');
  }
}

function checkDocAllowance(a: AllowanceCharge, path: string, charge: boolean, err: Report) {
  if (!isNum(a?.amount) || !hasAtMostTwoDecimals(a.amount))
    err(charge ? 'BR-DEC-05' : 'BR-DEC-01', `${path}.amount`, 'Document allowance and charge amounts need at most two decimals.');
  if (blank(a?.reason) && blank(a?.reasonCode))
    err(charge ? 'BR-38' : 'BR-33', path, `A document-level ${charge ? 'charge' : 'allowance'} needs a reason or reason code.`);
  if (!blank(a?.reasonCode) && !(charge ? CHARGE_REASONS : ALLOWANCE_REASONS).has(a.reasonCode!))
    err(
      charge ? 'BR-CL-20' : 'BR-CL-19',
      `${path}.reasonCode`,
      `${a.reasonCode} is not a ${charge ? 'charge (UNCL7161)' : 'discount (UNCL5189)'} reason code.`,
    );
  if (!a?.vat) err(charge ? 'BR-37' : 'BR-32', `${path}.vat`, `A document-level ${charge ? 'charge' : 'allowance'} needs a VAT category.`);
  else checkVat(a.vat, `${path}.vat`, err);
}

function checkPayment(inv: InvoiceInput, err: Report, warn: Report) {
  const p = inv.payment;
  if (p) {
    if (p.meansCode !== undefined && !PAYMENT_MEANS.has(p.meansCode))
      err('BR-CL-16', 'payment.meansCode', 'payment.meansCode must be a UNCL4461 code such as 30 or 58.');
    if (p.iban !== undefined && !isIban(p.iban)) err('ENGINE-IBAN', 'payment.iban', 'The IBAN fails its checksum.');
    if (p.bic !== undefined && !isBic(p.bic)) err('ENGINE-BIC', 'payment.bic', 'The BIC is not well-formed.');
    if (['30', '58'].includes(p.meansCode ?? '30') && !p.iban)
      warn('BR-50', 'payment.iban', 'A credit transfer should include the account (IBAN) to pay into.');
  }
}

/** ISO 3166-2:RO county codes (CIUS-RO 1.0.9 list). */
export const RO_COUNTIES = new Set([
  'RO-AB',
  'RO-AG',
  'RO-AR',
  'RO-B',
  'RO-BC',
  'RO-BH',
  'RO-BN',
  'RO-BR',
  'RO-BT',
  'RO-BV',
  'RO-BZ',
  'RO-CJ',
  'RO-CL',
  'RO-CS',
  'RO-CT',
  'RO-CV',
  'RO-DB',
  'RO-DJ',
  'RO-GJ',
  'RO-GL',
  'RO-GR',
  'RO-HD',
  'RO-HR',
  'RO-IF',
  'RO-IL',
  'RO-IS',
  'RO-MH',
  'RO-MM',
  'RO-MS',
  'RO-NT',
  'RO-OT',
  'RO-PH',
  'RO-SB',
  'RO-SJ',
  'RO-SM',
  'RO-SV',
  'RO-TL',
  'RO-TM',
  'RO-TR',
  'RO-VL',
  'RO-VN',
  'RO-VS',
]);
const RO_SECTORS = new Set(['SECTOR1', 'SECTOR2', 'SECTOR3', 'SECTOR4', 'SECTOR5', 'SECTOR6']);

/** CIUS-RO (ANAF) rules that apply to client-supplied data. */
function checkRomania(inv: InvoiceInput, err: Report) {
  if (typeof inv.number === 'string' && !/[0-9]/.test(inv.number)) err('BR-RO-010', 'number', 'Romanian invoice numbers must contain at least one digit.');
  if (inv.currency && inv.currency !== 'RON' && inv.taxCurrency?.code !== 'RON')
    err('BR-RO-030', 'taxCurrency', 'Invoices in a currency other than RON must give the VAT in RON: taxCurrency { code: "RON", rate }.');
  const addr = (a: Address | undefined, path: string, label: string, ids: [string, string, string, string]) => {
    if (!a || typeof a !== 'object') return;
    if (blank(a.street)) err(ids[0], `${path}.street`, `${label} address line 1 is required in Romania.`);
    if (blank(a.city)) err(ids[1], `${path}.city`, `${label} city is required in Romania.`);
    if (a.country === 'RO') {
      if (!a.subdivision || !RO_COUNTIES.has(a.subdivision))
        err(ids[2], `${path}.subdivision`, `${label} county must be an ISO 3166-2:RO code such as RO-CJ (RO-B for Bucharest).`);
      else if (a.subdivision === 'RO-B' && !RO_SECTORS.has(a.city ?? ''))
        err(ids[3], `${path}.city`, `For Bucharest (RO-B) the ${label.toLowerCase()} city must be the sector: SECTOR1 … SECTOR6.`);
    }
  };
  addr(inv.seller?.address, 'seller.address', 'Seller', ['BR-RO-081', 'BR-RO-091', 'BR-RO-110', 'BR-RO-100']);
  addr(inv.buyer?.address, 'buyer.address', 'Buyer', ['BR-RO-082', 'BR-RO-092', 'BR-RO-111', 'BR-RO-101']);
  if (inv.delivery?.address) {
    addr(inv.delivery.address, 'delivery.address', 'Delivery', ['BR-RO-180', 'BR-RO-201', 'BR-RO-212', 'BR-RO-202']);
    if (!inv.delivery.address.subdivision)
      err('BR-RO-211', 'delivery.address.subdivision', 'A Romanian delivery address needs its county or region (subdivision).');
  }
  if (inv.buyer && typeof inv.buyer === 'object' && blank(inv.buyer.companyId) && blank(inv.buyer.vatId))
    err('BR-RO-120', 'buyer.companyId', 'Romania requires the buyer legal registration id (CUI/CIF) or VAT id.');
  if (inv.seller && typeof inv.seller === 'object' && blank(inv.seller.vatId) && blank(inv.seller.companyId))
    err('BR-RO-065', 'seller.vatId', 'Romania requires the seller VAT id (RO…) or tax registration id.');
  const max = (v: unknown, n: number, rule: string, path: string) => {
    if (typeof v === 'string' && v.length > n) err(rule, path, `At most ${n} characters in Romania (${v.length} given).`);
  };
  max(inv.number, 200, 'BR-RO-L155', 'number');
  max(inv.note, 300, 'BR-RO-L302', 'note');
  max(inv.payment?.terms, 300, 'BR-RO-L301', 'payment.terms');
  max(inv.payment?.reference, 140, 'BR-RO-L140', 'payment.reference');
  for (const [k, p] of [
    ['seller', inv.seller],
    ['buyer', inv.buyer],
  ] as const) {
    if (!p || typeof p !== 'object') continue;
    max(p.name, 200, 'BR-RO-L201', `${k}.name`);
    max(p.address?.street, 150, 'BR-RO-L151', `${k}.address.street`);
    max(p.address?.city, 50, 'BR-RO-L0501', `${k}.address.city`);
    max(p.address?.postalCode, 20, 'BR-RO-L0201', `${k}.address.postalCode`);
  }
  (Array.isArray(inv.lines) ? inv.lines : []).forEach((l, i) => {
    max(l?.name, 100, 'BR-RO-L1024', `lines[${i}].name`);
    max(l?.description, 200, 'BR-RO-L212', `lines[${i}].description`);
    max(l?.note, 300, 'BR-RO-L303', `lines[${i}].note`);
  });
}

/** XRechnung 3.0 (KoSIT) rules that apply to client-supplied data. */
function checkXRechnung(inv: InvoiceInput, err: Report, warn: Report) {
  const s = inv.seller;
  const b = inv.buyer;
  if (s && typeof s === 'object') {
    if (!s.contact) err('BR-DE-2', 'seller.contact', 'XRechnung requires the seller contact (name, telephone and email).');
    if (blank(s.contact?.name)) err('BR-DE-5', 'seller.contact.name', 'XRechnung requires the seller contact point (BT-41).');
    if (blank(s.contact?.phone)) err('BR-DE-6', 'seller.contact.phone', 'XRechnung requires the seller contact telephone number (BT-42).');
    else if ((s.contact!.phone!.match(/\d/g) ?? []).length < 3)
      warn('BR-DE-27', 'seller.contact.phone', 'The telephone number should contain at least three digits.');
    if (blank(s.contact?.email)) err('BR-DE-7', 'seller.contact.email', 'XRechnung requires the seller contact email address (BT-43).');
    if (s.address && typeof s.address === 'object') {
      if (blank(s.address.city)) err('BR-DE-3', 'seller.address.city', 'XRechnung requires the seller city (BT-37).');
      if (blank(s.address.postalCode)) err('BR-DE-4', 'seller.address.postalCode', 'XRechnung requires the seller post code (BT-38).');
    }
  }
  if (b && typeof b === 'object' && b.address && typeof b.address === 'object') {
    if (blank(b.address.city)) err('BR-DE-8', 'buyer.address.city', 'XRechnung requires the buyer city (BT-52).');
    if (blank(b.address.postalCode)) err('BR-DE-9', 'buyer.address.postalCode', 'XRechnung requires the buyer post code (BT-53).');
  }
  const d = inv.delivery?.address;
  if (d) {
    if (blank(d.city)) err('BR-DE-10', 'delivery.address.city', 'XRechnung requires the deliver-to city when a delivery address is given.');
    if (blank(d.postalCode)) err('BR-DE-11', 'delivery.address.postalCode', 'XRechnung requires the deliver-to post code when a delivery address is given.');
  }
  if (inv.type !== 'credit-note' && !inv.payment) err('BR-DE-1', 'payment', 'An XRechnung invoice must contain payment instructions (BG-16).');
  if (inv.payment && ['30', '58'].includes(inv.payment.meansCode ?? '30') && !inv.payment.iban)
    err('BR-DE-23-a', 'payment.iban', 'XRechnung credit transfers (codes 30, 58) require the account to pay into (BG-17).');
  if (inv.payment?.meansCode && ['48', '54', '55', '59'].includes(inv.payment.meansCode))
    err('ENGINE-DE-MEANS', 'payment.meansCode', 'Card and direct-debit payment details are not modelled yet; use a credit transfer (30 or 58).');
  if (inv.lines?.some?.((l) => l?.vat?.category === 'O') || inv.allowances?.some((a) => a.vat?.category === 'O'))
    warn('BR-DE-14', 'lines', 'XRechnung asks for a VAT rate in every breakdown; category O has none, so check this invoice with the KoSIT validator.');
}

/** Rules that need the computed totals and the complete VAT picture. */
function checkVatRules(inv: InvoiceInput, err: Report, warn: Report) {
  const totals = computeTotals(inv);
  const cats = new Set(totals.breakdown.map((b) => b.vat.category));
  const has = (c: string) => cats.has(c as VatSpec['category']);

  // BR-CO-25: a positive amount due needs a due date or payment terms. The official UBL rule
  // leaves credit notes out, the CII one does not, so the CII routes treat this as an error.
  if (totals.payable > 0n && !inv.dueDate && blank(inv.payment?.terms))
    (inv.type === 'credit-note' ? warn : err)('BR-CO-25', 'dueDate', 'When an amount is due, give a due date or payment terms.');

  // BR-DE-16: with these categories the seller's VAT id (or tax number) is required.
  const taxed = !blank(inv.seller.vatId) || !blank(inv.seller.taxId);
  if (profileOf(inv.profile) === 'xrechnung' && !taxed && [...cats].some((c) => c !== 'O'))
    err('BR-DE-16', 'seller.vatId', 'XRechnung requires the seller VAT number or tax number (Steuernummer) for this invoice.');
  // BR-S-02, BR-Z-02, BR-E-02: the seller's VAT id or local tax number (no tax representative is modelled).
  for (const c of ['S', 'Z', 'E'])
    if (has(c) && !taxed) err(`BR-${c}-02`, 'seller.vatId', `VAT category ${c} needs the seller VAT identifier, or the local tax number (taxId).`);
  if (has('AE')) {
    if (!taxed) err('BR-AE-02', 'seller.vatId', 'Reverse charge needs the seller VAT identifier.');
    if (!inv.buyer.vatId && !inv.buyer.companyId) err('BR-AE-02', 'buyer.vatId', 'Reverse charge needs the buyer VAT identifier.');
  }
  if (has('K')) {
    if (!inv.seller.vatId) err('BR-IC-02', 'seller.vatId', 'Intra-Community supply needs the seller VAT identifier.');
    if (!inv.buyer.vatId) err('BR-IC-02', 'buyer.vatId', 'Intra-Community supply needs the buyer VAT identifier.');
    if (!inv.delivery?.date && !inv.period) err('BR-IC-11', 'delivery.date', 'Intra-Community supply needs a delivery date or invoicing period.');
    if (!inv.delivery?.address?.country) err('BR-IC-12', 'delivery.address.country', 'Intra-Community supply needs the deliver-to country.');
  }
  if (has('G') && !inv.seller.vatId) err('BR-G-02', 'seller.vatId', 'Exports need the seller VAT identifier.');
  if (has('O')) {
    if (cats.size > 1) err('BR-O-11', 'lines', 'An invoice with category O (not subject to VAT) cannot contain other VAT categories.');
    if (inv.seller.vatId) err('BR-O-02', 'seller.vatId', 'Category O invoices must not carry the seller VAT identifier.');
    if (inv.buyer.vatId) err('BR-O-02', 'buyer.vatId', 'Category O invoices must not carry the buyer VAT identifier.');
  }
  // The line (or discount, or charge) the user has to change.
  const where = (v: VatSpec) => {
    for (const key of ['lines', 'allowances', 'charges'] as const) {
      const i = (inv[key] ?? []).findIndex((x) => x.vat?.category === v.category && (x.vat.rate ?? 0) === (v.rate ?? 0));
      if (i >= 0) return `${key}[${i}].vat.exemptionReason`;
    }
    return 'lines';
  };
  for (const b of totals.breakdown) {
    const v = normaliseVat(b.vat);
    if (['E', 'AE', 'K', 'G', 'O'].includes(v.category) && !v.exemptionReason && !v.exemptionReasonCode)
      err(`BR-${v.category === 'K' ? 'IC' : v.category}-10`, where(v), `VAT category ${v.category} needs an exemption reason or VATEX code.`);
    if (['S', 'Z'].includes(v.category) && (v.exemptionReason || v.exemptionReasonCode))
      err(`BR-${v.category}-10`, where(v), `VAT category ${v.category} must not carry an exemption reason.`);
  }
  if (totals.payable < 0n && inv.type !== 'credit-note') warn('ENGINE-NEG', 'lines', 'The amount due is negative; consider issuing a credit note.');
}
