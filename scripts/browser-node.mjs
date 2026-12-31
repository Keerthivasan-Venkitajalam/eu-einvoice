// What the engine uses of Node, for the build that runs inside a web page: two hashes, and the fonts of the PDF from memory.
// Everything else (encryption for KSeF, the database) belongs to the server and says so when it is reached.
import icc from '../assets/sRGB-v2-micro.icc';
import regular from '../assets/Inter-Regular.ttf';
import semibold from '../assets/Inter-SemiBold.ttf';
import display from '../assets/InterTight-Bold.ttf';

const FILES = { 'Inter-Regular.ttf': regular, 'Inter-SemiBold.ttf': semibold, 'InterTight-Bold.ttf': display, 'sRGB-v2-micro.icc': icc };
const fail = () => {
  throw new Error('This part of the engine needs the server.');
};
export const existsSync = () => true;
export const readFileSync = (path) => FILES[path.split('/').pop()] ?? fail();
export const mkdirSync = fail;
export const fileURLToPath = () => '/';
export const dirname = () => '';
export const join = (...parts) => parts.join('/');

const rol = (x, n) => (x << n) | (x >>> (32 - n));
/** Message, a one bit, zeros, and the length in bits, as 32-bit words. */
function words(bytes, little) {
  const size = (((bytes.length + 8) >> 6) + 1) * 64;
  const v = new DataView(new ArrayBuffer(size));
  bytes.forEach((b, i) => {
    v.setUint8(i, b);
  });
  v.setUint8(bytes.length, 0x80);
  v.setUint32(size - (little ? 8 : 4), bytes.length * 8, little);
  v.setUint32(size - (little ? 4 : 8), Math.floor(bytes.length / 2 ** 29), little);
  return Array.from({ length: size / 4 }, (_, i) => v.getUint32(i * 4, little));
}
const out = (state, little) => {
  const v = new DataView(new ArrayBuffer(state.length * 4));
  state.forEach((x, i) => {
    v.setUint32(i * 4, x, little);
  });
  return new Uint8Array(v.buffer);
};
function md5(bytes) {
  const w = words(bytes, true);
  const turn = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
  let s = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476];
  for (let at = 0; at < w.length; at += 16) {
    let [a, b, c, d] = s;
    for (let i = 0; i < 64; i++) {
      const r = i >> 4;
      const f = [(b & c) | (~b & d), (d & b) | (~d & c), b ^ c ^ d, c ^ (b | ~d)][r];
      const g = [i, 5 * i + 1, 3 * i + 5, 7 * i][r] % 16;
      const k = Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32);
      [a, d, c, b] = [d, c, b, (b + rol((a + f + k + w[at + g]) | 0, turn[r * 4 + (i % 4)])) | 0];
    }
    s = [s[0] + a, s[1] + b, s[2] + c, s[3] + d].map((x) => x | 0);
  }
  return out(s, true);
}
const primes = [];
for (let n = 2; primes.length < 64; n++) if (primes.every((p) => n % p)) primes.push(n);
const part = (x) => ((x - Math.floor(x)) * 2 ** 32) | 0;
const K = primes.map((p) => part(Math.cbrt(p)));
function sha256(bytes) {
  const m = words(bytes, false);
  let s = primes.slice(0, 8).map((p) => part(Math.sqrt(p)));
  const ror = (x, n) => (x >>> n) | (x << (32 - n));
  for (let at = 0; at < m.length; at += 16) {
    const w = m.slice(at, at + 16);
    for (let i = 16; i < 64; i++) {
      const [x, y] = [w[i - 15], w[i - 2]];
      w[i] = (w[i - 16] + w[i - 7] + (ror(x, 7) ^ ror(x, 18) ^ (x >>> 3)) + (ror(y, 17) ^ ror(y, 19) ^ (y >>> 10))) | 0;
    }
    let [a, b, c, d, e, f, g, h] = s;
    for (let i = 0; i < 64; i++) {
      const t = (h + (ror(e, 6) ^ ror(e, 11) ^ ror(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
      const u = ((ror(a, 2) ^ ror(a, 13) ^ ror(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      [h, g, f, e, d, c, b, a] = [g, f, e, (d + t) | 0, c, b, a, (t + u) | 0];
    }
    s = [a, b, c, d, e, f, g, h].map((x, i) => (x + s[i]) | 0);
  }
  return out(s, false);
}
export function createHash(name) {
  const all = [];
  const text = new TextEncoder();
  const hash = {
    update(data) {
      for (const b of typeof data === 'string' ? text.encode(data) : data) all.push(b);
      return hash;
    },
    digest(as) {
      const bytes = ({ md5, sha256 }[name] ?? fail)(all);
      if (as === 'hex') return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
      return bytes;
    },
  };
  return hash;
}
export const timingSafeEqual = fail;
export const createPrivateKey = fail;
export const createCipheriv = fail;
export const publicEncrypt = fail;
export const randomBytes = fail;
export const sign = fail;
export const constants = {};
export const promises = {};
export class DatabaseSync {
  constructor() {
    fail();
  }
}
export class X509Certificate extends DatabaseSync {}
