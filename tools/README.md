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
