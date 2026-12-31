<div align="center">

# eu-einvoice

### One invoice in. Every country's own out.

Peppol BIS, XRechnung, Factur-X/ZUGFeRD, Croatia's eRačun, Romania's CIUS-RO and Poland's KSeF FA(3), checked against the official validators, with an Invoice Studio front end.

[![version](https://img.shields.io/badge/version-1.6.0-blue?style=for-the-badge)](CHANGELOG.md)
[![license](https://img.shields.io/badge/license-MIT-green?style=for-the-badge)](LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Node.js](https://img.shields.io/badge/Node.js-22-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)](https://nodejs.org)
[![EN 16931](https://img.shields.io/badge/EN%2016931-validated-003399?style=for-the-badge)](#what-is-verified)
[![Docker](https://img.shields.io/badge/Docker-ready-2496ED?style=for-the-badge&logo=docker&logoColor=white)](DEPLOY.md)
[![CI](https://img.shields.io/github/actions/workflow/status/Keerthivasan-Venkitajalam/eu-einvoice/ci.yml?branch=main&style=for-the-badge&label=CI)](https://github.com/Keerthivasan-Venkitajalam/eu-einvoice/actions/workflows/ci.yml)
[![Ask DeepWiki](https://img.shields.io/badge/Ask-DeepWiki-1F6FEB?style=for-the-badge&logo=data:image/svg%2bxml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0id2hpdGUiPjxwYXRoIGQ9Ik00IDRoMTF2MmgtMTF6TTQgOWgxNnYyaC0xNnpNNCAxNGgxNnYyaC0xNnpNNCAxOWgxMXYyaC0xMXoiLz48L3N2Zz4=&logoColor=white)](https://deepwiki.com/Keerthivasan-Venkitajalam/eu-einvoice)

**[Write an invoice](https://keerthivasan-venkitajalam.github.io/eu-einvoice/studio/)** • [Website](https://keerthivasan-venkitajalam.github.io/eu-einvoice/) • [Studio](#invoice-studio) • [Verified](#what-is-verified) • [API](#api) • [Run](#run) • [Limits](#what-this-is-not-yet)

</div>

https://github.com/user-attachments/assets/22552a1b-c69a-4c04-b6f7-6d0b7ae85c67

The 00:00, 2:24 with sound. [How it was made](promo/film/WHY.md)

---

JSON in, validated **EN 16931** e-invoices out, in every format below:

| Market | Format | Endpoint |
|---|---|---|
| Belgium, Netherlands, Nordics, Slovakia, cross-border | Peppol BIS Billing 3.0, UBL | `POST /v1/invoices/ubl` |
| Germany | XRechnung 3.0, UBL or CII | `profile: "xrechnung"` + `/ubl` or `/cii` |
| France and Germany | Factur-X 1.10 / ZUGFeRD 2.6, all five profiles (MINIMUM, BASIC WL, BASIC, EN 16931, EXTENDED): PDF/A-3 with the CII inside | `POST /v1/invoices/facturx?profile=…` |
| Croatia | eRačun, HR CIUS 2025 with its extension, UBL; KPD 2025 product codes | `profile: "hr"` + `/ubl`; `GET /v1/codes/kpd` |
| Romania | CIUS-RO 1.0.1 UBL, sent to ANAF's SPV | `profile: "ro"` + `/ubl`; `/send` goes to ANAF |
| Poland | FA(3) XML (schema 1-0E), encrypted and sent through the KSeF 2.0 API; the official verification QR codes (KOD I, and the signed KOD II for offline invoices) | `POST /v1/invoices/ksef`; `/send?channel=ksef`; `/v1/invoices/{id}/ksef-qr` |
| Peppol post-award (buyer → seller) | Peppol Invoice Response 3.1 (T111): received, in process, under query, conditionally accepted, rejected, approved, paid, with reasons and requested actions | `POST /v1/invoice-responses`; `POST /v1/inbound/invoice-response` |
| Inbound, any EN 16931 syntax | UBL, CII or a Factur-X / ZUGFeRD PDF → JSON, rules and recomputed totals | `POST /v1/inbound/validate` |

#### What the law asks for (checked 31 December 2026)

| Country | Now | Next |
|---|---|---|
| Belgium | Structured invoices between businesses [since 1 January 2026](https://einvoice.belgium.be/en/article/structured-electronic-invoices-between-companies-are-compulsory-2026) | Reporting to the tax administration is announced as a later phase; we found no adopted date |
| Croatia | eRačun between VAT-registered businesses [since 1 January 2026](https://porezna.gov.hr/fiskalizacija/bezgotovinski-racuni/eracun) | From 1 January 2027 [businesses outside VAT issue them too](https://porezna-uprava.gov.hr/hr/izdavanje-i-primanje-eracuna-i-fiskalizacija-eracuna/8047), and [the KPD code list changes](https://porezna.gov.hr/fiskalizacija/bezgotovinski-racuni/bezgotovinski-racuni-novosti/o/izmjene-kpd-sijecanj-2027) |
| France | Everyone receives; large and mid-size companies issue since 1 September 2026 | Small businesses issue from [1 September 2027](https://www.economie.gouv.fr/tout-savoir-sur-la-facturation-electronique-pour-les-entreprises) |
| Germany | Everyone receives since 2025; paper and plain PDF still allowed until 31 December 2026 | Issuing from 1 January 2027 above €800,000 turnover in the year before, [from 1 January 2028 for all](https://www.bundesfinanzministerium.de/Content/DE/FAQ/e-rechnung.html) |
| Poland | KSeF since 1 February and 1 April 2026 | From [1 January 2027](https://ksef.podatki.gov.pl/etapy-wdrozenia-ksef/) also for the smallest firms (up to 10,000 zł invoiced a month) |
| Romania | RO e-Factura is [mandatory between businesses](https://ec.europa.eu/digital-building-blocks/sites/spaces/DIGITAL/pages/467108898/eInvoicing+in+Romania) | |
| Slovakia | Voluntary | Domestic invoices over Peppol [from 1 January 2027](https://ec.europa.eu/digital-building-blocks/sites/spaces/DIGITAL/pages/467108899/eInvoicing+in+Slovakia) |
| Spain (not covered here) | | Verifactu was postponed again: [Real Decreto-ley 43/2026](https://www.boe.es/buscar/act.php?id=BOE-A-2026-24701) ties it to the last phase of the B2B e-invoicing rules |

This is a summary for developers, not tax advice.

Clients send one simple JSON invoice; the engine computes every total and the VAT breakdown with exact decimal arithmetic, checks the business rules for the chosen profile, and emits documents that pass the official validation artefacts.

### Invoice Studio

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/studio-dark.png">
  <img alt="Invoice Studio: the form on the left, the finished invoice as the customer sees it on the right, and a line saying that every rule passes" src="docs/studio-light.png" width="900">
</picture>

Open `/studio` on any running server. It starts with a finished example, so there is something to look at; **Start my own invoice** gives an empty form with the country, currency, VAT rate and format taken from your browser's language.

- **The invoice as your customer sees it** is on the right and changes as you type, with the UBL, the CII and the Factur-X PDF one click away. It prints on one clean page.
- **Every rule is checked while you type.** Empty fields are listed as "to fill in", mistakes as "to correct". Each is written in plain words, links to its field, and shows the official rule number for whoever needs it.
- **Six finished examples**: Belgium, Germany, France, Croatia, Romania and Poland. A link can open one: `/studio#ksef`, `/studio#hr`, `/studio#check`. The form shows only the fields that format needs.
- **Numbers can be typed as usual.** `1.250,50`, `0,45` and `BE 0123.456.749` are all understood, and the electronic address follows from the VAT number.
- **Next invoice** keeps your business details and counts the number on.
- Light and dark, phone and desktop, keyboard and screen reader.

For Croatia, product codes are found by number or by Croatian words, with or without accents:

<img alt="A Croatian invoice in the Studio: typing 'strukovno obrazovanje' in the product code field lists matching KPD 2025 codes, and the panel on the right says what is still missing" src="docs/studio-croatia.png" width="900">

**Send** goes through the configured channel with an idempotency key. The page follows the delivery (queued, sent, delivered) and shows the stored document read back through the engine's own parser. Without a real channel it is a rehearsal, and the button says so. The draft stays in your browser.

**Check a file** works the other way round. Drop in a received UBL, CII or Factur-X PDF and see the invoice itself, whether it follows the rules, and whether its totals match its lines. Below, a CII file whose amount due was raised by 18 euros. **Open in the editor** loads a received invoice into the form.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/studio-check-dark.png">
  <img alt="Checking a received CII invoice: the amount to pay was changed, and rule BR-CO-16 reports that the file says 2486.56 while its lines add up to 2468.56" src="docs/studio-check-light.png" width="900">
</picture>

The Studio is one self-contained page under a strict Content-Security-Policy. It loads nothing from other sites and only calls this server's API.

#### The Studio without a server

[Open it](https://keerthivasan-venkitajalam.github.io/eu-einvoice/studio/), or make it yourself: `npm run build:demo` writes `dist/studio-demo.html`, the same Studio with the engine compiled into the page. It is one file of about 3.3 MB (the fonts of the PDF are inside) that makes no network requests, so you can open it from disk or put it on any static host. Composing, rule checks and every file work as on a server: UBL, CII, the Factur-X PDF and Poland's FA(3), byte for byte the same, which a test checks. Received files are checked there, too. Sending is a rehearsal.

## What is verified

The test suite (417 tests) checks generated invoices against the official artefacts, not just against itself:

| Check | Source |
|---|---|
| UBL 2.1 XSD (element order, data types) | OASIS `os-UBL-2.1` schemas, run with libxml2 (WASM) |
| CII D16B XSD | UN/CEFACT schemas from the CEN repository, libxml2 |
| EN 16931 business rules, UBL and CII (BR-…, BR-CO-…, BR-CL-…) | CEN validation artefacts v1.3.17, run with SaxonJS |
| Peppol BIS Billing 3.0 rules (PEPPOL-EN16931-R…) | OpenPeppol Schematron 3.0.22 (in force) and [3.1.0](https://docs.peppol.eu/poacc/billing/3.0/2026-Q4/release-notes/) (mandatory from 22 February 2027), both SHA-256-pinned, compiled with SchXslt 1.10.1, run with SaxonJS. Every document must pass both |
| Peppol national and identifier rules | For ten sellers' countries (BE, DE, DK, IS, IT, LU, NL, NO, SE, SK) a valid invoice, then one fault at a time: the engine and the official 3.1.0 Schematron must name the same rules (a second finding for the same fault aside). The nine official 3.1.0 examples are accepted and survive a round trip |
| Croatian rules (HR-BR-…) and the HRFISK20Data extension | The Tax Administration's validators of 13 March 2026 and [21 December 2026](https://porezna.gov.hr/fiskalizacija/api/dokumenti/225), and its XSD, kept in [`vendor/hr`](vendor/hr/README.md). 15 planted faults are named the same by engine and validator, again leaving second findings aside. Of the 20 official examples, the 17 of a type the engine writes are read, checked and written again |
| XRechnung 3.0 rules (BR-DE-…), UBL and CII | KoSIT xrechnung-schematron 2.6.0 (XRechnung 3.0.2, the [current version](https://xeinkauf.de/xrechnung/versionen-und-bundles/)) |
| Factur-X PDF: PDF/A-3b and the embedded XML, all five profiles | Mustang 2.27.0 (the ZUGFeRD reference validator, with veraPDF); runs when Java is installed |
| Factur-X profile XSDs (MINIMUM … EXTENDED) | [Factur-X 1.10 / ZUGFeRD 2.6](https://fnfe-mpe.org/factur-x/factur-x_en/) schemas shipped inside Mustang |
| Factur-X 1.10 business rules, every VAT case | Mustang 2.27.0 with the ZUGFeRD 2.6 (Factur-X 1.10) Schematron, over all 7 VAT scenarios × 5 profiles, warnings included: 0 failed rules once a delivery date is given |
| RO e-Factura rules (BR-RO-…) | ANAF's CIUS-RO Schematron 1.0.9, SHA-256-pinned (EUPL 1.2). ANAF's page could not be reached on 28 December 2026, so whether a newer package exists is not confirmed |
| KSeF FA(3) schema | Ministry of Finance, `CIRFMF/ksef-docs` (MIT), with its base type schemas |
| KSeF QR codes | The link formats and example in the Ministry of Finance's `kody-qr.md`; KOD II signatures verified with the public key (RSASSA-PSS, 32-byte salt; ECDSA P-256 in IEEE P1363 form); every code decoded back by an independent reader (jsQR) |
| Peppol Invoice Response (T111) | UBL 2.1 ApplicationResponse XSD and the Peppol T111 Schematron from the post-award release (SHA-256-pinned), on our output and on all 13 official use-case examples, which also round-trip through the parser |
| KSeF client crypto | A mock implementing the documented protocol decrypts the RSA-OAEP token and AES-256-CBC invoice, checks hashes and sizes, and schema-validates what arrives |
| ANAF client | Replays the response bodies from ANAF's published e-Factura API specification |
| Round trips | Every fixture parses back to the same invoice from UBL, CII and Factur-X |
| Totals | Hand-computed fixtures |

Results: all seven Peppol document types pass UBL XSD, CEN and Peppol rules and also pass as CII (XSD + CEN). Every Factur-X profile passes its XSD and Mustang (PDF/A-3b plus the profile's Schematron), also when the invoice contains text the embedded fonts cannot draw (CJK, emoji), which the visible page shows as "?" while the XML keeps it exactly. The five Croatian invoices (two VAT rates, a deposit passed on outside VAT, a business outside VAT, a reverse charge, a credit note) pass the UBL XSD, the extension XSD, the CEN rules and both Croatian validators. The Romanian invoices (domestic, Bucharest sector address; EUR export with VAT in RON) pass ANAF's Schematron. The Polish invoices (23 %/8 %/exempt; intra-EU supply in EUR with PLN VAT; a KOR correction) pass the FA(3) schema, and the schema harness rejects planted faults. Schematron results count both failed asserts and fired reports (CIUS-RO writes many rules as reports; counting only asserts would have hidden them). The XRechnung invoice to a German public buyer passes KoSIT in both syntaxes. The Factur-X PDFs pass Mustang: veraPDF PDF/A-3b compliant (3,000+ assertions, none failed) and the Factur-X EN 16931 Schematron (0 failed). The harness catches planted faults: a tampered total (BR-CO-16, in UBL and in inbound CII), a missing German seller contact (BR-DE-2), mis-ordered elements, missing buyer reference and profile id.

Seven document types pass all three with zero failed assertions: domestic Belgian invoice (two VAT rates, line and document allowances, a charge, base quantities, prepayment), credit note, reverse charge (AE), intra-Community supply (K), export (G), exempt (E) mixed with zero-rated and standard, and not subject to VAT (O). The tests also confirm the harness itself works: a tampered total trips BR-CO-16, mis-ordered elements fail the XSD, and removing the buyer reference and corrupting the profile id trip PEPPOL-EN16931-R003 and R007.

Participant lookup was checked live against production Peppol: a Belgian enterprise number resolves through the SML to its SMP and lists the BIS 3.0 document types it accepts.

## API

Every invoice body may carry `"profile": "peppol" | "xrechnung" | "en16931" | "ro" | "hr"` (default `peppol`). The profile sets the specification identifier and which extra rules apply: Peppol's (buyer reference or order reference, electronic addresses) or Germany's BR-DE rules (Leitweg-ID as buyer reference, seller contact with phone and email, seller and buyer post codes, payment instructions with an IBAN for transfers, seller VAT id). For `en16931` the electronic addresses are optional.

Croatia (`hr`) needs a time of issue (`issueTime`), the person issuing the invoice with their OIB (`seller.operator`) and a KPD 2025 code on every line (`classifications`). VAT labels, exemption texts, the business process and the OIB-based addresses are filled in from the rest.

| Method | Path | Does |
|---|---|---|
| POST | `/v1/invoices/validate` | `?format=ksef` adds Poland's rules. Business-rule check plus computed totals (`draftTotals` while the invoice is still incomplete) |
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
| GET | `/v1/codes/kpd?q=softver&date=2027-01-01` | Croatian KPD 2025 product codes by number or by words, as valid on that date |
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
npm run rules                   # one-time: fetch CEN rules (UBL+CII), UBL and CII XSDs, Peppol and KoSIT Schematrons, Mustang into vendor/; compile the Croatian rules
npx tsx scripts/samples.ts      # sample UBL, CII, XRechnung, Factur-X, eRačun, CIUS-RO and FA(3) files in out/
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
src/peppol-rules.ts Peppol's national and identifier rules
src/croatia.ts      eRačun: labels, extension, KPD search, HR-BR rules
src/codes.ts        code lists of EN 16931 and Peppol (codelists.json), KPD 2025 (kpd.json)
src/profiles.ts     Peppol / XRechnung / EN 16931 / CIUS-RO / HR CIUS identifiers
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
- **Greek sellers on Peppol.** Their invoices must carry the myDATA MARK number in an attached reference, which the engine does not write; it says so (GR-R-004-1).
- **Croatia's network.** The engine writes and checks the eRačun; it does not sign it, send it or report it to the Tax Administration. An information intermediary (informacijski posrednik) does that, so `/send` answers 501 for `profile: "hr"`. Nothing here has been sent to a real one. Corrective, prepayment and other special types (384, 386, 394) are read but not written, and CII is refused because the Croatian rules are published for UBL only. The official examples carry placeholder OIBs and account numbers and dates in 2025, which the validator itself rejects; the tests replace those first.
- **EN 16931-1:2026.** The revised standard is published, but the rules that Peppol, XRechnung and the CEN artefacts enforce today still follow the 2017 edition, and so does the engine. XRechnung 4.0 is expected in 2027.
- **Live clearance runs.** The ANAF and KSeF clients have not talked to the real services: they need the taxpayer's own credentials (an ANAF OAuth token tied to a qualified certificate registered in SPV; a KSeF token issued in the KSeF web application). Their tests use ANAF's published responses and a mock that implements KSeF's documented cryptography. Run them first against ANAF's and KSeF's test environments (`ANAF_ENV=test`, `KSEF_ENV=test`).
- **KSeF scope.** FA(3) covers domestic VAT, intra-EU supplies, exports, exempt and reverse-charge lines and corrections. Not covered: advance invoices (ZAL/ROZ), margin schemes, split payment (MPP) marking, submitting in KSeF offline modes (the KOD II link for offline invoices is produced, given the Offline certificate's key), batch sessions and downloading UPO receipts. Document-level allowances are refused for KSeF; put them on the lines.
- **Spain's Verifactu**, **Italy's FatturaPA**, **Belgian e-reporting**, OCR of paper invoices and **SEPA Request-to-Pay** are later phases. Card and direct-debit payment details (BG-18, BG-19) are not modelled.
- **Factur-X PDF size.** The fonts are embedded whole (about 630 KB per PDF), because pdf-lib's subsetter drops glyphs from Inter: the result still validated, but the text was invisible. This was caught by looking at the rendered page, not by the validators.
- **Multi-instance storage.** Sent invoices and their UBL are kept in SQLite (one instance). Several instances need a Postgres `InvoiceStore`; Belgium requires 10-year retention, so plan backups (see DEPLOY.md).

## Contributing, security and conduct

- **Contributing:** see [CONTRIBUTING.md](CONTRIBUTING.md). `npm run check` runs every check CI runs; commits are signed off (DCO).
- **Security:** report vulnerabilities privately, as described in [SECURITY.md](SECURITY.md). Releases carry build provenance attestations; CI actions are pinned to commit SHAs; CodeQL, OpenSSF Scorecard, dependency review and Dependabot run on the repository.
- **Conduct:** [Contributor Covenant 2.1](CODE_OF_CONDUCT.md).
- **Changes:** [CHANGELOG.md](CHANGELOG.md).

## Licence

MIT. Third-party components are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). The CEN validation artefacts and ANAF's CIUS-RO Schematron fetched by `npm run rules` are EUPL 1.2, the OASIS schemas carry the OASIS licence, the KoSIT rules and Mustang are Apache 2.0, and the KSeF schemas and OpenAPI file are MIT (Polish Ministry of Finance); all stay in the git-ignored `vendor/` folder. The Croatian Tax Administration's validators, schema and examples are in the repository (`vendor/hr`), with their sources named, as its terms for reuse ask. `tests/keys/` holds a self-signed RSA key used only by the KSeF mock. Bundled in `assets/`: Inter and Inter Tight (SIL OFL 1.1, `INTER-OFL.txt`) and the compact sRGB profile (CC0, `COMPACT-ICC-LICENSE`). pdf-lib and fontkit are MIT.

Note: `0208:0123456749` (the classic Belgian example number used in the fixtures) is actually registered on production Peppol by someone. The tests never send anything, but don't use it for real deliveries.
