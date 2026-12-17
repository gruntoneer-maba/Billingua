import { fromCII, toCII } from './cii';
import { detectFormat, FORMATS, type FormatId, type Syntax } from './formats';
import type { Invoice } from './model';
import type { Stated } from './rules';
import { fromFatturaPA, FPA_NS, toFatturaPA } from './fatturapa';
import { fromKSeF, KSEF_NS, toKSeF } from './ksef';
import { fromUBL, toUBL } from './ubl';
import { parseXml } from './xml';
import { T } from '../i18n';

export function toXml(inv: Invoice, format: FormatId): string {
  const syntax = FORMATS[format].syntax;
  if (syntax === 'ksef') return toKSeF(inv);
  if (syntax === 'fatturapa') return toFatturaPA(inv);
  return syntax === 'ubl' ? toUBL(inv, format) : toCII(inv, format);
}

export interface Parsed {
  invoice: Invoice;
  syntax: Syntax;
  customization: string;
  format: FormatId | null;
  formatName: string;
  warnings: string[];
  stated: Stated;
  xml: string;
}

export function parseInvoiceXml(xml: string): Parsed {
  const doc = parseXml(xml);
  const root = doc.documentElement;
  const ns = root.namespaceURI ?? '';
  let syntax: Syntax;
  let r: ReturnType<typeof fromUBL>;
  if (ns.startsWith('urn:oasis:names:specification:ubl:schema:xsd:Invoice-2') || ns.startsWith('urn:oasis:names:specification:ubl:schema:xsd:CreditNote-2')) {
    syntax = 'ubl';
    r = fromUBL(doc);
  } else if (ns === 'urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100') {
    syntax = 'cii';
    r = fromCII(doc);
  } else if (ns === KSEF_NS || (root.localName === 'Faktura' && ns.startsWith('http://crd.gov.pl/wzor/'))) {
    if (ns !== KSEF_NS) throw new Error(T('This is an older KSeF structure (FA(2) or earlier). Billingua reads FA(3).'));
    syntax = 'ksef';
    r = fromKSeF(doc);
  } else if (ns === FPA_NS && root.localName === 'FatturaElettronica') {
    syntax = 'fatturapa';
    r = fromFatturaPA(doc);
  } else if (root.localName === 'CrossIndustryDocument') {
    throw new Error(T('This is a ZUGFeRD 1.0 invoice (2014 format). Billingua reads ZUGFeRD 2 / Factur-X and later.'));
  } else {
    throw new Error(T('This XML is not an e-invoice Billingua understands (root element <{root}>). Supported: UBL 2.1, UN/CEFACT CII, KSeF FA(3) and FatturaPA.', { root: root.localName }));
  }
  const d = detectFormat(syntax, r.customization);
  return { invoice: r.invoice, syntax, customization: r.customization, format: d.id, formatName: d.name, warnings: r.warnings, stated: r.stated, xml };
}
