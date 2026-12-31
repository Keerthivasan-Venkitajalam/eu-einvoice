import { timingSafeEqual } from 'node:crypto';
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { HTTPException } from 'hono/http-exception';
import { requestId } from 'hono/request-id';
import { secureHeaders } from 'hono/secure-headers';
import { DOCS_HTML } from './docs';
import { STUDIO_HTML } from './studio';
import { computeTotals } from './calc';
import { centsFrom, formatCents } from './decimal';
import { isBelgianVat, smlHostname } from './identifiers';
import { EAS, PEPPOL_EAS } from './codes';
import { searchKpd } from './croatia';
import type { InvoiceInput, Totals } from './model';
import { parseUbl, UblParseError } from './parse';
import { lookupParticipant, type ParticipantLookup } from './peppol';
import { identifierIssue } from './peppol-rules';
import { MemoryStore, type InvoiceStore } from './store';
import type { AccessPointProvider, DeliveryStatus } from './transport';
import { toUbl } from './ubl';
import { toCii } from './cii';
import { toFacturX } from './facturx';
import { deliveryDateWarnings, FACTURX_IDS, FACTURX_PROFILES } from './cii';
import { checkPoland, toFa3 } from './ksef';
import { invoiceVerificationUrl, type KsefEnv, qrSvg } from './ksef-qr';
import type { Channel } from './store';
import { parseAny } from './parse-cii';
import { PROFILE_IDS, profileFromCustomizationId } from './profiles';
import { type Issue, type ValidationResult, validateInvoice } from './validate';
import { OPENAPI } from './openapi';
import {
  checkInvoiceResponse,
  describeResponse,
  type InvoiceResponseInput,
  InvoiceResponseParseError,
  parseInvoiceResponse,
  RESPONSE_CODES,
  type ResponseCode,
  toInvoiceResponse,
} from './invoice-response';

export interface AppOptions {
  transport: AccessPointProvider;
  /** Clearance platforms: ANAF (Romania, profile "ro") and KSeF (Poland, ?channel=ksef). */
  clearance?: { anaf?: AccessPointProvider; ksef?: AccessPointProvider };
  /** Accepted bearer tokens. Empty or undefined = no auth (development). */
  apiKeys?: string[];
  lookup?: (scheme: string, id: string) => Promise<ParticipantLookup>;
  /** Where sent invoices are kept. Defaults to memory (tests, development). */
  store?: InvoiceStore;
  /** Largest accepted request body in bytes (default 2 MB). */
  maxBodyBytes?: number;
  /** One JSON line per request; pass `() => {}` to silence. */
  log?: (entry: Record<string, unknown>) => void;
  /** KSeF environment the verification QR links point to (default "test"). */
  ksefEnv?: KsefEnv;
}

const DELIVERY_STATUSES: DeliveryStatus[] = ['queued', 'sent', 'delivered', 'failed'];

/** Constant-time API key comparison. */
function keyMatches(token: string, keys: string[]): boolean {
  const t = Buffer.from(token);
  return keys.some((k) => {
    const b = Buffer.from(k);
    return b.length === t.length && timingSafeEqual(b, t);
  });
}

/** In CII, credit notes need a due date or payment terms too: there the official rule is an error. */
function strictForCii(result: ValidationResult): ValidationResult {
  const due = result.warnings.filter((w) => w.rule === 'BR-CO-25');
  if (!due.length) return result;
  return { valid: false, errors: [...result.errors, ...due], warnings: result.warnings.filter((w) => w.rule !== 'BR-CO-25') };
}

/** JSON-friendly totals (decimal strings). */
export function totalsJson(t: Totals) {
  return {
    lineExtension: formatCents(t.lineExtension),
    allowanceTotal: formatCents(t.allowanceTotal),
    chargeTotal: formatCents(t.chargeTotal),
    taxExclusive: formatCents(t.taxExclusive),
    taxTotal: formatCents(t.taxTotal),
    taxInclusive: formatCents(t.taxInclusive),
    prepaid: formatCents(t.prepaid),
    payable: formatCents(t.payable),
    vatBreakdown: t.breakdown.map((b) => ({
      category: b.vat.category,
      rate: b.vat.rate ?? null,
      taxable: formatCents(b.taxable),
      tax: formatCents(b.tax),
    })),
    lines: t.lines.map((l) => ({ id: l.id, net: formatCents(l.net) })),
  };
}

export function createApp({
  transport,
  clearance = {},
  apiKeys,
  lookup = lookupParticipant,
  store = new MemoryStore(),
  maxBodyBytes = 2 * 1024 * 1024,
  log = (e) => console.log(JSON.stringify(e)),
  ksefEnv = 'test',
}: AppOptions) {
  const app = new Hono<{ Variables: { requestId: string } }>();
  const inFlight = new Set<string>();

  app.use('*', requestId());
  app.use('*', secureHeaders());
  app.use('*', async (c, next) => {
    const start = performance.now();
    await next();
    log({
      t: new Date().toISOString(),
      id: c.get('requestId'),
      method: c.req.method,
      path: c.req.path,
      status: c.res.status,
      ms: Math.round(performance.now() - start),
    });
  });
  if (Number.isFinite(maxBodyBytes))
    app.use('/v1/*', bodyLimit({ maxSize: maxBodyBytes, onError: (c) => c.json({ error: `Request body larger than ${maxBodyBytes} bytes` }, 413) }));

  app.onError((err, c) => {
    if (err instanceof HTTPException) return c.json({ error: err.message }, err.status);
    log({ t: new Date().toISOString(), id: c.get('requestId'), level: 'error', error: String(err?.stack ?? err) });
    return c.json({ error: 'Internal error', requestId: c.get('requestId') }, 500);
  });
  app.notFound((c) => c.json({ error: 'Not found' }, 404));

  app.get('/health', (c) => c.json({ ok: true, transport: transport.name }));
  app.get('/openapi.json', (c) => c.json(OPENAPI));
  app.get('/', (c) => c.redirect('/docs'));
  app.get('/docs', (c) => {
    // The docs page loads no third-party code; allow only what it needs.
    c.header('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; img-src 'self' data:");
    return c.html(DOCS_HTML);
  });
  app.get('/studio', (c) => {
    // Same rule as the docs page, plus blob: frames for the Factur-X PDF preview.
    c.header(
      'Content-Security-Policy',
      "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; img-src 'self' data: blob:; frame-src blob:",
    );
    return c.html(STUDIO_HTML);
  });

  app.use('/v1/*', async (c, next) => {
    if (apiKeys?.length) {
      const token = c.req.header('authorization')?.replace(/^Bearer\s+/i, '');
      if (!token || !keyMatches(token, apiKeys)) return c.json({ error: 'Missing or invalid API key' }, 401);
    }
    await next();
  });

  const readJson = async (c: { req: { json(): Promise<unknown> } }) => {
    try {
      return await c.req.json();
    } catch {
      throw new HTTPException(400, { message: 'Body must be valid JSON' });
    }
  };

  /** Validates; on success returns the UBL and totals. */
  const build = (body: unknown) => {
    const result = validateInvoice(body);
    if (!result.valid) return { result } as const;
    const { xml, totals } = toUbl(body as InvoiceInput);
    return { result, xml, totals } as const;
  };

  app.post('/v1/invoices/validate', async (c) => {
    const body = await readJson(c);
    const ksef = c.req.query('format') === 'ksef';
    const result = validateInvoice(ksef && body && typeof body === 'object' ? { ...body, profile: 'en16931' } : body);
    // Poland's own rules, on top of those every invoice has to follow.
    if (ksef && result.valid) {
      result.errors.push(...checkPoland(body as InvoiceInput));
      result.valid = !result.errors.length;
    }
    if (result.valid) return c.json({ ...result, totals: totalsJson(computeTotals(body as InvoiceInput)) });
    // While an invoice is being written its totals are still useful, when they can be computed at all.
    let draftTotals: ReturnType<typeof totalsJson> | undefined;
    try {
      draftTotals = totalsJson(computeTotals(body as InvoiceInput));
    } catch {}
    return c.json({ ...result, draftTotals });
  });

  app.post('/v1/invoices/ubl', async (c) => {
    const built = build(await readJson(c));
    if (!built.xml) return c.json(built.result, 422);
    if (c.req.query('format') === 'json') return c.json({ xml: built.xml, totals: totalsJson(built.totals), warnings: built.result.warnings });
    return c.body(built.xml, 200, { 'content-type': 'application/xml; charset=utf-8' });
  });

  /** Poland: FA(3) XML for KSeF. */
  app.post('/v1/invoices/ksef', async (c) => {
    const body = (await readJson(c)) as InvoiceInput;
    const result = validateInvoice({ ...body, profile: 'en16931' });
    if (result.valid) result.errors.push(...checkPoland(body));
    if (result.errors.length) return c.json({ ...result, valid: false }, 422);
    const { xml, totals } = toFa3(body);
    if (c.req.query('format') === 'json') {
      // KOD I for the visualisation; "OFFLINE" until KSeF assigns the number.
      const url = invoiceVerificationUrl({ env: ksefEnv, sellerNip: body.seller.vatId!, issueDate: body.issueDate, xml });
      return c.json({ xml, totals: totalsJson(totals), warnings: result.warnings, verification: { url, label: 'OFFLINE', svg: qrSvg(url, 'OFFLINE') } });
    }
    return c.body(xml, 200, { 'content-type': 'application/xml; charset=utf-8' });
  });

  app.post('/v1/invoices/cii', async (c) => {
    const body = await readJson(c);
    const result = strictForCii(validateInvoice(body));
    // The Croatian specification defines UBL only, and its extension has no CII form.
    if ((body as InvoiceInput | null)?.profile === 'hr') {
      result.valid = false;
      result.errors.push({ rule: 'HR-UBL', path: 'profile', message: 'Croatia accepts eRačun as UBL only; use /v1/invoices/ubl.' });
    }
    if (!result.valid) return c.json(result, 422);
    const { xml, totals } = toCii(body as InvoiceInput);
    const warnings = [...result.warnings, ...deliveryDateWarnings(body as InvoiceInput)];
    if (c.req.query('format') === 'json') return c.json({ xml, totals: totalsJson(totals), warnings });
    return c.body(xml, 200, { 'content-type': 'application/xml; charset=utf-8' });
  });

  /** Factur-X / ZUGFeRD (EN 16931 profile): a PDF/A-3 invoice with the CII XML inside. */
  app.post('/v1/invoices/facturx', async (c) => {
    const body = (await readJson(c)) as InvoiceInput;
    const result = strictForCii(validateInvoice({ ...body, profile: 'en16931' }));
    if (!result.valid) return c.json(result, 422);
    const profile = (c.req.query('profile') ?? 'EN16931').toUpperCase().replace('BASICWL', 'BASIC-WL').replace('BASIC_WL', 'BASIC-WL');
    if (!FACTURX_PROFILES.includes(profile as never)) return c.json({ error: `profile must be one of ${FACTURX_PROFILES.join(', ')}` }, 400);
    const { pdf } = await toFacturX(body, { profile: profile as (typeof FACTURX_PROFILES)[number] });
    const name = `${String(body.number).replace(/[^\w.-]+/g, '_')}.pdf`;
    // Profiles with line detail carry the delivery block; say so when its date is missing.
    const warnings = ['MINIMUM', 'BASIC-WL'].includes(profile) ? [] : [...result.warnings, ...deliveryDateWarnings(body)];
    return c.body(pdf as unknown as ArrayBuffer, 200, {
      'content-type': 'application/pdf',
      'content-disposition': `attachment; filename="${name}"`,
      ...(warnings.length ? { 'x-invoice-warnings': [...new Set(warnings.map((w) => w.rule))].join(', ') } : {}),
    });
  });

  /** Reads UBL, CII or a Factur-X / ZUGFeRD PDF. */
  const readInbound = async (c: Context) => {
    const bytes = new Uint8Array(await c.req.arrayBuffer());
    return parseAny(bytes, parseUbl);
  };

  const parseRoute = async (c: Context) => {
    try {
      const parsed = await readInbound(c);
      return c.json({ invoice: parsed.invoice, syntax: parsed.syntax, customizationId: parsed.customizationId });
    } catch (e) {
      if (e instanceof UblParseError) return c.json({ error: e.message }, 400);
      throw e;
    }
  };
  app.post('/v1/inbound/parse', parseRoute);
  app.post('/v1/ubl/parse', parseRoute);

  /** Peppol Invoice Response (T111): the buyer's processing status for an invoice, as UBL. */
  app.post('/v1/invoice-responses', async (c) => {
    const body = (await readJson(c)) as InvoiceResponseInput;
    const result = checkInvoiceResponse(body);
    if (!result.valid) return c.json(result, 422);
    const xml = toInvoiceResponse(body);
    if (c.req.query('format') === 'json') return c.json({ xml, warnings: result.warnings });
    return c.body(xml, 200, { 'content-type': 'application/xml; charset=utf-8' });
  });

  /**
   * An Invoice Response received from a buyer: read, checked, and recorded on the invoice it
   * answers when that invoice was sent from here (same number, sent to the responding party).
   */
  app.post('/v1/inbound/invoice-response', async (c) => {
    let r: ReturnType<typeof parseInvoiceResponse>;
    try {
      r = parseInvoiceResponse(await c.req.text());
    } catch (e) {
      if (e instanceof InvoiceResponseParseError) return c.json({ error: e.message }, 400);
      throw e;
    }
    const check = checkInvoiceResponse(r);
    const responder = `${r.sender.endpoint.scheme}:${r.sender.endpoint.id}`;
    const match = check.valid ? store.byNumber(r.invoice.id).find((inv) => inv.receiver === responder) : undefined;
    if (match) store.addEvent(match.id, { at: new Date().toISOString(), status: match.status, detail: describeResponse(r) });
    return c.json({ response: r, valid: check.valid, errors: check.errors, warnings: check.warnings, invoiceId: match?.id ?? null }, check.valid ? 200 : 422);
  });

  /** Validates an inbound document (UBL, CII or Factur-X): business rules plus a recomputation of its totals. */
  const validateRoute = async (c: Context) => {
    let parsed: Awaited<ReturnType<typeof readInbound>>;
    try {
      parsed = await readInbound(c);
    } catch (e) {
      if (e instanceof UblParseError) return c.json({ valid: false, errors: [{ rule: 'XML', path: '', message: e.message }], warnings: [] }, 200);
      throw e;
    }
    const fx = FACTURX_PROFILES.find((p) => FACTURX_IDS[p] === parsed.customizationId);
    if (fx === 'MINIMUM' || fx === 'BASIC-WL') return c.json({ ...headerOnlyCheck(parsed), syntax: parsed.syntax, profile: null, facturxProfile: fx });
    const result = validateInvoice(parsed.invoice);
    // Account numbers are checked more strictly here than by the official rules (which know nothing of
    // IBAN check digits): a received document stays valid, with a warning.
    const accounts = result.errors.filter((e) => ['ENGINE-IBAN', 'ENGINE-BIC'].includes(e.rule));
    result.errors = result.errors.filter((e) => !accounts.includes(e));
    result.warnings.unshift(...accounts);
    let t: Totals | undefined;
    try {
      t = computeTotals(parsed.invoice);
    } catch {
      // Reported above: something the totals depend on is missing or not a number.
    }
    if (t) {
      const mismatch = (rule: string, label: string, stated: bigint | undefined, computed: bigint) => {
        if (stated !== undefined && stated !== computed)
          result.errors.push({
            rule,
            path: label,
            message: `The file says ${formatCents(stated)}, but its lines add up to ${formatCents(computed)}.`,
          } satisfies Issue);
      };
      mismatch('BR-CO-10', 'LineExtensionAmount', parsed.stated.lineExtension, t.lineExtension);
      mismatch('BR-CO-13', 'TaxExclusiveAmount', parsed.stated.taxExclusive, t.taxExclusive);
      mismatch('BR-CO-14', 'TaxAmount', parsed.stated.taxTotal, t.taxTotal);
      mismatch('BR-CO-15', 'TaxInclusiveAmount', parsed.stated.taxInclusive, t.taxInclusive);
      mismatch('BR-CO-16', 'PayableAmount', parsed.stated.payable, t.payable);
    }
    result.valid = result.errors.length === 0;
    if (parsed.customizationId && !profileFromCustomizationId(parsed.customizationId) && !fx)
      result.warnings.push({ rule: 'CUSTOMIZATION', path: 'CustomizationID', message: `Unknown specification identifier: ${parsed.customizationId}` });
    return c.json({ ...result, syntax: parsed.syntax, profile: parsed.invoice.profile ?? null, ...(fx ? { facturxProfile: fx } : {}) });
  };
  app.post('/v1/inbound/validate', validateRoute);
  app.post('/v1/ubl/validate', validateRoute);

  /** Croatia: finds KPD 2025 product codes by number or by Croatian words. */
  app.get('/v1/codes/kpd', (c) => {
    const date = c.req.query('date') ?? new Date().toISOString().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return c.json({ error: 'date must be YYYY-MM-DD' }, 400);
    const limit = Math.min(Math.max(Number(c.req.query('limit') ?? 20) || 20, 1), 100);
    return c.json({ date, items: searchKpd(c.req.query('q') ?? '', date, limit) });
  });

  app.get('/v1/participants/:participant', async (c) => {
    const [scheme, ...rest] = c.req.param('participant').split(':');
    const id = rest.join(':');
    if (!scheme || !id) return c.json({ error: 'Use scheme:id, for example 0208:0123456749' }, 400);
    const checks: Issue[] = [];
    if (!EAS.has(scheme)) checks.push({ rule: 'BR-CL-25', path: 'scheme', message: `${scheme} is not an electronic address scheme (EAS).` });
    else if (!PEPPOL_EAS.has(scheme))
      checks.push({ rule: 'PEPPOL-EN16931-CL008', path: 'scheme', message: `Peppol does not route the address scheme ${scheme}.` });
    const issue = identifierIssue(scheme, id);
    if (issue) checks.push({ rule: issue.rule, path: 'id', message: issue.message });
    if (scheme === '9925' && !isBelgianVat(id.toUpperCase())) checks.push({ rule: 'BE-9925', path: 'id', message: 'Not a valid Belgian VAT number.' });
    const response: Record<string, unknown> = {
      participant: `${scheme}:${id}`,
      wellFormed: checks.length === 0,
      issues: checks,
      smlHostname: smlHostname(scheme, id),
    };
    if (c.req.query('lookup') === 'true' && checks.length === 0) response.network = await lookup(scheme, id);
    return c.json(response);
  });

  app.post('/v1/invoices/send', async (c) => {
    // Retries with the same Idempotency-Key return the first result instead of sending again.
    const key = c.req.header('idempotency-key')?.slice(0, 200);
    if (key) {
      const existing = store.byIdempotencyKey(key);
      if (existing) return c.json({ id: existing.id, status: existing.status, replayed: true }, 200);
      // A retry that arrives while the first request is still sending must not send again.
      if (inFlight.has(key)) return c.json({ error: 'A request with this Idempotency-Key is still in progress' }, 409);
      inFlight.add(key);
    }
    try {
      return await sendInvoice(c, key);
    } finally {
      if (key) inFlight.delete(key);
    }
  });

  /** The provider for a channel; Peppol is always there. */
  const providerFor = (ch: Channel) => (ch === 'peppol' ? transport : clearance[ch]);

  async function sendInvoice(c: Context, key: string | undefined) {
    const body = (await readJson(c)) as InvoiceInput;
    const requested = c.req.query('channel');
    if (requested && !['peppol', 'anaf', 'ksef'].includes(requested)) return c.json({ error: 'channel must be peppol, anaf or ksef' }, 400);
    // Romanian (CIUS-RO) invoices go to ANAF unless a channel is named.
    const channel = (requested ?? (body?.profile === 'ro' ? 'anaf' : 'peppol')) as Channel;
    // Croatian invoices travel between information intermediaries, not over Peppol.
    if (body?.profile === 'hr')
      return c.json(
        { error: `Sending ${PROFILE_IDS.hr.label} documents is not supported: create the UBL here and hand it to your information intermediary.` },
        501,
      );
    const provider = providerFor(channel);
    if (!provider) return c.json({ error: `The ${channel} channel is not configured on this server (see DEPLOY.md).` }, 501);

    let xml: string;
    let totals: Totals;
    let warnings: Issue[];
    let sender: string;
    let receiver: string;
    if (channel === 'ksef') {
      const result = validateInvoice({ ...body, profile: 'en16931' });
      if (result.valid) result.errors.push(...checkPoland(body));
      if (result.errors.length) return c.json({ ...result, valid: false }, 422);
      ({ xml, totals } = toFa3(body));
      warnings = result.warnings;
      sender = `NIP:${body.seller.vatId}`;
      receiver = body.buyer.vatId ? `VAT:${body.buyer.vatId}` : body.buyer.name;
    } else {
      if (channel === 'anaf' && body?.profile !== 'ro') return c.json({ error: 'ANAF accepts CIUS-RO invoices: set "profile": "ro".' }, 422);
      const built = build(body);
      if (!built.xml) return c.json(built.result, 422);
      ({ xml, totals } = built);
      warnings = built.result.warnings;
      if (channel === 'peppol') {
        if (!body.seller.endpoint || !body.buyer.endpoint)
          return c.json(
            {
              valid: false,
              errors: [
                { rule: 'PEPPOL-EN16931-R010', path: 'buyer.endpoint', message: 'Sending over Peppol needs the seller and buyer electronic addresses.' },
              ],
              warnings: [],
            },
            422,
          );
        sender = `${body.seller.endpoint.scheme}:${body.seller.endpoint.id}`;
        receiver = `${body.buyer.endpoint.scheme}:${body.buyer.endpoint.id}`;
      } else {
        sender = `CIF:${body.seller.vatId ?? body.seller.companyId}`;
        receiver = body.buyer.vatId ? `VAT:${body.buyer.vatId}` : body.buyer.name;
      }
    }
    const id = crypto.randomUUID();
    const receipt = await provider.send({ id, xml, sender, receiver, documentType: body.type ?? 'invoice' });
    const now = new Date().toISOString();
    store.save({
      id,
      number: body.number,
      documentType: body.type ?? 'invoice',
      sender,
      receiver,
      channel,
      createdAt: now,
      transportId: receipt.transportId,
      status: receipt.status,
      history: [{ at: now, status: receipt.status, ...(receipt.detail ? { detail: receipt.detail } : {}) }],
      xml,
      ...(key ? { idempotencyKey: key } : {}),
    });
    return c.json({ id, channel, status: receipt.status, ...(receipt.detail ? { detail: receipt.detail } : {}), totals: totalsJson(totals), warnings }, 202);
  }

  app.get('/v1/invoices', (c) => {
    const status = c.req.query('status') as DeliveryStatus | undefined;
    if (status && !DELIVERY_STATUSES.includes(status)) return c.json({ error: `status must be one of ${DELIVERY_STATUSES.join(', ')}` }, 400);
    const limit = Math.min(Math.max(Number(c.req.query('limit') ?? 50) || 50, 1), 200);
    const items = store.list({ limit, before: c.req.query('before'), status }).map(({ xml: _xml, idempotencyKey: _k, ...rest }) => rest);
    return c.json({ items, next: items.length === limit ? items.at(-1)!.createdAt : null });
  });

  app.get('/v1/invoices/:id', async (c) => {
    const id = c.req.param('id');
    let inv = store.get(id);
    if (!inv) return c.json({ error: 'Not found' }, 404);
    if (inv.status !== 'delivered' && inv.status !== 'failed') {
      const provider = providerFor(inv.channel ?? 'peppol');
      if (!provider)
        return c.json({ ...inv, xml: undefined, idempotencyKey: undefined, warning: `The ${inv.channel} channel is not configured; status not refreshed.` });
      const receipt = await provider.status(inv.transportId);
      if (receipt.status !== inv.status) {
        store.addEvent(id, { at: new Date().toISOString(), status: receipt.status, ...(receipt.detail ? { detail: receipt.detail } : {}) });
        inv = store.get(id)!;
      }
    }
    const { xml: _xml, idempotencyKey: _k, ...rest } = inv;
    // The buyer's latest Invoice Response, if any, is the invoice's business status.
    const code = inv.history.map((h) => /^Invoice Response (\w\w) /.exec(h.detail ?? '')?.[1]).findLast(Boolean) as ResponseCode | undefined;
    return c.json({ ...rest, ...(code ? { businessStatus: { code, meaning: RESPONSE_CODES[code] } } : {}) });
  });

  /** KSeF verification QR (KOD I) of an invoice sent to KSeF, captioned with its KSeF number once known. */
  app.get('/v1/invoices/:id/ksef-qr', (c) => {
    const inv = store.get(c.req.param('id'));
    if (!inv) return c.json({ error: 'Not found' }, 404);
    if (inv.channel !== 'ksef') return c.json({ error: 'This invoice was not sent to KSeF.' }, 409);
    const nip = /<Podmiot1>[\s\S]*?<NIP>(\d{10})<\/NIP>/.exec(inv.xml)?.[1];
    const issueDate = /<P_1>(\d{4}-\d{2}-\d{2})<\/P_1>/.exec(inv.xml)?.[1];
    if (!nip || !issueDate) return c.json({ error: 'The stored document is not FA(3) XML.' }, 500);
    const url = invoiceVerificationUrl({ env: ksefEnv, sellerNip: nip, issueDate, xml: inv.xml });
    const ksefNumber = inv.history.map((h) => /^KSeF number (\S+)$/.exec(h.detail ?? '')?.[1]).findLast(Boolean);
    const label = ksefNumber ?? 'OFFLINE';
    if (c.req.query('format') === 'json') return c.json({ url, label, ...(ksefNumber ? { ksefNumber } : {}) });
    return c.body(qrSvg(url, label), 200, { 'content-type': 'image/svg+xml' });
  });

  app.get('/v1/invoices/:id/ubl', (c) => {
    const inv = store.get(c.req.param('id'));
    if (!inv) return c.json({ error: 'Not found' }, 404);
    return c.body(inv.xml, 200, { 'content-type': 'application/xml; charset=utf-8' });
  });

  return app;
}

/**
 * Factur-X MINIMUM and BASIC WL carry no invoice lines, so only the document-level
 * figures can be checked: VAT-inclusive total = net total + VAT (BR-CO-15) and
 * amount due = total − prepaid (BR-CO-16).
 */
function headerOnlyCheck(parsed: { invoice: InvoiceInput; stated: { taxExclusive?: bigint; taxTotal?: bigint; taxInclusive?: bigint; payable?: bigint } }) {
  const errors: Issue[] = [];
  const warnings: Issue[] = [
    { rule: 'FX-HEADER-ONLY', path: 'lines', message: 'This Factur-X profile has no invoice lines; only document-level totals were checked.' },
  ];
  const { taxExclusive, taxTotal, taxInclusive, payable } = parsed.stated;
  const inv = parsed.invoice;
  if (!inv.number) errors.push({ rule: 'BR-02', path: 'number', message: 'An invoice must have an invoice number.' });
  if (taxExclusive === undefined || taxInclusive === undefined || payable === undefined)
    errors.push({ rule: 'BR-CO-13', path: 'totals', message: 'The document totals (net, VAT-inclusive, due) are required.' });
  else {
    if (taxExclusive + (taxTotal ?? 0n) !== taxInclusive)
      errors.push({
        rule: 'BR-CO-15',
        path: 'TaxInclusiveAmount',
        message: `${formatCents(taxInclusive)} is not ${formatCents(taxExclusive)} + ${formatCents(taxTotal ?? 0n)} VAT.`,
      });
    const prepaid = inv.prepaidAmount !== undefined ? centsFrom(inv.prepaidAmount) : 0n;
    if (taxInclusive - prepaid !== payable)
      errors.push({
        rule: 'BR-CO-16',
        path: 'PayableAmount',
        message: `${formatCents(payable)} is not ${formatCents(taxInclusive)} − ${formatCents(prepaid)} prepaid.`,
      });
  }
  return { valid: errors.length === 0, errors, warnings };
}
