/**
 * App-screen translations. Strings are written in English in the code, wrapped in T() (or N() for counts),
 * and looked up in a per-language dictionary keyed by the English text. A missing entry falls back to English.
 * Every key in the sources must exist in every dictionary: tests/i18n.test.ts checks that.
 *
 * M() only marks a string for translation where it is defined (code lists, samples); the screen that shows it calls T().
 */

export type UiLang = 'en' | 'de' | 'fr' | 'es' | 'it' | 'nl' | 'pl' | 'pt';

export const UI_LANGS: { code: UiLang; name: string }[] = [
  { code: 'en', name: 'English' },
  { code: 'de', name: 'Deutsch' },
  { code: 'fr', name: 'Français' },
  { code: 'es', name: 'Español' },
  { code: 'it', name: 'Italiano' },
  { code: 'nl', name: 'Nederlands' },
  { code: 'pl', name: 'Polski' },
  { code: 'pt', name: 'Português' },
];

export type Plural = { one?: string; two?: string; few?: string; many?: string; other: string };
export type Dict = Record<string, string | Plural>;
type Vars = Record<string, string | number>;

const KEY = 'billingua.ui.v1';
let lang: UiLang = 'en';
let dict: Dict = {};

const fill = (s: string, v?: Vars) => (v ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in v ? String(v[k]) : m)) : s);

/** Translate an English UI string. Placeholders look like {name}. */
export function T(en: string, vars?: Vars): string {
  const d = dict[en];
  return fill(typeof d === 'string' ? d : d?.other ?? en, vars);
}

/** Translate a counted string. `other` is the key; {n} is filled with the count. */
export function N(n: number, one: string, other: string, vars?: Vars): string {
  const d = dict[other];
  const all = { n, ...vars };
  if (d && typeof d === 'object') {
    const cat = new Intl.PluralRules(lang).select(n) as keyof Plural;
    return fill(d[cat] ?? d.other, all);
  }
  if (typeof d === 'string') return fill(d, all);
  return fill(n === 1 ? one : other, all);
}

/** Marks a string for translation without translating it (it is translated where it is shown). */
export const M = (en: string): string => en;

export const uiLang = (): UiLang => lang;

const loaders = import.meta.glob<{ default: Dict }>('./locales/*.json');

export function guessUiLang(): UiLang {
  const saved = (typeof localStorage !== 'undefined' && localStorage.getItem(KEY)) as UiLang | null;
  if (saved && UI_LANGS.some((l) => l.code === saved)) return saved;
  const prefs = typeof navigator !== 'undefined' ? navigator.languages ?? [navigator.language] : [];
  for (const p of prefs) {
    const code = p.slice(0, 2).toLowerCase() as UiLang;
    if (UI_LANGS.some((l) => l.code === code)) return code;
  }
  return 'en';
}

/** Loads a language's dictionary and makes it current. */
export async function setUiLang(l: UiLang, remember = false): Promise<void> {
  const load = loaders[`./locales/${l}.json`];
  dict = l === 'en' || !load ? {} : (await load()).default;
  lang = l;
  if (remember) localStorage.setItem(KEY, l);
  if (typeof document !== 'undefined') document.documentElement.lang = l;
}

/** For tests: use a dictionary directly. */
export function useDict(l: UiLang, d: Dict) {
  lang = l;
  dict = d;
}

/** Country names in the UI language, from the browser's own data. */
export function countryLabel(code: string, fallback: string): string {
  try {
    return new Intl.DisplayNames([lang], { type: 'region' }).of(code) ?? fallback;
  } catch {
    return fallback;
  }
}
