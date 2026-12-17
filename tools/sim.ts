// npm run sim [games] → the long randomized simulation (default 50,000 games), outside the normal test run.
import { makeRng } from '../src/engine/rng.ts';
import { newStats, playGame, randomSetup } from './tests/sim.ts';

const games = Number(process.argv[2] ?? 50000);
const rng = makeRng(Number(process.env.SEED ?? 77));
const stats = newStats();
const t0 = Date.now();
for (let g = 0; g < games; g++) {
  playGame(randomSetup(rng), 1_000_000 + g, stats, { fuzz: 0.35, checkReplayEvery: g % 100 === 0 ? 5 : 0 });
  if ((g + 1) % 10000 === 0) console.log(`${g + 1} games…`);
}
console.log(`OK: ${stats.games} games, ${stats.actions} legal + ${stats.fuzzAccepted} fuzz actions accepted, ${stats.fuzzRejected} fuzz rejected`);
console.log(`winners ${JSON.stringify(stats.winners)}, longest game ${stats.maxDays} nights, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
