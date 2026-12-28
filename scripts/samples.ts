// Writes sample documents to out/: UBL, CII, XRechnung, CIUS-RO, eRačun, FA(3) and Factur-X PDFs.
//   npx tsx scripts/samples.ts
import { mkdirSync, writeFileSync } from 'node:fs';
import { toCii } from '../src/cii';
import { toFacturX } from '../src/facturx';
import { toFa3 } from '../src/ksef';
import { toUbl } from '../src/ubl';
import { croatia, croatiaPassThrough, domestic, facturx, poland, romania, xrechnung } from '../tests/fixtures';

mkdirSync('out', { recursive: true });
const now = new Date('2026-10-14T10:00:00Z');
writeFileSync('out/peppol-domestic.xml', toUbl(domestic).xml);
writeFileSync('out/xrechnung-ubl.xml', toUbl(xrechnung).xml);
writeFileSync('out/xrechnung-cii.xml', toCii(xrechnung).xml);
writeFileSync('out/facturx-de.pdf', (await toFacturX(facturx, { now })).pdf);
writeFileSync('out/facturx-be.pdf', (await toFacturX(domestic, { now })).pdf);
writeFileSync('out/ro-efactura.xml', toUbl(romania).xml);
writeFileSync('out/hr-eracun.xml', toUbl(croatia).xml);
writeFileSync('out/hr-eracun-deposit.xml', toUbl(croatiaPassThrough).xml);
writeFileSync('out/ksef-fa3.xml', toFa3(poland, { now }).xml);
console.log('samples written to out/');
