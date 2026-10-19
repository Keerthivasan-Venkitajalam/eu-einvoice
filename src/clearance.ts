import { createCipheriv, createHash, publicEncrypt, randomBytes, X509Certificate, constants } from 'node:crypto';
import { FA3_FORM } from './ksef';
import type { AccessPointProvider, DeliveryReceipt, OutboundDocument } from './transport';

// Clearance platforms: the tax authority receives every invoice, checks it and
// gives it an official id. Both clients implement the same AccessPointProvider
// interface as Peppol, so sending, retries and status polling work the same way.
//
//   AnafEFactura  Romania, RO e-Factura via ANAF's SPV (UBL CIUS-RO)
//   KsefClient    Poland, KSeF 2.0 (FA(3), encrypted, in an interactive session)
//
// Neither can run without the taxpayer's own credentials: ANAF issues OAuth tokens
// to holders of a qualified certificate registered in SPV; KSeF issues KSeF tokens
// in its web application. The test suite runs both against recorded/specified
// responses, not the live services.

type Fetch = typeof fetch;

export class ClearanceError extends Error {}

// ---------- Romania: ANAF RO e-Factura ----------

export interface AnafOptions {
  /** 'test' uses ANAF's test environment (api.anaf.ro/test). */
  env: 'test' | 'prod';
  /** The seller's CIF (digits, without RO). */
  cif: string;
  /** An OAuth access token, or credentials to refresh one. */
  accessToken?: string;
  refresh?: { clientId: string; clientSecret: string; refreshToken: string };
  fetch?: Fetch;
}

const attr = (xml: string, name: string) => new RegExp(`\\b${name}="([^"]*)"`).exec(xml)?.[1];
const anafErrors = (xml: string) => [...xml.matchAll(/errorMessage="([^"]*)"/g)].map((m) => m[1]).join('; ');

export class AnafEFactura implements AccessPointProvider {
  readonly name = 'anaf';
  private token?: { value: string; until: number };
  private f: Fetch;

  constructor(private o: AnafOptions) {
    if (!/^\d{2,10}$/.test(o.cif)) throw new ClearanceError('ANAF cif must be the numeric CIF without the RO prefix');
    if (!o.accessToken && !o.refresh) throw new ClearanceError('ANAF needs an accessToken or refresh credentials');
    this.f = o.fetch ?? fetch;
    if (o.accessToken) this.token = { value: o.accessToken, until: Infinity };
  }

  private get base() {
    return `https://api.anaf.ro/${this.o.env}/FCTEL/rest`;
  }

  private async bearer(): Promise<string> {
    if (this.token && Date.now() < this.token.until) return this.token.value;
    const r = this.o.refresh!;
    const res = await this.f('https://logincert.anaf.ro/anaf-oauth2/v1/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: r.refreshToken, client_id: r.clientId, client_secret: r.clientSecret }),
    });
    if (!res.ok) throw new ClearanceError(`ANAF token refresh failed: HTTP ${res.status}`);
    const body = (await res.json()) as { access_token: string; expires_in?: number; refresh_token?: string };
    if (body.refresh_token) r.refreshToken = body.refresh_token;
    this.token = { value: body.access_token, until: Date.now() + ((body.expires_in ?? 3600) - 60) * 1000 };
    return this.token.value;
  }

  async send(doc: OutboundDocument): Promise<DeliveryReceipt> {
    const q = new URLSearchParams({ standard: doc.documentType === 'credit-note' ? 'CN' : 'UBL', cif: this.o.cif });
    // ANAF wants extern=DA when the buyer is not Romanian.
    const buyerCountry = /<cac:AccountingCustomerParty>[\s\S]*?<cbc:IdentificationCode>([A-Z]{2})</.exec(doc.xml)?.[1];
    if (buyerCountry && buyerCountry !== 'RO') q.set('extern', 'DA');
    const res = await this.f(`${this.base}/upload?${q}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${await this.bearer()}`, 'content-type': 'text/plain' },
      body: doc.xml,
    });
    const text = await res.text();
    if (!res.ok) throw new ClearanceError(`ANAF upload: HTTP ${res.status} ${text.slice(0, 200)}`);
    if (attr(text, 'ExecutionStatus') !== '0')
      return { transportId: `anaf-rejected-${doc.id}`, status: 'failed', detail: anafErrors(text) || 'Upload refused' };
    const index = attr(text, 'index_incarcare');
    if (!index) throw new ClearanceError('ANAF upload: no index_incarcare in the response');
    return { transportId: index, status: 'queued', detail: `ANAF upload index ${index}` };
  }

  async status(transportId: string): Promise<DeliveryReceipt> {
    if (transportId.startsWith('anaf-rejected-')) return { transportId, status: 'failed', detail: 'Refused at upload' };
    const res = await this.f(`${this.base}/stareMesaj?id_incarcare=${encodeURIComponent(transportId)}`, {
      headers: { authorization: `Bearer ${await this.bearer()}` },
    });
    const text = await res.text();
    if (!res.ok) throw new ClearanceError(`ANAF stareMesaj: HTTP ${res.status}`);
    const stare = attr(text, 'stare');
    const download = attr(text, 'id_descarcare');
    if (stare === 'ok') return { transportId, status: 'delivered', detail: `Accepted by ANAF; download id ${download}` };
    if (stare === 'nok') return { transportId, status: 'failed', detail: `Rejected by ANAF; error file id ${download}` };
    if (stare === 'in prelucrare') return { transportId, status: 'sent', detail: 'ANAF is processing the invoice' };
    if (stare) return { transportId, status: 'failed', detail: stare };
    // Rate limits and permission problems come back as errors, not a state: report and retry later.
    return { transportId, status: 'sent', detail: anafErrors(text) || 'Status not available yet' };
  }
}

// ---------- Poland: KSeF 2.0 ----------

export interface KsefOptions {
  env: 'test' | 'demo' | 'prod';
  /** The seller's NIP (10 digits): the context the invoices are sent in. */
  nip: string;
  /** A KSeF token issued for that context. */
  token: string;
  fetch?: Fetch;
  /** Polls of the authentication status before giving up. */
  authPolls?: number;
  sleep?: (ms: number) => Promise<void>;
}

const KSEF_BASE = { test: 'https://api-test.ksef.mf.gov.pl/v2', demo: 'https://api-demo.ksef.mf.gov.pl/v2', prod: 'https://api.ksef.mf.gov.pl/v2' };

const b64 = (b: Uint8Array) => Buffer.from(b).toString('base64');
const sha256b64 = (b: Uint8Array) => createHash('sha256').update(b).digest('base64');

/** RSA-OAEP with SHA-256 (and MGF1-SHA-256), as KSeF requires for tokens and session keys. */
export function oaepEncrypt(certificateB64: string, data: Uint8Array): Buffer {
  const key = new X509Certificate(Buffer.from(certificateB64, 'base64')).publicKey;
  return publicEncrypt({ key, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, data);
}

export class KsefClient implements AccessPointProvider {
  readonly name = 'ksef';
  private f: Fetch;
  private access?: { token: string; until: number };
  private keys?: { token: { cert: string; id: string }; symmetric: { cert: string; id: string } };

  constructor(private o: KsefOptions) {
    if (!/^\d{10}$/.test(o.nip)) throw new ClearanceError('KSeF nip must be 10 digits');
    this.f = o.fetch ?? fetch;
  }

  private url(path: string) {
    return `${KSEF_BASE[this.o.env]}${path}`;
  }

  private async call<T>(method: string, path: string, body?: unknown, token?: string): Promise<T> {
    const res = await this.f(this.url(path), {
      method,
      headers: {
        accept: 'application/json',
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    if (!res.ok) throw new ClearanceError(`KSeF ${method} ${path}: HTTP ${res.status} ${text.slice(0, 300)}`);
    return (text ? JSON.parse(text) : {}) as T;
  }

  /** The Ministry's current public keys for token and symmetric-key encryption. */
  private async publicKeys() {
    if (this.keys) return this.keys;
    type Cert = { certificate: string; publicKeyId: string; usage: string[]; validFrom: string; validTo: string };
    const certs = await this.call<Cert[]>('GET', '/security/public-key-certificates');
    const now = Date.now();
    const pick = (usage: string) => {
      const c = certs.find((x) => x.usage.includes(usage) && Date.parse(x.validFrom) <= now && now < Date.parse(x.validTo));
      if (!c) throw new ClearanceError(`KSeF published no valid ${usage} certificate`);
      return { cert: c.certificate, id: c.publicKeyId };
    };
    this.keys = { token: pick('KsefTokenEncryption'), symmetric: pick('SymmetricKeyEncryption') };
    return this.keys;
  }

  /** Challenge → encrypted token → wait for authentication → redeem an access token. */
  private async accessToken(): Promise<string> {
    if (this.access && Date.now() < this.access.until) return this.access.token;
    const keys = await this.publicKeys();
    const ch = await this.call<{ challenge: string; timestampMs: number }>('POST', '/auth/challenge');
    const encryptedToken = b64(oaepEncrypt(keys.token.cert, new TextEncoder().encode(`${this.o.token}|${ch.timestampMs}`)));
    const init = await this.call<{ referenceNumber: string; authenticationToken: { token: string } }>('POST', '/auth/ksef-token', {
      challenge: ch.challenge,
      contextIdentifier: { type: 'Nip', value: this.o.nip },
      encryptedToken,
      publicKeyId: keys.token.id,
    });
    const auth = init.authenticationToken.token;
    const sleep = this.o.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    for (let i = 0; ; i++) {
      const st = await this.call<{ status: { code: number; description: string; details?: string[] } }>(
        'GET',
        `/auth/${init.referenceNumber}`,
        undefined,
        auth,
      );
      if (st.status.code === 200) break;
      if (st.status.code >= 300)
        throw new ClearanceError(`KSeF authentication failed: ${st.status.code} ${st.status.description} ${(st.status.details ?? []).join('; ')}`);
      if (i >= (this.o.authPolls ?? 30)) throw new ClearanceError('KSeF authentication did not finish in time');
      await sleep(1000);
    }
    const tokens = await this.call<{ accessToken: { token: string; validUntil: string } }>('POST', '/auth/token/redeem', undefined, auth);
    this.access = { token: tokens.accessToken.token, until: Date.parse(tokens.accessToken.validUntil) - 60_000 };
    return this.access.token;
  }

  async send(doc: OutboundDocument): Promise<DeliveryReceipt> {
    const token = await this.accessToken();
    const keys = await this.publicKeys();
    // A fresh AES-256 key and IV per session, the key wrapped for the Ministry.
    const key = randomBytes(32);
    const iv = randomBytes(16);
    const session = await this.call<{ referenceNumber: string }>(
      'POST',
      '/sessions/online',
      {
        formCode: { systemCode: FA3_FORM.systemCode, schemaVersion: FA3_FORM.schemaVersion, value: FA3_FORM.value },
        encryption: { encryptedSymmetricKey: b64(oaepEncrypt(keys.symmetric.cert, key)), initializationVector: b64(iv), publicKeyId: keys.symmetric.id },
      },
      token,
    );
    const plain = new TextEncoder().encode(doc.xml);
    const cipher = createCipheriv('aes-256-cbc', key, iv);
    const encrypted = Buffer.concat([cipher.update(plain), cipher.final()]);
    try {
      const sent = await this.call<{ referenceNumber: string }>(
        'POST',
        `/sessions/online/${session.referenceNumber}/invoices`,
        {
          invoiceHash: sha256b64(plain),
          invoiceSize: plain.length,
          encryptedInvoiceHash: sha256b64(encrypted),
          encryptedInvoiceSize: encrypted.length,
          encryptedInvoiceContent: b64(encrypted),
        },
        token,
      );
      return { transportId: `${session.referenceNumber}/${sent.referenceNumber}`, status: 'queued', detail: `KSeF session ${session.referenceNumber}` };
    } finally {
      // Closing the session starts processing and the session's official receipt (UPO).
      await this.call('POST', `/sessions/online/${session.referenceNumber}/close`, undefined, token).catch(() => {});
    }
  }

  async status(transportId: string): Promise<DeliveryReceipt> {
    const [session, invoice] = transportId.split('/');
    const st = await this.call<{ status: { code: number; description: string; details?: string[] }; ksefNumber?: string }>(
      'GET',
      `/sessions/${session}/invoices/${invoice}`,
      undefined,
      await this.accessToken(),
    );
    const { code, description, details } = st.status;
    if (code === 200) return { transportId, status: 'delivered', detail: `KSeF number ${st.ksefNumber}` };
    if (code < 200) return { transportId, status: 'sent', detail: description };
    return { transportId, status: 'failed', detail: `${code} ${description}${details?.length ? `: ${details.join('; ')}` : ''}` };
  }
}
