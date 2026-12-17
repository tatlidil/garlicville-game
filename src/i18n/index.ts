// Current language: UI strings, document direction and fonts. Each language is its own chunk, loaded on demand.

import { en, type StringKey, type Strings } from './en.ts';
import { langInfo, type Lang } from './langs.ts';

const loaders = import.meta.glob<{ default: Strings }>(['./*.ts', '!./index.ts', '!./langs.ts']);

let strings: Strings = en;
let current: Lang = 'en';

export const lang = () => current;

export async function setLang(id: Lang) {
  strings = (await loaders[`./${id}.ts`]()).default;
  current = id;
  const info = langInfo(id);
  const root = document.documentElement;
  root.lang = info.bcp;
  root.dir = info.rtl ? 'rtl' : 'ltr';
  root.dataset.lang = id;
}

/** Translated string with {placeholders} filled in. Callers insert the result as text, never as HTML. */
export function t(key: StringKey, vars?: Record<string, string | number>): string {
  let s = strings[key] ?? en[key];
  // In Arabic, names (often Latin) are bidi-isolated so they keep their own direction inside the sentence.
  const iso = (v: string | number) => (typeof v === 'string' && langInfo(current).rtl ? `\u2068${v}\u2069` : fmt(v));
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? iso(vars[k]) : m));
  return s;
}

/** Numbers in the language's own digits. */
export const fmt = (v: string | number) => (typeof v === 'number' ? new Intl.NumberFormat(langInfo(current).bcp).format(v) : v);

/** A list of names joined the way the language joins lists ("A, B and C"). */
export const list = (items: string[]) => new Intl.ListFormat(langInfo(current).bcp, { type: 'conjunction' }).format(items);

/** Language names for the picker, each in its own script. */
export async function langNames(): Promise<Record<Lang, string>> {
  const out = {} as Record<Lang, string>;
  await Promise.all(
    Object.entries(loaders).map(async ([path, load]) => {
      out[path.slice(2, -3) as Lang] = (await load()).default.langName;
    }),
  );
  return out;
}
