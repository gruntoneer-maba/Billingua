/**
 * Poland's KSeF structured invoice, logical structure FA(3) (schema 1-0E, namespace
 * http://crd.gov.pl/wzor/2025/06/25/13775/), mandatory in KSeF since February 2026.
 * Writing maps the EN 16931 model onto the FA(3) fields (P_1, P_2, P_13_x...); reading does the reverse.
 * tests/national.test.ts validates the output against the official XSD from the Ministry of Finance.
 */
import { amt, lineNet, num, round, totals } from './calc';
import { unitName } from './labels';
import { emptyInvoice, emptyLine, emptyParty, type Invoice, type Party, type VatCategory } from './model';
import type { Stated } from './rules';
import { all, at, el, kids, numVal, serialize, val, type XNode } from './xml';
import { T } from '../i18n';

export const KSEF_NS = 'http://crd.gov.pl/wzor/2025/06/25/13775/';
const ETD_NS = 'http://crd.gov.pl/xml/schematy/dziedzinowe/mf/2022/01/05/eD/DefinicjeTypy/';

/** Polish VAT rates allowed in P_12 for standard-rated lines. */
export const PL_RATES = [23, 22, 8, 7, 5, 4, 3];

const EU = new Set('AT BE BG CY CZ DE DK EE EL ES FI FR GR HR HU IE IT LT LU LV MT NL PL PT RO SE SI SK XI'.split(' '));

/** The P_12 rate code for a VAT category and rate. */
export function plRate(cat: VatCategory, rate: number, buyerCountry: string): string {
  switch (cat) {
    case 'S':
      return String(rate);
    case 'Z':
      return '0 KR';
    case 'K':
      return '0 WDT';
    case 'G':
      return '0 EX';
    case 'E':
      return 'zw';
    case 'AE':
      return buyerCountry === 'PL' || !buyerCountry ? 'oo' : 'np II';
    case 'O':
      return 'np I';
    default:
      return String(rate);
  }
}

/** Which P_13_x / P_14_x pair a P_12 code is summed into. */
function bucket(code: string): string {
  if (code === '23' || code === '22') return '1';
  if (code === '8' || code === '7') return '2';
  if (code === '5') return '3';
  if (code === '4' || code === '3') return '4';
  return { '0 KR': '6_1', '0 WDT': '6_2', '0 EX': '6_3', zw: '7', 'np I': '8', 'np II': '9', oo: '10' }[code] ?? '1';
}

/** VAT number without its country prefix, and the prefix. */
export function splitVat(vat: string, country: string): { prefix: string; id: string } {
  const v = vat.replace(/[\s.-]/g, '').toUpperCase();
  const m = /^([A-Z]{2})(.+)$/.exec(v);
  return m ? { prefix: m[1] as string, id: m[2] as string } : { prefix: country, id: v };
}

export const nip = (p: Party): string => splitVat(p.vatId, p.address.country).id;

const paymentForm: Record<string, string> = { '10': '1', '48': '2', '54': '2', '20': '4', '30': '6', '58': '6', '31': '6', '42': '6', '68': '7' };

function address(p: Party): XNode {
  const a = p.address;
  return el(
    'Adres',
    null,
    el('KodKraju', null, a.country === 'GR' ? 'EL' : a.country),
    el('AdresL1', null, [a.line1, a.line2].filter(Boolean).join(', ') || a.city),
    el('AdresL2', null, [a.postcode, a.city].filter(Boolean).join(' ')),
  );
}

const contact = (p: Party) => (p.contactEmail || p.contactPhone ? el('DaneKontaktowe', null, el('Email', null, p.contactEmail), el('Telefon', null, p.contactPhone)) : null);

function buyerId(p: Party): XNode[] {
  const { prefix, id } = splitVat(p.vatId, p.address.country);
  if (p.vatId && prefix === 'PL') return [el('NIP', null, id)];
  if (p.vatId && EU.has(prefix)) return [el('KodUE', null, prefix === 'GR' ? 'EL' : prefix), el('NrVatUE', null, id)];
  if (p.vatId || p.legalId) return [el('KodKraju', null, p.address.country), el('NrID', null, p.vatId ? id : p.legalId)];
  return [el('BrakID', null, '1')];
}

/** Writes an FA(3) invoice. Credit notes (381) become corrections (KOR) with negative amounts. */
export function toKSeF(inv: Invoice, now = new Date()): string {
  const credit = inv.typeCode === '381';
  const kor = credit || inv.typeCode === '384';
  const sign = credit ? -1 : 1;
  const t = totals(inv);
  const buyerCountry = inv.buyer.address.country;
  const m = (x: number) => amt(sign * x);

  // Sums per P_13 bucket.
  const sums = new Map<string, { net: number; vat: number }>();
  for (const g of t.groups) {
    const b = bucket(plRate(g.category, g.rate, buyerCountry));
    const s = sums.get(b) ?? { net: 0, vat: 0 };
    s.net = round(s.net + g.taxable);
    s.vat = round(s.vat + g.tax);
    sums.set(b, s);
  }
  const pair = (b: string, withVat: boolean) => {
    const s = sums.get(b);
    if (!s) return [];
    return withVat ? [el(`P_13_${b}`, null, m(s.net)), el(`P_14_${b}`, null, m(s.vat))] : [el(`P_13_${b}`, null, m(s.net))];
  };

  const exempt = inv.lines.some((l) => l.vatCategory === 'E') || inv.allowancesCharges.some((a) => a.vatCategory === 'E');
  const exemptReason = inv.exemptions.find((e) => e.category === 'E')?.reason || 'art. 43 ust. 1 ustawy o VAT';
  const reverse = [...t.groups].some((g) => plRate(g.category, g.rate, buyerCountry) === 'oo');

  let n = 0;
  const rows: XNode[] = inv.lines.map((l) => {
    n += 1;
    return el(
      'FaWiersz',
      null,
      el('NrWierszaFa', null, n),
      el('P_7', null, [l.name, l.description].filter(Boolean).join(' – ').slice(0, 512)),
      el('Indeks', null, l.sellerItemId),
      el('P_8A', null, unitName(l.unit, 'pl')),
      el('P_8B', null, num(sign * l.quantity, 6)),
      el('P_9A', null, num(l.price, 8, 2)),
      l.allowance ? el('P_10', null, amt(sign * l.allowance)) : null,
      el('P_11', null, m(lineNet(l))),
      el('P_12', null, plRate(l.vatCategory, l.vatRate, buyerCountry)),
    );
  });
  // Document-level discounts and charges become their own rows, so the VAT base stays right.
  for (const a of inv.allowancesCharges) {
    n += 1;
    const v = a.charge ? a.amount : -a.amount;
    rows.push(
      el(
        'FaWiersz',
        null,
        el('NrWierszaFa', null, n),
        el('P_7', null, a.reason || (a.charge ? 'Opłata dodatkowa' : 'Rabat')),
        el('P_8A', null, 'usł.'),
        el('P_8B', null, num(sign, 0)),
        el('P_9A', null, amt(v)),
        el('P_11', null, m(v)),
        el('P_12', null, plRate(a.vatCategory, a.vatRate, buyerCountry)),
      ),
    );
  }

  const descr: [string, string][] = (
    [
      ['Numer referencyjny nabywcy', inv.buyerReference],
      ['Umowa', inv.contractReference],
      ['Projekt', inv.projectReference],
    ] as [string, string][]
  ).filter(([, v]) => v);

  const p = inv.payment;
  const form = paymentForm[p.means];
  const sepaDD = p.means === '59' || p.means === '49';
  const root = el(
    'Faktura',
    { xmlns: KSEF_NS, 'xmlns:etd': ETD_NS },
    el(
      'Naglowek',
      null,
      el('KodFormularza', { kodSystemowy: 'FA (3)', wersjaSchemy: '1-0E' }, 'FA'),
      el('WariantFormularza', null, '3'),
      el('DataWytworzeniaFa', null, now.toISOString().replace(/\.\d{3}Z$/, 'Z')),
      el('SystemInfo', null, 'Billingua'),
    ),
    el(
      'Podmiot1',
      null,
      el('DaneIdentyfikacyjne', null, el('NIP', null, nip(inv.seller)), el('Nazwa', null, inv.seller.name)),
      address(inv.seller),
      contact(inv.seller),
    ),
    el(
      'Podmiot2',
      null,
      el('DaneIdentyfikacyjne', null, ...buyerId(inv.buyer), el('Nazwa', null, inv.buyer.name)),
      inv.buyer.address.country ? address(inv.buyer) : null,
      contact(inv.buyer),
      el('JST', null, '2'),
      el('GV', null, '2'),
    ),
    el(
      'Fa',
      null,
      el('KodWaluty', null, inv.currency),
      el('P_1', null, inv.issueDate),
      el('P_2', null, inv.number),
      inv.periodStart && inv.periodEnd
        ? el('OkresFa', null, el('P_6_Od', null, inv.periodStart), el('P_6_Do', null, inv.periodEnd))
        : inv.deliveryDate && inv.deliveryDate !== inv.issueDate
          ? el('P_6', null, inv.deliveryDate)
          : null,
      ...pair('1', true),
      ...pair('2', true),
      ...pair('3', true),
      ...pair('4', true),
      ...['6_1', '6_2', '6_3', '7', '8', '9', '10'].flatMap((b) => pair(b, false)),
      el('P_15', null, m(t.taxInclusive)),
      el(
        'Adnotacje',
        null,
        el('P_16', null, '2'),
        el('P_17', null, inv.typeCode === '389' ? '1' : '2'),
        el('P_18', null, reverse ? '1' : '2'),
        el('P_18A', null, '2'),
        el('Zwolnienie', null, exempt ? [el('P_19', null, '1'), el('P_19A', null, exemptReason)] : el('P_19N', null, '1')),
        el('NoweSrodkiTransportu', null, el('P_22N', null, '1')),
        el('P_23', null, '2'),
        el('PMarzy', null, el('P_PMarzyN', null, '1')),
      ),
      el('RodzajFaktury', null, kor ? 'KOR' : inv.typeCode === '386' ? 'ZAL' : 'VAT'),
      kor
        ? el(
            'DaneFaKorygowanej',
            null,
            el('DataWystFaKorygowanej', null, inv.precedingInvoiceDate || inv.issueDate),
            el('NrFaKorygowanej', null, inv.precedingInvoice || '-'),
            el('NrKSeFN', null, '1'),
          )
        : null,
      descr.map(([k, v]) => el('DodatkowyOpis', null, el('Klucz', null, k), el('Wartosc', null, v))),
      rows,
      t.prepaid
        ? el('Rozliczenie', null, el('Odliczenia', null, el('Kwota', null, amt(t.prepaid)), el('Powod', null, 'Zapłacono wcześniej')), el('SumaOdliczen', null, amt(t.prepaid)), el('DoZaplaty', null, m(t.payable)))
        : null,
      p.means || inv.dueDate || p.iban
        ? el(
            'Platnosc',
            null,
            inv.dueDate ? el('TerminPlatnosci', null, el('Termin', null, inv.dueDate)) : null,
            form ? el('FormaPlatnosci', null, form) : sepaDD ? [el('PlatnoscInna', null, '1'), el('OpisPlatnosci', null, 'Polecenie zapłaty SEPA')] : null,
            p.iban ? el('RachunekBankowy', null, el('NrRB', null, p.iban.replace(/\s+/g, '').toUpperCase()), el('SWIFT', null, p.bic.replace(/\s+/g, '').toUpperCase()), el('OpisRachunku', null, p.accountName)) : null,
          )
        : null,
      inv.orderReference ? el('WarunkiTransakcji', null, el('Zamowienia', null, el('DataZamowienia', null, inv.issueDate), el('NrZamowienia', null, inv.orderReference))) : null,
    ),
    inv.notes || p.terms || p.reference || inv.seller.legalInfo
      ? el(
          'Stopka',
          null,
          [inv.notes, p.terms, p.reference ? `Tytuł przelewu: ${p.reference}` : '', inv.seller.legalInfo]
            .filter(Boolean)
            .slice(0, 3)
            .map((x) => el('Informacje', null, el('StopkaFaktury', null, x.slice(0, 3500)))),
        )
      : null,
  );
  return serialize(root);
}

/* ---------- reading ---------- */

const CODE_TO_CAT: Record<string, VatCategory> = { '0 KR': 'Z', '0 WDT': 'K', '0 EX': 'G', zw: 'E', oo: 'AE', 'np I': 'O', 'np II': 'AE' };

function readParty(e: Element | null, seller: boolean): Party {
  const p = emptyParty();
  const id = at(e, 'DaneIdentyfikacyjne');
  p.name = val(id, 'Nazwa');
  const nipV = val(id, 'NIP');
  if (nipV) p.vatId = `PL${nipV}`;
  else if (val(id, 'NrVatUE')) p.vatId = `${val(id, 'KodUE')}${val(id, 'NrVatUE')}`;
  else if (val(id, 'NrID')) p.legalId = val(id, 'NrID');
  const a = at(e, 'Adres');
  const country = val(a, 'KodKraju');
  p.address.country = country === 'EL' ? 'GR' : country;
  p.address.line1 = val(a, 'AdresL1');
  const l2 = val(a, 'AdresL2');
  const pc = /^(\d{2}-\d{3}|\d{4,5})\s+(.+)$/.exec(l2);
  if (pc) {
    p.address.postcode = pc[1] as string;
    p.address.city = pc[2] as string;
  } else p.address.city = l2;
  p.contactEmail = val(e, 'DaneKontaktowe/Email');
  p.contactPhone = val(e, 'DaneKontaktowe/Telefon');
  if (seller && !p.address.country) p.address.country = 'PL';
  return p;
}

const UNIT_GUESS: [RegExp, string][] = [
  [/^(szt|sztuk)/i, 'C62'],
  [/^(godz|h$)/i, 'HUR'],
  [/^(dni|dzie)/i, 'DAY'],
  [/^(mies)/i, 'MON'],
  [/^kg/i, 'KGM'],
  [/^kwh/i, 'KWH'],
  [/^(l$|litr)/i, 'LTR'],
  [/^(m2|m²)/i, 'MTK'],
  [/^m$/i, 'MTR'],
  [/^(kpl|komplet)/i, 'SET'],
  [/^(usł|usl)/i, 'E48'],
];

export function fromKSeF(doc: Document): { invoice: Invoice; customization: string; warnings: string[]; stated: Stated } {
  const r = doc.documentElement;
  const inv = emptyInvoice();
  const warnings: string[] = [];
  const fa = at(r, 'Fa');
  inv.seller = readParty(at(r, 'Podmiot1'), true);
  inv.buyer = readParty(at(r, 'Podmiot2'), false);
  inv.currency = val(fa, 'KodWaluty') || 'PLN';
  inv.issueDate = val(fa, 'P_1');
  inv.number = val(fa, 'P_2');
  inv.deliveryDate = val(fa, 'P_6');
  inv.periodStart = val(fa, 'OkresFa/P_6_Od');
  inv.periodEnd = val(fa, 'OkresFa/P_6_Do');
  const kind = val(fa, 'RodzajFaktury');
  const kor = kind.startsWith('KOR');
  inv.typeCode = kor ? '381' : kind === 'ZAL' ? '386' : '380';
  if (val(fa, 'Adnotacje/P_17') === '1') inv.typeCode = '389';
  inv.precedingInvoice = val(fa, 'DaneFaKorygowanej/NrFaKorygowanej');
  inv.precedingInvoiceDate = val(fa, 'DaneFaKorygowanej/DataWystFaKorygowanej');
  inv.orderReference = val(fa, 'WarunkiTransakcji/Zamowienia/NrZamowienia');
  for (const d of all(fa, 'DodatkowyOpis')) {
    const k = val(d, 'Klucz');
    if (/referencyjny/i.test(k)) inv.buyerReference = val(d, 'Wartosc');
    if (/^umowa/i.test(k)) inv.contractReference = val(d, 'Wartosc');
  }
  const rowsEl = all(fa, 'FaWiersz');
  // A correction with only negative amounts is read as a credit note with positive amounts.
  // Rows marked StanPrzed hold the state before the correction: they count negatively.
  const rs = (w: Element) => (val(w, 'StanPrzed') === '1' ? -1 : 1);
  const negative = kor && rowsEl.reduce((x, w) => x + rs(w) * numVal(w, 'P_11'), 0) <= 0;
  const sign = negative ? -1 : 1;
  if (kor && !negative) inv.typeCode = '384';
  inv.lines = rowsEl.map((w, i) => {
    const code = val(w, 'P_12');
    const cat: VatCategory = CODE_TO_CAT[code] ?? 'S';
    const qty = sign * rs(w) * (numVal(w, 'P_8B') || 1);
    const net = sign * rs(w) * numVal(w, 'P_11');
    const unitPrice = numVal(w, 'P_9A') || (qty ? round(net / qty, 6) : net);
    const unitText = val(w, 'P_8A');
    const line = {
      ...emptyLine(i + 1, cat === 'S' ? Number(code) || 0 : 0, cat),
      name: val(w, 'P_7') || '—',
      sellerItemId: val(w, 'Indeks'),
      quantity: qty,
      unit: UNIT_GUESS.find(([re]) => re.test(unitText))?.[1] ?? 'C62',
      price: unitPrice,
    };
    const gross = round(round(line.quantity * line.price) - net);
    if (Math.abs(gross) >= 0.01) line.allowance = gross;
    return line;
  });
  const reason = val(fa, 'Adnotacje/Zwolnienie/P_19A') || val(fa, 'Adnotacje/Zwolnienie/P_19B') || val(fa, 'Adnotacje/Zwolnienie/P_19C');
  const cats = new Set(inv.lines.map((l) => l.vatCategory));
  inv.exemptions = [...cats]
    .filter((c) => c !== 'S')
    .map((c) => ({
      category: c,
      reason: c === 'E' ? reason || 'Zwolnienie z VAT' : ({ Z: '', K: 'Wewnątrzwspólnotowa dostawa towarów', G: 'Eksport towarów', AE: 'Odwrotne obciążenie', O: 'Niepodlegające opodatkowaniu' } as Record<string, string>)[c] ?? '',
      code: ({ K: 'VATEX-EU-IC', G: 'VATEX-EU-G', AE: 'VATEX-EU-AE', O: 'VATEX-EU-O' } as Record<string, string>)[c] ?? '',
    }))
    .filter((e) => e.category !== 'Z');
  const pay = at(fa, 'Platnosc');
  inv.dueDate = val(pay, 'TerminPlatnosci/Termin');
  const form = val(pay, 'FormaPlatnosci');
  inv.payment = {
    ...inv.payment,
    means: ({ '1': '10', '2': '48', '4': '20', '6': '30', '7': '68' } as Record<string, string>)[form] ?? (val(pay, 'PlatnoscInna') ? '59' : ''),
    iban: val(pay, 'RachunekBankowy/NrRB'),
    bic: val(pay, 'RachunekBankowy/SWIFT'),
    accountName: val(pay, 'RachunekBankowy/OpisRachunku'),
  };
  if (inv.payment.iban && /^\d{26}$/.test(inv.payment.iban)) inv.payment.iban = `PL${inv.payment.iban}`;
  if (inv.payment.means === '30' && /^[A-Z]{2}\d{2}/.test(inv.payment.iban) && inv.currency === 'EUR') inv.payment.means = '58';
  inv.prepaid = sign * numVal(fa, 'Rozliczenie/SumaOdliczen') - sign * numVal(fa, 'Rozliczenie/SumaObciazen');
  inv.notes = [val(fa, 'PrzyczynaKorekty'), ...all(r, 'Stopka/Informacje/StopkaFaktury').map((e) => (e.textContent ?? '').trim())]
    .filter(Boolean)
    .join('\n\n');
  if (kids(at(r, 'Podmiot3')).length) warnings.push(T('Third parties (Podmiot3) were not imported.'));
  if (val(fa, 'KursWalutyZ') || all(fa, 'FaWiersz/KursWaluty').length) warnings.push(T('Exchange rates to PLN were not imported.'));

  const sum = (re: RegExp) => round(kids(fa).filter((e) => re.test(e.localName ?? '')).reduce((s, e) => s + Number((e.textContent ?? '0').trim() || 0), 0));
  const lineTotal = round(rowsEl.reduce((s, w) => s + rs(w) * numVal(w, 'P_11'), 0));
  const taxExclusive = sum(/^P_13_/);
  const tax = sum(/^P_14_\d+$/);
  let taxInclusive = numVal(fa, 'P_15');
  let due = at(fa, 'Rozliczenie/DoZaplaty') ? numVal(fa, 'Rozliczenie/DoZaplaty') : taxInclusive;
  // Invoices calculated from gross prices can differ from net + VAT by a few grosze; Polish law allows that.
  const diff = round(taxInclusive - (taxExclusive + tax));
  if (diff && Math.abs(diff) <= 0.05) {
    warnings.push(T('The total ({stated}) differs from net plus VAT by {diff} because of rounding on gross prices.', { stated: taxInclusive.toFixed(2), diff: diff.toFixed(2) }));
    taxInclusive = round(taxInclusive - diff);
    due = round(due - diff);
  }
  const stated: Stated = { lineTotal: sign * lineTotal, taxExclusive: sign * taxExclusive, tax: sign * tax, taxInclusive: sign * taxInclusive, payable: sign * due };
  return { invoice: inv, customization: 'FA (3)', warnings, stated };
}
