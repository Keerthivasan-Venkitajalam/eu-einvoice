import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { serve } from '@hono/node-server';
import { createApp } from './app';
import { MemoryStore, SqliteStore, type InvoiceStore } from './store';
import { SandboxAccessPoint } from './transport';
import { AnafEFactura, KsefClient } from './clearance';

// Configuration comes from the environment only (see DEPLOY.md).
const port = Number(process.env.PORT ?? 8787);
const hostname = process.env.HOST ?? '0.0.0.0';
const apiKeys = (process.env.API_KEYS ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const databasePath = process.env.DATABASE_PATH ?? '';
const maxBodyBytes = Number(process.env.MAX_BODY_BYTES ?? 2 * 1024 * 1024);
const log = (e: Record<string, unknown>) => console.log(JSON.stringify({ t: new Date().toISOString(), ...e }));

if (!apiKeys.length) {
  if (process.env.NODE_ENV === 'production' && process.env.ALLOW_OPEN_API !== '1') {
    console.error('API_KEYS is not set. Refusing to start an open API in production (set ALLOW_OPEN_API=1 to override).');
    process.exit(1);
  }
  console.warn('API_KEYS is not set: the API is open (development mode).');
}

let store: InvoiceStore;
if (databasePath) {
  mkdirSync(dirname(databasePath), { recursive: true });
  store = new SqliteStore(databasePath);
} else {
  console.warn('DATABASE_PATH is not set: sent invoices are kept in memory and lost on restart.');
  store = new MemoryStore();
}

// Clearance channels are enabled only when their credentials are configured.
const env = process.env;
const ksefEnv = (['prod', 'demo'].includes(env.KSEF_ENV ?? '') ? env.KSEF_ENV : 'test') as 'test' | 'demo' | 'prod';
const clearance = {
  anaf:
    env.ANAF_CIF && (env.ANAF_ACCESS_TOKEN || env.ANAF_REFRESH_TOKEN)
      ? new AnafEFactura({
          env: env.ANAF_ENV === 'prod' ? 'prod' : 'test',
          cif: env.ANAF_CIF,
          accessToken: env.ANAF_ACCESS_TOKEN,
          refresh: env.ANAF_REFRESH_TOKEN
            ? { clientId: env.ANAF_CLIENT_ID ?? '', clientSecret: env.ANAF_CLIENT_SECRET ?? '', refreshToken: env.ANAF_REFRESH_TOKEN }
            : undefined,
        })
      : undefined,
  ksef:
    env.KSEF_NIP && env.KSEF_TOKEN
      ? new KsefClient({
          env: ksefEnv,
          nip: env.KSEF_NIP,
          token: env.KSEF_TOKEN,
        })
      : undefined,
};

const app = createApp({ transport: new SandboxAccessPoint(), clearance, apiKeys, store, maxBodyBytes, ksefEnv });
const server = serve({ fetch: app.fetch, port, hostname }, (info) =>
  log({
    msg: 'listening',
    port: info.port,
    docs: '/docs',
    store: databasePath || 'memory',
    clearance: Object.keys(clearance).filter((k) => clearance[k as keyof typeof clearance]),
  }),
);

let closing = false;
function shutdown(signal: string) {
  if (closing) return;
  closing = true;
  log({ msg: 'shutting down', signal });
  const done = () => {
    store.close();
    process.exit(0);
  };
  // Stop accepting connections and let in-flight requests finish, but don't hang forever.
  server.close(done);
  setTimeout(done, 10_000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
