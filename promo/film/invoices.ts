// npx tsx promo/film/invoices.ts   One invoice, asked for by every country. Writes data/, which the film and its claims are made from.
// `bare` is the invoice as anybody would write it. `extra` is what the country asked for on top.
import { mkdirSync, writeFileSync } from 'node:fs';
import { createApp } from '../../src/app';
import { toFacturX } from '../../src/facturx';
import type { InvoiceInput } from '../../src/model';
import { SandboxAccessPoint } from '../../src/transport';

const app = createApp({ transport: new SandboxAccessPoint(), log: () => {} });
const post = async (path: string, body: unknown) => {
  const r = await app.request(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return { status: r.status, text: await r.text() };
};
type Any = Record<string, any>;
// Made-up businesses. Their numbers have valid check digits and are the ones the tests use.
const COUNTRY: Record<string, { profile: string; path: string; seller: Any; buyer: Any; iban: string; rates: number[]; names: string[]; number: string; extra: (i: Any) => void }> = {
  DE: { profile: 'xrechnung', path: '/v1/invoices/ubl', number: '2027-001', iban: 'DE02120300000000202051', rates: [19, 7, 7], names: ['Gestaltung der Speisekarte', 'Kaffeebohnen', 'Kochbuch'],
    seller: { name: 'Studio Hafen GmbH', vatId: 'DE811569869', address: { street: 'Hafenstraße 12', city: 'Bremen', postalCode: '28195', country: 'DE' } },
    buyer: { name: 'Café Nordlicht', vatId: 'DE123456789', address: { street: 'Domstraße 5', city: 'Köln', postalCode: '50667', country: 'DE' } },
    extra: (i) => { i.buyerReference = 'PO-7'; i.seller.contact = { name: 'Jana Petersen', phone: '+49 421 555010', email: 'post@hafen.example' }; i.seller.endpoint = { scheme: '9930', id: 'DE811569869' }; i.buyer.endpoint = { scheme: '9930', id: 'DE123456789' }; } },
  FR: { profile: 'en16931', path: '/v1/invoices/cii', number: '2027-001', iban: 'FR1420041010050500013M02606', rates: [20, 5.5, 5.5], names: ['Création de la carte', 'Café en grains', 'Livre de cuisine'],
    seller: { name: 'Atelier du Quai SARL', vatId: 'FR83404833048', address: { street: '8 quai Saint-Antoine', city: 'Lyon', postalCode: '69002', country: 'FR' } },
    buyer: { name: 'Café Bellecour SAS', vatId: 'FR40303265045', address: { street: '29 place Bellecour', city: 'Lyon', postalCode: '69002', country: 'FR' } }, extra: () => {} },
  HR: { profile: 'hr', path: '/v1/invoices/ubl', number: '1-P1-1', iban: 'HR1210010051863000160', rates: [25, 13, 5], names: ['Izrada jelovnika', 'Kava u zrnu', 'Kuharica'],
    seller: { name: 'Studio Kvarner d.o.o.', vatId: 'HR48201937567', address: { street: 'Korzo 12', city: 'Rijeka', postalCode: '51000', country: 'HR' } },
    buyer: { name: 'Konoba Učka d.o.o.', vatId: 'HR50933177428', address: { street: 'Obala 3', city: 'Opatija', postalCode: '51410', country: 'HR' } },
    extra: (i) => { i.issueTime = '00:00:00'; i.seller.operator = { name: 'Iva Marić', id: '73055182642' }; ['74.12.11', '10.83.11', '58.11.13'].forEach((code, k) => { i.lines[k].classifications = [{ scheme: 'CG', code }]; }); } },
  RO: { profile: 'ro', path: '/v1/invoices/ubl', number: '2027-001', iban: 'RO49AAAA1B31007593840000', rates: [21, 11, 11], names: ['Design meniu', 'Cafea boabe', 'Carte de bucate'],
    seller: { name: 'Atelier Transilvania SRL', vatId: 'RO18547290', companyId: 'J12/1234/2010', address: { street: 'Strada Memorandumului 28', city: 'Cluj-Napoca', postalCode: '400114', subdivision: 'RO-CJ', country: 'RO' } },
    buyer: { name: 'Cafeneaua Magheru SRL', vatId: 'RO14399840', address: { street: 'Bulevardul Magheru 12', city: 'București', postalCode: '010322', subdivision: 'RO-B', country: 'RO' } },
    extra: (i) => { i.buyer.address.city = 'SECTOR1'; i.taxCurrency = { code: 'RON', rate: 5.0861 }; } },
  PL: { profile: 'en16931', path: '/v1/invoices/ksef', number: 'FV/2027/01/0001', iban: 'PL61109010140000071219812874', rates: [23, 23, 5], names: ['Projekt menu', 'Kawa ziarnista', 'Książka kucharska'],
    seller: { name: 'Pracownia Wisła sp. z o.o.', vatId: 'PL5260250274', address: { street: 'ul. Marszałkowska 10', city: 'Warszawa', postalCode: '00-590', country: 'PL' } },
    buyer: { name: 'Kawiarnia Bałtyk', vatId: 'PL9521234567', address: { street: 'ul. Długa 5', city: 'Gdańsk', postalCode: '80-827', country: 'PL' } },
    extra: (i) => { i.taxCurrency = { code: 'PLN', rate: 4.2715 }; } },
  BE: { profile: 'peppol', path: '/v1/invoices/ubl', number: '2027-001', iban: 'BE68539007547034', rates: [21, 6, 6], names: ['Menu design', 'Coffee beans', 'Cookbook'],
    seller: { name: 'Atelier Lumière BV', vatId: 'BE0123456749', address: { street: 'Rue de la Loi 16', city: 'Brussel', postalCode: '1000', country: 'BE' } },
    buyer: { name: 'Café De Kroon NV', vatId: 'BE0765432146', address: { street: 'Grote Markt 1', city: 'Gent', postalCode: '9000', country: 'BE' } },
    extra: (i) => { i.buyerReference = 'PO-7'; i.seller.endpoint = { scheme: '0208', id: '0123456749' }; i.buyer.endpoint = { scheme: '0208', id: '0765432146' }; } },
};
mkdirSync('promo/film/data', { recursive: true });
const out: Any = {};
for (const [cc, c] of Object.entries(COUNTRY)) {
  const inv: Any = { profile: c.profile, number: c.number, issueDate: '2027-01-01', dueDate: '2027-01-31', currency: 'EUR', seller: structuredClone(c.seller), buyer: structuredClone(c.buyer), delivery: { date: '2027-01-01' }, payment: { meansCode: '30', iban: c.iban },
    lines: [{ name: c.names[0], quantity: 12, unitCode: 'HUR', unitPrice: 45, vat: { category: 'S', rate: c.rates[0] } }, { name: c.names[1], quantity: 6, unitCode: 'KGM', unitPrice: 14.9, vat: { category: 'S', rate: c.rates[1] } }, { name: c.names[2], quantity: 3, unitPrice: 19.5, vat: { category: 'S', rate: c.rates[2] } }] };
  const bare = await post(c.path, inv);
  const refused = bare.status === 422 ? JSON.parse(bare.text).errors : [];
  const bareInvoice = structuredClone(inv);
  c.extra(inv);
  const done = await post(`${c.path}?format=json`, inv);
  if (done.status !== 200) throw new Error(`${cc}: ${done.text}`);
  const { xml, totals, verification } = JSON.parse(done.text);
  writeFileSync(`promo/film/data/${cc}.xml`, xml);
  out[cc] = { refused, bare: bareInvoice, invoice: inv, totals, ...(verification ? { qr: { url: verification.url, svg: verification.svg } } : {}) };
  if (cc === 'FR') writeFileSync('build/FR.pdf', (await toFacturX(inv as InvoiceInput, { now: new Date('2027-01-01T00:00:00Z') })).pdf);
  console.log(cc, totals.payable ?? JSON.stringify(totals).slice(0, 120), 'refused bare for', refused.map((e: Any) => e.rule).join(' ') || 'nothing');
}
writeFileSync('promo/film/data/invoices.json', JSON.stringify(out, null, 1));
// The page the film shows first, and a page somebody has touched: its amount due is 18 euros more than its lines come to.
writeFileSync('build/BE.pdf', (await toFacturX(out.BE.invoice as InvoiceInput, { now: new Date('2027-01-01T00:00:00Z') })).pdf);
// It is the example Invoice Studio starts with.
const studio: Any = { profile: 'peppol', number: 'INV-2026-0042', issueDate: '2026-12-31', dueDate: '2027-01-30', currency: 'EUR', buyerReference: 'PO-77881',
  seller: { name: 'Atelier Lumière BV', vatId: 'BE0123456749', endpoint: { scheme: '0208', id: '0123456749' }, address: { street: 'Rue de la Loi 16', city: 'Brussel', postalCode: '1000', country: 'BE' } },
  buyer: { name: 'Brouwerij De Kroon NV', vatId: 'BE0765432146', endpoint: { scheme: '0208', id: '0765432146' }, address: { street: 'Grote Markt 1', city: 'Gent', postalCode: '9000', country: 'BE' } },
  payment: { iban: 'BE68539007547034', terms: 'Within 30 days' }, delivery: { date: '2026-12-31' },
  lines: [{ name: 'Brand identity workshop', quantity: 2, unitCode: 'DAY', unitPrice: 950, vat: { category: 'S', rate: 21 } }, { name: 'Design books', quantity: 4, unitCode: 'C62', unitPrice: 39.99, vat: { category: 'S', rate: 6 } }] };
const good = JSON.parse((await post('/v1/invoices/ubl?format=json', studio)).text);
const due = String(good.totals.payable);
const more = (Number(due) + 18).toFixed(2);
const touched = good.xml.replace(new RegExp(`(<cbc:PayableAmount[^>]*>)${due.replace('.', '\\.')}`), `$1${more}`);
if (touched === good.xml) throw new Error('nothing was changed');
const verdict = JSON.parse((await app.request('/v1/inbound/validate', { method: 'POST', headers: { 'content-type': 'application/xml' }, body: touched })).status === 200 ? await (await app.request('/v1/inbound/validate', { method: 'POST', headers: { 'content-type': 'application/xml' }, body: touched })).text() : '{}');
writeFileSync('promo/film/data/touched.xml', touched);
writeFileSync('promo/film/data/touched.json', JSON.stringify({ due, more, totals: good.totals, verdict }, null, 1));
writeFileSync('build/touched.pdf', (await toFacturX(studio as InvoiceInput, { now: new Date('2027-01-01T00:00:00Z') })).pdf);
console.log('touched', due, more, verdict.valid, (verdict.errors ?? []).map((e: Any) => `${e.rule} ${e.message}`).join(' | '));
