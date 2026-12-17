/**
 * Poland's KSeF FA(3) and Italy's FatturaPA: output is validated against the official XSDs
 * (Ministry of Finance schema from github.com/CIRFMF/ksef-api, Agenzia delle Entrate FatturaPA 1.2.3),
 * and official sample files are read back. XSD checks are skipped unless BILLINGUA_EXT is set (see tools/README.md).
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { totals } from '../src/core/calc';
import { parseInvoiceXml, toXml } from '../src/core/io';
import { clone, emptyLine, type Invoice } from '../src/core/model';
import { check, checkStatedTotals } from '../src/core/rules';
import { SAMPLES } from '../src/core/samples';

const EXT = process.env.BILLINGUA_EXT;
const enabled = !!EXT && existsSync(EXT);
const KSEF_XSD = `${EXT}/ksef/ksef-api/faktury/schemy/FA/schemat_FA(3)_v1-0E.xsd`;
const FPA_XSD = `${EXT}/fatturapa/fpr12.xsd`;

const sample = (id: string) => SAMPLES.find((s) => s.id === id)!.make();

/** Variants that exercise the mappings: credit notes, exemptions, reverse charge, intra-EU, discounts, prepayment. */
function variants(base: Invoice, country: 'PL' | 'IT'): [string, Invoice][] {
  const v: [string, Invoice][] = [['as is', base]];
  const add = (name: string, f: (i: Invoice) => void) => {
    const i = clone(base);
    f(i);
    v.push([name, i]);
  };
  add('credit note', (i) => {
    i.typeCode = '381';
    i.precedingInvoice = 'X-1';
    i.precedingInvoiceDate = i.issueDate;
  });
  add('exempt line', (i) => {
    i.lines.push({ ...emptyLine(9, 0, 'E'), name: 'Exempt training', quantity: 2, price: 150 });
    i.exemptions = [{ category: 'E', reason: country === 'PL' ? 'art. 43 ust. 1 pkt 29 ustawy o VAT' : 'Art. 10 DPR 633/72', code: '' }];
  });
  add('reverse charge', (i) => {
    i.lines = i.lines.map((l) => ({ ...l, vatCategory: 'AE', vatRate: 0 }));
    i.exemptions = [{ category: 'AE', reason: 'Reverse charge', code: 'VATEX-EU-AE' }];
  });
  add('intra-EU to Germany', (i) => {
    i.buyer.vatId = 'DE298765432';
    i.buyer.address = { line1: 'Speicherstraße 8', line2: '', city: 'Hamburg', postcode: '20457', region: '', country: 'DE' };
    i.buyer.endpoint = { scheme: '', id: '' };
    i.deliveryDate = i.issueDate;
    i.deliverTo.address.country = 'DE';
    i.lines = i.lines.map((l) => ({ ...l, vatCategory: 'K', vatRate: 0 }));
    i.exemptions = [{ category: 'K', reason: 'Intra-Community supply', code: 'VATEX-EU-IC' }];
  });
  add('discount, charge and prepayment', (i) => {
    i.allowancesCharges = [
      { charge: false, amount: 100, reason: 'Rabat', reasonCode: '95', vatCategory: 'S', vatRate: i.lines[0]!.vatRate },
      { charge: true, amount: 30, reason: 'Transport', reasonCode: '', vatCategory: 'S', vatRate: i.lines[0]!.vatRate },
    ];
    i.prepaid = 500;
  });
  add('period, cash, no due date', (i) => {
    i.periodStart = `${i.issueDate.slice(0, 7)}-01`;
    i.periodEnd = i.issueDate;
    i.payment.means = '10';
    i.dueDate = '';
  });
  return v;
}

function xsd(schema: string, files: string[]): Map<string, string[]> {
  const out = execFileSync('python3', ['-I', join(__dirname, '..', 'tools', 'xsdval.py'), schema, ...files], { encoding: 'utf-8', maxBuffer: 32 * 1024 * 1024 });
  return new Map(out.trim().split('\n').map((l) => {
    const r = JSON.parse(l) as { file: string; errors: string[] };
    return [r.file, r.errors];
  }));
}

describe('KSeF FA(3)', () => {
  it('the Polish sample passes Billingua\'s KSeF checks', () => {
    expect(check(sample('warsaw'), 'ksef').filter((i) => i.level === 'error')).toEqual([]);
  });
  it('a non-Polish seller is flagged', () => {
    expect(check(sample('studio'), 'ksef').map((i) => i.id)).toContain('KSEF-01');
  });
  it('round-trips through FA(3) with matching totals', () => {
    for (const [name, inv] of variants(sample('warsaw'), 'PL')) {
      const p = parseInvoiceXml(toXml(inv, 'ksef'));
      expect(p.format, name).toBe('ksef');
      expect(totals(p.invoice).taxInclusive, name).toBeCloseTo(totals(inv).taxInclusive, 2);
      expect(totals(p.invoice).payable, name).toBeCloseTo(totals(inv).payable, 2);
      expect(checkStatedTotals(p.invoice, p.stated), name).toEqual([]);
    }
  });
  it.skipIf(!enabled)('output is valid against the official FA(3) schema', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ksef-'));
    const files = variants(sample('warsaw'), 'PL').map(([name, inv], k) => {
      const f = join(dir, `v${k}.xml`);
      writeFileSync(f, toXml(inv, 'ksef'));
      return [name, f] as const;
    });
    const res = xsd(KSEF_XSD, files.map(([, f]) => f));
    const bad = files.map(([name, f]) => [name, res.get(f) ?? ['not validated']] as const).filter(([, e]) => e.length);
    expect(bad).toEqual([]);
  });
  it.skipIf(!enabled)('reads the official FA(3) examples', () => {
    const dir = `${EXT}/ksef/samples`;
    for (const f of readdirSync(dir).filter((x) => /^p\d+\.xml$/.test(x))) {
      const p = parseInvoiceXml(readFileSync(join(dir, f), 'utf-8'));
      expect(p.invoice.number, f).not.toBe('');
      expect(checkStatedTotals(p.invoice, p.stated), f).toEqual([]);
    }
  });
});

describe('FatturaPA', () => {
  it('the Italian sample passes Billingua\'s FatturaPA checks', () => {
    expect(check(sample('milano'), 'fatturapa').filter((i) => i.level === 'error')).toEqual([]);
  });
  it('round-trips with matching totals', () => {
    for (const [name, inv] of variants(sample('milano'), 'IT')) {
      const p = parseInvoiceXml(toXml(inv, 'fatturapa'));
      expect(p.format, name).toBe('fatturapa');
      expect(totals(p.invoice).taxInclusive, name).toBeCloseTo(totals(inv).taxInclusive, 2);
      expect(totals(p.invoice).payable, name).toBeCloseTo(totals(inv).payable, 2);
      expect(checkStatedTotals(p.invoice, p.stated), name).toEqual([]);
    }
  });
  it.skipIf(!enabled)('output is valid against the official FatturaPA 1.2.3 schema', () => {
    const dir = mkdtempSync(join(tmpdir(), 'fpa-'));
    const all = [...variants(sample('milano'), 'IT'), ...SAMPLES.filter((s) => s.id !== 'milano').map((s) => [`${s.id} converted`, s.make()] as [string, Invoice])];
    const files = all.map(([name, inv], k) => {
      const f = join(dir, `v${k}.xml`);
      writeFileSync(f, toXml(inv, 'fatturapa'));
      return [name, f] as const;
    });
    const res = xsd(FPA_XSD, files.map(([, f]) => f));
    const bad = files.map(([name, f]) => [name, res.get(f) ?? ['not validated']] as const).filter(([, e]) => e.length);
    expect(bad).toEqual([]);
  });
  it.skipIf(!enabled)('reads the official FatturaPA examples', () => {
    const p = parseInvoiceXml(readFileSync(`${EXT}/fatturapa/IT01234567890_FPR01.xml`, 'utf-8'));
    expect(p.invoice.seller.vatId).toBe('IT01234567890');
    expect(p.invoice.seller.address.city).toBe('SASSARI');
    expect(checkStatedTotals(p.invoice, p.stated)).toEqual([]);
    // FPR03 holds two invoices in one file; its first one states a VAT base the lines do not add up to.
    const p3 = parseInvoiceXml(readFileSync(`${EXT}/fatturapa/IT01234567890_FPR03.xml`, 'utf-8'));
    expect(p3.warnings.join(' ')).toMatch(/2 invoices/);
    expect(checkStatedTotals(p3.invoice, p3.stated).map((i) => i.id)).toContain('BR-CO-13');
  });
});
