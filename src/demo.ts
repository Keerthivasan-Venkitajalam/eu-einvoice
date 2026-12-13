// The browser build of Invoice Studio (`npm run build:demo`): the whole API runs
// inside the page. Requests to /v1/… are answered by the same Hono app the server
// uses, so validation, totals, UBL, CII, parsing and the sandbox delivery behave
// as they do on a server. Nothing leaves the page, and sent invoices live in memory.
import { createApp } from './app';
import { MemoryStore } from './store';
import { SandboxAccessPoint } from './transport';

const app = createApp({
  transport: new SandboxAccessPoint(),
  store: new MemoryStore(),
  maxBodyBytes: Number.POSITIVE_INFINITY,
  log: () => {},
});

const network = globalThis.fetch;
globalThis.fetch = async (input: string | URL | Request, init?: RequestInit) => {
  const path = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  return path.startsWith('/v1/') ? app.request(path, init) : network(input, init);
};
