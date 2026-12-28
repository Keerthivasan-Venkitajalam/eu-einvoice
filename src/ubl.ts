import { computeTotals, normaliseVat } from './calc';
import { croatianExtension, HR_NS, prepareCroatian, tagged, withTaggedReasons } from './croatia';
import { dec, formatCents, formatDec } from './decimal';
import type { Address, AllowanceCharge, InvoiceInput, Line, Party, Totals, VatSpec } from './model';
import { PROFILE_IDS, profileOf } from './profiles';
import { el, serialise } from './xml';

export const CUSTOMIZATION_ID = PROFILE_IDS.peppol.customizationId;
export const PROFILE_ID = PROFILE_IDS.peppol.processId!;

const NS = {
  invoice: 'urn:oasis:names:specification:ubl:schema:xsd:Invoice-2',
  creditNote: 'urn:oasis:names:specification:ubl:schema:xsd:CreditNote-2',
  cac: 'urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2',
  cbc: 'urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2',
};

// ---------- document ----------

export interface UblResult {
  xml: string;
  totals: Totals;
}

/** Builds a UBL invoice or credit note for the invoice's profile (Peppol BIS 3.0 by default). Call validateInvoice() first. */
export function toUbl(input: InvoiceInput): UblResult {
  const hr = profileOf(input.profile) === 'hr';
  const inv = hr ? prepareCroatian(input) : input;
  const totals = computeTotals(hr ? withTaggedReasons(inv) : inv);
  const credit = inv.type === 'credit-note';
  const cur = inv.currency;
  const amount = (name: string, cents: bigint) => el(name, formatCents(cents), { currencyID: cur });

  const extension = hr ? croatianExtension(inv) : null;
  const root = el(credit ? 'CreditNote' : 'Invoice', [
    extension,
    el('cbc:CustomizationID', PROFILE_IDS[profileOf(inv.profile)].customizationId),
    el('cbc:ProfileID', hr ? inv.process : PROFILE_IDS[profileOf(inv.profile)].processId),
    el('cbc:ID', inv.number),
    el('cbc:IssueDate', inv.issueDate),
    hr && el('cbc:IssueTime', inv.issueTime),
    !credit && el('cbc:DueDate', inv.dueDate),
    el(credit ? 'cbc:CreditNoteTypeCode' : 'cbc:InvoiceTypeCode', credit ? '381' : '380'),
    el('cbc:Note', inv.note),
    el('cbc:DocumentCurrencyCode', cur),
    el('cbc:TaxCurrencyCode', inv.taxCurrency?.code),
    el('cbc:AccountingCost', inv.accountingCost),
    el('cbc:BuyerReference', inv.buyerReference),
    period('cac:InvoicePeriod', inv.period),
    el('cac:OrderReference', [el('cbc:ID', inv.orderReference)]),
    inv.precedingInvoice &&
      el('cac:BillingReference', [
        el('cac:InvoiceDocumentReference', [el('cbc:ID', inv.precedingInvoice.number), el('cbc:IssueDate', inv.precedingInvoice.issueDate)]),
      ]),
    el('cac:ContractDocumentReference', [el('cbc:ID', inv.contractReference)]),
    el('cac:AccountingSupplierParty', [
      party(inv.seller, true, hr ? 'FRE' : 'TAX'),
      hr && inv.seller.operator && el('cac:SellerContact', [el('cbc:ID', inv.seller.operator.id), el('cbc:Name', inv.seller.operator.name)]),
    ]),
    el('cac:AccountingCustomerParty', [party(inv.buyer, false)]),
    inv.delivery &&
      el('cac:Delivery', [
        el('cbc:ActualDeliveryDate', inv.delivery.date),
        inv.delivery.address && el('cac:DeliveryLocation', [address('cac:Address', inv.delivery.address)]),
        inv.delivery.partyName && el('cac:DeliveryParty', [el('cac:PartyName', [el('cbc:Name', inv.delivery.partyName)])]),
      ]),
    paymentMeans(inv, credit),
    el('cac:PaymentTerms', [el('cbc:Note', inv.payment?.terms)]),
    ...(inv.allowances ?? []).map((a) => allowanceCharge(a, false, cur, true, hr)),
    ...(inv.charges ?? []).map((c) => allowanceCharge(c, true, cur, true, hr)),
    el('cac:TaxTotal', [
      amount('cbc:TaxAmount', totals.taxTotal),
      ...totals.breakdown.map((b) =>
        el('cac:TaxSubtotal', [amount('cbc:TaxableAmount', b.taxable), amount('cbc:TaxAmount', b.tax), taxCategory('cac:TaxCategory', b.vat, true)]),
      ),
    ]),
    inv.taxCurrency &&
      totals.taxTotalAccounting !== undefined &&
      el('cac:TaxTotal', [el('cbc:TaxAmount', formatCents(totals.taxTotalAccounting), { currencyID: inv.taxCurrency.code })]),
    el('cac:LegalMonetaryTotal', [
      amount('cbc:LineExtensionAmount', totals.lineExtension),
      amount('cbc:TaxExclusiveAmount', totals.taxExclusive),
      amount('cbc:TaxInclusiveAmount', totals.taxInclusive),
      inv.allowances?.length && amount('cbc:AllowanceTotalAmount', totals.allowanceTotal),
      inv.charges?.length && amount('cbc:ChargeTotalAmount', totals.chargeTotal),
      inv.prepaidAmount !== undefined && amount('cbc:PrepaidAmount', totals.prepaid),
      amount('cbc:PayableAmount', totals.payable),
    ]),
    ...inv.lines.map((l, i) => line(l, totals.lines[i].id, totals.lines[i].net, cur, credit, hr)),
  ])!;

  root.attrs = { xmlns: credit ? NS.creditNote : NS.invoice, 'xmlns:cac': NS.cac, 'xmlns:cbc': NS.cbc };
  if (extension) Object.assign(root.attrs, { 'xmlns:ext': HR_NS.ext, 'xmlns:hrextac': HR_NS.hrextac });
  return { xml: `<?xml version="1.0" encoding="UTF-8"?>\n${serialise(root)}\n`, totals };
}

function period(name: string, p?: { start?: string; end?: string }) {
  return p && el(name, [el('cbc:StartDate', p.start), el('cbc:EndDate', p.end)]);
}

function address(name: string, a: Address) {
  return el(name, [
    el('cbc:StreetName', a.street),
    el('cbc:AdditionalStreetName', a.additionalStreet),
    el('cbc:CityName', a.city),
    el('cbc:PostalZone', a.postalCode),
    el('cbc:CountrySubentity', a.subdivision),
    el('cac:Country', [el('cbc:IdentificationCode', a.country)]),
  ]);
}

function party(p: Party, seller: boolean, taxScheme = 'TAX') {
  return el('cac:Party', [
    p.endpoint && el('cbc:EndpointID', p.endpoint.id, { schemeID: p.endpoint.scheme }),
    p.partyId && el('cac:PartyIdentification', [el('cbc:ID', p.partyId, { schemeID: p.partyIdScheme })]),
    p.tradingName && el('cac:PartyName', [el('cbc:Name', p.tradingName)]),
    address('cac:PostalAddress', p.address),
    p.vatId && el('cac:PartyTaxScheme', [el('cbc:CompanyID', p.vatId), el('cac:TaxScheme', [el('cbc:ID', 'VAT')])]),
    seller && p.taxId && el('cac:PartyTaxScheme', [el('cbc:CompanyID', p.taxId), el('cac:TaxScheme', [el('cbc:ID', taxScheme)])]),
    el('cac:PartyLegalEntity', [
      el('cbc:RegistrationName', p.name),
      el('cbc:CompanyID', p.companyId, { schemeID: p.companyIdScheme }),
      seller && el('cbc:CompanyLegalForm', p.legalForm),
    ]),
    p.contact && el('cac:Contact', [el('cbc:Name', p.contact.name), el('cbc:Telephone', p.contact.phone), el('cbc:ElectronicMail', p.contact.email)]),
  ]);
}

function paymentMeans(inv: InvoiceInput, credit: boolean) {
  const p = inv.payment;
  if (!p && !(credit && inv.dueDate)) return null;
  return el('cac:PaymentMeans', [
    el('cbc:PaymentMeansCode', p?.meansCode ?? '30'),
    credit && el('cbc:PaymentDueDate', inv.dueDate),
    el('cbc:PaymentID', p?.reference),
    p?.iban &&
      el('cac:PayeeFinancialAccount', [
        el('cbc:ID', p.iban.replace(/\s+/g, '').toUpperCase()),
        el('cbc:Name', p.accountName),
        p.bic && el('cac:FinancialInstitutionBranch', [el('cbc:ID', p.bic)]),
      ]),
  ]);
}

function taxCategory(name: string, raw: VatSpec, breakdown: boolean, hr = false) {
  const vat = normaliseVat(raw);
  // Croatian lines and charges also carry their national label and the exemption reason.
  const label = hr && !breakdown && vat.label;
  const withExemption = breakdown || (label && ['E', 'O'].includes(vat.category));
  return el(name, [
    el('cbc:ID', vat.category),
    label && el('cbc:Name', label),
    vat.rate !== undefined && el('cbc:Percent', formatDec(dec(vat.rate))),
    withExemption && el('cbc:TaxExemptionReasonCode', vat.exemptionReasonCode),
    withExemption && el('cbc:TaxExemptionReason', vat.exemptionReason),
    el('cac:TaxScheme', [el('cbc:ID', 'VAT')]),
  ]);
}

function allowanceCharge(a: AllowanceCharge, charge: boolean, cur: string, documentLevel: boolean, hr = false) {
  return el('cac:AllowanceCharge', [
    el('cbc:ChargeIndicator', String(charge)),
    el('cbc:AllowanceChargeReasonCode', a.reasonCode),
    el('cbc:AllowanceChargeReason', hr ? tagged(a.vat, a.reason) : a.reason),
    el('cbc:Amount', formatDec(dec(a.amount)), { currencyID: cur }),
    documentLevel && a.vat && taxCategory('cac:TaxCategory', a.vat, false, hr),
  ]);
}

function line(l: Line, id: string, net: bigint, cur: string, credit: boolean, hr: boolean) {
  return el(credit ? 'cac:CreditNoteLine' : 'cac:InvoiceLine', [
    el('cbc:ID', id),
    el('cbc:Note', l.note),
    el(credit ? 'cbc:CreditedQuantity' : 'cbc:InvoicedQuantity', formatDec(dec(l.quantity), 0), { unitCode: l.unitCode ?? 'C62' }),
    el('cbc:LineExtensionAmount', formatCents(net), { currencyID: cur }),
    period('cac:InvoicePeriod', l.period),
    el('cac:OrderLineReference', [el('cbc:LineID', l.orderLineReference)]),
    ...(l.allowances ?? []).map((a) => allowanceCharge(a, false, cur, false)),
    ...(l.charges ?? []).map((c) => allowanceCharge(c, true, cur, false)),
    el('cac:Item', [
      el('cbc:Description', l.description),
      el('cbc:Name', l.name),
      el('cac:BuyersItemIdentification', [el('cbc:ID', l.buyerItemId)]),
      el('cac:SellersItemIdentification', [el('cbc:ID', l.sellerItemId)]),
      l.standardItemId && el('cac:StandardItemIdentification', [el('cbc:ID', l.standardItemId.id, { schemeID: l.standardItemId.scheme })]),
      ...(l.classifications ?? []).map((c) =>
        el('cac:CommodityClassification', [el('cbc:ItemClassificationCode', c.code, { listID: c.scheme, listVersionID: c.version })]),
      ),
      taxCategory('cac:ClassifiedTaxCategory', hr ? { ...l.vat, exemptionReason: tagged(l.vat, l.vat.exemptionReason) } : l.vat, false, hr),
    ]),
    el('cac:Price', [
      el('cbc:PriceAmount', formatDec(dec(l.unitPrice)), { currencyID: cur }),
      l.priceBaseQuantity !== undefined && el('cbc:BaseQuantity', formatDec(dec(l.priceBaseQuantity), 0), { unitCode: l.unitCode ?? 'C62' }),
    ]),
  ]);
}
