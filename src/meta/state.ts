// Everything remembered between launches: settings, roster, setup choices, the game in progress, last game's
// vampires (for fair dealing). All of it stays on the device (Capacitor Preferences on iOS, localStorage on web).
// Loaded values are validated, because storage can hold anything (old versions, hand edits).

import { Store } from '../services/storage.ts';
import { LANGS, detectLang, type Lang } from '../i18n/langs.ts';
import { MAX_PLAYERS, OPTIONAL_ROLES, load, save, type GameState, type NarratorMode, type OptionalRole, type SavedGame, type VoteMode } from '../engine/index.ts';

export const K = {
  settings: 'gv.settings',
  players: 'gv.players',
  prefs: 'gv.prefs',
  game: 'gv.game',
  lastVamps: 'gv.lastVamps',
};
export const STORE_KEYS = Object.values(K);

export const MAX_NAME = 16;
export const TIMER_CHOICES = [0, 1, 2, 3, 5] as const;

export interface Settings {
  lang: Lang;
  sound: boolean;
  music: boolean;
  haptics: boolean;
}
export interface Player {
  name: string;
  look: number;
}
export interface Prefs {
  narrator: NarratorMode;
  vote: VoteMode;
  /** null = use the recommended count for the player number. */
  vampires: number | null;
  roles: OptionalRole[];
  timer: number;
}
/** The game in progress: the engine's saved game plus what only the UI needs. */
export interface Current {
  game: SavedGame;
  looks: number[];
  timer: number;
  /** Human narrator: the phone must go back to the narrator before the next screen (after a secret vote). */
  narratorPass?: boolean;
}

export const settings: Settings = { lang: 'en', sound: true, music: true, haptics: true };
export let players: Player[] = [];
export let prefs: Prefs = { narrator: 'phone', vote: 'open', vampires: null, roles: [], timer: 0 };
export let lastVamps: string[] = [];

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Trims, collapses whitespace, removes control/format characters and caps the length (in graphemes). */
export function cleanName(raw: string): string {
  const s = raw
    .normalize('NFC')
    .replace(/(?![\u200C\u200D])[\p{Cc}\p{Cf}\u2028\u2029]/gu, '') // keeps ZWJ/ZWNJ (emoji, Indic scripts)
    .replace(/\s+/g, ' ')
    .trim();
  const g = [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(s)].map((x) => x.segment);
  return g.slice(0, MAX_NAME).join('');
}

export const sameName = (a: string, b: string) =>
  a.toLowerCase() === b.toLowerCase() || a.toLocaleLowerCase('tr') === b.toLocaleLowerCase('tr');

export function loadState() {
  const s = Store.get<unknown>(K.settings, null);
  settings.lang = detectLang();
  if (isObj(s)) {
    if (LANGS.some((l) => l.id === s.lang)) settings.lang = s.lang as Lang;
    for (const b of ['sound', 'music', 'haptics'] as const) if (typeof s[b] === 'boolean') settings[b] = s[b];
  }

  const ps = Store.get<unknown>(K.players, []);
  players = [];
  if (Array.isArray(ps)) {
    for (const p of ps.slice(0, MAX_PLAYERS)) {
      if (!isObj(p) || typeof p.name !== 'string') continue;
      const name = cleanName(p.name);
      if (!name || players.some((q) => sameName(q.name, name))) continue;
      const look = typeof p.look === 'number' && p.look >= 0 && p.look < 12 ? Math.floor(p.look) : players.length % 12;
      players.push({ name, look });
    }
  }

  const pr = Store.get<unknown>(K.prefs, null);
  if (isObj(pr)) {
    if (pr.narrator === 'phone' || pr.narrator === 'human') prefs.narrator = pr.narrator;
    if (pr.vote === 'open' || pr.vote === 'secret') prefs.vote = pr.vote;
    if (typeof pr.vampires === 'number' && pr.vampires >= 1 && pr.vampires <= 6) prefs.vampires = Math.floor(pr.vampires);
    if (Array.isArray(pr.roles)) prefs.roles = OPTIONAL_ROLES.filter((r) => (pr.roles as unknown[]).includes(r));
    if (TIMER_CHOICES.includes(pr.timer as never)) prefs.timer = pr.timer as number;
  }

  const lv = Store.get<unknown>(K.lastVamps, []);
  lastVamps = Array.isArray(lv) ? lv.filter((x): x is string => typeof x === 'string').slice(0, 20) : [];
}

export const saveSettings = () => Store.set(K.settings, settings);
export function savePlayers(ps: Player[]) {
  players = ps.map((p) => ({ ...p }));
  Store.set(K.players, players);
}
export function savePrefs(p: Prefs) {
  prefs = { ...p, roles: [...p.roles] };
  Store.set(K.prefs, prefs);
}
export function saveLastVamps(names: string[]) {
  lastVamps = names;
  Store.set(K.lastVamps, names);
}

/** The game in progress, fully replayed and validated; null if there is none or it is damaged. */
export function loadCurrent(): { cur: Current; state: GameState } | null {
  const raw = Store.get<unknown>(K.game, null);
  if (!isObj(raw) || !Array.isArray(raw.looks) || typeof raw.timer !== 'number') return null;
  // A real game has a few hundred actions; refuse absurd logs and names that were not cleaned by the app.
  const g = raw.game as { actions?: unknown[]; setup?: { players?: unknown[] } } | undefined;
  if (!Array.isArray(g?.actions) || g.actions.length > 6000) return null;
  if (!Array.isArray(g.setup?.players) || g.setup.players.some((x) => typeof x !== 'string' || cleanName(x) !== x)) return null;
  const r = load(JSON.stringify(raw.game));
  if (!r) return null;
  const n = r.game.setup.players.length;
  const looks = (raw.looks as unknown[]).map((l) => (typeof l === 'number' && l >= 0 && l < 12 ? Math.floor(l) : 0));
  if (looks.length !== n) return null;
  const timer = TIMER_CHOICES.includes(raw.timer as never) ? (raw.timer as number) : 0;
  return { cur: { game: r.game, looks, timer, narratorPass: raw.narratorPass === true }, state: r.state };
}
export const saveCurrent = (c: Current) => Store.set(K.game, { ...c, game: JSON.parse(save(c.game)) });
export const clearCurrent = () => Store.remove(K.game);
