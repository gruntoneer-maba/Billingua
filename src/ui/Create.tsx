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
import { Area, Dialog, Field, getPath, Group, NumField, Select, setPath, toast } from './kit';
import { Paper } from './Paper';

const countryOpts = [{ value: '', label: 'Choose…' }, ...COUNTRIES.map((c) => ({ value: c.code, label: c.name }))];
const easOpts = [{ value: '', label: 'Choose…' }, ...EAS.map((e) => ({ value: e.code, label: `${e.label} (${e.code})` }))];
const VAT_RATES: Record<string, number[]> = {
  AT: [20, 13, 10], BE: [21, 12, 6], BG: [20, 9], CH: [8.1, 3.8, 2.6], CY: [19, 9, 5], CZ: [21, 12], DE: [19, 7], DK: [25], EE: [24, 13, 9], ES: [21, 10, 4],
  FI: [25.5, 14, 10], FR: [20, 10, 5.5, 2.1], GB: [20, 5], GR: [24, 13, 6], HR: [25, 13, 5], HU: [27, 18, 5], IE: [23, 13.5, 9], IT: [22, 10, 5, 4],
  LT: [21, 9, 5], LU: [17, 14, 8, 3], LV: [21, 12, 5], MT: [18, 7, 5], NL: [21, 9], NO: [25, 15, 12], PL: [23, 8, 5], PT: [23, 13, 6], RO: [21, 11],
  SE: [25, 12, 6], SI: [22, 9.5, 5], SK: [23, 19, 5], AU: [10], NZ: [15], SG: [9], AE: [5], SA: [15], MY: [8, 6], JP: [10, 8],
};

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
      toast(errors.length ? 'Downloaded (with problems) and saved to your library' : 'Downloaded and saved to your library');
    } catch (e) {
      toast(`Could not create the file: ${(e as Error).message}`);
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
    setDialog(null);
    setShowErrors(false);
  }

  function rememberMe() {
    saveProfile({ seller: clone(inv.seller), payment: { ...clone(inv.payment), reference: '' }, lang, format });
    toast('Your details will be pre-filled on new invoices (stored only on this device).');
  }

  const stamp = (
    <div class={`stamp ${errors.length ? 'bad' : 'ok'}`} role="status">
      <strong>{fmt.short}</strong>
      <span>{errors.length ? `${errors.length} ${errors.length === 1 ? 'thing' : 'things'} to fix` : 'Ready to send'}</span>
    </div>
  );

  return (
    <div class={`create pane-${pane}`}>
      <div class="toolbar">
        <div class="tb-left">
          <button class="btn ghost" onClick={() => newInvoice()}>
            New invoice
          </button>
          <button class="btn ghost" onClick={() => setDialog('samples')}>
            Try an example
          </button>
        </div>
        <div class="tb-right">
          {fmt.pdf ? (
            <>
              <button class="btn primary" disabled={busy} onClick={() => doExport('pdf')}>
                Download PDF e-invoice
              </button>
              <button class="btn" disabled={busy} onClick={() => doExport('xml')}>
                Download XML
              </button>
            </>
          ) : (
            <>
              <button class="btn primary" disabled={busy} onClick={() => doExport('xml')}>
                Download {fmt.short} XML
              </button>
              <button class="btn" disabled={busy} onClick={() => doExport('pdf')} title="A readable PDF for your records. The XML is the legal e-invoice.">
                PDF copy
              </button>
            </>
          )}
        </div>
      </div>
      <div class="panebar" role="tablist">
        <button role="tab" aria-selected={pane === 'edit'} class={pane === 'edit' ? 'on' : ''} onClick={() => setPane('edit')}>
          Edit {errors.length ? <span class="badge">{errors.length}</span> : null}
        </button>
        <button role="tab" aria-selected={pane === 'preview'} class={pane === 'preview' ? 'on' : ''} onClick={() => setPane('preview')}>
          Preview
        </button>
      </div>

      <div class="panes">
        <form class="editor" onSubmit={(e) => e.preventDefault()} autoComplete="off">
          <Group id="g-format" title="Format" summary={fmt.label}>
            <div class="fmts wide" role="radiogroup" aria-label="E-invoice format">
              {FORMAT_LIST.map((f) => (
                <label class={`fmt${f.id === format ? ' on' : ''}`}>
                  <input type="radio" name="format" checked={f.id === format} onChange={() => setDraft((d) => ({ ...d, format: f.id as FormatId }))} />
                  <span>
                    <strong>{f.label}</strong>
                    <small>{f.blurb}</small>
                    <small class="where">Used in: {f.where}</small>
                  </span>
                </label>
              ))}
            </div>
            <Select label="Language printed on the invoice" path="lang" value={lang} onChange={(_, v) => setDraft((d) => ({ ...d, lang: v as Lang }))} options={LANGS.map((l) => ({ value: l.code, label: l.name }))} />
          </Group>

          <Group id="g-details" title="Invoice details" summary={[inv.number, inv.issueDate].filter(Boolean).join(' · ')} badge={badge('g-details')} open>
            <Select label="Document type" path="typeCode" value={inv.typeCode} onChange={setS} options={TYPE_CODES.map((x) => ({ value: x.code, label: x.label }))} error={errFor('typeCode')} />
            <Field label="Invoice number" path="number" value={inv.number} onChange={setS} required={req('number')} error={errFor('number')} placeholder="e.g. 2026-042" />
            <Field label="Invoice date" type="date" path="issueDate" value={inv.issueDate} onChange={setS} error={errFor('issueDate')} />
            <Select label="Currency" path="currency" value={inv.currency} onChange={setS} options={CURRENCIES.map((c) => ({ value: c, label: c }))} error={errFor('currency')} />
            <Field
              label={format.startsWith('xrechnung') ? 'Buyer reference (Leitweg-ID)' : 'Buyer reference'}
              path="buyerReference"
              value={inv.buyerReference}
              onChange={setS}
              required={req('buyerReference')}
              error={errFor('buyerReference')}
              hint="The reference your customer asked you to quote, e.g. their cost centre or Leitweg-ID."
            />
            <Field label="Purchase order number" path="orderReference" value={inv.orderReference} onChange={setS} />
            {['381', '384'].includes(inv.typeCode) && (
              <>
                <Field label="Invoice being credited / corrected" path="precedingInvoice" value={inv.precedingInvoice} onChange={setS} error={errFor('precedingInvoice')} />
                <Field label="Its date" type="date" path="precedingInvoiceDate" value={inv.precedingInvoiceDate} onChange={setS} />
              </>
            )}
          </Group>

          <Group id="g-seller" title="Your business" summary={inv.seller.name} badge={badge('g-seller')}>
            <PartyFields who="seller" inv={inv} set={setS} errFor={errFor} req={req} />
            <div class="wide row-end">
              <button type="button" class="btn small" onClick={rememberMe}>
                Remember my details for next time
              </button>
            </div>
          </Group>

          <Group id="g-buyer" title="Customer" summary={inv.buyer.name} badge={badge('g-buyer')}>
            <PartyFields who="buyer" inv={inv} set={setS} errFor={errFor} req={req} />
          </Group>

          <Group id="g-items" title="Items" summary={`${inv.lines.length} line${inv.lines.length === 1 ? '' : 's'} · ${money(tot.taxInclusive, inv.currency || 'EUR', lang)}`} badge={badge('g-items')} open>
            <datalist id="rates">
              {rates.map((r) => (
                <option value={String(r)} />
              ))}
              <option value="0" />
            </datalist>
            {inv.lines.map((l, i) => (
              <fieldset class="line wide" key={i}>
                <legend>
                  Line {i + 1}
                  <span class="line-actions">
                    <button type="button" class="link" onClick={() => update((x) => ({ ...x, lines: [...x.lines.slice(0, i + 1), { ...clone(l), id: String(x.lines.length + 1) }, ...x.lines.slice(i + 1)] }))}>
                      Duplicate
                    </button>
                    {inv.lines.length > 1 && (
                      <button type="button" class="link danger" onClick={() => update((x) => syncExemptions({ ...x, lines: x.lines.filter((_, k) => k !== i).map((y, k) => ({ ...y, id: String(k + 1) })) }))}>
                        Remove
                      </button>
                    )}
                  </span>
                </legend>
                <Field label="What you sold" path={`lines.${i}.name`} value={l.name} onChange={setS} wide error={errFor(`lines.${i}.name`)} placeholder="e.g. Consulting, March" />
                <Field label="Details (optional)" path={`lines.${i}.description`} value={l.description} onChange={setS} wide />
                <NumField label="Quantity" path={`lines.${i}.quantity`} value={l.quantity} onChange={set} error={errFor(`lines.${i}.quantity`)} />
                <Select label="Unit" path={`lines.${i}.unit`} value={l.unit} onChange={setS} options={UNITS.map((u) => ({ value: u.code, label: u.label }))} error={errFor(`lines.${i}.unit`)} />
                <NumField label={`Unit price (${inv.currency}, excl. VAT)`} path={`lines.${i}.price`} value={l.price} onChange={set} error={errFor(`lines.${i}.price`)} />
                <Select label="VAT" path={`lines.${i}.vatCategory`} value={l.vatCategory} onChange={setS} options={VAT_CATEGORIES.map((c) => ({ value: c.code, label: c.label }))} />
                {!['Z', 'E', 'AE', 'K', 'G', 'O'].includes(l.vatCategory) && (
                  <NumField label="VAT rate %" path={`lines.${i}.vatRate`} value={l.vatRate} onChange={set} list="rates" error={errFor(`lines.${i}.vatRate`)} />
                )}
                <NumField label="Discount on this line (amount)" path={`lines.${i}.allowance`} value={l.allowance} onChange={set} blankZero />
                {l.allowance ? <Field label="Discount reason" path={`lines.${i}.allowanceReason`} value={l.allowanceReason} onChange={setS} /> : null}
              </fieldset>
            ))}
            <div class="wide">
              <button type="button" class="btn small" onClick={() => update((x) => ({ ...x, lines: [...x.lines, emptyLine(x.lines.length + 1, x.lines.at(-1)?.vatRate ?? rates[0] ?? 0, x.lines.at(-1)?.vatCategory ?? 'S')] }))}>
                + Add line
              </button>
            </div>
            {inv.exemptions.map((e, k) => (
              <fieldset class="line wide" data-field={`exemptions.${e.category}`}>
                <legend>Why no VAT ({VAT_CATEGORIES.find((c) => c.code === e.category)?.label})</legend>
                <Field label="Reason printed on the invoice" path={`exemptions.${k}.reason`} value={e.reason} onChange={setS} wide error={errFor(`exemptions.${e.category}`)} />
                <Field label="VATEX code (optional)" path={`exemptions.${k}.code`} value={e.code} onChange={setS} hint="e.g. VATEX-EU-IC for intra-EU supplies" />
              </fieldset>
            ))}
          </Group>

          <Group id="g-payment" title="Payment" summary={inv.dueDate ? `Due ${inv.dueDate}` : ''} badge={badge('g-payment')}>
            <Field label="Due date" type="date" path="dueDate" value={inv.dueDate} onChange={setS} error={errFor('dueDate')} />
            <Select label="Payment method" path="payment.means" value={inv.payment.means} onChange={setS} options={[{ value: '', label: 'Not stated' }, ...PAYMENT_MEANS.map((p) => ({ value: p.code, label: p.label }))]} error={errFor('payment.means')} />
            {!['59', '49'].includes(inv.payment.means) && (
              <>
                <Field label="IBAN" path="payment.iban" value={inv.payment.iban} onChange={setS} error={errFor('payment.iban')} required={req('payment.iban')} autoComplete="off" />
                <Field label="BIC" path="payment.bic" value={inv.payment.bic} onChange={setS} />
                <Field label="Account holder" path="payment.accountName" value={inv.payment.accountName} onChange={setS} />
              </>
            )}
            {['59', '49'].includes(inv.payment.means) && (
              <>
                <Field label="Mandate reference" path="payment.mandateRef" value={inv.payment.mandateRef} onChange={setS} error={errFor('payment.mandateRef')} />
                <Field label="Your creditor ID" path="payment.creditorId" value={inv.payment.creditorId} onChange={setS} error={errFor('payment.creditorId')} />
                <Field label="Customer IBAN to debit" path="payment.debitedAccount" value={inv.payment.debitedAccount} onChange={setS} error={errFor('payment.debitedAccount')} />
              </>
            )}
            <Field label="Payment reference" path="payment.reference" value={inv.payment.reference} onChange={setS} hint="What the customer should write on the transfer." />
            <Area label="Payment terms" path="payment.terms" value={inv.payment.terms} onChange={setS} rows={2} />
            <NumField label="Already paid (prepayment)" path="prepaid" value={inv.prepaid} onChange={set} blankZero />
          </Group>

          <Group id="g-more" title="More: delivery, discounts, notes" badge={badge('g-more')}>
            <Field label="Delivery date" type="date" path="deliveryDate" value={inv.deliveryDate} onChange={setS} error={errFor('deliveryDate')} />
            <Field label="Service period from" type="date" path="periodStart" value={inv.periodStart} onChange={setS} />
            <Field label="Service period to" type="date" path="periodEnd" value={inv.periodEnd} onChange={setS} error={errFor('periodEnd')} />
            <Field label="Deliver to (name)" path="deliverTo.name" value={inv.deliverTo.name} onChange={setS} />
            <Field label="Delivery street" path="deliverTo.address.line1" value={inv.deliverTo.address.line1} onChange={setS} />
            <Field label="Delivery postcode" path="deliverTo.address.postcode" value={inv.deliverTo.address.postcode} onChange={setS} error={errFor('deliverTo.address.postcode')} />
            <Field label="Delivery city" path="deliverTo.address.city" value={inv.deliverTo.address.city} onChange={setS} error={errFor('deliverTo.address.city')} />
            <Select label="Delivery country" path="deliverTo.address.country" value={inv.deliverTo.address.country} onChange={setS} options={countryOpts} error={errFor('deliverTo.address.country')} />
            <Field label="Contract reference" path="contractReference" value={inv.contractReference} onChange={setS} />
            <Field label="Project reference" path="projectReference" value={inv.projectReference} onChange={setS} />
            {inv.allowancesCharges.map((a, k) => (
              <fieldset class="line wide">
                <legend>
                  {a.charge ? 'Extra charge' : 'Discount'} on the whole invoice
                  <span class="line-actions">
                    <button type="button" class="link danger" onClick={() => update((x) => syncExemptions({ ...x, allowancesCharges: x.allowancesCharges.filter((_, j) => j !== k) }))}>
                      Remove
                    </button>
                  </span>
                </legend>
                <Field label="What for" path={`allowancesCharges.${k}.reason`} value={a.reason} onChange={setS} error={errFor(`allowancesCharges.${k}.reason`)} />
                <NumField label={`Amount (${inv.currency})`} path={`allowancesCharges.${k}.amount`} value={a.amount} onChange={set} error={errFor(`allowancesCharges.${k}.amount`)} />
                <Select label="VAT" path={`allowancesCharges.${k}.vatCategory`} value={a.vatCategory} onChange={setS} options={VAT_CATEGORIES.map((c) => ({ value: c.code, label: c.label }))} />
                {!['Z', 'E', 'AE', 'K', 'G', 'O'].includes(a.vatCategory) && <NumField label="VAT rate %" path={`allowancesCharges.${k}.vatRate`} value={a.vatRate} onChange={set} list="rates" error={errFor(`allowancesCharges.${k}.vatRate`)} />}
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
                        { charge: kind === 'charge', amount: 0, reason: kind === 'charge' ? 'Shipping' : 'Discount', reasonCode: kind === 'charge' ? '' : '95', vatCategory: x.lines[0]?.vatCategory ?? 'S', vatRate: x.lines[0]?.vatRate ?? 0 },
                      ],
                    }))
                  }
                >
                  + Add {kind === 'charge' ? 'extra charge' : 'discount'}
                </button>
              ))}
            </div>
            <Area label="Notes printed on the invoice" path="notes" value={inv.notes} onChange={setS} />
          </Group>
        </form>

        <aside class="preview">
          <Paper inv={inv} lang={lang} stamp={stamp} />
          <section class="checks" aria-live="polite">
            <h3>{errors.length ? `${errors.length} ${errors.length === 1 ? 'thing' : 'things'} to fix for ${fmt.short}` : `Passes the ${fmt.short} rules`}</h3>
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
              <p class="muted small">Checked against the EN 16931 rules{format === 'peppol' ? ' and Peppol BIS 3.0' : format.startsWith('xrechnung') ? ' and XRechnung 3.0' : ''}, on your device.</p>
            )}
          </section>
        </aside>
      </div>

      <Dialog open={dialog === 'blocked'} onClose={() => setDialog(null)} title={`This invoice isn't ready for ${fmt.short} yet`}>
        <p>
          {errors.length} {errors.length === 1 ? 'thing' : 'things'} would make the {fmt.short} file fail the official checks, so your customer's system may reject it:
        </p>
        <ul class="small">
          {errors.slice(0, 5).map((e) => (
            <li>{e.message}</li>
          ))}
          {errors.length > 5 && <li>…and {errors.length - 5} more</li>}
        </ul>
        <div class="dlg-actions">
          <button class="btn primary" onClick={showFixes}>
            Show what to fix
          </button>
          <button
            class="btn ghost"
            onClick={() => {
              setDialog(null);
              if (pending) void doExport(pending, true);
            }}
          >
            Download anyway
          </button>
        </div>
      </Dialog>

      <Dialog open={dialog === 'new'} onClose={() => setDialog(null)} title="Start a new invoice?">
        <p>This invoice hasn't been downloaded or saved yet.</p>
        <div class="dlg-actions">
          <button class="btn" onClick={() => setDialog(null)}>
            Keep editing
          </button>
          <button class="btn ghost danger" onClick={() => newInvoice(true)}>
            Discard it
          </button>
        </div>
      </Dialog>

      <Dialog open={dialog === 'samples'} onClose={() => setDialog(null)} title="Try an example">
        <p class="small muted">Loads a filled-in invoice so you can see how each format works. Your current draft is replaced.</p>
        <div class="samples">
          {SAMPLES.map((s) => (
            <button class="sample" onClick={() => loadSample(s.id)}>
              <strong>{s.title}</strong>
              <small>{s.blurb}</small>
            </button>
          ))}
        </div>
        <div class="dlg-actions">
          <button class="btn ghost" onClick={() => setDialog(null)}>
            Cancel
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
      {F('name', who === 'seller' ? 'Legal name' : 'Customer name', { wide: true })}
      {F('address.line1', 'Street and number', { wide: true })}
      {F('address.postcode', 'Postcode')}
      {F('address.city', 'City')}
      <Select label="Country" path={f('address.country')} value={p.address.country} onChange={set} options={countryOpts} error={errFor(f('address.country'))} />
      {F('vatId', 'VAT number', { placeholder: 'e.g. DE123456789' })}
      {who === 'seller' && F('taxNumber', 'Tax number (if no VAT number)')}
      {F('legalId', 'Company registration number')}
      {F('contactName', 'Contact person')}
      {F('contactPhone', 'Phone', { type: 'tel' })}
      {F('contactEmail', 'Email', { type: 'email' })}
      <Select label="Electronic address type" path={f('endpoint.scheme')} value={p.endpoint.scheme} onChange={set} options={easOpts} error={errFor(f('endpoint.scheme'))} hint="For Peppol: how the network finds you." />
      {F('endpoint.id', 'Electronic address (Peppol ID)', { hint: 'e.g. your VAT number or GLN, matching the type.' })}
      {who === 'seller' && F('legalInfo', 'Legal notice (capital, register court…)', { wide: true })}
    </>
  );
}
