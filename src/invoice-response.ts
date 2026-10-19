// Peppol Invoice Response 3.1 (BIS 63, transaction T111): the buyer tells the seller where an
// invoice stands in its processing (received, in process, under query, approved, rejected, paid).
// Codes and rules follow the Peppol post-award release (docs.peppol.eu/poacc/upgrade-3).
import { XMLParser } from 'fast-xml-parser';
import { isBelgianEnterpriseNumber } from './identifiers';
import { el, serialise } from './xml';
import type { Issue } from './validate';

export const IR_CUSTOMIZATION_ID = 'urn:fdc:peppol.eu:poacc:trns:invoice_response:3';
export const IR_PROFILE_ID = 'urn:fdc:peppol.eu:poacc:bis:invoice_response:3';
/** The Peppol document type to send it with (busdox-docid-qns). */
export const IR_DOCUMENT_TYPE = `urn:oasis:names:specification:ubl:schema:xsd:ApplicationResponse-2::ApplicationResponse##${IR_CUSTOMIZATION_ID}::2.1`;

/** Invoice status codes (UNCL4343 subset). */
export const RESPONSE_CODES = {
  AB: 'Message acknowledgement: received and readable',
  IP: 'In process',
  UQ: 'Under query: processing is on hold until the seller answers',
  CA: 'Conditionally accepted: accepted on conditions stated in the response',
  RE: 'Rejected: will not be processed',
  AP: 'Accepted: approved for payment',
  PD: 'Fully paid',
} as const;
export type ResponseCode = keyof typeof RESPONSE_CODES;

/** Clarification reasons (OPStatusReason). */
export const STATUS_REASONS = {
  NON: 'No issue',
  REF: 'References incorrect',
  LEG: 'Legal information incorrect',
  REC: 'Receiver unknown',
  QUA: 'Item quality insufficient',
  DEL: 'Delivery issues',
  PRI: 'Prices incorrect',
  QTY: 'Quantity incorrect',
  ITM: 'Items incorrect',
  PAY: 'Payment terms incorrect',
  UNR: 'Not recognised',
  FIN: 'Finance terms incorrect',
  PPD: 'Partially paid',
  OTH: 'Other',
} as const;
export type StatusReason = keyof typeof STATUS_REASONS;

/** Clarification actions the seller is asked to take (OPStatusAction). */
export const STATUS_ACTIONS = {
  NOA: 'No action required',
  PIN: 'Provide information',
  NIN: 'Issue new invoice',
  CNF: 'Credit fully',
  CNP: 'Credit partially',
  CNA: 'Credit the amount',
  OTH: 'Other',
} as const;
export type StatusAction = keyof typeof STATUS_ACTIONS;

export interface ResponseParty {
  /** Peppol participant (electronic address). */
  endpoint: { scheme: string; id: string };
  name: string;
  /** Optional party identifier, e.g. { scheme: '0192', id: '987654325' }. */
  identifier?: { scheme: string; id: string };
  contact?: { name?: string; phone?: string; email?: string };
}

export interface Clarification {
  /** A reason (OPStatusReason) or an action (OPStatusAction). */
  type: 'reason' | 'action';
  /** May be left out when the status is explained in text only (not allowed for CA, UQ and RE). */
  code?: StatusReason | StatusAction;
  text?: string;
  /** Business terms the clarification is about, e.g. { attributeId: 'BT-13', description: 'PO-778' }. */
  conditions?: { attributeId: string; description?: string }[];
}

export interface InvoiceResponseInput {
  id: string;
  issueDate: string;
  issueTime?: string;
  note?: string;
  /** The buyer sends the response; the seller receives it. */
  sender: ResponseParty;
  receiver: ResponseParty;
  code: ResponseCode;
  /** When the status takes effect (e.g. the payment date for PD). */
  effectiveDate?: string;
  clarifications?: Clarification[];
  /** The invoice the response is about. */
  invoice: { id: string; issueDate?: string; typeCode?: string };
  /** The invoice's issuer when it is not the receiver (e.g. a factoring company). */
  issuer?: { name?: string; identifier?: { scheme: string; id: string } };
}

const isDate = (s: string | undefined) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);

/** The T111 business rules (PEPPOL-T111-R001…R007) and required elements, checked on the input. */
export function checkInvoiceResponse(r: InvoiceResponseInput): { valid: boolean; errors: Issue[]; warnings: Issue[] } {
  const errors: Issue[] = [];
  const warnings: Issue[] = [];
  const err = (rule: string, path: string, message: string) => errors.push({ rule, path, message });
  if (!r.id?.trim()) err('PEPPOL-T111-B00103', 'id', 'The response needs an identifier.');
  if (!isDate(r.issueDate)) err('PEPPOL-T111-B00104', 'issueDate', 'The issue date must be YYYY-MM-DD.');
  if (r.effectiveDate !== undefined && !isDate(r.effectiveDate)) err('IR-DATE', 'effectiveDate', 'The effective date must be YYYY-MM-DD.');
  for (const [k, p] of [
    ['sender', r.sender],
    ['receiver', r.receiver],
  ] as const) {
    if (!p?.endpoint?.scheme || !p.endpoint.id)
      err(k === 'sender' ? 'PEPPOL-T111-B00801' : 'PEPPOL-T111-B02001', `${k}.endpoint`, `The ${k} needs a Peppol electronic address.`);
    if (!p?.name?.trim()) err('IR-NAME', `${k}.name`, `The ${k} needs a legal name.`);
    for (const id of [p?.endpoint, p?.identifier])
      if (id?.scheme === '0208' && !isBelgianEnterpriseNumber(id.id))
        err('PEPPOL-COMMON-R043', `${k}.endpoint`, `"${id.id}" is not a valid Belgian enterprise number.`);
  }
  if (!(r.code in RESPONSE_CODES)) err('PEPPOL-T111-B03001', 'code', `The status code must be one of ${Object.keys(RESPONSE_CODES).join(', ')}.`);
  if (!r.invoice?.id?.trim()) err('PEPPOL-T111-B03901', 'invoice.id', 'Name the invoice the response is about.');
  if (r.invoice?.issueDate !== undefined && !isDate(r.invoice.issueDate)) err('IR-DATE', 'invoice.issueDate', 'The invoice issue date must be YYYY-MM-DD.');
  const cl = r.clarifications ?? [];
  if (['CA', 'UQ', 'RE'].includes(r.code) && !cl.some((c) => c.code))
    err('PEPPOL-T111-R001', 'clarifications', `Status ${r.code} needs at least one clarification (a reason or an action).`);
  cl.forEach((c, i) => {
    const path = `clarifications[${i}]`;
    if (c.code === undefined) {
      if (!c.text?.trim()) err('IR-EMPTY', path, 'A clarification needs a code or a text.');
    } else if (c.type === 'reason' && !(c.code in STATUS_REASONS)) err('PEPPOL-T111-R007', `${path}.code`, `"${c.code}" is not an OPStatusReason code.`);
    else if (c.type === 'action' && !(c.code in STATUS_ACTIONS)) err('PEPPOL-T111-R006', `${path}.code`, `"${c.code}" is not an OPStatusAction code.`);
    if (c.code === 'OTH' && !c.text?.trim())
      warnings.push({ rule: 'PEPPOL-T111-R002', path: `${path}.text`, message: 'Explain an "other" clarification in text.' });
    // The published Schematron's R005 test is always true (exists() of a boolean), so only this check enforces it.
    if (c.type === 'reason' && c.code === 'PPD') {
      if (r.code !== 'PD') err('PEPPOL-T111-R005', `${path}.code`, 'PPD (partially paid) is only used with status PD.');
      if (!c.text?.trim()) err('PEPPOL-T111-R004', `${path}.text`, 'Say what was paid when the invoice is partially paid.');
    }
    c.conditions?.forEach((d, j) => {
      if (!d.attributeId?.trim()) err('PEPPOL-T111-B03601', `${path}.conditions[${j}].attributeId`, 'A condition names the business term it is about.');
    });
  });
  return { valid: errors.length === 0, errors, warnings };
}

function party(name: string, p: ResponseParty) {
  return el(name, [
    el('cbc:EndpointID', p.endpoint.id, { schemeID: p.endpoint.scheme }),
    p.identifier && el('cac:PartyIdentification', [el('cbc:ID', p.identifier.id, { schemeID: p.identifier.scheme })]),
    el('cac:PartyLegalEntity', [el('cbc:RegistrationName', p.name)]),
    p.contact && el('cac:Contact', [el('cbc:Name', p.contact.name), el('cbc:Telephone', p.contact.phone), el('cbc:ElectronicMail', p.contact.email)]),
  ]);
}

/** Builds the T111 UBL ApplicationResponse. Call checkInvoiceResponse() first. */
export function toInvoiceResponse(r: InvoiceResponseInput): string {
  const root = el('ApplicationResponse', [
    el('cbc:CustomizationID', IR_CUSTOMIZATION_ID),
    el('cbc:ProfileID', IR_PROFILE_ID),
    el('cbc:ID', r.id),
    el('cbc:IssueDate', r.issueDate),
    el('cbc:IssueTime', r.issueTime),
    el('cbc:Note', r.note),
    party('cac:SenderParty', r.sender),
    party('cac:ReceiverParty', r.receiver),
    el('cac:DocumentResponse', [
      el('cac:Response', [
        el('cbc:ResponseCode', r.code),
        el('cbc:EffectiveDate', r.effectiveDate),
        ...(r.clarifications ?? []).map((c) =>
          el('cac:Status', [
            c.code && el('cbc:StatusReasonCode', c.code, { listID: c.type === 'action' ? 'OPStatusAction' : 'OPStatusReason' }),
            el('cbc:StatusReason', c.text),
            ...(c.conditions ?? []).map((d) => el('cac:Condition', [el('cbc:AttributeID', d.attributeId), el('cbc:Description', d.description)])),
          ]),
        ),
      ]),
      el('cac:DocumentReference', [
        el('cbc:ID', r.invoice.id),
        el('cbc:IssueDate', r.invoice.issueDate),
        el('cbc:DocumentTypeCode', r.invoice.typeCode ?? '380'),
      ]),
      r.issuer &&
        el('cac:IssuerParty', [
          r.issuer.identifier && el('cac:PartyIdentification', [el('cbc:ID', r.issuer.identifier.id, { schemeID: r.issuer.identifier.scheme })]),
          r.issuer.name && el('cac:PartyName', [el('cbc:Name', r.issuer.name)]),
        ]),
    ]),
  ])!;
  root.attrs = {
    xmlns: 'urn:oasis:names:specification:ubl:schema:xsd:ApplicationResponse-2',
    'xmlns:cac': 'urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2',
    'xmlns:cbc': 'urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2',
  };
  return `<?xml version="1.0" encoding="UTF-8"?>\n${serialise(root)}\n`;
}

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@',
  removeNSPrefix: true,
  parseTagValue: false,
  parseAttributeValue: false,
  isArray: (name) => ['Status', 'Condition', 'DocumentResponse'].includes(name),
});

export class InvoiceResponseParseError extends Error {}

type X = any;
const text = (v: X): string | undefined => {
  if (v === undefined || v === null) return undefined;
  if (typeof v === 'object') return v['#text'] !== undefined ? String(v['#text']).trim() : undefined;
  return String(v).trim();
};
const scheme = (v: X) => (v === undefined ? undefined : { scheme: v['@schemeID'] ?? '', id: text(v) ?? '' });

function readParty(p: X): ResponseParty {
  const contact = p?.Contact && { name: text(p.Contact.Name), phone: text(p.Contact.Telephone), email: text(p.Contact.ElectronicMail) };
  return {
    endpoint: scheme(p?.EndpointID) ?? { scheme: '', id: '' },
    name: text(p?.PartyLegalEntity?.RegistrationName) ?? text(p?.PartyName?.Name) ?? '',
    ...(p?.PartyIdentification ? { identifier: scheme(p.PartyIdentification.ID) } : {}),
    ...(contact ? { contact } : {}),
  };
}

/** Reads a T111 Invoice Response; the result has the same shape toInvoiceResponse() takes. */
export function parseInvoiceResponse(xml: string): InvoiceResponseInput & { customizationId?: string; profileId?: string } {
  let doc: X;
  try {
    doc = parser.parse(xml);
  } catch (e) {
    throw new InvoiceResponseParseError(`Not well-formed XML: ${(e as Error).message}`);
  }
  const ar = doc?.ApplicationResponse;
  if (!ar) throw new InvoiceResponseParseError('Not a UBL ApplicationResponse.');
  const customizationId = text(ar.CustomizationID);
  if (!customizationId?.startsWith(IR_CUSTOMIZATION_ID))
    throw new InvoiceResponseParseError(`Not a Peppol Invoice Response (CustomizationID "${customizationId ?? ''}").`);
  const dr = ar.DocumentResponse?.[0];
  const resp = dr?.Response;
  const issuer = dr?.IssuerParty;
  return {
    customizationId,
    profileId: text(ar.ProfileID),
    id: text(ar.ID) ?? '',
    issueDate: text(ar.IssueDate) ?? '',
    ...(text(ar.IssueTime) ? { issueTime: text(ar.IssueTime) } : {}),
    ...(text(ar.Note) ? { note: text(ar.Note) } : {}),
    sender: readParty(ar.SenderParty),
    receiver: readParty(ar.ReceiverParty),
    code: (text(resp?.ResponseCode) ?? '') as ResponseCode,
    ...(text(resp?.EffectiveDate) ? { effectiveDate: text(resp.EffectiveDate) } : {}),
    clarifications: (resp?.Status ?? []).map(
      (s: X): Clarification => ({
        type: s.StatusReasonCode?.['@listID'] === 'OPStatusAction' ? 'action' : 'reason',
        ...(text(s.StatusReasonCode) ? { code: text(s.StatusReasonCode) as StatusReason } : {}),
        ...(text(s.StatusReason) ? { text: text(s.StatusReason) } : {}),
        ...(s.Condition ? { conditions: s.Condition.map((c: X) => ({ attributeId: text(c.AttributeID) ?? '', description: text(c.Description) })) } : {}),
      }),
    ),
    invoice: {
      id: text(dr?.DocumentReference?.ID) ?? '',
      ...(text(dr?.DocumentReference?.IssueDate) ? { issueDate: text(dr.DocumentReference.IssueDate) } : {}),
      typeCode: text(dr?.DocumentReference?.DocumentTypeCode) ?? '380',
    },
    ...(issuer ? { issuer: { name: text(issuer.PartyName?.Name), identifier: scheme(issuer.PartyIdentification?.ID) } } : {}),
  };
}

/** One line for an invoice's history, e.g. "Invoice Response RE (Rejected…): REF References incorrect — PO missing". */
export function describeResponse(r: InvoiceResponseInput): string {
  const head = `Invoice Response ${r.code} (${RESPONSE_CODES[r.code] ?? 'unknown status'})`;
  const parts = (r.clarifications ?? []).map((c) => {
    if (!c.code) return c.text ?? '';
    const label = c.type === 'action' ? STATUS_ACTIONS[c.code as StatusAction] : STATUS_REASONS[c.code as StatusReason];
    return `${c.code} ${label ?? ''}${c.text ? ` — ${c.text}` : ''}`.trim();
  });
  return parts.length ? `${head}: ${parts.join('; ')}` : head;
}
