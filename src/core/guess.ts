/**
 * Turns the text of an ordinary (non-e-invoice) PDF invoice into a draft e-invoice.
 * Works on positioned text items (from pdf.js), entirely on the device. It looks for labelled fields in
 * the eight app languages, IBANs and VAT numbers by their checksums and shapes, and the totals, then
 * checks that net + VAT = total. Everything it fills is a guess for the person to confirm.
 */
import { round } from './calc';
import { COUNTRIES } from './codes';
import { emptyInvoice, emptyLine, type Invoice, type Party, type VatCategory } from './model';
import { ibanValid } from './rules';

export interface TextItem {
  str: string;
  x: number;
  y: number; // distance from the top of the page, growing downwards
  page: number;
  h: number; // font height
}

interface Cell {
  text: string;
  x: number;
  end: number;
}
interface Row {
  page: number;
  y: number;
  cells: Cell[];
  text: string;
}

export interface Guess {
  invoice: Invoice;
  found: string[]; // field names that were filled
  missing: string[]; // important fields that were not found
  totalsMatch: boolean; // lines + VAT add up to the total printed on the PDF
  printedTotal: number | null;
}

/* ---------- text layout ---------- */

export function rows(items: TextItem[]): Row[] {
  const sorted = items.filter((i) => i.str.trim()).sort((a, b) => a.page - b.page || a.y - b.y || a.x - b.x);
  const out: { page: number; y: number; items: TextItem[] }[] = [];
  for (const it of sorted) {
    const last = out[out.length - 1];
    if (last && last.page === it.page && Math.abs(last.y - it.y) <= Math.max(2, it.h * 0.45)) last.items.push(it);
    else out.push({ page: it.page, y: it.y, items: [it] });
  }
  return out.map((r) => {
    const its = r.items.sort((a, b) => a.x - b.x);
    const cells: Cell[] = [];
    for (const it of its) {
      const w = Math.max(it.str.length * it.h * 0.45, 1);
      const c = cells[cells.length - 1];
      if (c && it.x - c.end < Math.max(it.h * 1.6, 12)) {
        c.text += (it.x - c.end > it.h * 0.15 && !c.text.endsWith(' ') ? ' ' : '') + it.str;
        c.end = it.x + w;
      } else cells.push({ text: it.str, x: it.x, end: it.x + w });
    }
    for (const c of cells) c.text = c.text.replace(/\s+/g, ' ').trim();
    return { page: r.page, y: r.y, cells: cells.filter((c) => c.text), text: cells.map((c) => c.text).join('  ') };
  });
}

/* ---------- numbers and dates ---------- */

const AMOUNT = /[-−]?\(?\d{1,3}(?:[ .,\u00a0\u202f']\d{3})*(?:[.,]\d{2})\)?(?!\d)|[-−]?\d+[.,]\d{2}(?!\d)/g;

export function parseAmount(s: string): number | null {
  let t = s.replace(/[−]/g, '-').replace(/[\s\u00a0\u202f']/g, '');
  const neg = /^\(.*\)$/.test(t) || t.startsWith('-');
  t = t.replace(/[()-]/g, '');
  const m = /^(\d+(?:[.,]\d{3})*)([.,](\d{2}))?$/.exec(t);
  if (!m) return null;
  const int = (m[1] as string).replace(/[.,]/g, '');
  const v = Number(`${int}.${m[3] ?? '00'}`);
  return Number.isFinite(v) ? (neg ? -v : v) : null;
}

export const amountsIn = (s: string): number[] =>
  [...s.replace(/\d{1,2}[.,]?\d?\s?%/g, ' ').matchAll(AMOUNT)].map((m) => parseAmount(m[0])).filter((x): x is number => x !== null);

const MONTHS: Record<string, number> = {};
[
  'jan feb mar apr may jun jul aug sep oct nov dec',
  'januar februar märz april mai juni juli august september oktober november dezember',
  'jan feb mär apr mai jun jul aug sep okt nov dez',
  'janvier février mars avril mai juin juillet août septembre octobre novembre décembre',
  'janv févr mars avr mai juin juil août sept oct nov déc',
  'januari februari maart april mei juni juli augustus september oktober november december',
  'jan feb mrt apr mei jun jul aug sep okt nov dec',
  'enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre',
  'ene feb mar abr may jun jul ago sept oct nov dic',
  'gennaio febbraio marzo aprile maggio giugno luglio agosto settembre ottobre novembre dicembre',
  'gen feb mar apr mag giu lug ago set ott nov dic',
  'stycznia lutego marca kwietnia maja czerwca lipca sierpnia września października listopada grudnia',
  'sty lut mar kwi maj cze lip sie wrz paź lis gru',
  'janeiro fevereiro março abril maio junho julho agosto setembro outubro novembro dezembro',
  'jan fev mar abr mai jun jul ago set out nov dez',
  'january february march april may june july august september october november december',
].forEach((l) => l.split(' ').forEach((m, i) => (MONTHS[m] ??= i + 1)));

const iso = (y: number, m: number, d: number) =>
  m >= 1 && m <= 12 && d >= 1 && d <= 31 && y >= 1990 && y <= 2100 ? `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` : '';

export function datesIn(s: string): string[] {
  const out: string[] = [];
  const t = s.toLowerCase();
  for (const m of t.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g)) out.push(iso(+m[1]!, +m[2]!, +m[3]!));
  for (const m of t.matchAll(/\b(\d{1,2})[./-](\d{1,2})[./-](\d{4}|\d{2})\b/g)) {
    const y = m[3]!.length === 2 ? 2000 + +m[3]! : +m[3]!;
    out.push(iso(y, +m[2]!, +m[1]!));
  }
  for (const m of t.matchAll(/\b(\d{1,2})\.?\s+([a-zà-ÿąćęłńóśźż]{3,12})\.?,?\s+(\d{4})\b/g)) {
    const mo = MONTHS[m[2]!] ?? MONTHS[m[2]!.slice(0, 3)];
    if (mo) out.push(iso(+m[3]!, mo, +m[1]!));
  }
  for (const m of t.matchAll(/\b([a-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})\b/g)) {
    const mo = MONTHS[m[1]!];
    if (mo) out.push(iso(+m[3]!, mo, +m[2]!));
  }
  return out.filter(Boolean);
}

/* ---------- labels in eight languages ---------- */

const L = {
  number: /(invoice|bill)\s*(no\.?|number|nr\.?|#)|rechnungs?[- ]?(nr\.?|nummer)|rechnung\s*nr|facture\s*(n[°o]\.?|numéro)|n[°o]\.?\s*(de\s*)?facture|factuur\s*(nr\.?|nummer)|factuurnummer|factura\s*(n[º°o]\.?|número|num\.?)|n[º°]\s*factura|fattura\s*(n[°.]?|numero)|numero\s*fattura|n(ume)?r\.?\s*faktury|faktura\s*(vat\s*)?(nr|numer)|fatura\s*(n\.?[º°]|número)|^\s*(number|nummer|numéro|número|numero|numer|nr\.?|no\.?)(?=[\s:#]|$)/i,
  issue: /invoice\s*date|date\s*of\s*issue|issue\s*date|rechnungsdatum|^\s*datum|date\s*(de\s*)?(la\s*)?facture|factuurdatum|fecha\s*(de\s*)?(emisi[oó]n|factura)?|data\s*(della\s*)?fattura|data\s*wystawienia|data\s*(de\s*)?emiss[aã]o|^\s*(date|data|fecha)\b/i,
  due: /due|payable\s*(by|until)|f[äa]llig|zahlbar\s*bis|[ée]ch[ée]ance|vervaldatum|uiterlijk|vencimiento|scadenza|termin\s*p[łl]atno|vencimento/i,
  delivery: /delivery\s*date|leistungsdatum|lieferdatum|date\s*de\s*livraison|leverdatum|fecha\s*de\s*entrega|data\s*(di\s*)?consegna|data\s*(dostawy|sprzeda[żz]y)|data\s*de\s*entrega/i,
  buyer: /bill(ed)?\s*to|invoice\s*to|sold\s*to|customer|^\s*client\b|rechnung\s*an|rechnungsempf|^\s*kunde|empf[äa]nger|factur[ée]\s*[àa]|factuur\s*aan|^\s*klant|facturar\s*a|^\s*cliente|fatturare\s*a|destinatario|committente|cessionario|nabywca|odbiorca|faturar\s*a|adquirente/i,
  seller: /^\s*(from|seller|supplier|vendor|von|verk[äa]ufer|lieferant|de|vendeur|fournisseur|van|leverancier|vendedor|proveedor|emisor|da|fornitore|cedente|prestatore|sprzedawca|wystawca|fornecedor)\s*:?\s*$/i,
  amountDue: /amount\s*due|balance\s*due|total\s*due|to\s*pay|zahlbetrag|zu\s*zahlen|net\s*[àa]\s*payer|montant\s*d[ûu]|te\s*betalen|importe\s*a\s*pagar|total\s*a\s*pagar|totale\s*da\s*pagare|netto\s*a\s*pagare|do\s*zap[łl]aty|valor\s*a\s*pagar/i,
  gross: /total\s*(incl|inc\.|with|gross)|grand\s*total|invoice\s*total|gesamt(betrag)?\s*(brutto|inkl)|bruttobetrag|rechnungsbetrag|^\s*brutto|total\s*ttc|^\s*ttc|totaal\s*(incl|te)|totale\s*(documento|fattura|ivato)|razem\s*brutto|warto[śs][ćc]\s*brutto|total\s*com\s*iva|total\s*con\s*iva|^\s*(total|totaal|totale|gesamt|razem|summe)\b/i,
  net: /sub-?\s*total|zwischensumme|\bnet\b(\s*(amount|total))?|total\s*(excl|ex\.|before|without)|^\s*netto|nettobetrag|gesamt\s*netto|summe\s*netto|total\s*ht|^\s*ht\b|montant\s*ht|totaal\s*excl|subtotaal|base\s*imponible|imponibile|razem\s*netto|warto[śs][ćc]\s*netto|total\s*sem\s*iva|total\s*sin\s*iva/i,
  vat: /\b(vat|tax|mwst|ust|umsatzsteuer|mehrwertsteuer|tva|btw|iva|podatek|ptu|moms|alv)\b/i,
  iban: /iban/i,
  bic: /\b(bic|swift)\b/i,
  reverse: /reverse\s*charge|steuerschuldnerschaft|autoliquidation|btw\s*verlegd|verlegd|inversi[oó]n\s*del\s*sujeto|inversione\s*contabile|odwrotne\s*obci[ąa][żz]enie|autoliquida[çc][ãa]o/i,
  intraEu: /intra[- ]?(community|eu)|innergemeinschaftlich|intracommunautaire|intracommunautair|intracomunitari|wewn[ąa]trzwsp[óo]lnotow/i,
  export: /\bexport|ausfuhr|exportation|exportaci[oó]n|esportazione|eksport|exporta[çc][ãa]o/i,
  exempt: /exempt|steuerbefreit|befreit|§\s*19\s*ustg|kleinunternehmer|exon[ée]r|art\.?\s*293\s*b|vrijgesteld|exent[oa]|esente|zwolnion|isento|isen[çc][ãa]o/i,
};

const VAT_RE = /\b(ATU\d{8}|BE[01]\d{9}|BG\d{9,10}|CY\d{8}[A-Z]|CZ\d{8,10}|DE\d{9}|DK\d{8}|EE\d{9}|EL\d{9}|ES[A-Z0-9]\d{7}[A-Z0-9]|FI\d{8}|FR[A-HJ-NP-Z0-9]{2}\d{9}|GB\d{9}(\d{3})?|HR\d{11}|HU\d{8}|IE\d{7}[A-W][A-I]?|IT\d{11}|LT(\d{9}|\d{12})|LU\d{8}|LV\d{11}|MT\d{8}|NL\d{9}B\d{2}|PL\d{10}|PT\d{9}|RO\d{2,10}|SE\d{12}|SI\d{8}|SK\d{10}|XI\d{9}|CHE\d{9}(MWST|TVA|IVA)?)\b/;

function vatIn(s: string): string {
  const compact = s.toUpperCase().replace(/(?<=[A-Z]{2})[\s.-]+(?=\d)|(?<=\d)[\s.-]+(?=\d)/g, '');
  return VAT_RE.exec(compact)?.[1] ?? '';
}

const IBAN_LEN: Record<string, number> = {
  AT: 20, BE: 16, BG: 22, CH: 21, CY: 28, CZ: 24, DE: 22, DK: 18, EE: 20, ES: 24, FI: 18, FR: 27, GB: 22, GR: 27, HR: 21, HU: 28, IE: 22, IS: 26, IT: 27,
  LI: 21, LT: 20, LU: 20, LV: 21, MC: 27, MT: 31, NL: 18, NO: 15, PL: 28, PT: 25, RO: 24, SE: 24, SI: 19, SK: 24, SM: 27, AE: 23, SA: 24, TR: 26,
};

function ibanIn(s: string): string {
  const cand = s.toUpperCase().match(/\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]{2,4}){3,8}\b/g) ?? [];
  for (const c of cand) {
    const v = c.replace(/\s+/g, '');
    const len = IBAN_LEN[v.slice(0, 2)];
    if (len) {
      if (v.length >= len && ibanValid(v.slice(0, len))) return v.slice(0, len);
    } else for (let n = 15; n <= v.length; n++) if (ibanValid(v.slice(0, n))) return v.slice(0, n);
  }
  return '';
}

const COUNTRY_NAMES: [RegExp, string][] = (() => {
  const out: [RegExp, string][] = [];
  const langs = ['en', 'de', 'fr', 'es', 'it', 'nl', 'pl', 'pt'];
  for (const c of COUNTRIES) {
    const names = new Set([c.name]);
    for (const l of langs)
      try {
        const n = new Intl.DisplayNames([l], { type: 'region' }).of(c.code);
        if (n) names.add(n);
      } catch {
        /* older engines */
      }
    for (const n of names) out.push([new RegExp(`^${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i'), c.code]);
  }
  return out;
})();

const POSTCODE = /^(?:([A-Z]{1,2})[- ])?(\d{5}|\d{4}(?:\s?[A-Z]{2})?|\d{2}-\d{3}|\d{3}\s?\d{2}|[A-Z]{1,2}\d[A-Z\d]?\s?\d[A-Z]{2})\s+(.{2,})$/;

/* ---------- blocks (seller / buyer) ---------- */

function blockBelow(rs: Row[], ri: number, x: number, stop: RegExp[]): string[] {
  const out: string[] = [];
  const first = rs[ri];
  if (!first) return out;
  let lastY = first.y;
  for (let i = ri + 1; i < rs.length && out.length < 8; i++) {
    const r = rs[i] as Row;
    if (r.page !== first.page || r.y - lastY > 40) break;
    const cell = r.cells.find((c) => Math.abs(c.x - x) < 45);
    if (!cell) {
      if (out.length) break;
      continue;
    }
    if (stop.some((re) => re.test(cell.text))) break;
    out.push(cell.text);
    lastY = r.y;
  }
  return out;
}

function partyFrom(lines: string[], country = ''): Party {
  const p: Party = emptyInvoice().seller;
  const rest = lines.filter((l) => l.trim());
  const idLine = (l: string) => !!vatIn(l) || /^(vat|tax|reg|ust|mwst|n[°o]\s*tva|tva|siret|siren|btw|kvk|nip|regon|krs|p\.?\s*iva|c\.?\s*f\.?|nif|cif|iban|bic)\b/i.test(l.trim());
  p.name = rest[0] && !idLine(rest[0]) ? rest[0].replace(/^(from|von|de|van|da|sprzedawca|nabywca|bill to|rechnung an)\s*:\s*/i, '') : '';
  for (let i = p.name ? 1 : 0; i < rest.length; i++) {
    const l = rest[i] as string;
    const vat = vatIn(l);
    if (vat && !p.vatId) {
      p.vatId = vat;
      continue;
    }
    const cn = COUNTRY_NAMES.find(([re]) => re.test(l.trim()));
    if (cn) {
      p.address.country = cn[1];
      continue;
    }
    if (/@/.test(l) && !p.contactEmail) {
      p.contactEmail = /[^\s@]+@[^\s@]+\.[^\s@]+/.exec(l)?.[0] ?? '';
      continue;
    }
    if (/(\+|tel|phone|fon)\S*\s*[\d ()+/-]{6,}/i.test(l) && !p.contactPhone) {
      p.contactPhone = (/\+?[\d][\d ()/-]{5,}\d/.exec(l)?.[0] ?? '').trim();
      continue;
    }
    const pc = POSTCODE.exec(l.trim());
    if (pc && !p.address.city) {
      p.address.postcode = pc[2] as string;
      p.address.city = (pc[3] as string).replace(/,.*$/, '').trim();
      if (!p.address.line1 && i > 1) p.address.line1 = rest[i - 1] as string;
      continue;
    }
    if (!p.address.line1 && /\d/.test(l) && !/[@:]/.test(l) && l.length < 70) p.address.line1 = l;
  }
  if (!p.address.country && p.vatId) p.address.country = p.vatId.startsWith('EL') ? 'GR' : p.vatId.startsWith('CHE') ? 'CH' : p.vatId.slice(0, 2);
  if (!p.address.country) p.address.country = country;
  return p;
}

/* ---------- main ---------- */

const KNOWN_RATES = [27, 25.5, 25, 24, 23, 22, 21, 20, 19, 18, 17, 16, 15, 14, 13.5, 13, 12, 10, 9, 8.1, 8, 7, 6, 5.5, 5, 4, 3.8, 3, 2.6, 2.1];

function currencyOf(text: string): string {
  const score: Record<string, number> = {};
  const bump = (c: string, n: number) => (score[c] = (score[c] ?? 0) + n);
  for (const [re, c] of [
    [/€|\bEUR\b/g, 'EUR'],
    [/£|\bGBP\b/g, 'GBP'],
    [/\bzł|\bPLN\b/gi, 'PLN'],
    [/\bCHF\b|\bFr\.\s/g, 'CHF'],
    [/US\$|\bUSD\b|\$\s?\d/g, 'USD'],
    [/\bSEK\b/g, 'SEK'],
    [/\bNOK\b/g, 'NOK'],
    [/\bDKK\b/g, 'DKK'],
    [/\bKč\b|\bCZK\b/g, 'CZK'],
    [/\bRON\b|\blei\b/gi, 'RON'],
    [/\bHUF\b|\bFt\b/g, 'HUF'],
  ] as [RegExp, string][])
    bump(c, (text.match(re) ?? []).length);
  const best = Object.entries(score).sort((a, b) => b[1] - a[1])[0];
  return best && best[1] > 0 ? best[0] : 'EUR';
}

export function guessInvoice(items: TextItem[], fileName = ''): Guess {
  const rs = rows(items);
  const inv = emptyInvoice();
  inv.lines = [];
  inv.dueDate = '';
  const found = new Set<string>();
  const all = rs.map((r) => r.text).join('\n');

  // Value of a labelled field: rest of the cell after the label, else the next cell, else the cell below.
  const labelled = (re: RegExp, pick: (s: string) => string): string => {
    for (let i = 0; i < rs.length; i++) {
      const r = rs[i] as Row;
      for (let k = 0; k < r.cells.length; k++) {
        const c = r.cells[k] as Cell;
        const m = re.exec(c.text);
        if (!m) continue;
        const after = c.text.slice((m.index ?? 0) + m[0].length);
        const v = pick(after) || pick(r.cells[k + 1]?.text ?? '') || pick(rs[i + 1]?.cells.find((x) => Math.abs(x.x - c.x) < 30)?.text ?? '');
        if (v) return v;
      }
    }
    return '';
  };

  // Number
  const num = labelled(L.number, (s) => /^[\s:.#°º-]*([A-Z0-9][A-Z0-9/_.-]*\d[A-Z0-9/_.-]*)/i.exec(s)?.[1]?.replace(/[.:]$/, '') ?? '');
  if (num && !/^\d{1,2}[./-]\d{1,2}[./-]\d{2,4}$/.test(num)) {
    inv.number = num;
    found.add('number');
  }

  // Dates
  const firstDate = (s: string) => datesIn(s)[0] ?? '';
  const issue = labelled(L.issue, firstDate);
  const due = labelled(L.due, firstDate);
  const delivery = labelled(L.delivery, firstDate);
  const every = datesIn(all);
  inv.issueDate = issue || every[0] || inv.issueDate;
  if (issue || every[0]) found.add('issueDate');
  if (due && due >= inv.issueDate) {
    inv.dueDate = due;
    found.add('dueDate');
  }
  if (delivery) inv.deliveryDate = delivery;

  // Parties
  let sellerLines: string[] = [];
  let buyerLines: string[] = [];
  for (let i = 0; i < rs.length; i++) {
    const r = rs[i] as Row;
    for (const c of r.cells) {
      const stop = [L.buyer, L.seller, L.number, L.issue, L.due];
      if (!buyerLines.length && L.buyer.test(c.text) && c.text.length < 40) {
        const inline = c.text.replace(L.buyer, '').replace(/^[\s:]+/, '');
        buyerLines = [...(inline.length > 2 ? [inline] : []), ...blockBelow(rs, i, c.x, stop)];
      } else if (!sellerLines.length && L.seller.test(c.text)) sellerLines = blockBelow(rs, i, c.x, stop);
    }
  }
  // A small "sender line" above the address window ("Muster GmbH · Hauptstr. 1 · 10115 Berlin") names the seller.
  const senderRow = rs.slice(0, 12).find((r) => r.page === 1 && r.cells.some((c) => c.text.split(/\s[·|•–]\s|\s-\s/).length >= 3 && POSTCODE.test(c.text.split(/\s[·|•–]\s|\s-\s/).slice(-1)[0]!.trim())));
  const sender = senderRow?.cells.find((c) => c.text.split(/\s[·|•–]\s|\s-\s/).length >= 3)?.text.split(/\s[·|•–]\s|\s-\s/).map((x) => x.trim()) ?? [];
  if (!buyerLines.length) {
    // No "Bill to" label: the address window is a short block with a postcode line, below the sender line.
    const start = senderRow ? rs.indexOf(senderRow) + 1 : 0;
    for (let i = start; i < Math.min(rs.length, start + 14) && !buyerLines.length; i++) {
      const r = rs[i] as Row;
      if (r.page !== 1) break;
      const c = r.cells.find((x) => POSTCODE.test(x.text));
      if (!c) continue;
      const block: string[] = [];
      for (let k = i - 1; k >= start && block.length < 3; k--) {
        const up = rs[k]?.cells.find((x) => Math.abs(x.x - c.x) < 8);
        if (!up || (rs[k + 1] as Row).y - (rs[k] as Row).y > 30) break;
        block.unshift(up.text);
      }
      const below = rs[i + 1]?.cells.find((x) => Math.abs(x.x - c.x) < 8)?.text;
      const cand = [...block, c.text, ...(below && COUNTRY_NAMES.some(([re]) => re.test(below)) ? [below] : [])];
      if (block.length && (!sender.length || cand[0] !== sender[0]) && !(sellerLines[0] && cand[0] === sellerLines[0])) buyerLines = cand;
    }
  }
  if (!sellerLines.length && sender.length) sellerLines = sender;
  if (!sellerLines.length) {
    // The letterhead: the first lines of page 1 that are not the buyer's block or a title.
    const head = rs.filter((r) => r.page === 1).slice(0, 8);
    const buyerSet = new Set(buyerLines);
    sellerLines = head.map((r) => r.cells[0]?.text ?? '').filter((t) => t && !buyerSet.has(t) && !/^(invoice|rechnung|facture|factuur|factura|fattura|faktura|fatura)\b/i.test(t) && !L.buyer.test(t)).slice(0, 5);
  }
  inv.seller = partyFrom(sellerLines);
  if (!inv.seller.name || !inv.seller.address.city) {
    // Names and addresses often sit in the letterhead, with only identifiers under the "From" heading.
    const buyerSet = new Set(buyerLines);
    const head = rs
      .filter((r) => r.page === 1)
      .slice(0, 8)
      .map((r) => r.cells[0]?.text ?? '')
      .filter((t) => t && !buyerSet.has(t) && !L.buyer.test(t) && !L.seller.test(t) && !/^(invoice|rechnung|facture|factuur|factura|fattura|faktura|fatura)\b/i.test(t));
    const lh = partyFrom(head);
    inv.seller = { ...lh, ...Object.fromEntries(Object.entries(inv.seller).filter(([, v]) => typeof v === 'string' && v)), address: inv.seller.address.city ? inv.seller.address : { ...lh.address, country: lh.address.country || inv.seller.address.country } } as Party;
    if (!inv.seller.contactEmail) inv.seller.contactEmail = lh.contactEmail;
  }
  inv.buyer = partyFrom(buyerLines);
  // VAT numbers anywhere: the buyer's is in their block; any other belongs to the seller.
  const vats = [...new Set(rs.map((r) => vatIn(r.text)).filter(Boolean))];
  if (!inv.seller.vatId) inv.seller.vatId = vats.find((v) => v !== inv.buyer.vatId) ?? '';
  if (inv.seller.vatId && !inv.seller.address.country) inv.seller.address.country = inv.seller.vatId.slice(0, 2) === 'EL' ? 'GR' : inv.seller.vatId.slice(0, 2);
  if (inv.seller.name) found.add('seller.name');
  if (inv.seller.vatId) found.add('seller.vatId');
  if (inv.buyer.name) found.add('buyer.name');
  if (inv.buyer.vatId) found.add('buyer.vatId');
  for (const p of [inv.seller, inv.buyer]) if (p.vatId) p.endpoint = { scheme: '', id: '' };

  // Payment
  const iban = ibanIn(all);
  if (iban) {
    inv.payment.iban = iban;
    inv.payment.means = '58';
    found.add('payment.iban');
  }
  const bic = labelled(L.bic, (s) => /([A-Z]{6}[A-Z2-9][A-NP-Z0-9](?:[A-Z0-9]{3})?)\b/.exec(s.toUpperCase())?.[1] ?? '');
  if (bic) inv.payment.bic = bic;
  inv.currency = currencyOf(all);
  if (inv.currency !== 'EUR' && inv.payment.means === '58') inv.payment.means = '30';

  // Totals: the last amount on lines that carry a total label.
  const pickLast = (re: RegExp, exclude?: RegExp): number | null => {
    let v: number | null = null;
    for (const r of rs) {
      if (!re.test(r.text) || (exclude && exclude.test(r.text))) continue;
      const a = amountsIn(r.text);
      if (a.length) v = a[a.length - 1] as number;
    }
    return v;
  };
  const dueAmt = pickLast(L.amountDue);
  let gross = pickLast(L.gross, L.net) ?? dueAmt;
  let net = pickLast(L.net);
  let tax: number | null = null;
  let rate: number | null = null;
  const groups: { rate: number; base: number | null; tax: number }[] = [];
  for (const r of rs) {
    if (!L.vat.test(r.text) || L.gross.test(r.text) || L.net.test(r.text) || VAT_RE.test(r.text.toUpperCase().replace(/\s/g, ''))) continue;
    const pct = /(\d{1,2}(?:[.,]\d{1,2})?)\s?%/.exec(r.text);
    const a = amountsIn(r.text);
    if (!a.length) continue;
    const t = a[a.length - 1] as number;
    tax = round((tax ?? 0) + t);
    if (pct) {
      const rr = Number((pct[1] as string).replace(',', '.'));
      if (rate === null) rate = rr;
      groups.push({ rate: rr, base: a.length >= 2 ? (a[a.length - 2] as number) : null, tax: t });
    }
  }
  if (gross !== null && net !== null && tax === null) tax = round(gross - net);
  if (gross !== null && tax !== null && net === null) net = round(gross - tax);
  if (net !== null && tax !== null && gross === null) gross = round(net + tax);
  if (net !== null && gross === null && tax === null) {
    gross = net;
    tax = 0;
  }
  if (rate === null && net && tax !== null) {
    const r = (tax / net) * 100;
    rate = KNOWN_RATES.reduce((b, x) => (Math.abs(x - r) < Math.abs(b - r) ? x : b), KNOWN_RATES[0] as number);
    if (Math.abs(rate - r) > 0.6) rate = round(r, 1);
  }

  // VAT treatment when no VAT is charged.
  let cat: VatCategory = 'S';
  let reason = '';
  if (net && !tax) {
    const line = (re: RegExp) => rs.find((r) => re.test(r.text))?.text ?? '';
    if (line(L.reverse)) [cat, reason] = ['AE', line(L.reverse)];
    else if (line(L.intraEu)) [cat, reason] = ['K', line(L.intraEu)];
    else if (line(L.export)) [cat, reason] = ['G', line(L.export)];
    else [cat, reason] = ['E', line(L.exempt) || 'Exempt from VAT'];
    rate = 0;
  }

  // Line items: rows whose trailing numbers read quantity × price = amount.
  const picked: { name: string; qty: number; price: number; amount: number }[] = [];
  for (const r of rs) {
    if (L.gross.test(r.text) || L.net.test(r.text) || L.amountDue.test(r.text)) continue;
    const cells = r.cells;
    const nums = cells.map((c) => {
      const t = c.text.replace(/[€£$]|EUR|PLN|zł|CHF/g, '').trim();
      return /^[-−]?[\d .,\u00a0\u202f']+$/.test(t) ? parseAmount(t) ?? (Number.isFinite(Number(t.replace(',', '.'))) ? Number(t.replace(',', '.')) : null) : null;
    });
    const desc = cells.find((c, k) => nums[k] === null && /[a-zà-ÿ]{3}/i.test(c.text) && !/%$/.test(c.text))?.text;
    const vals = nums.filter((n): n is number => n !== null);
    if (!desc || vals.length < 2) continue;
    const amount = vals[vals.length - 1] as number;
    let hit: { qty: number; price: number } | null = null;
    for (let a = 0; a < vals.length - 1 && !hit; a++)
      for (let b = a + 1; b < vals.length - 1 && !hit; b++) {
        const q = vals[a] as number;
        const p = vals[b] as number;
        if (q > 0 && Math.abs(round(q * p) - amount) <= 0.02) hit = { qty: q, price: p };
      }
    if (!hit && vals.length === 2 && Math.abs((vals[0] as number) - amount) < 0.005) hit = { qty: 1, price: amount };
    if (hit) picked.push({ name: desc, ...hit, amount });
  }
  const itemSum = round(picked.reduce((s, i) => s + i.amount, 0));
  if (picked.length && net !== null && Math.abs(itemSum - net) <= 0.05) {
    inv.lines = picked.map((it, i) => ({ ...emptyLine(i + 1, rate ?? 0, cat), name: it.name, quantity: it.qty, price: it.price }));
    found.add('lines');
  } else if (net !== null && groups.length > 1 && groups.every((g) => g.base !== null) && Math.abs(round(groups.reduce((x, g) => x + (g.base as number), 0)) - net) <= 0.05) {
    // Several VAT rates: one line per rate, with the base printed next to each rate.
    inv.lines = groups.map((g, i) => ({ ...emptyLine(i + 1, g.rate, 'S'), name: `${inv.number ? `As per invoice ${inv.number}` : 'Goods and services'} (${g.rate}% VAT)`, quantity: 1, unit: 'LS', price: g.base as number }));
  } else if (net !== null) {
    inv.lines = [{ ...emptyLine(1, rate ?? 0, cat), name: inv.number ? `As per invoice ${inv.number}` : fileName ? `As per ${fileName}` : 'Goods and services', quantity: 1, unit: 'LS', price: net }];
  } else inv.lines = [emptyLine(1, rate ?? 0, cat)];
  if (cat !== 'S') inv.exemptions = [{ category: cat, reason: reason.slice(0, 200), code: { AE: 'VATEX-EU-AE', K: 'VATEX-EU-IC', G: 'VATEX-EU-G' }[cat as string] ?? '' }];
  if (net !== null) found.add('totals');

  // Prepayment: a printed amount due below the total.
  if (gross !== null && dueAmt !== null && dueAmt < gross - 0.005 && dueAmt >= 0) inv.prepaid = round(gross - dueAmt);

  // Does what we built add up to what the PDF says?
  const byRate = new Map<number, number>();
  for (const l of inv.lines) byRate.set(l.vatCategory === 'S' ? l.vatRate : 0, round((byRate.get(l.vatCategory === 'S' ? l.vatRate : 0) ?? 0) + round(l.quantity * l.price)));
  const ours = [...byRate].reduce((x, [r, b]) => round(x + b + round((b * r) / 100)), 0);
  const totalsMatch = gross !== null && Math.abs(ours - gross) <= 0.02;
  inv.payment.reference = inv.number;

  const important = ['number', 'issueDate', 'seller.name', 'seller.vatId', 'buyer.name', 'totals', 'payment.iban'];
  return { invoice: inv, found: [...found], missing: important.filter((f) => !found.has(f)), totalsMatch, printedTotal: gross };
}
