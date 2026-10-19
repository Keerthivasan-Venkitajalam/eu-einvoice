// The simplified JSON invoice that API clients send. The engine turns it into
// EN 16931 documents: UBL or UN/CEFACT CII, for Peppol BIS Billing 3.0,
// XRechnung 3.0 or plain EN 16931 (Factur-X / ZUGFeRD). Business-term numbers
// (BT-xx) refer to EN 16931-1.

import type { Profile } from './profiles';

export type VatCategory = 'S' | 'Z' | 'E' | 'AE' | 'K' | 'G' | 'O' | 'L' | 'M';

export interface VatSpec {
  /** BT-151 / BT-118: UNCL5305 VAT category. */
  category: VatCategory;
  /** BT-152 / BT-119: percentage. Omit for category O. */
  rate?: number;
  /** BT-120: required for exempt categories (filled in automatically for AE, K, G, O). */
  exemptionReason?: string;
  /** BT-121: VATEX code, e.g. VATEX-EU-AE. */
  exemptionReasonCode?: string;
}

export interface Address {
  street?: string;
  additionalStreet?: string;
  city?: string;
  postalCode?: string;
  subdivision?: string;
  /** ISO 3166-1 alpha-2. */
  country: string;
}

export interface Party {
  /** BT-27 / BT-44: legal registration name. */
  name: string;
  tradingName?: string;
  /** BT-31 / BT-48: VAT identifier with country prefix, e.g. BE0123456749. */
  vatId?: string;
  /** BT-30 / BT-47: legal registration id (e.g. Belgian enterprise number). */
  companyId?: string;
  companyIdScheme?: string;
  /** BT-34 / BT-49: electronic address (Peppol participant id). Required for Peppol and XRechnung. */
  endpoint?: { scheme: string; id: string };
  address: Address;
  contact?: { name?: string; phone?: string; email?: string };
  /** BT-33: seller additional legal information (e.g. "RPR Brussel"). */
  legalForm?: string;
}

export interface AllowanceCharge {
  amount: number;
  reason?: string;
  /** UNCL5189 (allowances) or UNCL7161 (charges). */
  reasonCode?: string;
  /** Document-level only: the VAT category the allowance/charge falls under. */
  vat?: VatSpec;
}

export interface Line {
  id?: string;
  /** BT-153 */
  name: string;
  /** BT-154 */
  description?: string;
  note?: string;
  quantity: number;
  /** UN/ECE Rec 20/21 unit, default C62 ("one"). */
  unitCode?: string;
  /** BT-146: net price. */
  unitPrice: number;
  /** BT-149 */
  priceBaseQuantity?: number;
  vat: VatSpec;
  sellerItemId?: string;
  buyerItemId?: string;
  standardItemId?: { scheme: string; id: string };
  allowances?: AllowanceCharge[];
  charges?: AllowanceCharge[];
  period?: { start?: string; end?: string };
  orderLineReference?: string;
}

export interface InvoiceInput {
  type?: 'invoice' | 'credit-note';
  /** Which specification to follow (default peppol). See profiles.ts. */
  profile?: Profile;
  /** BT-1 */
  number: string;
  /** BT-2, YYYY-MM-DD */
  issueDate: string;
  /** BT-9 */
  dueDate?: string;
  /** BT-5, ISO 4217 */
  currency: string;
  /**
   * BT-6: the currency VAT is accounted in, when it differs from the invoice currency
   * (Romania requires RON). `rate` converts invoice currency to it: BT-111 = BT-110 × rate.
   */
  taxCurrency?: { code: string; rate: number };
  /** BT-10: required by Peppol unless an order reference is given. */
  buyerReference?: string;
  /** BT-13 */
  orderReference?: string;
  /** BT-12 */
  contractReference?: string;
  /** BT-19 */
  accountingCost?: string;
  /** BT-25/26: the invoice a credit note corrects. */
  precedingInvoice?: { number: string; issueDate?: string /** Poland: the corrected invoice's KSeF number. */; ksefNumber?: string };
  /** BT-22 */
  note?: string;
  period?: { start?: string; end?: string };
  seller: Party;
  buyer: Party;
  delivery?: { date?: string; address?: Address; partyName?: string };
  payment?: {
    /** UNCL4461, default 30 (credit transfer); 58 is SEPA credit transfer. */
    meansCode?: string;
    iban?: string;
    bic?: string;
    accountName?: string;
    /** BT-83: remittance information / structured communication. */
    reference?: string;
    /** BT-20 */
    terms?: string;
  };
  allowances?: AllowanceCharge[];
  charges?: AllowanceCharge[];
  /** BT-113 */
  prepaidAmount?: number;
  /** BG-25: at least one. */
  lines: Line[];
}

/** Totals computed by the engine (all in cents). */
export interface Totals {
  lines: Array<{ id: string; net: bigint }>;
  lineExtension: bigint;
  allowanceTotal: bigint;
  chargeTotal: bigint;
  taxExclusive: bigint;
  taxTotal: bigint;
  /** BT-111, when a VAT accounting currency is given. */
  taxTotalAccounting?: bigint;
  taxInclusive: bigint;
  prepaid: bigint;
  payable: bigint;
  breakdown: Array<{ vat: Required<Pick<VatSpec, 'category'>> & VatSpec; taxable: bigint; tax: bigint }>;
}
