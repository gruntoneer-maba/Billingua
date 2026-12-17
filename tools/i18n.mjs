// Collects the translatable strings in src/ (T('...'), M('...'), N(n, 'one', 'other')) and compares them with the dictionaries.
// Usage: node tools/i18n.mjs            -> summary per language
//        node tools/i18n.mjs missing de -> JSON list of keys missing in de.json
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const LIT = String.raw`'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"`;
const unq = (lit) => Function(`return ${lit}`)();

function files(dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : /\.(ts|tsx)$/.test(f) ? [p] : [];
  });
}

export function collectKeys() {
  const keys = new Map(); // key -> { plural, one }
  for (const f of files(join(root, 'src'))) {
    const s = readFileSync(f, 'utf8');
    for (const m of s.matchAll(new RegExp(String.raw`\b[TM]\(\s*(${LIT})`, 'g'))) if (!keys.has(unq(m[1]))) keys.set(unq(m[1]), { plural: false });
    for (const m of s.matchAll(new RegExp(String.raw`\bN\([^,()]+(?:\([^()]*\))?[^,()]*,\s*(${LIT}),\s*(${LIT})`, 'g'))) keys.set(unq(m[2]), { plural: true, one: unq(m[1]) });
  }
  return keys;
}

export const LANGS = ['de', 'fr', 'es', 'it', 'nl', 'pl', 'pt'];
export const loadDict = (l) => {
  try {
    return JSON.parse(readFileSync(join(root, 'src/i18n/locales', `${l}.json`), 'utf8'));
  } catch {
    return {};
  }
};
export const placeholders = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const keys = collectKeys();
  const [cmd, lang] = process.argv.slice(2);
  if (cmd === 'missing') {
    const d = loadDict(lang);
    console.log(JSON.stringify([...keys].filter(([k]) => !(k in d)).map(([k, v]) => (v.plural ? { key: k, one: v.one } : k)), null, 1));
  } else {
    console.log(`${keys.size} keys`);
    for (const l of LANGS) {
      const d = loadDict(l);
      const miss = [...keys.keys()].filter((k) => !(k in d)).length;
      const extra = Object.keys(d).filter((k) => !keys.has(k)).length;
      console.log(`${l}: ${miss} missing, ${extra} unused`);
    }
  }
}
