// KSeF verification QR codes ("kody weryfikujące QR"), as specified by the Polish Ministry of
// Finance in CIRFMF/ksef-docs, kody-qr.md (21.08.2025). An invoice handed over outside KSeF
// (PDF, paper, e-mail) carries KOD I, which links to the invoice in KSeF; an offline invoice
// also carries KOD II, a link signed with the issuer's KSeF "Offline" certificate.
import { createHash, createPrivateKey, constants, type KeyObject, sign } from 'node:crypto';
import { encode } from 'uqr';

export type KsefEnv = 'test' | 'demo' | 'prod';
export const KSEF_QR_HOST: Record<KsefEnv, string> = { test: 'qr-test.ksef.mf.gov.pl', demo: 'qr-demo.ksef.mf.gov.pl', prod: 'qr.ksef.mf.gov.pl' };
export type KsefContextType = 'Nip' | 'InternalId' | 'NipVatUe' | 'PeppolId';

// Without Buffer, because this also runs in the browser build of the Studio.
const b64url = (b: Uint8Array) =>
  btoa(String.fromCharCode(...b))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

/** SHA-256 of the invoice file exactly as sent to KSeF, Base64URL ("wyróżnik pliku faktury"). */
export function invoiceFileHash(xml: string | Uint8Array): string {
  return b64url(createHash('sha256').update(xml).digest());
}

/** YYYY-MM-DD (FA(3) P_1) to the DD-MM-YYYY the link uses. */
function linkDate(issueDate: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(issueDate);
  if (!m) throw new Error(`issue date must be YYYY-MM-DD, got "${issueDate}"`);
  return `${m[3]}-${m[2]}-${m[1]}`;
}

function nip(value: string): string {
  const n = value.toUpperCase().replace(/^PL/, '').replace(/[\s-]/g, '');
  if (!/^\d{10}$/.test(n)) throw new Error(`not a NIP: "${value}"`);
  return n;
}

/** KOD I: https://qr.ksef.mf.gov.pl/invoice/{seller NIP}/{DD-MM-YYYY}/{file hash}. */
export function invoiceVerificationUrl(o: { env: KsefEnv; sellerNip: string; issueDate: string; xml: string | Uint8Array }): string {
  return `https://${KSEF_QR_HOST[o.env]}/invoice/${nip(o.sellerNip)}/${linkDate(o.issueDate)}/${invoiceFileHash(o.xml)}`;
}

export interface CertificateLinkOptions {
  env: KsefEnv;
  /** The login context the invoice was issued in, usually the seller's own NIP. */
  contextType: KsefContextType;
  contextId: string;
  sellerNip: string;
  /** Serial number of the issuer's KSeF Offline certificate (hex, as KSeF reports it). */
  certificateSerial: string;
  xml: string | Uint8Array;
  /** The Offline certificate's private key: RSA (2048 bits or more) or ECDSA P-256. */
  privateKey: KeyObject | string;
}

/**
 * KOD II: the certificate link, signed with the Offline certificate's key. The signed text is the
 * link without "https://" and without the signature: RSASSA-PSS (SHA-256, MGF1-SHA-256, 32-byte
 * salt) for RSA keys, ECDSA P-256 with SHA-256 in IEEE P1363 (r || s) form for EC keys.
 */
export function certificateVerificationUrl(o: CertificateLinkOptions): string {
  const key = typeof o.privateKey === 'string' ? createPrivateKey(o.privateKey) : o.privateKey;
  const serial = o.certificateSerial.replace(/[\s:]/g, '').toUpperCase();
  if (!/^[0-9A-F]+$/.test(serial)) throw new Error(`certificate serial must be hexadecimal, got "${o.certificateSerial}"`);
  const contextId = o.contextType === 'Nip' ? nip(o.contextId) : o.contextId.trim();
  const path = `${KSEF_QR_HOST[o.env]}/certificate/${o.contextType}/${encodeURIComponent(contextId)}/${nip(o.sellerNip)}/${serial}/${invoiceFileHash(o.xml)}`;
  let signature: Buffer;
  if (key.asymmetricKeyType === 'rsa') {
    if ((key.asymmetricKeyDetails?.modulusLength ?? 0) < 2048) throw new Error('KSeF requires RSA keys of at least 2048 bits');
    signature = sign('sha256', Buffer.from(path), { key, padding: constants.RSA_PKCS1_PSS_PADDING, saltLength: 32 });
  } else if (key.asymmetricKeyType === 'ec' && key.asymmetricKeyDetails?.namedCurve === 'prime256v1') {
    signature = sign('sha256', Buffer.from(path), { key, dsaEncoding: 'ieee-p1363' });
  } else {
    throw new Error('KSeF Offline certificates use RSA or ECDSA P-256 keys');
  }
  return `https://${path}/${b64url(signature)}`;
}

/**
 * The QR code as a standalone SVG with the caption KSeF prescribes under it: the KSeF number once
 * known, otherwise "OFFLINE" for KOD I, and "CERTYFIKAT" for KOD II. Error correction level M;
 * `moduleSize` is in SVG user units (1 unit = 1 px at 96 dpi; KSeF's own samples use 5).
 */
export function qrSvg(url: string, caption: string, moduleSize = 5): string {
  const qr = encode(url, { ecc: 'M', border: 4 });
  let d = '';
  qr.data.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (!row[x]) continue;
      let run = 1;
      while (row[x + run]) run++;
      d += `M${x} ${y}h${run}v1h-${run}z`;
      x += run - 1;
    }
  });
  const side = qr.size * moduleSize;
  const captionHeight = Math.max(14, moduleSize * 4);
  const esc = caption.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${side}" height="${side + captionHeight}" viewBox="0 0 ${side} ${side + captionHeight}" role="img" aria-label="KSeF QR: ${esc}">`,
    `<rect width="100%" height="100%" fill="#fff"/>`,
    `<path transform="scale(${moduleSize})" shape-rendering="crispEdges" fill="#000" d="${d}"/>`,
    `<text x="${side / 2}" y="${side + captionHeight * 0.55}" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="${Math.round(captionHeight * 0.6)}" font-weight="600" fill="#000">${esc}</text>`,
    '</svg>',
  ].join('');
}

/** The module matrix, for callers that draw the code themselves (PDF, canvas). */
export function qrMatrix(url: string): boolean[][] {
  return encode(url, { ecc: 'M', border: 4 }).data;
}
