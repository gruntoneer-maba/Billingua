import { amt, effectiveRate, lineNet, num, totals } from './calc';
import { FORMATS, type FormatId } from './formats';
import { emptyInvoice, emptyLine, emptyParty, type Invoice, type Party, type VatCategory } from './model';
import type { Stated } from './rules';
import { all, at, attr, el, kids, numVal, serialize, val, type XNode } from './xml';
import { T } from '../i18n';

const NS = {
  rsm: 'urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100',
  ram: 'urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100',
  udt: 'urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100',
  qdt: 'urn:un:unece:uncefact:data:standard:QualifiedDataType:100',
};

const ram = (n: string, ...c: (XNode | string | null | false | undefined | (XNode | null | false)[])[]) => el(`ram:${n}`, null, ...c);
const ramA = (n: string, a: Record<string, string | undefined>, v: string) => el(`ram:${n}`, a, v);
const d102 = (iso: string) => iso.replace(/-/g, '');
const udtDate = (tag: string, iso: string) => (iso ? ram(tag, el('udt:DateTimeString', { format: '102' }, d102(iso))) : null);

function tradeParty(p: Party, seller: boolean): XNode[] {
  return [
    ram('Name', p.name),
    seller ? ram('Description', p.legalInfo) : null,
    p.legalId || p.tradingName
      ? ram('SpecifiedLegalOrganization', p.legalId ? ramA('ID', { schemeID: p.legalIdScheme || undefined }, p.legalId) : null, ram('TradingBusinessName', p.tradingName))
      : null,
    p.contactName || p.contactPhone || p.contactEmail
      ? ram(
          'DefinedTradeContact',
          ram('PersonName', p.contactName),
          p.contactPhone ? ram('TelephoneUniversalCommunication', ram('CompleteNumber', p.contactPhone)) : null,
          p.contactEmail ? ram('EmailURIUniversalCommunication', ram('URIID', p.contactEmail)) : null,
        )
      : null,
    ram(
      'PostalTradeAddress',
      ram('PostcodeCode', p.address.postcode),
      ram('LineOne', p.address.line1),
      ram('LineTwo', p.address.line2),
      ram('CityName', p.address.city),
      ram('CountryID', p.address.country),
      ram('CountrySubDivisionName', p.address.region),
    ),
    p.endpoint.id ? ram('URIUniversalCommunication', ramA('URIID', { schemeID: p.endpoint.scheme }, p.endpoint.id)) : null,
    p.vatId ? ram('SpecifiedTaxRegistration', ramA('ID', { schemeID: 'VA' }, p.vatId)) : null,
    seller && p.taxNumber ? ram('SpecifiedTaxRegistration', ramA('ID', { schemeID: 'FC' }, p.taxNumber)) : null,
  ].filter((x): x is XNode => !!x);
}

export function toCII(inv: Invoice, format: FormatId): string {
  const f = FORMATS[format];
  const t = totals(inv);
  const p = inv.payment;
  const debit = ['59', '49'].includes(p.means);
  const exFor = (c: VatCategory) => inv.exemptions.find((e) => e.category === c);
  const rate = (c: VatCategory, r: number) => (c === 'O' ? null : ram('RateApplicablePercent', num(effectiveRate(c, r), 2)));

  const doc = el(
    'rsm:CrossIndustryInvoice',
    { 'xmlns:rsm': NS.rsm, 'xmlns:ram': NS.ram, 'xmlns:udt': NS.udt, 'xmlns:qdt': NS.qdt },
    el(
      'rsm:ExchangedDocumentContext',
      null,
      format.startsWith('xrechnung') ? ram('BusinessProcessSpecifiedDocumentContextParameter', ram('ID', 'urn:fdc:peppol.eu:2017:poacc:billing:01:1.0')) : null,
      ram('GuidelineSpecifiedDocumentContextParameter', ram('ID', f.customization)),
    ),
    el(
      'rsm:ExchangedDocument',
      null,
      ram('ID', inv.number),
      ram('TypeCode', inv.typeCode),
      udtDate('IssueDateTime', inv.issueDate),
      inv.notes
        .split(/\n{2,}/)
        .map((n) => n.trim())
        .filter(Boolean)
        .map((n) => ram('IncludedNote', ram('Content', n))),
    ),
    el(
      'rsm:SupplyChainTradeTransaction',
      null,
      inv.lines.map((l) =>
        ram(
          'IncludedSupplyChainTradeLineItem',
          ram('AssociatedDocumentLineDocument', ram('LineID', l.id), l.note ? ram('IncludedNote', ram('Content', l.note)) : null),
          ram('SpecifiedTradeProduct', ram('SellerAssignedID', l.sellerItemId), ram('Name', l.name), ram('Description', l.description)),
          ram('SpecifiedLineTradeAgreement', ram('NetPriceProductTradePrice', ram('ChargeAmount', num(l.price, 4, 2)))),
          ram('SpecifiedLineTradeDelivery', ramA('BilledQuantity', { unitCode: l.unit }, num(l.quantity))),
          ram(
            'SpecifiedLineTradeSettlement',
            ram('ApplicableTradeTax', ram('TypeCode', 'VAT'), ram('CategoryCode', l.vatCategory), rate(l.vatCategory, l.vatRate)),
            l.allowance
              ? ram(
                  'SpecifiedTradeAllowanceCharge',
                  ram('ChargeIndicator', el('udt:Indicator', null, 'false')),
                  ram('ActualAmount', amt(l.allowance)),
                  ram('Reason', l.allowanceReason || 'Discount'),
                )
              : null,
            ram('SpecifiedTradeSettlementLineMonetarySummation', ram('LineTotalAmount', amt(lineNet(l)))),
          ),
        ),
      ),
      ram(
        'ApplicableHeaderTradeAgreement',
        ram('BuyerReference', inv.buyerReference),
        ram('SellerTradeParty', ...tradeParty(inv.seller, true)),
        ram('BuyerTradeParty', ...tradeParty(inv.buyer, false)),
        inv.orderReference ? ram('BuyerOrderReferencedDocument', ram('IssuerAssignedID', inv.orderReference)) : null,
        inv.contractReference ? ram('ContractReferencedDocument', ram('IssuerAssignedID', inv.contractReference)) : null,
        inv.attachments.map((a) =>
          ram(
            'AdditionalReferencedDocument',
            ram('IssuerAssignedID', a.id || a.filename),
            ram('TypeCode', '916'),
            ram('Name', a.description),
            el('ram:AttachmentBinaryObject', { mimeCode: a.mime, filename: a.filename }, a.data),
          ),
        ),
        inv.projectReference ? ram('SpecifiedProcuringProject', ram('ID', inv.projectReference), ram('Name', 'Project')) : null,
      ),
      // ApplicableHeaderTradeDelivery is mandatory in the schema even when empty.
      el(
        'ram:ApplicableHeaderTradeDelivery',
        null,
        inv.deliverTo.name || inv.deliverTo.address.country
          ? ram(
              'ShipToTradeParty',
              ram('Name', inv.deliverTo.name),
              inv.deliverTo.address.country
                ? ram(
                    'PostalTradeAddress',
                    ram('PostcodeCode', inv.deliverTo.address.postcode),
                    ram('LineOne', inv.deliverTo.address.line1),
                    ram('LineTwo', inv.deliverTo.address.line2),
                    ram('CityName', inv.deliverTo.address.city),
                    ram('CountryID', inv.deliverTo.address.country),
                    ram('CountrySubDivisionName', inv.deliverTo.address.region),
                  )
                : null,
            )
          : null,
        inv.deliveryDate ? ram('ActualDeliverySupplyChainEvent', udtDate('OccurrenceDateTime', inv.deliveryDate)) : null,
        '\u200B',
      ),
      ram(
        'ApplicableHeaderTradeSettlement',
        debit ? ram('CreditorReferenceID', p.creditorId) : null,
        ram('PaymentReference', p.reference),
        ram('InvoiceCurrencyCode', inv.currency),
        p.means
          ? ram(
              'SpecifiedTradeSettlementPaymentMeans',
              ram('TypeCode', p.means),
              debit && p.debitedAccount ? ram('PayerPartyDebtorFinancialAccount', ram('IBANID', p.debitedAccount.replace(/\s+/g, ''))) : null,
              !debit && p.iban ? ram('PayeePartyCreditorFinancialAccount', ram('IBANID', p.iban.replace(/\s+/g, '')), ram('AccountName', p.accountName)) : null,
              !debit && p.bic ? ram('PayeeSpecifiedCreditorFinancialInstitution', ram('BICID', p.bic)) : null,
            )
          : null,
        t.groups.map((g) =>
          ram(
            'ApplicableTradeTax',
            ram('CalculatedAmount', amt(g.tax)),
            ram('TypeCode', 'VAT'),
            ram('ExemptionReason', exFor(g.category)?.reason ?? ''),
            ram('BasisAmount', amt(g.taxable)),
            ram('CategoryCode', g.category),
            ram('ExemptionReasonCode', exFor(g.category)?.code ?? ''),
            rate(g.category, g.rate),
          ),
        ),
        inv.periodStart || inv.periodEnd ? ram('BillingSpecifiedPeriod', udtDate('StartDateTime', inv.periodStart), udtDate('EndDateTime', inv.periodEnd)) : null,
        inv.allowancesCharges.map((a) =>
          ram(
            'SpecifiedTradeAllowanceCharge',
            ram('ChargeIndicator', el('udt:Indicator', null, a.charge ? 'true' : 'false')),
            ram('ActualAmount', amt(a.amount)),
            ram('ReasonCode', a.reasonCode),
            ram('Reason', a.reason),
            ram('CategoryTradeTax', ram('TypeCode', 'VAT'), ram('CategoryCode', a.vatCategory), rate(a.vatCategory, a.vatRate)),
          ),
        ),
        p.terms || inv.dueDate || (debit && p.mandateRef)
          ? ram('SpecifiedTradePaymentTerms', ram('Description', p.terms), udtDate('DueDateDateTime', inv.dueDate), debit ? ram('DirectDebitMandateID', p.mandateRef) : null)
          : null,
        ram(
          'SpecifiedTradeSettlementHeaderMonetarySummation',
          ram('LineTotalAmount', amt(t.lineTotal)),
          inv.allowancesCharges.some((a) => a.charge) ? ram('ChargeTotalAmount', amt(t.charges)) : null,
          inv.allowancesCharges.some((a) => !a.charge) ? ram('AllowanceTotalAmount', amt(t.allowances)) : null,
          ram('TaxBasisTotalAmount', amt(t.taxExclusive)),
          ramA('TaxTotalAmount', { currencyID: inv.currency }, amt(t.tax)),
          ram('GrandTotalAmount', amt(t.taxInclusive)),
          t.prepaid ? ram('TotalPrepaidAmount', amt(t.prepaid)) : null,
          ram('DuePayableAmount', amt(t.payable)),
        ),
        inv.precedingInvoice
          ? ram(
              'InvoiceReferencedDocument',
              ram('IssuerAssignedID', inv.precedingInvoice),
              inv.precedingInvoiceDate ? ram('FormattedIssueDateTime', el('qdt:DateTimeString', { format: '102' }, d102(inv.precedingInvoiceDate))) : null,
            )
          : null,
      ),
    ),
  );
  // The zero-width placeholder keeps the mandatory empty delivery element; strip it after serialising.
  return serialize(doc)
    .replace(/<ram:ApplicableHeaderTradeDelivery>\u200B<\/ram:ApplicableHeaderTradeDelivery>/, '<ram:ApplicableHeaderTradeDelivery/>')
    .replace(/\n\s*\u200B(?=\n)/, '');
}

/* ---------------- reading ---------------- */

const date102 = (e: Element | null, path: string): string => {
  const s = val(e, path);
  return /^\d{8}$/.test(s) ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}` : s;
};

function readParty(e: Element | null): Party {
  const p = emptyParty();
  if (!e) return p;
  p.name = val(e, 'Name');
  p.legalInfo = val(e, 'Description');
  p.legalId = val(e, 'SpecifiedLegalOrganization/ID');
  p.legalIdScheme = attr(e, 'SpecifiedLegalOrganization/ID', 'schemeID');
  p.tradingName = val(e, 'SpecifiedLegalOrganization/TradingBusinessName');
  for (const r of all(e, 'SpecifiedTaxRegistration/ID')) {
    if (r.getAttribute('schemeID') === 'VA') p.vatId = (r.textContent ?? '').trim();
    else p.taxNumber = (r.textContent ?? '').trim();
  }
  const a = at(e, 'PostalTradeAddress');
  p.address = {
    line1: val(a, 'LineOne'),
    line2: [val(a, 'LineTwo'), val(a, 'LineThree')].filter(Boolean).join(', '),
    city: val(a, 'CityName'),
    postcode: val(a, 'PostcodeCode'),
    region: val(a, 'CountrySubDivisionName'),
    country: val(a, 'CountryID'),
  };
  p.endpoint = { scheme: attr(e, 'URIUniversalCommunication/URIID', 'schemeID'), id: val(e, 'URIUniversalCommunication/URIID') };
  p.contactName = val(e, 'DefinedTradeContact/PersonName') || val(e, 'DefinedTradeContact/DepartmentName');
  p.contactPhone = val(e, 'DefinedTradeContact/TelephoneUniversalCommunication/CompleteNumber');
  p.contactEmail = val(e, 'DefinedTradeContact/EmailURIUniversalCommunication/URIID');
  return p;
}

export function fromCII(doc: Document): { invoice: Invoice; customization: string; warnings: string[]; stated: Stated } {
  const r = doc.documentElement;
  const inv = emptyInvoice();
  const warnings: string[] = [];
  const tx = at(r, 'SupplyChainTradeTransaction');
  const ag = at(tx, 'ApplicableHeaderTradeAgreement');
  const st = at(tx, 'ApplicableHeaderTradeSettlement');
  inv.number = val(r, 'ExchangedDocument/ID');
  inv.typeCode = val(r, 'ExchangedDocument/TypeCode') || '380';
  inv.issueDate = date102(r, 'ExchangedDocument/IssueDateTime/DateTimeString');
  inv.notes = all(r, 'ExchangedDocument/IncludedNote/Content')
    .map((n) => (n.textContent ?? '').trim())
    .filter(Boolean)
    .join('\n\n');
  inv.currency = val(st, 'InvoiceCurrencyCode');
  inv.buyerReference = val(ag, 'BuyerReference');
  inv.orderReference = val(ag, 'BuyerOrderReferencedDocument/IssuerAssignedID');
  inv.contractReference = val(ag, 'ContractReferencedDocument/IssuerAssignedID');
  inv.projectReference = val(ag, 'SpecifiedProcuringProject/ID');
  inv.seller = readParty(at(ag, 'SellerTradeParty'));
  inv.buyer = readParty(at(ag, 'BuyerTradeParty'));
  inv.deliveryDate = date102(tx, 'ApplicableHeaderTradeDelivery/ActualDeliverySupplyChainEvent/OccurrenceDateTime/DateTimeString');
  const sh = at(tx, 'ApplicableHeaderTradeDelivery/ShipToTradeParty');
  inv.deliverTo = {
    name: val(sh, 'Name'),
    address: {
      line1: val(sh, 'PostalTradeAddress/LineOne'),
      line2: val(sh, 'PostalTradeAddress/LineTwo'),
      city: val(sh, 'PostalTradeAddress/CityName'),
      postcode: val(sh, 'PostalTradeAddress/PostcodeCode'),
      region: val(sh, 'PostalTradeAddress/CountrySubDivisionName'),
      country: val(sh, 'PostalTradeAddress/CountryID'),
    },
  };
  inv.periodStart = date102(st, 'BillingSpecifiedPeriod/StartDateTime/DateTimeString');
  inv.periodEnd = date102(st, 'BillingSpecifiedPeriod/EndDateTime/DateTimeString');
  inv.dueDate = date102(st, 'SpecifiedTradePaymentTerms/DueDateDateTime/DateTimeString');
  inv.precedingInvoice = val(st, 'InvoiceReferencedDocument/IssuerAssignedID');
  inv.precedingInvoiceDate = date102(st, 'InvoiceReferencedDocument/FormattedIssueDateTime/DateTimeString');
  const pm = at(st, 'SpecifiedTradeSettlementPaymentMeans');
  inv.payment = {
    means: val(pm, 'TypeCode'),
    iban: val(pm, 'PayeePartyCreditorFinancialAccount/IBANID') || val(pm, 'PayeePartyCreditorFinancialAccount/ProprietaryID'),
    accountName: val(pm, 'PayeePartyCreditorFinancialAccount/AccountName'),
    bic: val(pm, 'PayeeSpecifiedCreditorFinancialInstitution/BICID'),
    reference: val(st, 'PaymentReference'),
    terms: all(st, 'SpecifiedTradePaymentTerms/Description')
      .map((n) => (n.textContent ?? '').trim())
      .join('\n'),
    mandateRef: val(st, 'SpecifiedTradePaymentTerms/DirectDebitMandateID'),
    creditorId: val(st, 'CreditorReferenceID'),
    debitedAccount: val(pm, 'PayerPartyDebtorFinancialAccount/IBANID'),
  };
  if (all(st, 'SpecifiedTradeSettlementPaymentMeans').length > 1) warnings.push(T('Only the first payment method was imported.'));
  inv.allowancesCharges = kids(st, 'SpecifiedTradeAllowanceCharge').map((a) => ({
    charge: val(a, 'ChargeIndicator/Indicator') === 'true',
    amount: numVal(a, 'ActualAmount'),
    reason: val(a, 'Reason'),
    reasonCode: val(a, 'ReasonCode'),
    vatCategory: (val(a, 'CategoryTradeTax/CategoryCode') || 'S') as VatCategory,
    vatRate: numVal(a, 'CategoryTradeTax/RateApplicablePercent'),
  }));
  inv.exemptions = kids(st, 'ApplicableTradeTax')
    .filter((c) => val(c, 'ExemptionReason') || val(c, 'ExemptionReasonCode'))
    .map((c) => ({ category: val(c, 'CategoryCode') as VatCategory, reason: val(c, 'ExemptionReason'), code: val(c, 'ExemptionReasonCode') }));
  inv.prepaid = numVal(st, 'SpecifiedTradeSettlementHeaderMonetarySummation/TotalPrepaidAmount');
  if (numVal(st, 'SpecifiedTradeSettlementHeaderMonetarySummation/RoundingAmount')) warnings.push(T('A payable rounding amount was dropped.'));
  inv.lines = kids(tx, 'IncludedSupplyChainTradeLineItem').map((l, i) => {
    const line = emptyLine(i + 1);
    const base = numVal(l, 'SpecifiedLineTradeAgreement/NetPriceProductTradePrice/BasisQuantity') || 1;
    line.id = val(l, 'AssociatedDocumentLineDocument/LineID') || String(i + 1);
    line.note = val(l, 'AssociatedDocumentLineDocument/IncludedNote/Content');
    line.name = val(l, 'SpecifiedTradeProduct/Name');
    line.description = val(l, 'SpecifiedTradeProduct/Description');
    line.sellerItemId = val(l, 'SpecifiedTradeProduct/SellerAssignedID');
    line.quantity = numVal(l, 'SpecifiedLineTradeDelivery/BilledQuantity');
    line.unit = attr(l, 'SpecifiedLineTradeDelivery/BilledQuantity', 'unitCode') || 'C62';
    line.price = numVal(l, 'SpecifiedLineTradeAgreement/NetPriceProductTradePrice/ChargeAmount') / base;
    const s = at(l, 'SpecifiedLineTradeSettlement');
    let allow = 0;
    const acs = kids(s, 'SpecifiedTradeAllowanceCharge');
    for (const a of acs) allow += (val(a, 'ChargeIndicator/Indicator') === 'true' ? -1 : 1) * numVal(a, 'ActualAmount');
    line.allowance = Math.round(allow * 100) / 100;
    line.allowanceReason = val(acs[0], 'Reason');
    line.vatCategory = (val(s, 'ApplicableTradeTax/CategoryCode') || 'S') as VatCategory;
    line.vatRate = numVal(s, 'ApplicableTradeTax/RateApplicablePercent');
    if (base !== 1) warnings.push(T('Line {n}: price per {base} units converted to a unit price.', { n: line.id, base }));
    return line;
  });
  inv.attachments = all(ag, 'AdditionalReferencedDocument')
    .filter((d) => at(d, 'AttachmentBinaryObject'))
    .map((d) => ({
      id: val(d, 'IssuerAssignedID'),
      description: val(d, 'Name'),
      filename: attr(d, 'AttachmentBinaryObject', 'filename'),
      mime: attr(d, 'AttachmentBinaryObject', 'mimeCode'),
      data: val(d, 'AttachmentBinaryObject').replace(/\s+/g, ''),
    }));
  const ms = at(st, 'SpecifiedTradeSettlementHeaderMonetarySummation');
  const taxEl = all(ms, 'TaxTotalAmount').find((x) => x.getAttribute('currencyID') === inv.currency) ?? at(ms, 'TaxTotalAmount');
  const stated: Stated = {
    lineTotal: numVal(ms, 'LineTotalAmount'),
    taxExclusive: numVal(ms, 'TaxBasisTotalAmount'),
    tax: Number((taxEl?.textContent ?? '0').trim()) || 0,
    taxInclusive: numVal(ms, 'GrandTotalAmount'),
    payable: numVal(ms, 'DuePayableAmount') - numVal(ms, 'RoundingAmount'),
  };
  return { invoice: inv, customization: val(r, 'ExchangedDocumentContext/GuidelineSpecifiedDocumentContextParameter/ID'), warnings, stated };
}
