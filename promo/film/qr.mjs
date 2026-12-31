// node promo/film/qr.mjs <picture> …   Scans the code on Poland's poster and compares it with the link the engine made.
import jsQR from 'jsqr'; import { execFileSync } from 'node:child_process'; import { readFileSync } from 'node:fs';
const want = JSON.parse(readFileSync('promo/film/data/invoices.json', 'utf8')).PL.qr.url;
for (const f of process.argv.slice(2)) for (const vf of ['format=gray', 'format=gray,gblur=2', 'crop=iw*0.9:iw*0.95:iw*0.05:ih*0.08,format=gray,gblur=2,scale=600:-2', 'crop=iw*0.9:iw*0.95:iw*0.05:ih*0.08,format=gray,gblur=3,scale=450:-2,eq=contrast=3']) {
  const pgm = execFileSync('ffmpeg', ['-loglevel', 'error', '-i', f, '-vf', vf + ',format=rgb24', '-frames:v', '1', '-f', 'image2pipe', '-c:v', 'ppm', '-'], { maxBuffer: 1e8 }), [, w, h] = /^P6\s+(\d+)\s+(\d+)\s+255\s/.exec(pgm.subarray(0, 40).toString('latin1')), px = pgm.subarray(pgm.length - w * h * 3), a = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) a.set([px[i * 3], px[i * 3 + 1], px[i * 3 + 2], 255], i * 4); const r = jsQR(a, +w, +h); console.log(f, vf.slice(0, 30), r ? (r.data === want ? 'scans, same link' : 'scans: ' + r.data) : 'does not scan'); }
