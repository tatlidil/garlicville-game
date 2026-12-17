// npm run mutate → mutation check of the test suite. Each mutation plants one realistic rule bug in a copy of the
// engine; the tests must fail for every one of them. A surviving mutation means a rule is not covered.
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const MUTATIONS: [string, string, string][] = [
  ['no heartbreak', 'if (partner !== null && s.players[partner].alive) res.queue.push', 'if (false) res.queue.push'],
  ['doctor may repeat', "if (t === doctorBlocked(s)) fail('sameAsLastNight');", ''],
  ['parity needs a majority', 'if (v >= o) return', 'if (v > o) return'],
  ['no "no vampires" check first', "if (v === 0) return 'village';", ''],
  ['jester never wins', "if (s.players[t].role === 'jester') {", 'if (false) {'],
  ['hunter never shoots', "if (s.players[p].role === 'hunter') res.pendingShots.push(p);", ''],
  ['pack tie → earliest pick', 'last.get(t)! > last.get(best)!', 'last.get(t)! < last.get(best)!'],
  ['armed rescue spent when Doctor saved', '} else if (bitten && rec.poison !== victim) {', '} else if (rec.poison !== victim) {'],
  ['poison reusable', 'if (rec.poison !== null) s.witch.poison = false;', ''],
  ['rescue reusable', 'if (rec.rescueSpent) s.witch.rescue = false;', ''],
  ['lap never rotates', 'livingFrom(s, (s.nightStart + 1) % s.players.length)[0]', 's.nightStart'],
  ['endless revotes', "    if (ph.round === 1) {\n      s.phase = { k: 'day', n: ph.n, round: 2", "    if (true) {\n      s.phase = { k: 'day', n: ph.n, round: 2"],
  ['vampires may visit vampires', "if (isVampire(s, t)) fail('targetIsVampire');", ''],
  ['dawn not in seating order', "if (kind === 'dawn') newly.sort((x, y) => x - y);", ''],
  ['out players get turns', 'if (s.players[p].alive) out.push(p);', 'out.push(p);'],
  ['self vote allowed', "if (t === ab.p) fail('self');", ''],
  ['no win check after resolution', 'const w = checkWin(s);', 'const w = null as Winner | null;'],
  ['hunter shot skips heartbreak', "res.queue.push({ p: t, cause: 'hunter' });", "s.players[t].alive = false; s.players[t].out = { cause: 'hunter', phase: res.phase, n: res.n };"],
  ['human rescue kept if Doctor saved', '      bitten = false;\n      rec.rescueSpent = true;\n    } else', '      bitten = false;\n      rec.rescueSpent = rec.protect !== victim;\n    } else'],
  ['witch may poison herself', "        if (t === p) fail('self');\n        rec.poison = t;", '        rec.poison = t;'],
  ['seer may check self', "      if (t === p) fail('self');\n      rec.seer", '      rec.seer'],
  ['cupid pair may repeat a player', 'pair[0] !== pair[1] &&', ''],
  ['night 1 skips vampires meeting', "if (n === 1) steps.push('vampiresMeet');", ''],
  ['dead roles skipped in script', "if (has('seer')) steps.push('seer');", "if (has('seer') && s.players[seatOf(s, 'seer')].alive) steps.push('seer');"],
];

const root = process.cwd();
const src = readFileSync(join(root, 'src/engine/engine.ts'), 'utf8');
const games = process.env.SIM_GAMES ?? '600';
let survived = 0;
for (const [name, from, to] of MUTATIONS) {
  if (!src.includes(from)) {
    console.log(`?? ${name}: pattern not found (engine changed — update tools/mutate.ts)`);
    survived++;
    continue;
  }
  const dir = mkdtempSync(join(tmpdir(), 'gv-mut-'));
  cpSync(join(root, 'src'), join(dir, 'src'), { recursive: true });
  cpSync(join(root, 'tools'), join(dir, 'tools'), { recursive: true });
  writeFileSync(join(dir, 'src/engine/engine.ts'), src.replaceAll(from, to));
  const r = spawnSync('node', ['--test', '--test-reporter=dot', 'tools/tests/rules.test.ts', 'tools/tests/sim.test.ts'], {
    cwd: dir, env: { ...process.env, SIM_GAMES: games, GV_SKIP_COMBOS: '1' }, encoding: 'utf8', timeout: 300000,
  });
  rmSync(dir, { recursive: true, force: true });
  const killed = r.status !== 0;
  if (!killed) survived++;
  console.log(`${killed ? 'killed  ' : 'SURVIVED'} ${name}`);
}
console.log(survived === 0 ? `ALL ${MUTATIONS.length} MUTATIONS KILLED` : `${survived} mutation(s) survived`);
process.exit(survived === 0 ? 0 : 1);
