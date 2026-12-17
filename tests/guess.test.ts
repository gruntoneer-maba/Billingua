/**
 * The PDF importer: invoices rendered as plain PDFs (no embedded XML), in their sellers' languages,
 * are read back with pdf.js and turned into drafts. Key fields and totals must come back.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { describe, expect, it } from 'vitest';
import { totals } from '../src/core/calc';
import { amountsIn, datesIn, guessInvoice, parseAmount } from '../src/core/guess';
import { LANGS, langFor } from '../src/core/labels';
import { renderPdf } from '../src/core/pdf';
import { textItems } from '../src/core/pdftext';
import { SAMPLES } from '../src/core/samples';

const fonts = {
  regular: new Uint8Array(readFileSync(join(__dirname, '../src/assets/fonts/IBMPlexSans_400Regular.ttf'))),
  bold: new Uint8Array(readFileSync(join(__dirname, '../src/assets/fonts/IBMPlexSans_600SemiBold.ttf'))),
};
pdfjs.GlobalWorkerOptions.workerSrc = join(__dirname, '../node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs');

describe('number and date parsing', () => {
  it('reads amounts in local formats', () => {
    expect(parseAmount('1.234,56')).toBe(1234.56);
    expect(parseAmount('1,234.56')).toBe(1234.56);
    expect(parseAmount('1 234,56')).toBe(1234.56);
    expect(parseAmount('(12.00)')).toBe(-12);
    expect(amountsIn('Total TTC 7 440,00 €')).toEqual([7440]);
    expect(amountsIn('MwSt. 19 % auf 3.655,00 € 694,45 €')).toEqual([3655, 694.45]);
  });
  it('reads dates in local formats', () => {
    expect(datesIn('Rechnungsdatum: 17.12.2026')).toEqual(['2026-12-17']);
    expect(datesIn('17 déc. 2026')).toEqual(['2026-12-17']);
    expect(datesIn('Data wystawienia 17 gru 2026')).toEqual(['2026-12-17']);
    expect(datesIn('Dec 17, 2026')).toEqual(['2026-12-17']);
  });
});

describe('turning a plain PDF into an e-invoice', () => {
  for (const s of SAMPLES)
    for (const lang of [langFor(s.make().seller.address.country), 'en'] as const)
      it(`${s.id} printed in ${lang}`, async () => {
        const inv = s.make();
        const pdf = await renderPdf(inv, null, { fonts, lang });
        const g = guessInvoice(await textItems(pdfjs as never, pdf), `${s.id}.pdf`);
        const t = totals(inv);
        expect(g.invoice.number, 'number').toBe(inv.number);
        expect(g.invoice.issueDate, 'date').toBe(inv.issueDate);
        expect(g.invoice.seller.name, 'seller').toBe(inv.seller.name);
        expect(g.invoice.buyer.name, 'buyer').toBe(inv.buyer.name);
        expect(g.invoice.seller.vatId, 'seller VAT').toBe(inv.seller.vatId.replace(/\s/g, ''));
        expect(g.invoice.payment.iban, 'IBAN').toBe(inv.payment.iban);
        expect(g.invoice.currency).toBe(inv.currency);
        expect(g.printedTotal, 'printed total').toBeCloseTo(t.taxInclusive, 2);
        expect(g.totalsMatch, 'totals add up').toBe(true);
        expect(totals(g.invoice).taxInclusive, 'rebuilt total').toBeCloseTo(t.taxInclusive, 2);
        expect(g.missing.filter((m) => m !== 'buyer.vatId' && m !== 'seller.vatId')).toEqual([]);
      });
  it('covers every printed language', () => expect(LANGS.length).toBe(8));
});

describe('a layout Billingua did not make', () => {
  it('reads a German invoice with an address window and no labels for the parties', () => {
    let y = 40;
    const items: { str: string; x: number; y: number; page: number; h: number }[] = [];
    const row = (...cells: [number, string][]) => {
      for (const [x, str] of cells) items.push({ str, x, y, page: 1, h: 10 });
      y += 14;
    };
    row([60, 'Pixelwerk GmbH · Torstraße 101 · 10119 Berlin']);
    y += 10;
    row([60, 'Bäckerei Sonnenschein KG']);
    row([60, 'Herr Max Huber']);
    row([60, 'Leopoldstraße 12']);
    row([60, '80802 München']);
    y += 20;
    row([60, 'Rechnung']);
    row([60, 'Rechnungsnummer: 2026-117'], [330, 'Rechnungsdatum: 03.12.2026']);
    row([60, 'Pos'], [90, 'Bezeichnung'], [300, 'Menge'], [360, 'Einzelpreis'], [460, 'Gesamt']);
    row([60, '1'], [90, 'Webdesign Startseite'], [300, '10'], [360, '85,00 €'], [460, '850,00 €']);
    row([60, '2'], [90, 'Hosting (12 Monate)'], [300, '12'], [360, '9,90 €'], [460, '118,80 €']);
    row([300, 'Nettobetrag'], [460, '968,80 €']);
    row([300, 'zzgl. 19 % MwSt.'], [460, '184,07 €']);
    row([300, 'Rechnungsbetrag'], [460, '1.152,87 €']);
    row([60, 'Bitte überweisen Sie den Betrag bis zum 17.12.2026.']);
    row([60, 'Berliner Bank · IBAN DE89 3704 0044 0532 0130 00 · BIC COBADEFFXXX · USt-IdNr. DE 123 456 788']);
    const g = guessInvoice(items);
    expect(g.invoice.number).toBe('2026-117');
    expect(g.invoice.issueDate).toBe('2026-12-03');
    expect(g.invoice.seller.name).toBe('Pixelwerk GmbH');
    expect(g.invoice.seller.address.city).toBe('Berlin');
    expect(g.invoice.seller.vatId).toBe('DE123456788');
    expect(g.invoice.buyer.name).toBe('Bäckerei Sonnenschein KG');
    expect(g.invoice.buyer.address.city).toBe('München');
    expect(g.invoice.payment.iban).toBe('DE89370400440532013000');
    expect(g.invoice.lines.map((l) => [l.name, l.quantity, l.price])).toEqual([
      ['Webdesign Startseite', 10, 85],
      ['Hosting (12 Monate)', 12, 9.9],
    ]);
    expect(g.totalsMatch).toBe(true);
    expect(totals(g.invoice).taxInclusive).toBe(1152.87);
  });
});
