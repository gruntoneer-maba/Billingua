# Billingua

**Free, private e-invoicing in the browser.** Create, check, open and convert the structured e-invoices that Germany, France, Belgium and a growing list of countries now require: **Factur-X / ZUGFeRD**, **XRechnung**, **Peppol BIS Billing 3.0**, Poland's **KSeF FA(3)** and Italy's **FatturaPA**. The app speaks English, German, French, Spanish, Italian, Dutch, Polish and Portuguese.

- **Nothing leaves your device.** There is no server, account or tracking. Drafts, your own details and the invoice library live in the browser (localStorage + IndexedDB).
- **Checks against the real rules while you type.** EN 16931, Peppol BIS 3.0 (including its Dutch and German national rules) and XRechnung 3.0, in plain language, with a link to the field that needs fixing.
- **Factur-X PDFs that pass validation.** PDF/A-3b with the CII XML embedded, XMP metadata and an sRGB output intent. Printed in English, German, French, Dutch, Spanish or Italian.
- **Open anything.** Drop a UBL or CII XML file, or a Factur-X/ZUGFeRD PDF. Billingua extracts the XML, recalculates the totals, runs the checks and converts it to any other format.
- **Turns old PDF invoices into e-invoices**, reading the text on your device.
- **Works offline** as an installable web app.

## Install

Install Billingua as a server on Windows or Linux (one download, starts with the computer, open it from any device on your network). See **[INSTALL.md](INSTALL.md)**.

## Quality bar

The tests do not just compare Billingua with itself. They run its output through the **official validation artefacts**:

| What | Checked with |
| --- | --- |
| XML structure | OASIS UBL 2.1 and UN/CEFACT CII D16B XML Schemas |
| EN 16931 business rules | CEN/ConnectingEurope Schematron (UBL and CII) |
| Peppol BIS Billing 3.0 | OpenPeppol Schematron |
| XRechnung 3.0 | KoSIT Schematron |
| Factur-X / ZUGFeRD PDF | Mustang validator (veraPDF PDF/A-3 + Factur-X Schematron) |

`tests/agreement.test.ts` builds 500+ variants (every sample × ~30 single-field mutations × 4 formats, plus every official CEN example file). For each one it checks that Billingua's in-app rules give **the same verdict as the official validators**. If one says "valid" and the other says "invalid", the test fails.

## Develop

```sh
npm install
npm run dev        # http://localhost:5173
npm test           # unit + round-trip tests (official-validator tests are skipped)
npm run build      # static site in dist/, deploy anywhere
```

To run the official-validator tests, set up the artefacts once (see [tools/README.md](tools/README.md)), then:

```sh
BILLINGUA_EXT=~/ext npm test
npm run build && npm run preview &
node tests/e2e/flow.mjs && node tests/e2e/phone.mjs     # browser flows (Playwright)
```

## Layout

- `src/core/`: the framework-free engine. It covers the model, totals, UBL/CII writers and readers, rules, the PDF writer and reader, and the code lists generated from the official Schematron (`tools/gen_codelists.py`).
- `src/ui/`: the Preact screens (Create, Open & check, Library, Guide).
- `tools/officialval.py`: the harness that runs the official XSD and Schematron.

## Not covered (yet)

National clearance systems (Italy SDI, Poland KSeF, Romania, Greece, Hungary), Peppol PINT variants, and sending over the Peppol network (that needs an access point; Billingua produces the file).

Billingua is released under the MIT licence (see `LICENSE`).

Fonts: IBM Plex Sans, SIL Open Font License (`src/assets/fonts/OFL.txt`).
