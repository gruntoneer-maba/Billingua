import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { N, T } from '../i18n';

/* ---------- dotted-path helpers used by the editor and the rule "fix" links ---------- */

export function getPath(obj: unknown, path: string): unknown {
  return path.split('.').reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as Record<string, unknown>)[k] : undefined), obj);
}

export function setPath<T>(obj: T, path: string, value: unknown): T {
  const keys = path.split('.');
  const rec = (o: unknown, i: number): unknown => {
    const k = keys[i] as string;
    const base: Record<string, unknown> | unknown[] = Array.isArray(o) ? [...o] : { ...(o as Record<string, unknown>) };
    (base as Record<string, unknown>)[k] = i === keys.length - 1 ? value : rec((o as Record<string, unknown>)?.[k], i + 1);
    return base;
  };
  return rec(obj, 0) as T;
}

/* ---------- form controls ---------- */

interface FieldProps {
  label: string;
  path: string;
  value: string | number;
  onChange: (path: string, v: string) => void;
  type?: 'text' | 'date' | 'email' | 'tel' | 'number';
  placeholder?: string;
  hint?: string;
  wide?: boolean;
  required?: boolean;
  error?: string;
  step?: string;
  list?: string;
  inputMode?: 'none' | 'text' | 'decimal' | 'numeric' | 'tel' | 'search' | 'email' | 'url';
  autoComplete?: string;
}

export function Field(p: FieldProps) {
  return (
    <label class={`field${p.wide ? ' wide' : ''}${p.error ? ' bad' : ''}`}>
      <span class="lbl">
        {p.label}
        {p.required && <em class="req" aria-label={T('needed for this format')}>•</em>}
      </span>
      <input
        data-field={p.path}
        type={p.type === 'number' ? 'text' : p.type ?? 'text'}
        inputMode={p.type === 'number' ? 'decimal' : p.inputMode}
        value={p.value}
        placeholder={p.placeholder}
        list={p.list}
        autoComplete={p.autoComplete ?? 'off'}
        aria-invalid={p.error ? 'true' : undefined}
        onInput={(e) => p.onChange(p.path, (e.target as HTMLInputElement).value)}
      />
      {p.error ? <span class="err">{p.error}</span> : p.hint ? <span class="hint">{p.hint}</span> : null}
    </label>
  );
}

export function Area(p: Omit<FieldProps, 'type'> & { rows?: number }) {
  return (
    <label class={`field wide${p.error ? ' bad' : ''}`}>
      <span class="lbl">{p.label}</span>
      <textarea data-field={p.path} rows={p.rows ?? 3} value={String(p.value)} placeholder={p.placeholder} onInput={(e) => p.onChange(p.path, (e.target as HTMLTextAreaElement).value)} />
      {p.error ? <span class="err">{p.error}</span> : p.hint ? <span class="hint">{p.hint}</span> : null}
    </label>
  );
}

export function Select(p: {
  label: string;
  path: string;
  value: string;
  onChange: (path: string, v: string) => void;
  options: { value: string; label: string }[];
  wide?: boolean;
  error?: string;
  required?: boolean;
  hint?: string;
}) {
  const known = p.options.some((o) => o.value === p.value);
  return (
    <label class={`field${p.wide ? ' wide' : ''}${p.error ? ' bad' : ''}`}>
      <span class="lbl">
        {p.label}
        {p.required && <em class="req" aria-label={T('needed for this format')}>•</em>}
      </span>
      <select data-field={p.path} value={p.value} onChange={(e) => p.onChange(p.path, (e.target as HTMLSelectElement).value)}>
        {!known && <option value={p.value}>{p.value || '—'}</option>}
        {p.options.map((o) => (
          <option value={o.value}>{o.label}</option>
        ))}
      </select>
      {p.error ? <span class="err">{p.error}</span> : p.hint ? <span class="hint">{p.hint}</span> : null}
    </label>
  );
}

export function Group(p: { id: string; title: string; summary?: string; open?: boolean; badge?: number; children: ComponentChildren }) {
  return (
    <details id={p.id} class="group" open={p.open}>
      <summary>
        <span class="gt">{p.title}</span>
        {p.badge ? <span class="badge" title={N(p.badge, '{n} to fix', '{n} to fix')}>{p.badge}</span> : null}
        {p.summary && <span class="gs">{p.summary}</span>}
      </summary>
      <div class="grid">{p.children}</div>
    </details>
  );
}

/** A modal dialog using the native <dialog> element. */
export function Dialog(p: { open: boolean; onClose: () => void; title: string; children: ComponentChildren }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (p.open && !d.open) d.showModal();
    if (!p.open && d.open) d.close();
  }, [p.open]);
  return (
    <dialog ref={ref} onClose={p.onClose} onCancel={p.onClose} aria-labelledby="dlg-title">
      <h2 id="dlg-title">{p.title}</h2>
      {p.children}
    </dialog>
  );
}

export function toast(msg: string) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.setAttribute('role', 'status');
  el.textContent = msg;
  document.body.appendChild(el);
  setTimeout(() => el.classList.add('out'), 2600);
  setTimeout(() => el.remove(), 3200);
}

export const parseNum = (s: string): number => {
  const t = s.trim().replace(/\s/g, '');
  if (!t) return 0;
  // Accept both 1,234.56 and 1.234,56 and plain 12,5.
  const lastComma = t.lastIndexOf(',');
  const lastDot = t.lastIndexOf('.');
  let norm = t;
  if (lastComma > lastDot) norm = t.replace(/\./g, '').replace(',', '.');
  else norm = t.replace(/,/g, '');
  const n = Number(norm);
  return Number.isFinite(n) ? n : NaN;
};

/** A number input that keeps what the user typed (e.g. "12,") while storing a number in the model. */
export function NumField(p: Omit<FieldProps, 'value' | 'onChange' | 'type'> & { value: number; onChange: (path: string, v: number) => void; blankZero?: boolean }) {
  const shown = (v: number) => (p.blankZero && !v ? '' : String(v));
  const [text, setText] = useState(shown(p.value));
  const last = useRef(p.value);
  useEffect(() => {
    if (p.value !== last.current) {
      last.current = p.value;
      setText(shown(p.value));
    }
  }, [p.value]);
  const bad = text.trim() !== '' && Number.isNaN(parseNum(text));
  return (
    <Field
      {...p}
      type="number"
      value={text}
      error={p.error ?? (bad ? T('Not a number') : undefined)}
      onChange={(path, v) => {
        setText(v);
        const n = parseNum(v);
        if (!Number.isNaN(n)) {
          last.current = n;
          p.onChange(path, n);
        }
      }}
    />
  );
}

/** Renders a translated string with **bold** and *emphasis* markers. */
export function Rich({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g);
  return (
    <>
      {parts.map((x) => (x.startsWith('**') ? <strong>{x.slice(2, -2)}</strong> : x.startsWith('*') && x.length > 2 ? <em>{x.slice(1, -1)}</em> : x))}
    </>
  );
}
