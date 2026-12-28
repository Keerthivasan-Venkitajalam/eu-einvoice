// Builds dist/studio-demo.html: Invoice Studio with the engine compiled into the
// page. One file, no server, no network requests; host it anywhere or open it
// from disk. Only Factur-X PDF generation is missing (it needs the server's fonts).
import { mkdirSync, writeFileSync } from 'node:fs';
import { build } from 'esbuild';

// Node built-ins the browser paths never call. Reaching one is a bug, so say which.
const stub = (name) => `const fail = () => { throw new Error('${name} is not available in the browser build'); };
export const timingSafeEqual = fail, createHash = fail, createPrivateKey = fail, createCipheriv = fail, publicEncrypt = fail, randomBytes = fail, sign = fail;
export const constants = {}, promises = {};
export class DatabaseSync { constructor() { fail(); } }
export class X509Certificate { constructor() { fail(); } }`;

const browserOnly = {
  name: 'browser-only',
  setup(b) {
    b.onResolve({ filter: /^node:/ }, (a) => ({ path: a.path, namespace: 'node-stub' }));
    b.onLoad({ filter: /.*/, namespace: 'node-stub' }, (a) => ({ contents: stub(a.path) }));
    // Pages and the PDF writer belong to the server.
    b.onResolve({ filter: /^\.\/(docs|studio|openapi|facturx)$/ }, (a) => ({ path: a.path, namespace: 'server-only' }));
    b.onLoad({ filter: /.*/, namespace: 'server-only' }, () => ({
      contents: `export const DOCS_HTML = '', STUDIO_HTML = '', OPENAPI = {};
export const toFacturX = () => { throw new Error('Factur-X PDFs need the server'); };`,
    }));
  },
};

const bundle = async (options) => (await build({ bundle: true, write: false, ...options })).outputFiles[0].text;

const engine = await bundle({
  entryPoints: ['src/demo.ts'],
  platform: 'browser',
  target: ['chrome111', 'firefox115', 'safari16.4'],
  format: 'iife',
  minify: true,
  plugins: [browserOnly],
});
const { STUDIO_HTML } = await import(
  `data:text/javascript;base64,${Buffer.from(await bundle({ entryPoints: ['src/studio.ts'], format: 'esm' })).toString('base64')}`
);

// The engine must install its fetch before the page's own script runs.
// data-demo tells the page that there is no server: sending is a rehearsal, and there is no key to enter.
const page = STUDIO_HTML.replace('<html lang="en">', '<html lang="en" data-demo>')
  .replace('<title>Invoice Studio</title>', '<title>Invoice Studio demo</title>')
  .replace('</head>', '<style>[data-server]{display:none!important}</style>\n</head>')
  .replace('<script>', () => `<script>${engine.replace(/<\/script/gi, '<\\/script')}</script>\n<script>`);
if (!page.includes('<html lang="en" data-demo>') || page.split('<script>').length !== 3) throw new Error('unexpected script layout in studio.ts');

mkdirSync('dist', { recursive: true });
writeFileSync('dist/studio-demo.html', page);
console.log(`dist/studio-demo.html  ${(page.length / 1024).toFixed(0)} kB`);
