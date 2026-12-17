/**
 * Billingua's in-app rules must reject exactly the invoices the official validators reject.
 * We take the samples plus every official CEN example, apply single-field mutations, write each
 * variant in every format, and compare "official says errors" with "Billingua says errors".
 * Needs BILLINGUA_EXT (see tools/README.md); skipped otherwise.
 */
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { EN_FORMATS as FORMAT_LIST } from '../src/core/formats';
import { parseInvoiceXml, toXml } from '../src/core/io';
import { clone, type Invoice } from '../src/core/model';
import { check } from '../src/core/rules';
import { SAMPLES } from '../src/core/samples';
import { official, problems, rulesFor } from './official.test';

const EXT = process.env.BILLINGUA_EXT;
const enabled = !!EXT && existsSync(EXT);

const MUTATIONS: [string, (i: Invoice) => void][] = [
  ['as-is', () => {}],
  ['no number', (i) => (i.number = '')],
  ['no seller name', (i) => (i.seller.name = '')],
  ['no buyer country', (i) => (i.buyer.address.country = '')],
  ['no buyer reference', (i) => (i.buyerReference = '')],
  ['no buyer or order reference', (i) => ((i.buyerReference = ''), (i.orderReference = ''))],
  ['no seller VAT', (i) => (i.seller.vatId = '')],
  ['no seller VAT or tax no', (i) => ((i.seller.vatId = ''), (i.seller.taxNumber = ''))],
  ['no seller ids at all', (i) => ((i.seller.vatId = ''), (i.seller.taxNumber = ''), (i.seller.legalId = ''))],
  ['no seller phone', (i) => (i.seller.contactPhone = '')],
  ['no seller contact', (i) => ((i.seller.contactPhone = ''), (i.seller.contactEmail = ''), (i.seller.contactName = ''))],
  ['no seller city', (i) => (i.seller.address.city = '')],
  ['no buyer postcode', (i) => (i.buyer.address.postcode = '')],
  ['no endpoints', (i) => ((i.seller.endpoint = { scheme: '', id: '' }), (i.buyer.endpoint = { scheme: '', id: '' }))],
  ['email endpoint', (i) => (i.buyer.endpoint = { scheme: 'EM', id: 'ap@example.com' })],
  ['no payment means', (i) => (i.payment.means = '')],
  ['transfer without IBAN', (i) => ((i.payment.means = '58'), (i.payment.iban = ''))],
  ['no due date or terms', (i) => ((i.dueDate = ''), (i.payment.terms = ''))],
  ['zero standard rate', (i) => i.lines[0] && ((i.lines[0].vatCategory = 'S'), (i.lines[0].vatRate = 0))],
  ['reverse charge, no reason', (i) => i.lines.forEach((l) => ((l.vatCategory = 'AE'), (l.vatRate = 0)))],
  ['reverse charge', (i) => (i.lines.forEach((l) => ((l.vatCategory = 'AE'), (l.vatRate = 0))), i.allowancesCharges.forEach((a) => ((a.vatCategory = 'AE'), (a.vatRate = 0))), (i.exemptions = [{ category: 'AE', reason: 'Reverse charge', code: 'VATEX-EU-AE' }]))],
  ['not subject to VAT with VAT ids', (i) => (i.lines.forEach((l) => ((l.vatCategory = 'O'), (l.vatRate = 0))), i.allowancesCharges.forEach((a) => ((a.vatCategory = 'O'), (a.vatRate = 0))), (i.exemptions = [{ category: 'O', reason: 'Not subject', code: '' }]))],
  ['no line name', (i) => i.lines[0] && (i.lines[0].name = '')],
  ['bad unit', (i) => i.lines[0] && (i.lines[0].unit = 'XYZ')],
  ['allowance without reason', (i) => i.allowancesCharges.push({ charge: false, amount: 5, reason: '', reasonCode: '', vatCategory: i.lines[0]!.vatCategory, vatRate: i.lines[0]!.vatRate })],
  ['credit note', (i) => (i.typeCode = '381')],
  ['corrected invoice without ref', (i) => (i.typeCode = '384')],
  ['bad VAT prefix', (i) => (i.buyer.vatId = i.buyer.vatId ? i.buyer.vatId.slice(2) : '123')],
  ['direct debit no mandate', (i) => ((i.payment.means = '59'), (i.payment.mandateRef = ''))],
];

function sources(): { name: string; inv: Invoice }[] {
  const out = SAMPLES.map((s) => ({ name: s.id, inv: s.make() }));
  if (!enabled) return out;
  for (const dir of ['en16931/ubl/examples', 'en16931/cii/examples']) {
    for (const f of readdirSync(join(EXT as string, dir))) {
      if (!/\.xml$/i.test(f) || /negativ/i.test(f)) continue;
      try {
        out.push({ name: f, inv: parseInvoiceXml(readFileSync(join(EXT as string, dir, f), 'utf-8')).invoice });
      } catch {
        /* not an invoice we read */
      }
    }
  }
  return out;
}

describe.skipIf(!enabled)('in-app rules agree with the official validators', () => {
  const dir = mkdtempSync(join(tmpdir(), 'billingua-agree-'));
  const cases: { label: string; path: string; rules: string; ours: string[] }[] = [];
  let n = 0;
  for (const src of sources())
    for (const [mname, mut] of MUTATIONS) {
      if (src.name !== SAMPLES[0]!.id && !SAMPLES.some((s) => s.id === src.name) && mname !== 'as-is') continue;
      const inv = clone(src.inv);
      mut(inv);
      for (const f of FORMAT_LIST) {
        const path = join(dir, `${n++}.xml`);
        writeFileSync(path, toXml(inv, f.id));
        cases.push({ label: `${src.name} / ${mname} / ${f.id}`, path, rules: rulesFor(f.id), ours: check(inv, f.id).filter((x) => x.level === 'error').map((x) => x.id) });
      }
    }
  const results = enabled ? official(cases) : [];
  it(`covers ${cases.length} variants`, () => expect(cases.length).toBeGreaterThan(100));
  it('every variant gets the same verdict', () => {
    const mismatches: string[] = [];
    for (const c of cases) {
      const r = results.find((x) => x.file === c.path)!;
      const theirs = problems(r);
      if (c.ours.length > 0 !== theirs.length > 0)
        mismatches.push(`${c.label}: ours=${JSON.stringify(c.ours)} official=${JSON.stringify(theirs.map((x) => x.slice(0, 120)))}`);
    }
    expect(mismatches).toEqual([]);
  });
});
