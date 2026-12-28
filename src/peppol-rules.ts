// Peppol BIS Billing 3.0 rules beyond EN 16931 that depend on who trades with whom:
// identifier formats (PEPPOL-COMMON-R…) and the national rules of Denmark, Germany,
// Greece, Iceland, Italy, the Netherlands, Norway, Slovakia and Sweden (release 3.1.0).
// tests/peppol-national.test.ts compares every one of them with the official Schematron.
import { computeTotals } from './calc';
import { PEPPOL_EAS } from './codes';
import {
  isAbn,
  isBelgianEnterpriseNumber,
  isGln,
  isItalianTaxCode,
  isItalianVatNumber,
  isLuxembourgMatricule,
  isLuxembourgVat,
  isNorwegianOrgNumber,
  isSwedishOrgNumber,
} from './identifiers';
import type { InvoiceInput, Party } from './model';

type Report = (rule: string, path: string, message: string) => void;
const blank = (s: unknown) => typeof s !== 'string' || s.trim() === '';

interface IdentifierRule {
  rule: string;
  ok: (id: string) => boolean;
  message: string;
  /** Only a warning in Peppol. */
  soft?: boolean;
}

/** Formats of company identifiers per ISO 6523 / EAS scheme. */
const IDENTIFIERS: Record<string, IdentifierRule> = {
  '0007': {
    rule: 'PEPPOL-COMMON-R049',
    ok: isSwedishOrgNumber,
    message: 'A Swedish organisation number has 10 digits with a valid check digit, without a hyphen.',
  },
  '0088': { rule: 'PEPPOL-COMMON-R040', ok: isGln, message: 'A GLN has 13 digits with a valid check digit.' },
  '0096': { rule: 'PEPPOL-COMMON-R052', ok: (id) => /^\d{10}$/.test(id), message: 'A Danish P number has 10 digits.' },
  '0106': { rule: 'PEPPOL-COMMON-R054', ok: (id) => /^\d{8}$/.test(id), message: 'A Dutch KVK number has 8 digits.' },
  '0151': { rule: 'PEPPOL-COMMON-R050', ok: isAbn, message: 'An Australian Business Number has 11 digits with valid check digits.' },
  '0184': { rule: 'PEPPOL-COMMON-R042', ok: (id) => /^(DK)?\d{8}$/.test(id), message: 'A Danish CVR number has 8 digits.' },
  '0190': { rule: 'PEPPOL-COMMON-R055', ok: (id) => /^\d{20}$/.test(id), message: 'A Dutch OIN has 20 digits.' },
  '0192': { rule: 'PEPPOL-COMMON-R041', ok: isNorwegianOrgNumber, message: 'A Norwegian organisation number has 9 digits with a valid check digit.' },
  '0198': { rule: 'PEPPOL-COMMON-R053', ok: (id) => /^DK\d{8}$/.test(id), message: 'A Danish SE number is DK and 8 digits.' },
  '0201': { rule: 'PEPPOL-COMMON-R044', ok: (id) => /^[A-Za-z0-9]{6}$/.test(id), message: 'An Italian IPA code has 6 letters or digits.', soft: true },
  '0208': {
    rule: 'BE-0208',
    ok: isBelgianEnterpriseNumber,
    message: 'A 0208 identifier must be a valid 10-digit Belgian enterprise number, without "BE", dots or spaces.',
  },
  '0210': { rule: 'PEPPOL-COMMON-R045', ok: isItalianTaxCode, message: 'An Italian codice fiscale has 11 digits or 16 characters.', soft: true },
  '0211': {
    rule: 'PEPPOL-COMMON-R047',
    ok: (id) => !/^IT/i.test(id) || isItalianVatNumber(id.slice(2)),
    message: 'An Italian partita IVA is IT and 11 digits with a valid check digit.',
    soft: true,
  },
  '0217': { rule: 'PEPPOL-COMMON-R057', ok: (id) => /^\d{12}$/.test(id), message: 'A Dutch establishment number has 12 digits.' },
  '0240': {
    rule: 'PEPPOL-COMMON-R059',
    ok: isLuxembourgMatricule,
    message: 'A Luxembourg matricule has 11 digits with a valid check digit.',
    soft: true,
  },
  '9944': { rule: 'PEPPOL-COMMON-R056-1', ok: (id) => /^NL\d{9}B\d{2}$/.test(id), message: 'A Dutch VAT number looks like NL123456789B01.' },
};

/** The format rule an identifier breaks, if its scheme has one. */
export function identifierIssue(scheme: string | undefined, id: string | undefined): IdentifierRule | undefined {
  const r = scheme && Object.hasOwn(IDENTIFIERS, scheme) ? IDENTIFIERS[scheme] : undefined;
  return r && !blank(id) && !r.ok(id!) ? r : undefined;
}

/** Codes that may only be used with one VAT category (PEPPOL-EN16931-P0104 to P0111). */
const VATEX_CATEGORY: Record<string, [string, string]> = {
  'VATEX-EU-G': ['G', 'P0104'],
  'VATEX-EU-O': ['O', 'P0105'],
  'VATEX-EU-IC': ['K', 'P0106'],
  'VATEX-EU-AE': ['AE', 'P0107'],
  'VATEX-EU-D': ['E', 'P0108'],
  'VATEX-EU-F': ['E', 'P0109'],
  'VATEX-EU-I': ['E', 'P0110'],
  'VATEX-EU-J': ['E', 'P0111'],
};

/** Everything Peppol asks for on top of EN 16931. Runs on a structurally valid invoice. */
export function checkPeppol(inv: InvoiceInput, err: Report, warn: Report) {
  for (const key of ['seller', 'buyer'] as const) {
    const p = inv[key];
    if (p.endpoint && !PEPPOL_EAS.has(p.endpoint.scheme))
      err(
        'PEPPOL-EN16931-CL008',
        `${key}.endpoint.scheme`,
        `Peppol does not route the address scheme ${p.endpoint.scheme}. Use a scheme such as 0208 (Belgium), 0106 (Netherlands) or 0088 (GLN).`,
      );
    if (p.vatId?.startsWith('NL') && !/^NL\d{9}B\d{2}$/.test(p.vatId))
      err('PEPPOL-COMMON-R056-2', `${key}.vatId`, 'A Dutch VAT number looks like NL123456789B01.');
    if (p.vatId?.startsWith('LU') && !isLuxembourgVat(p.vatId))
      warn('PEPPOL-COMMON-R058', `${key}.vatId`, 'This Luxembourg VAT number fails its check digits.');
  }

  // BT-73/74 of a line must stay inside BT-73/74 of the document.
  inv.lines.forEach((l, i) => {
    if (l.period?.start && inv.period?.start && l.period.start < inv.period.start)
      err('PEPPOL-EN16931-R110', `lines[${i}].period.start`, 'The line period starts before the invoice period.');
    if (l.period?.end && inv.period?.end && l.period.end > inv.period.end)
      err('PEPPOL-EN16931-R111', `lines[${i}].period.end`, 'The line period ends after the invoice period.');
    const pair = VATEX_CATEGORY[l.vat.exemptionReasonCode?.toUpperCase() ?? ''];
    if (pair && l.vat.category !== pair[0])
      err(`PEPPOL-EN16931-${pair[1]}`, `lines[${i}].vat.exemptionReasonCode`, `${l.vat.exemptionReasonCode} belongs to VAT category ${pair[0]}.`);
  });

  if (['49', '59'].includes(inv.payment?.meansCode ?? ''))
    err('PEPPOL-EN16931-R061', 'payment.meansCode', 'Direct debit needs a mandate, which is not modelled yet; use a credit transfer (30 or 58).');

  checkNational(inv, err, warn);
}

/** The country a party belongs to for Peppol's rules: its VAT prefix, else its address. */
const vatCountry = (p: Party) => p.vatId?.slice(0, 2).toUpperCase() ?? p.address.country;

function checkNational(inv: InvoiceInput, err: Report, warn: Report) {
  const { seller: s, buyer: b } = inv;
  const from = s.address.country;
  const to = b.address.country;
  const credit = inv.type === 'credit-note';
  const means = inv.payment && (inv.payment.meansCode ?? '30');
  const payable = computeTotals(inv).payable;
  /** Reports the address parts that are missing. */
  const address = (key: 'seller' | 'buyer' | 'delivery', rules: { street?: string; city?: string; postalCode?: string }, country: string, report = err) => {
    const a = key === 'delivery' ? inv.delivery?.address : inv[key].address;
    if (!a) return;
    const words = { street: 'street', city: 'city', postalCode: 'post code' };
    for (const [field, rule] of Object.entries(rules) as Array<[keyof typeof words, string]>)
      if (blank(a[field]))
        report(rule, `${key}.address.${field}`, `${country} invoices on Peppol need the ${key === 'delivery' ? 'delivery' : key} ${words[field]}.`);
  };

  if (from === 'NL') {
    if (credit && !inv.precedingInvoice) err('NL-R-001', 'precedingInvoice', 'A Dutch credit note must name the invoice it corrects.');
    address('seller', { street: 'NL-R-002', city: 'NL-R-002', postalCode: 'NL-R-002' }, 'Dutch');
    if (to === 'NL') address('buyer', { street: 'NL-R-004', city: 'NL-R-004', postalCode: 'NL-R-004' }, 'Dutch');
    for (const [key, rule, applies] of [
      ['seller', 'NL-R-003', true],
      ['buyer', 'NL-R-005', to === 'NL'],
    ] as const)
      if (applies && inv[key].companyId && !['0106', '0190'].includes(inv[key].companyIdScheme ?? ''))
        err(rule, `${key}.companyIdScheme`, `The ${key} company number must be a KVK (scheme 0106) or OIN (0190).`);
    if (!inv.payment && !(credit && inv.dueDate) && (credit ? payable < 0n : payable > 0n))
      err('NL-R-007', 'payment', 'A Dutch invoice must say how to pay it.');
    if (to === 'NL' && means && !['30', '48', '49', '57', '58', '59'].includes(means))
      err('NL-R-008', 'payment.meansCode', 'Between Dutch companies the payment means must be 30, 48, 49, 57, 58 or 59.');
    if (!inv.orderReference && inv.lines.some((l) => l.orderLineReference))
      err('NL-R-009', 'orderReference', 'Lines that name an order line need the order reference on the invoice.');
  }

  if (from === 'DE' && to === 'DE') {
    if (!inv.payment && !(credit && inv.dueDate)) err('DE-R-001', 'payment', 'A German invoice on Peppol must contain payment instructions.');
    if (blank(inv.buyerReference)) err('DE-R-015', 'buyerReference', 'A German invoice on Peppol needs the buyer reference, for example the Leitweg-ID.');
    if (!s.contact) err('DE-R-002', 'seller.contact', 'A German invoice on Peppol needs a seller contact: name, telephone and email.');
    else {
      if (blank(s.contact.name)) err('DE-R-005', 'seller.contact.name', 'A German invoice on Peppol needs the name of the seller contact.');
      if (blank(s.contact.phone)) err('DE-R-006', 'seller.contact.phone', 'A German invoice on Peppol needs the telephone number of the seller contact.');
      if (blank(s.contact.email)) err('DE-R-007', 'seller.contact.email', 'A German invoice on Peppol needs the email address of the seller contact.');
    }
    address('seller', { city: 'DE-R-003', postalCode: 'DE-R-004' }, 'German');
    address('buyer', { city: 'DE-R-008', postalCode: 'DE-R-009' }, 'German');
    address('delivery', { city: 'DE-R-010', postalCode: 'DE-R-011' }, 'German');
    if (blank(s.vatId) && blank(s.taxId) && inv.lines.some((l) => l.vat.category !== 'O'))
      err('DE-R-016', 'seller.vatId', 'A German invoice needs the seller VAT number or tax number (Steuernummer).');
    if (means && ['30', '58'].includes(means) && blank(inv.payment?.iban))
      err('DE-R-023-1', 'payment.iban', 'A German credit transfer needs the account to pay into (IBAN).');
    if (means && ['48', '54', '55'].includes(means))
      err('DE-R-024-1', 'payment.meansCode', 'Card payment details are not modelled yet; use a credit transfer (30 or 58).');
    if (inv.lines.some((l) => l.vat.category === 'O'))
      err('DE-R-014', 'lines', 'German invoices on Peppol need a VAT rate for every category, which category O does not have.');
  }

  if (from === 'SK' && to === 'SK') {
    address('seller', { street: 'SK-R-002', city: 'SK-R-003', postalCode: 'SK-R-004' }, 'Slovak', warn);
    address('buyer', { street: 'SK-R-005', city: 'SK-R-006', postalCode: 'SK-R-007' }, 'Slovak', warn);
  }

  if (vatCountry(s) === 'NO') {
    if (s.vatId?.startsWith('NO') && !(/^NO\d{9}MVA$/.test(s.vatId) && isNorwegianOrgNumber(s.vatId.slice(2, 11))))
      err('NO-R-001', 'seller.vatId', 'A Norwegian VAT number is NO, the 9-digit organisation number and MVA.');
    if (s.taxId !== 'Foretaksregisteret')
      warn('NO-R-002', 'seller.taxId', 'Most Norwegian companies must state "Foretaksregisteret" on the invoice (seller.taxId).');
  }

  if (from === 'DK') {
    if (blank(s.companyId)) err('DK-R-002', 'seller.companyId', 'A Danish seller must give its CVR number.');
    else if (s.companyIdScheme !== '0184') err('DK-R-014', 'seller.companyIdScheme', 'The Danish CVR number needs scheme 0184.');
    if (to === 'DK') {
      if (b.companyId && b.companyIdScheme !== '0184') err('DK-R-017', 'buyer.companyIdScheme', 'The Danish CVR number of the buyer needs scheme 0184.');
      if (credit && payable < 0n) err('DK-R-016', 'lines', 'A Danish credit note cannot have a negative total.');
      if (!credit && means) {
        if (!['1', '10', '31', '42', '48', '49', '50', '58', '59', '93', '97'].includes(means))
          err(
            'DK-R-005',
            'payment.meansCode',
            'Danish invoices accept payment means 1, 10, 31, 42, 48, 49, 50, 58, 59, 93 and 97. For a bank transfer use 42 or 58.',
          );
        if (['31', '42'].includes(means) && (blank(inv.payment?.iban) || blank(inv.payment?.bic)))
          err('DK-R-006', 'payment.iban', 'Danish payment means 31 and 42 need the account and the registration number.');
        if (['50', '93'].includes(means))
          err(means === '50' ? 'DK-R-008' : 'DK-R-010', 'payment.meansCode', 'Danish payment slips are not modelled yet; use 58 with an IBAN.');
      }
    }
  }

  if (from === 'SE') {
    if (s.vatId?.startsWith('SE')) {
      if (s.vatId.length !== 14) err('SE-R-001', 'seller.vatId', 'A Swedish VAT number is SE and 12 digits.');
      if (!/^\d+$/.test(s.vatId.slice(2))) err('SE-R-002', 'seller.vatId', 'A Swedish VAT number has only digits after SE.');
      if (to === 'SE')
        inv.lines.forEach((l, i) => {
          if (l.vat.category === 'S' && ![25, 12, 6].includes(l.vat.rate ?? 0))
            err('SE-R-006', `lines[${i}].vat.rate`, 'Swedish standard-rated VAT is 25, 12 or 6 %.');
        });
    }
    if (s.companyId) {
      if (!/^\d+$/.test(s.companyId)) err('SE-R-003', 'seller.companyId', 'A Swedish organisation number has only digits.');
      if (s.companyId.length !== 10) err('SE-R-004', 'seller.companyId', 'A Swedish organisation number has 10 digits, without a hyphen.');
      if (!isSwedishOrgNumber(s.companyId)) err('SE-R-013', 'seller.companyId', 'This Swedish organisation number fails its check digit.');
      if (s.taxId && s.taxId.toUpperCase() !== 'GODKÄND FÖR F-SKATT')
        err('SE-R-005', 'seller.taxId', 'For Swedish sellers this field must read "Godkänd för F-skatt".');
    }
    if (to === 'SE' && means === '31') warn('SE-R-012', 'payment.meansCode', 'Between Swedish companies a credit transfer should use payment means 30.');
    if (means && ['50', '56'].includes(means)) warn('SE-R-011', 'payment.meansCode', 'For Bankgiro and Plusgiro use payment means 30.');
  }

  if (vatCountry(s) === 'IT') {
    address('seller', { street: 'IT-R-002', city: 'IT-R-003', postalCode: 'IT-R-004' }, 'Italian');
    if (s.taxId && !/^[A-Z0-9]{11,16}$/.test(s.taxId)) err('IT-R-001', 'seller.taxId', 'An Italian codice fiscale has 11 to 16 characters.');
  }

  if (from === 'IS') {
    if (blank(s.companyId) || s.companyIdScheme !== '0196')
      err('IS-R-002', 'seller.companyId', 'An Icelandic seller must give its kennitala with scheme 0196.');
    address('seller', { street: 'IS-R-003', postalCode: 'IS-R-003' }, 'Icelandic');
    if (means && ['9', '42'].includes(means) && inv.payment?.iban?.length !== 12)
      err(means === '9' ? 'IS-R-006' : 'IS-R-007', 'payment.iban', 'Icelandic payment means 9 and 42 need a 12-digit account number.');
    if (to === 'IS') {
      if (blank(b.companyId) || b.companyIdScheme !== '0196') err('IS-R-004', 'buyer.companyId', 'An Icelandic buyer needs its kennitala with scheme 0196.');
      address('buyer', { street: 'IS-R-005', postalCode: 'IS-R-005' }, 'Icelandic');
    }
  }

  // Greek invoices must carry the myDATA MARK in an attached reference the engine does not write.
  if (['GR', 'EL'].includes(vatCountry(s)))
    err('GR-R-004-1', 'seller.vatId', 'Greek sellers must include the myDATA MARK number on Peppol, which this engine does not write yet.');
}
