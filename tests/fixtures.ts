import type { InvoiceInput, Party } from '../src/model';

// Fictitious parties. Enterprise numbers and IBANs have valid check digits.
export const seller: Party = {
  name: 'Atelier Lumière BV',
  tradingName: 'Lumière Studio',
  vatId: 'BE0123456749',
  companyId: '0123456749',
  companyIdScheme: '0208',
  legalForm: 'RPR Brussel',
  endpoint: { scheme: '0208', id: '0123456749' },
  address: { street: 'Rue de la Loi 16', city: 'Brussel', postalCode: '1000', country: 'BE' },
  contact: { name: 'Lea Peeters', email: 'billing@lumiere.example' },
};

export const buyerBE: Party = {
  name: 'Brouwerij De Kroon NV',
  vatId: 'BE0765432146',
  companyId: '0765432146',
  companyIdScheme: '0208',
  endpoint: { scheme: '0208', id: '0765432146' },
  address: { street: 'Grote Markt 1', city: 'Gent', postalCode: '9000', country: 'BE' },
};

export const buyerNL: Party = {
  name: 'Tulp Software B.V.',
  vatId: 'NL123456789B01',
  endpoint: { scheme: '0106', id: '12345678' },
  address: { street: 'Keizersgracht 100', city: 'Amsterdam', postalCode: '1015 AA', country: 'NL' },
};

export const buyerDE: Party = {
  name: 'Rheinwerk GmbH',
  vatId: 'DE123456789',
  endpoint: { scheme: '9930', id: 'DE123456789' },
  address: { street: 'Domstraße 5', city: 'Köln', postalCode: '50667', country: 'DE' },
};

export const buyerUS: Party = {
  name: 'Lakeside Inc.',
  endpoint: { scheme: '0088', id: '0614141000005' },
  address: { street: '1 Main St', city: 'Chicago', postalCode: '60601', country: 'US' },
};

const payment = { meansCode: '30', iban: 'BE68 5390 0754 7034', bic: 'GKCCBEBB', reference: '+++090/9337/55493+++' };

/** Domestic Belgian invoice exercising most features. */
export const domestic: InvoiceInput = {
  number: 'INV-2026-0042',
  issueDate: '2026-10-14',
  dueDate: '2026-11-13',
  currency: 'EUR',
  buyerReference: 'PO-77881',
  orderReference: 'PO-77881',
  note: 'Thank you for your business.',
  period: { start: '2026-09-01', end: '2026-09-30' },
  seller,
  buyer: buyerBE,
  delivery: { date: '2026-09-30', address: { street: 'Grote Markt 1', city: 'Gent', postalCode: '9000', country: 'BE' } },
  payment: { ...payment, terms: 'Net 30 days' },
  allowances: [{ amount: 25, reason: 'Loyalty discount', reasonCode: '95', vat: { category: 'S', rate: 21 } }],
  charges: [{ amount: 12.5, reason: 'Delivery', vat: { category: 'S', rate: 21 } }],
  prepaidAmount: 100,
  lines: [
    { name: 'Brand identity workshop', quantity: 2, unitCode: 'DAY', unitPrice: 950, vat: { category: 'S', rate: 21 }, sellerItemId: 'WS-01' },
    {
      name: 'Printed catalogues',
      description: 'A4, 48 pages, matte',
      quantity: 3,
      unitCode: 'C62',
      unitPrice: 0.3333,
      vat: { category: 'S', rate: 21 },
      allowances: [{ amount: 0.5, reason: 'Volume' }],
    },
    { name: 'Design books', quantity: 4, unitPrice: 39.99, vat: { category: 'S', rate: 6 }, standardItemId: { scheme: '0160', id: '9783161484100' } },
    { name: 'Paper (per 1000 sheets)', quantity: 2500, unitCode: 'C62', unitPrice: 12.4, priceBaseQuantity: 1000, vat: { category: 'S', rate: 21 } },
  ],
};

export const creditNote: InvoiceInput = {
  type: 'credit-note',
  number: 'CN-2026-0007',
  issueDate: '2026-10-20',
  dueDate: '2026-10-20',
  currency: 'EUR',
  buyerReference: 'PO-77881',
  precedingInvoice: { number: 'INV-2026-0042', issueDate: '2026-10-14' },
  seller,
  buyer: buyerBE,
  payment,
  lines: [{ name: 'Design books (returned)', quantity: 1, unitPrice: 39.99, vat: { category: 'S', rate: 6 } }],
};

export const reverseCharge: InvoiceInput = {
  number: 'INV-2026-0050',
  issueDate: '2026-10-14',
  dueDate: '2026-11-13',
  currency: 'EUR',
  buyerReference: 'TULP-PO-12',
  seller,
  buyer: buyerNL,
  payment,
  lines: [{ name: 'UX consultancy', quantity: 12.5, unitCode: 'HUR', unitPrice: 110, vat: { category: 'AE' } }],
};

export const intraCommunity: InvoiceInput = {
  number: 'INV-2026-0051',
  issueDate: '2026-10-14',
  dueDate: '2026-11-13',
  currency: 'EUR',
  buyerReference: 'RW-445',
  seller,
  buyer: buyerDE,
  delivery: { date: '2026-10-10', address: { city: 'Köln', postalCode: '50667', country: 'DE' } },
  payment,
  lines: [{ name: 'Lighting fixtures', quantity: 10, unitPrice: 245.5, vat: { category: 'K' } }],
};

export const exportG: InvoiceInput = {
  number: 'INV-2026-0052',
  issueDate: '2026-10-14',
  currency: 'USD',
  buyerReference: 'LS-1',
  seller,
  buyer: buyerUS,
  payment: { ...payment, terms: 'Prepayment' },
  lines: [{ name: 'Lighting fixtures', quantity: 4, unitPrice: 260, vat: { category: 'G' } }],
};

export const exempt: InvoiceInput = {
  number: 'INV-2026-0053',
  issueDate: '2026-10-14',
  dueDate: '2026-11-13',
  currency: 'EUR',
  buyerReference: 'EDU-9',
  seller: { ...seller, partyId: '5412345000013', partyIdScheme: '0088' },
  buyer: { ...buyerBE, partyId: 'KL-1007' },
  payment,
  lines: [
    { name: 'Training course', quantity: 1, unitPrice: 800, vat: { category: 'E', exemptionReason: 'Exempt education services, art. 44 Belgian VAT Code' } },
    { name: 'Course handbook', quantity: 1, unitPrice: 20, vat: { category: 'Z', rate: 0 } },
    { name: 'Catering', quantity: 1, unitPrice: 50, vat: { category: 'S', rate: 12 } },
  ],
};

export const notSubject: InvoiceInput = {
  number: 'INV-2026-0054',
  issueDate: '2026-10-14',
  dueDate: '2026-11-13',
  currency: 'EUR',
  buyerReference: 'X-1',
  seller: { ...seller, vatId: undefined },
  buyer: { ...buyerBE, vatId: undefined },
  payment,
  lines: [{ name: 'Membership fee', quantity: 1, unitPrice: 120, vat: { category: 'O' } }],
};

export const ALL_VALID = { domestic, creditNote, reverseCharge, intraCommunity, exportG, exempt, notSubject };

// ---------- Germany ----------

export const sellerDE: Party = {
  name: 'Werkstatt Nord GmbH',
  vatId: 'DE811569869',
  companyId: 'HRB 12345',
  legalForm: 'Amtsgericht Hamburg HRB 12345',
  endpoint: { scheme: 'EM', id: 'rechnung@werkstatt-nord.example' },
  address: { street: 'Speicherstadt 7', city: 'Hamburg', postalCode: '20457', country: 'DE' },
  contact: { name: 'Jonas Becker', phone: '+49 40 1234567', email: 'buchhaltung@werkstatt-nord.example' },
};

/** XRechnung 3.0 invoice to a German public buyer (Leitweg-ID as buyer reference). */
export const xrechnung: InvoiceInput = {
  profile: 'xrechnung',
  number: 'RE-2026-1001',
  issueDate: '2026-10-14',
  dueDate: '2026-11-13',
  currency: 'EUR',
  buyerReference: '04011000-12345-34',
  seller: sellerDE,
  buyer: {
    name: 'Freie und Hansestadt Hamburg, Bezirksamt Altona',
    endpoint: { scheme: 'EM', id: 'erechnung@altona.hamburg.example' },
    address: { street: 'Platz der Republik 1', city: 'Hamburg', postalCode: '22765', country: 'DE' },
  },
  delivery: { date: '2026-10-10' },
  payment: { meansCode: '58', iban: 'DE02120300000000202051', bic: 'BYLADEM1001', reference: 'RE-2026-1001', terms: 'Zahlbar innerhalb von 30 Tagen' },
  lines: [
    { name: 'Wartung Lüftungsanlage', quantity: 6, unitCode: 'HUR', unitPrice: 85, vat: { category: 'S', rate: 19 } },
    { name: 'Filtersatz', quantity: 4, unitPrice: 37.4, vat: { category: 'S', rate: 19 } },
    { name: 'Fachbuch Lüftungstechnik', quantity: 1, unitPrice: 49.9, vat: { category: 'S', rate: 7 } },
  ],
};

/** The same invoice as plain EN 16931 (the Factur-X / ZUGFeRD "EN 16931" profile). */
export const facturx: InvoiceInput = { ...xrechnung, profile: 'en16931', number: 'FX-2026-0001', buyerReference: 'PO-4711' };

// ---------- Romania ----------

/** RO e-Factura: Cluj seller to a Bucharest buyer (sector 1), with a delivery in Iași. */
export const romania: InvoiceInput = {
  profile: 'ro',
  number: 'FCJ-2026-0153',
  issueDate: '2026-10-14',
  dueDate: '2026-11-13',
  currency: 'RON',
  seller: {
    name: 'Atelier Transilvania SRL',
    vatId: 'RO18547290',
    companyId: 'J12/1234/2010',
    address: { street: 'Strada Memorandumului 28', city: 'Cluj-Napoca', postalCode: '400114', subdivision: 'RO-CJ', country: 'RO' },
    contact: { name: 'Ana Popescu', email: 'facturi@transilvania.example' },
  },
  buyer: {
    name: 'Carpați Distribuție SA',
    vatId: 'RO14399840',
    address: { street: 'Bulevardul Magheru 12', city: 'SECTOR1', postalCode: '010322', subdivision: 'RO-B', country: 'RO' },
  },
  delivery: { date: '2026-10-10', address: { street: 'Strada Lăpușneanu 9', city: 'Iași', postalCode: '700057', subdivision: 'RO-IS', country: 'RO' } },
  payment: { meansCode: '30', iban: 'RO49AAAA1B31007593840000', reference: 'FCJ-2026-0153', terms: 'Plata în 30 de zile' },
  lines: [
    { name: 'Mobilier birou (set)', quantity: 3, unitPrice: 2450, vat: { category: 'S', rate: 21 } },
    { name: 'Carte tehnică', quantity: 5, unitPrice: 89.9, vat: { category: 'S', rate: 11 } },
  ],
};

/** The same seller invoicing a German customer in EUR: VAT must also be given in RON (BR-RO-030). */
export const romaniaEur: InvoiceInput = {
  ...romania,
  number: 'FCJ-2026-0154',
  currency: 'EUR',
  taxCurrency: { code: 'RON', rate: 5.0861 },
  buyer: { name: 'Rheinwerk GmbH', vatId: 'DE123456789', address: { street: 'Domstraße 5', city: 'Köln', postalCode: '50667', country: 'DE' } },
  delivery: { date: '2026-10-12', address: { street: 'Domstraße 5', city: 'Köln', postalCode: '50667', subdivision: 'DE-NW', country: 'DE' } },
  lines: [{ name: 'Mobilier birou (set)', quantity: 2, unitPrice: 480, vat: { category: 'K' } }],
};

// ---------- Poland (KSeF) ----------

export const sellerPL: Party = {
  name: 'Pracownia Wisła sp. z o.o.',
  vatId: 'PL5260250274',
  companyId: '0000123456',
  address: { street: 'ul. Marszałkowska 10', city: 'Warszawa', postalCode: '00-590', country: 'PL' },
  contact: { name: 'Katarzyna Nowak', email: 'faktury@wisla.example', phone: '+48 22 123 45 67' },
};

/** Domestic Polish invoice: 23 %, 8 % and an exempt line. */
export const poland: InvoiceInput = {
  profile: 'en16931',
  number: 'FV/2026/10/0042',
  issueDate: '2026-10-14',
  dueDate: '2026-10-28',
  currency: 'PLN',
  seller: sellerPL,
  buyer: { name: 'Hurtownia Bałtyk S.A.', vatId: 'PL9521234567', address: { street: 'ul. Długa 5', city: 'Gdańsk', postalCode: '80-827', country: 'PL' } },
  delivery: { date: '2026-10-12' },
  payment: { meansCode: '58', iban: 'PL61109010140000071219812874', terms: '14 dni' },
  orderReference: 'ZAM-778',
  lines: [
    { name: 'Projekt graficzny', quantity: 12, unitCode: 'HUR', unitPrice: 180, vat: { category: 'S', rate: 23 } },
    { name: 'Katalog drukowany', quantity: 200, unitPrice: 4.35, vat: { category: 'S', rate: 8 }, allowances: [{ amount: 20, reason: 'Rabat ilościowy' }] },
    { name: 'Szkolenie zawodowe', quantity: 1, unitPrice: 1500, vat: { category: 'E', exemptionReason: 'art. 43 ust. 1 pkt 29 lit. b ustawy o VAT' } },
  ],
};

/** Intra-community supply to Germany in EUR, VAT figures also in PLN. */
export const polandEur: InvoiceInput = {
  ...poland,
  number: 'FV/2026/10/0043',
  currency: 'EUR',
  taxCurrency: { code: 'PLN', rate: 4.2715 },
  buyer: buyerDE,
  delivery: { date: '2026-10-12', address: { city: 'Köln', postalCode: '50667', country: 'DE' } },
  lines: [{ name: 'Oprawy oświetleniowe', quantity: 10, unitPrice: 245.5, vat: { category: 'K' } }],
};

/** A correction (KOR) of the domestic invoice. */
export const polandCorrection: InvoiceInput = {
  ...poland,
  type: 'credit-note',
  number: 'FK/2026/10/0003',
  note: 'Zwrot części towaru',
  precedingInvoice: { number: 'FV/2026/10/0042', issueDate: '2026-10-14' },
  lines: [{ name: 'Katalog drukowany', quantity: 20, unitPrice: 4.35, vat: { category: 'S', rate: 8 } }],
};

// ---------- Croatia (eRačun) ----------

// Fictitious parties with valid OIB check digits.
export const sellerHR: Party = {
  name: 'Studio Kvarner d.o.o.',
  vatId: 'HR48201937567',
  companyId: '48201937567',
  legalForm: 'Trgovački sud u Rijeci, temeljni kapital 2.650,00 EUR',
  endpoint: { scheme: '9934', id: '48201937567' },
  address: { street: 'Korzo 12', city: 'Rijeka', postalCode: '51000', country: 'HR' },
  operator: { name: 'Iva Marić', id: '73055182642' },
};
export const buyerHR: Party = {
  name: 'Konoba Učka d.o.o.',
  vatId: 'HR50933177428',
  companyId: '50933177428',
  endpoint: { scheme: '9934', id: '50933177428' },
  address: { street: 'Obala 3', city: 'Opatija', postalCode: '51410', country: 'HR' },
};
const kpd = (code: string) => [{ scheme: 'CG', code }];
const paymentHR = { meansCode: '30', iban: 'HR1210010051863000160', reference: 'HR00 2027-14' };

/** eRačun at 25, 13 and 5 %, dated under the 2027 rules. */
export const croatia: InvoiceInput = {
  profile: 'hr',
  number: '14-P1-1',
  issueDate: '2027-01-08',
  issueTime: '09:41:00',
  dueDate: '2027-02-07',
  currency: 'EUR',
  orderReference: 'NAR-88',
  seller: sellerHR,
  buyer: buyerHR,
  delivery: { date: '2027-01-05' },
  payment: paymentHR,
  allowances: [{ amount: 20, reason: 'Popust', vat: { category: 'S', rate: 25 } }],
  lines: [
    { name: 'Izrada jelovnika i plakata', quantity: 12, unitCode: 'HUR', unitPrice: 45, vat: { category: 'S', rate: 25 }, classifications: kpd('74.12.11') },
    { name: 'Kava u zrnu', quantity: 6, unitCode: 'KGM', unitPrice: 14.9, vat: { category: 'S', rate: 13 }, classifications: kpd('10.83.11') },
    { name: 'Kuharica', quantity: 3, unitPrice: 19.5, vat: { category: 'S', rate: 5 }, classifications: kpd('58.11.13') },
  ],
};

/** A sole trader outside the VAT system: must issue eRačun from 1 January 2027. */
export const croatiaNoVat: InvoiceInput = {
  ...croatia,
  number: '1-1-1',
  orderReference: undefined,
  allowances: undefined,
  seller: {
    name: 'Obrt Lavanda, vl. Ana Babić',
    taxId: '20644179382',
    address: { street: 'Ulica lipa 4', city: 'Pula', postalCode: '52100', country: 'HR' },
    operator: { name: 'Ana Babić', id: '20644179382' },
  },
  lines: [
    {
      name: 'Prijevod jelovnika na engleski',
      quantity: 1,
      unitPrice: 120,
      vat: { category: 'E', exemptionReason: 'Oslobođeno PDV-a, čl. 90. st. 1. Zakona o PDV-u' },
      classifications: kpd('74.30.01'),
    },
  ],
};

/** Deposit, consumption tax and tourist tax passed on outside VAT, plus an exempt line. */
export const croatiaPassThrough: InvoiceInput = {
  ...croatia,
  number: '15-P1-1',
  issueDate: '2026-12-30',
  dueDate: '2027-01-29',
  delivery: { date: '2026-12-29' },
  cashAccounting: true,
  allowances: undefined,
  charges: [
    { amount: 9.36, reason: 'Porez na potrošnju', vat: { category: 'E', label: 'HR:PP' } },
    { amount: 5.3, reason: 'Turistička pristojba', vat: { category: 'E', label: 'HR:N', exemptionReason: 'Turistička pristojba' } },
  ],
  lines: [
    { name: 'Mineralna voda 1 l', quantity: 48, unitPrice: 0.65, vat: { category: 'S', rate: 25 }, classifications: kpd('11.07.11') },
    { name: 'Povratna naknada', quantity: 48, unitPrice: 0.07, vat: { category: 'E', label: 'HR:POVNAK' }, classifications: kpd('11.07.11') },
    {
      name: 'Tečaj za konobare',
      quantity: 1,
      unitPrice: 300,
      vat: { category: 'E', exemptionReason: 'Oslobođeno PDV-a, čl. 39. st. 1. t. i) Zakona o PDV-u' },
      classifications: kpd('85.59.03'),
    },
  ],
};

export const croatiaReverseCharge: InvoiceInput = {
  ...croatia,
  number: '16-P1-1',
  allowances: undefined,
  lines: [{ name: 'Zidarski radovi', quantity: 40, unitCode: 'HUR', unitPrice: 28, vat: { category: 'AE' }, classifications: kpd('43.91.00') }],
};

export const croatiaCreditNote: InvoiceInput = {
  ...croatia,
  type: 'credit-note',
  number: '17-P1-1',
  allowances: undefined,
  precedingInvoice: { number: '14-P1-1', issueDate: '2027-01-08' },
  lines: [{ name: 'Kava u zrnu (povrat)', quantity: 1, unitCode: 'KGM', unitPrice: 14.9, vat: { category: 'S', rate: 13 } }],
};

export const CROATIA = { croatia, croatiaNoVat, croatiaPassThrough, croatiaReverseCharge, croatiaCreditNote };
