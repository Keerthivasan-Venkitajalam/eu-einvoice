// Exact decimal arithmetic for invoice amounts. Inputs are parsed from their
// shortest decimal representation into scaled BigInts, so 0.1 + 0.2 is 0.30
// and rounding follows the XPath round() the EN 16931 Schematron uses
// (half towards positive infinity).

export const SCALE = 10n ** 9n;

/** Parses a JSON number or decimal string into a BigInt scaled by 1e9. */
export function dec(value: number | string): bigint {
  const s = typeof value === 'number' ? numberToPlain(value) : value.trim();
  const m = /^([+-])?(\d*)(?:\.(\d*))?$/.exec(s);
  if (!m || (!m[2] && !m[3])) throw new RangeError(`Not a decimal number: ${value}`);
  const frac = (m[3] ?? '').padEnd(9, '0');
  if (frac.length > 9 && /[1-9]/.test(frac.slice(9))) throw new RangeError(`Too many decimals (max 9): ${value}`);
  const v = BigInt(m[2] || '0') * SCALE + BigInt(frac.slice(0, 9) || '0');
  return m[1] === '-' ? -v : v;
}

function numberToPlain(n: number): string {
  if (!Number.isFinite(n)) throw new RangeError(`Not a finite number: ${n}`);
  const s = String(n);
  if (!/e/i.test(s)) return s;
  return n.toFixed(12).replace(/\.?0+$/, '');
}

/** floor(a / b) for BigInts of any sign. */
function floorDiv(a: bigint, b: bigint): bigint {
  const q = a / b;
  return a % b !== 0n && a < 0n !== b < 0n ? q - 1n : q;
}

/** round(num / den) with XPath semantics: floor(x + 0.5). */
export function roundRatio(num: bigint, den: bigint): bigint {
  return floorDiv(2n * num + den, 2n * den);
}

/** Converts a scaled decimal to integer cents, rounding half up. */
export function toCents(scaled: bigint): bigint {
  return roundRatio(scaled * 100n, SCALE);
}

export function centsFrom(value: number | string): bigint {
  return toCents(dec(value));
}

/** True if the value has at most two decimals. */
export function hasAtMostTwoDecimals(value: number | string): boolean {
  try {
    return dec(value) % (SCALE / 100n) === 0n;
  } catch {
    return false;
  }
}

/** Formats integer cents as "1234.50". */
export function formatCents(cents: bigint): string {
  const neg = cents < 0n;
  const abs = neg ? -cents : cents;
  return `${neg ? '-' : ''}${abs / 100n}.${(abs % 100n).toString().padStart(2, '0')}`;
}

/** Formats a scaled decimal with the fewest decimals needed (min 2, max 9). */
export function formatDec(scaled: bigint, minDecimals = 2): string {
  const neg = scaled < 0n;
  const abs = neg ? -scaled : scaled;
  let frac = (abs % SCALE).toString().padStart(9, '0').replace(/0+$/, '');
  if (frac.length < minDecimals) frac = frac.padEnd(minDecimals, '0');
  return `${neg ? '-' : ''}${abs / SCALE}${frac ? `.${frac}` : ''}`;
}
