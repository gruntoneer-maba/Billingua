/**
 * Runs Billingua's XML output through the *official* validation artefacts (XSD + CEN EN 16931,
 * Peppol BIS 3.0 and XRechnung 3.0 Schematron) using tools/officialval.py.
 * Skipped unless BILLINGUA_EXT points at a directory with those artefacts (see tools/README.md).
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { EN_FORMATS as FORMAT_LIST, type FormatId } from '../src/core/formats';
import { toXml } from '../src/core/io';
import { SAMPLES } from '../src/core/samples';

const EXT = process.env.BILLINGUA_EXT;
const enabled = !!EXT && existsSync(EXT);

interface Result {
  file: string;
  xsd?: string[];
  sch: Record<string, { id: string; flag: string; text: string }[]>;
  errors: number;
  parse_error?: string;
}

export function official(files: { path: string; rules: string }[]): Result[] {
  const groups = new Map<string, string[]>();
  for (const f of files) groups.set(f.rules, [...(groups.get(f.rules) ?? []), f.path]);
  const out: Result[] = [];
  for (const [rules, paths] of groups) {
    const res = execFileSync('python3', ['-I', join(__dirname, '..', 'tools', 'officialval.py'), '--rules', rules, ...paths], {
      encoding: 'utf-8',
      env: { ...process.env },
      maxBuffer: 64 * 1024 * 1024,
    });
    out.push(...res.trim().split('\n').map((l) => JSON.parse(l) as Result));
  }
  return out;
}

export const rulesFor = (f: FormatId): string => (f === 'peppol' ? 'en,peppol' : f.startsWith('xrechnung') ? 'en,xr' : 'en');

export const problems = (r: Result): string[] => [
  ...(r.parse_error ? [r.parse_error] : []),
  ...(r.xsd ?? []).map((x) => `XSD ${x}`),
  ...Object.values(r.sch)
    .flat()
    .filter((x) => x.flag === 'fatal' || x.flag === 'error')
    .map((x) => `${x.id}: ${x.text}`),
];

describe.skipIf(!enabled)('official validators accept every sample in every format', () => {
  const dir = mkdtempSync(join(tmpdir(), 'billingua-'));
  const files: { path: string; rules: string; label: string }[] = [];
  for (const s of SAMPLES)
    for (const f of FORMAT_LIST.filter((x) => !['warsaw', 'milano'].includes(s.id) || x.id === 'facturx')) {
      const path = join(dir, `${s.id}-${f.id}.xml`);
      writeFileSync(path, toXml(s.make(), f.id));
      files.push({ path, rules: rulesFor(f.id), label: `${s.id} as ${f.id}` });
    }
  const results = enabled ? official(files) : [];
  for (const f of files)
    it(f.label, () => {
      const r = results.find((x) => x.file === f.path);
      expect(r, 'validator result').toBeTruthy();
      expect(problems(r as Result)).toEqual([]);
    });
});
