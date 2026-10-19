import { createHash } from 'node:crypto';

/** Belgian enterprise number (KBO/BCE): 10 digits, first 0 or 1, last two = 97 − (first eight mod 97). */
export function isBelgianEnterpriseNumber(id: string): boolean {
  if (!/^[01]\d{9}$/.test(id)) return false;
  const base = Number(id.slice(0, 8));
  return 97 - (base % 97) === Number(id.slice(8));
}

/** Normalises "BE 0123.456.749" / "0123456749" to "0123456749". */
export function normaliseBelgianNumber(id: string): string {
  return id.replace(/^BE/i, '').replace(/[\s.-]/g, '');
}

/** Belgian VAT number: "BE" + a valid enterprise number. */
export function isBelgianVat(vat: string): boolean {
  return /^BE[01]\d{9}$/.test(vat) && isBelgianEnterpriseNumber(vat.slice(2));
}

/** ISO 13616 IBAN check (mod 97 = 1). */
export function isIban(iban: string): boolean {
  const s = iban.replace(/\s+/g, '').toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(s)) return false;
  const rearranged = s.slice(4) + s.slice(0, 4);
  let rem = 0;
  for (const ch of rearranged) {
    const v = ch >= 'A' ? ch.charCodeAt(0) - 55 : Number(ch);
    rem = Number(`${rem}${v}`) % 97;
  }
  return rem === 1;
}

/** BIC / SWIFT code shape. */
export const isBic = (bic: string) => /^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(bic);

/** EU VAT identifier shape: two-letter prefix (EL for Greece) and 2–13 characters. */
export const isVatIdShape = (vat: string) => /^[A-Z]{2}[0-9A-Z+*.]{2,13}$/.test(vat);

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const b of bytes) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

export const PEPPOL_SML = {
  production: 'edelivery.tech.ec.europa.eu',
  test: 'acc.edelivery.tech.ec.europa.eu',
};

/**
 * DNS name for Peppol participant discovery (Peppol Policy for use of
 * identifiers / BDXL): base32(SHA-256(lower-case "scheme:id")) under the
 * identifier scheme and the SML zone. A NAPTR record there points to the SMP.
 */
export function smlHostname(scheme: string, id: string, zone = PEPPOL_SML.production): string {
  const value = `${scheme}:${id}`.toLowerCase();
  const hash = base32(createHash('sha256').update(value, 'utf8').digest());
  return `${hash}.iso6523-actorid-upis.${zone}`;
}
