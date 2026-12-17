import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JS helper shared with the CLI
import * as tool from '../tools/i18n.mjs';

const { collectKeys, LANGS, loadDict } = tool as {
  collectKeys: () => Map<string, { plural: boolean; one?: string }>;
  LANGS: string[];
  loadDict: (l: string) => Record<string, string | Record<string, string>>;
};
const placeholders = (s: string): string[] => (tool.placeholders(s) as string).split(',').filter(Boolean);

const keys = collectKeys();

describe('app translations', () => {
  it('finds the strings in the source', () => {
    expect(keys.size).toBeGreaterThan(400);
  });
  for (const lang of LANGS) {
    it(`${lang} has every string with the same placeholders`, () => {
      const d = loadDict(lang);
      const missing = [...keys.keys()].filter((k) => !(k in d));
      expect(missing).toEqual([]);
      const bad: string[] = [];
      for (const [k, info] of keys) {
        const v = d[k];
        const forms = typeof v === 'string' ? [v] : Object.values(v ?? {});
        const want = placeholders(k);
        for (const f of forms) {
          const got = placeholders(f);
          // plural forms may leave out {n} (e.g. "one invoice")
          const need = info.plural ? want.filter((p) => p !== 'n') : want;
          if (got.some((p) => !want.includes(p)) || need.some((p) => !got.includes(p))) bad.push(`${k} -> ${f}`);
        }
        if (typeof v !== 'string' && !info.plural) bad.push(`${k} is not a plural`);
      }
      expect(bad).toEqual([]);
    });
  }
});
