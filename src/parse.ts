import { XMLParser } from 'fast-xml-parser';
import { untagged } from './croatia';
import { centsFrom } from './decimal';
import type { Address, AllowanceCharge, InvoiceInput, Line, Party, VatSpec } from './model';
import { profileFromCustomizationId } from './profiles';

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@',
  removeNSPrefix: true,
  // Keep identifiers like "0208" as strings.
  parseTagValue: false,
  parseAttributeValue: false,
  isArray: (name) =>
    ['InvoiceLine', 'CreditNoteLine', 'AllowanceCharge', 'TaxSubtotal', 'Note', 'PaymentMeans', 'TaxTotal', 'CommodityClassification', 'UBLExtension'].includes(
      name,
    ),
});

export class UblParseError extends Error {}

export interface ParsedUbl {
  invoice: InvoiceInput;
  /** Totals as stated in the document, in cents, to compare with recomputed ones. */
  stated: { lineExtension?: bigint; taxExclusive?: bigint; taxTotal?: bigint; taxInclusive?: bigint; payable?: bigint };
  customizationId?: string;
}

type X = any;
const text = (v: X): string | undefined => {
  if (v === undefined || v === null) return undefined;
  if (typeof v === 'object') return v['#text'] !== undefined ? String(v['#text']) : undefined;
  return String(v);
};
const num = (v: X): number | undefined => {
  const t = text(v);
  return t === undefined || t.trim() === '' ? undefined : Number(t);
};
const cents = (v: X): bigint | undefined => {
  const t = text(v);
  return t === undefined ? undefined : centsFrom(t);
};
const first = <T>(v: T | T[] | undefined): T | undefined => (Array.isArray(v) ? v[0] : v);

/** Reads a UBL 2.1 invoice or credit note back into the engine's JSON model. */
export function parseUbl(xml: string): ParsedUbl {
  let doc: X;
  try {
    doc = parser.parse(xml);
  } catch (e) {
    throw new UblParseError(`Not well-formed XML: ${(e as Error).message}`);
  }
  const credit = !!doc.CreditNote;
  const r: X = doc.Invoice ?? doc.CreditNote;
  if (!r) throw new UblParseError('The root element must be a UBL Invoice or CreditNote.');

  const pm = first(r.PaymentMeans) as X;
  const lines: X[] = (credit ? r.CreditNoteLine : r.InvoiceLine) ?? [];
  const allowanceCharges: X[] = r.AllowanceCharge ?? [];
  const isCharge = (ac: X) => text(ac.ChargeIndicator) === 'true';
  const total = r.LegalMonetaryTotal ?? {};
  const profile = profileFromCustomizationId(text(r.CustomizationID));
  const hr = profile === 'hr';
  // Exemption reasons are stated once per VAT category, in the breakdown.
  const header = new Map<string, VatSpec>();
  for (const s of (first(r.TaxTotal)?.TaxSubtotal ?? []) as X[]) {
    const v = vat(s.TaxCategory);
    header.set(vatKey(v), v);
  }
  const hrData = ((r.UBLExtensions?.UBLExtension ?? []) as X[]).map((e) => e?.ExtensionContent?.HRFISK20Data).find(Boolean);

  const invoice: InvoiceInput = clean({
    type: credit ? 'credit-note' : 'invoice',
    profile,
    number: text(r.ID) ?? '',
    issueDate: text(r.IssueDate) ?? '',
    issueTime: hr ? text(r.IssueTime) : undefined,
    process: hr ? text(r.ProfileID) : undefined,
    dueDate: text(r.DueDate) ?? text(pm?.PaymentDueDate),
    currency: text(r.DocumentCurrencyCode) ?? '',
    taxCurrency: taxCurrency(r),
    buyerReference: text(r.BuyerReference),
    orderReference: text(r.OrderReference?.ID),
    contractReference: text(r.ContractDocumentReference?.ID),
    accountingCost: text(r.AccountingCost),
    precedingInvoice: r.BillingReference?.InvoiceDocumentReference
      ? clean({ number: text(r.BillingReference.InvoiceDocumentReference.ID) ?? '', issueDate: text(r.BillingReference.InvoiceDocumentReference.IssueDate) })
      : undefined,
    note: text(first(r.Note)),
    period: r.InvoicePeriod ? clean({ start: text(r.InvoicePeriod.StartDate), end: text(r.InvoicePeriod.EndDate) }) : undefined,
    seller: clean({ ...party(r.AccountingSupplierParty?.Party), operator: operator(r.AccountingSupplierParty?.SellerContact) }),
    buyer: party(r.AccountingCustomerParty?.Party),
    delivery: r.Delivery
      ? clean({
          date: text(r.Delivery.ActualDeliveryDate),
          address: r.Delivery.DeliveryLocation?.Address ? address(r.Delivery.DeliveryLocation.Address) : undefined,
          partyName: text(r.Delivery.DeliveryParty?.PartyName?.Name),
        })
      : undefined,
    payment:
      pm || r.PaymentTerms
        ? clean({
            meansCode: text(pm?.PaymentMeansCode),
            reference: text(pm?.PaymentID),
            iban: text(pm?.PayeeFinancialAccount?.ID),
            accountName: text(pm?.PayeeFinancialAccount?.Name),
            bic: text(pm?.PayeeFinancialAccount?.FinancialInstitutionBranch?.ID),
            terms: text(first(r.PaymentTerms?.Note)),
          })
        : undefined,
    allowances: nonEmpty(allowanceCharges.filter((ac) => !isCharge(ac)).map((ac) => allowance(ac, header))),
    charges: nonEmpty(allowanceCharges.filter(isCharge).map((ac) => allowance(ac, header))),
    prepaidAmount: num(total.PrepaidAmount),
    cashAccounting: hrData?.HRObracunPDVPoNaplati ? true : undefined,
    lines: lines.map((l) => line(l, credit, header)),
  });

  return {
    invoice,
    stated: {
      lineExtension: cents(total.LineExtensionAmount),
      taxExclusive: cents(total.TaxExclusiveAmount),
      taxInclusive: cents(total.TaxInclusiveAmount),
      payable: cents(total.PayableAmount),
      taxTotal: cents(first(r.TaxTotal)?.TaxAmount),
    },
    customizationId: text(r.CustomizationID),
  };
}

function address(a: X): Address {
  return clean({
    street: text(a?.StreetName),
    additionalStreet: text(a?.AdditionalStreetName),
    city: text(a?.CityName),
    postalCode: text(a?.PostalZone),
    subdivision: text(a?.CountrySubentity),
    country: text(a?.Country?.IdentificationCode) ?? '',
  });
}

function party(p: X): Party {
  const legal = p?.PartyLegalEntity ?? {};
  // The same element also carries the SEPA creditor reference, which is not an identifier of the party.
  const partyId = [p?.PartyIdentification].flat().find((i: X) => i?.ID && i.ID['@schemeID'] !== 'SEPA')?.ID;
  const schemes: X[] = [p?.PartyTaxScheme].flat().filter(Boolean);
  const vatScheme = schemes.find((s) => text(s?.TaxScheme?.ID) === 'VAT');
  const localScheme = schemes.find((s) => text(s?.TaxScheme?.ID) !== 'VAT');
  return clean({
    name: text(legal.RegistrationName) ?? '',
    tradingName: text(p?.PartyName?.Name),
    vatId: text(vatScheme?.CompanyID),
    taxId: text(localScheme?.CompanyID),
    partyId: text(partyId),
    partyIdScheme: partyId?.['@schemeID'],
    companyId: text(legal.CompanyID),
    companyIdScheme: legal.CompanyID?.['@schemeID'],
    legalForm: text(legal.CompanyLegalForm),
    endpoint: p?.EndpointID ? { scheme: p.EndpointID['@schemeID'] ?? '', id: text(p.EndpointID) ?? '' } : undefined,
    address: address(p?.PostalAddress),
    contact: p?.Contact ? clean({ name: text(p.Contact.Name), phone: text(p.Contact.Telephone), email: text(p.Contact.ElectronicMail) }) : undefined,
  });
}

/** The person issuing a Croatian invoice. */
const operator = (c: X): Party['operator'] => (c?.ID || c?.Name ? { name: text(c.Name) ?? '', id: text(c.ID) ?? '' } : undefined);

const vatKey = (v: VatSpec) => `${v.category}|${v.rate ?? 0}`;

/** A VAT category; without a reason of its own it takes the one from the document's breakdown. */
function vat(c: X, header?: Map<string, VatSpec>): VatSpec {
  const v: VatSpec = {
    category: (text(c?.ID) ?? '') as VatSpec['category'],
    rate: num(c?.Percent),
    exemptionReason: untagged(text(first(c?.TaxExemptionReason))),
    exemptionReasonCode: text(c?.TaxExemptionReasonCode),
    label: text(c?.Name),
  };
  if (!v.exemptionReason && !v.exemptionReasonCode) {
    const h = header?.get(vatKey(v));
    v.exemptionReason = h?.exemptionReason;
    v.exemptionReasonCode = h?.exemptionReasonCode;
  }
  return clean(v);
}

function allowance(ac: X, header?: Map<string, VatSpec>): AllowanceCharge {
  return clean({
    amount: num(ac.Amount) ?? 0,
    reason: untagged(text(ac.AllowanceChargeReason)),
    reasonCode: text(ac.AllowanceChargeReasonCode),
    vat: header && ac.TaxCategory ? vat(ac.TaxCategory, header) : undefined,
  });
}

function line(l: X, credit: boolean, header: Map<string, VatSpec>): Line {
  const qty = credit ? l.CreditedQuantity : l.InvoicedQuantity;
  const acs: X[] = l.AllowanceCharge ?? [];
  return clean({
    id: text(l.ID),
    note: text(first(l.Note)),
    name: text(l.Item?.Name) ?? '',
    description: text(l.Item?.Description),
    quantity: num(qty) ?? 0,
    unitCode: qty?.['@unitCode'],
    unitPrice: num(l.Price?.PriceAmount) ?? 0,
    priceBaseQuantity: num(l.Price?.BaseQuantity),
    vat: vat(l.Item?.ClassifiedTaxCategory, header),
    sellerItemId: text(l.Item?.SellersItemIdentification?.ID),
    buyerItemId: text(l.Item?.BuyersItemIdentification?.ID),
    standardItemId: l.Item?.StandardItemIdentification
      ? { scheme: l.Item.StandardItemIdentification.ID?.['@schemeID'] ?? '', id: text(l.Item.StandardItemIdentification.ID) ?? '' }
      : undefined,
    classifications: nonEmpty(((l.Item?.CommodityClassification ?? []) as X[]).map((c) => classification(c.ItemClassificationCode))),
    allowances: nonEmpty(acs.filter((ac) => text(ac.ChargeIndicator) !== 'true').map((ac) => allowance(ac))),
    charges: nonEmpty(acs.filter((ac) => text(ac.ChargeIndicator) === 'true').map((ac) => allowance(ac))),
    period: l.InvoicePeriod ? clean({ start: text(l.InvoicePeriod.StartDate), end: text(l.InvoicePeriod.EndDate) }) : undefined,
    orderLineReference: text(l.OrderLineReference?.LineID),
  });
}

const classification = (c: X) => clean({ scheme: c?.['@listID'] ?? '', code: text(c) ?? '', version: c?.['@listVersionID'] as string | undefined });

const nonEmpty = <T>(a: T[]) => (a.length ? a : undefined);

/** Drops undefined keys so parsed objects compare cleanly with inputs. */
function clean<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
}

/**
 * BT-6 and BT-111. The document does not carry the exchange rate, so it is derived
 * from the two VAT totals (1 when there is no VAT to compare).
 */
function taxCurrency(r: X): InvoiceInput['taxCurrency'] {
  const code = text(r.TaxCurrencyCode);
  if (!code) return undefined;
  const totals: X[] = r.TaxTotal ?? [];
  const inDoc = totals.find((t) => t?.TaxAmount?.['@currencyID'] !== code);
  const inTax = totals.find((t) => t?.TaxAmount?.['@currencyID'] === code);
  const a = num(inDoc?.TaxAmount);
  const b = num(inTax?.TaxAmount);
  return { code, rate: a && b ? Number((b / a).toFixed(6)) : 1 };
}
