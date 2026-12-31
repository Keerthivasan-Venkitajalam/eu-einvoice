// Builds dist/studio-demo.html: Invoice Studio with the engine compiled into the
// page. One file, no server, no network requests; host it anywhere or open it
// from disk. The fonts of the PDF are inside it, which is most of its size.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { build } from 'esbuild';

const browserOnly = {
  name: 'browser-only',
  setup(b) {
    b.onResolve({ filter: /^node:/ }, () => ({ path: join(import.meta.dirname, 'browser-node.mjs') }));
    // The pages belong to the server.
    b.onResolve({ filter: /^\.\/(docs|studio|openapi)$/ }, (a) => ({ path: a.path, namespace: 'server-only' }));
    b.onLoad({ filter: /.*/, namespace: 'server-only' }, () => ({ contents: `export const DOCS_HTML = '', STUDIO_HTML = '', OPENAPI = {};` }));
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
  loader: { '.ttf': 'binary', '.icc': 'binary' },
  define: { 'process.env.ASSETS_DIR': '""' },
  logOverride: { 'empty-import-meta': 'silent' },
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
