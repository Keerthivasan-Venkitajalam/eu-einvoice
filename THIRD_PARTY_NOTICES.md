# Third-party notices

## Shipped with the server and the Docker image

| Component | Where | Licence |
|---|---|---|
| Inter, Inter Tight | `assets/Inter*.ttf` | SIL Open Font License 1.1 (`assets/INTER-OFL.txt`) |
| Compact sRGB ICC profile (saucecontrol/Compact-ICC-Profiles) | `assets/sRGB-v2-micro.icc` | CC0-1.0 (`assets/COMPACT-ICC-LICENSE`) |
| Hono, @hono/node-server, fast-xml-parser, pdf-lib, @pdf-lib/fontkit, uqr (QR encoder) | bundled in `dist/server.mjs` | MIT |
| KPD 2025 product codes and names | `src/kpd.json` | Croatian classification published in Narodne novine 151/2024 and 119/2026 (official text) |
| Code lists (currencies, units, countries, schemes, VATEX) | `src/codelists.json` | Codes taken from the CEN EN 16931 validation artefacts (EUPL-1.2) and the OpenPeppol BIS Billing Schematron |

## In the repository, used only by the tests

| Component | Where | Terms |
|---|---|---|
| eRačun validators, extension schema and examples | `vendor/hr` | Source: Porezna uprava (Croatian Tax Administration), porezna.gov.hr; reuse is allowed when the source is named. File list and checksums in `vendor/hr/README.md` |

## Used only by the tests (fetched into `vendor/`, never redistributed)

| Component | Licence |
|---|---|
| CEN EN 16931 validation artefacts (UBL and CII) | EUPL-1.2 |
| OASIS UBL 2.1 schemas | OASIS IPR policy |
| UN/CEFACT CII D16B schemas (from the CEN repository) | EUPL-1.2 |
| OpenPeppol BIS Billing 3.0 Schematron | OpenPeppol publication; no licence file in the repository (its header notes the CEN content is reproduced with CEN's permission) |
| KoSIT XRechnung Schematron | Apache-2.0 |
| ANAF CIUS-RO Schematron | EUPL-1.2 |
| Polish Ministry of Finance KSeF schemas, OpenAPI and QR specification (CIRFMF/ksef-docs) | MIT |
| OpenPeppol post-award (BIS 3.0 upgrade) Schematron and examples | OpenPeppol publication terms |
| jsQR (QR decoder used to check generated codes) | Apache-2.0 |
| Mustang (ZUGFeRD validator, with veraPDF and Saxon HE) | Apache-2.0 (MPL-2.0 for Saxon HE) |
| SchXslt (Schematron compiler, from Maven Central, checksum-verified) | see the SchXslt project; the JAR carries no licence file |
| SaxonJS (xslt3) | Saxonica licence (free to use, not open source) |

The complete dependency inventory with versions and licences is the CycloneDX SBOM (`npm run sbom`).
