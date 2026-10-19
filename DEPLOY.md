# Deploying

The service is one bundled file (`dist/server.mjs`, ~3 MB, including the PDF library) plus the `assets/` folder (fonts and colour profile for Factur-X PDFs) that runs on Node 22.5+ with no `node_modules`, and keeps its data in a single SQLite file.

## Docker (recommended)

```bash
echo "API_KEYS=$(openssl rand -hex 24)" > .env      # keep this file out of git
docker compose up -d --build
curl localhost:8787/health                           # {"ok":true,"transport":"sandbox"}
open http://localhost:8787/docs                      # docs and a validation playground
```

The image is `node:22-alpine` plus the bundle. It runs as the unprivileged `node` user, has a read-only root filesystem in the compose file, drops all Linux capabilities, stores the database on the `einvoice-data` volume (`/data/einvoice.db`), and has a `HEALTHCHECK` on `/health`. On `docker stop` it stops accepting connections, lets in-flight requests finish (up to 10 s) and closes the database cleanly.

## Without Docker

```bash
npm ci && npm run build
NODE_ENV=production API_KEYS=… DATABASE_PATH=/var/lib/einvoice/einvoice.db npm start
```

Put it behind a reverse proxy that terminates TLS (Caddy, nginx, a cloud load balancer). The app sets its own security headers; the proxy only needs to forward requests.

## Configuration

| Variable | Default | Meaning |
|---|---|---|
| `API_KEYS` | none | Comma-separated Bearer tokens. **Required when `NODE_ENV=production`**; the server refuses to start an open API unless `ALLOW_OPEN_API=1`. |
| `DATABASE_PATH` | memory | SQLite file for sent invoices and their delivery history. Without it, data is lost on restart (a warning is printed). |
| `PORT` / `HOST` | `8787` / `0.0.0.0` | Listen address. |
| `MAX_BODY_BYTES` | `2097152` | Larger requests get `413`. |

### Clearance channels (optional)

Each channel is enabled only when its credentials are set; otherwise `/v1/invoices/send` answers `501` for it.

| Variable | Meaning |
|---|---|
| `ANAF_CIF` | Romania: the seller's CIF (digits, no RO prefix) |
| `ANAF_ACCESS_TOKEN` | An ANAF OAuth access token, or instead: |
| `ANAF_CLIENT_ID`, `ANAF_CLIENT_SECRET`, `ANAF_REFRESH_TOKEN` | OAuth app credentials and a refresh token from logincert.anaf.ro (issued after logging in with the qualified certificate registered in SPV) |
| `ANAF_ENV` | `test` (default) or `prod` |
| `KSEF_NIP`, `KSEF_TOKEN` | Poland: the seller's NIP and a KSeF token generated in the KSeF web application for that NIP |
| `KSEF_ENV` | `test` (default), `demo` or `prod` |

Keep these in the same secret store as `API_KEYS`. Start with the test environments; both authorities keep test and production strictly apart.

## Operations

- **Logs:** one JSON line per request on stdout (`t`, `id`, `method`, `path`, `status`, `ms`). The `id` is also returned as the `X-Request-Id` header and in `500` responses, so a user's error report can be matched to a log line. Invoice contents are never logged.
- **Retries:** clients should send an `Idempotency-Key` header with `POST /v1/invoices/send`. A retry with the same key returns the first result (`200`, `"replayed": true`) instead of sending the invoice twice; a retry that arrives while the first is still in progress gets `409`.
- **Backups:** the database is one file in WAL mode. Back it up with `sqlite3 einvoice.db ".backup backup.db"` (safe while running) or snapshot the volume. Belgian law requires keeping invoices for 10 years; the UBL of every sent invoice is stored and served at `/v1/invoices/{id}/ubl`.
- **Scaling:** SQLite means one instance. That handles a lot (every request is a few milliseconds of CPU), but for several instances implement `InvoiceStore` (`src/store.ts`, five methods) on Postgres.
- **Rotating keys:** add the new key to `API_KEYS`, restart, move clients over, then remove the old key.

## Before sending real invoices

Only a sandbox Access Point ships (`src/transport.ts`). Real delivery on Peppol needs a certified Access Point: either a partner AP's API behind the `AccessPointProvider` interface, or your own AP (OpenPeppol membership, the Belgian Peppol Authority's agreement, AS4 testing, Peppol PKI certificates).
