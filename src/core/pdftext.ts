/** Reads positioned text from a PDF with pdf.js, on the device. */
import type { TextItem } from './guess';

type PdfJs = typeof import('pdfjs-dist');

export async function textItems(lib: PdfJs, bytes: Uint8Array, maxPages = 5): Promise<TextItem[]> {
  const task = lib.getDocument({ data: bytes.slice() });
  const doc = await task.promise;
  const out: TextItem[] = [];
  try {
    for (let n = 1; n <= Math.min(doc.numPages, maxPages); n++) {
      const page = await doc.getPage(n);
      const vp = page.getViewport({ scale: 1 });
      const tc = await page.getTextContent();
      for (const it of tc.items) {
        if (!('str' in it) || !it.str.trim()) continue;
        const [, , , d, e, f] = it.transform as number[];
        out.push({ str: it.str, x: e as number, y: vp.height - (f as number), page: n, h: Math.abs(d as number) || it.height || 10 });
      }
    }
  } finally {
    await task.destroy();
  }
  return out;
}

/** Browser entry point: loads pdf.js and its worker lazily. */
export async function readPdfText(bytes: Uint8Array): Promise<TextItem[]> {
  const [lib, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]);
  lib.GlobalWorkerOptions.workerSrc = worker.default;
  return textItems(lib, bytes);
}
