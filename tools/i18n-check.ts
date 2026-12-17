// node tools/i18n-check.ts [lang…] → checks UI string files against en.ts: same keys, same {placeholders}, nothing
// empty or left in English, script sanity for non-Latin languages, and length warnings. Exit 1 on errors.
import { readdirSync } from 'node:fs';
import { en } from '../src/i18n/en.ts';

const ids = process.argv.slice(2).length ? process.argv.slice(2) : readdirSync('src/i18n').filter((f) => /^[a-z]{2}\.ts$/.test(f) && f !== 'en.ts').map((f) => f.slice(0, 2));
const NON_LATIN: Record<string, RegExp> = { zh: /\p{Script=Han}/u, hi: /\p{Script=Devanagari}/u, ar: /\p{Script=Arabic}/u, bn: /\p{Script=Bengali}/u, ru: /\p{Script=Cyrillic}/u };
const ALLOWED_LATIN = /Garlicville|[A-Z]\b|×/g;
const ph = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
let errors = 0;
for (const id of ids) {
  const s = (await import(`../src/i18n/${id}.ts`)).default as Record<string, string>;
  const err: string[] = [];
  const warn: string[] = [];
  for (const k of Object.keys(en)) {
    const v = s[k];
    const e = (en as Record<string, string>)[k];
    if (typeof v !== 'string' || !v.trim()) { err.push(`missing/empty: ${k}`); continue; }
    if (ph(v) !== ph(e)) err.push(`placeholders differ in ${k}: "${ph(v)}" vs "${ph(e)}"`);
    if (v === e && !['roleCount', 'langName', 'timerMinutes'].includes(k) && e.length > 3) warn.push(`same as English: ${k}`);
    if (NON_LATIN[id] && /[a-zA-Z]{3,}/.test(v.replace(/\{\w+\}/g, '').replace(ALLOWED_LATIN, ''))) warn.push(`Latin letters in ${k}: ${v}`);
    if (v.length > e.length * 2.2 && v.length > 30) warn.push(`long (${v.length} vs ${e.length}): ${k}`);
  }
  for (const k of Object.keys(s)) if (!(k in en)) err.push(`extra key: ${k}`);
  if (NON_LATIN[id] && !NON_LATIN[id].test(s.langName ?? '')) err.push('langName not in its own script');
  errors += err.length;
  console.log(`${id}: ${err.length ? 'FAIL' : 'OK'} (${err.length} errors, ${warn.length} warnings)`);
  for (const x of err) console.log('  ERROR ' + x);
  for (const x of warn) console.log('  warn  ' + x);
}
process.exit(errors ? 1 : 0);
