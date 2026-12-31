import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { MemoryStore, SqliteStore, type InvoiceStore, type StoredInvoice } from '../src/store';
import { SandboxAccessPoint } from '../src/transport';
import { domestic } from './fixtures';

const dir = mkdtempSync(join(tmpdir(), 'einv-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const invoice = (id: string, createdAt: string, extra: Partial<StoredInvoice> = {}): StoredInvoice => ({
  id,
  number: `N-${id}`,
  documentType: 'invoice',
  sender: '0208:0123456749',
  receiver: '0208:0765432146',
  createdAt,
  transportId: `t-${id}`,
  status: 'queued',
  history: [{ at: createdAt, status: 'queued' }],
  xml: `<Invoice>${id}</Invoice>`,
  ...extra,
});

describe.each([
  ['memory', () => new MemoryStore()],
  ['sqlite', () => new SqliteStore(join(dir, `s-${Math.random()}.db`))],
] as Array<[string, () => InvoiceStore]>)('%s store', (_name, make) => {
  it('saves, reads back, records events and lists newest first', () => {
    const s = make();
    s.save(invoice('a', '2026-10-14T10:00:00.000Z', { idempotencyKey: 'k1' }));
    s.save(invoice('b', '2026-10-14T11:00:00.000Z'));
    s.save(invoice('c', '2026-10-14T12:00:00.000Z'));
    // Both stores default the channel to Peppol.
    expect(s.get('a')).toEqual({ ...invoice('a', '2026-10-14T10:00:00.000Z', { idempotencyKey: 'k1' }), channel: 'peppol' });
    expect(s.get('zzz')).toBeUndefined();
    expect(s.byIdempotencyKey('k1')?.id).toBe('a');
    expect(s.byIdempotencyKey('nope')).toBeUndefined();

    s.addEvent('b', { at: '2026-10-14T11:05:00.000Z', status: 'delivered', detail: 'MDN received' });
    const b = s.get('b')!;
    expect(b.status).toBe('delivered');
    expect(b.history).toEqual([
      { at: '2026-10-14T11:00:00.000Z', status: 'queued' },
      { at: '2026-10-14T11:05:00.000Z', status: 'delivered', detail: 'MDN received' },
    ]);

    expect(s.list().map((r) => r.id)).toEqual(['c', 'b', 'a']);
    expect(s.list({ limit: 2 }).map((r) => r.id)).toEqual(['c', 'b']);
    expect(s.list({ before: '2026-10-14T11:00:00.000Z' }).map((r) => r.id)).toEqual(['a']);
    expect(s.list({ status: 'delivered' }).map((r) => r.id)).toEqual(['b']);
    s.close();
  });

  it('returns copies, so callers cannot change stored data by accident', () => {
    const s = make();
    s.save(invoice('a', '2026-10-14T10:00:00.000Z'));
    s.get('a')!.history.push({ at: 'x', status: 'failed' });
    expect(s.get('a')!.history).toHaveLength(1);
    s.close();
  });
});

describe('SQLite store', () => {
  it('survives a restart (data is on disk)', () => {
    const path = join(dir, 'restart.db');
    const first = new SqliteStore(path);
    first.save(invoice('a', '2026-10-14T10:00:00.000Z', { idempotencyKey: 'k' }));
    first.close();
    const second = new SqliteStore(path);
    expect(second.get('a')?.xml).toBe('<Invoice>a</Invoice>');
    expect(second.byIdempotencyKey('k')?.id).toBe('a');
    second.close();
  });

  it('rejects a second invoice with the same idempotency key, atomically', () => {
    const s = new SqliteStore(join(dir, 'unique.db'));
    s.save(invoice('a', '2026-10-14T10:00:00.000Z', { idempotencyKey: 'k' }));
    expect(() => s.save(invoice('b', '2026-10-14T10:00:01.000Z', { idempotencyKey: 'k' }))).toThrow();
    expect(s.get('b')).toBeUndefined();
    expect(s.list()).toHaveLength(1);
    s.close();
  });
});

describe('production API behaviour', () => {
  const store = new SqliteStore(join(dir, 'api.db'));
  const lines: Array<Record<string, unknown>> = [];
  const app = createApp({
    transport: new SandboxAccessPoint(20),
    apiKeys: ['k-live-1', 'k-live-2'],
    store,
    maxBodyBytes: 64 * 1024,
    log: (e) => lines.push(e),
    lookup: async (scheme, id) => ({ participant: `${scheme}:${id}`, registered: true, smpUrl: 'https://smp.example', documentTypes: ['invoice'] }),
  });
  const auth = { authorization: 'Bearer k-live-2', 'content-type': 'application/json' };
  afterAll(() => store.close());

  it('accepts any configured key and rejects near misses', async () => {
    const r = (key: string) => app.request('/v1/participants/0208:0123456749', { headers: { authorization: `Bearer ${key}` } });
    expect((await r('k-live-1')).status).toBe(200);
    expect((await r('k-live-2')).status).toBe(200);
    expect((await r('k-live-')).status).toBe(401);
    expect((await r('k-live-11')).status).toBe(401);
  });

  it('does not send twice when a request is retried with the same Idempotency-Key', async () => {
    const send = () =>
      app.request('/v1/invoices/send', { method: 'POST', headers: { ...auth, 'idempotency-key': 'order-77881' }, body: JSON.stringify(domestic) });
    const first = await send();
    expect(first.status).toBe(202);
    const { id } = (await first.json()) as any;
    const again = await send();
    expect(again.status).toBe(200);
    expect(await again.json()).toMatchObject({ id, replayed: true });
    expect(store.list().filter((r) => r.number === domestic.number)).toHaveLength(1);
  });

  it('answers 409 to a concurrent retry instead of sending a second copy', async () => {
    const send = () =>
      app.request('/v1/invoices/send', {
        method: 'POST',
        headers: { ...auth, 'idempotency-key': 'race-1' },
        body: JSON.stringify({ ...domestic, number: 'R-1' }),
      });
    const statuses = (await Promise.all([send(), send()])).map((r) => r.status).sort();
    expect(statuses).toEqual([202, 409]);
    expect(store.list().filter((r) => r.number === 'R-1')).toHaveLength(1);
  });

  it('lists sent invoices with a cursor and a status filter, without the XML', async () => {
    for (let i = 0; i < 3; i++) {
      await app.request('/v1/invoices/send', { method: 'POST', headers: auth, body: JSON.stringify({ ...domestic, number: `L-${i}` }) });
      await new Promise((r) => setTimeout(r, 5));
    }
    const page1 = (await (await app.request('/v1/invoices?limit=2', { headers: auth })).json()) as any;
    expect(page1.items).toHaveLength(2);
    expect(page1.items[0].number).toBe('L-2');
    expect(page1.items[0].xml).toBeUndefined();
    expect(page1.items[0].idempotencyKey).toBeUndefined();
    const page2 = (await (await app.request(`/v1/invoices?limit=2&before=${encodeURIComponent(page1.next)}`, { headers: auth })).json()) as any;
    expect(page2.items[0].number).toBe('L-0');
    expect((await app.request('/v1/invoices?status=bogus', { headers: auth })).status).toBe(400);
    const queued = (await (await app.request('/v1/invoices?status=queued', { headers: auth })).json()) as any;
    expect(queued.items.every((i: any) => i.status === 'queued')).toBe(true);
  });

  it('persists delivery status updates', async () => {
    const { id } = (await (
      await app.request('/v1/invoices/send', { method: 'POST', headers: auth, body: JSON.stringify({ ...domestic, number: 'P-1' }) })
    ).json()) as any;
    await new Promise((r) => setTimeout(r, 40));
    expect(((await (await app.request(`/v1/invoices/${id}`, { headers: auth })).json()) as any).status).toBe('delivered');
    expect(store.get(id)?.history.map((h) => h.status)).toEqual(['queued', 'delivered']);
  });

  it('rejects oversized bodies with 413', async () => {
    const res = await app.request('/v1/invoices/validate', { method: 'POST', headers: auth, body: JSON.stringify({ ...domestic, note: 'x'.repeat(100_000) }) });
    expect(res.status).toBe(413);
    expect(((await res.json()) as any).error).toMatch(/larger than/);
  });

  it('sets security headers, a request id, JSON 404s and a log line per request', async () => {
    const res = await app.request('/health');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('x-frame-options')).toBe('SAMEORIGIN');
    expect(res.headers.get('x-request-id')).toMatch(/\S{8,}/);
    const missing = await app.request('/nope');
    expect(missing.status).toBe(404);
    expect(await missing.json()).toEqual({ error: 'Not found' });
    expect(lines.at(-1)).toMatchObject({ method: 'GET', path: '/nope', status: 404 });
  });

  it('serves a self-contained docs page under a strict CSP', async () => {
    expect((await app.request('/')).headers.get('location')).toBe('/docs');
    const res = await app.request('/docs');
    expect(res.headers.get('content-type')).toMatch(/text\/html/);
    expect(res.headers.get('content-security-policy')).toContain("default-src 'none'");
    const html = await res.text();
    expect(html).toContain('<title>E-invoicing API</title>');
    expect(html).not.toMatch(/<script[^>]+src=|<link[^>]+href=["']https?:/);
    expect(html).toContain('href="/studio"');
  });

  it('serves Invoice Studio: self-contained, strict CSP, and only calls routes that exist', async () => {
    const res = await app.request('/studio');
    expect(res.status).toBe(200);
    const csp = res.headers.get('content-security-policy') ?? '';
    expect(csp).toContain("default-src 'none'");
    expect(csp).toContain("connect-src 'self'");
    expect(csp).toContain('frame-src blob:');
    const html = await res.text();
    expect(html).toContain('<title>Invoice Studio</title>');
    expect(html).not.toMatch(/<script[^>]+src=|<link[^>]+href=(?!"data:)|https?:\/\/(?!www\.w3\.org)/);
    const script = html.match(/<script>([\s\S]*)<\/script>/)![1];
    expect(() => new Function(script)).not.toThrow();
    // Every API path the page uses is answered by this app (an unknown route would be a JSON 404).
    const paths = [...new Set([...script.matchAll(/'(\/v1\/[\w/-]+)/g)].map((m) => m[1].replace(/\/$/, '')))];
    expect(paths.length).toBeGreaterThan(6);
    for (const p of paths) {
      const post = /validate|ubl$|cii|ksef|facturx|send|parse/.test(p);
      const r = await app.request(p, { method: post ? 'POST' : 'GET', headers: auth, body: post ? '{}' : undefined });
      expect([p, r.status === 404 ? await r.text() : 'ok']).toEqual([p, 'ok']);
    }
  });
});

describe('sandbox Access Point', () => {
  it('keeps reporting status after a restart (a new instance)', async () => {
    const { SandboxAccessPoint } = await import('../src/transport');
    const before = new SandboxAccessPoint(0);
    const ok = await before.send({ id: '1', xml: '', sender: '0208:1', receiver: '0208:0765432146', documentType: 'invoice' });
    const bad = await before.send({ id: '2', xml: '', sender: '0208:1', receiver: '0208:0000009999', documentType: 'invoice' });
    const after = new SandboxAccessPoint(0);
    expect((await after.status(ok.transportId)).status).toBe('delivered');
    expect((await after.status(bad.transportId)).status).toBe('failed');
    expect((await after.status('nonsense')).status).toBe('failed');
  });
});
