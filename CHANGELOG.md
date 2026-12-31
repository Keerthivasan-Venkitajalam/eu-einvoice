# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog 1.1.0](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/).

## [Unreleased]

## [1.6.0] - 2026-12-31

### Added
- Studio: Poland. It writes the FA(3) file for KSeF, with an example in złoty, and checks Poland's own rules while you type. On a server with the KSeF channel, Send hands it in.
- Studio in the browser (`npm run build:demo`): Factur-X PDFs and FA(3), without a server. The files are byte for byte what the server writes. The fonts are inside, so the page is now about 3.3 MB.
- `/v1/invoices/validate?format=ksef` checks an invoice for Poland.
- `/studio#ksef` and the other formats open an example of that format, `/studio#check` the file check. A draft of your own is never replaced.
- A website with a film, the invoices from the film, and the Studio at `/studio/`.

### Changed
- For a French business the Studio starts with Factur-X, for a Polish one with KSeF.

### Fixed
- Building the ARM image could hang: npm crashed under emulation. The bundle is now built on the building machine's own processor, and only the finished files go into each image.

## [1.5.0] - 2026-12-28

### Added
- Croatia: `profile: "hr"` writes eRačun under Fiskalizacija 2.0 (HR CIUS 2025 with its extension, UBL), and checks the HR-BR rules. VAT labels, Croatian exemption texts, the business process and OIB-based addresses are filled in. Amounts passed on outside VAT, such as deposits, and cash accounting are covered. Checked with the Tax Administration's validators for 2026 and for 2027, its schema and its examples. Sending is left to an information intermediary.
- `GET /v1/codes/kpd`: finds KPD 2025 product codes by number or Croatian words, for the list valid on a given date. The list changes on 1 January 2027.
- Peppol's national rules (Germany, Denmark, Iceland, Italy, the Netherlands, Norway, Sweden) and identifier checks run in the engine, and are compared with the official Schematron one fault at a time.
- Fields: other party identifiers (BT-29, BT-46), local tax number (BT-32), product classifications (BT-158), time of issue (Croatia's HR-BT-2), business process, cash accounting.
- `/v1/invoices/validate` returns `draftTotals` while an invoice is still incomplete.
- Studio: the invoice as the customer sees it, live and printable; problems in plain words with a link to the field, split into "to fill in" and "to correct"; examples for five countries; search for Croatian product codes; amounts and VAT numbers accepted the way people write them.

### Changed
- Peppol BIS Billing rules 3.0.20 → 3.0.22 (in force) and 3.1.0 (mandatory from 22 February 2027). Documents must pass both.
- Factur-X 1.09 / ZUGFeRD 2.5 → 1.10 / 2.6, validated with Mustang 2.27.0. That release also fixes a security problem in the validator (GHSA-5mj9-cgm5-f5x2).
- Currencies, units, countries, identifier schemes and exemption codes are checked against the complete official lists.
- The table of legal dates in the README is corrected, with a source for each: Germany, France, Poland, Belgium, Spain; Croatia and Slovakia are new.
- The Studio as a single file grew from 684 kB to about 1 MB, mostly the Croatian product codes.

### Fixed
- The green words in Invoice Studio, such as “Ready”, are dark enough to read in the light theme
- Invoices that break Peppol's national or identifier rules were reported as valid.
- Withdrawn codes such as the currency DEM were accepted.
- Received exempt invoices lost their exemption reason and could then fail BR-E-10.
- Received files were rejected for things the standard allows: a credit note without a due date, a seller identified only by BT-29, an account number the engine cannot verify (now a warning).
- The stated totals of a received file were not compared when another rule had already failed.
- Factur-X MINIMUM repeated the buyer's address and VAT number, which that profile does not use.
- A missing exemption reason now points to its line instead of to all lines.

## [1.4.0] - 2026-12-13

### Added
- The server build and the Docker image carry the licence texts of every bundled package (`licenses.txt`).
- Invoice Studio at `/studio`: a web front end for the API. The form for parties, lines and payment updates totals, the VAT breakdown and every rule check as you type; each issue links to its field. It previews UBL, CII and Factur-X PDFs, sends with an idempotency key, follows delivery live, and shows sent documents read back through the parser. It is one self-contained page under a strict Content-Security-Policy, with light and dark themes and a phone layout.
- The docs page links to the Studio.
- `npm run build:demo`: the Studio as one static HTML file with the engine compiled in. No server and no network requests; output is byte-identical to the server's for every fixture (tested).
- Studio: **Check an invoice**. Drop in a received UBL, CII or Factur-X PDF to see the verdict, every rule issue, the parsed document and the recomputed totals; **Open in editor** loads it into the form.

### Changed
- Tests that call the Mustang validator share one helper with a small, bounded Java heap. Under memory pressure they used to fail or be silently skipped; now a Java that cannot start is reported with its own message.

## [1.3.0] - 2026-10-17

### Added
- `FX-DELIVERY-DATE` warning for CII and Factur-X (BASIC and up) invoices with neither a delivery date nor an invoicing period: Factur-X 1.08 and later expect one. Factur-X PDFs report warnings in an `X-Invoice-Warnings` header.

### Fixed
- Factur-X EXTENDED invoices with exempt VAT categories (E, G, K, O, AE) failed the Factur-X 1.09 rules `BR-FXEXT-*-08rev` (warning level today): lines and document-level allowances and charges now repeat the VAT exemption reason and code. Found by sweeping every VAT scenario through every profile with Mustang 2.26.0, which carries the Factur-X 1.09.2 rules.

### Changed
- Documentation states the Factur-X version the output is validated against (1.09 / ZUGFeRD 2.5; the profile identifiers are unchanged since 1.07).

## [1.2.0] - 2026-10-15

### Added
- KSeF verification QR codes, following the Ministry of Finance's `kody-qr.md`: KOD I links (seller NIP, issue date, SHA-256 of the invoice file) for every environment, KOD II certificate links signed with an Offline certificate key (RSASSA-PSS or ECDSA P-256), and SVG rendering with the prescribed caption (KSeF number, `OFFLINE` or `CERTYFIKAT`). `/v1/invoices/ksef?format=json` returns the link and QR; `GET /v1/invoices/{id}/ksef-qr` serves it for sent invoices, captioned with the KSeF number once assigned.
- Peppol Invoice Response 3.1 (T111): `POST /v1/invoice-responses` generates it (all seven status codes, OPStatusReason and OPStatusAction clarifications, conditions), `POST /v1/inbound/invoice-response` reads one and records it on the invoice it answers, and invoices show their `businessStatus`. Verified against the UBL ApplicationResponse XSD, the Peppol T111 Schematron and the 13 official use-case examples.
- `npm run rules` also fetches the Peppol post-award Schematron and examples (SHA-256-pinned) and the UBL ApplicationResponse schema.

### Notes
- The published T111 rule R005 ("PPD only with status PD") can never fire (its test is `exists()` of a boolean); the engine's own check enforces it.

## [1.1.0] - 2026-10-15

### Added
- Profiles: XRechnung 3.0 (German BR-DE rules) and CIUS-RO (Romanian BR-RO rules), next to Peppol BIS 3.0 and plain EN 16931.
- UN/CEFACT CII D16B output.
- Factur-X / ZUGFeRD PDF/A-3 in all five profiles (MINIMUM, BASIC WL, BASIC, EN 16931, EXTENDED), verified with Mustang and veraPDF.
- Poland: KSeF FA(3) XML, including corrections (KOR), and a KSeF 2.0 client (encrypted session, token authentication).
- Romania: ANAF RO e-Factura client (upload, status, OAuth refresh).
- `/v1/invoices/send?channel=peppol|anaf|ksef`; channels enabled by configuration and tracked per invoice.
- Inbound parsing and validation of UBL, CII and Factur-X / ZUGFeRD PDFs (`/v1/inbound/*`), with document-level checks for MINIMUM and BASIC WL.
- VAT accounting currency (BT-6, BT-111).
- Biome lint and format, coverage gates, CycloneDX SBOM, CodeQL, OpenSSF Scorecard, Dependabot, multi-arch image release to GHCR with SBOM and provenance.

### Changed
- Electronic addresses are optional outside Peppol and XRechnung.
- The SQLite store records the delivery channel; existing databases are migrated on start.

### Fixed
- Factur-X pages drew the `.notdef` glyph for characters the fonts lack (now "?" on the page; the XML keeps the text), which broke PDF/A.
- The sandbox Access Point forgot sent invoices on restart and reported them failed; it is now stateless.
- Schematron results in the test harness ignored fired `<report>` rules.

## [1.0.0] - 2026-10-14

### Added
- First release: Peppol BIS Billing 3.0 UBL generation and validation, exact decimal totals, Belgian identifier checks, Peppol participant lookup, HTTP API with idempotent sending, SQLite store and Docker image.

[Unreleased]: ../../compare/v1.5.0...HEAD
[1.5.0]: ../../compare/v1.4.0...v1.5.0
[1.4.0]: ../../releases/tag/v1.4.0
[1.3.0]: ../../compare/v1.2.0...v1.3.0
[1.2.0]: ../../compare/v1.1.0...v1.2.0
[1.1.0]: ../../compare/v1.0.0...v1.1.0
[1.0.0]: ../../releases/tag/v1.0.0
