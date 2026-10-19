import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { XMLParser } from 'fast-xml-parser';
import SaxonJS from 'saxon-js';
import { validateXML } from 'xmllint-wasm';

const VENDOR = join(import.meta.dirname, '..', 'vendor');
const SEF = join(VENDOR, 'en16931-ubl.sef.json');
const PEPPOL_SEF = join(VENDOR, 'peppol-ubl.sef.json');
const svrl = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '',
  removeNSPrefix: true,
  isArray: (n) => n === 'failed-assert' || n === 'successful-report',
});

export interface Assertion {
  id: string;
  flag: string;
  text: string;
}

/** Runs the official CEN EN 16931 UBL Schematron; returns failed assertions. */
export function cenSchematron(xml: string): Assertion[] {
  const out = SaxonJS.transform({ stylesheetFileName: SEF, sourceText: xml, destination: 'serialized' }, 'sync').principalResult as string;
  const report = svrl.parse(out)['schematron-output'] ?? {};
  return [...(report['failed-assert'] ?? []), ...[report['successful-report'] ?? []].flat()].map((f: any) => ({
    id: f.id,
    flag: f.flag,
    text: String(f.text ?? '').trim(),
  }));
}

/** Runs the official Peppol BIS Billing 3.0 Schematron (compiled with SchXslt); returns failed assertions. */
export function peppolSchematron(xml: string): Assertion[] {
  const out = SaxonJS.transform({ stylesheetFileName: PEPPOL_SEF, sourceText: xml, destination: 'serialized' }, 'sync').principalResult as string;
  return fired(out);
}

/** Rules that fired in an SVRL report: failed asserts and successful reports (Schematron <report>). */
function fired(svrlText: string): Assertion[] {
  return [...svrlText.matchAll(/<svrl:(failed-assert|successful-report)\b([^>]*)>([\s\S]*?)<\/svrl:\1>/g)].map((m) => ({
    id: /\bid="([^"]+)"/.exec(m[2])?.[1] ?? '',
    flag: /\bflag="([^"]+)"/.exec(m[2])?.[1] ?? '',
    text: m[3].replace(/<[^>]+>/g, '').trim(),
  }));
}

const xsdDir = join(VENDOR, 'ubl-2.1-xsd');
const preload = ['common', 'maindoc'].flatMap((d) =>
  readdirSync(join(xsdDir, d)).map((f) => ({ fileName: `${d}/${f}`, contents: readFileSync(join(xsdDir, d, f), 'utf8') })),
);

/** Validates against the OASIS UBL 2.1 XSD; returns error messages. */
export async function ublXsd(xml: string, credit: boolean | 'application-response' = false): Promise<string[]> {
  const main =
    credit === 'application-response' ? 'maindoc/UBL-ApplicationResponse-2.1.xsd' : credit ? 'maindoc/UBL-CreditNote-2.1.xsd' : 'maindoc/UBL-Invoice-2.1.xsd';
  const result = await validateXML({
    xml: [{ fileName: 'doc.xml', contents: xml }],
    schema: [preload.find((p) => p.fileName === main)!],
    preload: preload.filter((p) => p.fileName !== main),
  });
  return result.errors.map((e) => e.message);
}

/** Runs a compiled Schematron (SEF) from vendor/ and returns failed assertions. */
export function schematron(sefName: string, xml: string): Assertion[] {
  const out = SaxonJS.transform({ stylesheetFileName: join(VENDOR, sefName), sourceText: xml, destination: 'serialized' }, 'sync').principalResult as string;
  return fired(out);
}

const ciiDir = join(VENDOR, 'cii-d16b-xsd');
const ciiFiles = readdirSync(ciiDir).map((f) => ({ fileName: f, contents: readFileSync(join(ciiDir, f), 'utf8') }));

/** Validates against the UN/CEFACT CII D16B XSD; returns error messages. */
export async function ciiXsd(xml: string): Promise<string[]> {
  const main = 'CrossIndustryInvoice_100pD16B.xsd';
  const result = await validateXML({
    xml: [{ fileName: 'doc.xml', contents: xml }],
    schema: [ciiFiles.find((f) => f.fileName === main)!],
    preload: ciiFiles.filter((f) => f.fileName !== main),
  });
  return result.errors.map((e) => e.message);
}

/** Validates against one Factur-X profile's XSD (from the Mustang jar, extracted by `npm run rules`). */
export async function facturxXsd(xml: string, profile: string): Promise<string[]> {
  const dir = join(VENDOR, 'facturx-xsd', profile);
  const files = readdirSync(dir).map((f) => ({ fileName: f, contents: readFileSync(join(dir, f), 'utf8') }));
  const main = files.find((f) => /^FACTUR-X_[A-Z0-9]+\.xsd$/.test(f.fileName))!;
  const result = await validateXML({ xml: [{ fileName: 'doc.xml', contents: xml }], schema: [main], preload: files.filter((f) => f !== main) });
  return result.errors.map((e) => e.message);
}

const ksefDir = join(VENDOR, 'ksef');
// FA(3) imports its base types by URL; serve the local copies (from the official repo) under that name.
const ksefFiles = [...readdirSync(join(ksefDir, 'bazowe')).map((f) => ({ fileName: f, contents: readFileSync(join(ksefDir, 'bazowe', f), 'utf8') }))];

/** Validates against the official KSeF FA(3) schema (CIRFMF/ksef-docs, MIT). */
export async function fa3Xsd(xml: string): Promise<string[]> {
  const main = readFileSync(join(ksefDir, 'schemat_FA(3)_v1-0E.xsd'), 'utf8').replace(/schemaLocation="http[^"]*\/([^"/]+\.xsd)"/g, 'schemaLocation="$1"');
  const result = await validateXML({ xml: [{ fileName: 'fa3.xml', contents: xml }], schema: [{ fileName: 'FA3.xsd', contents: main }], preload: ksefFiles });
  return result.errors.map((e) => e.message);
}
