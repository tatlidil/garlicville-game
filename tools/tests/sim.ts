// Randomized play: random legal actions, interleaved with random (mostly illegal) fuzz actions. After every action
// the invariants are checked; every legal action must be accepted; every accepted fuzz action must be legal; the
// game must end; the action log must replay to the identical state.

import assert from 'node:assert/strict';
import {
  apply, deal, legalActions, load, newGame, save, validateSetup,
  type Action, type GameState, type OptionalRole, type SavedGame, type Setup,
} from '../../src/engine/index.ts';
import { makeRng, randInt, type Rng } from '../../src/engine/rng.ts';
import { checkInvariants } from './invariants.ts';

const sortPair = (x?: [number, number]) => (x ? x.slice().sort((a, b) => a - b) : null);
const norm = (a: Action): string => {
  const x = a as Record<string, unknown>;
  switch (a.t) {
    case 'turn':
      return JSON.stringify({ t: a.t, p: a.p, pick: a.pick ?? null, rescue: !!a.rescue });
    case 'step':
      return JSON.stringify({ t: a.t, step: a.step, pick: a.pick ?? null, pair: sortPair(a.pair), rescue: !!a.rescue });
    case 'reveal':
      return JSON.stringify({ t: a.t, p: a.p, lovers: sortPair(a.lovers) });
    default:
      return JSON.stringify(x);
  }
};

function fuzzAction(rng: Rng, n: number): Action {
  const p = randInt(rng, n + 2) - 1;
  const q = randInt(rng, n + 2) - 1;
  const steps = ['cupid', 'lovers', 'vampiresMeet', 'seer', 'doctor', 'vampires', 'witch', 'dawn'] as const;
  const pick = rng() < 0.2 ? null : q;
  switch (randInt(rng, 9)) {
    case 0: return rng() < 0.5 ? { t: 'reveal', p } : { t: 'reveal', p, lovers: [p, q] };
    case 1: return { t: 'turn', p, pick, ...(rng() < 0.3 ? { rescue: true } : {}) };
    case 2: return { t: 'step', step: steps[randInt(rng, steps.length)] as never, pick, ...(rng() < 0.2 ? { pair: [p, q] as [number, number] } : {}), ...(rng() < 0.3 ? { rescue: true } : {}) };
    case 3: return { t: 'ack' };
    case 4: return { t: 'shoot', target: q };
    case 5: return { t: 'openVote', result: 'banish', target: q };
    case 6: return rng() < 0.5 ? { t: 'openVote', result: 'tie', tied: [p, q] } : { t: 'openVote', result: 'nobody' };
    case 7: return { t: 'startSecret' };
    default: return { t: 'ballot', p, target: q };
  }
}

export function randomSetup(rng: Rng): Setup {
  for (;;) {
    const n = 4 + randInt(rng, 17);
    const roles = (['doctor', 'seer', 'hunter', 'witch', 'cupid', 'jester'] as OptionalRole[]).filter(() => rng() < 0.5);
    const s: Setup = {
      players: Array.from({ length: n }, (_, i) => `P${i}`),
      vampires: 1 + randInt(rng, Math.max(1, Math.floor(n / 3))),
      roles, narrator: rng() < 0.5 ? 'phone' : 'human', vote: rng() < 0.5 ? 'open' : 'secret',
    };
    if (validateSetup(s).length === 0) return s;
  }
}

export interface SimStats { games: number; actions: number; fuzzRejected: number; fuzzAccepted: number; winners: Record<string, number>; maxDays: number }

/** Plays one game to the end. `bias` makes votes/visits less random so games also reach long, late states. */
export function playGame(setup: Setup, seed: number, stats: SimStats, opts: { fuzz?: number; checkReplayEvery?: number } = {}): GameState {
  const rng = makeRng(seed ^ 0x9e3779b9);
  const d = deal(setup, seed);
  let s = newGame(setup, d);
  const saved: SavedGame = { v: 1, setup, deal: d, actions: [] };
  const fuzz = opts.fuzz ?? 0.3;
  for (let step = 0; ; step++) {
    assert.ok(step < 5000, `game did not end (seed ${seed})`);
    if (s.phase.k === 'end') break;
    if (rng() < fuzz) {
      const f = fuzzAction(rng, setup.players.length);
      const before = JSON.stringify(s);
      const r = apply(s, f);
      assert.equal(JSON.stringify(s), before, 'apply mutated its input (fuzz)');
      if (r.ok) {
        const okLegal = legalActions(s).some((l) => norm(l) === norm(f))
          || (f.t === 'openVote' && f.result === 'tie'); // ties of any size are legal; legalActions lists a sample
        assert.ok(okLegal, `accepted an action that is not legal: ${JSON.stringify(f)} in ${JSON.stringify(s.phase)}`);
        checkInvariants(s, f, r.state);
        s = r.state;
        saved.actions.push(f);
        stats.fuzzAccepted++;
      } else stats.fuzzRejected++;
      continue;
    }
    const legal = legalActions(s);
    assert.ok(legal.length > 0, `no legal action in ${JSON.stringify(s.phase)} (seed ${seed})`);
    // Prefer "nobody" rarely so games finish; otherwise uniform.
    let a = legal[randInt(rng, legal.length)];
    if (a.t === 'openVote' && a.result !== 'banish' && rng() < 0.7) a = legal.find((x) => x.t === 'openVote' && x.result === 'banish') ?? a;
    const r = apply(s, a);
    if (!r.ok) assert.fail(`legal action rejected: ${JSON.stringify(a)} → ${r.error} in ${JSON.stringify(s.phase)} (seed ${seed})`);
    checkInvariants(s, a, r.state);
    s = r.state;
    saved.actions.push(a);
    stats.actions++;
    if (opts.checkReplayEvery && saved.actions.length % opts.checkReplayEvery === 0) {
      assert.deepEqual(load(save(saved))!.state, s, 'replay differs mid-game');
    }
  }
  assert.deepEqual(load(save(saved))!.state, s, `replay differs (seed ${seed})`);
  stats.games++;
  stats.winners[s.winner!] = (stats.winners[s.winner!] ?? 0) + 1;
  stats.maxDays = Math.max(stats.maxDays, s.nights.length);
  return s;
}

export const newStats = (): SimStats => ({ games: 0, actions: 0, fuzzRejected: 0, fuzzAccepted: 0, winners: {}, maxDays: 0 });
