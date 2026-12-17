import { useState } from 'preact/hooks';
import { totals } from '../core/calc';
import { FORMAT_LIST, FORMATS, type FormatId } from '../core/formats';
import { parseInvoiceXml, toXml, type Parsed } from '../core/io';
import { langFor, money } from '../core/labels';
import { clone } from '../core/model';
import { check, checkStatedTotals, type Issue } from '../core/rules';
import { SAMPLES } from '../core/samples';
import { pretty } from '../core/xml';
import { downloadPdf, downloadXml, makePdf, readFile } from '../export';
import { newId, putEntry, saveDraft } from '../state';
import { N, T } from '../i18n';
import { toast } from './kit';
import { Paper } from './Paper';

interface Opened {
  fileName: string;
  parsed: Parsed;
  fromPdf: boolean;
  issues: Issue[];
  ruleFormat: FormatId;
}

function analyse(fileName: string, parsed: Parsed, fromPdf: boolean): Opened {
  const ruleFormat: FormatId = parsed.format ?? (parsed.syntax === 'cii' ? 'facturx' : 'peppol');
  const issues: Issue[] = [
    ...checkStatedTotals(parsed.invoice, parsed.stated),
    ...check(parsed.invoice, ruleFormat),
    ...parsed.warnings.map((w) => ({ id: 'IMPORT', level: 'warning' as const, message: w, field: '' })),
  ];
  return { fileName, parsed, fromPdf, issues, ruleFormat };
}

export function Open({ go }: { go: (route: string) => void }) {
  const [doc, setDoc] = useState<Opened | null>(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<'view' | 'checks' | 'xml'>('view');
  const [drag, setDrag] = useState(false);
  const [target, setTarget] = useState<FormatId>('peppol');

  async function openFile(file: File) {
    setError('');
    try {
      const r = await readFile(file);
      if (r.kind === 'pdf') {
        const { extractFromPdf } = await import('../core/pdfread');
        const emb = await extractFromPdf(r.bytes as Uint8Array);
        if (!emb || !emb.xml) {
          setDoc(null);
          setError(
            emb?.all.length
              ? T('This PDF has attachments ({files}), but none is an e-invoice XML.', { files: emb.all.join(', ') })
              : T('This PDF has no e-invoice inside. It is a plain PDF, which does not count as an e-invoice under the new rules. You can type it into Billingua to create a proper one.'),
          );
          return;
        }
        const parsed = parseInvoiceXml(emb.xml);
        if (parsed.syntax === 'cii' && (parsed.format === 'facturx' || emb.conformance)) parsed.formatName = `Factur-X / ZUGFeRD${emb.conformance ? ` (${emb.conformance})` : ''}`;
        show(analyse(file.name, parsed, true));
      } else {
        show(analyse(file.name, parseInvoiceXml(r.text as string), false));
      }
    } catch (e) {
      setDoc(null);
      setError((e as Error).message);
    }
  }

  function show(o: Opened) {
    setDoc(o);
    setTab('view');
    setTarget(o.ruleFormat === 'peppol' ? 'facturx' : 'peppol');
  }

  async function openSample(id: string, fmt: FormatId) {
    const s = SAMPLES.find((x) => x.id === id)!;
    const inv = s.make();
    const xml = toXml(inv, fmt);
    if (FORMATS[fmt].pdf) {
      const pdf = await makePdf(inv, fmt, langFor(inv.seller.address.country), true);
      await openFile(new File([pdf as Uint8Array<ArrayBuffer>], `${inv.number}_factur-x.pdf`, { type: 'application/pdf' }));
    } else {
      await openFile(new File([xml], `${inv.number}.xml`, { type: 'application/xml' }));
    }
  }

  const errors = doc?.issues.filter((i) => i.level === 'error') ?? [];
  const inv = doc?.parsed.invoice;
  const lang = inv ? langFor(inv.seller.address.country) : 'en';

  async function save() {
    if (!doc || !inv) return;
    await putEntry({
      id: newId(),
      savedAt: new Date().toISOString(),
      number: inv.number,
      buyer: inv.buyer.name,
      issueDate: inv.issueDate,
      total: totals(inv).payable,
      currency: inv.currency,
      format: doc.ruleFormat,
      lang,
      invoice: clone(inv),
      origin: 'opened',
      fileName: doc.fileName,
    });
    toast(T('Saved to your library'));
  }

  function edit() {
    if (!doc || !inv) return;
    saveDraft({ invoice: clone(inv), format: doc.ruleFormat, lang });
    go('create');
  }

  async function convert() {
    if (!inv) return;
    if (FORMATS[target].pdf) await downloadPdf(inv, target, lang);
    else downloadXml(inv, target);
    const issues = check(inv, target).filter((i) => i.level === 'error');
    toast(
      issues.length
        ? N(issues.length, 'Converted. {n} thing is missing for {format}: open it in the editor to complete it.', 'Converted. {n} things are missing for {format}: open it in the editor to complete them.', { format: FORMATS[target].short })
        : T('Converted to {format}', { format: FORMATS[target].short }),
    );
  }

  return (
    <div class="open">
      {!doc && (
        <>
          <label
            class={`drop${drag ? ' over' : ''}`}
            onDragOver={(e) => (e.preventDefault(), setDrag(true))}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDrag(false);
              const f = e.dataTransfer?.files[0];
              if (f) void openFile(f);
            }}
          >
            <input type="file" accept=".xml,.pdf,application/xml,text/xml,application/pdf" onChange={(e) => {
              const f = (e.target as HTMLInputElement).files?.[0];
              if (f) void openFile(f);
              (e.target as HTMLInputElement).value = '';
            }} />
            <strong>{T('Drop an e-invoice here, or click to choose a file')}</strong>
            <span class="muted">{T('XRechnung, Peppol/UBL, Factur-X or ZUGFeRD (PDF or XML). It is read on your device and never uploaded.')}</span>
          </label>
          {error && (
            <p class="error-box" role="alert">
              {error}
            </p>
          )}
          <div class="try">
            <span class="muted small">{T('No file at hand? Open a sample:')}</span>
            <button class="btn small" onClick={() => openSample('authority', 'xrechnung-ubl')}>
              {T('German XRechnung')}
            </button>
            <button class="btn small" onClick={() => openSample('wholesale', 'peppol')}>
              {T('Belgian Peppol invoice')}
            </button>
            <button class="btn small" onClick={() => openSample('studio', 'facturx')}>
              {T('French Factur-X PDF')}
            </button>
          </div>
        </>
      )}

      {doc && inv && (
        <div class="doc">
          <header class="doc-hd">
            <div>
              <div class="muted small">{doc.fileName}</div>
              <h2>
                {inv.seller.name || T('Unknown seller')} → {inv.buyer.name || T('Unknown buyer')}
              </h2>
              <div class="small">
                <span class="pill">{doc.parsed.formatName}</span>
                {doc.fromPdf && <span class="pill">{T('inside a PDF')}</span>}
                <span class={`pill ${errors.length ? 'bad' : 'ok'}`}>{errors.length ? N(errors.length, '{n} problem', '{n} problems') : T('Valid')}</span>
                <span class="pill">{money(totals(inv).payable, inv.currency || 'EUR', lang)}</span>
              </div>
            </div>
            <div class="doc-actions">
              <button class="btn" onClick={edit}>
                {T('Edit a copy')}
              </button>
              <button class="btn" onClick={save}>
                {T('Save to library')}
              </button>
              <span class="convert">
                <select value={target} onChange={(e) => setTarget((e.target as HTMLSelectElement).value as FormatId)} aria-label={T('Convert to format')}>
                  {FORMAT_LIST.map((f) => (
                    <option value={f.id}>{f.label}</option>
                  ))}
                </select>
                <button class="btn primary" onClick={convert}>
                  {T('Convert')}
                </button>
              </span>
              <button class="btn ghost" onClick={() => (setDoc(null), setError(''))}>
                {T('Open another')}
              </button>
            </div>
          </header>
          <div class="doc-main">
            <div class="seg" role="tablist">
              <button role="tab" aria-selected={tab === 'view'} class={tab === 'view' ? 'on' : ''} onClick={() => setTab('view')}>
                {T('Invoice')}
              </button>
              <button role="tab" aria-selected={tab === 'checks'} class={tab === 'checks' ? 'on' : ''} onClick={() => setTab('checks')}>
                {T('Checks ({n})', { n: doc.issues.length })}
              </button>
              <button role="tab" aria-selected={tab === 'xml'} class={tab === 'xml' ? 'on' : ''} onClick={() => setTab('xml')}>
                XML
              </button>
            </div>
            {tab === 'view' && <Paper inv={inv} lang={lang} />}
            {tab === 'checks' && (
              <section class="checks">
                <p class="small muted">
                  {doc.ruleFormat === 'peppol'
                    ? T('Checked against EN 16931 and Peppol BIS 3.0, and the stated totals were recalculated from the lines.')
                    : doc.ruleFormat.startsWith('xrechnung')
                      ? T('Checked against EN 16931 and XRechnung 3.0, and the stated totals were recalculated from the lines.')
                      : T('Checked against EN 16931, and the stated totals were recalculated from the lines.')}
                </p>
                {doc.issues.length ? (
                  <ul class="issues">
                    {doc.issues.map((i) => (
                      <li class={i.level}>
                        <span>{i.message}</span>
                        <code>{i.id}</code>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>{T('No problems found.')}</p>
                )}
              </section>
            )}
            {tab === 'xml' && <pre class="xml">{pretty(doc.parsed.xml)}</pre>}
          </div>
        </div>
      )}
    </div>
  );
}
