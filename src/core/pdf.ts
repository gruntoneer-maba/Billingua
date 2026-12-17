/**
 * Writes a Factur-X / ZUGFeRD hybrid invoice: a readable PDF/A-3b document with the CII XML
 * embedded as factur-x.xml, plus the XMP metadata, output intent and associated-file links
 * that PDF/A-3 and the Factur-X specification require.
 */
import fontkit from '@pdf-lib/fontkit';
import {
  AFRelationship,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFString,
  rgb,
  type PDFFont,
  type PDFPage,
} from 'pdf-lib';
import { lineNet, totals } from './calc';
import { countryName, label, PAYMENT_MEANS, VAT_CATEGORIES } from './codes';
import { epcPayload, qrMatrix } from './epc';
import { srgbIcc } from './icc';
import { date, docTitle, money, qty, t, unitName, type Lang } from './labels';
import type { Invoice, Party } from './model';

export interface Fonts {
  regular: Uint8Array;
  bold: Uint8Array;
}

export interface PdfOptions {
  fonts: Fonts;
  lang: Lang;
  accent?: [number, number, number];
  /** Factur-X conformance level written to the XMP metadata. */
  level?: 'EN 16931' | 'XRECHNUNG';
  now?: Date;
}

const A4: [number, number] = [595.28, 841.89];
const M = 48; // margin
const INK = rgb(0.11, 0.13, 0.17);
const MUTED = rgb(0.42, 0.45, 0.5);
const RULE = rgb(0.86, 0.87, 0.9);

const xmlEsc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function xmp(title: string, author: string, producer: string, created: string, level: string): string {
  return `<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about="" xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/">
   <pdfaid:part>3</pdfaid:part>
   <pdfaid:conformance>B</pdfaid:conformance>
  </rdf:Description>
  <rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/">
   <dc:format>application/pdf</dc:format>
   <dc:title><rdf:Alt><rdf:li xml:lang="x-default">${xmlEsc(title)}</rdf:li></rdf:Alt></dc:title>
   <dc:creator><rdf:Seq><rdf:li>${xmlEsc(author)}</rdf:li></rdf:Seq></dc:creator>
  </rdf:Description>
  <rdf:Description rdf:about="" xmlns:xmp="http://ns.adobe.com/xap/1.0/">
   <xmp:CreatorTool>Billingua</xmp:CreatorTool>
   <xmp:CreateDate>${created}</xmp:CreateDate>
   <xmp:ModifyDate>${created}</xmp:ModifyDate>
   <xmp:MetadataDate>${created}</xmp:MetadataDate>
  </rdf:Description>
  <rdf:Description rdf:about="" xmlns:pdf="http://ns.adobe.com/pdf/1.3/">
   <pdf:Producer>${xmlEsc(producer)}</pdf:Producer>
  </rdf:Description>
  <rdf:Description rdf:about="" xmlns:fx="urn:factur-x:pdfa:CrossIndustryDocument:invoice:1p0#">
   <fx:DocumentType>INVOICE</fx:DocumentType>
   <fx:DocumentFileName>factur-x.xml</fx:DocumentFileName>
   <fx:Version>1.0</fx:Version>
   <fx:ConformanceLevel>${level}</fx:ConformanceLevel>
  </rdf:Description>
  <rdf:Description rdf:about="" xmlns:pdfaExtension="http://www.aiim.org/pdfa/ns/extension/" xmlns:pdfaSchema="http://www.aiim.org/pdfa/ns/schema#" xmlns:pdfaProperty="http://www.aiim.org/pdfa/ns/property#">
   <pdfaExtension:schemas>
    <rdf:Bag>
     <rdf:li rdf:parseType="Resource">
      <pdfaSchema:schema>Factur-X PDFA Extension Schema</pdfaSchema:schema>
      <pdfaSchema:namespaceURI>urn:factur-x:pdfa:CrossIndustryDocument:invoice:1p0#</pdfaSchema:namespaceURI>
      <pdfaSchema:prefix>fx</pdfaSchema:prefix>
      <pdfaSchema:property>
       <rdf:Seq>
        <rdf:li rdf:parseType="Resource"><pdfaProperty:name>DocumentFileName</pdfaProperty:name><pdfaProperty:valueType>Text</pdfaProperty:valueType><pdfaProperty:category>external</pdfaProperty:category><pdfaProperty:description>The name of the embedded XML document</pdfaProperty:description></rdf:li>
        <rdf:li rdf:parseType="Resource"><pdfaProperty:name>DocumentType</pdfaProperty:name><pdfaProperty:valueType>Text</pdfaProperty:valueType><pdfaProperty:category>external</pdfaProperty:category><pdfaProperty:description>The type of the hybrid document in capital letters, e.g. INVOICE or ORDER</pdfaProperty:description></rdf:li>
        <rdf:li rdf:parseType="Resource"><pdfaProperty:name>Version</pdfaProperty:name><pdfaProperty:valueType>Text</pdfaProperty:valueType><pdfaProperty:category>external</pdfaProperty:category><pdfaProperty:description>The actual version of the standard applying to the embedded XML document</pdfaProperty:description></rdf:li>
        <rdf:li rdf:parseType="Resource"><pdfaProperty:name>ConformanceLevel</pdfaProperty:name><pdfaProperty:valueType>Text</pdfaProperty:valueType><pdfaProperty:category>external</pdfaProperty:category><pdfaProperty:description>The conformance level of the embedded XML document</pdfaProperty:description></rdf:li>
       </rdf:Seq>
      </pdfaSchema:property>
     </rdf:li>
    </rdf:Bag>
   </pdfaExtension:schemas>
  </rdf:Description>
 </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>`;
}

/** ISO 8601 with offset, as XMP wants, and the matching PDF date string for the Info dictionary. */
function stamps(d: Date): { iso: string } {
  const p = (n: number) => String(n).padStart(2, '0');
  return { iso: `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}T${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}Z` };
}

class Writer {
  page!: PDFPage;
  y = 0;
  pages: PDFPage[] = [];
  constructor(
    public doc: PDFDocument,
    public reg: PDFFont,
    public bold: PDFFont,
    private onNewPage: (w: Writer) => void,
  ) {}
  private glyphs = new Map<PDFFont, Set<number>>();
  /** Replace characters the embedded font cannot draw, so rendering never throws. */
  safe(s: string, f: PDFFont): string {
    let set = this.glyphs.get(f);
    if (!set) {
      set = new Set(f.getCharacterSet());
      this.glyphs.set(f, set);
    }
    let out = '';
    for (const ch of s.replace(/[\u202F\u2009]/g, ' ').replace(/[\r\t]/g, ' ')) out += set.has(ch.codePointAt(0) ?? 0) ? ch : '?';
    return out;
  }
  newPage() {
    this.page = this.doc.addPage(A4);
    this.pages.push(this.page);
    this.y = A4[1] - M;
    this.onNewPage(this);
  }
  ensure(h: number) {
    if (this.y - h < M + 36) this.newPage();
  }
  text(s: string, x: number, y: number, size = 9, font = this.reg, color = INK) {
    if (!s) return;
    this.page.drawText(this.safe(s, font), { x, y, size, font, color });
  }
  right(s: string, xRight: number, y: number, size = 9, font = this.reg, color = INK) {
    const v = this.safe(s, font);
    this.page.drawText(v, { x: xRight - font.widthOfTextAtSize(v, size), y, size, font, color });
  }
  wrap(s: string, width: number, size = 9, font = this.reg): string[] {
    const out: string[] = [];
    for (const para of this.safe(s, font).split('\n')) {
      let line = '';
      for (const word of para.split(/\s+/)) {
        const next = line ? `${line} ${word}` : word;
        if (font.widthOfTextAtSize(next, size) <= width) line = next;
        else {
          if (line) out.push(line);
          // Break very long words.
          let w = word;
          while (font.widthOfTextAtSize(w, size) > width && w.length > 1) {
            let cut = w.length - 1;
            while (cut > 1 && font.widthOfTextAtSize(w.slice(0, cut), size) > width) cut--;
            out.push(w.slice(0, cut));
            w = w.slice(cut);
          }
          line = w;
        }
      }
      out.push(line);
    }
    return out;
  }
  hr(y: number, x1 = M, x2 = A4[0] - M) {
    this.page.drawLine({ start: { x: x1, y }, end: { x: x2, y }, thickness: 0.6, color: RULE });
  }
}

function partyLines(p: Party, lang: Lang, withIds: boolean): string[] {
  const a = p.address;
  return [
    p.name,
    p.tradingName && p.tradingName !== p.name ? p.tradingName : '',
    a.line1,
    a.line2,
    [a.postcode, a.city].filter(Boolean).join(' '),
    a.region,
    a.country ? countryName(a.country) : '',
    withIds && p.vatId ? `${t(lang, 'vat')} ${p.vatId}` : '',
    withIds && p.legalId ? `${t(lang, 'regNo')} ${p.legalId}` : '',
  ].filter(Boolean);
}

export async function renderPdf(inv: Invoice, xml: string | null, opts: PdfOptions): Promise<Uint8Array> {
  const { lang } = opts;
  const accent = rgb(...(opts.accent ?? [0.15, 0.32, 0.86]));
  const doc = await PDFDocument.create({ updateMetadata: false });
  doc.registerFontkit(fontkit);
  const reg = await doc.embedFont(opts.fonts.regular, { subset: true });
  const bold = await doc.embedFont(opts.fonts.bold, { subset: true });
  const tot = totals(inv);
  const cur = inv.currency;
  const m = (x: number) => money(x, cur, lang);
  const title = docTitle(lang, inv.typeCode);
  const W = A4[0];

  // Table geometry
  const col = { desc: M, qty: W - M - 250, price: W - M - 150, vat: W - M - 78, amount: W - M };
  const tableHead = (w: Writer) => {
    w.ensure(30);
    const y = w.y;
    w.text(t(lang, 'item'), col.desc, y, 8, bold, MUTED);
    w.right(t(lang, 'qty'), col.qty + 40, y, 8, bold, MUTED);
    w.right(t(lang, 'unitPrice'), col.price + 46, y, 8, bold, MUTED);
    w.right(t(lang, 'vatPct'), col.vat + 26, y, 8, bold, MUTED);
    w.right(t(lang, 'amount'), col.amount, y, 8, bold, MUTED);
    w.hr(y - 6);
    w.y = y - 20;
  };

  let inTable = false;
  const w = new Writer(doc, reg, bold, (wr) => {
    if (wr.pages.length > 1) {
      wr.text(`${inv.seller.name}  ·  ${title} ${inv.number}`, M, wr.y, 8, reg, MUTED);
      wr.y -= 24;
      if (inTable) tableHead(wr);
    }
  });
  w.newPage();

  // Header band
  w.page.drawRectangle({ x: 0, y: A4[1] - 6, width: W, height: 6, color: accent });
  w.text(inv.seller.name || '—', M, w.y - 4, 15, bold);
  w.right(title.toUpperCase(), W - M, w.y - 4, 15, bold, accent);
  w.y -= 26;
  const meta: [string, string][] = [
    [t(lang, 'number'), inv.number],
    [t(lang, 'date'), date(inv.issueDate, lang)],
    [t(lang, 'due'), date(inv.dueDate, lang)],
    [t(lang, 'delivery'), date(inv.deliveryDate, lang)],
    [t(lang, 'period'), inv.periodStart || inv.periodEnd ? `${date(inv.periodStart, lang)} – ${date(inv.periodEnd, lang)}` : ''],
    [t(lang, 'buyerRef'), inv.buyerReference],
    [t(lang, 'orderRef'), inv.orderReference],
    [t(lang, 'contractRef'), inv.contractReference],
    [t(lang, 'projectRef'), inv.projectReference],
    [t(lang, 'precedingInvoice'), [inv.precedingInvoice, date(inv.precedingInvoiceDate, lang)].filter(Boolean).join(', ')],
  ].filter(([, v]) => v) as [string, string][];

  // Seller block (left, small) and meta (right)
  const top = w.y;
  const sellerLines = partyLines(inv.seller, lang, false).slice(1);
  const contact = [inv.seller.contactName, inv.seller.contactPhone, inv.seller.contactEmail].filter(Boolean).join(' · ');
  let y = top;
  for (const l of sellerLines) {
    w.text(l, M, y, 8.5, reg, MUTED);
    y -= 11.5;
  }
  if (contact) {
    for (const l of w.wrap(contact, 250, 8.5)) {
      w.text(l, M, y, 8.5, reg, MUTED);
      y -= 11.5;
    }
  }
  let my = top;
  for (const [k, v] of meta) {
    w.right(k, W - M - 128, my, 8.5, reg, MUTED);
    for (const l of w.wrap(v, 120, 8.5, bold)) {
      w.text(l, W - M - 120, my, 8.5, bold);
      my -= 11.5;
    }
  }
  w.y = Math.min(y, my) - 18;

  // Parties
  const blocks: [string, string[]][] = [[t(lang, 'to'), partyLines(inv.buyer, lang, true)]];
  if (inv.deliverTo.name || inv.deliverTo.address.country) {
    const d = inv.deliverTo;
    blocks.push([
      t(lang, 'deliverTo'),
      [d.name, d.address.line1, d.address.line2, [d.address.postcode, d.address.city].filter(Boolean).join(' '), d.address.country ? countryName(d.address.country) : ''].filter(Boolean),
    ]);
  }
  blocks.push([t(lang, 'from'), partyLines(inv.seller, lang, true).filter((l) => l.startsWith(t(lang, 'vat')) || l.startsWith(t(lang, 'regNo')))]);
  if (inv.seller.taxNumber) blocks[blocks.length - 1]![1].push(`${t(lang, 'taxNo')} ${inv.seller.taxNumber}`);
  const bw = (W - 2 * M - 20 * (blocks.length - 1)) / blocks.length;
  let by = w.y;
  blocks.forEach(([h, lines], i) => {
    if (!lines.length) return;
    const x = M + i * (bw + 20);
    let yy = w.y;
    w.text(h.toUpperCase(), x, yy, 7.5, bold, accent);
    yy -= 13;
    lines.forEach((l, j) => {
      for (const part of w.wrap(l, bw, 9.5, j === 0 ? bold : reg)) {
        w.text(part, x, yy, 9.5, j === 0 ? bold : reg);
        yy -= 12.5;
      }
    });
    by = Math.min(by, yy);
  });
  w.y = by - 16;

  // Lines
  inTable = true;
  tableHead(w);
  for (const l of inv.lines) {
    const descW = col.qty - col.desc - 8;
    const nameLines = w.wrap(l.name || '—', descW, 9.5, reg);
    const extra = [l.description, l.sellerItemId ? `# ${l.sellerItemId}` : '', l.note, l.allowance ? `−${m(l.allowance)} ${l.allowanceReason || t(lang, 'discount')}` : '']
      .filter(Boolean)
      .flatMap((s) => w.wrap(s, descW, 8));
    const h = nameLines.length * 12.5 + extra.length * 10.5 + 8;
    w.ensure(h);
    let yy = w.y;
    const unit = unitName(l.unit, lang);
    w.right(`${qty(l.quantity, lang)} ${unit}`, col.qty + 40, yy, 9.5);
    w.right(m(l.price), col.price + 46, yy, 9.5);
    w.right(l.vatCategory === 'S' || l.vatRate ? `${qty(l.vatRate, lang)}%` : l.vatCategory, col.vat + 26, yy, 9.5);
    w.right(m(lineNet(l)), col.amount, yy, 9.5, bold);
    for (const nl of nameLines) {
      w.text(nl, col.desc, yy, 9.5);
      yy -= 12.5;
    }
    for (const el of extra) {
      w.text(el, col.desc, yy + 1.5, 8, reg, MUTED);
      yy -= 10.5;
    }
    w.hr(yy + 5);
    w.y = yy - 7;
  }
  inTable = false;
  w.y -= 6;

  // Totals
  const rows: [string, string, boolean?][] = [[t(lang, 'subtotal'), m(tot.lineTotal)]];
  for (const a of inv.allowancesCharges)
    rows.push([`${a.charge ? t(lang, 'charge') : t(lang, 'allowance')}${a.reason ? `: ${a.reason}` : ''}`, `${a.charge ? '' : '−'}${m(a.amount)}`]);
  if (inv.allowancesCharges.length) rows.push([t(lang, 'netTotal'), m(tot.taxExclusive)]);
  for (const g of tot.groups) {
    const cat = VAT_CATEGORIES.find((c) => c.code === g.category);
    const rateTxt = g.category === 'S' || g.rate ? `${qty(g.rate, lang)}%` : `(${cat?.label ?? g.category})`;
    rows.push([t(lang, 'vatOn', { rate: rateTxt, base: m(g.taxable) }), m(g.tax)]);
  }
  rows.push([t(lang, 'total'), m(tot.taxInclusive), true]);
  if (tot.prepaid) {
    rows.push([t(lang, 'prepaid'), `−${m(tot.prepaid)}`]);
    rows.push([t(lang, 'amountDue'), m(tot.payable), true]);
  }
  w.ensure(rows.length * 15 + 20);
  const tx = W - M - 250;
  for (const [k, v, strong] of rows) {
    if (strong) {
      w.page.drawRectangle({ x: tx - 8, y: w.y - 5, width: W - M - tx + 8, height: 18, color: rgb(0.95, 0.96, 0.99) });
    }
    const kl = w.wrap(k, 160, 9, strong ? bold : reg);
    w.text(kl[0] ?? '', tx, w.y, 9, strong ? bold : reg, strong ? INK : MUTED);
    w.right(v, W - M, w.y, strong ? 10.5 : 9, strong ? bold : reg);
    w.y -= strong ? 20 : 15;
  }

  // VAT notes (exemptions)
  const notes = tot.groups.filter((g) => g.exemptionReason || g.exemptionCode).map((g) => `${g.exemptionReason}${g.exemptionCode ? ` (${g.exemptionCode})` : ''}`);
  const section = (heading: string, lines: string[], width = W - 2 * M) => {
    const wrapped = lines.flatMap((l) => w.wrap(l, width, 9));
    if (!wrapped.length) return;
    w.ensure(Math.min(wrapped.length, 4) * 12 + 22);
    w.y -= 6;
    w.text(heading.toUpperCase(), M, w.y, 7.5, bold, accent);
    w.y -= 13;
    for (const l of wrapped) {
      w.ensure(12);
      w.text(l, M, w.y, 9);
      w.y -= 12;
    }
    w.y -= 4;
  };
  section(t(lang, 'exemption'), notes);

  // Payment
  const p = inv.payment;
  const debit = ['59', '49'].includes(p.means);
  const pay = [
    p.means ? `${label(PAYMENT_MEANS, p.means)}${inv.dueDate ? ` · ${t(lang, 'due')} ${date(inv.dueDate, lang)}` : ''}` : '',
    !debit && p.iban ? `${t(lang, 'iban')} ${p.iban.replace(/\s+/g, '').replace(/(.{4})/g, '$1 ').trim()}${p.bic ? `   ${t(lang, 'bic')} ${p.bic}` : ''}` : '',
    !debit && p.accountName ? `${t(lang, 'accountHolder')} ${p.accountName}` : '',
    debit && p.mandateRef ? `${t(lang, 'mandate')} ${p.mandateRef}${p.creditorId ? `   ${t(lang, 'creditorId')} ${p.creditorId}` : ''}` : '',
    debit && p.debitedAccount ? `${t(lang, 'debitFrom')} ${p.debitedAccount}` : '',
    p.reference ? `${t(lang, 'reference')} ${p.reference}` : '',
    p.terms,
  ].filter(Boolean);
  const epc = epcPayload(inv);
  if (epc && pay.length) {
    const qr = qrMatrix(epc);
    const size = 84;
    w.ensure(size + 30);
    const cell = size / qr.length;
    const x0 = W - M - size;
    const top = w.y - 6;
    qr.forEach((row, r) =>
      row.forEach((on, c) => {
        if (on) w.page.drawRectangle({ x: x0 + c * cell, y: top - (r + 1) * cell, width: cell + 0.05, height: cell + 0.05, color: INK });
      }),
    );
    const cap = t(lang, 'scanToPay');
    w.right(cap, W - M, top - size - 10, 7.5, reg, MUTED);
    const before = w.y;
    section(t(lang, 'payment'), pay, W - 2 * M - size - 20);
    w.y = Math.min(w.y, before - size - 22);
  } else section(t(lang, 'payment'), pay);
  section(t(lang, 'notes'), inv.notes ? [inv.notes] : []);

  // Footers on every page
  const foot = [inv.seller.name, inv.seller.legalInfo, inv.seller.vatId ? `${t(lang, 'vat')} ${inv.seller.vatId}` : ''].filter(Boolean).join(' · ');
  const embedded = xml ? t(lang, 'embedded', { format: opts.level === 'XRECHNUNG' ? 'XRechnung' : 'Factur-X / ZUGFeRD' }) : '';
  w.pages.forEach((pg, i) => {
    w.page = pg;
    w.hr(M + 14);
    const fl = w.wrap(foot, W - 2 * M - 80, 7.5);
    w.text(fl[0] ?? '', M, M + 2, 7.5, reg, MUTED);
    if (embedded) w.text(embedded, M, M - 9, 6.5, reg, MUTED);
    w.right(`${t(lang, 'page')} ${i + 1} ${t(lang, 'of')} ${w.pages.length}`, W - M, M + 2, 7.5, reg, MUTED);
  });

  // ---- Metadata, PDF/A-3 and Factur-X plumbing ----
  const now = opts.now ?? new Date();
  const docTitleText = `${title} ${inv.number}`.trim();
  const producer = 'Billingua (pdf-lib)';
  doc.setTitle(docTitleText, { showInWindowTitleBar: true });
  doc.setAuthor(inv.seller.name || 'Billingua');
  doc.setCreator('Billingua');
  doc.setProducer(producer);
  doc.setCreationDate(now);
  doc.setModificationDate(now);
  doc.setLanguage(lang);
  const iso = stamps(now).iso;
  const ctx = doc.context;
  const meta2 = ctx.stream(xmp(docTitleText, inv.seller.name || 'Billingua', producer, iso, opts.level ?? 'EN 16931'), {
    Type: 'Metadata',
    Subtype: 'XML',
  });
  doc.catalog.set(PDFName.of('Metadata'), ctx.register(meta2));

  const icc = ctx.flateStream(srgbIcc(), { N: 3 });
  const intent = ctx.obj({
    Type: 'OutputIntent',
    S: 'GTS_PDFA1',
    OutputConditionIdentifier: PDFString.of('sRGB IEC61966-2.1'),
    Info: PDFString.of('sRGB IEC61966-2.1'),
    DestOutputProfile: ctx.register(icc),
  });
  doc.catalog.set(PDFName.of('OutputIntents'), ctx.obj([ctx.register(intent)]));

  if (xml) {
    await doc.attach(new TextEncoder().encode(xml), 'factur-x.xml', {
      mimeType: 'text/xml',
      description: 'Factur-X/ZUGFeRD invoice',
      creationDate: now,
      modificationDate: now,
      afRelationship: AFRelationship.Alternative,
    });
  }

  // File identifier (required by PDF/A).
  const idBytes = new Uint8Array(16);
  crypto.getRandomValues(idBytes);
  const hex = PDFHexString.of([...idBytes].map((b) => b.toString(16).padStart(2, '0')).join(''));
  ctx.trailerInfo.ID = ctx.obj([hex, hex]);

  return doc.save({ useObjectStreams: false });
}
