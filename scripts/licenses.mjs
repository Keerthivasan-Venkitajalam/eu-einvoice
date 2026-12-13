// The licence texts of the packages bundled into the server, as dist/licenses.txt. They allow reuse on
// the condition that their text comes along, and the bundle has no node_modules to carry it.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const read = (...path) =>
  readFileSync(join(ROOT, ...path), 'utf8')
    .replace(/\r\n/g, '\n')
    .trim();

export function writeLicenses(file) {
  const rule = '='.repeat(80);
  const parts = [`eu-einvoice is MIT licensed. Its server contains the packages below.\n\n${read('LICENSE')}`];
  const lock = JSON.parse(read('package-lock.json')).packages;
  for (const [path, info] of Object.entries(lock).sort(([a], [b]) => (a < b ? -1 : 1))) {
    if (!path || info.dev || !existsSync(join(ROOT, path))) continue;
    const manifest = JSON.parse(read(path, 'package.json'));
    const texts = readdirSync(join(ROOT, path))
      .filter((f) => /^(licen[cs]e|copying|notice)/i.test(f))
      .sort()
      .map((f) => read(path, f));
    const author = typeof manifest.author === 'string' ? manifest.author : manifest.author?.name;
    const text = texts.join('\n\n') || `Copyright ${author ?? `the ${manifest.name} authors`}. Licensed under ${manifest.license ?? info.license}.`;
    parts.push(`${manifest.name}@${manifest.version} (${manifest.license ?? info.license})\n\n${text}`);
  }
  writeFileSync(file, `${parts.join(`\n\n${rule}\n`)}\n`);
  return parts.length - 1;
}
