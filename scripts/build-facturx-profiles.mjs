// Derives, from the official Factur-X 1.10 / ZUGFeRD 2.6 XSDs (bundled in the Mustang
// jar, extracted by `npm run rules`), which child elements each CII type allows in each
// profile. src/facturx-profiles.json is used to prune EN 16931 CII down to a profile.
//   node scripts/build-facturx-profiles.mjs
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { XMLParser } from 'fast-xml-parser';

const dir = join(import.meta.dirname, '..', 'vendor', 'facturx-1.10-xsd');
const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '', isArray: (n) => ['xs:complexType', 'xs:element'].includes(n) });
const out = {};
for (const profile of ['MINIMUM', 'BASIC-WL', 'BASIC', 'EN16931', 'EXTENDED']) {
  const types = {};
  for (const f of readdirSync(join(dir, profile)).filter((f) => !/QualifiedDataType|UnqualifiedDataType/.test(f))) {
    const schema = parser.parse(readFileSync(join(dir, profile, f), 'utf8'))['xs:schema'];
    const prefix = f.includes('Reusable') ? 'ram' : 'rsm';
    for (const ct of schema['xs:complexType'] ?? []) {
      const children = {};
      const seq = ct['xs:sequence'] ?? ct['xs:choice'] ?? {};
      const collect = (node) => {
        for (const e of node['xs:element'] ?? [])
          children[`${prefix === 'rsm' && e.type?.startsWith('ram:') ? 'rsm' : 'ram'}:${e.name}`] =
            e.type?.startsWith('ram:') || e.type?.startsWith('rsm:') ? e.type.split(':')[1] : null;
        for (const k of ['xs:sequence', 'xs:choice']) for (const sub of [node[k]].flat().filter(Boolean)) collect(sub);
      };
      collect(seq);
      types[ct.name] = children;
    }
    for (const e of schema['xs:element'] ?? []) if (prefix === 'rsm') types.$root = { name: `rsm:${e.name}`, type: e.type.split(':')[1] };
  }
  out[profile] = types;
}
writeFileSync(join(import.meta.dirname, '..', 'src', 'facturx-profiles.json'), JSON.stringify(out));
console.log(Object.fromEntries(Object.entries(out).map(([p, t]) => [p, Object.keys(t).length])));
