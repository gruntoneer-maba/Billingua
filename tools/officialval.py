#!/usr/bin/env python3
"""Official validation harness for Billingua.

Runs the *official* validation artefacts against e-invoice XML files:
  - XML Schema (UBL 2.1 Invoice/CreditNote, UN/CEFACT CII D16B)
  - CEN EN 16931 Schematron (ConnectingEurope, compiled XSLT)
  - Peppol BIS Billing 3.0 Schematron (UBL)            [compiled on first use]
  - XRechnung 3.x CIUS Schematron (UBL and CII)       [compiled on first use]

Usage:
  python3 -I officialval.py [--rules en,peppol,xr] file.xml [file2.xml ...]
Prints one JSON object per file (one line each).
"""
import json
import os
import sys
import tempfile

from lxml import etree
from saxonche import PySaxonProcessor

EXT = os.environ.get("BILLINGUA_EXT", os.path.expanduser("~/ext"))
CACHE = os.path.join(EXT, ".cache")
os.makedirs(CACHE, exist_ok=True)

UBL_XSD_DIR = f"{EXT}/ubl21/maindoc"
CII_XSD = f"{EXT}/en16931/cii/schema/D16B SCRDM (Subset)/uncoupled clm/CII/uncefact/data/standard/CrossIndustryInvoice_100pD16B.xsd"
SKEL = f"{EXT}/iso-schematron/trunk/schematron/code"

NS_UBL_INV = "urn:oasis:names:specification:ubl:schema:xsd:Invoice-2"
NS_UBL_CN = "urn:oasis:names:specification:ubl:schema:xsd:CreditNote-2"
NS_CII = "urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100"

SVRL = "http://purl.oclc.org/dsdl/svrl"

_xsd_cache = {}


def xsd_for(root_ns):
    if root_ns in _xsd_cache:
        return _xsd_cache[root_ns]
    if root_ns == NS_UBL_INV:
        path = f"{UBL_XSD_DIR}/UBL-Invoice-2.1.xsd"
    elif root_ns == NS_UBL_CN:
        path = f"{UBL_XSD_DIR}/UBL-CreditNote-2.1.xsd"
    elif root_ns == NS_CII:
        path = CII_XSD
    else:
        return None
    schema = etree.XMLSchema(etree.parse(path))
    _xsd_cache[root_ns] = schema
    return schema


def compile_sch(proc, sch_path, out_path):
    """ISO Schematron skeleton pipeline: include -> expand -> svrl_for_xslt2."""
    if os.path.exists(out_path) and os.path.getmtime(out_path) > os.path.getmtime(sch_path):
        return out_path
    x = proc.new_xslt30_processor()
    cur = sch_path
    with tempfile.TemporaryDirectory() as td:
        # keep intermediates next to the source so relative includes resolve
        for i, step in enumerate(["iso_dsdl_include.xsl", "iso_abstract_expand.xsl", "iso_svrl_for_xslt2.xsl"]):
            exe = x.compile_stylesheet(stylesheet_file=f"{SKEL}/{step}")
            if step == "iso_svrl_for_xslt2.xsl":
                exe.set_parameter("allow-foreign", proc.make_string_value("true"))
            res = exe.transform_to_string(source_file=cur)
            if res is None:
                raise RuntimeError(f"schematron compile failed at {step}: {exe.error_message}")
            nxt = os.path.join(os.path.dirname(sch_path), f".__billingua_step{i}.xml") if i < 2 else out_path
            with open(nxt, "w", encoding="utf-8") as f:
                f.write(res)
            cur = nxt
    for i in range(2):
        p = os.path.join(os.path.dirname(sch_path), f".__billingua_step{i}.xml")
        if os.path.exists(p):
            os.remove(p)
    return out_path


RULESETS = {
    "en-ubl": f"{EXT}/en16931/ubl/xslt/EN16931-UBL-validation.xslt",
    "en-cii": f"{EXT}/en16931/cii/xslt/EN16931-CII-validation.xslt",
    "peppol-ubl": ("sch", f"{EXT}/peppol/rules/sch/PEPPOL-EN16931-UBL.sch", f"{CACHE}/peppol-ubl.xsl"),
    "xr-ubl": ("sch", f"{EXT}/xrechnung/src/validation/schematron/ubl/XRechnung-UBL-validation.sch", f"{CACHE}/xr-ubl.xsl"),
    "xr-cii": ("sch", f"{EXT}/xrechnung/src/validation/schematron/cii/XRechnung-CII-validation.sch", f"{CACHE}/xr-cii.xsl"),
}

_exe_cache = {}


def executable(proc, key):
    if key in _exe_cache:
        return _exe_cache[key]
    spec = RULESETS[key]
    path = spec if isinstance(spec, str) else compile_sch(proc, spec[1], spec[2])
    x = proc.new_xslt30_processor()
    exe = x.compile_stylesheet(stylesheet_file=path)
    if exe is None:
        raise RuntimeError(f"cannot compile {path}: {x.error_message}")
    _exe_cache[key] = exe
    return exe


def run_sch(proc, key, xml_path):
    exe = executable(proc, key)
    out = exe.transform_to_string(source_file=xml_path)
    if out is None:
        return [{"id": "HARNESS", "flag": "fatal", "text": f"transform failed: {exe.error_message}"}]
    doc = etree.fromstring(out.encode("utf-8"))
    res = []
    for fa in doc.iter(f"{{{SVRL}}}failed-assert", f"{{{SVRL}}}successful-report"):
        t = fa.find(f"{{{SVRL}}}text")
        res.append({
            "id": fa.get("id") or "",
            "flag": (fa.get("flag") or "fatal").lower(),
            "loc": fa.get("location") or "",
            "text": " ".join((t.text or "").split()) if t is not None else "",
        })
    return res


def validate(proc, path, wanted):
    r = {"file": path}
    try:
        tree = etree.parse(path)
    except Exception as e:  # noqa
        r["parse_error"] = str(e)
        return r
    root_ns = etree.QName(tree.getroot()).namespace
    syntax = "cii" if root_ns == NS_CII else "ubl" if root_ns in (NS_UBL_INV, NS_UBL_CN) else "unknown"
    r["syntax"] = syntax
    schema = xsd_for(root_ns)
    if schema is not None:
        ok = schema.validate(tree)
        r["xsd"] = [] if ok else [f"{e.line}: {e.message}" for e in schema.error_log][:20]
    out = {}
    for w in wanted:
        key = f"{w}-{syntax}"
        if key not in RULESETS:
            continue
        out[w] = run_sch(proc, key, path)
    r["sch"] = out
    errs = sum(1 for k in out.values() for x in k if x["flag"] in ("fatal", "error"))
    r["errors"] = errs + len(r.get("xsd", []))
    r["warnings"] = sum(1 for k in out.values() for x in k if x["flag"] == "warning")
    return r


def main(argv):
    wanted = ["en"]
    files = []
    i = 0
    while i < len(argv):
        if argv[i] == "--rules":
            wanted = argv[i + 1].split(",")
            i += 2
            continue
        files.append(argv[i])
        i += 1
    with PySaxonProcessor(license=False) as proc:
        for f in files:
            print(json.dumps(validate(proc, os.path.abspath(f), wanted), ensure_ascii=False), flush=True)


if __name__ == "__main__":
    main(sys.argv[1:])
