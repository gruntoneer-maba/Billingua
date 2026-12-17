/**
 * Billingua's own implementation of the business rules that matter in practice, with plain-language
 * messages that point at the field to fix. Rule ids match the official ones (EN 16931 BR-*, Peppol,
 * XRechnung BR-DE-*), and tests/rules.test.ts checks that these rules flag the same invoices the
 * official validators reject.
 */
import { lineNet, round, totals, ZERO_RATE } from './calc';
import * as CL from './codelists';
import { FORMATS, type FormatId } from './formats';
import type { Invoice, Party, VatCategory } from './model';
import { CREDIT_CODES } from './ubl';

export type Level = 'error' | 'warning';

export interface Issue {
  id: string; // official rule id
  level: Level;
  message: string; // plain language
  field: string; // dotted path into the invoice, used by the editor to focus the field
}

const PEPPOL_EAS = new Set(
  '0002 0007 0009 0060 0088 0096 0097 0106 0130 0135 0142 0151 0158 0183 0184 0188 0190 0191 0192 0195 0196 0198 0199 0200 0201 0204 0208 0209 0210 0211 0216 0218 0221 0225 0230 0235 0240 0242 0244 0245 0246 0248 9910 9913 9914 9915 9918 9919 9920 9922 9923 9924 9925 9926 9927 9928 9929 9930 9931 9932 9933 9934 9935 9936 9937 9938 9939 9940 9941 9942 9943 9944 9945 9946 9947 9948 9949 9950 9951 9952 9953 9957 9959'.split(
    ' ',
  ),
);

const XR_TYPES = new Set(['326', '380', '384', '389', '381', '875', '876', '877']);
const EMAIL = /^[^@\s]+@([^@.\s]+\.)+[^@.\s]+$/;
const PHONE = /.*([0-9].*){3,}.*/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const blank = (s: string | undefined | null) => !s || !s.trim();

export function ibanValid(raw: string): boolean {
  const s = raw.replace(/\s+/g, '').toUpperCase();
  if (!/^[A-Z]{2}[0-9]{2}[A-Z0-9]{8,30}$/.test(s)) return false;
  const moved = s.slice(4) + s.slice(0, 4);
  let rem = 0;
  for (const ch of moved) {
    const v = ch >= 'A' ? String(ch.charCodeAt(0) - 55) : ch;
    for (const d of v) rem = (rem * 10 + Number(d)) % 97;
  }
  return rem === 1;
}

/** GS1 mod-10 check digit (GLN). */
export function glnValid(s: string): boolean {
  if (!/^\d{13}$/.test(s)) return false;
  const d = s.split('').map(Number);
  const sum = d.slice(0, 12).reduce((a, x, i) => a + x * (i % 2 === 0 ? 1 : 3), 0);
  return (10 - (sum % 10)) % 10 === d[12];
}

/** Belgian enterprise number: 10 digits starting 0 or 1, last two = 97 - (first 8 mod 97). */
export function beEnterpriseValid(s: string): boolean {
  if (!/^[01]\d{9}$/.test(s)) return false;
  return 97 - (Number(s.slice(0, 8)) % 97) === Number(s.slice(8));
}

/** Norwegian organisation number (mod 11). */
export function noOrgValid(s: string): boolean {
  if (!/^\d{9}$/.test(s)) return false;
  const w = [3, 2, 7, 6, 5, 4, 3, 2];
  const sum = w.reduce((a, x, i) => a + x * Number(s[i]), 0);
  const c = 11 - (sum % 11);
  return (c === 11 ? 0 : c) === Number(s[8]);
}

/** Swedish organisation number: 10 digits, Luhn check digit. */
export function seOrgValid(s: string): boolean {
  if (!/^\d{10}$/.test(s)) return false;
  let sum = 0;
  for (let i = 0; i < 10; i++) {
    let d = Number(s[i]) * (i % 2 === 0 ? 2 : 1);
    if (d > 9) d -= 9;
    sum += d;
  }
  return sum % 10 === 0;
}

class Collector {
  list: Issue[] = [];
  add(id: string, field: string, message: string, level: Level = 'error') {
    if (!this.list.some((i) => i.id === id && i.field === field)) this.list.push({ id, level, message, field });
  }
  need(cond: boolean, id: string, field: string, message: string, level: Level = 'error') {
    if (!cond) this.add(id, field, message, level);
  }
}

function partyBasics(c: Collector, p: Party, who: 'seller' | 'buyer') {
  const Who = who === 'seller' ? 'Your business' : "The buyer's";
  c.need(!blank(p.name), who === 'seller' ? 'BR-06' : 'BR-07', `${who}.name`, `${Who} name is missing.`);
  c.need(!blank(p.address.country), who === 'seller' ? 'BR-09' : 'BR-11', `${who}.address.country`, `${Who} country is missing.`);
  if (p.address.country && !CL.COUNTRY.has(p.address.country)) c.add('BR-CL-14', `${who}.address.country`, `"${p.address.country}" is not a valid country code.`);
  if (p.vatId && !/^[A-Z]{2}/.test(p.vatId.trim()))
    c.add('BR-CO-09', `${who}.vatId`, `${Who} VAT number must start with its two-letter country prefix (for example DE, FR, EL for Greece).`);
  if (p.endpoint.id && blank(p.endpoint.scheme)) c.add(who === 'seller' ? 'BR-62' : 'BR-63', `${who}.endpoint.scheme`, `Choose what kind of electronic address ${who === 'seller' ? 'yours' : "the buyer's"} is.`);
  if (p.endpoint.scheme && !CL.EAS.has(p.endpoint.scheme)) c.add('BR-CL-25', `${who}.endpoint.scheme`, `"${p.endpoint.scheme}" is not a known electronic address scheme.`);
  if (p.legalIdScheme && !CL.ICD.has(p.legalIdScheme)) c.add('BR-CL-11', `${who}.legalIdScheme`, `"${p.legalIdScheme}" is not a known identifier scheme.`);
  if (p.contactEmail && !EMAIL.test(p.contactEmail.trim())) c.add('BR-DE-28', `${who}.contactEmail`, `${Who} contact email does not look like an email address.`, 'warning');
}

function en16931(inv: Invoice, c: Collector) {
  const t = totals(inv);
  c.need(!blank(inv.number), 'BR-02', 'number', 'Give the invoice a number.');
  c.need(ISO_DATE.test(inv.issueDate), 'BR-03', 'issueDate', 'Set the invoice date.');
  c.need(CL.TYPE.has(inv.typeCode), 'BR-CL-01', 'typeCode', 'Choose a valid document type.');
  c.need(CL.CURRENCY.has(inv.currency), 'BR-CL-04', 'currency', 'Choose a valid currency.');
  partyBasics(c, inv.seller, 'seller');
  partyBasics(c, inv.buyer, 'buyer');
  if (inv.deliverTo.address.country && !CL.COUNTRY.has(inv.deliverTo.address.country)) c.add('BR-CL-14', 'deliverTo.address.country', 'The delivery country code is not valid.');
  if (inv.dueDate && inv.issueDate && inv.dueDate < inv.issueDate) c.add('BILL-01', 'dueDate', 'The due date is before the invoice date.', 'warning');
  if (inv.periodStart && inv.periodEnd && inv.periodEnd < inv.periodStart) c.add('BR-29', 'periodEnd', 'The billing period ends before it starts.');
  c.need(
    !blank(inv.seller.vatId) || !blank(inv.seller.legalId),
    'BR-CO-26',
    'seller.vatId',
    'Add your VAT number or company registration number so the buyer can identify you.',
  );
  c.need(inv.lines.length > 0, 'BR-16', 'lines', 'Add at least one line.');
  inv.lines.forEach((l, i) => {
    const f = `lines.${i}`;
    c.need(!blank(l.id), 'BR-21', `${f}.id`, `Line ${i + 1} needs an identifier.`);
    c.need(!blank(l.name), 'BR-25', `${f}.name`, `Line ${i + 1} needs a description of what you sold.`);
    c.need(Number.isFinite(l.quantity), 'BR-22', `${f}.quantity`, `Line ${i + 1} needs a quantity.`);
    c.need(!blank(l.unit), 'BR-23', `${f}.unit`, `Line ${i + 1} needs a unit.`);
    if (l.unit && !CL.UNIT.has(l.unit)) c.add('BR-CL-23', `${f}.unit`, `Line ${i + 1}: "${l.unit}" is not a UN/ECE unit code.`);
    c.need(l.price >= 0, 'BR-27', `${f}.price`, `Line ${i + 1}: the unit price cannot be negative. Use a negative quantity instead.`);
    c.need(CL.TAX_CATEGORY.has(l.vatCategory), 'BR-CL-18', `${f}.vatCategory`, `Line ${i + 1}: choose a VAT category.`);
    if (l.vatCategory === 'S' && !(l.vatRate > 0)) c.add('BR-S-05', `${f}.vatRate`, `Line ${i + 1}: a standard-rated line needs a VAT rate above 0%.`);
    if (l.vatCategory === 'Z' && l.vatRate) c.add('BR-Z-05', `${f}.vatRate`, `Line ${i + 1}: zero-rated lines must have a 0% VAT rate.`);
    if (!Number.isFinite(lineNet(l))) c.add('BR-24', `${f}.price`, `Line ${i + 1} has no valid amount.`);
  });
  inv.allowancesCharges.forEach((a, i) => {
    const f = `allowancesCharges.${i}`;
    const what = a.charge ? 'charge' : 'discount';
    c.need(a.amount >= 0, a.charge ? 'BR-36' : 'BR-31', `${f}.amount`, `The ${what} amount must be positive.`);
    c.need(!blank(a.reason) || !blank(a.reasonCode), a.charge ? 'BR-38' : 'BR-33', `${f}.reason`, `Say what the ${what} is for.`);
    if (a.reasonCode && !(a.charge ? CL.CHARGE_REASON : CL.ALLOWANCE_REASON).has(a.reasonCode))
      c.add(a.charge ? 'BR-CL-20' : 'BR-CL-19', `${f}.reasonCode`, `"${a.reasonCode}" is not a valid ${what} reason code.`);
    if (a.vatCategory === 'S' && !(a.vatRate > 0)) c.add('BR-S-06', `${f}.vatRate`, `A standard-rated ${what} needs a VAT rate above 0%.`);
  });

  // Payment
  const p = inv.payment;
  if (t.payable > 0) c.need(!blank(inv.dueDate) || !blank(p.terms), 'BR-CO-25', 'dueDate', 'Add a due date or payment terms, so the buyer knows when to pay.', 'warning');
  if (p.means && !CL.PAYMENT_MEANS.has(p.means)) c.add('BR-CL-16', 'payment.means', 'Choose a valid payment method.');
  if (['30', '58'].includes(p.means)) c.need(!blank(p.iban), 'BR-61', 'payment.iban', 'Add the bank account (IBAN) the buyer should pay into.');
  if (p.means === '58' && p.iban && !ibanValid(p.iban)) c.add('BR-DE-19', 'payment.iban', 'This IBAN does not look valid. Check for typos.', 'warning');
  if (['59', '49'].includes(p.means) && blank(p.mandateRef)) c.add('BR-DE-30', 'payment.mandateRef', 'Add the direct debit mandate reference.', 'warning');

  // VAT categories
  const cats = new Set<VatCategory>([...inv.lines.map((l) => l.vatCategory), ...inv.allowancesCharges.map((a) => a.vatCategory)]);
  const sellerTax = !blank(inv.seller.vatId) || !blank(inv.seller.taxNumber);
  const sellerVat = !blank(inv.seller.vatId);
  if (cats.has('S')) c.need(sellerTax, 'BR-S-02', 'seller.vatId', 'Standard-rated sales need your VAT number (or tax number).');
  if (cats.has('Z')) c.need(sellerTax, 'BR-Z-02', 'seller.vatId', 'Zero-rated sales need your VAT number (or tax number).');
  if (cats.has('E')) c.need(sellerTax, 'BR-E-02', 'seller.vatId', 'VAT-exempt sales need your VAT number (or tax number).');
  if (cats.has('AE')) {
    c.need(sellerTax, 'BR-AE-02', 'seller.vatId', 'Reverse-charge invoices need your VAT number.');
    c.need(!blank(inv.buyer.vatId) || !blank(inv.buyer.legalId), 'BR-AE-02', 'buyer.vatId', "Reverse-charge invoices need the buyer's VAT number.");
  }
  if (cats.has('K')) {
    c.need(sellerVat, 'BR-IC-02', 'seller.vatId', 'Intra-EU supplies need your VAT number.');
    c.need(!blank(inv.buyer.vatId), 'BR-IC-02', 'buyer.vatId', "Intra-EU supplies need the buyer's VAT number.");
    c.need(!blank(inv.deliveryDate) || !blank(inv.periodStart) || !blank(inv.periodEnd), 'BR-IC-11', 'deliveryDate', 'Intra-EU supplies need a delivery date or billing period.');
    c.need(!blank(inv.deliverTo.address.country), 'BR-IC-12', 'deliverTo.address.country', 'Intra-EU supplies need the country goods were delivered to.');
  }
  if (cats.has('G')) c.need(sellerTax, 'BR-G-02', 'seller.vatId', 'Export invoices need your VAT number.');
  if (cats.has('O')) {
    if (sellerVat) c.add('BR-O-02', 'seller.vatId', 'An invoice "not subject to VAT" must not show your VAT number. Remove it or use another VAT category.');
    if (!blank(inv.buyer.vatId)) c.add('BR-O-02', 'buyer.vatId', 'An invoice "not subject to VAT" must not show the buyer\'s VAT number.');
    if ([...cats].some((x) => x !== 'O')) c.add('BR-O-11', 'lines', '"Not subject to VAT" cannot be mixed with other VAT categories on one invoice.');
  }
  for (const g of t.groups) {
    const ex = inv.exemptions.find((e) => e.category === g.category);
    const needs = ['E', 'AE', 'K', 'G', 'O'].includes(g.category);
    if (needs) c.need(!!ex && (!blank(ex.reason) || !blank(ex.code)), `BR-${g.category === 'K' ? 'IC' : g.category}-10`, `exemptions.${g.category}`, `Say why no VAT is charged (${g.category === 'K' ? 'intra-EU supply' : g.category === 'AE' ? 'reverse charge' : g.category === 'G' ? 'export' : g.category === 'O' ? 'not subject to VAT' : 'exemption'}).`);
    if (!needs && ex && (ex.reason || ex.code) && ['S', 'Z', 'L', 'M'].includes(g.category))
      c.add(`BR-${g.category}-10`, `exemptions.${g.category}`, `An exemption reason is not allowed for VAT category ${g.category}.`);
    if (ex?.code && !CL.VATEX.has(ex.code.toUpperCase())) c.add('BR-CL-22', `exemptions.${g.category}`, `"${ex.code}" is not a valid VATEX exemption code.`);
    if (ZERO_RATE.has(g.category) && g.tax !== 0) c.add('BR-CO-17', 'lines', 'VAT must be zero for this category.');
  }
  inv.attachments.forEach((a, i) => {
    c.need(!blank(a.id) || !blank(a.filename), 'BR-52', `attachments.${i}`, 'Each attachment needs a reference.');
  });
}

function peppol(inv: Invoice, c: Collector) {
  c.need(!blank(inv.buyerReference) || !blank(inv.orderReference), 'PEPPOL-EN16931-R003', 'buyerReference', 'Peppol needs a buyer reference or purchase order number.');
  for (const who of ['seller', 'buyer'] as const) {
    const p = inv[who];
    const Who = who === 'seller' ? 'your' : "the buyer's";
    c.need(!blank(p.endpoint.id), who === 'seller' ? 'PEPPOL-EN16931-R020' : 'PEPPOL-EN16931-R010', `${who}.endpoint.id`, `Peppol needs ${Who} Peppol (electronic) address.`);
    if (p.endpoint.scheme && !PEPPOL_EAS.has(p.endpoint.scheme)) c.add('PEPPOL-EN16931-CL008', `${who}.endpoint.scheme`, `Peppol does not accept the "${p.endpoint.scheme}" address type. Use a registry or VAT based one.`);
    const ids: [string, string][] = [
      [p.endpoint.scheme, p.endpoint.id],
      [p.legalIdScheme, p.legalId],
    ];
    for (const [scheme, id] of ids) {
      const field = scheme === p.endpoint.scheme && id === p.endpoint.id ? `${who}.endpoint.id` : `${who}.legalId`;
      if (scheme === '0208' && id && !beEnterpriseValid(id)) c.add('PEPPOL-COMMON-R043', field, 'This Belgian enterprise number has a wrong check digit (10 digits, starting with 0 or 1).');
      if (scheme === '0088' && id && !glnValid(id)) c.add('PEPPOL-COMMON-R040', field, 'This GLN has a wrong check digit.');
      if (scheme === '0007' && id && !seOrgValid(id)) c.add('PEPPOL-COMMON-R049', field, 'This Swedish organisation number is not valid (10 digits with a check digit).');
      if (scheme === '0192' && id && !noOrgValid(id)) c.add('PEPPOL-COMMON-R041', field, 'This Norwegian organisation number is not valid.');
    }
  }
  const tc = inv.typeCode;
  const bothDE = inv.seller.address.country === 'DE' && inv.buyer.address.country === 'DE';
  const bothSK = inv.seller.address.country === 'SK' && inv.buyer.address.country === 'SK';
  if (['326', '384', '389'].includes(tc) && !bothDE && !(tc === '384' && bothSK))
    c.add('PEPPOL-EN16931-P0112', 'typeCode', 'On Peppol, partial, corrected and self-billed invoice types are only allowed between two German (or, for corrections, two Slovak) companies. Use a normal invoice or credit note.');
  if (['59', '49'].includes(inv.payment.means)) c.need(!blank(inv.payment.mandateRef), 'PEPPOL-EN16931-R061', 'payment.mandateRef', 'Direct debit needs the mandate reference.');
  inv.lines.forEach((l, i) => {
    if (l.allowance < 0) c.add('PEPPOL-EN16931-R044', `lines.${i}.allowance`, `Line ${i + 1}: a line discount cannot be negative.`);
  });
  // Dutch suppliers
  if (inv.seller.address.country === 'NL') {
    if (CREDIT_CODES.has(inv.typeCode)) c.need(!blank(inv.precedingInvoice), 'NL-R-001', 'precedingInvoice', 'Dutch credit notes must reference the original invoice.');
    c.need(!blank(inv.seller.address.line1) && !blank(inv.seller.address.city) && !blank(inv.seller.address.postcode), 'NL-R-002', 'seller.address.line1', 'Dutch suppliers need street, city and postcode.');
    c.need(['0106', '0190'].includes(inv.seller.legalIdScheme) && !blank(inv.seller.legalId), 'NL-R-003', 'seller.legalId', 'Dutch suppliers need a KvK (0106) or OIN (0190) number as registration number.');
    if (inv.buyer.address.country === 'NL') {
      c.need(!blank(inv.buyer.address.line1) && !blank(inv.buyer.address.city) && !blank(inv.buyer.address.postcode), 'NL-R-004', 'buyer.address.line1', "The Dutch buyer's street, city and postcode are needed.");
      c.need(['0106', '0190'].includes(inv.buyer.legalIdScheme) && !blank(inv.buyer.legalId), 'NL-R-005', 'buyer.legalId', "The Dutch buyer's KvK (0106) or OIN (0190) number is needed.");
      c.need(['30', '48', '49', '57', '58', '59'].includes(inv.payment.means), 'NL-R-008', 'payment.means', 'For Dutch buyers use transfer, card, direct debit or standing agreement as payment method.');
    }
    if (totals(inv).payable > 0) c.need(!blank(inv.payment.means), 'NL-R-007', 'payment.means', 'Dutch suppliers must state how to pay.');
  }
  // German supplier and customer: Peppol applies the XRechnung rules (DE-R-*).
  if (inv.seller.address.country === 'DE' && inv.buyer.address.country === 'DE') german(inv, c, 'DE-R-0');
}

/** XRechnung rules. `prefix` is 'BR-DE-' for XRechnung and 'DE-R-0' for the Peppol German rules. */
function german(inv: Invoice, c: Collector, prefix: 'BR-DE-' | 'DE-R-0') {
  const id = (n: number) => (prefix === 'BR-DE-' ? `BR-DE-${n}` : `DE-R-${String(n).padStart(3, '0')}`);
  const s = inv.seller;
  const b = inv.buyer;
  const p = inv.payment;
  c.need(!blank(p.means), id(1), 'payment.means', 'Germany requires payment instructions: choose how the buyer pays.');
  c.need(!blank(s.address.city), id(3), 'seller.address.city', 'Add your city.');
  c.need(!blank(s.address.postcode), id(4), 'seller.address.postcode', 'Add your postcode.');
  c.need(!blank(s.contactName), id(5), 'seller.contactName', 'Germany requires a contact person (or department) on your side.');
  c.need(!blank(s.contactPhone), id(6), 'seller.contactPhone', 'Germany requires a contact phone number on your side.');
  c.need(!blank(s.contactEmail), id(7), 'seller.contactEmail', 'Germany requires a contact email on your side.');
  c.need(!blank(b.address.city), id(8), 'buyer.address.city', "Add the buyer's city.");
  c.need(!blank(b.address.postcode), id(9), 'buyer.address.postcode', "Add the buyer's postcode.");
  if (inv.deliverTo.address.country) {
    c.need(!blank(inv.deliverTo.address.city), id(10), 'deliverTo.address.city', 'Add the delivery city.');
    c.need(!blank(inv.deliverTo.address.postcode), id(11), 'deliverTo.address.postcode', 'Add the delivery postcode.');
  }
  c.need(!blank(inv.buyerReference), id(15), 'buyerReference', 'Germany requires a buyer reference. For public bodies this is the Leitweg-ID.');
  const cats = new Set([...inv.lines.map((l) => l.vatCategory), ...inv.allowancesCharges.map((a) => a.vatCategory)]);
  if ([...cats].some((x) => ['S', 'Z', 'E', 'AE', 'K', 'G', 'L', 'M'].includes(x)))
    c.need(!blank(s.vatId) || !blank(s.taxNumber), id(16), 'seller.vatId', 'Germany requires your VAT number or tax number (Steuernummer).');
  if (prefix === 'BR-DE-') c.need(XR_TYPES.has(inv.typeCode), id(17), 'typeCode', 'XRechnung only allows invoice, credit note, corrected, self-billed, partial and construction invoices.');
  if (['30', '58'].includes(p.means)) c.need(!blank(p.iban), prefix === 'BR-DE-' ? 'BR-DE-23-a' : 'DE-R-023', 'payment.iban', 'Add the IBAN for the bank transfer.');
  if (['59', '49'].includes(p.means)) {
    c.need(!blank(p.creditorId), id(30), 'payment.creditorId', 'SEPA direct debit needs your creditor identifier.');
    c.need(!blank(p.debitedAccount), id(31), 'payment.debitedAccount', "SEPA direct debit needs the buyer's IBAN to debit.");
  }
  if (inv.typeCode === '384') c.need(!blank(inv.precedingInvoice), id(26), 'precedingInvoice', 'A corrected invoice should reference the invoice it corrects.', 'warning');
  if (s.contactPhone && !PHONE.test(s.contactPhone)) c.add(id(27), 'seller.contactPhone', 'The phone number needs at least three digits.');
  if (s.contactEmail && !EMAIL.test(s.contactEmail.trim())) c.add(id(28), 'seller.contactEmail', 'The contact email is not a valid email address.');
}

export function check(inv: Invoice, format: FormatId): Issue[] {
  const c = new Collector();
  en16931(inv, c);
  if (format === 'peppol') peppol(inv, c);
  if (format.startsWith('xrechnung')) german(inv, c, 'BR-DE-');
  if (FORMATS[format].pdf && blank(inv.seller.address.line1)) c.add('BILL-02', 'seller.address.line1', 'Add your street address; it is printed on the PDF.', 'warning');
  return c.list.sort((a, b) => (a.level === b.level ? 0 : a.level === 'error' ? -1 : 1));
}

export interface Stated {
  lineTotal: number;
  taxExclusive: number;
  tax: number;
  taxInclusive: number;
  payable: number;
}

/** For opened files: compare the totals the file states with what its lines add up to. */
export function checkStatedTotals(inv: Invoice, stated: Stated | null): Issue[] {
  if (!stated) return [];
  const t = totals(inv);
  const out: Issue[] = [];
  const cmp = (id: string, name: string, a: number, b: number) => {
    if (Math.abs(round(a) - round(b)) > 0.01) out.push({ id, level: 'error', field: 'totals', message: `${name} in the file is ${round(a).toFixed(2)}, but the lines add up to ${round(b).toFixed(2)}.` });
  };
  cmp('BR-CO-10', 'Sum of line amounts', stated.lineTotal, t.lineTotal);
  cmp('BR-CO-13', 'Total without VAT', stated.taxExclusive, t.taxExclusive);
  cmp('BR-CO-14', 'Total VAT', stated.tax, t.tax);
  cmp('BR-CO-15', 'Total with VAT', stated.taxInclusive, t.taxInclusive);
  cmp('BR-CO-16', 'Amount due', stated.payable, t.payable);
  return out;
}
