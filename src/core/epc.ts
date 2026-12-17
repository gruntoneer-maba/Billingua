/**
 * EPC QR code ("GiroCode", "SEPA QR"): the payment code European banking apps scan to pre-fill a credit transfer.
 * Spec: EPC069-12 v3.1. Only for EUR invoices paid by SEPA credit transfer to an IBAN.
 */
import qrcode from 'qrcode-generator';
import { totals } from './calc';
import type { Invoice } from './model';
import { ibanValid } from './rules';

/** ISO 11649 creditor reference (RFxx...) check. */
const isRf = (s: string) => /^RF\d{2}[A-Z0-9]{1,21}$/i.test(s.replace(/\s+/g, ''));

export function epcPayload(inv: Invoice): string | null {
  const p = inv.payment;
  const t = totals(inv);
  const iban = p.iban.replace(/\s+/g, '').toUpperCase();
  if (inv.currency !== 'EUR' || !['58', '30'].includes(p.means) || !ibanValid(iban)) return null;
  if (t.payable <= 0 || t.payable > 999999999.99) return null;
  const name = (p.accountName || inv.seller.name).trim().slice(0, 70);
  if (!name) return null;
  const ref = (p.reference || inv.number).trim();
  const structured = isRf(ref) ? ref.replace(/\s+/g, '').toUpperCase() : '';
  const text = structured ? '' : ref.slice(0, 140);
  const lines = ['BCD', '002', '1', 'SCT', p.bic.replace(/\s+/g, '').toUpperCase(), name, iban, `EUR${t.payable.toFixed(2)}`, '', structured, text];
  // Trailing empty lines are dropped, per the spec.
  while (lines.length && lines[lines.length - 1] === '') lines.pop();
  const payload = lines.join('\n');
  return new TextEncoder().encode(payload).length <= 331 ? payload : null;
}

/** QR modules as rows of booleans (true = dark), error correction level M as the EPC spec requires. */
export function qrMatrix(text: string): boolean[][] {
  qrcode.stringToBytes = (s: string) => Array.from(new TextEncoder().encode(s));
  const q = qrcode(0, 'M');
  q.addData(text, 'Byte');
  q.make();
  const n = q.getModuleCount();
  return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => q.isDark(r, c)));
}

/** An SVG path covering the dark modules, for crisp on-screen rendering. */
export function qrPath(m: boolean[][]): string {
  let d = '';
  m.forEach((row, y) => row.forEach((on, x) => on && (d += `M${x} ${y}h1v1h-1z`)));
  return d;
}
