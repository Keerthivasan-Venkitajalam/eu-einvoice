# Croatia: official validation files

Files of the Croatian Tax Administration (Porezna uprava, Ministry of Finance) for eRačun under
Fiskalizacija 2.0, and the KPD 2025 product classification. They are kept here, byte for byte,
because the Tax Administration publishes them as archives without stable versioned addresses.

| Folder | What | Source |
|---|---|---|
| `validator-2026-03-13/` | Schematron and code lists for invoices issued in 2026 | [dokumenti/197](https://porezna.gov.hr/fiskalizacija/api/dokumenti/197) |
| `validator-2026-12-21/` | Schematron and code lists for invoices issued from 1 January 2027, with the list of changes (`Izmjene.txt`) | [dokumenti/225](https://porezna.gov.hr/fiskalizacija/api/dokumenti/225) |
| `xsd/` | Schema of the Croatian extension, `HRFISK20Data` | [dokumenti/198](https://porezna.gov.hr/fiskalizacija/api/dokumenti/198) |
| `examples/` | The 20 example documents | [dokumenti/158](https://porezna.gov.hr/fiskalizacija/api/dokumenti/158) |
| `kpd/` | KPD 2025 codes and names, before and after the change of 1 January 2027 | Narodne novine [151/2024](https://narodne-novine.nn.hr/clanci/sluzbeni/2024_12_151_2491.html) and [119/2026](https://narodne-novine.nn.hr/clanci/sluzbeni/2026_10_119_1423.html) |

SHA-256 of the downloaded archives (28 December 2026):

```
197  d6250b00b1cd385c835e3dd4c3abc71a683e9b890f04f41c0ae1e04f3c3e790c
225  4643a1575158d580c599ed347a19feaa870c57d0017ba29248903faa74ab1a97
198  549ced211d2b463db0e5821ed9e604580140aa1870ee8636d207206d872c8388
158  4ee27e233b8f803e900029c8617d5a2d78f47d262c4e25a9980e424be2b28695
```

The two `kpd/*.tsv` files were made from the text of the official gazette. Their codes are the same as
the code lists inside the two validators: 3,359 in 2026 and 3,354 from 1 January 2027.

`npm run rules` compiles both Schematrons. Reuse of information published by the Tax Administration is
allowed with attribution to the source.
