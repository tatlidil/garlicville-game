// The 11 languages. `id` is the file name in src/i18n and src/words; `bcp` is the BCP-47 tag for Intl and <html lang>.

export const LANGS = [
  { id: 'en', bcp: 'en', rtl: false },
  { id: 'zh', bcp: 'zh-Hans', rtl: false },
  { id: 'hi', bcp: 'hi', rtl: false },
  { id: 'es', bcp: 'es', rtl: false },
  { id: 'ar', bcp: 'ar', rtl: true },
  { id: 'fr', bcp: 'fr', rtl: false },
  { id: 'bn', bcp: 'bn', rtl: false },
  { id: 'pt', bcp: 'pt', rtl: false },
  { id: 'ru', bcp: 'ru', rtl: false },
  { id: 'id', bcp: 'id', rtl: false },
  { id: 'tr', bcp: 'tr', rtl: false },
] as const;

export type Lang = (typeof LANGS)[number]['id'];

export const langInfo = (id: Lang) => LANGS.find((l) => l.id === id)!;

/** Best match for the device's preferred languages; English if none of ours. */
export function detectLang(prefs: readonly string[] = navigator.languages ?? [navigator.language]): Lang {
  for (const p of prefs) {
    const base = p.toLowerCase().split(/[-_]/)[0];
    if (base === 'in') return 'id'; // legacy Indonesian code
    const hit = LANGS.find((l) => l.id === base);
    if (hit) return hit.id;
  }
  return 'en';
}
