import type { Invoice, Line, VatCategory } from './model';

/** Round half away from zero to `d` decimals without binary floating point surprises. */
export function round(x: number, d = 2): number {
  if (!Number.isFinite(x)) return 0;
  const s = x < 0 ? -1 : 1;
  const r = Number(`${Math.round(Number(`${Math.abs(x)}e${d}`))}e-${d}`);
  return r === 0 ? 0 : s * r;
}

/** Format an amount for XML: fixed decimals, dot separator, no grouping. */
export const amt = (x: number, d = 2): string => round(x, d).toFixed(d);

/** Quantities and unit prices may carry more decimals; strip trailing zeros (keep at least 2 for prices). */
export function num(x: number, max = 4, min = 0): string {
  const s = round(x, max).toFixed(max);
  let [i, f = ''] = s.split('.');
  f = f.replace(/0+$/, '');
  while (f.length < min) f += '0';
  return f ? `${i}.${f}` : (i as string);
}

export const lineNet = (l: Line): number => round(round(l.quantity * l.price, 2) - (l.allowance || 0));

/** Categories whose VAT rate is always 0 (and for 'O' must not be stated at all). */
export const ZERO_RATE: ReadonlySet<VatCategory> = new Set(['Z', 'E', 'AE', 'K', 'G', 'O']);

export const effectiveRate = (cat: VatCategory, rate: number): number => (ZERO_RATE.has(cat) ? 0 : rate || 0);

export interface VatGroup {
  category: VatCategory;
  rate: number;
  taxable: number; // BT-116
  tax: number; // BT-117
  exemptionReason: string; // BT-120
  exemptionCode: string; // BT-121
}

export interface Totals {
  lineTotal: number; // BT-106
  allowances: number; // BT-107
  charges: number; // BT-108
  taxExclusive: number; // BT-109
  tax: number; // BT-110
  taxInclusive: number; // BT-112
  prepaid: number; // BT-113
  payable: number; // BT-115
  groups: VatGroup[];
}

const key = (c: VatCategory, r: number) => `${c}|${effectiveRate(c, r)}`;

export function totals(inv: Invoice): Totals {
  const groups = new Map<string, VatGroup>();
  const group = (c: VatCategory, r: number): VatGroup => {
    const k = key(c, r);
    let g = groups.get(k);
    if (!g) {
      const ex = inv.exemptions.find((e) => e.category === c);
      g = {
        category: c,
        rate: effectiveRate(c, r),
        taxable: 0,
        tax: 0,
        exemptionReason: ex?.reason ?? '',
        exemptionCode: ex?.code ?? '',
      };
      groups.set(k, g);
    }
    return g;
  };
  let lineTotal = 0;
  for (const l of inv.lines) {
    const n = lineNet(l);
    lineTotal = round(lineTotal + n);
    const g = group(l.vatCategory, l.vatRate);
    g.taxable = round(g.taxable + n);
  }
  let allowances = 0;
  let charges = 0;
  for (const a of inv.allowancesCharges) {
    const v = round(a.amount);
    const g = group(a.vatCategory, a.vatRate);
    if (a.charge) {
      charges = round(charges + v);
      g.taxable = round(g.taxable + v);
    } else {
      allowances = round(allowances + v);
      g.taxable = round(g.taxable - v);
    }
  }
  let tax = 0;
  for (const g of groups.values()) {
    g.tax = round((g.taxable * g.rate) / 100);
    tax = round(tax + g.tax);
  }
  const taxExclusive = round(lineTotal - allowances + charges);
  const taxInclusive = round(taxExclusive + tax);
  const prepaid = round(inv.prepaid || 0);
  return {
    lineTotal,
    allowances,
    charges,
    taxExclusive,
    tax,
    taxInclusive,
    prepaid,
    payable: round(taxInclusive - prepaid),
    groups: [...groups.values()].sort((a, b) => a.category.localeCompare(b.category) || b.rate - a.rate),
  };
}
