const vat = {
  type: 'object',
  required: ['category'],
  properties: {
    category: { type: 'string', enum: ['S', 'Z', 'E', 'AE', 'K', 'G', 'O', 'L', 'M'], description: 'UNCL5305 VAT category' },
    rate: { type: 'number', description: 'Percentage; omit for O' },
    exemptionReason: { type: 'string' },
    exemptionReasonCode: { type: 'string', description: 'VATEX code; filled in automatically for AE, K, G, O' },
    label: {
      type: 'string',
      description:
        'Croatia: the national VAT label. Follows from category and rate, except for amounts passed on outside VAT: HR:POVNAK, HR:PP, HR:PPMV or HR:N with category E',
    },
  },
};
const address = {
  type: 'object',
  required: ['country'],
  properties: {
    street: { type: 'string' },
    additionalStreet: { type: 'string' },
    city: { type: 'string' },
    postalCode: { type: 'string' },
    subdivision: { type: 'string' },
    country: { type: 'string', example: 'BE' },
  },
};
const party = {
  type: 'object',
  required: ['name', 'address'],
  properties: {
    name: { type: 'string' },
    tradingName: { type: 'string' },
    vatId: { type: 'string', example: 'BE0123456749' },
    taxId: { type: 'string', description: 'BT-32, seller: local tax number for a business without a VAT number (Steuernummer, OIB)' },
    partyId: { type: 'string', description: 'BT-29 / BT-46: another identifier, such as a customer number or a GLN' },
    partyIdScheme: { type: 'string', example: '0088' },
    companyId: { type: 'string' },
    companyIdScheme: { type: 'string', example: '0208' },
    legalForm: { type: 'string' },
    endpoint: {
      type: 'object',
      required: ['scheme', 'id'],
      properties: { scheme: { type: 'string', example: '0208' }, id: { type: 'string', example: '0123456749' } },
    },
    address,
    contact: { type: 'object', properties: { name: { type: 'string' }, phone: { type: 'string' }, email: { type: 'string' } } },
    operator: {
      type: 'object',
      description: 'Croatia, seller: the person issuing the invoice, with their OIB',
      required: ['name', 'id'],
      properties: { name: { type: 'string' }, id: { type: 'string', example: '73055182642' } },
    },
  },
};
const allowance = {
  type: 'object',
  required: ['amount'],
  properties: { amount: { type: 'number' }, reason: { type: 'string' }, reasonCode: { type: 'string' }, vat },
};
const issue = { type: 'object', properties: { rule: { type: 'string' }, path: { type: 'string' }, message: { type: 'string' } } };
const validation = {
  type: 'object',
  properties: { valid: { type: 'boolean' }, errors: { type: 'array', items: issue }, warnings: { type: 'array', items: issue } },
};
const invoiceBody = { content: { 'application/json': { schema: { $ref: '#/components/schemas/Invoice' } } } };

export const OPENAPI = {
  openapi: '3.1.0',
  info: {
    title: 'EU e-invoicing engine',
    version: '1.6.0',
    description:
      "JSON in, validated e-invoices out: Peppol BIS Billing 3.0, XRechnung 3.0 (UBL or CII), Factur-X / ZUGFeRD PDFs (all five profiles), RO e-Factura (CIUS-RO), Croatia's eRačun (HR CIUS 2025) and Poland's KSeF FA(3). Sending over Peppol, to ANAF (Romania) or to KSeF (Poland). Totals and VAT breakdown are computed with exact decimal arithmetic. Inbound UBL, CII and Factur-X documents are parsed and checked.",
  },
  components: {
    securitySchemes: { bearer: { type: 'http', scheme: 'bearer' } },
    schemas: {
      Invoice: {
        type: 'object',
        required: ['number', 'issueDate', 'currency', 'seller', 'buyer', 'lines'],
        properties: {
          type: { type: 'string', enum: ['invoice', 'credit-note'], default: 'invoice' },
          profile: {
            type: 'string',
            enum: ['peppol', 'xrechnung', 'en16931', 'ro', 'hr'],
            default: 'peppol',
            description:
              'peppol: Peppol BIS 3.0; xrechnung: XRechnung 3.0 (German rules BR-DE apply); en16931: plain EN 16931, as in Factur-X / ZUGFeRD; ro: RO e-Factura, CIUS-RO 1.0.1 (Romanian rules BR-RO apply); hr: Croatian eRačun, HR CIUS 2025 with its extension, UBL only (rules HR-BR apply)',
          },
          taxCurrency: {
            type: 'object',
            required: ['code', 'rate'],
            description:
              'BT-6: VAT accounting currency when it differs from the invoice currency (RON in Romania, PLN for KSeF); rate converts invoice currency to it',
            properties: { code: { type: 'string', example: 'RON' }, rate: { type: 'number', example: 5.0861 } },
          },
          number: { type: 'string' },
          issueDate: { type: 'string', format: 'date' },
          issueTime: { type: 'string', example: '14:05:00', description: 'HR-BT-2, required in Croatia' },
          process: {
            type: 'string',
            example: 'P1',
            description: 'BT-23 for Croatia: P1 to P12, or P99: and a code. P1 by default; P10 or P9 for credit notes',
          },
          cashAccounting: { type: 'boolean', description: 'VAT is due on payment (Croatia: naplaćena naknada; Poland: metoda kasowa)' },
          dueDate: { type: 'string', format: 'date' },
          currency: { type: 'string', example: 'EUR' },
          buyerReference: { type: 'string' },
          orderReference: { type: 'string' },
          contractReference: { type: 'string' },
          accountingCost: { type: 'string' },
          precedingInvoice: {
            type: 'object',
            properties: {
              number: { type: 'string' },
              issueDate: { type: 'string', format: 'date' },
              ksefNumber: { type: 'string', description: 'Poland: KSeF number of the corrected invoice' },
            },
          },
          note: { type: 'string' },
          period: { type: 'object', properties: { start: { type: 'string', format: 'date' }, end: { type: 'string', format: 'date' } } },
          seller: party,
          buyer: party,
          delivery: { type: 'object', properties: { date: { type: 'string', format: 'date' }, address, partyName: { type: 'string' } } },
          payment: {
            type: 'object',
            properties: {
              meansCode: { type: 'string', default: '30' },
              iban: { type: 'string' },
              bic: { type: 'string' },
              accountName: { type: 'string' },
              reference: { type: 'string' },
              terms: { type: 'string' },
            },
          },
          allowances: { type: 'array', items: allowance },
          charges: { type: 'array', items: allowance },
          prepaidAmount: { type: 'number' },
          lines: {
            type: 'array',
            minItems: 1,
            items: {
              type: 'object',
              required: ['name', 'quantity', 'unitPrice', 'vat'],
              properties: {
                id: { type: 'string' },
                name: { type: 'string' },
                description: { type: 'string' },
                note: { type: 'string' },
                quantity: { type: 'number' },
                unitCode: { type: 'string', default: 'C62' },
                unitPrice: { type: 'number' },
                priceBaseQuantity: { type: 'number' },
                vat,
                sellerItemId: { type: 'string' },
                buyerItemId: { type: 'string' },
                classifications: {
                  type: 'array',
                  description: 'BT-158: product codes. Croatia requires KPD 2025 with scheme CG on every invoice line',
                  items: {
                    type: 'object',
                    required: ['scheme', 'code'],
                    properties: { scheme: { type: 'string', example: 'CG' }, code: { type: 'string', example: '62.20.20' }, version: { type: 'string' } },
                  },
                },
                standardItemId: { type: 'object', properties: { scheme: { type: 'string' }, id: { type: 'string' } } },
                allowances: { type: 'array', items: allowance },
                charges: { type: 'array', items: allowance },
                period: { type: 'object', properties: { start: { type: 'string' }, end: { type: 'string' } } },
                orderLineReference: { type: 'string' },
              },
            },
          },
        },
      },
      Validation: validation,
    },
  },
  security: [{ bearer: [] }],
  paths: {
    '/v1/invoices/validate': {
      post: {
        summary: 'Validate an invoice and compute its totals',
        parameters: [{ name: 'format', in: 'query', schema: { type: 'string', enum: ['ksef'] }, description: "ksef adds Poland's rules" }],
        requestBody: invoiceBody,
        responses: { 200: { description: 'Validation result with totals when valid' } },
      },
    },
    '/v1/invoices/ubl': {
      post: {
        summary: 'Generate Peppol BIS 3.0 UBL',
        parameters: [{ name: 'format', in: 'query', schema: { type: 'string', enum: ['xml', 'json'] } }],
        requestBody: invoiceBody,
        responses: { 200: { description: 'UBL XML (or JSON with xml and totals)' }, 422: { description: 'Validation errors' } },
      },
    },
    '/v1/invoices/cii': {
      post: {
        summary: 'Generate UN/CEFACT CII (D16B) for the invoice profile',
        parameters: [{ name: 'format', in: 'query', schema: { type: 'string', enum: ['xml', 'json'] } }],
        requestBody: invoiceBody,
        responses: { 200: { description: 'CII XML (or JSON with xml and totals)' }, 422: { description: 'Validation errors' } },
      },
    },
    '/v1/invoices/ksef': {
      post: {
        summary: 'Generate Polish KSeF FA(3) XML (schema 1-0E); credit notes become corrections (KOR)',
        parameters: [{ name: 'format', in: 'query', schema: { type: 'string', enum: ['xml', 'json'] } }],
        requestBody: invoiceBody,
        responses: {
          200: { description: 'FA(3) XML; with format=json also `verification`: the KSeF QR link (KOD I), its caption and an SVG' },
          422: { description: 'Validation errors, including Polish rules (KSEF-…)' },
        },
      },
    },
    '/v1/invoice-responses': {
      post: {
        summary: 'Generate a Peppol Invoice Response 3.1 (T111): AB, IP, UQ, CA, RE, AP or PD, with clarification reasons and actions',
        parameters: [{ name: 'format', in: 'query', schema: { type: 'string', enum: ['xml', 'json'] } }],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { type: 'object', required: ['id', 'issueDate', 'sender', 'receiver', 'code', 'invoice'] } } },
        },
        responses: { 200: { description: 'UBL ApplicationResponse' }, 422: { description: 'T111 rule violations (PEPPOL-T111-…)' } },
      },
    },
    '/v1/inbound/invoice-response': {
      post: {
        summary: "Read a buyer's Invoice Response and record it on the invoice it answers (sets that invoice's businessStatus)",
        requestBody: { content: { 'application/xml': {} } },
        responses: { 200: { description: '{ response, valid, errors, warnings, invoiceId }' }, 400: { description: 'Not an Invoice Response' } },
      },
    },
    '/v1/invoices/facturx': {
      post: {
        summary: 'Generate a Factur-X / ZUGFeRD PDF (PDF/A-3b with factur-x.xml)',
        parameters: [
          { name: 'profile', in: 'query', schema: { type: 'string', enum: ['MINIMUM', 'BASIC-WL', 'BASIC', 'EN16931', 'EXTENDED'], default: 'EN16931' } },
        ],
        requestBody: invoiceBody,
        responses: { 200: { description: 'application/pdf' }, 422: { description: 'Validation errors' } },
      },
    },
    '/v1/inbound/parse': {
      post: {
        summary: 'Read UBL, CII or a Factur-X / ZUGFeRD PDF into the JSON model',
        requestBody: { content: { 'application/xml': {}, 'application/pdf': {} } },
        responses: { 200: { description: '{ invoice, syntax }' } },
      },
    },
    '/v1/inbound/validate': {
      post: {
        summary: 'Validate an inbound UBL, CII or Factur-X invoice, including its stated totals',
        requestBody: { content: { 'application/xml': {}, 'application/pdf': {} } },
        responses: { 200: { description: 'Validation result with syntax and profile' } },
      },
    },
    '/v1/invoices/send': {
      post: {
        summary: 'Validate, generate and send: over Peppol, to ANAF (profile "ro") or to KSeF (?channel=ksef)',
        parameters: [
          {
            name: 'channel',
            in: 'query',
            description: 'peppol (default), anaf (default for profile "ro") or ksef; a channel must be configured on the server',
            schema: { type: 'string', enum: ['peppol', 'anaf', 'ksef'] },
          },
          {
            name: 'Idempotency-Key',
            in: 'header',
            description: 'Retries with the same key return the first result instead of sending again',
            schema: { type: 'string', maxLength: 200 },
          },
        ],
        requestBody: invoiceBody,
        responses: {
          202: { description: 'Accepted' },
          501: { description: 'Channel not configured' },
          200: { description: 'Replayed: already sent with this Idempotency-Key' },
          409: { description: 'Same key still in progress' },
          422: { description: 'Validation errors' },
        },
      },
    },
    '/v1/invoices': {
      get: {
        summary: 'Sent invoices, newest first',
        parameters: [
          { name: 'status', in: 'query', schema: { type: 'string', enum: ['queued', 'sent', 'delivered', 'failed'] } },
          { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 200, default: 50 } },
          { name: 'before', in: 'query', description: 'Cursor: the `next` value of the previous page', schema: { type: 'string' } },
        ],
        responses: { 200: { description: '{ items, next }' } },
      },
    },
    '/v1/invoices/{id}': { get: { summary: 'Delivery status and history', responses: { 200: { description: 'Status' }, 404: { description: 'Unknown id' } } } },
    '/v1/invoices/{id}/ubl': { get: { summary: 'The UBL that was sent', responses: { 200: { description: 'UBL XML' } } } },
    '/v1/invoices/{id}/ksef-qr': {
      get: {
        summary: 'KSeF verification QR code (KOD I) of an invoice sent to KSeF, captioned with its KSeF number once assigned (otherwise OFFLINE)',
        parameters: [{ name: 'format', in: 'query', schema: { type: 'string', enum: ['svg', 'json'] } }],
        responses: { 200: { description: 'image/svg+xml, or { url, label, ksefNumber }' }, 409: { description: 'Not a KSeF invoice' } },
      },
    },
    '/v1/ubl/parse': {
      post: { summary: 'Alias of /v1/inbound/parse', requestBody: { content: { 'application/xml': {} } }, responses: { 200: { description: 'Invoice JSON' } } },
    },
    '/v1/ubl/validate': {
      post: {
        summary: 'Alias of /v1/inbound/validate',
        requestBody: { content: { 'application/xml': {} } },
        responses: { 200: { description: 'Validation result' } },
      },
    },
    '/v1/codes/kpd': {
      get: {
        summary: 'Croatia: find KPD 2025 product codes by number or by Croatian words',
        parameters: [
          { name: 'q', in: 'query', required: true, schema: { type: 'string' }, example: 'softver' },
          {
            name: 'date',
            in: 'query',
            schema: { type: 'string', format: 'date' },
            description: 'Issue date; the list changes on 1 January 2027. Default: today',
          },
          { name: 'limit', in: 'query', schema: { type: 'integer', default: 20, maximum: 100 } },
        ],
        responses: { 200: { description: '{ date, items: [{ code, name }] }' } },
      },
    },
    '/v1/participants/{scheme:id}': {
      get: {
        summary: 'Check a Peppol participant id; with lookup=true, query the Peppol SML/SMP',
        parameters: [{ name: 'lookup', in: 'query', schema: { type: 'boolean' } }],
        responses: { 200: { description: 'Identifier checks and network registration' } },
      },
    },
  },
};
