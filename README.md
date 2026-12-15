<div align="center">

# eu-einvoice

### One JSON invoice, every format the EU mandates

Peppol BIS, XRechnung, Factur-X/ZUGFeRD, Romania's CIUS-RO and Poland's KSeF FA(3), checked against the official validators, with an Invoice Studio front end.

[![version](https://img.shields.io/badge/version-1.4.0-blue?style=for-the-badge)](CHANGELOG.md)
[![license](https://img.shields.io/badge/license-MIT-green?style=for-the-badge)](LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Node.js](https://img.shields.io/badge/Node.js-22-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)](https://nodejs.org)
[![EN 16931](https://img.shields.io/badge/EN%2016931-validated-003399?style=for-the-badge)](#what-is-verified)
[![Docker](https://img.shields.io/badge/Docker-ready-2496ED?style=for-the-badge&logo=docker&logoColor=white)](DEPLOY.md)
[![CI](https://img.shields.io/github/actions/workflow/status/Keerthivasan-Venkitajalam/eu-einvoice/ci.yml?branch=main&style=for-the-badge&label=CI)](https://github.com/Keerthivasan-Venkitajalam/eu-einvoice/actions/workflows/ci.yml)
[![Ask DeepWiki](https://img.shields.io/badge/Ask-DeepWiki-1F6FEB?style=for-the-badge&logo=data:image/svg%2bxml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0id2hpdGUiPjxwYXRoIGQ9Ik00IDRoMTF2MmgtMTF6TTQgOWgxNnYyaC0xNnpNNCAxNGgxNnYyaC0xNnpNNCAxOWgxMXYyaC0xMXoiLz48L3N2Zz4=&logoColor=white)](https://deepwiki.com/Keerthivasan-Venkitajalam/eu-einvoice)

**[Try the Studio](https://keerthivasan-venkitajalam.github.io/eu-einvoice/)** • [Studio](#invoice-studio) • [Verified](#what-is-verified) • [API](#api) • [Run](#run) • [Limits](#what-this-is-not-yet)

</div>

---

JSON in, validated **EN 16931** e-invoices out, in every format the 2026 EU mandates use:

| Market (status, Oct 2026) | Format | Endpoint |
|---|---|---|
| Belgium (B2B mandatory since Jan 2026), Netherlands, Nordics, cross-border | Peppol BIS Billing 3.0, UBL | `POST /v1/invoices/ubl` |
| Germany (receiving since 2025; issuing from 2027/2028; public sector) | XRechnung 3.0, UBL or CII | `profile: "xrechnung"` + `/ubl` or `/cii` |
| France (reform live since Sept 2026) and Germany | Factur-X 1.09 / ZUGFeRD 2.5 (the identifiers are unchanged since 1.07), all five profiles (MINIMUM, BASIC WL, BASIC, EN 16931, EXTENDED): PDF/A-3 with the CII inside | `POST /v1/invoices/facturx?profile=…` |
| Romania (RO e-Factura, B2B mandatory) | CIUS-RO 1.0.1 UBL, sent to ANAF's SPV | `profile: "ro"` + `/ubl`; `/send` goes to ANAF |
| Poland (KSeF mandatory since Feb/Apr 2026) | FA(3) XML (schema 1-0E), encrypted and sent through the KSeF 2.0 API; the official verification QR codes (KOD I, and the signed KOD II for offline invoices) | `POST /v1/invoices/ksef`; `/send?channel=ksef`; `/v1/invoices/{id}/ksef-qr` |
| Peppol post-award (buyer → seller) | Peppol Invoice Response 3.1 (T111): received, in process, under query, conditionally accepted, rejected, approved, paid, with reasons and requested actions | `POST /v1/invoice-responses`; `POST /v1/inbound/invoice-response` |
| Inbound, any EN 16931 syntax | UBL, CII or a Factur-X / ZUGFeRD PDF → JSON, rules and recomputed totals | `POST /v1/inbound/validate` |

Clients send one simple JSON invoice; the engine computes every total and the VAT breakdown with exact decimal arithmetic, checks the business rules for the chosen profile, and emits documents that pass the official validation artefacts.

### Invoice Studio

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/studio-dark.png">
  <img alt="Invoice Studio: an invoice form with live totals, a passing rule check and a UBL preview" src="docs/studio-light.png" width="900">
</picture>

Open `/studio` on any running server for a working front end to the API. Fill in an invoice and the totals, VAT breakdown and every business rule update as you type. Each problem links to the field it is about, and the field turns red. You can preview the result as UBL, CII or a Factur-X PDF, then copy or download it.

**Send** goes through the configured channel with an idempotency key. The page then follows the delivery live (queued, sent, delivered) and shows the stored document read back through the engine's own parser. The draft is kept in your browser, and the invoice number advances after each send.

**Check an invoice** works the other way round. Drop in a received UBL, CII or Factur-X PDF and the Studio shows:
- the verdict, with every rule issue;
- the document as the parser read it;
- every stated total, recomputed from the lines.

Below, a CII file whose amount due was changed by 18 euros is caught by BR-CO-16. **Open in editor** loads a received invoice into the form, so it can be corrected and generated again.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/studio-check-dark.png">
  <img alt="Checking a received CII invoice: the amount due was changed, and rule BR-CO-16 reports that 2486.56 does not match the 2468.56 the lines add up to" src="docs/studio-check-light.png" width="900">
</picture>

The Studio is one self-contained page under a strict Content-Security-Policy. It loads nothing from other sites and only calls this server's API.

#### The Studio without a server

`npm run build:demo` writes `dist/studio-demo.html`: the same Studio with the engine compiled into the page. It is one file of about 670 kB that makes no network requests, so you can open it from disk or put it on any static host. Composing, rule checks, UBL, CII, checking received files (Factur-X PDFs included) and sandbox sending all work. Only generating Factur-X PDFs still needs the server. A test checks that it returns byte-identical results to the server for every invoice in the fixtures.

## What is verified

The test suite (256 tests) checks generated invoices against the official artefacts, not just against itself:

| Check | Source |
|---|---|
| UBL 2.1 XSD (element order, data types) | OASIS `os-UBL-2.1` schemas, run with libxml2 (WASM) |
| CII D16B XSD | UN/CEFACT schemas from the CEN repository, libxml2 |
| EN 16931 business rules, UBL and CII (BR-…, BR-CO-…, BR-CL-…) | CEN validation artefacts v1.3.17, run with SaxonJS |
| Peppol BIS Billing 3.0 rules (PEPPOL-EN16931-R…) | OpenPeppol Schematron v3.0.20, compiled with SchXslt 1.10.1, run with SaxonJS |
| XRechnung 3.0 rules (BR-DE-…), UBL and CII | KoSIT xrechnung-schematron 2.6.0 (XRechnung 3.0.2, Sept 2026) |
| Factur-X PDF: PDF/A-3b and the embedded XML, all five profiles | Mustang 2.26.0 (the ZUGFeRD reference validator, with veraPDF); runs when Java is installed |
| Factur-X profile XSDs (MINIMUM … EXTENDED) | Factur-X 1.09 / ZUGFeRD 2.5 schemas shipped inside Mustang |
| Factur-X 1.09.2 business rules, every VAT case | Mustang 2.26.0 bundles only the ZUGFeRD 2.5 (Factur-X 1.09.2) Schematron. Swept over all 7 VAT scenarios × 5 profiles, warnings included: EXTENDED now repeats the VAT exemption reason on lines and allowances, as the 1.09 `BR-FXEXT-*-08rev` rules expect, and passes with 0 failed rules for every exempt category once a delivery date is given |
| RO e-Factura rules (BR-RO-…) | ANAF's CIUS-RO Schematron 1.0.9, SHA-256-pinned (EUPL 1.2) |
| KSeF FA(3) schema | Ministry of Finance, `CIRFMF/ksef-docs` (MIT), with its base type schemas |
| KSeF QR codes | The link formats and example in the Ministry of Finance's `kody-qr.md`; KOD II signatures verified with the public key (RSASSA-PSS, 32-byte salt; ECDSA P-256 in IEEE P1363 form); every code decoded back by an independent reader (jsQR) |
| Peppol Invoice Response (T111) | UBL 2.1 ApplicationResponse XSD and the Peppol T111 Schematron from the post-award release (SHA-256-pinned), on our output and on all 13 official use-case examples, which also round-trip through the parser |
| KSeF client crypto | A mock implementing the documented protocol decrypts the RSA-OAEP token and AES-256-CBC invoice, checks hashes and sizes, and schema-validates what arrives |
| ANAF client | Replays the response bodies from ANAF's published e-Factura API specification |
| Round trips | Every fixture parses back to the same invoice from UBL, CII and Factur-X |
| Totals | Hand-computed fixtures |

Results: all seven Peppol document types pass UBL XSD, CEN and Peppol rules and also pass as CII (XSD + CEN). Every Factur-X profile passes its XSD and Mustang (PDF/A-3b plus the profile's Schematron), also when the invoice contains text the embedded fonts cannot draw (CJK, emoji), which the visible page shows as "?" while the XML keeps it exactly. The Romanian invoices (domestic, Bucharest sector address; EUR export with VAT in RON) pass ANAF's Schematron. The Polish invoices (23 %/8 %/exempt; intra-EU supply in EUR with PLN VAT; a KOR correction) pass the FA(3) schema, and the schema harness rejects planted faults. Schematron results count both failed asserts and fired reports (CIUS-RO writes many rules as reports; counting only asserts would have hidden them). The XRechnung invoice to a German public buyer passes KoSIT in both syntaxes. The Factur-X PDFs pass Mustang: veraPDF PDF/A-3b compliant (3,000+ assertions, none failed) and the Factur-X EN 16931 Schematron (0 failed). The harness catches planted faults: a tampered total (BR-CO-16, in UBL and in inbound CII), a missing German seller contact (BR-DE-2), mis-ordered elements, missing buyer reference and profile id.

Seven document types pass all three with zero failed assertions: domestic Belgian invoice (two VAT rates, line and document allowances, a charge, base quantities, prepayment), credit note, reverse charge (AE), intra-Community supply (K), export (G), exempt (E) mixed with zero-rated and standard, and not subject to VAT (O). The tests also confirm the harness itself works: a tampered total trips BR-CO-16, mis-ordered elements fail the XSD, and removing the buyer reference and corrupting the profile id trip PEPPOL-EN16931-R003 and R007.

Participant lookup was checked live against production Peppol: a Belgian enterprise number resolves through the SML to its SMP and lists the BIS 3.0 document types it accepts.

## API

Every invoice body may carry `"profile": "peppol" | "xrechnung" | "en16931"` (default `peppol`). The profile sets the specification identifier and which extra rules apply: Peppol's (buyer reference or order reference, electronic addresses) or Germany's BR-DE rules (Leitweg-ID as buyer reference, seller contact with phone and email, seller and buyer post codes, payment instructions with an IBAN for transfers, seller VAT id). For `en16931` the electronic addresses are optional.

| Method | Path | Does |
|---|---|---|
| POST | `/v1/invoices/validate` | Business-rule check plus computed totals |
| POST | `/v1/invoices/ubl` | UBL XML (`?format=json` for `{ xml, totals }`); 422 with rule ids if invalid |
| POST | `/v1/invoices/cii` | UN/CEFACT CII D16B XML, same options |
| POST | `/v1/invoices/facturx` | Factur-X / ZUGFeRD PDF: a designed A4 invoice in Inter, PDF/A-3b, with `factur-x.xml` attached. `?profile=MINIMUM\|BASIC-WL\|BASIC\|EN16931\|EXTENDED` (default EN16931) |
| POST | `/v1/invoices/ksef` | Polish FA(3) XML for KSeF; a credit note becomes a correction (KOR, difference method). `?format=json` adds `verification`: the KOD I link and QR for the invoice's printed or PDF form |
| POST | `/v1/invoices/send` | Validate, generate and send; returns an id. Peppol by default, ANAF for `profile: "ro"`, KSeF with `?channel=ksef` (channels are enabled by configuration, see DEPLOY.md). Send an `Idempotency-Key` header so retries never send twice |
| GET | `/v1/invoices` | Sent invoices, newest first (`?status=`, `?limit=`, `?before=` cursor) |
| GET | `/v1/invoices/{id}` | Delivery status and history |
| GET | `/v1/invoices/{id}/ubl` | The UBL that was sent |
| GET | `/v1/invoices/{id}/ksef-qr` | KSeF verification QR (KOD I) of an invoice sent to KSeF, as SVG (`?format=json` for the link), captioned with the KSeF number once KSeF assigns it and `OFFLINE` before |
| POST | `/v1/invoice-responses` | Peppol Invoice Response (T111) UBL from JSON; checks rules PEPPOL-T111-R001…R007 first |
| POST | `/v1/inbound/invoice-response` | A buyer's Invoice Response: parsed, checked, and recorded on the invoice it answers (same number, sent to that buyer); `GET /v1/invoices/{id}` then shows `businessStatus` |
| POST | `/v1/inbound/parse` | UBL, CII or Factur-X / ZUGFeRD PDF → the JSON model (`/v1/ubl/parse` is an alias) |
| POST | `/v1/inbound/validate` | Inbound document: business rules for its profile and a recomputation of its stated totals; reports `syntax` and `profile` (`/v1/ubl/validate` is an alias) |
| GET | `/v1/participants/{scheme:id}?lookup=true` | Identifier check; with `lookup`, a live Peppol SML/SMP query |
| GET | `/openapi.json` | OpenAPI 3.1 description |
| GET | `/docs` | Docs page with a live validation playground (no third-party scripts) |
| GET | `/studio` | Invoice Studio: compose, validate, preview, send and track invoices (no third-party scripts) |

Errors carry the rule id, a JSON path and a readable message:

```json
{ "rule": "BE-0208", "path": "seller.endpoint.id",
  "message": "A 0208 endpoint must be a valid 10-digit Belgian enterprise number, without \"BE\", dots or spaces." }
```

Example request body: see `tests/fixtures.ts` (`domestic`). Exemption texts for AE, K, G and O are filled in automatically (VATEX codes), so clients don't need to know them.

## Run

```bash
npm install
npm run dev                     # http://localhost:8787/studio and /docs (open API, in-memory store)
npm run rules                   # one-time: fetch CEN rules (UBL+CII), UBL and CII XSDs, Peppol and KoSIT Schematrons, Mustang into vendor/
npx tsx scripts/samples.ts      # sample UBL, CII, XRechnung, Factur-X, CIUS-RO and FA(3) files in out/
npm test
npm run typecheck
npm run lint                    # Biome; npm run format fixes
npm run check                   # lint, typecheck, tests with coverage gates and build: what CI runs
npm run sbom                    # CycloneDX SBOM of the shipped dependencies
```

Production: `docker compose up -d` (put `API_KEYS=…` in `.env`), or `npm run build && npm start`. See **[DEPLOY.md](DEPLOY.md)** for configuration, backups and operations.

What was checked for deployment:

- The Docker image (multi-stage, `node:22-alpine` plus one ~3 MB bundled file and the `assets/` folder, no `node_modules`; rebuilt and re-verified on 15 Oct 2026 with every format: all Factur-X profiles from the container pass Mustang, KSeF and CIUS-RO generation work; the 1.2.0 image was rebuilt the same day and its KSeF QR, Invoice Response and inbound-response endpoints checked in the hardened container; the 1.3.0 image was rebuilt on 17 Oct 2026 and an EXTENDED invoice from it passes Mustang with 0 failed rules) builds and runs as the unprivileged `node` user with a read-only filesystem and all capabilities dropped. It turns `healthy` through its health check, stops cleanly on `SIGTERM` in under a second (exit code 0), and invoices sent before a restart are still there afterwards. `docker compose up` gives the same result.
- In production mode the server refuses to start without `API_KEYS`.
- Tests cover both stores (memory and SQLite, including surviving a restart and the unique idempotency key), idempotent retries and concurrent retries (`409`), listing with cursor and status filter, `413` on oversized bodies, security headers, request ids, JSON 404s, structured logs, constant-time key checks, and the docs page's strict Content-Security-Policy.

## Layout

```
src/decimal.ts      exact BigInt decimal maths, XPath rounding
src/calc.ts         EN 16931 calculation model (line nets, VAT breakdown, totals)
src/validate.ts     EN 16931, Peppol and Belgian rules → { errors, warnings }
src/profiles.ts     Peppol / XRechnung / EN 16931 / CIUS-RO identifiers
src/ksef.ts         Polish FA(3) writer and checks (NIP, rate bands, KOR corrections)
src/ksef-qr.ts      KSeF verification links (KOD I, signed KOD II) and QR codes as SVG
src/clearance.ts    ANAF RO e-Factura and KSeF 2.0 clients (same interface as Peppol)
src/invoice-response.ts  Peppol Invoice Response 3.1 (T111): writer, reader, rules
src/facturx-profiles.json  per-profile element allow-lists derived from the Factur-X XSDs
src/ubl.ts          UBL 2.1 invoice / credit note writer (BIS 3.0 element order)
src/cii.ts          UN/CEFACT CII D16B writer
src/facturx.ts      Factur-X / ZUGFeRD PDF/A-3 (pdf-lib), with XMP and output intent
src/parse.ts        UBL → JSON
src/parse-cii.ts    CII and Factur-X / ZUGFeRD PDF → JSON; format detection
src/xml.ts          small XML builder shared by the writers
src/identifiers.ts  Belgian enterprise/VAT numbers, IBAN, Peppol SML hostname
src/peppol.ts       participant discovery (NAPTR → SMP → document types)
src/transport.ts    Access Point interface + sandbox
src/store.ts        sent-invoice store: SQLite (node:sqlite) or memory
src/app.ts          HTTP API (Hono): auth, idempotency, limits, logging
src/docs.ts         self-contained docs page and playground
src/studio.ts       Invoice Studio, the self-contained web front end
src/demo.ts         the API inside the page, for the serverless build (scripts/build-demo.mjs)
src/server.ts       configuration from the environment, graceful shutdown
```

## What this is not (yet)

These come from the product plan and are deliberately outside this codebase:

- **Delivery date.** Factur-X 1.08 and later expect a machine-readable delivery or service date. EN 16931 does not require one, so the engine does not invent it: invoices without `delivery.date` or `period` get the warning `FX-DELIVERY-DATE` (in `warnings` for CII, and in the `X-Invoice-Warnings` header of Factur-X PDFs), and their CII has an empty delivery block, which the validators flag as a warning (PEPPOL-EN16931-R008).
- **Sending on the real Peppol network.** That requires a certified Access Point: OpenPeppol membership, the Belgian Peppol Authority's agreement, AS4 conformance testing and Peppol PKI certificates. `transport.ts` defines the interface; plug in a partner Access Point's API or your own AP. Only a sandbox ships.
- **Full rule coverage at runtime.** The server implements the rules that apply to client-supplied data (totals are computed, so the arithmetic rules hold by construction). The official CEN and Peppol Schematrons run in the test suite, not the server, because SaxonJS is free but not open source.
- **France's platform connection and French-specific rules.** French invoices must travel through an accredited platform (Plateforme Agréée). The connection standard (AFNOR XP Z12-013) and the French profile rules (XP Z12-012, BR-FR) are AFNOR publications sold under terms that forbid processing by AI systems, and the free DGFiP specification package was offline during this work, so neither was implemented. Factur-X files in every profile are produced and validated here; an accredited platform takes them from there.
- **Live clearance runs.** The ANAF and KSeF clients have not talked to the real services: they need the taxpayer's own credentials (an ANAF OAuth token tied to a qualified certificate registered in SPV; a KSeF token issued in the KSeF web application). Their tests use ANAF's published responses and a mock that implements KSeF's documented cryptography. Run them first against ANAF's and KSeF's test environments (`ANAF_ENV=test`, `KSEF_ENV=test`).
- **KSeF scope.** FA(3) covers domestic VAT, intra-EU supplies, exports, exempt and reverse-charge lines and corrections. Not covered: advance invoices (ZAL/ROZ), margin schemes, split payment (MPP) marking, submitting in KSeF offline modes (the KOD II link for offline invoices is produced, given the Offline certificate's key), batch sessions and downloading UPO receipts. Document-level allowances are refused for KSeF; put them on the lines.
- **Spain's Verifactu**, **Italy's FatturaPA**, the **2028 Belgian e-reporting**, OCR of paper invoices and **SEPA Request-to-Pay** are later phases. Card and direct-debit payment details (BG-18, BG-19) are not modelled.
- **Factur-X PDF size.** The fonts are embedded whole (about 630 KB per PDF), because pdf-lib's subsetter drops glyphs from Inter: the result still validated, but the text was invisible. This was caught by looking at the rendered page, not by the validators.
- **Multi-instance storage.** Sent invoices and their UBL are kept in SQLite (one instance). Several instances need a Postgres `InvoiceStore`; Belgium requires 10-year retention, so plan backups (see DEPLOY.md).

## Contributing, security and conduct

- **Contributing:** see [CONTRIBUTING.md](CONTRIBUTING.md). `npm run check` runs every check CI runs; commits are signed off (DCO).
- **Security:** report vulnerabilities privately, as described in [SECURITY.md](SECURITY.md). Releases carry build provenance attestations; CI actions are pinned to commit SHAs; CodeQL, OpenSSF Scorecard, dependency review and Dependabot run on the repository.
- **Conduct:** [Contributor Covenant 2.1](CODE_OF_CONDUCT.md).
- **Changes:** [CHANGELOG.md](CHANGELOG.md).

## Licence

MIT. Third-party components are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). The CEN validation artefacts and ANAF's CIUS-RO Schematron fetched by `npm run rules` are EUPL 1.2, the OASIS schemas carry the OASIS licence, the KoSIT rules and Mustang are Apache 2.0, and the KSeF schemas and OpenAPI file are MIT (Polish Ministry of Finance); all stay in the git-ignored `vendor/` folder. `tests/keys/` holds a self-signed RSA key used only by the KSeF mock. Bundled in `assets/`: Inter and Inter Tight (SIL OFL 1.1, `INTER-OFL.txt`) and the compact sRGB profile (CC0, `COMPACT-ICC-LICENSE`). pdf-lib and fontkit are MIT.

Note: `0208:0123456749` (the classic Belgian example number used in the fixtures) is actually registered on production Peppol by someone. The tests never send anything, but don't use it for real deliveries.
