// Bundles the server into one ES module with no runtime dependencies:
// dist/server.mjs runs with plain `node` (22.5+ for node:sqlite).
import { build } from 'esbuild';
import { writeLicenses } from './licenses.mjs';

await build({
  entryPoints: ['src/server.ts'],
  outfile: 'dist/server.mjs',
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  sourcemap: true,
  legalComments: 'linked',
  // Some bundled CommonJS code calls require(); give the ESM bundle one.
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
  logLevel: 'info',
});
console.log(`dist/licenses.txt: ${writeLicenses('dist/licenses.txt')} packages`);
