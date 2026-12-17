// Setup limits, validation and dealing (DESIGN §3).

import { OPTIONAL_ROLES, type Deal, type Role, type Setup } from './types.ts';
import { makeRng, randInt, shuffle } from './rng.ts';

export const MIN_PLAYERS = 4;
export const MAX_PLAYERS = 20;

/** DESIGN §3.3: vampires ≤ floor(players / 3), and at least 1. */
export const maxVampires = (players: number): number => Math.max(1, Math.floor(players / 3));

/** DESIGN §3.3: pre-selected vampire count. */
export function recommendedVampires(players: number): number {
  const r = players <= 7 ? 1 : players <= 11 ? 2 : players <= 15 ? 3 : 4;
  return Math.min(r, maxVampires(players));
}

export type SetupError =
  | 'tooFewPlayers'
  | 'tooManyPlayers'
  | 'emptyName'
  | 'duplicateName'
  | 'vampiresTooFew'
  | 'vampiresTooMany'
  | 'unknownRole'
  | 'duplicateRole'
  | 'tooManyRoles'
  | 'badMode';

export function validateSetup(s: Setup): SetupError[] {
  const errs: SetupError[] = [];
  const n = s.players.length;
  if (n < MIN_PLAYERS) errs.push('tooFewPlayers');
  if (n > MAX_PLAYERS) errs.push('tooManyPlayers');
  const names = s.players.map((p) => p.trim());
  if (names.some((p) => p.length === 0)) errs.push('emptyName');
  if (new Set(names.map((p) => p.toLocaleLowerCase())).size !== names.length) errs.push('duplicateName');
  if (!Number.isInteger(s.vampires) || s.vampires < 1) errs.push('vampiresTooFew');
  else if (s.vampires > maxVampires(n)) errs.push('vampiresTooMany');
  if (s.roles.some((r) => !OPTIONAL_ROLES.includes(r))) errs.push('unknownRole');
  if (new Set(s.roles).size !== s.roles.length) errs.push('duplicateRole');
  if (s.vampires + s.roles.length > n) errs.push('tooManyRoles');
  if (s.narrator !== 'phone' && s.narrator !== 'human') errs.push('badMode');
  if (s.vote !== 'open' && s.vote !== 'secret') errs.push('badMode');
  return errs;
}

/**
 * Deals roles. `wasVampire` lists seats that were a vampire last game: they are drawn as vampire with a third of the
 * normal weight (DESIGN §3.4), never excluded.
 */
export function deal(s: Setup, seed: number, wasVampire: number[] = []): Deal {
  const errs = validateSetup(s);
  if (errs.length) throw new Error(`invalid setup: ${errs.join(',')}`);
  const rng = makeRng(seed);
  const n = s.players.length;
  const roles: Role[] = new Array(n).fill('villager');
  const pool = Array.from({ length: n }, (_, i) => i);
  for (let v = 0; v < s.vampires; v++) {
    const w = pool.map((p) => (wasVampire.includes(p) ? 1 : 3));
    let x = rng() * w.reduce((a, b) => a + b, 0);
    let k = 0;
    while (x >= w[k] && k < pool.length - 1) x -= w[k++];
    roles[pool[k]] = 'vampire';
    pool.splice(k, 1);
  }
  const others = shuffle(rng, pool);
  s.roles.forEach((r, i) => (roles[others[i]] = r));
  return { roles, start: randInt(rng, n) };
}
