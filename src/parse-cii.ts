import { XMLParser } from 'fast-xml-parser';
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream, PDFHexString, PDFString, decodePDFRawStream } from 'pdf-lib';
import { centsFrom } from './decimal';
import type { Address, AllowanceCharge, InvoiceInput, Line, Party, VatSpec } from './model';
import { UblParseError, type ParsedUbl } from './parse';
import { profileFromCustomizationId } from './profiles';

// Inbound CII (UN/CEFACT D16B) and Factur-X / ZUGFeRD PDFs → the JSON model.

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@',
  removeNSPrefix: true,
  parseTagValue: false,
  parseAttributeValue: false,
  isArray: (name) =>
    [
      'IncludedSupplyChainTradeLineItem',
      'SpecifiedTradeAllowanceCharge',
      'ApplicableTradeTax',
      'IncludedNote',
      'SpecifiedTradeSettlementPaymentMeans',
      'SpecifiedTaxRegistration',
      'SpecifiedTradePaymentTerms',
      'DesignatedProductClassification',
    ].includes(name),
});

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
  const t = text(Array.isArray(v) ? v[0] : v);
  return t === undefined ? undefined : centsFrom(t);
};
/** udt:DateTimeString in format 102 → YYYY-MM-DD. */
const date = (v: X): string | undefined => {
  const t = text(v?.DateTimeString);
  return t && /^\d{8}$/.test(t) ? `${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6, 8)}` : t;
};

export function parseCii(xml: string): ParsedUbl {
  let doc: X;
  try {
    doc = parser.parse(xml);
  } catch (e) {
    throw new UblParseError(`Not well-formed XML: ${(e as Error).message}`);
  }
  const r = doc.CrossIndustryInvoice;
  if (!r) throw new UblParseError('The root element must be rsm:CrossIndustryInvoice.');
  const tx = r.SupplyChainTradeTransaction ?? {};
  const ag = tx.ApplicableHeaderTradeAgreement ?? {};
  const dl = tx.ApplicableHeaderTradeDelivery ?? {};
  const st = tx.ApplicableHeaderTradeSettlement ?? {};
  const sum = st.SpecifiedTradeSettlementHeaderMonetarySummation ?? {};
  const pm = st.SpecifiedTradeSettlementPaymentMeans?.[0];
  const terms = st.SpecifiedTradePaymentTerms?.[0];
  const typeCode = text(r.ExchangedDocument?.TypeCode);
  const guideline = text(r.ExchangedDocumentContext?.GuidelineSpecifiedDocumentContextParameter?.ID);
  const acs: X[] = st.SpecifiedTradeAllowanceCharge ?? [];
  const isCharge = (ac: X) => text(ac.ChargeIndicator?.Indicator) === 'true';
  const taxByCat = new Map<string, X>((st.ApplicableTradeTax ?? []).map((t: X) => [`${text(t.CategoryCode)}|${num(t.RateApplicablePercent) ?? ''}`, t]));

  const invoice: InvoiceInput = clean({
    type: typeCode === '381' ? 'credit-note' : 'invoice',
    profile: profileFromCustomizationId(guideline),
    number: text(r.ExchangedDocument?.ID) ?? '',
    issueDate: date(r.ExchangedDocument?.IssueDateTime) ?? '',
    dueDate: date(terms?.DueDateDateTime),
    currency: text(st.InvoiceCurrencyCode) ?? '',
    buyerReference: text(ag.BuyerReference),
    orderReference: text(ag.BuyerOrderReferencedDocument?.IssuerAssignedID),
    contractReference: text(ag.ContractReferencedDocument?.IssuerAssignedID),
    accountingCost: text(st.ReceivableSpecifiedTradeAccountingAccount?.ID),
    precedingInvoice: st.InvoiceReferencedDocument
      ? clean({ number: text(st.InvoiceReferencedDocument.IssuerAssignedID) ?? '', issueDate: date(st.InvoiceReferencedDocument.FormattedIssueDateTime) })
      : undefined,
    note: text(r.ExchangedDocument?.IncludedNote?.[0]?.Content),
    period: st.BillingSpecifiedPeriod
      ? clean({ start: date(st.BillingSpecifiedPeriod.StartDateTime), end: date(st.BillingSpecifiedPeriod.EndDateTime) })
      : undefined,
    seller: party(ag.SellerTradeParty),
    buyer: party(ag.BuyerTradeParty),
    delivery:
      dl.ShipToTradeParty || dl.ActualDeliverySupplyChainEvent
        ? clean({
            date: date(dl.ActualDeliverySupplyChainEvent?.OccurrenceDateTime),
            address: dl.ShipToTradeParty?.PostalTradeAddress ? address(dl.ShipToTradeParty.PostalTradeAddress) : undefined,
            partyName: text(dl.ShipToTradeParty?.Name),
          })
        : undefined,
    payment:
      pm || terms || st.PaymentReference
        ? clean({
            meansCode: text(pm?.TypeCode),
            reference: text(st.PaymentReference),
            iban: text(pm?.PayeePartyCreditorFinancialAccount?.IBANID),
            accountName: text(pm?.PayeePartyCreditorFinancialAccount?.AccountName),
            bic: text(pm?.PayeeSpecifiedCreditorFinancialInstitution?.BICID),
            terms: text(terms?.Description),
          })
        : undefined,
    allowances: nonEmpty(acs.filter((ac) => !isCharge(ac)).map((ac) => allowance(ac, taxByCat))),
    charges: nonEmpty(acs.filter(isCharge).map((ac) => allowance(ac, taxByCat))),
    prepaidAmount: num(sum.TotalPrepaidAmount),
    lines: (tx.IncludedSupplyChainTradeLineItem ?? []).map((l: X) => line(l, taxByCat)),
  });

  return {
    invoice,
    stated: {
      lineExtension: cents(sum.LineTotalAmount),
      taxExclusive: cents(sum.TaxBasisTotalAmount),
      taxInclusive: cents(sum.GrandTotalAmount),
      payable: cents(sum.DuePayableAmount),
      taxTotal: cents([sum.TaxTotalAmount].flat().find((t: X) => !t?.['@currencyID'] || t['@currencyID'] === text(st.InvoiceCurrencyCode))),
    },
    customizationId: guideline,
  };
}

function address(a: X): Address {
  return clean({
    street: text(a?.LineOne),
    additionalStreet: text(a?.LineTwo),
    city: text(a?.CityName),
    postalCode: text(a?.PostcodeCode),
    subdivision: text(a?.CountrySubDivisionName),
    country: text(a?.CountryID) ?? '',
  });
}

const first = (v: X): X => (Array.isArray(v) ? v[0] : v);

function party(p: X): Party {
  const legal = p?.SpecifiedLegalOrganization;
  const contact = p?.DefinedTradeContact;
  const registration = (scheme: string) => text((p?.SpecifiedTaxRegistration ?? []).find((t: X) => t?.ID?.['@schemeID'] === scheme)?.ID);
  return clean({
    name: text(p?.Name) ?? '',
    tradingName: text(legal?.TradingBusinessName),
    vatId: registration('VA'),
    taxId: registration('FC'),
    partyId: text(first(p?.ID)) ?? text(first(p?.GlobalID)),
    partyIdScheme: p?.ID ? undefined : first(p?.GlobalID)?.['@schemeID'],
    companyId: text(legal?.ID),
    companyIdScheme: legal?.ID?.['@schemeID'],
    legalForm: text(p?.Description),
    endpoint: p?.URIUniversalCommunication?.URIID
      ? { scheme: p.URIUniversalCommunication.URIID['@schemeID'] ?? '', id: text(p.URIUniversalCommunication.URIID) ?? '' }
      : undefined,
    address: address(p?.PostalTradeAddress),
    contact: contact
      ? clean({
          name: text(contact.PersonName),
          phone: text(contact.TelephoneUniversalCommunication?.CompleteNumber),
          email: text(contact.EmailURIUniversalCommunication?.URIID),
        })
      : undefined,
  });
}

function vat(t: X, header?: Map<string, X>): VatSpec {
  const category = (text(t?.CategoryCode) ?? '') as VatSpec['category'];
  const rate = num(t?.RateApplicablePercent);
  // Exemption reasons live on the header breakdown in CII.
  const h = header?.get(`${category}|${rate ?? ''}`);
  return clean({ category, rate, exemptionReason: text(h?.ExemptionReason), exemptionReasonCode: text(h?.ExemptionReasonCode) });
}

function allowance(ac: X, header?: Map<string, X>): AllowanceCharge {
  return clean({
    amount: num(ac.ActualAmount) ?? 0,
    reason: text(ac.Reason),
    reasonCode: text(ac.ReasonCode),
    vat: ac.CategoryTradeTax ? vat(ac.CategoryTradeTax, header) : undefined,
  });
}

function line(l: X, header: Map<string, X>): Line {
  const p = l.SpecifiedTradeProduct ?? {};
  const ag = l.SpecifiedLineTradeAgreement ?? {};
  const st = l.SpecifiedLineTradeSettlement ?? {};
  const qty = l.SpecifiedLineTradeDelivery?.BilledQuantity;
  const acs: X[] = st.SpecifiedTradeAllowanceCharge ?? [];
  const isCharge = (ac: X) => text(ac.ChargeIndicator?.Indicator) === 'true';
  const v = vat(st.ApplicableTradeTax?.[0], header);
  return clean({
    id: text(l.AssociatedDocumentLineDocument?.LineID),
    note: text(l.AssociatedDocumentLineDocument?.IncludedNote?.[0]?.Content),
    name: text(p.Name) ?? '',
    description: text(p.Description),
    quantity: num(qty) ?? 0,
    unitCode: qty?.['@unitCode'],
    unitPrice: num(ag.NetPriceProductTradePrice?.ChargeAmount) ?? 0,
    priceBaseQuantity: num(ag.NetPriceProductTradePrice?.BasisQuantity),
    vat: v,
    sellerItemId: text(p.SellerAssignedID),
    buyerItemId: text(p.BuyerAssignedID),
    standardItemId: p.GlobalID ? { scheme: p.GlobalID['@schemeID'] ?? '', id: text(p.GlobalID) ?? '' } : undefined,
    classifications: nonEmpty(
      ((p.DesignatedProductClassification ?? []) as X[]).map((c) =>
        clean({ scheme: c?.ClassCode?.['@listID'] ?? '', code: text(c?.ClassCode) ?? '', version: c?.ClassCode?.['@listVersionID'] as string | undefined }),
      ),
    ),
    allowances: nonEmpty(acs.filter((ac) => !isCharge(ac)).map((ac) => allowance(ac))),
    charges: nonEmpty(acs.filter(isCharge).map((ac) => allowance(ac))),
    period: st.BillingSpecifiedPeriod
      ? clean({ start: date(st.BillingSpecifiedPeriod.StartDateTime), end: date(st.BillingSpecifiedPeriod.EndDateTime) })
      : undefined,
    orderLineReference: text(ag.BuyerOrderReferencedDocument?.LineID),
  });
}

const nonEmpty = <T>(a: T[]) => (a.length ? a : undefined);
function clean<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
}

/** Names a hybrid PDF may use for its embedded invoice (Factur-X, ZUGFeRD 2.x, ZUGFeRD 1, XRechnung). */
const XML_NAMES = ['factur-x.xml', 'zugferd-invoice.xml', 'ZUGFeRD-invoice.xml', 'xrechnung.xml'];

/** The invoice XML embedded in a Factur-X / ZUGFeRD PDF. */
export async function extractInvoiceXml(pdf: Uint8Array): Promise<{ name: string; xml: string }> {
  let doc: PDFDocument;
  try {
    doc = await PDFDocument.load(pdf, { updateMetadata: false });
  } catch (e) {
    throw new UblParseError(`Not a readable PDF: ${(e as Error).message}`);
  }
  let names: PDFDict | undefined;
  try {
    names = doc.catalog.lookupMaybe(PDFName.of('Names'), PDFDict)?.lookupMaybe(PDFName.of('EmbeddedFiles'), PDFDict);
  } catch (e) {
    throw new UblParseError(`Not a readable PDF: ${(e as Error).message}`);
  }
  const found: Array<{ name: string; xml: string }> = [];
  const walk = (node: PDFDict | undefined) => {
    if (!node) return;
    const arr = node.lookupMaybe(PDFName.of('Names'), PDFArray);
    for (let i = 0; arr && i + 1 < arr.size(); i += 2) {
      const key = arr.lookup(i);
      const name = key instanceof PDFString || key instanceof PDFHexString ? key.decodeText() : '';
      const spec = arr.lookup(i + 1, PDFDict);
      const stream = spec.lookupMaybe(PDFName.of('EF'), PDFDict)?.lookup(PDFName.of('F'));
      if (stream instanceof PDFRawStream) found.push({ name, xml: new TextDecoder().decode(decodePDFRawStream(stream).decode()) });
    }
    const kids = node.lookupMaybe(PDFName.of('Kids'), PDFArray);
    for (let i = 0; kids && i < kids.size(); i++) walk(kids.lookup(i, PDFDict));
  };
  walk(names);
  const hit = found.find((f) => XML_NAMES.includes(f.name)) ?? found.find((f) => f.name.toLowerCase().endsWith('.xml'));
  if (!hit) throw new UblParseError('This PDF has no embedded invoice XML (factur-x.xml or zugferd-invoice.xml).');
  return hit;
}

/** Parses an invoice in any supported syntax: UBL, CII, or a Factur-X / ZUGFeRD PDF. */
export async function parseAny(body: Uint8Array, parseUbl: (xml: string) => ParsedUbl): Promise<ParsedUbl & { syntax: 'ubl' | 'cii' | 'facturx' }> {
  if (body.length > 4 && new TextDecoder().decode(body.subarray(0, 5)) === '%PDF-') {
    const { xml } = await extractInvoiceXml(body);
    return { ...parseCii(xml), syntax: 'facturx' };
  }
  const xml = new TextDecoder().decode(body);
  if (/<(?:\w+:)?CrossIndustryInvoice[\s>]/.test(xml)) return { ...parseCii(xml), syntax: 'cii' };
  return { ...parseUbl(xml), syntax: 'ubl' };
}
