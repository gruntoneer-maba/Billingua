import { amt, effectiveRate, lineNet, num, totals } from './calc';
import { FORMATS, type FormatId } from './formats';
import { emptyInvoice, emptyLine, emptyParty, type Invoice, type Party, type VatCategory } from './model';
import type { Stated } from './rules';
import { all, at, attr, el, kids, numVal, serialize, val, type XNode } from './xml';
import { T } from '../i18n';

const NS_INV = 'urn:oasis:names:specification:ubl:schema:xsd:Invoice-2';
const NS_CN = 'urn:oasis:names:specification:ubl:schema:xsd:CreditNote-2';
const NS_CAC = 'urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2';
const NS_CBC = 'urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2';

/** Credit note type codes that must be written as a UBL CreditNote document. */
export const CREDIT_CODES = new Set(['81', '83', '261', '262', '296', '308', '381', '396', '420', '456', '458', '532']);

const cbc = (n: string, a: Record<string, string | undefined> | null, v: string | number | undefined) => el(`cbc:${n}`, a, v === undefined ? '' : String(v));
const cac = (n: string, ...c: (XNode | null | false | undefined | (XNode | null | false)[])[]) => el(`cac:${n}`, null, ...c);

function taxCategory(tag: 'TaxCategory' | 'ClassifiedTaxCategory', cat: VatCategory, rate: number, reason = '', code = ''): XNode {
  return cac(
    tag,
    cbc('ID', null, cat),
    cat === 'O' ? null : cbc('Percent', null, num(effectiveRate(cat, rate), 2)),
    tag === 'TaxCategory' ? cbc('TaxExemptionReasonCode', null, code) : null,
    tag === 'TaxCategory' ? cbc('TaxExemptionReason', null, reason) : null,
    cac('TaxScheme', cbc('ID', null, 'VAT')),
  );
}

function party(p: Party, seller: boolean, creditorId = ''): XNode {
  return cac(
    'Party',
    p.endpoint.id ? cbc('EndpointID', { schemeID: p.endpoint.scheme }, p.endpoint.id) : null,
    seller && creditorId ? cac('PartyIdentification', cbc('ID', { schemeID: 'SEPA' }, creditorId)) : null,
    p.tradingName ? cac('PartyName', cbc('Name', null, p.tradingName)) : null,
    cac(
      'PostalAddress',
      cbc('StreetName', null, p.address.line1),
      cbc('AdditionalStreetName', null, p.address.line2),
      cbc('CityName', null, p.address.city),
      cbc('PostalZone', null, p.address.postcode),
      cbc('CountrySubentity', null, p.address.region),
      cac('Country', cbc('IdentificationCode', null, p.address.country)),
    ),
    p.vatId ? cac('PartyTaxScheme', cbc('CompanyID', null, p.vatId), cac('TaxScheme', cbc('ID', null, 'VAT'))) : null,
    seller && p.taxNumber ? cac('PartyTaxScheme', cbc('CompanyID', null, p.taxNumber), cac('TaxScheme', cbc('ID', null, 'FC'))) : null,
    cac(
      'PartyLegalEntity',
      cbc('RegistrationName', null, p.name),
      cbc('CompanyID', { schemeID: p.legalIdScheme || undefined }, p.legalId),
      seller ? cbc('CompanyLegalForm', null, p.legalInfo) : null,
    ),
    cac('Contact', cbc('Name', null, p.contactName), cbc('Telephone', null, p.contactPhone), cbc('ElectronicMail', null, p.contactEmail)),
  );
}

export function toUBL(inv: Invoice, format: FormatId): string {
  const f = FORMATS[format];
  const t = totals(inv);
  const credit = CREDIT_CODES.has(inv.typeCode);
  const root = credit ? 'CreditNote' : 'Invoice';
  const cur = { currencyID: inv.currency };
  const p = inv.payment;
  const exFor = (c: VatCategory) => inv.exemptions.find((e) => e.category === c);
  const doc = el(
    root,
    { xmlns: credit ? NS_CN : NS_INV, 'xmlns:cac': NS_CAC, 'xmlns:cbc': NS_CBC },
    cbc('CustomizationID', null, f.customization),
    cbc('ProfileID', null, f.profile ?? (format.startsWith('xrechnung') ? 'urn:fdc:peppol.eu:2017:poacc:billing:01:1.0' : '')),
    cbc('ID', null, inv.number),
    cbc('IssueDate', null, inv.issueDate),
    credit ? null : cbc('DueDate', null, inv.dueDate),
    cbc(credit ? 'CreditNoteTypeCode' : 'InvoiceTypeCode', null, inv.typeCode),
    inv.notes
      .split(/\n{2,}/)
      .map((n) => n.trim())
      .filter(Boolean)
      .map((n) => cbc('Note', null, n)),
    cbc('DocumentCurrencyCode', null, inv.currency),
    cbc('BuyerReference', null, inv.buyerReference),
    inv.periodStart || inv.periodEnd ? cac('InvoicePeriod', cbc('StartDate', null, inv.periodStart), cbc('EndDate', null, inv.periodEnd)) : null,
    inv.orderReference ? cac('OrderReference', cbc('ID', null, inv.orderReference)) : null,
    inv.precedingInvoice
      ? cac('BillingReference', cac('InvoiceDocumentReference', cbc('ID', null, inv.precedingInvoice), cbc('IssueDate', null, inv.precedingInvoiceDate)))
      : null,
    inv.contractReference ? cac('ContractDocumentReference', cbc('ID', null, inv.contractReference)) : null,
    credit && inv.projectReference
      ? cac('AdditionalDocumentReference', cbc('ID', null, inv.projectReference), cbc('DocumentTypeCode', null, '50'))
      : null,
    inv.attachments.map((a) =>
      cac(
        'AdditionalDocumentReference',
        cbc('ID', null, a.id || a.filename),
        cbc('DocumentDescription', null, a.description),
        cac('Attachment', cbc('EmbeddedDocumentBinaryObject', { mimeCode: a.mime, filename: a.filename }, a.data)),
      ),
    ),
    !credit && inv.projectReference ? cac('ProjectReference', cbc('ID', null, inv.projectReference)) : null,
    cac('AccountingSupplierParty', party(inv.seller, true, ['59', '49'].includes(p.means) ? p.creditorId : '')),
    cac('AccountingCustomerParty', party(inv.buyer, false)),
    cac(
      'Delivery',
      cbc('ActualDeliveryDate', null, inv.deliveryDate),
      inv.deliverTo.address.country
        ? cac(
            'DeliveryLocation',
            cac(
              'Address',
              cbc('StreetName', null, inv.deliverTo.address.line1),
              cbc('AdditionalStreetName', null, inv.deliverTo.address.line2),
              cbc('CityName', null, inv.deliverTo.address.city),
              cbc('PostalZone', null, inv.deliverTo.address.postcode),
              cbc('CountrySubentity', null, inv.deliverTo.address.region),
              cac('Country', cbc('IdentificationCode', null, inv.deliverTo.address.country)),
            ),
          )
        : null,
      inv.deliverTo.name ? cac('DeliveryParty', cac('PartyName', cbc('Name', null, inv.deliverTo.name))) : null,
    ),
    p.means
      ? cac(
          'PaymentMeans',
          cbc('PaymentMeansCode', null, p.means),
          credit ? cbc('PaymentDueDate', null, inv.dueDate) : null,
          cbc('PaymentID', null, p.reference),
          p.iban && !['59', '49'].includes(p.means)
            ? cac('PayeeFinancialAccount', cbc('ID', null, p.iban.replace(/\s+/g, '')), cbc('Name', null, p.accountName), p.bic ? cac('FinancialInstitutionBranch', cbc('ID', null, p.bic)) : null)
            : null,
          ['59', '49'].includes(p.means)
            ? cac('PaymentMandate', cbc('ID', null, p.mandateRef), p.debitedAccount ? cac('PayerFinancialAccount', cbc('ID', null, p.debitedAccount.replace(/\s+/g, ''))) : null)
            : null,
        )
      : null,
    p.terms ? cac('PaymentTerms', cbc('Note', null, p.terms)) : null,
    inv.allowancesCharges.map((a) =>
      cac(
        'AllowanceCharge',
        cbc('ChargeIndicator', null, a.charge ? 'true' : 'false'),
        cbc('AllowanceChargeReasonCode', null, a.reasonCode),
        cbc('AllowanceChargeReason', null, a.reason),
        cbc('Amount', cur, amt(a.amount)),
        taxCategory('TaxCategory', a.vatCategory, a.vatRate),
      ),
    ),
    cac(
      'TaxTotal',
      cbc('TaxAmount', cur, amt(t.tax)),
      t.groups.map((g) =>
        cac(
          'TaxSubtotal',
          cbc('TaxableAmount', cur, amt(g.taxable)),
          cbc('TaxAmount', cur, amt(g.tax)),
          taxCategory('TaxCategory', g.category, g.rate, exFor(g.category)?.reason ?? '', exFor(g.category)?.code ?? ''),
        ),
      ),
    ),
    cac(
      'LegalMonetaryTotal',
      cbc('LineExtensionAmount', cur, amt(t.lineTotal)),
      cbc('TaxExclusiveAmount', cur, amt(t.taxExclusive)),
      cbc('TaxInclusiveAmount', cur, amt(t.taxInclusive)),
      inv.allowancesCharges.some((a) => !a.charge) ? cbc('AllowanceTotalAmount', cur, amt(t.allowances)) : null,
      inv.allowancesCharges.some((a) => a.charge) ? cbc('ChargeTotalAmount', cur, amt(t.charges)) : null,
      t.prepaid ? cbc('PrepaidAmount', cur, amt(t.prepaid)) : null,
      cbc('PayableAmount', cur, amt(t.payable)),
    ),
    inv.lines.map((l) =>
      cac(
        credit ? 'CreditNoteLine' : 'InvoiceLine',
        cbc('ID', null, l.id),
        cbc('Note', null, l.note),
        cbc(credit ? 'CreditedQuantity' : 'InvoicedQuantity', { unitCode: l.unit }, num(l.quantity)),
        cbc('LineExtensionAmount', cur, amt(lineNet(l))),
        l.allowance
          ? cac('AllowanceCharge', cbc('ChargeIndicator', null, 'false'), cbc('AllowanceChargeReason', null, l.allowanceReason || 'Discount'), cbc('Amount', cur, amt(l.allowance)))
          : null,
        cac(
          'Item',
          cbc('Description', null, l.description),
          cbc('Name', null, l.name),
          l.sellerItemId ? cac('SellersItemIdentification', cbc('ID', null, l.sellerItemId)) : null,
          taxCategory('ClassifiedTaxCategory', l.vatCategory, l.vatRate),
        ),
        cac('Price', cbc('PriceAmount', cur, num(l.price, 4, 2))),
      ),
    ),
  );
  return serialize(doc);
}

/* ---------------- reading ---------------- */

function readParty(e: Element | null): Party {
  const p = emptyParty();
  if (!e) return p;
  p.name = val(e, 'PartyLegalEntity/RegistrationName') || val(e, 'PartyName/Name');
  p.tradingName = val(e, 'PartyLegalEntity/RegistrationName') ? val(e, 'PartyName/Name') : '';
  p.legalId = val(e, 'PartyLegalEntity/CompanyID');
  p.legalIdScheme = attr(e, 'PartyLegalEntity/CompanyID', 'schemeID');
  if (!p.legalId) {
    const pid = all(e, 'PartyIdentification/ID').find((x) => x.getAttribute('schemeID') !== 'SEPA');
    if (pid) {
      p.legalId = val(e, 'PartyIdentification/ID');
      p.legalIdScheme = pid.getAttribute('schemeID') ?? '';
    }
  }
  p.legalInfo = val(e, 'PartyLegalEntity/CompanyLegalForm');
  for (const ts of all(e, 'PartyTaxScheme')) {
    const id = val(ts, 'CompanyID');
    if (val(ts, 'TaxScheme/ID') === 'VAT') p.vatId = id;
    else p.taxNumber = id;
  }
  const a = at(e, 'PostalAddress');
  p.address = {
    line1: val(a, 'StreetName'),
    line2: [val(a, 'AdditionalStreetName'), val(a, 'AddressLine/Line')].filter(Boolean).join(', '),
    city: val(a, 'CityName'),
    postcode: val(a, 'PostalZone'),
    region: val(a, 'CountrySubentity'),
    country: val(a, 'Country/IdentificationCode'),
  };
  p.endpoint = { scheme: attr(e, 'EndpointID', 'schemeID'), id: val(e, 'EndpointID') };
  p.contactName = val(e, 'Contact/Name');
  p.contactPhone = val(e, 'Contact/Telephone');
  p.contactEmail = val(e, 'Contact/ElectronicMail');
  return p;
}

export function fromUBL(doc: Document): { invoice: Invoice; customization: string; warnings: string[]; stated: Stated } {
  const r = doc.documentElement;
  const credit = r.localName === 'CreditNote';
  const inv = emptyInvoice();
  const warnings: string[] = [];
  inv.number = val(r, 'ID');
  inv.issueDate = val(r, 'IssueDate');
  inv.typeCode = val(r, credit ? 'CreditNoteTypeCode' : 'InvoiceTypeCode') || (credit ? '381' : '380');
  inv.dueDate = val(r, 'DueDate') || val(r, 'PaymentMeans/PaymentDueDate');
  inv.currency = val(r, 'DocumentCurrencyCode');
  inv.buyerReference = val(r, 'BuyerReference');
  inv.orderReference = val(r, 'OrderReference/ID');
  inv.contractReference = val(r, 'ContractDocumentReference/ID');
  inv.projectReference = val(r, 'ProjectReference/ID') || val(r, 'AdditionalDocumentReference[DocumentTypeCode=50]/ID');
  inv.precedingInvoice = val(r, 'BillingReference/InvoiceDocumentReference/ID');
  inv.precedingInvoiceDate = val(r, 'BillingReference/InvoiceDocumentReference/IssueDate');
  inv.notes = kids(r, 'Note')
    .map((n) => (n.textContent ?? '').trim())
    .filter(Boolean)
    .join('\n\n');
  inv.deliveryDate = val(r, 'Delivery/ActualDeliveryDate');
  const da = at(r, 'Delivery/DeliveryLocation/Address');
  inv.deliverTo = {
    name: val(r, 'Delivery/DeliveryParty/PartyName/Name'),
    address: {
      line1: val(da, 'StreetName'),
      line2: val(da, 'AdditionalStreetName'),
      city: val(da, 'CityName'),
      postcode: val(da, 'PostalZone'),
      region: val(da, 'CountrySubentity'),
      country: val(da, 'Country/IdentificationCode'),
    },
  };
  inv.periodStart = val(r, 'InvoicePeriod/StartDate');
  inv.periodEnd = val(r, 'InvoicePeriod/EndDate');
  inv.seller = readParty(at(r, 'AccountingSupplierParty/Party'));
  inv.buyer = readParty(at(r, 'AccountingCustomerParty/Party'));
  const pm = at(r, 'PaymentMeans');
  inv.payment = {
    means: val(pm, 'PaymentMeansCode'),
    iban: val(pm, 'PayeeFinancialAccount/ID'),
    accountName: val(pm, 'PayeeFinancialAccount/Name'),
    bic: val(pm, 'PayeeFinancialAccount/FinancialInstitutionBranch/ID'),
    reference: val(pm, 'PaymentID'),
    terms: all(r, 'PaymentTerms/Note')
      .map((n) => (n.textContent ?? '').trim())
      .join('\n'),
    mandateRef: val(pm, 'PaymentMandate/ID'),
    creditorId: val(r, 'AccountingSupplierParty/Party/PartyIdentification/ID[@schemeID=SEPA]'),
    debitedAccount: val(pm, 'PaymentMandate/PayerFinancialAccount/ID'),
  };
  if (all(r, 'PaymentMeans').length > 1) warnings.push(T('Only the first payment method was imported.'));
  inv.allowancesCharges = kids(r, 'AllowanceCharge').map((a) => ({
    charge: val(a, 'ChargeIndicator') === 'true',
    amount: numVal(a, 'Amount'),
    reason: val(a, 'AllowanceChargeReason'),
    reasonCode: val(a, 'AllowanceChargeReasonCode'),
    vatCategory: (val(a, 'TaxCategory/ID') || 'S') as VatCategory,
    vatRate: numVal(a, 'TaxCategory/Percent'),
  }));
  inv.exemptions = all(r, 'TaxTotal/TaxSubtotal/TaxCategory')
    .filter((c) => val(c, 'TaxExemptionReason') || val(c, 'TaxExemptionReasonCode'))
    .map((c) => ({ category: val(c, 'ID') as VatCategory, reason: val(c, 'TaxExemptionReason'), code: val(c, 'TaxExemptionReasonCode') }));
  inv.prepaid = numVal(r, 'LegalMonetaryTotal/PrepaidAmount');
  if (numVal(r, 'LegalMonetaryTotal/PayableRoundingAmount')) warnings.push(T('A payable rounding amount was dropped.'));
  inv.lines = kids(r, credit ? 'CreditNoteLine' : 'InvoiceLine').map((l, i) => {
    const base = numVal(l, 'Price/BaseQuantity') || 1;
    const line = emptyLine(i + 1);
    line.id = val(l, 'ID') || String(i + 1);
    line.note = val(l, 'Note');
    const q = at(l, credit ? 'CreditedQuantity' : 'InvoicedQuantity');
    line.quantity = numVal(l, credit ? 'CreditedQuantity' : 'InvoicedQuantity');
    line.unit = q?.getAttribute('unitCode') ?? 'C62';
    line.price = numVal(l, 'Price/PriceAmount') / base;
    const allowances = kids(l, 'AllowanceCharge');
    let allow = 0;
    for (const a of allowances) allow += (val(a, 'ChargeIndicator') === 'true' ? -1 : 1) * numVal(a, 'Amount');
    line.allowance = Math.round(allow * 100) / 100;
    line.allowanceReason = val(allowances[0], 'AllowanceChargeReason');
    line.name = val(l, 'Item/Name');
    line.description = val(l, 'Item/Description');
    line.sellerItemId = val(l, 'Item/SellersItemIdentification/ID');
    line.vatCategory = (val(l, 'Item/ClassifiedTaxCategory/ID') || 'S') as VatCategory;
    line.vatRate = numVal(l, 'Item/ClassifiedTaxCategory/Percent');
    if (base !== 1) warnings.push(T('Line {n}: price per {base} units converted to a unit price.', { n: line.id, base }));
    return line;
  });
  inv.attachments = all(r, 'AdditionalDocumentReference')
    .filter((d) => at(d, 'Attachment/EmbeddedDocumentBinaryObject'))
    .map((d) => ({
      id: val(d, 'ID'),
      description: val(d, 'DocumentDescription'),
      filename: attr(d, 'Attachment/EmbeddedDocumentBinaryObject', 'filename'),
      mime: attr(d, 'Attachment/EmbeddedDocumentBinaryObject', 'mimeCode'),
      data: val(d, 'Attachment/EmbeddedDocumentBinaryObject').replace(/\s+/g, ''),
    }));
  const lmt = at(r, 'LegalMonetaryTotal');
  const taxTotal = all(r, 'TaxTotal').find((x) => attr(x, 'TaxAmount', 'currencyID') === inv.currency) ?? at(r, 'TaxTotal');
  const stated: Stated = {
    lineTotal: numVal(lmt, 'LineExtensionAmount'),
    taxExclusive: numVal(lmt, 'TaxExclusiveAmount'),
    tax: numVal(taxTotal, 'TaxAmount'),
    taxInclusive: numVal(lmt, 'TaxInclusiveAmount'),
    payable: numVal(lmt, 'PayableAmount') - numVal(lmt, 'PayableRoundingAmount'),
  };
  return { invoice: inv, customization: val(r, 'CustomizationID'), warnings, stated };
}
