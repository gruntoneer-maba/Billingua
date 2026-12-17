import { describe, expect, it } from 'vitest';
import { amt, round, totals } from '../src/core/calc';
import { EN_FORMATS } from '../src/core/formats';
import { parseInvoiceXml, toXml } from '../src/core/io';
import { normalize } from '../src/core/model';
import { beEnterpriseValid, check, checkStatedTotals, glnValid, ibanValid } from '../src/core/rules';
import { SAMPLES } from '../src/core/samples';

describe('calc', () => {
  it('rounds half away from zero without float noise', () => {
    expect(round(1.005)).toBe(1.01);
    expect(round(-1.005)).toBe(-1.01);
    expect(round(2.675)).toBe(2.68);
    expect(amt(0.1 + 0.2)).toBe('0.30');
  });
  it('builds a VAT breakdown per category and rate', () => {
    const t = totals(SAMPLES[1]!.make());
    expect(t.groups.map((g) => `${g.category}${g.rate}`)).toEqual(['S19', 'S7']);
    expect(t.lineTotal).toBe(32 * 110 + 3 * 45 + 79.8);
    expect(t.tax).toBe(round(round((3520 + 135) * 0.19) + round(79.8 * 0.07)));
  });
});

describe('checksums', () => {
  it('validates IBAN, GLN and Belgian enterprise numbers', () => {
    expect(ibanValid('DE02 1203 0000 0000 2020 51')).toBe(true);
    expect(ibanValid('DE02120300000000202052')).toBe(false);
    expect(glnValid('4000001123452')).toBe(true);
    expect(glnValid('4000001123453')).toBe(false);
    expect(beEnterpriseValid('0412345614')).toBe(true);
    expect(beEnterpriseValid('0412345679')).toBe(false);
  });
});

describe('round trip', () => {
  for (const s of SAMPLES)
    for (const f of EN_FORMATS)
      it(`${s.id} survives ${f.id}`, () => {
        const inv = s.make();
        const p = parseInvoiceXml(toXml(inv, f.id));
        expect(p.format).toBe(f.id);
        expect(p.warnings).toEqual([]);
        expect(checkStatedTotals(p.invoice, p.stated)).toEqual([]);
        // Writing the re-read invoice again gives identical XML.
        expect(toXml(normalize(p.invoice), f.id)).toBe(toXml(inv, f.id));
      });
});

describe('rules', () => {
  it('samples are clean in every format', () => {
    const NATIONAL = new Set(['warsaw', 'milano']);
    for (const s of SAMPLES)
      for (const f of NATIONAL.has(s.id) ? [s.format, 'facturx' as const] : EN_FORMATS.map((x) => x.id))
        expect(check(s.make(), f).filter((i) => i.level === 'error'), `${s.id}/${f}`).toEqual([]);
  });
  it('points at the fields to fix', () => {
    const inv = SAMPLES[1]!.make();
    inv.buyerReference = '';
    inv.seller.contactPhone = '';
    const ids = check(inv, 'xrechnung-ubl').map((i) => `${i.id}@${i.field}`);
    expect(ids).toContain('BR-DE-15@buyerReference');
    expect(ids).toContain('BR-DE-6@seller.contactPhone');
    expect(check(inv, 'facturx').filter((i) => i.level === 'error')).toEqual([]);
  });
});

describe('EPC payment QR', () => {
  it('encodes a SEPA transfer for EUR invoices only', async () => {
    const { epcPayload, qrMatrix } = await import('../src/core/epc');
    const inv = SAMPLES[1]!.make();
    const p = epcPayload(inv)!;
    const lines = p.split('\n');
    expect(lines.slice(0, 4)).toEqual(['BCD', '002', '1', 'SCT']);
    expect(lines[6]).toBe('DE02120300000000202051');
    expect(lines[7]).toBe(`EUR${totals(inv).payable.toFixed(2)}`);
    expect(lines.at(-1)).toBe('RE-2026-0917');
    expect(qrMatrix(p).length).toBeGreaterThan(20);
    inv.currency = 'USD';
    expect(epcPayload(inv)).toBeNull();
  });
});
