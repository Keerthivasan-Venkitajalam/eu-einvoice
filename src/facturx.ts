import { existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import fontkit from '@pdf-lib/fontkit';
import { AFRelationship, PDFDocument, PDFHexString, PDFName, PDFString, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { toCii, type FacturXProfile } from './cii';
import { centsFrom, formatCents } from './decimal';
import type { Address, InvoiceInput, Party, Totals } from './model';

// Factur-X 1.07 / ZUGFeRD 2.3 hybrid invoice, profile EN 16931: a readable
// PDF/A-3b invoice with the CII XML attached as factur-x.xml. France accepts
// it under its 2026 reform, Germany for B2B e-invoicing from 2027. Fonts
// (Inter, OFL) and the sRGB output profile (CC0) ship in assets/. Fonts are
// embedded whole: pdf-lib's subsetter drops glyphs from Inter (the PDF still
// validates, but text vanishes), so a PDF is about 630 KB.

const FX_NS = 'urn:factur-x:pdfa:CrossIndustryDocument:invoice:1p0#';

function assetsDir(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  for (const d of [process.env.ASSETS_DIR, join(here, 'assets'), join(here, '..', 'assets')]) if (d && existsSync(join(d, 'Inter-Regular.ttf'))) return d;
  throw new Error('Factur-X assets (fonts, ICC profile) not found; set ASSETS_DIR');
}

let assets: { regular: Uint8Array; semibold: Uint8Array; display: Uint8Array; icc: Uint8Array } | undefined;
function loadAssets() {
  if (assets) return assets;
  const d = assetsDir();
  const f = (n: string) => new Uint8Array(readFileSync(join(d, n)));
  assets = { regular: f('Inter-Regular.ttf'), semibold: f('Inter-SemiBold.ttf'), display: f('InterTight-Bold.ttf'), icc: f('sRGB-v2-micro.icc') };
  return assets;
}

export interface FacturXResult {
  pdf: Uint8Array;
  xml: string;
  totals: Totals;
}

/** Builds a Factur-X PDF (default profile EN 16931). Call validateInvoice() first; the invoice profile is forced to en16931. */
/** XMP fx:ConformanceLevel per profile. */
const CONFORMANCE: Record<FacturXProfile, string> = { MINIMUM: 'MINIMUM', 'BASIC-WL': 'BASIC WL', BASIC: 'BASIC', EN16931: 'EN 16931', EXTENDED: 'EXTENDED' };

export async function toFacturX(input: InvoiceInput, opts: { now?: Date; profile?: FacturXProfile } = {}): Promise<FacturXResult> {
  const fxProfile = opts.profile ?? 'EN16931';
  const inv: InvoiceInput = { ...input, profile: 'en16931' };
  const { xml, totals } = toCii(inv, { facturx: fxProfile });
  const a = loadAssets();
  const now = opts.now ?? new Date();
  now.setMilliseconds(0);

  const doc = await PDFDocument.create({ updateMetadata: false });
  doc.registerFontkit(fontkit);
  const fonts = {
    regular: await doc.embedFont(a.regular, { subset: false }),
    semibold: await doc.embedFont(a.semibold, { subset: false }),
    display: await doc.embedFont(a.display, { subset: false }),
  };
  draw(doc, fonts, inv, totals, CONFORMANCE[fxProfile]);

  const title = `${inv.type === 'credit-note' ? 'Credit note' : 'Invoice'} ${inv.number}`;
  const producer = 'eu-einvoice (pdf-lib)';
  doc.setTitle(title, { showInWindowTitleBar: true });
  doc.setAuthor(inv.seller.name);
  doc.setSubject(`${title} from ${inv.seller.name} to ${inv.buyer.name}`);
  doc.setCreator('eu-einvoice');
  doc.setProducer(producer);
  doc.setCreationDate(now);
  doc.setModificationDate(now);
  doc.setLanguage(langOf(inv.seller.address.country));

  await doc.attach(new TextEncoder().encode(xml), 'factur-x.xml', {
    mimeType: 'text/xml',
    description: `Factur-X invoice (${CONFORMANCE[fxProfile]})`,
    creationDate: now,
    modificationDate: now,
    afRelationship: AFRelationship.Data,
  });

  const ctx = doc.context;
  // PDF/A: an output intent with an embedded ICC profile.
  const icc = ctx.register(ctx.flateStream(a.icc, { N: 3 }));
  doc.catalog.set(
    PDFName.of('OutputIntents'),
    ctx.obj([
      ctx.obj({
        Type: 'OutputIntent',
        S: 'GTS_PDFA1',
        OutputConditionIdentifier: PDFString.of('sRGB'),
        Info: PDFString.of('sRGB IEC61966-2.1'),
        DestOutputProfile: icc,
      }),
    ]),
  );
  // PDF/A: XMP metadata matching the document information dictionary.
  const meta = ctx.stream(
    xmp({
      conformance: CONFORMANCE[fxProfile],
      title,
      author: inv.seller.name,
      subject: `${title} from ${inv.seller.name} to ${inv.buyer.name}`,
      producer,
      date: now,
    }),
    { Type: 'Metadata', Subtype: 'XML' },
  );
  doc.catalog.set(PDFName.of('Metadata'), ctx.register(meta));
  doc.catalog.set(PDFName.of('MarkInfo'), ctx.obj({ Marked: false }));
  // PDF/A: a file identifier in the trailer.
  const id = createHash('md5').update(xml).update(now.toISOString()).digest('hex');
  ctx.trailerInfo.ID = ctx.obj([PDFHexString.of(id), PDFHexString.of(id)]);

  const pdf = await doc.save({ useObjectStreams: false });
  return { pdf, xml, totals };
}

function langOf(country: string): string {
  return ({ DE: 'de', AT: 'de', FR: 'fr', BE: 'en', NL: 'nl', IT: 'it', ES: 'es', PL: 'pl' } as Record<string, string>)[country] ?? 'en';
}

const xmlEsc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

function xmp(m: { conformance: string; title: string; author: string; subject: string; producer: string; date: Date }): Uint8Array {
  const d = m.date.toISOString().replace(/\.\d{3}Z$/, 'Z');
  const s = `<?xpacket begin="﻿" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about="" xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/">
   <pdfaid:part>3</pdfaid:part>
   <pdfaid:conformance>B</pdfaid:conformance>
  </rdf:Description>
  <rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/">
   <dc:format>application/pdf</dc:format>
   <dc:title><rdf:Alt><rdf:li xml:lang="x-default">${xmlEsc(m.title)}</rdf:li></rdf:Alt></dc:title>
   <dc:creator><rdf:Seq><rdf:li>${xmlEsc(m.author)}</rdf:li></rdf:Seq></dc:creator>
   <dc:description><rdf:Alt><rdf:li xml:lang="x-default">${xmlEsc(m.subject)}</rdf:li></rdf:Alt></dc:description>
  </rdf:Description>
  <rdf:Description rdf:about="" xmlns:pdf="http://ns.adobe.com/pdf/1.3/">
   <pdf:Producer>${xmlEsc(m.producer)}</pdf:Producer>
  </rdf:Description>
  <rdf:Description rdf:about="" xmlns:xmp="http://ns.adobe.com/xap/1.0/">
   <xmp:CreatorTool>eu-einvoice</xmp:CreatorTool>
   <xmp:CreateDate>${d}</xmp:CreateDate>
   <xmp:ModifyDate>${d}</xmp:ModifyDate>
   <xmp:MetadataDate>${d}</xmp:MetadataDate>
  </rdf:Description>
  <rdf:Description rdf:about="" xmlns:fx="${FX_NS}">
   <fx:DocumentType>INVOICE</fx:DocumentType>
   <fx:DocumentFileName>factur-x.xml</fx:DocumentFileName>
   <fx:Version>1.0</fx:Version>
   <fx:ConformanceLevel>${m.conformance}</fx:ConformanceLevel>
  </rdf:Description>
  <rdf:Description rdf:about="" xmlns:pdfaExtension="http://www.aiim.org/pdfa/ns/extension/" xmlns:pdfaSchema="http://www.aiim.org/pdfa/ns/schema#" xmlns:pdfaProperty="http://www.aiim.org/pdfa/ns/property#">
   <pdfaExtension:schemas>
    <rdf:Bag>
     <rdf:li rdf:parseType="Resource">
      <pdfaSchema:schema>Factur-X PDFA Extension Schema</pdfaSchema:schema>
      <pdfaSchema:namespaceURI>${FX_NS}</pdfaSchema:namespaceURI>
      <pdfaSchema:prefix>fx</pdfaSchema:prefix>
      <pdfaSchema:property>
       <rdf:Seq>
${[
  'DocumentFileName|name of the embedded XML invoice file',
  'DocumentType|INVOICE',
  'Version|The actual version of the Factur-X XML schema',
  'ConformanceLevel|The conformance level of the embedded Factur-X data',
]
  .map((p) => {
    const [name, desc] = p.split('|');
    return `        <rdf:li rdf:parseType="Resource"><pdfaProperty:name>${name}</pdfaProperty:name><pdfaProperty:valueType>Text</pdfaProperty:valueType><pdfaProperty:category>external</pdfaProperty:category><pdfaProperty:description>${desc}</pdfaProperty:description></rdf:li>`;
  })
  .join('\n')}
       </rdf:Seq>
      </pdfaSchema:property>
     </rdf:li>
    </rdf:Bag>
   </pdfaExtension:schemas>
  </rdf:Description>
 </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>`;
  return new TextEncoder().encode(s);
}

// ---------- the visible invoice ----------

type Fonts = { regular: PDFFont; semibold: PDFFont; display: PDFFont };
const INK = rgb(0.11, 0.12, 0.14);
const MUTED = rgb(0.38, 0.41, 0.45);
const LINE = rgb(0.85, 0.87, 0.89);
const ACCENT = rgb(0.1, 0.33, 0.85);
const TINT = rgb(0.96, 0.97, 0.99);
const A4 = { w: 595.28, h: 841.89 };
const M = 48;

const money = (cents: bigint, cur: string) => {
  const s = formatCents(cents);
  const [int, frac] = s.replace('-', '').split('.');
  return `${s.startsWith('-') ? '−' : ''}${int.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}.${frac} ${cur}`;
};
const num = (n: number) => String(n);
const fmtDate = (d?: string) =>
  d ? new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '';

function draw(doc: PDFDocument, f: Fonts, inv: InvoiceInput, t: Totals, level: string) {
  let page = doc.addPage([A4.w, A4.h]);
  let y = A4.h - M;
  const text = (p: PDFPage, s: string, x: number, yy: number, size = 9, font = f.regular, color = INK) =>
    p.drawText(drawable(s, font), { x, y: yy, size, font, color });
  const right = (p: PDFPage, s: string, xr: number, yy: number, size = 9, font = f.regular, color = INK) =>
    text(p, s, xr - font.widthOfTextAtSize(drawable(s, font), size), yy, size, font, color);
  const wrap = (s: string, width: number, size = 9, font = f.regular): string[] => {
    const out: string[] = [];
    for (const para of s.split('\n')) {
      let cur = '';
      for (const w of para.split(/\s+/)) {
        const next = cur ? `${cur} ${w}` : w;
        if (font.widthOfTextAtSize(drawable(next, font), size) > width && cur) {
          out.push(cur);
          cur = w;
        } else cur = next;
      }
      out.push(cur);
    }
    return out;
  };

  // Header
  const credit = inv.type === 'credit-note';
  text(page, inv.seller.tradingName ?? inv.seller.name, M, y - 4, 15, f.display);
  right(page, credit ? 'Credit note' : 'Invoice', A4.w - M, y - 6, 24, f.display, ACCENT);
  y -= 22;
  for (const l of addressLines(inv.seller)) {
    text(page, l, M, y, 8.5, f.regular, MUTED);
    y -= 11.5;
  }
  const meta: Array<[string, string]> = [
    ['Number', inv.number],
    ['Date', fmtDate(inv.issueDate)],
    ...(inv.dueDate && !credit ? [['Due', fmtDate(inv.dueDate)] as [string, string]] : []),
    ...(inv.buyerReference ? [['Your reference', inv.buyerReference] as [string, string]] : []),
    ...(inv.orderReference && inv.orderReference !== inv.buyerReference ? [['Order', inv.orderReference] as [string, string]] : []),
    ...(inv.precedingInvoice ? [['Corrects', inv.precedingInvoice.number] as [string, string]] : []),
  ];
  let my = A4.h - M - 30;
  for (const [k, v] of meta) {
    right(page, k, A4.w - M - 110, my, 8.5, f.regular, MUTED);
    right(page, v, A4.w - M, my, 8.5, f.semibold);
    my -= 12;
  }
  y = Math.min(y, my) - 22;

  // Bill to
  text(page, 'BILL TO', M, y, 7.5, f.semibold, MUTED);
  y -= 13;
  text(page, inv.buyer.name, M, y, 10.5, f.semibold);
  y -= 13;
  for (const l of addressLines(inv.buyer)) {
    text(page, l, M, y, 8.5, f.regular, MUTED);
    y -= 11.5;
  }
  if (inv.period?.start || inv.delivery?.date) {
    const s = inv.period?.start ? `Service period ${fmtDate(inv.period.start)} – ${fmtDate(inv.period.end)}` : `Delivered ${fmtDate(inv.delivery!.date)}`;
    text(page, s, M, y - 4, 8.5, f.regular, MUTED);
    y -= 16;
  }
  y -= 14;

  // Lines table
  const cols = { desc: M + 8, qty: 338, price: 410, vat: 450, net: A4.w - M - 8 };
  const header = (p: PDFPage, yy: number) => {
    p.drawRectangle({ x: M, y: yy - 6, width: A4.w - 2 * M, height: 20, color: TINT });
    text(p, 'Description', cols.desc, yy, 7.5, f.semibold, MUTED);
    right(p, 'Qty', cols.qty, yy, 7.5, f.semibold, MUTED);
    right(p, 'Unit price', cols.price, yy, 7.5, f.semibold, MUTED);
    right(p, 'VAT', cols.vat + 22, yy, 7.5, f.semibold, MUTED);
    right(p, 'Amount', cols.net, yy, 7.5, f.semibold, MUTED);
    return yy - 22;
  };
  y = header(page, y);
  inv.lines.forEach((l, i) => {
    const desc = wrap(l.description ? `${l.name}\n${l.description}` : l.name, cols.qty - cols.desc - 50, 9);
    const h = desc.length * 12 + 8;
    if (y - h < M + 40) {
      page = doc.addPage([A4.w, A4.h]);
      y = header(page, A4.h - M);
    }
    desc.forEach((s, j) => {
      text(page, s, cols.desc, y - j * 12, j === 0 ? 9 : 8, j === 0 ? f.semibold : f.regular, j === 0 ? INK : MUTED);
    });
    right(page, `${num(l.quantity)} ${unitLabel(l.unitCode)}`.trim(), cols.qty, y, 9);
    right(page, `${l.unitPrice}${l.priceBaseQuantity ? ` / ${l.priceBaseQuantity}` : ''}`, cols.price, y, 9);
    right(page, l.vat.rate !== undefined ? `${l.vat.rate}%` : l.vat.category, cols.vat + 22, y, 9, f.regular, MUTED);
    right(page, money(t.lines[i].net, inv.currency), cols.net, y, 9, f.semibold);
    y -= h;
    page.drawLine({ start: { x: M, y: y + 6 }, end: { x: A4.w - M, y: y + 6 }, thickness: 0.5, color: LINE });
  });

  // Totals
  const rows: Array<[string, bigint, boolean?]> = [['Subtotal', t.lineExtension]];
  for (const a of inv.allowances ?? []) rows.push([`Discount${a.reason ? `: ${a.reason}` : ''}`, -centsFrom(a.amount)]);
  for (const c of inv.charges ?? []) rows.push([`Charge${c.reason ? `: ${c.reason}` : ''}`, centsFrom(c.amount)]);
  for (const b of t.breakdown)
    rows.push([
      b.vat.rate !== undefined ? `VAT ${b.vat.rate}% on ${money(b.taxable, inv.currency)}` : `VAT ${b.vat.category} (${b.vat.exemptionReason ?? 'exempt'})`,
      b.tax,
    ]);
  rows.push(['Total', t.taxInclusive, true]);
  if (t.prepaid) rows.push(['Paid in advance', -t.prepaid]);
  if (y - rows.length * 15 - 90 < M) {
    page = doc.addPage([A4.w, A4.h]);
    y = A4.h - M;
  }
  y -= 10;
  for (const [label, v, bold] of rows) {
    right(page, label, A4.w - M - 120, y, 9, bold ? f.semibold : f.regular, bold ? INK : MUTED);
    right(page, money(v, inv.currency), A4.w - M - 8, y, 9, bold ? f.semibold : f.regular);
    y -= 15;
  }
  y -= 14;
  page.drawRectangle({ x: A4.w / 2, y: y - 12, width: A4.w / 2 - M, height: 30, color: ACCENT });
  text(page, credit ? 'Amount to be credited' : 'Amount due', A4.w / 2 + 12, y - 1, 10, f.semibold, rgb(1, 1, 1));
  right(page, money(credit ? -t.payable : t.payable, inv.currency).replace('−', ''), A4.w - M - 12, y - 2, 13, f.display, rgb(1, 1, 1));
  y -= 46;

  // Exemption notes and payment
  for (const b of t.breakdown)
    if (b.vat.exemptionReason)
      for (const l of wrap(b.vat.exemptionReason, A4.w - 2 * M, 8)) {
        text(page, l, M, y, 8, f.regular, MUTED);
        y -= 11;
      }
  const p = inv.payment;
  if (p) {
    y -= 6;
    text(page, 'PAYMENT', M, y, 7.5, f.semibold, MUTED);
    y -= 13;
    const pay = [
      p.iban &&
        `IBAN ${p.iban
          .replace(/\s+/g, '')
          .replace(/(.{4})/g, '$1 ')
          .trim()}`,
      p.bic && `BIC ${p.bic}`,
      p.reference && `Reference ${p.reference}`,
      p.terms,
    ].filter(Boolean) as string[];
    for (const l of pay) {
      text(page, l, M, y, 9);
      y -= 12;
    }
  }
  if (inv.note)
    for (const l of wrap(inv.note, A4.w - 2 * M, 8.5)) {
      y -= 4;
      text(page, l, M, y - 8, 8.5, f.regular, MUTED);
      y -= 12;
    }

  // Footer on every page
  const pages = doc.getPages();
  pages.forEach((pg, i) => {
    const foot = [inv.seller.name, inv.seller.vatId && `VAT ${inv.seller.vatId}`, inv.seller.legalForm, inv.seller.contact?.email]
      .filter(Boolean)
      .join('  ·  ');
    pg.drawLine({ start: { x: M, y: 40 }, end: { x: A4.w - M, y: 40 }, thickness: 0.5, color: LINE });
    text(pg, foot, M, 28, 7, f.regular, MUTED);
    right(pg, `Factur-X ${level}  ·  ${i + 1} / ${pages.length}`, A4.w - M, 28, 7, f.regular, MUTED);
  });
}

const charsets = new WeakMap<PDFFont, Set<number>>();
/**
 * Replaces characters the font has no glyph for (CJK, emoji…) with "?". PDF/A forbids
 * drawing the .notdef glyph; the embedded XML keeps the exact text.
 */
function drawable(s: string, font: PDFFont): string {
  let set = charsets.get(font);
  if (!set) {
    set = new Set(font.getCharacterSet());
    charsets.set(font, set);
  }
  let out = '';
  for (const ch of s.normalize('NFC')) out += set.has(ch.codePointAt(0)!) || ch === ' ' ? ch : '?';
  return out;
}

function addressLines(p: Party): string[] {
  const a: Address = p.address;
  const out = [a.street, a.additionalStreet, [a.postalCode, a.city].filter(Boolean).join(' '), regionName(a.country)];
  if (p.vatId) out.push(`VAT ${p.vatId}`);
  return out.filter((s): s is string => !!s);
}

const regions = new Intl.DisplayNames(['en'], { type: 'region' });
const regionName = (c: string) => regions.of(c) ?? c;

function unitLabel(code?: string): string {
  return (
    ({ HUR: 'h', DAY: 'days', KGM: 'kg', MTR: 'm', LTR: 'l', MON: 'months', C62: '', H87: 'pcs', EA: '' } as Record<string, string>)[code ?? 'C62'] ??
    code ??
    ''
  );
}
