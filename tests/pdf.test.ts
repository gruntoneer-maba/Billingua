/**
 * Factur-X output: round-trips through our reader, and (when BILLINGUA_EXT has the Mustang validator)
 * passes Mustang's PDF/A-3 (veraPDF) and Factur-X/ZUGFeRD checks.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { toXml } from '../src/core/io';
import { renderPdf } from '../src/core/pdf';
import { extractFromPdf } from '../src/core/pdfread';
import { SAMPLES } from '../src/core/samples';
import { langFor } from '../src/core/labels';
import { emptyLine } from '../src/core/model';

const fonts = {
  regular: new Uint8Array(readFileSync(join(__dirname, '../src/assets/fonts/IBMPlexSans_400Regular.ttf'))),
  bold: new Uint8Array(readFileSync(join(__dirname, '../src/assets/fonts/IBMPlexSans_600SemiBold.ttf'))),
};
const EXT = process.env.BILLINGUA_EXT;
const MUSTANG = EXT ? join(EXT, 'mustang', 'Mustang-CLI-2.27.0.jar') : '';
export const OUT = process.env.BILLINGUA_PDF_OUT || mkdtempSync(join(tmpdir(), 'billingua-pdf-'));

describe('Factur-X PDF', () => {
  for (const s of SAMPLES)
    it(`${s.id}: embeds and recovers the XML`, async () => {
      const inv = s.make();
      const xml = toXml(inv, 'facturx');
      const pdf = await renderPdf(inv, xml, { fonts, lang: langFor(inv.seller.address.country) });
      writeFileSync(join(OUT, `${s.id}.pdf`), pdf);
      const got = await extractFromPdf(pdf);
      expect(got?.name).toBe('factur-x.xml');
      expect(got?.conformance).toBe('EN 16931');
      expect(got?.xml).toBe(xml);
    });

  it('paginates long invoices and survives characters the font lacks', async () => {
    const inv = SAMPLES[0]!.make();
    inv.lines = Array.from({ length: 70 }, (_, i) => ({ ...emptyLine(i + 1, 20), name: `Item ${i + 1} 漢字 with a fairly long description that needs to wrap onto a second line in the table`, quantity: i + 1, price: 3.5 }));
    const pdf = await renderPdf(inv, toXml(inv, 'facturx'), { fonts, lang: 'en' });
    writeFileSync(join(OUT, 'long.pdf'), pdf);
    expect(pdf.length).toBeGreaterThan(10000);
  });

  it.skipIf(!MUSTANG || !existsSync(MUSTANG))('passes Mustang (veraPDF PDF/A-3 + Factur-X schematron)', () => {
    for (const name of [...SAMPLES.map((s) => s.id), 'long']) {
      let out = '';
      try {
        out = execFileSync('java', ['-jar', MUSTANG, '--action', 'validate', '--source', join(OUT, `${name}.pdf`), '--no-notices'], { encoding: 'utf-8', stdio: ['ignore', 'pipe', 'pipe'] });
      } catch (e) {
        out = String((e as { stdout?: string }).stdout ?? e);
      }
      const summary = /<summary status="(\w+)"/.exec(out)?.[1];
      expect(summary, `${name}: ${out.slice(-3000)}`).toBe('valid');
    }
  }, 300000);
});
