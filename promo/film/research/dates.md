# What changes at midnight

Looked up on 31 December 2026.

| Country | On 1 January 2027 | Source |
|---|---|---|
| Germany | Businesses with more than €800,000 turnover in the year before have to issue e-invoices to other businesses. Everyone else from 1 January 2028. | DIHK, page of 16 December 2026. No postponement found. The FAQ of the finance ministry answered with an error that day |
| Poland | KSeF also for the smallest firms, which were left out up to 10,000 zł of invoices a month | [ksef.podatki.gov.pl](https://ksef.podatki.gov.pl/etapy-wdrozenia-ksef/) |
| Croatia | Businesses outside VAT issue eRačun, too. The KPD code list changes | [Porezna uprava](https://porezna-uprava.gov.hr/hr/izdavanje-i-primanje-eracuna-i-fiskalizacija-eracuna/8047), updated 9 December 2026 |
| Slovakia | Domestic invoices between VAT payers go over Peppol | [Act 385/2025, European Commission](https://ec.europa.eu/digital-building-blocks/sites/spaces/DIGITAL/pages/467108899/eInvoicing+in+Slovakia) |

# What the countries want

Not looked up but asked: `invoices.ts` leaves the wish out and writes down what the engine refuses (`data/invoices.json`).

| Country | Refused with |
|---|---|
| Germany | BR-DE-15, BR-DE-2, BR-DE-5, BR-DE-6, BR-DE-7, and the two electronic addresses |
| France | nothing. The plain invoice passes, and becomes a page |
| Croatia | HR-BR-2, HR-BR-9, HR-BR-37, and HR-BR-25 for each of the three lines without a product number |
| Romania | BR-RO-030, BR-RO-101 |
| Poland | KSEF-PLN: an invoice in euros must give its VAT in złoty as well |
