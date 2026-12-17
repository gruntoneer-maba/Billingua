import { M } from '../i18n';
import type { VatCategory } from './model';

export const VAT_CATEGORIES: { code: VatCategory; label: string; needsReason: boolean }[] = [
  { code: 'S', label: M('Standard rate'), needsReason: false },
  { code: 'Z', label: M('Zero rated'), needsReason: false },
  { code: 'E', label: M('Exempt from VAT'), needsReason: true },
  { code: 'AE', label: M('Reverse charge'), needsReason: true },
  { code: 'K', label: M('Intra-EU supply (no VAT)'), needsReason: true },
  { code: 'G', label: M('Export outside the EU'), needsReason: true },
  { code: 'O', label: M('Not subject to VAT'), needsReason: true },
  { code: 'L', label: M('Canary Islands (IGIC)'), needsReason: false },
  { code: 'M', label: M('Ceuta and Melilla (IPSI)'), needsReason: false },
];

/** Default exemption texts and VATEX codes, so users rarely need to type them. */
export const DEFAULT_EXEMPTION: Partial<Record<VatCategory, { reason: string; code: string }>> = {
  E: { reason: 'Exempt from VAT', code: '' },
  AE: { reason: 'Reverse charge', code: 'VATEX-EU-AE' },
  K: { reason: 'Intra-Community supply', code: 'VATEX-EU-IC' },
  G: { reason: 'Export outside the EU', code: 'VATEX-EU-G' },
  O: { reason: 'Not subject to VAT', code: 'VATEX-EU-O' },
};

export const TYPE_CODES: { code: string; label: string }[] = [
  { code: '380', label: M('Invoice') },
  { code: '381', label: M('Credit note') },
  { code: '384', label: M('Corrected invoice') },
  { code: '389', label: M('Self-billed invoice') },
  { code: '326', label: M('Partial invoice') },
  { code: '386', label: M('Prepayment invoice') },
  { code: '875', label: M('Partial construction invoice') },
  { code: '877', label: M('Final construction invoice') },
];

export const PAYMENT_MEANS: { code: string; label: string }[] = [
  { code: '58', label: M('SEPA credit transfer') },
  { code: '30', label: M('Credit transfer') },
  { code: '59', label: M('SEPA direct debit') },
  { code: '49', label: M('Direct debit') },
  { code: '48', label: M('Bank card') },
  { code: '54', label: M('Credit card') },
  { code: '10', label: M('Cash') },
  { code: '20', label: M('Cheque') },
  { code: '57', label: M('Standing agreement') },
  { code: 'ZZZ', label: M('Other') },
];

export const UNITS: { code: string; label: string }[] = [
  { code: 'C62', label: M('piece') },
  { code: 'H87', label: M('piece (item)') },
  { code: 'HUR', label: M('hour') },
  { code: 'DAY', label: M('day') },
  { code: 'WEE', label: M('week') },
  { code: 'MON', label: M('month') },
  { code: 'ANN', label: M('year') },
  { code: 'MIN', label: M('minute') },
  { code: 'KGM', label: M('kilogram') },
  { code: 'GRM', label: M('gram') },
  { code: 'TNE', label: M('tonne') },
  { code: 'MTR', label: M('metre') },
  { code: 'KMT', label: M('kilometre') },
  { code: 'MTK', label: M('square metre') },
  { code: 'MTQ', label: M('cubic metre') },
  { code: 'LTR', label: M('litre') },
  { code: 'KWH', label: M('kilowatt hour') },
  { code: 'SET', label: M('set') },
  { code: 'PR', label: M('pair') },
  { code: 'XPK', label: M('package') },
  { code: 'XBX', label: M('box') },
  { code: 'LS', label: M('lump sum') },
  { code: 'E48', label: M('service unit') },
];

/** Electronic address schemes (EAS) most people need; the full list is checked by the code list rules. */
export const EAS: { code: string; label: string }[] = [
  { code: '0088', label: M('GLN (global location number)') },
  { code: '0204', label: M('Leitweg-ID (German public sector)') },
  { code: '9930', label: M('German VAT number') },
  { code: '0208', label: M('Belgian enterprise number') },
  { code: '9925', label: M('Belgian VAT number') },
  { code: '0106', label: M('Dutch KvK number') },
  { code: '0190', label: M('Dutch OIN') },
  { code: '9957', label: M('French VAT number') },
  { code: '0009', label: M('French SIRET') },
  { code: '0002', label: M('French SIRENE') },
  { code: '0007', label: M('Swedish organisation number') },
  { code: '0192', label: M('Norwegian organisation number') },
  { code: '0184', label: M('Danish CVR number') },
  { code: '0216', label: M('Finnish OVT code') },
  { code: '0211', label: M('Italian VAT number') },
  { code: '0205', label: M('Italian SDI recipient code (Codice Destinatario)') },
  { code: '0201', label: M('Italian public office code (IPA)') },
  { code: '9920', label: M('Spanish VAT number') },
  { code: '9915', label: M('Austrian VAT number') },
  { code: '0060', label: M('DUNS number') },
  { code: '0151', label: M('Australian business number (ABN)') },
  { code: '0195', label: M('Singapore UEN') },
  { code: '0188', label: M('Japan corporate number') },
  { code: '0235', label: M('UAE TIN') },
  { code: 'EM', label: M('Email address') },
];

export const CURRENCIES = [
  'EUR', 'USD', 'GBP', 'CHF', 'SEK', 'NOK', 'DKK', 'PLN', 'CZK', 'HUF', 'RON', 'BGN', 'ISK', 'TRY', 'AUD', 'NZD',
  'CAD', 'JPY', 'CNY', 'SGD', 'HKD', 'INR', 'AED', 'SAR', 'MYR', 'ZAR', 'BRL', 'MXN',
];

export const COUNTRIES: { code: string; name: string }[] = [
  ['AT', 'Austria'], ['AU', 'Australia'], ['BE', 'Belgium'], ['BG', 'Bulgaria'], ['BR', 'Brazil'], ['CA', 'Canada'],
  ['CH', 'Switzerland'], ['CN', 'China'], ['CY', 'Cyprus'], ['CZ', 'Czechia'], ['DE', 'Germany'], ['DK', 'Denmark'],
  ['EE', 'Estonia'], ['ES', 'Spain'], ['FI', 'Finland'], ['FR', 'France'], ['GB', 'United Kingdom'], ['GR', 'Greece'],
  ['HR', 'Croatia'], ['HU', 'Hungary'], ['IE', 'Ireland'], ['IN', 'India'], ['IS', 'Iceland'], ['IT', 'Italy'],
  ['JP', 'Japan'], ['LI', 'Liechtenstein'], ['LT', 'Lithuania'], ['LU', 'Luxembourg'], ['LV', 'Latvia'], ['MT', 'Malta'],
  ['MX', 'Mexico'], ['MY', 'Malaysia'], ['NL', 'Netherlands'], ['NO', 'Norway'], ['NZ', 'New Zealand'], ['PL', 'Poland'],
  ['PT', 'Portugal'], ['RO', 'Romania'], ['SA', 'Saudi Arabia'], ['SE', 'Sweden'], ['SG', 'Singapore'], ['SI', 'Slovenia'],
  ['SK', 'Slovakia'], ['TR', 'Türkiye'], ['AE', 'United Arab Emirates'], ['US', 'United States'], ['ZA', 'South Africa'],
].map(([code, name]) => ({ code: code as string, name: name as string })).sort((a, b) => a.name.localeCompare(b.name));

export const EU = new Set('AT BE BG CY CZ DE DK EE ES FI FR GR HR HU IE IT LT LU LV MT NL PL PT RO SE SI SK'.split(' '));

export const label = (list: { code: string; label: string }[], code: string): string =>
  list.find((x) => x.code === code)?.label ?? code;

export const countryName = (code: string): string => COUNTRIES.find((c) => c.code === code)?.name ?? code;
