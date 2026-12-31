// node office.mjs   Films the real Studio for the booking office: the page is opened, the last line is typed in, the file is taken. Writes data/studio-*.png and data/studio.json.
import { chromium } from 'playwright-core';
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { S, say } from './lines.mjs';
const here = (p) => fileURLToPath(new URL(p, import.meta.url)), all = JSON.parse(readFileSync(here('data/invoices.json'), 'utf8')), inv = structuredClone(all.BE.invoice);
const last = inv.lines.pop(), shots = [], b = await chromium.launch({ channel: 'msedge' });
const p = await b.newPage({ viewport: { width: 450, height: 580 }, deviceScaleFactor: 2, acceptDownloads: true, locale: 'en-IE', hasTouch: true, isMobile: true });
await p.addInitScript((d) => { try { if (!localStorage.getItem('studio.draft')) localStorage.setItem('studio.draft', d); } catch {} }, JSON.stringify(inv));
await p.goto(pathToFileURL(here('../../dist/studio-demo.html')).href); await p.addStyleTag({ content: '*{caret-color:transparent!important;animation:none!important}html{scroll-behavior:auto!important;scrollbar-width:none}' }); await p.waitForTimeout(700);
const snap = async (at, fade) => { const file = `studio-${String(shots.length).padStart(2, '0')}.jpg`; await p.screenshot({ path: here('data/' + file), quality: 92, type: 'jpeg' }); shots.push({ file, at: +at.toFixed(2), fade: !!fade }); };
const t1 = say('office', 1), long = S.office.long;
await snap(0); await snap(t1 - 0.1);
await p.click('#addline'); await p.waitForTimeout(150); const n = inv.lines.length, field = (k) => p.locator(`[data-path="lines[${n}].${k}"]`).first();
await field('name').evaluate((e) => { const y = e.getBoundingClientRect().top + scrollY - 190; scrollTo(0, y); }); let at = t1 + 0.7; await snap(at, true);
const type = async (k, word, step) => { const f = field(k); await f.fill(''); for (let i = 1; i <= word.length; i++) { await f.fill(word.slice(0, i)); at += step; await snap(at); } };
await type('name', last.name, 0.07); await p.waitForTimeout(700); await type('quantity', String(last.quantity), 0.16); await type('unitPrice', String(last.unitPrice), 0.09); await p.waitForTimeout(900); await snap(at + 0.15);
const lastVat = p.locator(`[data-path="lines[${n}].vat.rate"]`).first(); if (await lastVat.count()) { await lastVat.fill(String(last.vat.rate)).catch(() => {}); await p.waitForTimeout(500); }
await p.locator('.sum').evaluate((e) => scrollTo(0, e.getBoundingClientRect().top + scrollY - 90)); await p.waitForTimeout(400); at = Math.max(at + 0.5, t1 + 2.25); await snap(at, true);
await p.locator('.seg label', { hasText: 'PDF' }).click(); await p.waitForTimeout(300); const [d] = await Promise.all([p.waitForEvent('download'), p.click('#dock-save, #save').catch(() => p.evaluate(() => document.querySelector('#save').click()))]); console.log('took', d.suggestedFilename()); await p.waitForTimeout(350);
await snap(t1 + 3.0, true); writeFileSync(here('data/studio.json'), JSON.stringify(shots, null, 1)); console.log(shots.length, 'pictures, scene is', long, 's,', await p.textContent('#state'), await p.textContent('#amount')); await b.close();
