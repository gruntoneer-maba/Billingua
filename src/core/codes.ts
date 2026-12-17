import type { VatCategory } from './model';

export const VAT_CATEGORIES: { code: VatCategory; label: string; needsReason: boolean }[] = [
  { code: 'S', label: 'Standard rate', needsReason: false },
  { code: 'Z', label: 'Zero rated', needsReason: false },
  { code: 'E', label: 'Exempt from VAT', needsReason: true },
  { code: 'AE', label: 'Reverse charge', needsReason: true },
  { code: 'K', label: 'Intra-EU supply (no VAT)', needsReason: true },
  { code: 'G', label: 'Export outside the EU', needsReason: true },
  { code: 'O', label: 'Not subject to VAT', needsReason: true },
  { code: 'L', label: 'Canary Islands (IGIC)', needsReason: false },
  { code: 'M', label: 'Ceuta and Melilla (IPSI)', needsReason: false },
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
  { code: '380', label: 'Invoice' },
  { code: '381', label: 'Credit note' },
  { code: '384', label: 'Corrected invoice' },
  { code: '389', label: 'Self-billed invoice' },
  { code: '326', label: 'Partial invoice' },
  { code: '386', label: 'Prepayment invoice' },
  { code: '875', label: 'Partial construction invoice' },
  { code: '877', label: 'Final construction invoice' },
];

export const PAYMENT_MEANS: { code: string; label: string }[] = [
  { code: '58', label: 'SEPA credit transfer' },
  { code: '30', label: 'Credit transfer' },
  { code: '59', label: 'SEPA direct debit' },
  { code: '49', label: 'Direct debit' },
  { code: '48', label: 'Bank card' },
  { code: '54', label: 'Credit card' },
  { code: '10', label: 'Cash' },
  { code: '20', label: 'Cheque' },
  { code: '57', label: 'Standing agreement' },
  { code: 'ZZZ', label: 'Other' },
];

export const UNITS: { code: string; label: string }[] = [
  { code: 'C62', label: 'piece' },
  { code: 'H87', label: 'piece (item)' },
  { code: 'HUR', label: 'hour' },
  { code: 'DAY', label: 'day' },
  { code: 'WEE', label: 'week' },
  { code: 'MON', label: 'month' },
  { code: 'ANN', label: 'year' },
  { code: 'MIN', label: 'minute' },
  { code: 'KGM', label: 'kilogram' },
  { code: 'GRM', label: 'gram' },
  { code: 'TNE', label: 'tonne' },
  { code: 'MTR', label: 'metre' },
  { code: 'KMT', label: 'kilometre' },
  { code: 'MTK', label: 'square metre' },
  { code: 'MTQ', label: 'cubic metre' },
  { code: 'LTR', label: 'litre' },
  { code: 'KWH', label: 'kilowatt hour' },
  { code: 'SET', label: 'set' },
  { code: 'PR', label: 'pair' },
  { code: 'XPK', label: 'package' },
  { code: 'XBX', label: 'box' },
  { code: 'LS', label: 'lump sum' },
  { code: 'E48', label: 'service unit' },
];

/** Electronic address schemes (EAS) most people need; the full list is checked by the code list rules. */
export const EAS: { code: string; label: string }[] = [
  { code: '0088', label: 'GLN (global location number)' },
  { code: '0204', label: 'Leitweg-ID (German public sector)' },
  { code: '9930', label: 'German VAT number' },
  { code: '0208', label: 'Belgian enterprise number' },
  { code: '9925', label: 'Belgian VAT number' },
  { code: '0106', label: 'Dutch KvK number' },
  { code: '0190', label: 'Dutch OIN' },
  { code: '9957', label: 'French VAT number' },
  { code: '0009', label: 'French SIRET' },
  { code: '0002', label: 'French SIRENE' },
  { code: '0007', label: 'Swedish organisation number' },
  { code: '0192', label: 'Norwegian organisation number' },
  { code: '0184', label: 'Danish CVR number' },
  { code: '0216', label: 'Finnish OVT code' },
  { code: '0211', label: 'Italian VAT number' },
  { code: '9920', label: 'Spanish VAT number' },
  { code: '9915', label: 'Austrian VAT number' },
  { code: '0060', label: 'DUNS number' },
  { code: '0151', label: 'Australian business number (ABN)' },
  { code: '0195', label: 'Singapore UEN' },
  { code: '0188', label: 'Japan corporate number' },
  { code: '0235', label: 'UAE TIN' },
  { code: 'EM', label: 'Email address' },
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
