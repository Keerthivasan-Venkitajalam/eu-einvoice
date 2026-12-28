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

const digitsOf = (s: string) => [...s].map(Number);

/** GS1 GLN: 13 digits, the last one a check digit (weights 3 and 1 from the right). */
export function isGln(id: string): boolean {
  if (!/^\d{13}$/.test(id)) return false;
  const sum = digitsOf(id.slice(0, 12)).reduce((s, d, i) => s + d * (i % 2 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === Number(id[12]);
}

/** Norwegian organisation number: 9 digits, modulo 11. */
export function isNorwegianOrgNumber(id: string): boolean {
  if (!/^\d{9}$/.test(id) || Number(id) === 0) return false;
  const weights = [3, 2, 7, 6, 5, 4, 3, 2];
  const sum = weights.reduce((s, w, i) => s + w * Number(id[i]), 0);
  return (11 - (sum % 11)) % 11 === Number(id[8]);
}

/** Swedish organisation number: 10 digits, Luhn. */
export function isSwedishOrgNumber(id: string): boolean {
  if (!/^\d{10}$/.test(id)) return false;
  const sum = digitsOf(id).reduce((s, d, i) => s + (i % 2 ? d : d * 2 - (d > 4 ? 9 : 0)), 0);
  return sum % 10 === 0;
}

/** Australian Business Number: 11 digits, modulo 89. */
export function isAbn(id: string): boolean {
  if (!/^\d{11}$/.test(id)) return false;
  const weights = [10, 1, 3, 5, 7, 9, 11, 13, 15, 17, 19];
  return digitsOf(id).reduce((s, d, i) => s + (i === 0 ? d - 1 : d) * weights[i], 0) % 89 === 0;
}

/** Luxembourg VAT number: LU, six digits, and those digits modulo 89. */
export const isLuxembourgVat = (vat: string) => /^LU\d{8}$/.test(vat) && Number(vat.slice(2, 8)) % 89 === Number(vat.slice(8));

/** Luxembourg matricule of a legal person: 11 digits, legal form 20 to 99, modulo 11. */
export function isLuxembourgMatricule(id: string): boolean {
  const form = Number(id.slice(4, 6));
  if (!/^\d{11}$/.test(id) || form < 20) return false;
  const rest = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2].reduce((s, w, i) => s + w * Number(id[i]), 0) % 11;
  const check = Number(id[10]);
  if (check === (rest === 0 ? 0 : 11 - rest)) return true;
  return form === 24 && check === (rest < 2 ? 1 - rest : 12 - rest);
}

/** Italian partita IVA: 11 digits, Luhn. */
export function isItalianVatNumber(id: string): boolean {
  if (!/^\d{11}$/.test(id)) return false;
  return digitsOf(id).reduce((s, d, i) => s + (i % 2 ? d * 2 - (d > 4 ? 9 : 0) : d), 0) % 10 === 0;
}

/** Italian codice fiscale: 11 digits for companies, 16 characters for people. */
export const isItalianTaxCode = (id: string) => /^\d{11}$/.test(id) || /^[A-Z]{6}\d{2}[A-Z]\d{2}.{3}\d[A-Z]$/i.test(id);

/** Croatian OIB: 11 digits, ISO 7064 MOD 11,10. */
export function isOib(id: string): boolean {
  if (!/^\d{11}$/.test(id)) return false;
  let rest = 10;
  for (const d of digitsOf(id.slice(0, 10))) rest = (((rest + d) % 10 || 10) * 2) % 11;
  return (11 - rest) % 10 === Number(id[10]);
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
