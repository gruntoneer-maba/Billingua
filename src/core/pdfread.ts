/** Finds the e-invoice XML embedded in a PDF (Factur-X, ZUGFeRD 2.x, XRechnung-in-PDF, or any attached invoice XML). */
import { decodePDFRawStream, PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream, PDFStream, PDFString, PDFHexString, type PDFObject } from 'pdf-lib';

export interface Embedded {
  name: string;
  xml: string;
  conformance: string; // from XMP fx:ConformanceLevel, if present
  all: string[]; // every attachment name found
}

const PREFERRED = ['factur-x.xml', 'zugferd-invoice.xml', 'xrechnung.xml', 'zugferd_invoice.xml', 'order-x.xml'];

const str = (o: PDFObject | undefined): string => (o instanceof PDFString || o instanceof PDFHexString ? o.decodeText() : '');

function streamBytes(s: PDFObject | undefined): Uint8Array | null {
  if (s instanceof PDFRawStream) return decodePDFRawStream(s).decode();
  if (s instanceof PDFStream) return s.getContents();
  return null;
}

export async function extractFromPdf(bytes: Uint8Array): Promise<Embedded | null> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false, throwOnInvalidObject: false });
  const ctx = doc.context;
  const files: { name: string; spec: PDFDict }[] = [];
  const seen = new Set<PDFDict>();
  const addSpec = (name: string, spec: PDFObject | undefined) => {
    const d = spec ? ctx.lookup(spec) : undefined;
    if (d instanceof PDFDict && !seen.has(d)) {
      seen.add(d);
      files.push({ name: str(d.get(PDFName.of('UF'))) || str(d.get(PDFName.of('F'))) || name, spec: d });
    }
  };
  const walk = (node: PDFObject | undefined, depth = 0) => {
    const d = node ? ctx.lookup(node) : undefined;
    if (!(d instanceof PDFDict) || depth > 20) return;
    const names = ctx.lookup(d.get(PDFName.of('Names')));
    if (names instanceof PDFArray)
      for (let i = 0; i + 1 < names.size(); i += 2) addSpec(str(ctx.lookup(names.get(i))), names.get(i + 1));
    const kids = ctx.lookup(d.get(PDFName.of('Kids')));
    if (kids instanceof PDFArray) for (let i = 0; i < kids.size(); i++) walk(kids.get(i), depth + 1);
  };
  const namesDict = ctx.lookup(doc.catalog.get(PDFName.of('Names')));
  if (namesDict instanceof PDFDict) walk(namesDict.get(PDFName.of('EmbeddedFiles')));
  const af = ctx.lookup(doc.catalog.get(PDFName.of('AF')));
  if (af instanceof PDFArray) for (let i = 0; i < af.size(); i++) addSpec('', af.get(i));

  let conformance = '';
  const md = ctx.lookup(doc.catalog.get(PDFName.of('Metadata')));
  const mdBytes = streamBytes(md);
  if (mdBytes) {
    const x = new TextDecoder().decode(mdBytes);
    conformance = /<fx:ConformanceLevel>([^<]+)</.exec(x)?.[1] ?? /fx:ConformanceLevel="([^"]+)"/.exec(x)?.[1] ?? '';
  }

  const all = files.map((f) => f.name);
  const pick =
    PREFERRED.map((n) => files.find((f) => f.name.toLowerCase() === n)).find(Boolean) ?? files.find((f) => f.name.toLowerCase().endsWith('.xml'));
  if (!pick) return all.length ? { name: '', xml: '', conformance, all } : null;
  const ef = ctx.lookup(pick.spec.get(PDFName.of('EF')));
  const fileStream = ef instanceof PDFDict ? ctx.lookup(ef.get(PDFName.of('UF')) ?? ef.get(PDFName.of('F'))) : undefined;
  const data = streamBytes(fileStream);
  if (!data) return { name: pick.name, xml: '', conformance, all };
  return { name: pick.name, xml: new TextDecoder('utf-8').decode(data), conformance, all };
}
