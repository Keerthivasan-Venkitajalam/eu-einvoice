import { computeTotals, normaliseVat } from './calc';
import { dec, formatCents, formatDec } from './decimal';
import type { Address, AllowanceCharge, InvoiceInput, Line, Party, Totals, VatSpec } from './model';
import { PROFILE_IDS, profileOf } from './profiles';
import { el, serialise, type XNode } from './xml';
import FX_TYPES from './facturx-profiles.json' with { type: 'json' };

/** Factur-X / ZUGFeRD profiles, smallest to largest. EN16931 is the full EN 16931 invoice. */
export type FacturXProfile = 'MINIMUM' | 'BASIC-WL' | 'BASIC' | 'EN16931' | 'EXTENDED';
export const FACTURX_PROFILES: FacturXProfile[] = ['MINIMUM', 'BASIC-WL', 'BASIC', 'EN16931', 'EXTENDED'];

/** BT-24 for each Factur-X profile. Unchanged from Factur-X 1.07 through 1.10 (ZUGFeRD 2.3 to 2.6). */
export const FACTURX_IDS: Record<FacturXProfile, string> = {
  MINIMUM: 'urn:factur-x.eu:1p0:minimum',
  'BASIC-WL': 'urn:factur-x.eu:1p0:basicwl',
  BASIC: 'urn:cen.eu:en16931:2017#compliant#urn:factur-x.eu:1p0:basic',
  EN16931: 'urn:cen.eu:en16931:2017',
  EXTENDED: 'urn:cen.eu:en16931:2017#conformant#urn:factur-x.eu:1p0:extended',
};

type TypeMap = Record<string, Record<string, string | null>>;
/** Elements every profile requires even when empty. */
const KEEP_EMPTY = new Set(['ram:ApplicableHeaderTradeDelivery']);

/**
 * Drops the elements a Factur-X profile's XSD does not allow, using the per-type
 * allow-lists derived from the official XSDs (scripts/build-facturx-profiles.mjs).
 */
function prune(node: XNode, type: string, types: TypeMap): XNode | null {
  if (node.text !== undefined || !node.children) return node;
  const allowed = types[type];
  if (!allowed) return node;
  const children = node.children
    .filter((c) => c.name in allowed)
    .map((c) => (allowed[c.name] ? prune(c, allowed[c.name]!, types) : c))
    .filter((c): c is XNode => !!c);
  if (!children.length && !KEEP_EMPTY.has(node.name)) return null;
  return { ...node, children };
}

// UN/CEFACT Cross Industry Invoice (CII, D16B), the second syntax of EN 16931.
// It is what Factur-X / ZUGFeRD embed in their PDFs, and one of the two
// syntaxes of XRechnung. Element order follows the D16B schema.

const NS = {
  rsm: 'urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100',
  ram: 'urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100',
  qdt: 'urn:un:unece:uncefact:data:standard:QualifiedDataType:100',
  udt: 'urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100',
};

export interface CiiResult {
  xml: string;
  totals: Totals;
}

/** "2026-10-14" → udt date in format 102 (CCYYMMDD). */
const date = (name: string, d: string | undefined, ns: 'udt' | 'qdt' = 'udt') =>
  d ? el(name, [el(`${ns}:DateTimeString`, d.replaceAll('-', ''), { format: '102' })]) : null;

/** Builds a CII invoice or credit note for the invoice's profile. Call validateInvoice() first. */
export function toCii(inv: InvoiceInput, opts: { facturx?: FacturXProfile } = {}): CiiResult {
  const totals = computeTotals(inv);
  const credit = inv.type === 'credit-note';
  const cur = inv.currency;
  const ids = PROFILE_IDS[profileOf(inv.profile)];
  // Factur-X EXTENDED (rules BR-FXEXT-*-08rev, since 1.09) repeats the VAT exemption reason on lines and allowances.
  const extended = opts.facturx === 'EXTENDED';
  const amount = (name: string, cents: bigint, withCurrency = false) => el(name, formatCents(cents), withCurrency ? { currencyID: cur } : undefined);

  const root = el('rsm:CrossIndustryInvoice', [
    el('rsm:ExchangedDocumentContext', [
      !opts.facturx && ids.processId && el('ram:BusinessProcessSpecifiedDocumentContextParameter', [el('ram:ID', ids.processId)]),
      el('ram:GuidelineSpecifiedDocumentContextParameter', [el('ram:ID', opts.facturx ? FACTURX_IDS[opts.facturx] : ids.customizationId)]),
    ]),
    el('rsm:ExchangedDocument', [
      el('ram:ID', inv.number),
      el('ram:TypeCode', credit ? '381' : '380'),
      date('ram:IssueDateTime', inv.issueDate),
      inv.note && el('ram:IncludedNote', [el('ram:Content', inv.note)]),
    ]),
    el('rsm:SupplyChainTradeTransaction', [
      ...inv.lines.map((l, i) => line(l, totals.lines[i].id, totals.lines[i].net, extended)),
      el('ram:ApplicableHeaderTradeAgreement', [
        el('ram:BuyerReference', inv.buyerReference),
        tradeParty('ram:SellerTradeParty', inv.seller, true),
        tradeParty('ram:BuyerTradeParty', inv.buyer, false, opts.facturx === 'MINIMUM'),
        el('ram:BuyerOrderReferencedDocument', [el('ram:IssuerAssignedID', inv.orderReference)]),
        el('ram:ContractReferencedDocument', [el('ram:IssuerAssignedID', inv.contractReference)]),
      ]),
      el('ram:ApplicableHeaderTradeDelivery', [
        inv.delivery &&
          (inv.delivery.address || inv.delivery.partyName) &&
          el('ram:ShipToTradeParty', [el('ram:Name', inv.delivery.partyName), inv.delivery.address && address(inv.delivery.address)]),
        inv.delivery?.date && el('ram:ActualDeliverySupplyChainEvent', [date('ram:OccurrenceDateTime', inv.delivery.date)]),
      ]) ?? { name: 'ram:ApplicableHeaderTradeDelivery', children: [] }, // required by the schema, even when empty
      el('ram:ApplicableHeaderTradeSettlement', [
        el('ram:PaymentReference', inv.payment?.reference),
        el('ram:TaxCurrencyCode', inv.taxCurrency?.code),
        el('ram:InvoiceCurrencyCode', cur),
        paymentMeans(inv),
        ...totals.breakdown.map((b) => headerTax(b.vat, b.taxable, b.tax)),
        period('ram:BillingSpecifiedPeriod', inv.period),
        ...(inv.allowances ?? []).map((a) => allowanceCharge(a, false, true, extended)),
        ...(inv.charges ?? []).map((c) => allowanceCharge(c, true, true, extended)),
        (inv.payment?.terms || inv.dueDate) &&
          el('ram:SpecifiedTradePaymentTerms', [el('ram:Description', inv.payment?.terms), date('ram:DueDateDateTime', inv.dueDate)]),
        el('ram:SpecifiedTradeSettlementHeaderMonetarySummation', [
          amount('ram:LineTotalAmount', totals.lineExtension),
          inv.charges?.length && amount('ram:ChargeTotalAmount', totals.chargeTotal),
          inv.allowances?.length && amount('ram:AllowanceTotalAmount', totals.allowanceTotal),
          amount('ram:TaxBasisTotalAmount', totals.taxExclusive),
          amount('ram:TaxTotalAmount', totals.taxTotal, true),
          inv.taxCurrency &&
            totals.taxTotalAccounting !== undefined &&
            el('ram:TaxTotalAmount', formatCents(totals.taxTotalAccounting), { currencyID: inv.taxCurrency.code }),
          amount('ram:GrandTotalAmount', totals.taxInclusive),
          inv.prepaidAmount !== undefined && amount('ram:TotalPrepaidAmount', totals.prepaid),
          amount('ram:DuePayableAmount', totals.payable),
        ]),
        inv.precedingInvoice &&
          el('ram:InvoiceReferencedDocument', [
            el('ram:IssuerAssignedID', inv.precedingInvoice.number),
            date('ram:FormattedIssueDateTime', inv.precedingInvoice.issueDate, 'qdt'),
          ]),
        el('ram:ReceivableSpecifiedTradeAccountingAccount', [el('ram:ID', inv.accountingCost)]),
      ]),
    ]),
  ])!;
  let doc = root;
  if (opts.facturx && opts.facturx !== 'EN16931') {
    const types = (FX_TYPES as unknown as Record<string, TypeMap>)[opts.facturx];
    doc = prune(root, (types.$root as unknown as { type: string }).type, types)!;
  }
  doc.attrs = { 'xmlns:rsm': NS.rsm, 'xmlns:ram': NS.ram, 'xmlns:qdt': NS.qdt, 'xmlns:udt': NS.udt };
  return { xml: `<?xml version="1.0" encoding="UTF-8"?>\n${serialise(doc)}\n`, totals };
}

function period(name: string, p?: { start?: string; end?: string }) {
  return p && el(name, [date('ram:StartDateTime', p.start), date('ram:EndDateTime', p.end)]);
}

function address(a: Address) {
  return el('ram:PostalTradeAddress', [
    el('ram:PostcodeCode', a.postalCode),
    el('ram:LineOne', a.street),
    el('ram:LineTwo', a.additionalStreet),
    el('ram:CityName', a.city),
    el('ram:CountryID', a.country),
    el('ram:CountrySubDivisionName', a.subdivision),
  ]);
}

/** Factur-X MINIMUM names the buyer without address and VAT number (`brief`). */
function tradeParty(name: string, p: Party, seller: boolean, brief = false) {
  return el(name, [
    !brief && p.partyId && (p.partyIdScheme ? el('ram:GlobalID', p.partyId, { schemeID: p.partyIdScheme }) : el('ram:ID', p.partyId)),
    el('ram:Name', p.name),
    seller && el('ram:Description', p.legalForm),
    (p.companyId || p.tradingName) &&
      el('ram:SpecifiedLegalOrganization', [el('ram:ID', p.companyId, { schemeID: p.companyIdScheme }), el('ram:TradingBusinessName', p.tradingName)]),
    p.contact &&
      el('ram:DefinedTradeContact', [
        el('ram:PersonName', p.contact.name),
        p.contact.phone && el('ram:TelephoneUniversalCommunication', [el('ram:CompleteNumber', p.contact.phone)]),
        p.contact.email && el('ram:EmailURIUniversalCommunication', [el('ram:URIID', p.contact.email)]),
      ]),
    !brief && address(p.address),
    p.endpoint && el('ram:URIUniversalCommunication', [el('ram:URIID', p.endpoint.id, { schemeID: p.endpoint.scheme })]),
    !brief && p.vatId && el('ram:SpecifiedTaxRegistration', [el('ram:ID', p.vatId, { schemeID: 'VA' })]),
    seller && p.taxId && el('ram:SpecifiedTaxRegistration', [el('ram:ID', p.taxId, { schemeID: 'FC' })]),
  ]);
}

function paymentMeans(inv: InvoiceInput) {
  const p = inv.payment;
  if (!p) return null;
  return el('ram:SpecifiedTradeSettlementPaymentMeans', [
    el('ram:TypeCode', p.meansCode ?? '30'),
    p.iban && el('ram:PayeePartyCreditorFinancialAccount', [el('ram:IBANID', p.iban.replace(/\s+/g, '').toUpperCase()), el('ram:AccountName', p.accountName)]),
    p.iban && p.bic && el('ram:PayeeSpecifiedCreditorFinancialInstitution', [el('ram:BICID', p.bic)]),
  ]);
}

function rate(vat: VatSpec) {
  return vat.rate !== undefined && el('ram:RateApplicablePercent', formatDec(dec(vat.rate)));
}

function headerTax(raw: VatSpec, taxable: bigint, tax: bigint) {
  const vat = normaliseVat(raw);
  return el('ram:ApplicableTradeTax', [
    el('ram:CalculatedAmount', formatCents(tax)),
    el('ram:TypeCode', 'VAT'),
    el('ram:ExemptionReason', vat.exemptionReason),
    el('ram:BasisAmount', formatCents(taxable)),
    el('ram:CategoryCode', vat.category),
    el('ram:ExemptionReasonCode', vat.exemptionReasonCode),
    rate(vat),
  ]);
}

/** VAT of a line or an allowance/charge; EXTENDED repeats the exemption reason (BT-120/121). */
function categoryTax(name: string, vat: ReturnType<typeof normaliseVat>, extended: boolean) {
  return el(name, [
    el('ram:TypeCode', 'VAT'),
    extended && el('ram:ExemptionReason', vat.exemptionReason),
    el('ram:CategoryCode', vat.category),
    extended && el('ram:ExemptionReasonCode', vat.exemptionReasonCode),
    rate(vat),
  ]);
}

function allowanceCharge(a: AllowanceCharge, charge: boolean, documentLevel: boolean, extended = false) {
  const vat = a.vat && normaliseVat(a.vat);
  return el('ram:SpecifiedTradeAllowanceCharge', [
    el('ram:ChargeIndicator', [el('udt:Indicator', String(charge))]),
    el('ram:ActualAmount', formatDec(dec(a.amount))),
    el('ram:ReasonCode', a.reasonCode),
    el('ram:Reason', a.reason),
    documentLevel && vat && categoryTax('ram:CategoryTradeTax', vat, extended),
  ]);
}

function line(l: Line, id: string, net: bigint, extended = false) {
  const vat = normaliseVat(l.vat);
  const unit = l.unitCode ?? 'C62';
  return el('ram:IncludedSupplyChainTradeLineItem', [
    el('ram:AssociatedDocumentLineDocument', [el('ram:LineID', id), l.note && el('ram:IncludedNote', [el('ram:Content', l.note)])]),
    el('ram:SpecifiedTradeProduct', [
      l.standardItemId && el('ram:GlobalID', l.standardItemId.id, { schemeID: l.standardItemId.scheme }),
      el('ram:SellerAssignedID', l.sellerItemId),
      el('ram:BuyerAssignedID', l.buyerItemId),
      el('ram:Name', l.name),
      el('ram:Description', l.description),
      ...(l.classifications ?? []).map((c) =>
        el('ram:DesignatedProductClassification', [el('ram:ClassCode', c.code, { listID: c.scheme, listVersionID: c.version })]),
      ),
    ]),
    el('ram:SpecifiedLineTradeAgreement', [
      el('ram:BuyerOrderReferencedDocument', [el('ram:LineID', l.orderLineReference)]),
      el('ram:NetPriceProductTradePrice', [
        el('ram:ChargeAmount', formatDec(dec(l.unitPrice))),
        l.priceBaseQuantity !== undefined && el('ram:BasisQuantity', formatDec(dec(l.priceBaseQuantity), 0), { unitCode: unit }),
      ]),
    ]),
    el('ram:SpecifiedLineTradeDelivery', [el('ram:BilledQuantity', formatDec(dec(l.quantity), 0), { unitCode: unit })]),
    el('ram:SpecifiedLineTradeSettlement', [
      categoryTax('ram:ApplicableTradeTax', vat, extended),
      period('ram:BillingSpecifiedPeriod', l.period),
      ...(l.allowances ?? []).map((a) => allowanceCharge(a, false, false)),
      ...(l.charges ?? []).map((c) => allowanceCharge(c, true, false)),
      el('ram:SpecifiedTradeSettlementLineMonetarySummation', [el('ram:LineTotalAmount', formatCents(net))]),
    ]),
  ]);
}

/**
 * Factur-X 1.08+ (ZUGFeRD 2.4+) expects a machine-readable date when the goods were delivered
 * or the services performed. EN 16931 does not require one, so this is a warning, not an error;
 * without it the mandatory delivery block stays empty (PEPPOL-EN16931-R008 warns about that).
 */
export function deliveryDateWarnings(inv: InvoiceInput): Array<{ rule: string; path: string; message: string }> {
  if (inv.delivery?.date || (inv.period?.start && inv.period?.end) || inv.lines.some((l) => l.period?.start || l.period?.end)) return [];
  return [
    {
      rule: 'FX-DELIVERY-DATE',
      path: 'delivery.date',
      message:
        'Give the delivery date (delivery.date, BT-72) or the invoicing period (period, BG-14): Factur-X 1.08 and later expect when goods were delivered or services performed.',
    },
  ];
}
