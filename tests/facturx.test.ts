import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { toCii } from '../src/cii';
import { toFacturX } from '../src/facturx';
import { extractInvoiceXml, parseAny, parseCii } from '../src/parse-cii';
import { parseUbl } from '../src/parse';
import { ALL_VALID, domestic, facturx, xrechnung } from './fixtures';
import { normalised } from './normalise';

describe.each(Object.entries({ ...ALL_VALID, xrechnung }))('CII round trip: %s', (_name, invoice) => {
  it('parses back to the same invoice', () => {
    const inv = { ...invoice, profile: invoice.profile ?? 'en16931' } as const;
    expect(parseCii(toCii(inv).xml).invoice).toEqual(normalised(inv));
  });
});

describe('Factur-X', () => {
  it('is a PDF/A-3 with the CII attached as factur-x.xml', async () => {
    const { pdf, xml } = await toFacturX(facturx, { now: new Date('2026-10-14T10:00:00Z') });
    const head = new TextDecoder('latin1').decode(pdf.subarray(0, 4000));
    expect(head.startsWith('%PDF-1.7')).toBe(true);
    const all = new TextDecoder('latin1').decode(pdf);
    for (const marker of [
      '/AFRelationship /Data',
      '/OutputIntents',
      '/GTS_PDFA1',
      '<pdfaid:part>3</pdfaid:part>',
      '<fx:ConformanceLevel>EN 16931</fx:ConformanceLevel>',
      '/ID [',
    ])
      expect(all).toContain(marker);
    expect((await extractInvoiceXml(pdf)).xml).toBe(xml);
  });

  it('is read back by the inbound parser', async () => {
    const { pdf } = await toFacturX(domestic);
    const parsed = await parseAny(pdf, parseUbl);
    expect(parsed.syntax).toBe('facturx');
    expect(parsed.invoice).toEqual(normalised({ ...domestic, profile: 'en16931' }));
  });

  it('parseAny tells UBL, CII and PDF apart', async () => {
    const enc = (s: string) => new TextEncoder().encode(s);
    expect((await parseAny(enc(toCii(facturx).xml), parseUbl)).syntax).toBe('cii');
    const { toUbl } = await import('../src/ubl');
    expect((await parseAny(enc(toUbl(domestic).xml), parseUbl)).syntax).toBe('ubl');
    await expect(parseAny(enc('%PDF-1.4 not really'), parseUbl)).rejects.toThrow(/readable PDF/);
  });

  // Mustang (the ZUGFeRD reference validator, with veraPDF) when Java and the jar are available.
  const jar = join(import.meta.dirname, '..', 'vendor', 'Mustang-CLI-2.26.0.jar');
  const java = (() => {
    try {
      execFileSync('java', ['-version'], { stdio: 'ignore' });
      return true;
    } catch {
      return false;
    }
  })();
  it.skipIf(!java || !existsSync(jar))(
    'passes Mustang: PDF/A-3b (veraPDF) and the Factur-X EN 16931 rules',
    async () => {
      const dir = mkdtempSync(join(tmpdir(), 'fx-'));
      const file = join(dir, 'invoice.pdf');
      writeFileSync(file, (await toFacturX(domestic)).pdf);
      const out = execFileSync('java', ['-jar', jar, '--action', 'validate', '--source', file, '--no-notices'], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      });
      expect(out).toContain('isCompliant=true');
      expect(out).toMatch(/<failed>0<\/failed>/);
      expect(out).toMatch(/<\/xml>\s*<summary status="valid"\/>/);
    },
    120_000,
  );
});
