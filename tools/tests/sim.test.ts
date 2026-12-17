// DESIGN §13.2: every role combination × player count × vampire count × narrator mode × vote style, plus thousands
// of random games. Set SIM_GAMES to run more (npm run sim runs 50,000).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { maxVampires, validateSetup, type OptionalRole, type Setup } from '../../src/engine/index.ts';
import { makeRng } from '../../src/engine/rng.ts';
import { newStats, playGame, randomSetup } from './sim.ts';

const ALL: OptionalRole[] = ['doctor', 'seer', 'hunter', 'witch', 'cupid', 'jester'];

describe('§13.2 every role combination', () => {
  // GV_SKIP_COMBOS is set only by tools/mutate.ts, to keep each mutation run short.
  it('64 role subsets × 4–20 players × every vampire count × both modes × both votes: valid setups play to the end', { skip: !!process.env.GV_SKIP_COMBOS }, () => {
    const stats = newStats();
    let setups = 0;
    let rejected = 0;
    for (let mask = 0; mask < 64; mask++) {
      const roles = ALL.filter((_, i) => mask & (1 << i));
      for (let n = 4; n <= 20; n++) {
        for (let v = 1; v <= maxVampires(n); v++) {
          for (const narrator of ['phone', 'human'] as const) {
            for (const vote of ['open', 'secret'] as const) {
              const s: Setup = { players: Array.from({ length: n }, (_, i) => `P${i}`), vampires: v, roles, narrator, vote };
              const errs = validateSetup(s);
              if (v + roles.length > n) {
                assert.deepEqual(errs, ['tooManyRoles']);
                rejected++;
                continue;
              }
              assert.deepEqual(errs, []);
              setups++;
              playGame(s, setups * 7919 + mask, stats, { fuzz: 0.1 });
            }
          }
        }
      }
    }
    assert.equal(stats.games, setups);
    assert.ok(setups > 15000, `only ${setups} setups`);
    assert.ok(rejected > 0);
    for (const w of ['village', 'vampires', 'jester']) assert.ok(stats.winners[w] > 0, `${w} never won`);
    console.log(`combos: ${setups} games, ${stats.actions} actions, winners ${JSON.stringify(stats.winners)}, longest ${stats.maxDays} nights`);
  });
});

describe('§13.2 randomized simulation', () => {
  it('random games with fuzzing keep every invariant', () => {
    const games = Number(process.env.SIM_GAMES ?? 4000);
    const rng = makeRng(20261105);
    const stats = newStats();
    for (let g = 0; g < games; g++) playGame(randomSetup(rng), 100000 + g, stats, { fuzz: 0.35, checkReplayEvery: g % 50 === 0 ? 7 : 0 });
    assert.equal(stats.games, games);
    assert.ok(stats.fuzzAccepted > 0 && stats.fuzzRejected > stats.fuzzAccepted);
    console.log(`sim: ${games} games, ${stats.actions} legal + ${stats.fuzzAccepted} fuzz accepted, ${stats.fuzzRejected} fuzz rejected, winners ${JSON.stringify(stats.winners)}`);
  });
});
