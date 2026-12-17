import { useEffect, useMemo, useState } from 'preact/hooks';
import { totals } from '../core/calc';
import { COUNTRIES, CURRENCIES, DEFAULT_EXEMPTION, EAS, PAYMENT_MEANS, TYPE_CODES, UNITS, VAT_CATEGORIES } from '../core/codes';
import { FORMAT_LIST, FORMATS, type FormatId } from '../core/formats';
import { LANGS, langFor, money, type Lang } from '../core/labels';
import { clone, emptyLine, type Invoice, type VatCategory } from '../core/model';
import { check, type Issue } from '../core/rules';
import { SAMPLES } from '../core/samples';
import { downloadPdf, downloadXml } from '../export';
import { freshInvoice, listEntries, loadDraft, loadProfile, newId, nextNumber, putEntry, saveDraft, saveProfile, type Draft } from '../state';
import { countryLabel, N, T } from '../i18n';
import { Area, Dialog, Field, getPath, Group, NumField, Select, setPath, toast } from './kit';
import { Paper } from './Paper';

const countryOpts = () => [
  { value: '', label: T('Choose…') },
  ...COUNTRIES.map((c) => ({ value: c.code, label: countryLabel(c.code, c.name) })).sort((a, b) => a.label.localeCompare(b.label)),
];
const easOpts = () => [{ value: '', label: T('Choose…') }, ...EAS.map((e) => ({ value: e.code, label: `${T(e.label)} (${e.code})` }))];
const VAT_RATES: Record<string, number[]> = {
  AT: [20, 13, 10], BE: [21, 12, 6], BG: [20, 9], CH: [8.1, 3.8, 2.6], CY: [19, 9, 5], CZ: [21, 12], DE: [19, 7], DK: [25], EE: [24, 13, 9], ES: [21, 10, 4],
  FI: [25.5, 14, 10], FR: [20, 10, 5.5, 2.1], GB: [20, 5], GR: [24, 13, 6], HR: [25, 13, 5], HU: [27, 18, 5], IE: [23, 13.5, 9], IT: [22, 10, 5, 4],
  LT: [21, 9, 5], LU: [17, 14, 8, 3], LV: [21, 12, 5], MT: [18, 7, 5], NL: [21, 9], NO: [25, 15, 12], PL: [23, 8, 5], PT: [23, 13, 6], RO: [21, 11],
  SE: [25, 12, 6], SI: [22, 9.5, 5], SK: [23, 19, 5], AU: [10], NZ: [15], SG: [9], AE: [5], SA: [15], MY: [8, 6], JP: [10, 8],
};

const FIELD_NAMES = (): Record<string, string> => ({
  number: T('invoice number'),
  issueDate: T('invoice date'),
  'seller.name': T('your business name'),
  'seller.vatId': T('your VAT number'),
  'buyer.name': T('customer name'),
  totals: T('totals'),
  'payment.iban': T('IBAN'),
});

export function groupOf(field: string): string {
  if (field.startsWith('seller.')) return 'g-seller';
  if (field.startsWith('buyer.')) return 'g-buyer';
  if (field.startsWith('lines') || field.startsWith('exemptions')) return 'g-items';
  if (field.startsWith('payment.') || field === 'dueDate' || field === 'prepaid') return 'g-payment';
  if (/^(deliverTo|deliveryDate|period|allowancesCharges|precedingInvoice|notes|contractReference|projectReference|attachments)/.test(field)) return 'g-more';
  return 'g-details';
}

export function focusField(field: string) {
  const g = document.getElementById(groupOf(field)) as HTMLDetailsElement | null;
  if (g) g.open = true;
  requestAnimationFrame(() => {
    const el =
      (document.querySelector(`[data-field="${CSS.escape(field)}"]`) as HTMLElement | null) ??
      (document.querySelector(`[data-field^="${CSS.escape(field)}."]`) as HTMLElement | null) ??
      g;
    el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    if (el && 'focus' in el) (el as HTMLInputElement).focus({ preventScroll: true });
  });
}

function initialDraft(): Draft {
  const d = loadDraft();
  if (d) return d;
  const profile = loadProfile();
  const inv = freshInvoice(profile);
  return { invoice: inv, format: profile?.format ?? 'facturx', lang: profile?.lang ?? langFor(inv.seller.address.country) };
}

const isBlankInvoice = (inv: Invoice) => !inv.number && !inv.buyer.name && inv.lines.every((l) => !l.name && !l.price);

export function Create() {
  const [draft, setDraft] = useState<Draft>(initialDraft);
  const [showErrors, setShowErrors] = useState(false);
  const [pane, setPane] = useState<'edit' | 'preview'>('edit');
  const [dialog, setDialog] = useState<null | 'blocked' | 'new' | 'samples'>(null);
  const [pending, setPending] = useState<null | 'pdf' | 'xml'>(null);
  const [busy, setBusy] = useState(false);
  const [imported, setImported] = useState<{ file: string; missing: string[]; totalsMatch: boolean; total: number | null; currency: string } | null>(() => {
    try {
      return JSON.parse(sessionStorage.getItem('billingua.imported') ?? 'null');
    } catch {
      return null;
    }
  });
  const dismissImport = () => {
    sessionStorage.removeItem('billingua.imported');
    setImported(null);
  };
  const { invoice: inv, format, lang } = draft;
  const fmt = FORMATS[format];

  useEffect(() => saveDraft(draft), [draft]);

  const issues = useMemo(() => check(inv, format), [inv, format]);
  const errors = issues.filter((i) => i.level === 'error');
  const byField = useMemo(() => {
    const m = new Map<string, Issue>();
    for (const i of errors) if (!m.has(i.field)) m.set(i.field, i);
    return m;
  }, [errors]);
  const errFor = (path: string) => (showErrors ? byField.get(path)?.message : undefined);
  const badge = (g: string) => errors.filter((i) => groupOf(i.field) === g).length;
  const tot = totals(inv);

  const update = (fn: (i: Invoice) => Invoice) => setDraft((d) => ({ ...d, invoice: fn(d.invoice) }));
  const set = (path: string, v: unknown) =>
    update((i) => {
      let next = syncExemptions(setPath(i, path, v));
      // Picking your country fills in its standard VAT rate on lines that have none yet.
      const std = path === 'seller.address.country' ? VAT_RATES[String(v)]?.[0] : undefined;
      if (std) next = { ...next, lines: next.lines.map((l) => (l.vatCategory === 'S' && !l.vatRate ? { ...l, vatRate: std } : l)) };
      return next;
    });
  const setS = (path: string, v: string) => set(path, v);

  function syncExemptions(i: Invoice): Invoice {
    const cats = new Set<VatCategory>([...i.lines.map((l) => l.vatCategory), ...i.allowancesCharges.map((a) => a.vatCategory)]);
    const needed = [...cats].filter((c) => VAT_CATEGORIES.find((v) => v.code === c)?.needsReason);
    const kept = i.exemptions.filter((e) => cats.has(e.category));
    for (const c of needed) if (!kept.some((e) => e.category === c)) kept.push({ category: c, reason: DEFAULT_EXEMPTION[c]?.reason ?? '', code: DEFAULT_EXEMPTION[c]?.code ?? '' });
    return kept.length === i.exemptions.length && kept.every((e, k) => e === i.exemptions[k]) ? i : { ...i, exemptions: kept };
  }

  const rates = VAT_RATES[inv.seller.address.country] ?? [];
  const req = (path: string) => byField.has(path);

  async function doExport(kind: 'pdf' | 'xml', force = false) {
    if (errors.length && !force) {
      setPending(kind);
      setDialog('blocked');
      return;
    }
    setBusy(true);
    try {
      if (kind === 'pdf') await downloadPdf(inv, format, lang);
      else downloadXml(inv, format);
      const id = draft.entryId ?? newId();
      await putEntry({
        id,
        savedAt: new Date().toISOString(),
        number: inv.number,
        buyer: inv.buyer.name,
        issueDate: inv.issueDate,
        total: tot.payable,
        currency: inv.currency,
        format,
        lang,
        invoice: clone(inv),
        origin: 'created',
      });
      if (!draft.entryId) setDraft((d) => ({ ...d, entryId: id }));
      toast(errors.length ? T('Downloaded (with problems) and saved to your library') : T('Downloaded and saved to your library'));
    } catch (e) {
      toast(T('Could not create the file: {error}', { error: (e as Error).message }));
    } finally {
      setBusy(false);
    }
  }

  function showFixes() {
    setDialog(null);
    setShowErrors(true);
    setPane('edit');
    if (errors[0]) focusField(errors[0].field);
  }

  async function newInvoice(force = false) {
    if (!force && !isBlankInvoice(inv) && !draft.entryId) {
      setDialog('new');
      return;
    }
    setDialog(null);
    dismissImport();
    const profile = loadProfile();
    const fresh = freshInvoice(profile);
    fresh.number = nextNumber(await listEntries());
    setDraft({ invoice: fresh, format: profile?.format ?? format, lang: profile?.lang ?? langFor(fresh.seller.address.country) });
    setShowErrors(false);
  }

  function loadSample(id: string) {
    const s = SAMPLES.find((x) => x.id === id);
    if (!s) return;
    const i = s.make();
    setDraft({ invoice: i, format: s.format, lang: langFor(i.seller.address.country) });
    dismissImport();
    setDialog(null);
    setShowErrors(false);
  }

  function rememberMe() {
    saveProfile({ seller: clone(inv.seller), payment: { ...clone(inv.payment), reference: '' }, lang, format });
    toast(T('Your details will be pre-filled on new invoices (stored only on this device).'));
  }

  const stamp = (
    <div class={`stamp ${errors.length ? 'bad' : 'ok'}`} role="status">
      <strong>{fmt.short}</strong>
      <span>{errors.length ? N(errors.length, '{n} thing to fix', '{n} things to fix') : T('Ready to send')}</span>
    </div>
  );

  return (
    <div class={`create pane-${pane}`}>
      <div class="toolbar">
        <div class="tb-left">
          <button class="btn ghost" onClick={() => newInvoice()}>
            {T('New invoice')}
          </button>
          <button class="btn ghost" onClick={() => setDialog('samples')}>
            {T('Try an example')}
          </button>
        </div>
        <div class="tb-right">
          {fmt.pdf ? (
            <>
              <button class="btn primary" disabled={busy} onClick={() => doExport('pdf')}>
                {T('Download PDF e-invoice')}
              </button>
              <button class="btn" disabled={busy} onClick={() => doExport('xml')}>
                {T('Download XML')}
              </button>
            </>
          ) : (
            <>
              <button class="btn primary" disabled={busy} onClick={() => doExport('xml')}>
                {T('Download {format} XML', { format: fmt.short })}
              </button>
              <button class="btn" disabled={busy} onClick={() => doExport('pdf')} title={T('A readable PDF for your records. The XML is the legal e-invoice.')}>
                {T('PDF copy')}
              </button>
            </>
          )}
        </div>
      </div>
      {imported && (
        <div class="import-note" role="status">
          <div>
            <strong>{T('Filled in from “{file}”. Check every field before you send it.', { file: imported.file })}</strong>
            <span>
              {imported.total === null
                ? T('No total was found on the PDF: check the items and amounts.')
                : imported.totalsMatch
                  ? T('The amounts add up to the total printed on the PDF ({total}).', { total: money(imported.total, imported.currency, lang) })
                  : T('The amounts do not add up to the total printed on the PDF ({total}) yet: check the items.', { total: money(imported.total, imported.currency, lang) })}
            </span>
            {imported.missing.length > 0 && <span>{T('Not found on the PDF: {fields}.', { fields: imported.missing.map((f) => FIELD_NAMES()[f] ?? f).join(', ') })}</span>}
          </div>
          <button class="btn small ghost" onClick={dismissImport}>
            {T('Got it')}
          </button>
        </div>
      )}
      <div class="panebar" role="tablist">
        <button role="tab" aria-selected={pane === 'edit'} class={pane === 'edit' ? 'on' : ''} onClick={() => setPane('edit')}>
          {T('Edit')} {errors.length ? <span class="badge">{errors.length}</span> : null}
        </button>
        <button role="tab" aria-selected={pane === 'preview'} class={pane === 'preview' ? 'on' : ''} onClick={() => setPane('preview')}>
          {T('Preview')}
        </button>
      </div>

      <div class="panes">
        <form class="editor" onSubmit={(e) => e.preventDefault()} autoComplete="off">
          <Group id="g-format" title={T('Format')} summary={fmt.label}>
            <div class="fmts wide" role="radiogroup" aria-label={T('E-invoice format')}>
              {FORMAT_LIST.map((f) => (
                <label class={`fmt${f.id === format ? ' on' : ''}`}>
                  <input type="radio" name="format" checked={f.id === format} onChange={() => setDraft((d) => ({ ...d, format: f.id as FormatId }))} />
                  <span>
                    <strong>{f.label}</strong>
                    <small>{T(f.blurb)}</small>
                    <small class="where">{T('Used in: {where}', { where: T(f.where) })}</small>
                  </span>
                </label>
              ))}
            </div>
            <Select label={T('Language printed on the invoice')} path="lang" value={lang} onChange={(_, v) => setDraft((d) => ({ ...d, lang: v as Lang }))} options={LANGS.map((l) => ({ value: l.code, label: l.name }))} />
          </Group>

          <Group id="g-details" title={T('Invoice details')} summary={[inv.number, inv.issueDate].filter(Boolean).join(' · ')} badge={badge('g-details')} open>
            <Select label={T('Document type')} path="typeCode" value={inv.typeCode} onChange={setS} options={TYPE_CODES.map((x) => ({ value: x.code, label: T(x.label) }))} error={errFor('typeCode')} />
            <Field label={T('Invoice number')} path="number" value={inv.number} onChange={setS} required={req('number')} error={errFor('number')} placeholder={T('e.g. 2026-042')} />
            <Field label={T('Invoice date')} type="date" path="issueDate" value={inv.issueDate} onChange={setS} error={errFor('issueDate')} />
            <Select label={T('Currency')} path="currency" value={inv.currency} onChange={setS} options={CURRENCIES.map((c) => ({ value: c, label: c }))} error={errFor('currency')} />
            <Field
              label={format.startsWith('xrechnung') ? T('Buyer reference (Leitweg-ID)') : T('Buyer reference')}
              path="buyerReference"
              value={inv.buyerReference}
              onChange={setS}
              required={req('buyerReference')}
              error={errFor('buyerReference')}
              hint={T('The reference your customer asked you to quote, e.g. their cost centre or Leitweg-ID.')}
            />
            <Field label={T('Purchase order number')} path="orderReference" value={inv.orderReference} onChange={setS} />
            {['381', '384'].includes(inv.typeCode) && (
              <>
                <Field label={T('Invoice being credited / corrected')} path="precedingInvoice" value={inv.precedingInvoice} onChange={setS} error={errFor('precedingInvoice')} />
                <Field label={T('Its date')} type="date" path="precedingInvoiceDate" value={inv.precedingInvoiceDate} onChange={setS} />
              </>
            )}
          </Group>

          <Group id="g-seller" title={T('Your business')} summary={inv.seller.name} badge={badge('g-seller')}>
            <PartyFields who="seller" inv={inv} set={setS} errFor={errFor} req={req} />
            <div class="wide row-end">
              <button type="button" class="btn small" onClick={rememberMe}>
                {T('Remember my details for next time')}
              </button>
            </div>
          </Group>

          <Group id="g-buyer" title={T('Customer')} summary={inv.buyer.name} badge={badge('g-buyer')}>
            <PartyFields who="buyer" inv={inv} set={setS} errFor={errFor} req={req} />
          </Group>

          <Group id="g-items" title={T('Items')} summary={`${N(inv.lines.length, '{n} line', '{n} lines')} · ${money(tot.taxInclusive, inv.currency || 'EUR', lang)}`} badge={badge('g-items')} open>
            <datalist id="rates">
              {rates.map((r) => (
                <option value={String(r)} />
              ))}
              <option value="0" />
            </datalist>
            {inv.lines.map((l, i) => (
              <fieldset class="line wide" key={i}>
                <legend>
                  {T('Line {n}', { n: i + 1 })}
                  <span class="line-actions">
                    <button type="button" class="link" onClick={() => update((x) => ({ ...x, lines: [...x.lines.slice(0, i + 1), { ...clone(l), id: String(x.lines.length + 1) }, ...x.lines.slice(i + 1)] }))}>
                      {T('Duplicate')}
                    </button>
                    {inv.lines.length > 1 && (
                      <button type="button" class="link danger" onClick={() => update((x) => syncExemptions({ ...x, lines: x.lines.filter((_, k) => k !== i).map((y, k) => ({ ...y, id: String(k + 1) })) }))}>
                        {T('Remove')}
                      </button>
                    )}
                  </span>
                </legend>
                <Field label={T('What you sold')} path={`lines.${i}.name`} value={l.name} onChange={setS} wide error={errFor(`lines.${i}.name`)} placeholder={T('e.g. Consulting, March')} />
                <Field label={T('Details (optional)')} path={`lines.${i}.description`} value={l.description} onChange={setS} wide />
                <NumField label={T('Quantity')} path={`lines.${i}.quantity`} value={l.quantity} onChange={set} error={errFor(`lines.${i}.quantity`)} />
                <Select label={T('Unit')} path={`lines.${i}.unit`} value={l.unit} onChange={setS} options={UNITS.map((u) => ({ value: u.code, label: T(u.label) }))} error={errFor(`lines.${i}.unit`)} />
                <NumField label={T('Unit price ({currency}, excl. VAT)', { currency: inv.currency })} path={`lines.${i}.price`} value={l.price} onChange={set} error={errFor(`lines.${i}.price`)} />
                <Select label={T('VAT')} path={`lines.${i}.vatCategory`} value={l.vatCategory} onChange={setS} options={VAT_CATEGORIES.map((c) => ({ value: c.code, label: T(c.label) }))} />
                {!['Z', 'E', 'AE', 'K', 'G', 'O'].includes(l.vatCategory) && (
                  <NumField label={T('VAT rate %')} path={`lines.${i}.vatRate`} value={l.vatRate} onChange={set} list="rates" error={errFor(`lines.${i}.vatRate`)} />
                )}
                <NumField label={T('Discount on this line (amount)')} path={`lines.${i}.allowance`} value={l.allowance} onChange={set} blankZero />
                {l.allowance ? <Field label={T('Discount reason')} path={`lines.${i}.allowanceReason`} value={l.allowanceReason} onChange={setS} /> : null}
              </fieldset>
            ))}
            <div class="wide">
              <button type="button" class="btn small" onClick={() => update((x) => ({ ...x, lines: [...x.lines, emptyLine(x.lines.length + 1, x.lines.at(-1)?.vatRate ?? rates[0] ?? 0, x.lines.at(-1)?.vatCategory ?? 'S')] }))}>
                {T('+ Add line')}
              </button>
            </div>
            {inv.exemptions.map((e, k) => (
              <fieldset class="line wide" data-field={`exemptions.${e.category}`}>
                <legend>{T('Why no VAT ({category})', { category: T(VAT_CATEGORIES.find((c) => c.code === e.category)?.label ?? e.category) })}</legend>
                <Field label={T('Reason printed on the invoice')} path={`exemptions.${k}.reason`} value={e.reason} onChange={setS} wide error={errFor(`exemptions.${e.category}`)} />
                <Field label={T('VATEX code (optional)')} path={`exemptions.${k}.code`} value={e.code} onChange={setS} hint={T('e.g. VATEX-EU-IC for intra-EU supplies')} />
              </fieldset>
            ))}
          </Group>

          <Group id="g-payment" title={T('Payment')} summary={inv.dueDate ? T('Due {date}', { date: inv.dueDate }) : ''} badge={badge('g-payment')}>
            <Field label={T('Due date')} type="date" path="dueDate" value={inv.dueDate} onChange={setS} error={errFor('dueDate')} />
            <Select label={T('Payment method')} path="payment.means" value={inv.payment.means} onChange={setS} options={[{ value: '', label: T('Not stated') }, ...PAYMENT_MEANS.map((p) => ({ value: p.code, label: T(p.label) }))]} error={errFor('payment.means')} />
            {!['59', '49'].includes(inv.payment.means) && (
              <>
                <Field label={T('IBAN')} path="payment.iban" value={inv.payment.iban} onChange={setS} error={errFor('payment.iban')} required={req('payment.iban')} autoComplete="off" />
                <Field label={T('BIC')} path="payment.bic" value={inv.payment.bic} onChange={setS} />
                <Field label={T('Account holder')} path="payment.accountName" value={inv.payment.accountName} onChange={setS} />
              </>
            )}
            {['59', '49'].includes(inv.payment.means) && (
              <>
                <Field label={T('Mandate reference')} path="payment.mandateRef" value={inv.payment.mandateRef} onChange={setS} error={errFor('payment.mandateRef')} />
                <Field label={T('Your creditor ID')} path="payment.creditorId" value={inv.payment.creditorId} onChange={setS} error={errFor('payment.creditorId')} />
                <Field label={T('Customer IBAN to debit')} path="payment.debitedAccount" value={inv.payment.debitedAccount} onChange={setS} error={errFor('payment.debitedAccount')} />
              </>
            )}
            <Field label={T('Payment reference')} path="payment.reference" value={inv.payment.reference} onChange={setS} hint={T('What the customer should write on the transfer.')} />
            <Area label={T('Payment terms')} path="payment.terms" value={inv.payment.terms} onChange={setS} rows={2} />
            <NumField label={T('Already paid (prepayment)')} path="prepaid" value={inv.prepaid} onChange={set} blankZero />
          </Group>

          <Group id="g-more" title={T('More: delivery, discounts, notes')} badge={badge('g-more')}>
            <Field label={T('Delivery date')} type="date" path="deliveryDate" value={inv.deliveryDate} onChange={setS} error={errFor('deliveryDate')} />
            <Field label={T('Service period from')} type="date" path="periodStart" value={inv.periodStart} onChange={setS} />
            <Field label={T('Service period to')} type="date" path="periodEnd" value={inv.periodEnd} onChange={setS} error={errFor('periodEnd')} />
            <Field label={T('Deliver to (name)')} path="deliverTo.name" value={inv.deliverTo.name} onChange={setS} />
            <Field label={T('Delivery street')} path="deliverTo.address.line1" value={inv.deliverTo.address.line1} onChange={setS} />
            <Field label={T('Delivery postcode')} path="deliverTo.address.postcode" value={inv.deliverTo.address.postcode} onChange={setS} error={errFor('deliverTo.address.postcode')} />
            <Field label={T('Delivery city')} path="deliverTo.address.city" value={inv.deliverTo.address.city} onChange={setS} error={errFor('deliverTo.address.city')} />
            <Select label={T('Delivery country')} path="deliverTo.address.country" value={inv.deliverTo.address.country} onChange={setS} options={countryOpts()} error={errFor('deliverTo.address.country')} />
            <Field label={T('Contract reference')} path="contractReference" value={inv.contractReference} onChange={setS} />
            <Field label={T('Project reference')} path="projectReference" value={inv.projectReference} onChange={setS} />
            {inv.allowancesCharges.map((a, k) => (
              <fieldset class="line wide">
                <legend>
                  {a.charge ? T('Extra charge on the whole invoice') : T('Discount on the whole invoice')}
                  <span class="line-actions">
                    <button type="button" class="link danger" onClick={() => update((x) => syncExemptions({ ...x, allowancesCharges: x.allowancesCharges.filter((_, j) => j !== k) }))}>
                      {T('Remove')}
                    </button>
                  </span>
                </legend>
                <Field label={T('What for')} path={`allowancesCharges.${k}.reason`} value={a.reason} onChange={setS} error={errFor(`allowancesCharges.${k}.reason`)} />
                <NumField label={T('Amount ({currency})', { currency: inv.currency })} path={`allowancesCharges.${k}.amount`} value={a.amount} onChange={set} error={errFor(`allowancesCharges.${k}.amount`)} />
                <Select label={T('VAT')} path={`allowancesCharges.${k}.vatCategory`} value={a.vatCategory} onChange={setS} options={VAT_CATEGORIES.map((c) => ({ value: c.code, label: T(c.label) }))} />
                {!['Z', 'E', 'AE', 'K', 'G', 'O'].includes(a.vatCategory) && <NumField label={T('VAT rate %')} path={`allowancesCharges.${k}.vatRate`} value={a.vatRate} onChange={set} list="rates" error={errFor(`allowancesCharges.${k}.vatRate`)} />}
              </fieldset>
            ))}
            <div class="wide">
              {(['discount', 'charge'] as const).map((kind) => (
                <button
                  type="button"
                  class="btn small"
                  onClick={() =>
                    update((x) => ({
                      ...x,
                      allowancesCharges: [
                        ...x.allowancesCharges,
                        { charge: kind === 'charge', amount: 0, reason: kind === 'charge' ? T('Shipping') : T('Discount'), reasonCode: kind === 'charge' ? '' : '95', vatCategory: x.lines[0]?.vatCategory ?? 'S', vatRate: x.lines[0]?.vatRate ?? 0 },
                      ],
                    }))
                  }
                >
                  {kind === 'charge' ? T('+ Add extra charge') : T('+ Add discount')}
                </button>
              ))}
            </div>
            <Area label={T('Notes printed on the invoice')} path="notes" value={inv.notes} onChange={setS} />
          </Group>
        </form>

        <aside class="preview">
          <Paper inv={inv} lang={lang} stamp={stamp} />
          <section class="checks" aria-live="polite">
            <h3>{errors.length ? N(errors.length, '{n} thing to fix for {format}', '{n} things to fix for {format}', { format: fmt.short }) : T('Passes the {format} rules', { format: fmt.short })}</h3>
            {issues.length ? (
              <ul class="issues">
                {issues.map((i) => (
                  <li class={i.level}>
                    <button type="button" class="link" onClick={() => (setShowErrors(true), setPane('edit'), focusField(i.field))}>
                      {i.message}
                    </button>
                    <code>{i.id}</code>
                  </li>
                ))}
              </ul>
            ) : (
              <p class="muted small">{format === 'peppol'
                  ? T('Checked against the EN 16931 and Peppol BIS 3.0 rules, on your device.')
                  : format.startsWith('xrechnung')
                    ? T('Checked against the EN 16931 and XRechnung 3.0 rules, on your device.')
                    : format === 'ksef'
                      ? T('Checked against the KSeF FA(3) requirements, on your device.')
                      : format === 'fatturapa'
                        ? T('Checked against the FatturaPA and SDI requirements, on your device.')
                        : T('Checked against the EN 16931 rules, on your device.')}</p>
            )}
          </section>
        </aside>
      </div>

      <Dialog open={dialog === 'blocked'} onClose={() => setDialog(null)} title={T("This invoice isn't ready for {format} yet", { format: fmt.short })}>
        <p>
          {N(errors.length, "{n} thing would make the {format} file fail the official checks, so your customer's system may reject it:", "{n} things would make the {format} file fail the official checks, so your customer's system may reject it:", { format: fmt.short })}
        </p>
        <ul class="small">
          {errors.slice(0, 5).map((e) => (
            <li>{e.message}</li>
          ))}
          {errors.length > 5 && <li>{T('…and {n} more', { n: errors.length - 5 })}</li>}
        </ul>
        <div class="dlg-actions">
          <button class="btn primary" onClick={showFixes}>
            {T('Show what to fix')}
          </button>
          <button
            class="btn ghost"
            onClick={() => {
              setDialog(null);
              if (pending) void doExport(pending, true);
            }}
          >
            {T('Download anyway')}
          </button>
        </div>
      </Dialog>

      <Dialog open={dialog === 'new'} onClose={() => setDialog(null)} title={T('Start a new invoice?')}>
        <p>{T("This invoice hasn't been downloaded or saved yet.")}</p>
        <div class="dlg-actions">
          <button class="btn" onClick={() => setDialog(null)}>
            {T('Keep editing')}
          </button>
          <button class="btn ghost danger" onClick={() => newInvoice(true)}>
            {T('Discard it')}
          </button>
        </div>
      </Dialog>

      <Dialog open={dialog === 'samples'} onClose={() => setDialog(null)} title={T('Try an example')}>
        <p class="small muted">{T('Loads a filled-in invoice so you can see how each format works. Your current draft is replaced.')}</p>
        <div class="samples">
          {SAMPLES.map((s) => (
            <button class="sample" onClick={() => loadSample(s.id)}>
              <strong>{T(s.title)}</strong>
              <small>{T(s.blurb)}</small>
            </button>
          ))}
        </div>
        <div class="dlg-actions">
          <button class="btn ghost" onClick={() => setDialog(null)}>
            {T('Cancel')}
          </button>
        </div>
      </Dialog>
    </div>
  );
}

function PartyFields({
  who,
  inv,
  set,
  errFor,
  req,
}: {
  who: 'seller' | 'buyer';
  inv: Invoice;
  set: (path: string, v: string) => void;
  errFor: (p: string) => string | undefined;
  req: (p: string) => boolean;
}) {
  const p = inv[who];
  const f = (k: string) => `${who}.${k}`;
  const v = (k: string) => String(getPath(inv, f(k)) ?? '');
  const F = (k: string, label: string, extra: Partial<Parameters<typeof Field>[0]> = {}) => (
    <Field label={label} path={f(k)} value={v(k)} onChange={set} error={errFor(f(k))} required={req(f(k))} {...extra} />
  );
  return (
    <>
      {F('name', who === 'seller' ? T('Legal name') : T('Customer name'), { wide: true })}
      {F('address.line1', T('Street and number'), { wide: true })}
      {F('address.postcode', T('Postcode'))}
      {F('address.city', T('City'))}
      <Select label={T('Country')} path={f('address.country')} value={p.address.country} onChange={set} options={countryOpts()} error={errFor(f('address.country'))} />
      {F('vatId', T('VAT number'), { placeholder: T('e.g. DE123456789') })}
      {who === 'seller' && F('taxNumber', T('Tax number (if no VAT number)'))}
      {F('legalId', T('Company registration number'))}
      {F('contactName', T('Contact person'))}
      {F('contactPhone', T('Phone'), { type: 'tel' })}
      {F('contactEmail', T('Email'), { type: 'email' })}
      <Select label={T('Electronic address type')} path={f('endpoint.scheme')} value={p.endpoint.scheme} onChange={set} options={easOpts()} error={errFor(f('endpoint.scheme'))} hint={T('For Peppol: how the network finds you.')} />
      {F('endpoint.id', T('Electronic address (Peppol ID)'), { hint: T('e.g. your VAT number or GLN, matching the type.') })}
      {who === 'seller' && F('legalInfo', T('Legal notice (capital, register court…)'), { wide: true })}
    </>
  );
}
