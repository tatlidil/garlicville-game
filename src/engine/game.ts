// A saved game is `setup + deal + actions` (DESIGN §11). The state is always rebuilt by replaying the actions, so a
// restored game is exactly the game that was being played.

import type { Action, Deal, GameState, Setup } from './types.ts';
import { apply, newGame } from './engine.ts';

export interface SavedGame {
  v: 1;
  setup: Setup;
  deal: Deal;
  actions: Action[];
}

export function replay(g: SavedGame): GameState {
  let s = newGame(g.setup, g.deal);
  g.actions.forEach((a, i) => {
    const r = apply(s, a);
    if (!r.ok) throw new Error(`saved game action ${i} rejected: ${r.error}`);
    s = r.state;
  });
  return s;
}

/** Parses stored JSON; returns null for anything that is not a valid, fully replayable game. */
export function load(json: string | null): { game: SavedGame; state: GameState } | null {
  if (!json) return null;
  try {
    const g = JSON.parse(json) as SavedGame;
    if (!g || g.v !== 1 || !Array.isArray(g.actions)) return null;
    return { game: g, state: replay(g) };
  } catch {
    return null;
  }
}

export const save = (g: SavedGame): string => JSON.stringify(g);

/** Human-narrator Back (DESIGN §10): allowed only inside the current night, before its last step (= Dawn). */
export const canUndo = (s: GameState): boolean => s.phase.k === 'nightStep' && s.phase.i > 0;

export function undo(g: SavedGame, s: GameState): { game: SavedGame; state: GameState } {
  if (!canUndo(s)) throw new Error('cannot undo here');
  const game = { ...g, actions: g.actions.slice(0, -1) };
  return { game, state: replay(game) };
}

/** Applies an action to a saved game; the caller persists `game` after every successful action. */
export function act(g: SavedGame, s: GameState, a: Action): { game: SavedGame; state: GameState } | { error: string } {
  const r = apply(s, a);
  if (!r.ok) return { error: r.error };
  return { game: { ...g, actions: [...g.actions, a] }, state: r.state };
}
