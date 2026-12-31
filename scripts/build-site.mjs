// Builds dist/site: the page in site/ with the Studio at studio/. This is what GitHub Pages shows.
// The page itself is plain HTML, CSS and one small script; run `npm run build:demo` first.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

const film = 'promo/film';
const out = 'dist/site';
rmSync(out, { recursive: true, force: true });
cpSync('site', out, { recursive: true });
mkdirSync(`${out}/studio`);
mkdirSync(`${out}/fonts`);
mkdirSync(`${out}/files`);
for (const f of ['limelight-latin', 'limelight-latin-ext', 'dm-mono-latin']) cpSync(`${film}/fonts/${f}-400-normal.woff2`, `${out}/fonts/${f}.woff2`);
for (const f of ['jost-latin', 'jost-latin-ext']) cpSync(`${film}/fonts/${f}-wght-normal.woff2`, `${out}/fonts/${f}.woff2`);
// The invoices of the film, as the engine wrote them.
for (const [from, to] of [
  ['DE.xml', 'germany-xrechnung.xml'],
  ['FR.xml', 'france-factur-x.xml'],
  ['HR.xml', 'croatia-eracun.xml'],
  ['RO.xml', 'romania-e-factura.xml'],
  ['PL.xml', 'poland-ksef-fa3.xml'],
  ['BE.xml', 'belgium-peppol.xml'],
  ['touched.xml', 'wrong-by-18-euros.xml'],
])
  cpSync(`${film}/data/${from}`, `${out}/files/${to}`);
cpSync(`${film}/eu-einvoice-web.mp4`, `${out}/eu-einvoice.mp4`);
for (const f of ['eu-einvoice.vtt', 'poster.jpg']) cpSync(`${film}/${f}`, `${out}/${f}`);

const studio = readFileSync('dist/studio-demo.html', 'utf8');
const nav = '<div class="sentbox"';
if (!studio.includes(nav)) throw new Error('unexpected layout in studio.ts');
const home = '<p style="margin:0 10px 14px"><a href="../">About this page</a></p>';
writeFileSync(`${out}/studio/index.html`, studio.replace('<title>Invoice Studio demo</title>', '<title>Invoice Studio</title>').replace(nav, home + nav));
writeFileSync(`${out}/.nojekyll`, '');
console.log(out);
