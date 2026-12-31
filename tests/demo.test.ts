import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import type { InvoiceInput } from '../src/model';
import { SandboxAccessPoint } from '../src/transport';
import * as fixtures from './fixtures';

// The serverless Studio (npm run build:demo): the API compiled into the page.
const invoices = Object.entries(fixtures).filter((e): e is [string, InvoiceInput] => !!e[1] && typeof e[1] === 'object' && 'lines' in e[1]);
const server = createApp({ transport: new SandboxAccessPoint(), log: () => {} });
const network = globalThis.fetch;
let page: string;

beforeAll(() => {
  execFileSync(process.execPath, ['scripts/build-demo.mjs']);
  page = readFileSync('dist/studio-demo.html', 'utf8');
  // The first script is the engine; it takes over fetch for /v1/… paths.
  new Function(/<script>([\s\S]*?)<\/script>/.exec(page)![1])();
}, 120_000);
afterAll(() => {
  globalThis.fetch = network;
});

describe('browser build of the Studio', () => {
  it('is one file that loads nothing', () => {
    expect(page).not.toMatch(/<script[^>]+src=|<link[^>]+href=(?!"data:)|@import/);
    expect(page.match(/<script>/g)).toHaveLength(2);
  });

  it('never touches browser storage outside a try (blocked storage must not break the page)', () => {
    const studio = page.slice(page.lastIndexOf('<script>'));
    // Passing window.sessionStorage as an argument throws before any try in the callee.
    expect(studio).not.toMatch(/[(,]\s*(?:window\.)?(?:local|session)Storage\b/);
    expect(studio.match(/window\[area\]/g)).toHaveLength(2);
  });

  it('answers exactly like the server for every fixture', async () => {
    expect(invoices.length).toBeGreaterThan(5);
    for (const [name, invoice] of invoices) {
      for (const path of ['/v1/invoices/validate', '/v1/invoices/ubl', '/v1/invoices/cii']) {
        const init = { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(invoice) };
        const [browser, node] = await Promise.all([fetch(path, init), server.request(path, init)]);
        expect([name, path, browser.status, await browser.text()]).toEqual([name, path, node.status, await node.text()]);
      }
    }
  });

  it('writes the same PDF and the same Polish file as the server', async () => {
    const at = vi.useFakeTimers({ now: new Date('2027-01-01T00:00:00Z'), toFake: ['Date'] });
    try {
      let pdfs = 0;
      let polish = 0;
      for (const [name, invoice] of invoices) {
        const init = { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(invoice) };
        for (const path of ['/v1/invoices/facturx', '/v1/invoices/ksef?format=json', '/v1/invoices/validate?format=ksef']) {
          const [browser, node] = [await fetch(path, init), await server.request(path, init)];
          const [a, b] = [Buffer.from(await browser.arrayBuffer()), Buffer.from(await node.arrayBuffer())];
          expect([name, path, browser.status, a.equals(b)]).toEqual([name, path, node.status, true]);
          if (node.status === 200 && path.endsWith('facturx')) pdfs++;
          if (node.status === 200 && path.includes('/ksef?')) polish++;
        }
      }
      expect(pdfs).toBeGreaterThan(3);
      expect(polish).toBeGreaterThan(0);
    } finally {
      at.useRealTimers();
    }
  }, 240_000);

  it('sends to the sandbox and keeps the document', async () => {
    const init = { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(fixtures.domestic) };
    const { id } = (await (await fetch('/v1/invoices/send', init)).json()) as { id: string };
    const ubl = await (await fetch(`/v1/invoices/${id}/ubl`)).text();
    expect(ubl).toBe(await (await server.request('/v1/invoices/ubl', init)).text());
  });
});
