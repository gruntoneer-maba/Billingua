import { useEffect, useState } from 'preact/hooks';
import { FORMATS } from '../core/formats';
import { money } from '../core/labels';
import { normalize } from '../core/model';
import { download, downloadPdf, downloadXml } from '../export';
import { deleteEntry, listEntries, newId, putEntry, saveDraft, type Entry } from '../state';
import { Dialog, toast } from './kit';

export function Library({ go }: { go: (route: string) => void }) {
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [q, setQ] = useState('');
  const [confirm, setConfirm] = useState<Entry | null>(null);
  const refresh = () => listEntries().then(setEntries);
  useEffect(() => void refresh(), []);

  const shown = (entries ?? []).filter((e) => !q || `${e.number} ${e.buyer} ${e.invoice.seller.name}`.toLowerCase().includes(q.toLowerCase()));

  function open(e: Entry, copy: boolean) {
    const inv = normalize(e.invoice);
    if (copy) {
      inv.number = '';
      inv.issueDate = new Date().toISOString().slice(0, 10);
    }
    saveDraft({ invoice: inv, format: e.format, lang: e.lang, entryId: copy ? undefined : e.id });
    go('create');
  }

  async function importBackup(file: File) {
    try {
      const data = JSON.parse(await file.text()) as { billingua?: number; entries?: Entry[] };
      if (!Array.isArray(data.entries)) throw new Error('not a Billingua backup');
      for (const e of data.entries) await putEntry({ ...e, id: e.id || newId(), invoice: normalize(e.invoice) });
      toast(`Imported ${data.entries.length} invoices`);
      void refresh();
    } catch (e) {
      toast(`Could not import: ${(e as Error).message}`);
    }
  }

  return (
    <div class="library">
      <div class="toolbar">
        <input class="search" type="search" placeholder="Search by number or customer" value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} aria-label="Search invoices" />
        <div class="tb-right">
          <button class="btn small" disabled={!entries?.length} onClick={() => download(JSON.stringify({ billingua: 1, exportedAt: new Date().toISOString(), entries }, null, 1), `billingua-backup-${new Date().toISOString().slice(0, 10)}.json`, 'application/json')}>
            Back up
          </button>
          <label class="btn small">
            Restore
            <input type="file" accept="application/json,.json" hidden onChange={(e) => {
              const f = (e.target as HTMLInputElement).files?.[0];
              if (f) void importBackup(f);
            }} />
          </label>
        </div>
      </div>
      {entries && !entries.length && (
        <div class="empty">
          <h2>No invoices yet</h2>
          <p class="muted">Every invoice you download or open and save is kept here, on this device only. Clearing your browser data removes it, so use Back up now and then.</p>
          <button class="btn primary" onClick={() => go('create')}>
            Create an invoice
          </button>
        </div>
      )}
      <ul class="entries">
        {shown.map((e) => (
          <li class="entry">
            <button class="entry-main" onClick={() => open(e, false)}>
              <strong>{e.number || '(no number)'}</strong>
              <span>{e.buyer || '—'}</span>
              <span class="muted small">
                {e.issueDate} · {FORMATS[e.format]?.short ?? e.format}
                {e.origin === 'opened' ? ' · received' : ''}
              </span>
            </button>
            <span class="amt">{money(e.total, e.currency || 'EUR', e.lang)}</span>
            <span class="entry-actions">
              <button class="link" onClick={() => open(e, true)}>
                Duplicate
              </button>
              <button class="link" onClick={() => (FORMATS[e.format].pdf ? downloadPdf(normalize(e.invoice), e.format, e.lang) : downloadXml(normalize(e.invoice), e.format))}>
                Download
              </button>
              <button class="link danger" onClick={() => setConfirm(e)}>
                Delete
              </button>
            </span>
          </li>
        ))}
      </ul>
      <Dialog open={!!confirm} onClose={() => setConfirm(null)} title="Delete this invoice?">
        <p>
          {confirm?.number} for {confirm?.buyer} will be removed from this device. Files you already downloaded are not affected.
        </p>
        <div class="dlg-actions">
          <button class="btn" onClick={() => setConfirm(null)}>
            Keep it
          </button>
          <button
            class="btn danger"
            onClick={async () => {
              if (confirm) await deleteEntry(confirm.id);
              setConfirm(null);
              void refresh();
            }}
          >
            Delete
          </button>
        </div>
      </Dialog>
    </div>
  );
}
