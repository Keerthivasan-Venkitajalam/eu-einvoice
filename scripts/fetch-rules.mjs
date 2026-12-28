// Downloads the official CEN EN 16931 UBL validation artefacts (compiled
// Schematron XSLT) and compiles them for SaxonJS. Used by the conformance tests.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { unzipSync } from 'fflate';

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

/** `fetch`, tried again when a server is busy: the files come from eight of them. */
async function get(url, { tries = 4, patience = 300_000 } = {}) {
  for (let attempt = 1; ; attempt++) {
    const last = attempt === tries;
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(patience) });
      if (res.ok || last || (res.status < 500 && res.status !== 429)) return res;
      console.log(`${url}: HTTP ${res.status}, trying again`);
    } catch (e) {
      if (last) throw e;
      console.log(`${url}: ${e.cause?.code ?? e.name}, trying again`);
    }
    await new Promise((next) => setTimeout(next, 3000 * attempt));
  }
}

const VERSION = '1.3.17';
const dir = join(import.meta.dirname, '..', 'vendor', `en16931-ubl-${VERSION}`);
const zip = `${dir}.zip`;
mkdirSync(dir, { recursive: true });
if (!existsSync(zip)) {
  const url = `https://github.com/ConnectingEurope/eInvoicing-EN16931/releases/download/validation-${VERSION}/en16931-ubl-${VERSION}.zip`;
  const res = await get(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  writeFileSync(zip, new Uint8Array(await res.arrayBuffer()));
}
for (const [name, bytes] of Object.entries(unzipSync(readFileSync(zip)))) {
  if (name.endsWith('/')) continue;
  mkdirSync(dirname(join(dir, name)), { recursive: true });
  writeFileSync(join(dir, name), bytes);
}
console.log('extracted to', dir);

// OASIS UBL 2.1 XSD schemas, for element order and data type checks.
const XSD_BASE = 'https://docs.oasis-open.org/ubl/os-UBL-2.1/xsd/';
const XSDS = [
  'maindoc/UBL-Invoice-2.1.xsd',
  'maindoc/UBL-CreditNote-2.1.xsd',
  'maindoc/UBL-ApplicationResponse-2.1.xsd',
  ...[
    'CCTS_CCT_SchemaModule-2.1',
    'UBL-CommonAggregateComponents-2.1',
    'UBL-CommonBasicComponents-2.1',
    'UBL-CommonExtensionComponents-2.1',
    'UBL-CommonSignatureComponents-2.1',
    'UBL-CoreComponentParameters-2.1',
    'UBL-ExtensionContentDataType-2.1',
    'UBL-QualifiedDataTypes-2.1',
    'UBL-SignatureAggregateComponents-2.1',
    'UBL-SignatureBasicComponents-2.1',
    'UBL-UnqualifiedDataTypes-2.1',
    'UBL-XAdESv132-2.1',
    'UBL-XAdESv141-2.1',
    'UBL-xmldsig-core-schema-2.1',
  ].map((n) => `common/${n}.xsd`),
];
const xsdDir = join(import.meta.dirname, '..', 'vendor', 'ubl-2.1-xsd');
for (const rel of XSDS) {
  const dest = join(xsdDir, rel);
  if (existsSync(dest)) continue;
  mkdirSync(dirname(dest), { recursive: true });
  const res = await get(XSD_BASE + rel);
  if (!res.ok) throw new Error(`${rel}: HTTP ${res.status}`);
  writeFileSync(dest, new Uint8Array(await res.arrayBuffer()));
}
console.log('UBL 2.1 schemas in', xsdDir);

// Compile the CEN XSLT for SaxonJS (takes a few seconds).
const sef = join(import.meta.dirname, '..', 'vendor', 'en16931-ubl.sef.json');
if (!existsSync(sef)) {
  const xslt3 = join(import.meta.dirname, '..', 'node_modules', 'xslt3', 'xslt3.js');
  execFileSync(process.execPath, [xslt3, `-xsl:${join(dir, 'xslt', 'EN16931-UBL-validation.xslt')}`, `-export:${sef}`, '-nogo'], { stdio: 'inherit' });
}
console.log('Schematron ready:', sef);

// SchXslt compiles Schematron source to XSLT (from Maven Central, checksum verified).
const SCHXSLT = '1.10.1';
const schxsltJar = join(import.meta.dirname, '..', 'vendor', 'schxslt', `schxslt-${SCHXSLT}.jar`);
const pipeline = join(dirname(schxsltJar), 'xslt', '2.0', 'pipeline-for-svrl.xsl');
if (!existsSync(pipeline)) {
  const base = `https://repo1.maven.org/maven2/name/dmaus/schxslt/schxslt/${SCHXSLT}/schxslt-${SCHXSLT}.jar`;
  if (!existsSync(schxsltJar)) {
    mkdirSync(dirname(schxsltJar), { recursive: true });
    const jar = new Uint8Array(await (await get(base)).arrayBuffer());
    const expected = (await (await get(`${base}.sha1`)).text()).trim().split(/\s/)[0];
    const actual = createHash('sha1').update(jar).digest('hex');
    if (actual !== expected) throw new Error(`SchXslt checksum mismatch: ${actual} != ${expected}`);
    writeFileSync(schxsltJar, jar);
  }
  for (const [name, bytes] of Object.entries(unzipSync(readFileSync(schxsltJar)))) {
    if (!name.endsWith('.xsl')) continue;
    const dest = join(dirname(schxsltJar), name);
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, bytes);
  }
}
const xslt3Path = join(import.meta.dirname, '..', 'node_modules', 'xslt3', 'xslt3.js');
/** Schematron source → XSLT (SchXslt) → SaxonJS export. */
function compile(sch, compiled, sef) {
  execFileSync(process.execPath, [xslt3Path, `-xsl:${pipeline}`, `-s:${sch}`, `-o:${compiled}`], { stdio: 'inherit' });
  execFileSync(process.execPath, [xslt3Path, `-xsl:${compiled}`, `-export:${sef}`, '-nogo'], { stdio: 'inherit' });
}

// Peppol BIS Billing 3.0 rules (PEPPOL-EN16931-R…), published as Schematron source. Two releases:
// 3.0.22 (May 2026 with the October hotfix) is the one in force, 3.1.0 (November 2026) is
// mandatory from 22 February 2027 and may be used before.
const PEPPOL = {
  '3.0.22': 'f637444fab75a6da7e5004f94a6de8e71383ef5658dafe6c68925103b17ea148',
  '3.1.0': '6436303f7a2c1a4bf5eddd5c89fb0c60e2d563cd725f2ab12b2fd5ad98680ad6',
};
const PEPPOL_REPO = 'https://raw.githubusercontent.com/OpenPEPPOL/peppol-bis-invoice-3';
for (const [release, digest] of Object.entries(PEPPOL)) {
  const dir = join(import.meta.dirname, '..', 'vendor', `peppol-${release}`);
  const sef = join(import.meta.dirname, '..', 'vendor', `peppol-ubl-${release}.sef.json`);
  if (!existsSync(sef)) {
    const res = await get(`${PEPPOL_REPO}/${release}/rules/sch/PEPPOL-EN16931-UBL.sch`);
    if (!res.ok) throw new Error(`Peppol Schematron ${release}: HTTP ${res.status}`);
    const source = new Uint8Array(await res.arrayBuffer());
    if (sha256(source) !== digest) throw new Error(`Peppol Schematron ${release}: checksum mismatch ${sha256(source)}`);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'PEPPOL-EN16931-UBL.sch'), source);
    compile(join(dir, 'PEPPOL-EN16931-UBL.sch'), join(dir, 'PEPPOL-EN16931-UBL.xsl'), sef);
  }
  console.log('Peppol rules ready:', sef);
}
// OpenPeppol's own example invoices, to check documents from other systems.
const peppolExamples = join(import.meta.dirname, '..', 'vendor', 'peppol-3.1.0', 'examples');
mkdirSync(peppolExamples, { recursive: true });
for (const name of [
  'Allowance-example',
  'Vat-category-S',
  'base-creditnote-correction',
  'base-example',
  'base-negative-inv-correction',
  'sales-order-example',
  'vat-category-E',
  'vat-category-O',
  'vat-category-Z',
]) {
  const dest = join(peppolExamples, `${name}.xml`);
  if (existsSync(dest)) continue;
  const res = await get(`${PEPPOL_REPO}/3.1.0/rules/examples/${name}.xml`);
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
  writeFileSync(dest, new Uint8Array(await res.arrayBuffer()));
}

// ---------- CII syntax, XRechnung, Factur-X ----------

// CEN EN 16931 rules for the UN/CEFACT CII syntax (same release as the UBL ones).
const ciiDir = join(import.meta.dirname, '..', 'vendor', `en16931-cii-${VERSION}`);
const ciiZip = `${ciiDir}.zip`;
if (!existsSync(ciiZip)) {
  const url = `https://github.com/ConnectingEurope/eInvoicing-EN16931/releases/download/validation-${VERSION}/en16931-cii-${VERSION}.zip`;
  const res = await get(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  writeFileSync(ciiZip, new Uint8Array(await res.arrayBuffer()));
}
for (const [name, bytes] of Object.entries(unzipSync(readFileSync(ciiZip)))) {
  if (name.endsWith('/')) continue;
  mkdirSync(dirname(join(ciiDir, name)), { recursive: true });
  writeFileSync(join(ciiDir, name), bytes);
}
const ciiSef = join(import.meta.dirname, '..', 'vendor', 'en16931-cii.sef.json');
if (!existsSync(ciiSef)) {
  execFileSync(process.execPath, [xslt3Path, `-xsl:${join(ciiDir, 'xslt', 'EN16931-CII-validation.xslt')}`, `-export:${ciiSef}`, '-nogo'], {
    stdio: 'inherit',
  });
}
console.log('CEN CII rules ready:', ciiSef);

// UN/CEFACT CII D16B schema (the uncoupled variant used by EN 16931), from the CEN repository.
const CII_XSD_BASE =
  'https://raw.githubusercontent.com/ConnectingEurope/eInvoicing-EN16931/master/cii/schema/D16B%20SCRDM%20(Subset)/uncoupled%20clm/CII/uncefact/data/standard/';
const ciiXsdDir = join(import.meta.dirname, '..', 'vendor', 'cii-d16b-xsd');
mkdirSync(ciiXsdDir, { recursive: true });
for (const n of [
  'CrossIndustryInvoice_100pD16B',
  'CrossIndustryInvoice_QualifiedDataType_100pD16B',
  'CrossIndustryInvoice_ReusableAggregateBusinessInformationEntity_100pD16B',
  'CrossIndustryInvoice_UnqualifiedDataType_100pD16B',
]) {
  const dest = join(ciiXsdDir, `${n}.xsd`);
  if (existsSync(dest)) continue;
  const res = await get(`${CII_XSD_BASE}${n}.xsd`);
  if (!res.ok) throw new Error(`${n}.xsd: HTTP ${res.status}`);
  writeFileSync(dest, new Uint8Array(await res.arrayBuffer()));
}
console.log('CII D16B schemas in', ciiXsdDir);

// KoSIT XRechnung 3.0 rules (BR-DE-…), UBL and CII, compiled XSLT from the official release.
const KOSIT = '2.6.0';
const kositDir = join(import.meta.dirname, '..', 'vendor', `xrechnung-schematron-${KOSIT}`);
const kositZip = `${kositDir}.zip`;
if (!existsSync(kositZip)) {
  const url = `https://github.com/itplr-kosit/xrechnung-schematron/releases/download/v${KOSIT}/xrechnung-3.0.2-schematron-${KOSIT}.zip`;
  const res = await get(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  writeFileSync(kositZip, new Uint8Array(await res.arrayBuffer()));
}
for (const [name, bytes] of Object.entries(unzipSync(readFileSync(kositZip)))) {
  if (name.endsWith('/')) continue;
  mkdirSync(dirname(join(kositDir, name)), { recursive: true });
  writeFileSync(join(kositDir, name), bytes);
}
for (const syntax of ['ubl', 'cii']) {
  const sef = join(import.meta.dirname, '..', 'vendor', `xrechnung-${syntax}.sef.json`);
  if (existsSync(sef)) continue;
  execFileSync(
    process.execPath,
    [xslt3Path, `-xsl:${join(kositDir, 'schematron', syntax, `XRechnung-${syntax.toUpperCase()}-validation.xsl`)}`, `-export:${sef}`, '-nogo'],
    { stdio: 'inherit' },
  );
}
console.log('XRechnung rules ready');

// Mustang (Java), the reference ZUGFeRD/Factur-X validator: PDF/A-3 (veraPDF) plus the
// embedded XML. Optional: the Factur-X tests use it when Java is available.
const MUSTANG = '2.27.0';
const MUSTANG_SHA256 = '731ec37f62048202ca28b0d05c4e66ec96363acd547ae0c39fec1d979a83bb70';
const mustangJar = join(import.meta.dirname, '..', 'vendor', `Mustang-CLI-${MUSTANG}.jar`);
if (!existsSync(mustangJar) && !process.argv.includes('--no-mustang')) {
  const url = `https://github.com/ZUGFeRD/mustangproject/releases/download/core-${MUSTANG}/Mustang-CLI-${MUSTANG}.jar`;
  const res = await get(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const jar = new Uint8Array(await res.arrayBuffer());
  if (sha256(jar) !== MUSTANG_SHA256) throw new Error(`Mustang ${MUSTANG}: checksum mismatch ${sha256(jar)}`);
  writeFileSync(mustangJar, jar);
  console.log('Mustang validator in', mustangJar);
}

// The Factur-X 1.10 / ZUGFeRD 2.6 profile XSDs ship inside Mustang; extract them for the
// per-profile schema tests and for scripts/build-facturx-profiles.mjs.
if (existsSync(mustangJar)) {
  for (const [name, bytes] of Object.entries(
    unzipSync(readFileSync(mustangJar), { filter: (f) => f.name.startsWith('schema/ZF_260/') && f.name.endsWith('.xsd') }),
  )) {
    const dest = join(import.meta.dirname, '..', 'vendor', 'facturx-1.10-xsd', name.slice('schema/ZF_260/'.length));
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, bytes);
  }
  console.log('Factur-X profile XSDs in vendor/facturx-1.10-xsd');
}

// Romania: ANAF's CIUS-RO Schematron 1.0.9 (EUPL 1.2), compiled with SchXslt like the Peppol rules.
// mfinante.gov.ro refuses some networks, so the Internet Archive's copy of the same file is the
// fallback; the SHA-256 pins the exact official package either way.
const RO = { file: 'ro16931-ubl-1.0.9.zip', sha256: '818e7dd77e429f5dbde7c60b43dddbdf1a9a82a1773c359caa80a36ef89ea7f2' };
const roDir = join(import.meta.dirname, '..', 'vendor', 'ro');
const roZip = join(roDir, RO.file);
const roSef = join(import.meta.dirname, '..', 'vendor', 'cius-ro.sef.json');
if (!existsSync(roSef)) {
  mkdirSync(roDir, { recursive: true });
  if (!existsSync(roZip)) {
    for (const url of [
      `https://mfinante.gov.ro/static/10/eFactura/${RO.file}`,
      `http://web.archive.org/web/20250412081755id_/https://mfinante.gov.ro/static/10/eFactura/${RO.file}`,
    ]) {
      try {
        const res = await get(url, { tries: 2, patience: 60_000 });
        if (res.ok) {
          writeFileSync(roZip, new Uint8Array(await res.arrayBuffer()));
          break;
        }
      } catch {
        // try the next source
      }
    }
  }
  const digest = sha256(readFileSync(roZip));
  if (digest !== RO.sha256) throw new Error(`CIUS-RO package checksum mismatch: ${digest}`);
  for (const [name, bytes] of Object.entries(unzipSync(readFileSync(roZip)))) {
    if (name.endsWith('/')) continue;
    mkdirSync(dirname(join(roDir, name)), { recursive: true });
    writeFileSync(join(roDir, name), bytes);
  }
  const sch = join(roDir, 'ro16931-ubl-1.0.9', 'EN16931-CIUS_RO-UBL-validation.sch');
  const compiled = join(roDir, 'cius-ro.xsl');
  // SaxonJS fails inside the SchXslt pipeline on this package (an internal regular
  // expression), so this step runs on Java Saxon HE 12, which Mustang bundles.
  execFileSync('java', ['-cp', mustangJar, 'net.sf.saxon.Transform', `-xsl:${pipeline}`, `-s:${sch}`, `-o:${compiled}`], { stdio: 'inherit' });
  execFileSync(process.execPath, [xslt3Path, `-xsl:${compiled}`, `-export:${roSef}`, '-nogo'], { stdio: 'inherit' });
}
console.log('CIUS-RO rules ready:', roSef);

// Peppol Invoice Response 3.1 (T111): the Schematron and the official examples, from the
// Peppol BIS post-award release (docs.peppol.eu/poacc/upgrade-3), SHA-256 pinned.
const IR = {
  schematron: {
    url: 'https://docs.peppol.eu/poacc/upgrade-3/files/PEPPOLBIS-Upgrade-Schematron.zip',
    sha256: '10d8f2af8564acada635493335481d1e4a5aae42cfbf8b401569f47441bc1d48',
  },
  examples: {
    url: 'https://docs.peppol.eu/poacc/upgrade-3/files/PEPPOLBIS-Examples.zip',
    sha256: '50d5ece0d9b4be96cbf254f2e5558fb16380b44adcc91e360515e1b5b1093493',
  },
};
const irDir = join(import.meta.dirname, '..', 'vendor', 'peppol-ir');
const irSef = join(import.meta.dirname, '..', 'vendor', 'peppol-t111.sef.json');
async function pinned({ url, sha256: expected }) {
  const dest = join(irDir, url.split('/').pop());
  if (!existsSync(dest)) {
    const res = await get(url);
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
    writeFileSync(dest, new Uint8Array(await res.arrayBuffer()));
  }
  const digest = sha256(readFileSync(dest));
  if (digest !== expected) throw new Error(`${dest}: checksum mismatch ${digest}`);
  return unzipSync(readFileSync(dest));
}
if (!existsSync(irSef) || !existsSync(join(irDir, 'examples'))) {
  mkdirSync(join(irDir, 'examples'), { recursive: true });
  const sch = join(irDir, 'PEPPOLBIS-T111.sch');
  writeFileSync(sch, (await pinned(IR.schematron))['schematron/PEPPOLBIS-T111.sch']);
  for (const [name, bytes] of Object.entries(await pinned(IR.examples))) {
    const base = name.split('/').pop();
    if (base === 'InvoiceResponse_Example.xml' || base.startsWith('T111-')) writeFileSync(join(irDir, 'examples', base), bytes);
  }
  compile(sch, join(irDir, 'PEPPOLBIS-T111.xsl'), irSef);
}
console.log('Peppol Invoice Response rules ready:', irSef);

// Croatia: the Tax Administration's validator for eRačun (HR CIUS 2025 with extensions). The
// package of 21 December 2026 applies from 1 January 2027, the one of 13 March 2026 until then.
// The sources are kept in vendor/hr (see its README); only compiling is needed.
for (const release of ['2026-03-13', '2026-12-21']) {
  const dir = join(import.meta.dirname, '..', 'vendor', 'hr', `validator-${release}`);
  const sef = join(import.meta.dirname, '..', 'vendor', `hr-cius-${release}.sef.json`);
  if (!existsSync(sef)) compile(join(dir, 'HR-CIUS-EXT-EN16931-UBL.sch'), join(import.meta.dirname, '..', 'vendor', `hr-cius-${release}.xsl`), sef);
  console.log('Croatian rules ready:', sef);
}
