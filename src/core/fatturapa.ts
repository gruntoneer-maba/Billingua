/**
 * Italy's FatturaPA (FatturaElettronica 1.2.3, FPR12 for businesses and consumers, FPA12 for public
 * bodies), the format accepted by the Sistema di Interscambio (SDI) since 2019.
 * Writing maps the EN 16931 model onto FatturaPA; reading does the reverse.
 * tests/national.test.ts validates the output against the official XSD.
 */
import { amt, lineNet, num, round, totals } from './calc';
import { unitName } from './labels';
import { emptyInvoice, emptyLine, emptyParty, type Invoice, type Party, type VatCategory } from './model';
import type { Stated } from './rules';
import { splitVat } from './ksef';
import { all, at, el, numVal, serialize, val, type XNode } from './xml';
import { T } from '../i18n';

export const FPA_NS = 'http://ivaservizi.agenziaentrate.gov.it/docs/xsd/fatture/v1.2';

/** FatturaPA text fields only take Latin-1: keep accents that fit, replace the rest. */
export function latin1(s: string): string {
  return s
    .replace(/[–—]/g, '-')
    .replace(/[„“”«»]/g, '"')
    .replace(/[‚‘’]/g, "'")
    .replace(/€/g, 'EUR')
    .replace(/…/g, '...')
    .replace(/[^\u0000-\u00FF]/g, (c) => c.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\u0000-\u00FF]/g, '?'))
    .replace(/[\r\n\t]+/g, ' ')
    .trim();
}
const lt = (s: string, max: number) => latin1(s).slice(0, max);

/** The "Natura" code that explains why a line carries no VAT. */
export function natura(cat: VatCategory, buyerCountry: string): string {
  switch (cat) {
    case 'E':
      return 'N4';
    case 'K':
      return 'N3.2';
    case 'G':
      return 'N3.1';
    case 'O':
      return 'N2.2';
    case 'Z':
      return 'N3.6';
    case 'AE':
      return buyerCountry && buyerCountry !== 'IT' ? 'N2.1' : 'N6.9';
    default:
      return '';
  }
}

const MP: Record<string, string> = { '10': 'MP01', '20': 'MP02', '30': 'MP05', '58': 'MP05', '31': 'MP05', '42': 'MP05', '59': 'MP19', '49': 'MP19', '48': 'MP08', '54': 'MP08', '57': 'MP05' };

const TD: Record<string, string> = { '380': 'TD01', '381': 'TD04', '384': 'TD01', '389': 'TD01', '326': 'TD01', '386': 'TD02', '875': 'TD01', '877': 'TD01' };

/** Seller in the "forfettario" flat-rate scheme: every line is outside the scope of VAT. */
const forfettario = (inv: Invoice) => inv.seller.address.country === 'IT' && inv.lines.length > 0 && inv.lines.every((l) => l.vatCategory === 'O');

function sede(p: Party): XNode {
  const a = p.address;
  const it = a.country === 'IT';
  return el(
    'Sede',
    null,
    el('Indirizzo', null, lt([a.line1, a.line2].filter(Boolean).join(', ') || a.city || '-', 60)),
    el('CAP', null, it || /^\d{5}$/.test(a.postcode) ? a.postcode : '00000'),
    el('Comune', null, lt(a.city || '-', 60)),
    it && /^[A-Z]{2}$/.test(a.region.trim().toUpperCase()) ? el('Provincia', null, a.region.trim().toUpperCase()) : null,
    el('Nazione', null, a.country === 'GR' ? 'EL' : a.country),
  );
}

function idFiscale(p: Party): XNode | null {
  if (!p.vatId) return null;
  const { prefix, id } = splitVat(p.vatId, p.address.country);
  return el('IdFiscaleIVA', null, el('IdPaese', null, prefix), el('IdCodice', null, id.slice(0, 28)));
}

/** Where SDI delivers the invoice: a 7-character recipient code, a PEC address, or the buyer's tax drawer. */
export function recipient(inv: Invoice): { pa: boolean; code: string; pec: string } {
  const e = inv.buyer.endpoint;
  if (e.scheme === '0201' && e.id) return { pa: true, code: e.id.trim().toUpperCase(), pec: '' };
  if (e.scheme === '0205' && e.id) return { pa: false, code: e.id.trim().toUpperCase(), pec: '' };
  if (inv.buyer.address.country && inv.buyer.address.country !== 'IT') return { pa: false, code: 'XXXXXXX', pec: '' };
  if (e.scheme === 'EM' && e.id) return { pa: false, code: '0000000', pec: e.id.trim() };
  return { pa: false, code: '0000000', pec: '' };
}

/** SDI requires file names like IT01234567890_00001.xml (country, VAT or tax code, then a 5-character progressive). */
export function fpaFileName(inv: Invoice): string {
  const s = splitVat(inv.seller.vatId || inv.seller.taxNumber, inv.seller.address.country);
  const prog = (inv.number.replace(/[^A-Za-z0-9]/g, '').slice(-5) || '1').padStart(5, '0');
  return `${s.prefix}${s.id}_${prog}.xml`;
}

export function toFatturaPA(inv: Invoice): string {
  const t = totals(inv);
  const buyerCountry = inv.buyer.address.country;
  const dest = recipient(inv);
  const versione = dest.pa ? 'FPA12' : 'FPR12';
  const seller = splitVat(inv.seller.vatId || inv.seller.taxNumber, inv.seller.address.country);
  const progressive = (inv.number.replace(/[^A-Za-z0-9]/g, '').slice(-10) || '1').padStart(5, '0').slice(-10);

  const nat = (cat: VatCategory) => natura(cat, buyerCountry);
  const rate = (cat: VatCategory, r: number) => amt(nat(cat) ? 0 : r);

  let n = 0;
  const lines: XNode[] = inv.lines.map((l) => {
    n += 1;
    const neg = l.quantity < 0;
    const q = Math.abs(l.quantity);
    const price = neg ? -l.price : l.price;
    const disc = l.allowance && q ? round(l.allowance / q, 8) * (neg ? -1 : 1) : 0;
    return el(
      'DettaglioLinee',
      null,
      el('NumeroLinea', null, n),
      l.sellerItemId ? el('CodiceArticolo', null, el('CodiceTipo', null, 'SKU'), el('CodiceValore', null, lt(l.sellerItemId, 35))) : null,
      el('Descrizione', null, lt([l.name, l.description].filter(Boolean).join(' - ') || '-', 1000)),
      el('Quantita', null, num(q, 8, 2)),
      el('UnitaMisura', null, lt(unitName(l.unit, 'it'), 10)),
      el('PrezzoUnitario', null, num(price, 8, 2)),
      disc ? el('ScontoMaggiorazione', null, el('Tipo', null, disc > 0 ? 'SC' : 'MG'), el('Importo', null, num(Math.abs(disc), 8, 2))) : null,
      el('PrezzoTotale', null, amt(lineNet(l))),
      el('AliquotaIVA', null, rate(l.vatCategory, l.vatRate)),
      el('Natura', null, nat(l.vatCategory)),
    );
  });
  for (const a of inv.allowancesCharges) {
    n += 1;
    const v = a.charge ? a.amount : -a.amount;
    lines.push(
      el(
        'DettaglioLinee',
        null,
        el('NumeroLinea', null, n),
        el('TipoCessionePrestazione', null, a.charge ? 'AC' : 'SC'),
        el('Descrizione', null, lt(a.reason || (a.charge ? 'Spese accessorie' : 'Sconto'), 1000)),
        el('PrezzoUnitario', null, amt(v)),
        el('PrezzoTotale', null, amt(v)),
        el('AliquotaIVA', null, rate(a.vatCategory, a.vatRate)),
        el('Natura', null, nat(a.vatCategory)),
      ),
    );
  }

  const summary = t.groups.map((g) =>
    el(
      'DatiRiepilogo',
      null,
      el('AliquotaIVA', null, rate(g.category, g.rate)),
      el('Natura', null, nat(g.category)),
      el('ImponibileImporto', null, amt(g.taxable)),
      el('Imposta', null, amt(g.tax)),
      nat(g.category).startsWith('N6') || nat(g.category) ? null : el('EsigibilitaIVA', null, 'I'),
      nat(g.category) ? el('RiferimentoNormativo', null, lt(g.exemptionReason || g.exemptionCode || nat(g.category), 100)) : null,
    ),
  );

  // Stamp duty (imposta di bollo, EUR 2) applies to Italian invoices with more than EUR 77.47 without VAT.
  const noVat = t.groups.filter((g) => ['N2.1', 'N2.2', 'N3.5', 'N3.6', 'N4'].includes(nat(g.category))).reduce((s, g) => s + g.taxable, 0);
  const bollo = inv.seller.address.country === 'IT' && inv.currency === 'EUR' && noVat > 77.47;

  const causale: string[] = [];
  for (let s = latin1(inv.notes); s; s = s.slice(200)) causale.push(s.slice(0, 200));

  const p = inv.payment;
  const mp = MP[p.means] ?? (p.means ? 'MP05' : '');
  const root = el(
    'p:FatturaElettronica',
    { versione, 'xmlns:p': FPA_NS, 'xmlns:ds': 'http://www.w3.org/2000/09/xmldsig#', 'xmlns:xsi': 'http://www.w3.org/2001/XMLSchema-instance' },
    el(
      'FatturaElettronicaHeader',
      null,
      el(
        'DatiTrasmissione',
        null,
        el('IdTrasmittente', null, el('IdPaese', null, seller.prefix), el('IdCodice', null, seller.id)),
        el('ProgressivoInvio', null, progressive),
        el('FormatoTrasmissione', null, versione),
        el('CodiceDestinatario', null, dest.code),
        el('PECDestinatario', null, dest.pec),
      ),
      el(
        'CedentePrestatore',
        null,
        el(
          'DatiAnagrafici',
          null,
          idFiscale(inv.seller) ?? el('IdFiscaleIVA', null, el('IdPaese', null, seller.prefix), el('IdCodice', null, seller.id)),
          inv.seller.taxNumber && inv.seller.address.country === 'IT' ? el('CodiceFiscale', null, inv.seller.taxNumber.replace(/\s/g, '').toUpperCase()) : null,
          el('Anagrafica', null, el('Denominazione', null, lt(inv.seller.name, 80))),
          el('RegimeFiscale', null, forfettario(inv) ? 'RF19' : 'RF01'),
        ),
        sede(inv.seller),
        inv.seller.contactPhone || inv.seller.contactEmail
          ? el('Contatti', null, el('Telefono', null, lt(inv.seller.contactPhone, 12)), el('Email', null, inv.seller.contactEmail.length >= 7 ? inv.seller.contactEmail.slice(0, 256) : ''))
          : null,
      ),
      el(
        'CessionarioCommittente',
        null,
        el(
          'DatiAnagrafici',
          null,
          idFiscale(inv.buyer),
          !inv.buyer.vatId && buyerCountry === 'IT' && inv.buyer.legalId ? el('CodiceFiscale', null, inv.buyer.legalId.replace(/\s/g, '').toUpperCase()) : null,
          !inv.buyer.vatId && buyerCountry !== 'IT' && buyerCountry ? el('IdFiscaleIVA', null, el('IdPaese', null, buyerCountry), el('IdCodice', null, '99999999999')) : null,
          el('Anagrafica', null, el('Denominazione', null, lt(inv.buyer.name, 80))),
        ),
        sede(inv.buyer),
      ),
    ),
    el(
      'FatturaElettronicaBody',
      null,
      el(
        'DatiGenerali',
        null,
        el(
          'DatiGeneraliDocumento',
          null,
          el('TipoDocumento', null, TD[inv.typeCode] ?? 'TD01'),
          el('Divisa', null, inv.currency),
          el('Data', null, inv.issueDate),
          el('Numero', null, lt(inv.number, 20)),
          bollo ? el('DatiBollo', null, el('BolloVirtuale', null, 'SI'), el('ImportoBollo', null, '2.00')) : null,
          el('ImportoTotaleDocumento', null, amt(t.taxInclusive)),
          causale.map((c) => el('Causale', null, c)),
        ),
        inv.orderReference || dest.pa ? el('DatiOrdineAcquisto', null, el('IdDocumento', null, lt(inv.orderReference || inv.buyerReference || '-', 20))) : null,
        inv.contractReference ? el('DatiContratto', null, el('IdDocumento', null, lt(inv.contractReference, 20))) : null,
        inv.precedingInvoice ? el('DatiFattureCollegate', null, el('IdDocumento', null, lt(inv.precedingInvoice, 20)), el('Data', null, inv.precedingInvoiceDate)) : null,
      ),
      el('DatiBeniServizi', null, lines, summary),
      mp
        ? el(
            'DatiPagamento',
            null,
            el('CondizioniPagamento', null, 'TP02'),
            el(
              'DettaglioPagamento',
              null,
              el('Beneficiario', null, p.accountName ? lt(p.accountName, 200) : ''),
              el('ModalitaPagamento', null, mp),
              el('DataScadenzaPagamento', null, inv.dueDate),
              el('ImportoPagamento', null, amt(t.payable)),
              el('IBAN', null, mp === 'MP19' ? p.debitedAccount.replace(/\s+/g, '').toUpperCase() : p.iban.replace(/\s+/g, '').toUpperCase()),
              el('BIC', null, /^[A-Z]{6}[A-Z2-9][A-NP-Z0-9]([A-Z0-9]{3})?$/.test(p.bic.trim().toUpperCase()) ? p.bic.trim().toUpperCase() : ''),
              el('CodicePagamento', null, lt(p.reference, 60)),
            ),
          )
        : null,
    ),
  );
  return serialize(root);
}

/* ---------- reading ---------- */

const NAT_TO_CAT: [RegExp, VatCategory][] = [
  [/^N3\.2/, 'K'],
  [/^N3\.1/, 'G'],
  [/^N3/, 'Z'],
  [/^N4/, 'E'],
  [/^N6/, 'AE'],
  [/^N2\.1/, 'AE'],
  [/^N[12]/, 'O'],
  [/^N5/, 'O'],
  [/^N7/, 'O'],
];

function readParty(e: Element | null): Party {
  const p = emptyParty();
  const d = at(e, 'DatiAnagrafici');
  const idp = val(d, 'IdFiscaleIVA/IdPaese');
  const idc = val(d, 'IdFiscaleIVA/IdCodice');
  if (idc && idc !== '99999999999') p.vatId = `${idp}${idc}`;
  const cf = val(d, 'CodiceFiscale');
  p.name = val(d, 'Anagrafica/Denominazione') || [val(d, 'Anagrafica/Nome'), val(d, 'Anagrafica/Cognome')].filter(Boolean).join(' ');
  const s = at(e, 'Sede');
  p.address = {
    line1: [val(s, 'Indirizzo'), val(s, 'NumeroCivico')].filter(Boolean).join(' '),
    line2: '',
    city: val(s, 'Comune'),
    postcode: val(s, 'CAP'),
    region: val(s, 'Provincia'),
    country: val(s, 'Nazione') === 'EL' ? 'GR' : val(s, 'Nazione'),
  };
  p.contactPhone = val(e, 'Contatti/Telefono');
  p.contactEmail = val(e, 'Contatti/Email');
  if (cf) {
    if (p.vatId) p.taxNumber = cf;
    else p.legalId = cf;
  }
  return p;
}

export function fromFatturaPA(doc: Document): { invoice: Invoice; customization: string; warnings: string[]; stated: Stated } {
  const r = doc.documentElement;
  const inv = emptyInvoice();
  const warnings: string[] = [];
  const h = at(r, 'FatturaElettronicaHeader');
  const bodies = all(r, 'FatturaElettronicaBody');
  if (bodies.length > 1) warnings.push(T('This file holds {n} invoices; only the first was opened.', { n: bodies.length }));
  const b = bodies[0] ?? null;
  inv.seller = readParty(at(h, 'CedentePrestatore'));
  inv.buyer = readParty(at(h, 'CessionarioCommittente'));
  const code = val(h, 'DatiTrasmissione/CodiceDestinatario');
  const pec = val(h, 'DatiTrasmissione/PECDestinatario');
  if (code && !/^0+$|^X+$/.test(code)) inv.buyer.endpoint = { scheme: code.length === 6 ? '0201' : '0205', id: code };
  else if (pec) inv.buyer.endpoint = { scheme: 'EM', id: pec };
  const g = at(b, 'DatiGenerali/DatiGeneraliDocumento');
  const td = val(g, 'TipoDocumento');
  inv.typeCode = td === 'TD04' ? '381' : td === 'TD02' ? '386' : '380';
  inv.currency = val(g, 'Divisa') || 'EUR';
  inv.issueDate = val(g, 'Data');
  inv.number = val(g, 'Numero');
  inv.notes = all(g, 'Causale')
    .map((c) => (c.textContent ?? '').trim())
    .join('');
  inv.orderReference = val(b, 'DatiGenerali/DatiOrdineAcquisto/IdDocumento');
  inv.contractReference = val(b, 'DatiGenerali/DatiContratto/IdDocumento');
  inv.precedingInvoice = val(b, 'DatiGenerali/DatiFattureCollegate/IdDocumento');
  inv.precedingInvoiceDate = val(b, 'DatiGenerali/DatiFattureCollegate/Data');
  if (all(g, 'DatiRitenuta').length) warnings.push(T('Withholding tax (ritenuta) was not imported.'));
  if (all(g, 'DatiCassaPrevidenziale').length) warnings.push(T('Pension fund contribution (cassa previdenziale) was not imported.'));
  const catOf = (aliquota: number, nat: string): VatCategory => (nat ? NAT_TO_CAT.find(([re]) => re.test(nat))?.[1] ?? 'O' : aliquota > 0 ? 'S' : 'Z');
  const reasons = new Map<VatCategory, string>();
  for (const s of all(b, 'DatiBeniServizi/DatiRiepilogo')) {
    const c = catOf(numVal(s, 'AliquotaIVA'), val(s, 'Natura'));
    if (val(s, 'RiferimentoNormativo')) reasons.set(c, val(s, 'RiferimentoNormativo'));
  }
  inv.lines = [];
  inv.allowancesCharges = [];
  for (const d of all(b, 'DatiBeniServizi/DettaglioLinee')) {
    const aliquota = numVal(d, 'AliquotaIVA');
    const cat = catOf(aliquota, val(d, 'Natura'));
    const total = numVal(d, 'PrezzoTotale');
    const qRaw = val(d, 'Quantita');
    const q = qRaw ? Number(qRaw) : 1;
    const price = numVal(d, 'PrezzoUnitario');
    const line = {
      ...emptyLine(inv.lines.length + 1, cat === 'S' ? aliquota : 0, cat),
      name: val(d, 'Descrizione') || '—',
      sellerItemId: val(d, 'CodiceArticolo/CodiceValore'),
      quantity: q,
      price,
      unit: 'C62',
    };
    const diff = round(round(q * price) - total);
    if (Math.abs(diff) >= 0.01) line.allowance = diff;
    inv.lines.push(line);
  }
  inv.exemptions = [...reasons].filter(([c]) => c !== 'S' && c !== 'Z').map(([category, reason]) => ({ category, reason, code: '' }));
  for (const c of new Set(inv.lines.map((l) => l.vatCategory)))
    if (!['S', 'Z'].includes(c) && !inv.exemptions.some((e) => e.category === c)) inv.exemptions.push({ category: c, reason: 'Operazione senza IVA', code: '' });
  const dp = at(b, 'DatiPagamento/DettaglioPagamento');
  const mp = val(dp, 'ModalitaPagamento');
  inv.dueDate = val(dp, 'DataScadenzaPagamento');
  inv.payment = {
    ...inv.payment,
    means: ({ MP01: '10', MP02: '20', MP05: inv.currency === 'EUR' ? '58' : '30', MP08: '48', MP19: '59', MP20: '59', MP21: '59' } as Record<string, string>)[mp] ?? (mp ? 'ZZZ' : ''),
    iban: mp === 'MP19' ? '' : val(dp, 'IBAN'),
    debitedAccount: mp === 'MP19' ? val(dp, 'IBAN') : '',
    bic: val(dp, 'BIC'),
    accountName: val(dp, 'Beneficiario'),
    reference: val(dp, 'CodicePagamento'),
  };
  const t = totals(inv);
  const lineTotal = round(all(b, 'DatiBeniServizi/DettaglioLinee').reduce((s, d) => s + numVal(d, 'PrezzoTotale'), 0));
  const taxExclusive = round(all(b, 'DatiBeniServizi/DatiRiepilogo').reduce((s, d) => s + numVal(d, 'ImponibileImporto'), 0));
  const tax = round(all(b, 'DatiBeniServizi/DatiRiepilogo').reduce((s, d) => s + numVal(d, 'Imposta'), 0));
  const totalDoc = val(g, 'ImportoTotaleDocumento');
  const taxInclusive = totalDoc ? Number(totalDoc) : round(taxExclusive + tax);
  const paid = all(b, 'DatiPagamento/DettaglioPagamento/ImportoPagamento').reduce((s, e) => s + Number((e.textContent ?? '0').trim() || 0), 0);
  // Payments smaller than the total are read as a prepayment for the difference only when they are stated.
  if (paid && Math.abs(paid - taxInclusive) >= 0.01 && paid < taxInclusive) inv.prepaid = round(taxInclusive - paid);
  const stated: Stated = { lineTotal, taxExclusive, tax, taxInclusive, payable: paid ? round(paid) : t.payable };
  return { invoice: inv, customization: r.getAttribute('versione') ?? 'FPR12', warnings, stated };
}
