/** Local persistence: the current draft, the user's own details, and the invoice library (IndexedDB). Nothing is ever sent anywhere. */
import type { FormatId } from './core/formats';
import type { Lang } from './core/labels';
import { clone, emptyInvoice, normalize, type Invoice, type Party, type Payment } from './core/model';

export interface Draft {
  invoice: Invoice;
  format: FormatId;
  lang: Lang;
  /** Library entry this draft was opened from, if any. */
  entryId?: string;
}

export interface Profile {
  seller: Party;
  payment: Payment;
  lang?: Lang;
  format?: FormatId;
}

export interface Entry {
  id: string;
  savedAt: string;
  number: string;
  buyer: string;
  issueDate: string;
  total: number;
  currency: string;
  format: FormatId;
  lang: Lang;
  invoice: Invoice;
  origin: 'created' | 'opened';
  fileName?: string;
}

const DRAFT = 'billingua.draft.v1';
const PROFILE = 'billingua.profile.v1';

function readJson<T>(k: string): T | null {
  try {
    const s = localStorage.getItem(k);
    return s ? (JSON.parse(s) as T) : null;
  } catch {
    return null;
  }
}
function writeJson(k: string, v: unknown) {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {
    /* storage full or disabled: the app still works for this session */
  }
}

export function loadDraft(): Draft | null {
  const d = readJson<Draft>(DRAFT);
  return d ? { ...d, invoice: normalize(d.invoice) } : null;
}
export const saveDraft = (d: Draft) => writeJson(DRAFT, d);

export const loadProfile = (): Profile | null => readJson<Profile>(PROFILE);
export const saveProfile = (p: Profile) => writeJson(PROFILE, p);

/** A new invoice pre-filled with the user's remembered details. */
export function freshInvoice(profile: Profile | null): Invoice {
  const inv = emptyInvoice();
  if (profile) {
    inv.seller = clone(profile.seller);
    inv.payment = { ...clone(profile.payment), reference: '' };
  }
  return inv;
}

/* ---------- IndexedDB library ---------- */

const DB = 'billingua';
const STORE = 'invoices';

function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' });
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db();
  return new Promise((resolve, reject) => {
    const t = d.transaction(STORE, mode);
    const req = fn(t.objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function listEntries(): Promise<Entry[]> {
  try {
    const all = await tx<Entry[]>('readonly', (s) => s.getAll() as IDBRequest<Entry[]>);
    return all.map((e) => ({ ...e, invoice: normalize(e.invoice) })).sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  } catch {
    return [];
  }
}
export const putEntry = (e: Entry) => tx('readwrite', (s) => s.put(e));
export const deleteEntry = (id: string) => tx('readwrite', (s) => s.delete(id));

export const newId = (): string => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

/** Suggest the next invoice number from the most recent one: "INV-0041" -> "INV-0042". */
export function nextNumber(entries: Entry[]): string {
  const year = new Date().getFullYear();
  const last = entries.find((e) => e.origin === 'created' && e.number)?.number;
  if (!last) return `${year}-001`;
  const m = /^(.*?)(\d+)(\D*)$/.exec(last);
  if (!m) return `${last}-2`;
  const [, pre, digits, post] = m as unknown as [string, string, string, string];
  const n = String(Number(digits) + 1).padStart(digits.length, '0');
  return `${pre}${n}${post}`;
}
