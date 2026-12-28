// Generates src/codelists.json and src/kpd.json from the official artefacts that
// `npm run rules` puts in vendor/: the code lists inside the CEN and Peppol Schematrons
// and the Croatian product classification (KPD 2025, vendor/hr/kpd).
//   node scripts/build-codelists.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const read = (...p) => readFileSync(join(root, ...p), 'utf8');

const cen = read('vendor', 'en16931-ubl-1.3.17', 'schematron', 'codelist', 'EN16931-UBL-codes.sch');
/** The space-separated list inside the CEN assertion with this id. */
function cenList(id) {
  const assertion = [...cen.matchAll(/<assert[\s\S]*?>/g)].map((m) => m[0]).find((a) => a.includes(`id="${id}"`));
  const lists = [...assertion.matchAll(/contains\(\s*'([^']{4,})'/g)].map((m) => m[1].trim());
  return lists.sort((a, b) => b.length - a.length)[0];
}

const peppol = read('vendor', 'peppol-3.1.0', 'PEPPOL-EN16931-UBL.sch');
const peppolEas = /<let name="eaid"\s+value="tokenize\('([^']*)'/.exec(peppol)[1];

const lists = {
  currencies: cenList('BR-CL-04'),
  countries: cenList('BR-CL-14'),
  eas: cenList('BR-CL-25'),
  peppolEas,
  paymentMeans: cenList('BR-CL-16'),
  allowanceReasons: cenList('BR-CL-19'),
  chargeReasons: cenList('BR-CL-20'),
  vatex: cenList('BR-CL-22'),
  units: cenList('BR-CL-23'),
};
for (const [k, v] of Object.entries(lists)) lists[k] = v.replace(/\s+/g, ' ').trim();
writeFileSync(join(root, 'src', 'codelists.json'), `${JSON.stringify(lists, null, 1)}\n`);
console.log(Object.fromEntries(Object.entries(lists).map(([k, v]) => [k, v.split(' ').length])));

// KPD 2025: the list in force from 1 January 2027, plus what differs before that date.
const tsv = (name) =>
  new Map(
    read('vendor', 'hr', 'kpd', name)
      .trimEnd()
      .split('\n')
      .map((l) => l.split('\t')),
  );
const y2026 = tsv('kpd-2026.tsv');
const y2027 = tsv('kpd-2027.tsv');
const kpd = {
  current: [...y2027].map(([code, name]) => `${code}\t${name}`).join('\n'),
  removed: Object.fromEntries([...y2026].filter(([code]) => !y2027.has(code))),
  added: [...y2027.keys()].filter((code) => !y2026.has(code)),
};
writeFileSync(join(root, 'src', 'kpd.json'), `${JSON.stringify(kpd)}\n`);
console.log({ kpd2026: y2026.size, kpd2027: y2027.size, removed: Object.keys(kpd.removed).length, added: kpd.added.length });
