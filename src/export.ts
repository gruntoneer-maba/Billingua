/** File output helpers. The PDF engine and fonts are loaded only when first needed. */
import regularUrl from './assets/fonts/IBMPlexSans_400Regular.ttf?url';
import boldUrl from './assets/fonts/IBMPlexSans_600SemiBold.ttf?url';
import { FORMATS, type FormatId } from './core/formats';
import { fpaFileName } from './core/fatturapa';
import { toXml } from './core/io';
import type { Lang } from './core/labels';
import type { Invoice } from './core/model';

let fonts: Promise<{ regular: Uint8Array; bold: Uint8Array }> | null = null;
const loadFonts = () =>
  (fonts ??= Promise.all([regularUrl, boldUrl].map((u) => fetch(u).then((r) => r.arrayBuffer()))).then(([a, b]) => ({
    regular: new Uint8Array(a as ArrayBuffer),
    bold: new Uint8Array(b as ArrayBuffer),
  })));

export function download(data: BlobPart, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

const safeName = (s: string) => s.replace(/[^\p{L}\p{N}._-]+/gu, '_').replace(/^_+|_+$/g, '') || 'invoice';

export function baseName(inv: Invoice): string {
  return safeName(`${inv.number || 'invoice'}${inv.buyer.name ? `_${inv.buyer.name}` : ''}`).slice(0, 80);
}

export async function makePdf(inv: Invoice, format: FormatId, lang: Lang, embed: boolean): Promise<Uint8Array> {
  const [{ renderPdf }, f] = await Promise.all([import('./core/pdf'), loadFonts()]);
  const xml = embed ? toXml(inv, format) : null;
  return renderPdf(inv, xml, { fonts: f, lang, level: format === 'xrechnung-cii' ? 'XRECHNUNG' : 'EN 16931' });
}

export async function downloadPdf(inv: Invoice, format: FormatId, lang: Lang) {
  const embed = FORMATS[format].pdf;
  const bytes = await makePdf(inv, format, lang, embed);
  download(bytes as Uint8Array<ArrayBuffer>, `${baseName(inv)}${embed ? '_factur-x' : '_copy'}.pdf`, 'application/pdf');
}

export function downloadXml(inv: Invoice, format: FormatId) {
  const suffix = { facturx: 'factur-x', 'xrechnung-ubl': 'xrechnung', 'xrechnung-cii': 'xrechnung-cii', peppol: 'peppol', ksef: 'ksef', fatturapa: 'fatturapa' }[format];
  download(toXml(inv, format), format === 'fatturapa' ? fpaFileName(inv) : `${baseName(inv)}_${suffix}.xml`, 'application/xml');
}

export async function readFile(file: File): Promise<{ kind: 'xml' | 'pdf'; text?: string; bytes?: Uint8Array }> {
  const buf = new Uint8Array(await file.arrayBuffer());
  const head = new TextDecoder().decode(buf.slice(0, 5));
  if (head === '%PDF-') return { kind: 'pdf', bytes: buf };
  return { kind: 'xml', text: new TextDecoder('utf-8').decode(buf) };
}
