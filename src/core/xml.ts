/** Minimal XML writing and reading helpers. Writing builds a tree and serialises it; empty elements are dropped. */
import { T } from '../i18n';

export interface XNode {
  name: string;
  attrs: Record<string, string>;
  children: (XNode | string)[];
}

export const esc = (s: string): string =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    // Remove characters that are not allowed in XML 1.0.
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '');

type Child = XNode | string | number | null | undefined | false | Child[];

/**
 * Create an element. Attributes with empty values are skipped. Children that are null/false/''
 * are skipped, and an element that ends up with no text and no child elements is dropped by
 * the serialiser unless `keep` is set (so optional business terms disappear when blank).
 */
export function el(name: string, attrs?: Record<string, string | number | undefined | null> | null, ...children: Child[]): XNode {
  const a: Record<string, string> = {};
  for (const [k, v] of Object.entries(attrs ?? {})) if (v !== undefined && v !== null && String(v) !== '') a[k] = String(v);
  const flat: (XNode | string)[] = [];
  const push = (c: Child) => {
    if (c === null || c === undefined || c === false) return;
    if (Array.isArray(c)) c.forEach(push);
    else if (typeof c === 'number') flat.push(String(c));
    else if (typeof c === 'string') {
      if (c.trim() !== '') flat.push(c.trim());
    } else flat.push(c);
  };
  children.forEach(push);
  return { name, attrs: a, children: flat };
}

const isEmpty = (n: XNode): boolean => n.children.every((c) => (typeof c === 'string' ? c === '' : isEmpty(c)));

function ser(n: XNode, depth: number, out: string[]): void {
  if (isEmpty(n)) return;
  const pad = '  '.repeat(depth);
  const attrs = Object.entries(n.attrs)
    .map(([k, v]) => ` ${k}="${esc(v)}"`)
    .join('');
  const text = n.children.every((c) => typeof c === 'string');
  if (text) {
    out.push(`${pad}<${n.name}${attrs}>${esc((n.children as string[]).join(''))}</${n.name}>`);
    return;
  }
  out.push(`${pad}<${n.name}${attrs}>`);
  for (const c of n.children) if (typeof c !== 'string') ser(c, depth + 1, out);
  out.push(`${pad}</${n.name}>`);
}

export function serialize(root: XNode): string {
  const out = ['<?xml version="1.0" encoding="UTF-8"?>'];
  ser(root, 0, out);
  return `${out.join('\n')}\n`;
}

/* ---------- reading ---------- */

export function parseXml(text: string): Document {
  const doc = new DOMParser().parseFromString(text.replace(/^\uFEFF/, ''), 'application/xml');
  const err = doc.getElementsByTagName('parsererror')[0];
  if (err || !doc.documentElement) throw new Error(T('This file is not well-formed XML') + (err?.textContent ? `: ${err.textContent.split('\n')[0]}` : ''));
  return doc;
}

const local = (n: Node): string => (n as Element).localName ?? n.nodeName.replace(/^.*:/, '');

export const kids = (e: Element | null | undefined, name?: string): Element[] => {
  if (!e) return [];
  const r: Element[] = [];
  for (let c = e.firstChild; c; c = c.nextSibling) if (c.nodeType === 1 && (!name || local(c) === name)) r.push(c as Element);
  return r;
};

/** Follow a '/'-separated path of local names; returns the first match. `[@a=v]` filters on an attribute, `[Child=v]` on a child's text. */
export function at(e: Element | null | undefined, path: string): Element | null {
  return all(e, path)[0] ?? null;
}

export function all(e: Element | null | undefined, path: string): Element[] {
  let cur: Element[] = e ? [e] : [];
  for (const step of path.split('/').filter(Boolean)) {
    const m = /^([\w-]+)(?:\[(@?)([\w-]+)=([^\]]*)\])?$/.exec(step);
    if (!m) throw new Error(`bad path step ${step}`);
    const [, name, isAttr, k, v] = m;
    const next: Element[] = [];
    for (const c of cur)
      for (const k2 of kids(c, name)) {
        if (k !== undefined) {
          const val = isAttr ? k2.getAttribute(k) ?? '' : text(at(k2, k));
          if (val !== v) continue;
        }
        next.push(k2);
      }
    cur = next;
  }
  return cur;
}

export const text = (e: Element | null | undefined): string => (e?.textContent ?? '').trim();
export const val = (e: Element | null | undefined, path: string): string => text(at(e, path));
export const attr = (e: Element | null | undefined, path: string, a: string): string => at(e, path)?.getAttribute(a)?.trim() ?? '';
export const numVal = (e: Element | null | undefined, path: string): number => {
  const v = val(e, path);
  const n = Number(v);
  return v === '' || Number.isNaN(n) ? 0 : n;
};
export { local as localName };

/** Pretty-print arbitrary XML for display (keeps text nodes, re-indents elements). */
export function pretty(xml: string): string {
  try {
    const doc = parseXml(xml);
    const out: string[] = [];
    const walk = (n: Element, d: number) => {
      const pad = '  '.repeat(d);
      const attrs = Array.from(n.attributes)
        .map((a) => ` ${a.name}="${esc(a.value)}"`)
        .join('');
      const ch = kids(n);
      const t = (n.textContent ?? '').trim();
      if (ch.length === 0) out.push(t ? `${pad}<${n.nodeName}${attrs}>${esc(t)}</${n.nodeName}>` : `${pad}<${n.nodeName}${attrs}/>`);
      else {
        out.push(`${pad}<${n.nodeName}${attrs}>`);
        ch.forEach((c) => walk(c, d + 1));
        out.push(`${pad}</${n.nodeName}>`);
      }
    };
    walk(doc.documentElement, 0);
    return out.join('\n');
  } catch {
    return xml;
  }
}
