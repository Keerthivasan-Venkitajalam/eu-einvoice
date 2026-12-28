import { describe, expect, it } from 'vitest';
import { parseUbl } from '../src/parse';
import { toUbl } from '../src/ubl';
import { cenSchematron, PEPPOL_RELEASES, peppolSchematron, ublXsd } from './conformance';
import { ALL_VALID, domestic } from './fixtures';
import { normalised } from './normalise';

// Checks generated documents with the official artefacts: the OASIS UBL 2.1
// XSD and the CEN EN 16931 Schematron (fetched by `npm run rules`).

describe.each(Object.entries(ALL_VALID))('%s', (_name, invoice) => {
  const { xml } = toUbl(invoice);
  const credit = invoice.type === 'credit-note';

  it('is valid against the UBL 2.1 schema', async () => {
    expect(await ublXsd(xml, credit)).toEqual([]);
  });

  it('passes the CEN EN 16931 Schematron with no fatal errors', () => {
    const failures = cenSchematron(xml);
    expect(failures.filter((f) => f.flag === 'fatal')).toEqual([]);
  });

  it.each(PEPPOL_RELEASES)('passes the official Peppol BIS Billing %s Schematron', (release) => {
    expect(peppolSchematron(xml, release).filter((f) => f.flag === 'fatal')).toEqual([]);
  });

  it('round-trips through the UBL parser', () => {
    const parsed = parseUbl(xml).invoice;
    expect(parsed).toEqual(normalised(invoice));
  });
});

describe('the conformance harness itself', () => {
  it('catches a tampered total (BR-CO-16)', () => {
    const { xml } = toUbl(domestic);
    const tampered = xml.replace(/<cbc:PayableAmount currencyID="EUR">[^<]+</, '<cbc:PayableAmount currencyID="EUR">1.00<');
    expect(cenSchematron(tampered).map((f) => f.id)).toContain('BR-CO-16');
  });

  it('catches Peppol rule violations (R003 buyer reference, R007 profile id)', () => {
    const { xml } = toUbl(domestic);
    const broken = xml
      .replace(/\s*<cbc:BuyerReference>[^<]*<\/cbc:BuyerReference>/, '')
      .replace(/\s*<cac:OrderReference>[\s\S]*?<\/cac:OrderReference>/, '')
      .replace('urn:fdc:peppol.eu:2017:poacc:billing:01:1.0', 'urn:wrong:profile');
    expect(
      peppolSchematron(broken)
        .map((f) => f.id)
        .sort(),
    ).toEqual(['PEPPOL-EN16931-R003', 'PEPPOL-EN16931-R007']);
  });

  it('catches elements out of order', async () => {
    const { xml } = toUbl(domestic);
    const swapped = xml.replace(/(\s*<cbc:IssueDate>[^<]+<\/cbc:IssueDate>)(\s*<cbc:ID>[^<]+<\/cbc:ID>)?/, '$1');
    const moved = swapped.replace('<cbc:ID>INV-2026-0042</cbc:ID>', '').replace('</cbc:IssueDate>', '</cbc:IssueDate>\n  <cbc:ID>INV-2026-0042</cbc:ID>');
    expect((await ublXsd(moved)).length).toBeGreaterThan(0);
  });
});
