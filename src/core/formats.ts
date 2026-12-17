/** The e-invoice formats Billingua writes. Each is a syntax (UBL or CII) plus a specification identifier (BT-24). */
import { M } from '../i18n';

export type Syntax = 'ubl' | 'cii' | 'ksef' | 'fatturapa';
export type FormatId = 'facturx' | 'xrechnung-ubl' | 'xrechnung-cii' | 'peppol' | 'ksef' | 'fatturapa';

export interface Format {
  id: FormatId;
  label: string;
  short: string;
  syntax: Syntax;
  customization: string; // BT-24
  profile?: string; // BT-23 (business process)
  pdf: boolean; // a hybrid PDF with embedded XML (Factur-X / ZUGFeRD)
  where: string;
  blurb: string;
}

export const XR_VERSION = '3.0';
export const XR_CIUS = `urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_${XR_VERSION}`;
export const PEPPOL_CIUS = 'urn:cen.eu:en16931:2017#compliant#urn:fdc:peppol.eu:2017:poacc:billing:3.0';
export const PEPPOL_PROFILE = 'urn:fdc:peppol.eu:2017:poacc:billing:01:1.0';
export const EN16931 = 'urn:cen.eu:en16931:2017';

export const FORMATS: Record<FormatId, Format> = {
  facturx: {
    id: 'facturx',
    label: 'Factur-X / ZUGFeRD (EN 16931)',
    short: 'Factur-X',
    syntax: 'cii',
    customization: EN16931,
    pdf: true,
    where: M('France, Germany, and anyone who wants a PDF people can read and software can process'),
    blurb: M('A normal-looking PDF with the machine-readable invoice embedded inside it (PDF/A-3 + CII XML).'),
  },
  'xrechnung-ubl': {
    id: 'xrechnung-ubl',
    label: 'XRechnung 3.0 (UBL)',
    short: 'XRechnung',
    syntax: 'ubl',
    customization: XR_CIUS,
    pdf: false,
    where: M('German public sector, and German B2B'),
    blurb: M('The German standard. Needs a buyer reference (Leitweg-ID for public bodies) and full seller contact.'),
  },
  'xrechnung-cii': {
    id: 'xrechnung-cii',
    label: 'XRechnung 3.0 (CII)',
    short: 'XRechnung CII',
    syntax: 'cii',
    customization: XR_CIUS,
    pdf: false,
    where: M('German public sector portals that prefer CII'),
    blurb: M('The same XRechnung rules, written in the UN/CEFACT Cross Industry Invoice syntax.'),
  },
  peppol: {
    id: 'peppol',
    label: 'Peppol BIS Billing 3.0',
    short: 'Peppol',
    syntax: 'ubl',
    customization: PEPPOL_CIUS,
    profile: PEPPOL_PROFILE,
    pdf: false,
    where: M('Belgium, Netherlands, Nordics, Australia, New Zealand, Singapore, Japan and other Peppol countries'),
    blurb: M('The format sent over the Peppol network. Needs electronic addresses for seller and buyer.'),
  },
  ksef: {
    id: 'ksef',
    label: 'KSeF FA(3) (Poland)',
    short: 'KSeF',
    syntax: 'ksef',
    customization: 'FA (3)',
    pdf: false,
    where: M('Poland: every VAT invoice goes through the KSeF system'),
    blurb: M('The Polish structured invoice. You upload the file to KSeF (through the taxpayer app or your accounting software), which gives it its KSeF number.'),
  },
  fatturapa: {
    id: 'fatturapa',
    label: 'FatturaPA 1.2 (Italy)',
    short: 'FatturaPA',
    syntax: 'fatturapa',
    customization: 'FPR12',
    pdf: false,
    where: M('Italy: invoices go through the SDI exchange system'),
    blurb: M("The Italian e-invoice. You send it to SDI (through the Agenzia delle Entrate portal or an intermediary), which delivers it to your customer's recipient code or PEC."),
  },
};

export const FORMAT_LIST: Format[] = [FORMATS.facturx, FORMATS['xrechnung-ubl'], FORMATS['xrechnung-cii'], FORMATS.peppol, FORMATS.ksef, FORMATS.fatturapa];

/** The EN 16931 formats (UBL or CII), which the official CEN/Peppol/KoSIT validators cover. */
export const EN_FORMATS = FORMAT_LIST.filter((f) => f.syntax === 'ubl' || f.syntax === 'cii');

/** Best-effort recognition of the format an incoming file declares. */
export function detectFormat(syntax: Syntax, customization: string): { id: FormatId | null; name: string } {
  const c = customization.trim();
  if (syntax === 'ksef') return { id: 'ksef', name: 'KSeF FA(3)' };
  if (syntax === 'fatturapa') return { id: 'fatturapa', name: `FatturaPA (${c || 'FPR12'})` };
  if (c.includes('xrechnung')) return { id: syntax === 'ubl' ? 'xrechnung-ubl' : 'xrechnung-cii', name: `XRechnung (${syntax.toUpperCase()})` };
  if (c.includes('peppol.eu')) return { id: syntax === 'ubl' ? 'peppol' : null, name: 'Peppol BIS Billing 3.0' };
  if (c.includes('factur-x.eu') || c.includes('zugferd')) {
    const level = /basicwl/i.test(c) ? 'BASIC WL' : /basic/i.test(c) ? 'BASIC' : /minimum/i.test(c) ? 'MINIMUM' : /extended/i.test(c) ? 'EXTENDED' : '';
    return { id: 'facturx', name: `Factur-X / ZUGFeRD ${level}`.trim() };
  }
  if (c === EN16931) return { id: syntax === 'cii' ? 'facturx' : null, name: `EN 16931 (${syntax.toUpperCase()})` };
  return { id: null, name: c ? `${syntax.toUpperCase()} (${c})` : syntax.toUpperCase() };
}
