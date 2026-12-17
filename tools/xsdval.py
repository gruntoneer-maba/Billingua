#!/usr/bin/env python3
"""Validate XML files against an XML Schema. Usage: python3 -I xsdval.py schema.xsd file.xml [...]
Prints one JSON object per file: {"file": ..., "errors": [...]}."""
import json
import sys

from lxml import etree

schema = etree.XMLSchema(etree.parse(sys.argv[1]))
for f in sys.argv[2:]:
    try:
        ok = schema.validate(etree.parse(f))
        errs = [] if ok else [f"line {e.line}: {e.message}" for e in schema.error_log]
    except etree.XMLSyntaxError as e:
        errs = [f"parse: {e}"]
    print(json.dumps({"file": f, "errors": errs}))
