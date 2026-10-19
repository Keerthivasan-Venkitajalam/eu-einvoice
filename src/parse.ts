import { XMLParser } from 'fast-xml-parser';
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
  isArray: (name) => ['InvoiceLine', 'CreditNoteLine', 'AllowanceCharge', 'TaxSubtotal', 'Note', 'PaymentMeans', 'TaxTotal'].includes(name),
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

  const invoice: InvoiceInput = clean({
    type: credit ? 'credit-note' : 'invoice',
    profile: profileFromCustomizationId(text(r.CustomizationID)),
    number: text(r.ID) ?? '',
    issueDate: text(r.IssueDate) ?? '',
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
    seller: party(r.AccountingSupplierParty?.Party),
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
    allowances: nonEmpty(allowanceCharges.filter((ac) => !isCharge(ac)).map((ac) => allowance(ac, true))),
    charges: nonEmpty(allowanceCharges.filter(isCharge).map((ac) => allowance(ac, true))),
    prepaidAmount: num(total.PrepaidAmount),
    lines: lines.map((l) => line(l, credit)),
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
  const vatScheme = [p?.PartyTaxScheme].flat().find((s: X) => text(s?.TaxScheme?.ID) === 'VAT');
  return clean({
    name: text(legal.RegistrationName) ?? '',
    tradingName: text(p?.PartyName?.Name),
    vatId: text(vatScheme?.CompanyID),
    companyId: text(legal.CompanyID),
    companyIdScheme: legal.CompanyID?.['@schemeID'],
    legalForm: text(legal.CompanyLegalForm),
    endpoint: p?.EndpointID ? { scheme: p.EndpointID['@schemeID'] ?? '', id: text(p.EndpointID) ?? '' } : undefined,
    address: address(p?.PostalAddress),
    contact: p?.Contact ? clean({ name: text(p.Contact.Name), phone: text(p.Contact.Telephone), email: text(p.Contact.ElectronicMail) }) : undefined,
  });
}

function vat(c: X): VatSpec {
  return clean({
    category: (text(c?.ID) ?? '') as VatSpec['category'],
    rate: num(c?.Percent),
    exemptionReason: text(c?.TaxExemptionReason),
    exemptionReasonCode: text(c?.TaxExemptionReasonCode),
  });
}

function allowance(ac: X, withVat: boolean): AllowanceCharge {
  return clean({
    amount: num(ac.Amount) ?? 0,
    reason: text(ac.AllowanceChargeReason),
    reasonCode: text(ac.AllowanceChargeReasonCode),
    vat: withVat && ac.TaxCategory ? vat(ac.TaxCategory) : undefined,
  });
}

function line(l: X, credit: boolean): Line {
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
    vat: vat(l.Item?.ClassifiedTaxCategory),
    sellerItemId: text(l.Item?.SellersItemIdentification?.ID),
    buyerItemId: text(l.Item?.BuyersItemIdentification?.ID),
    standardItemId: l.Item?.StandardItemIdentification
      ? { scheme: l.Item.StandardItemIdentification.ID?.['@schemeID'] ?? '', id: text(l.Item.StandardItemIdentification.ID) ?? '' }
      : undefined,
    allowances: nonEmpty(acs.filter((ac) => text(ac.ChargeIndicator) !== 'true').map((ac) => allowance(ac, false))),
    charges: nonEmpty(acs.filter((ac) => text(ac.ChargeIndicator) === 'true').map((ac) => allowance(ac, false))),
    period: l.InvoicePeriod ? clean({ start: text(l.InvoicePeriod.StartDate), end: text(l.InvoicePeriod.EndDate) }) : undefined,
    orderLineReference: text(l.OrderLineReference?.LineID),
  });
}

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
