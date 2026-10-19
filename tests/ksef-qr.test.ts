import { constants, createHash, generateKeyPairSync, verify, X509Certificate } from 'node:crypto';
import { readFileSync } from 'node:fs';
import jsQR from 'jsqr';
import { describe, expect, it } from 'vitest';
import { toFa3 } from '../src/ksef';
import { certificateVerificationUrl, invoiceFileHash, invoiceVerificationUrl, qrMatrix, qrSvg } from '../src/ksef-qr';
import { poland } from './fixtures';

const keyPem = readFileSync(new URL('./keys/ksef-test-key.pem', import.meta.url), 'utf8');
const cert = new X509Certificate(readFileSync(new URL('./keys/ksef-test-cert.pem', import.meta.url)));
const xml = toFa3(poland, { now: new Date('2026-10-14T10:00:00Z') }).xml;

/** Rasterises the module matrix and decodes it with an independent QR reader. */
function decode(matrix: boolean[][], scale = 4): string | undefined {
  const n = matrix.length * scale;
  const px = new Uint8ClampedArray(n * n * 4);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const v = matrix[Math.floor(y / scale)][Math.floor(x / scale)] ? 0 : 255;
      px.set([v, v, v, 255], (y * n + x) * 4);
    }
  return jsQR(px, n, n)?.data;
}

describe('KOD I (invoice verification link)', () => {
  it('matches the example in the Ministry of Finance specification', () => {
    // kody-qr.md: issue date 01-02-2026, NIP 1111111111, hash UtQp9…
    const url = invoiceVerificationUrl({ env: 'test', sellerNip: '1111111111', issueDate: '2026-02-01', xml: '' });
    expect(url.replace(/[^/]+$/, 'UtQp9Gpc51y-u3xApZjIjgkpZ01js-J8KflSPW8WzIE')).toBe(
      'https://qr-test.ksef.mf.gov.pl/invoice/1111111111/01-02-2026/UtQp9Gpc51y-u3xApZjIjgkpZ01js-J8KflSPW8WzIE',
    );
  });
  it('hashes the exact invoice file with SHA-256 in Base64URL', () => {
    const hash = invoiceFileHash(xml);
    expect(hash).toBe(createHash('sha256').update(Buffer.from(xml, 'utf8')).digest('base64url'));
    expect(hash).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const url = invoiceVerificationUrl({ env: 'prod', sellerNip: poland.seller.vatId!, issueDate: poland.issueDate, xml });
    expect(url).toBe(`https://qr.ksef.mf.gov.pl/invoice/5260250274/14-10-2026/${hash}`);
    // One changed byte gives a different link.
    expect(invoiceVerificationUrl({ env: 'prod', sellerNip: '5260250274', issueDate: poland.issueDate, xml: `${xml} ` })).not.toBe(url);
  });
  it('uses the right host for each environment', () => {
    for (const [env, host] of [
      ['test', 'qr-test'],
      ['demo', 'qr-demo'],
      ['prod', 'qr'],
    ] as const)
      expect(invoiceVerificationUrl({ env, sellerNip: 'PL 526-025-02-74', issueDate: '2026-10-14', xml })).toMatch(`https://${host}.ksef.mf.gov.pl/invoice/`);
  });
  it('rejects malformed input', () => {
    expect(() => invoiceVerificationUrl({ env: 'test', sellerNip: '123', issueDate: '2026-10-14', xml })).toThrow(/NIP/);
    expect(() => invoiceVerificationUrl({ env: 'test', sellerNip: '5260250274', issueDate: '14.10.2026', xml })).toThrow(/YYYY-MM-DD/);
  });
});

describe('KOD II (certificate verification link)', () => {
  const base = {
    env: 'test',
    contextType: 'Nip',
    contextId: '5260250274',
    sellerNip: '5260250274',
    certificateSerial: '01:f2:0a:5d:35:2a:e5:90',
    xml,
  } as const;
  const signed = (url: string) => {
    const parts = url.slice('https://'.length).split('/');
    return { path: parts.slice(0, -1).join('/'), signature: Buffer.from(parts.at(-1)!, 'base64url') };
  };

  it('signs the link with RSASSA-PSS (SHA-256, 32-byte salt)', () => {
    const url = certificateVerificationUrl({ ...base, privateKey: keyPem });
    expect(url).toMatch(/^https:\/\/qr-test\.ksef\.mf\.gov\.pl\/certificate\/Nip\/5260250274\/5260250274\/01F20A5D352AE590\/[\w-]{43}\/[\w-]+$/);
    const { path, signature } = signed(url);
    expect(signature).toHaveLength(256);
    expect(verify('sha256', Buffer.from(path), { key: cert.publicKey, padding: constants.RSA_PKCS1_PSS_PADDING, saltLength: 32 }, signature)).toBe(true);
    expect(verify('sha256', Buffer.from(`${path}x`), { key: cert.publicKey, padding: constants.RSA_PKCS1_PSS_PADDING, saltLength: 32 }, signature)).toBe(false);
  });
  it('signs with ECDSA P-256 in IEEE P1363 form', () => {
    const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
    const { path, signature } = signed(certificateVerificationUrl({ ...base, privateKey }));
    expect(signature).toHaveLength(64);
    expect(verify('sha256', Buffer.from(path), { key: publicKey, dsaEncoding: 'ieee-p1363' }, signature)).toBe(true);
  });
  it('refuses keys KSeF does not accept', () => {
    const small = generateKeyPairSync('rsa', { modulusLength: 1024 }).privateKey;
    expect(() => certificateVerificationUrl({ ...base, privateKey: small })).toThrow(/2048/);
    const p384 = generateKeyPairSync('ec', { namedCurve: 'P-384' }).privateKey;
    expect(() => certificateVerificationUrl({ ...base, privateKey: p384 })).toThrow(/P-256/);
  });
});

describe('QR rendering', () => {
  it('encodes the link so an independent reader gets it back', () => {
    const url = invoiceVerificationUrl({ env: 'prod', sellerNip: '5260250274', issueDate: '2026-10-14', xml });
    expect(decode(qrMatrix(url))).toBe(url);
    const long = certificateVerificationUrl({
      env: 'prod',
      contextType: 'Nip',
      contextId: '5260250274',
      sellerNip: '5260250274',
      certificateSerial: '01F20A5D352AE590',
      xml,
      privateKey: keyPem,
    });
    expect(decode(qrMatrix(long))).toBe(long);
  });
  it('draws an SVG with the caption KSeF prescribes', () => {
    const svg = qrSvg('https://qr.ksef.mf.gov.pl/invoice/x', 'OFFLINE');
    expect(svg).toMatch(/^<svg [^>]*role="img"/);
    expect(svg).toContain('>OFFLINE</text>');
    expect(qrSvg('https://x', 'A<B&C')).toContain('A&lt;B&amp;C');
  });
});
