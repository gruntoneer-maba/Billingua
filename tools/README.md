# Official validation artefacts

The official-validator tests need these in one folder (default `~/ext`, or set `BILLINGUA_EXT`):

```sh
mkdir -p ~/ext && cd ~/ext
git clone --depth 1 https://github.com/ConnectingEurope/eInvoicing-EN16931 en16931
git clone --depth 1 https://github.com/OpenPEPPOL/peppol-bis-invoice-3 peppol
git clone --depth 1 https://github.com/itplr-kosit/xrechnung-schematron xrechnung
git clone --depth 1 https://github.com/Schematron/schematron iso-schematron
git clone --depth 1 https://github.com/phax/ph-ubl ph-ubl
pip install lxml saxonche
```

UBL 2.1 schemas: copy `ph-ubl/ph-ubl21/src/main/resources/external/schemas/ubl21` to `~/ext/ubl21`. Then add the CCTS, xmldsig and XAdES schemas (Maven `com.helger.xsd:ph-xsds-*`) to `ubl21/common`, and give the bare `xsd:import`s a `schemaLocation`.

For Factur-X PDF checks, download `org.mustangproject:Mustang-CLI` from Maven Central into `~/ext/mustang/`. This needs Java 17 or later.

`python3 -I tools/officialval.py --rules en,peppol,xr file.xml` prints one JSON result per file.

## Poland (KSeF FA(3)) and Italy (FatturaPA)

```sh
cd ~/ext
mkdir -p ksef && git clone --depth 1 https://github.com/CIRFMF/ksef-api ksef/ksef-api   # Ministry of Finance
```

In `ksef/ksef-api/faktury/schemy/FA`, point the `schemaLocation`s of `schemat_FA(3)_v1-0E.xsd` and its `bazowe/` imports at the local files. Put a few official FA(3) examples (`FA_3_Przykład_*.xml`) in `ksef/samples/` as `p1.xml`, `p2.xml`, ...

For FatturaPA, put the Agenzia delle Entrate schema `Schema_VFPR12_v1.2.3.xsd` in `fatturapa/fpr12.xsd`, with `xmldsig-core-schema.xsd` beside it, and the official examples `IT01234567890_FPR01.xml` and `IT01234567890_FPR03.xml` (fatturapa.gov.it, or mirrored in the ZUGFeRD/corpus repository).

`python3 -I tools/xsdval.py schema.xsd file.xml` validates files against one schema.
