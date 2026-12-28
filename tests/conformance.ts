import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { XMLParser } from 'fast-xml-parser';
import SaxonJS from 'saxon-js';
import { validateXML } from 'xmllint-wasm';

export const VENDOR = join(import.meta.dirname, '..', 'vendor');
const SEF = join(VENDOR, 'en16931-ubl.sef.json');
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

/** Peppol BIS Billing releases: 3.0.22 is in force, 3.1.0 is mandatory from 22 February 2027. */
export const PEPPOL_RELEASES = ['3.0.22', '3.1.0'] as const;

/** Runs the official Peppol BIS Billing Schematron (compiled with SchXslt); returns failed assertions. */
export const peppolSchematron = (xml: string, release: (typeof PEPPOL_RELEASES)[number] = '3.1.0'): Assertion[] =>
  schematron(`peppol-ubl-${release}.sef.json`, xml);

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
  const dir = join(VENDOR, 'facturx-1.10-xsd', profile);
  const files = readdirSync(dir).map((f) => ({ fileName: f, contents: readFileSync(join(dir, f), 'utf8') }));
  const main = files.find((f) => /^FACTUR-X_[A-Z0-9]+\.xsd$/i.test(f.fileName))!;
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

/** Croatia: the validator of 21 December 2026 applies from 1 January 2027, the one of 13 March 2026 before. */
export const croatianSchematron = (xml: string, issueDate: string): Assertion[] =>
  schematron(`hr-cius-${issueDate < '2027-01-01' ? '2026-03-13' : '2026-12-21'}.sef.json`, xml);

const hrExtension = {
  fileName: 'HRExtensionAggregateComponents-1.xsd',
  contents: readFileSync(join(VENDOR, 'hr', 'xsd', 'HRExtensionAggregateComponents-1.xsd'), 'utf8'),
};

/** Validates the HRFISK20Data block, which UBL's own schema lets through unread, against the Croatian schema. */
export async function croatianExtensionXsd(xml: string): Promise<string[]> {
  const block = /<hrextac:HRFISK20Data>[\s\S]*<\/hrextac:HRFISK20Data>/.exec(xml)?.[0];
  if (!block) return [];
  const doc = block.replace(
    '>',
    ' xmlns:hrextac="urn:mfin.gov.hr:schema:xsd:HRExtensionAggregateComponents-1" xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">',
  );
  const common = preload.filter((p) => p.fileName.startsWith('common/')).map((p) => ({ ...p, fileName: p.fileName.slice('common/'.length) }));
  const result = await validateXML({ xml: [{ fileName: 'hr.xml', contents: doc }], schema: [hrExtension], preload: common });
  return result.errors.map((e) => e.message);
}
