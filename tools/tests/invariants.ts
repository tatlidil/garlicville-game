// DESIGN §13.2 invariants, asserted after every action in every test and in the randomized simulation.
// Written from the rules in DESIGN.md, not from engine.ts.

import assert from 'node:assert/strict';
import { checkWin, isVampire, living, livingFrom, validPicks, type Action, type GameState } from '../../src/engine/index.ts';

const vampsAlive = (s: GameState) => s.players.filter((x) => x.alive && x.role === 'vampire').length;
const midResolution = (s: GameState) => s.phase.k === 'announce' || s.phase.k === 'hunter';

export function checkInvariants(prev: GameState, a: Action, next: GameState): void {
  const n = next.players.length;

  // 1. Out players never come back, never act, are never valid targets.
  for (let p = 0; p < n; p++) if (!prev.players[p].alive) assert.equal(next.players[p].alive, false, `#1 seat ${p} came back`);
  if ('p' in a && typeof a.p === 'number' && a.t !== 'reveal') assert.ok(prev.players[a.p].alive, `#1 out seat ${a.p} acted`);
  for (const t of validPicks(next)) assert.ok(next.players[t].alive, `#1 out seat ${t} offered as target`);
  if (next.phase.k === 'secretVote' || next.phase.k === 'nightTurn') {
    // Nobody goes out during a lap (deaths happen only at dawn / after the vote), so every seat in it is living.
    for (const p of next.phase.order) assert.ok(next.players[p].alive, '#1 out seat in a lap');
  }
  const players = next.players;

  // 2. Lovers are both living or both out (a Jester win stops everything at once).
  if (next.lovers && next.winner !== 'jester') {
    const [x, y] = next.lovers;
    assert.equal(players[x].alive, players[y].alive, '#2 lovers split');
  }
  if (next.lovers) assert.notEqual(next.lovers[0], next.lovers[1], '#2 lover with self');

  // 3. The game is over iff a §9 condition holds; exactly one winner.
  if (next.phase.k === 'end') {
    assert.ok(next.winner, '#3 end without winner');
    assert.equal(next.phase.winner, next.winner, '#3 winner mismatch');
    if (next.winner === 'jester') {
      const j = players.find((x) => x.role === 'jester')!;
      assert.equal(j.out?.cause, 'banish', '#3/#7 jester win without banishment');
    } else {
      assert.equal(checkWin(next), next.winner, '#3 winner does not match the rule');
    }
  } else {
    assert.equal(next.winner, null, '#3 winner while running');
    if (!midResolution(next)) assert.equal(checkWin(next), null, `#3 game continues with a winner (${next.phase.k})`);
    if (!midResolution(next)) assert.ok(vampsAlive(next) >= 1, '#8 running without vampires');
  }
  if (prev.phase.k === 'end') assert.fail('#3 action accepted after the end');

  // 4. Doctor never protects the same player two nights in a row.
  for (let i = 1; i < next.nights.length; i++) {
    const a1 = next.nights[i - 1].protect;
    const a2 = next.nights[i].protect;
    if (a1 !== null && a2 !== null) assert.notEqual(a1, a2, '#4 doctor same target twice');
  }

  // 5. Each Witch potion at most once; never poisons herself.
  const w = players.findIndex((x) => x.role === 'witch');
  const spent = next.nights.filter((r) => r.rescueSpent).length;
  const poisons = next.nights.filter((r) => r.poison !== null && r.victim !== undefined).length;
  assert.ok(spent <= 1, '#5 rescue used twice');
  assert.ok(poisons <= 1, '#5 poison used twice');
  assert.equal(next.witch.rescue, spent === 0, '#5 rescue flag out of sync');
  assert.equal(next.witch.poison, poisons === 0, '#5 poison flag out of sync');
  for (const r of next.nights) if (r.poison !== null) assert.notEqual(r.poison, w, '#5 witch poisoned herself');
  if (next.setup.narrator === 'human') for (const r of next.nights) if (r.victim !== undefined) assert.equal(!!r.rescueSpent, r.rescue, '#5 human rescue chosen but not spent');

  // 6. The Hunter shoots at most once, only after going out; going out means a shot unless nobody was left.
  assert.ok(next.shots.length <= 1, '#6 hunter shot twice');
  const h = players.findIndex((x) => x.role === 'hunter');
  if (next.shots.length) assert.ok(h >= 0 && !players[h].alive && next.shots[0].hunter === h, '#6 shot by a living or wrong hunter');
  if (next.phase.k === 'end' && h >= 0 && !players[h].alive) {
    assert.ok(next.shots.length === 1 || living(next).length === 0, '#6 hunter went out without a shot');
  }

  // 7. Jester wins iff banished by a vote.
  const j = players.findIndex((x) => x.role === 'jester');
  if (j >= 0 && players[j].out?.cause === 'banish') assert.equal(next.winner, 'jester', '#7 banished jester did not win');

  // 8. Vampires never target vampires.
  for (const r of next.nights) for (const v of r.vampireVotes) assert.ok(!isVampire(next, v.target), '#8 vampire targeted a vampire');
  for (const r of next.nights) if (r.victim !== undefined) assert.ok(!isVampire(next, r.victim), '#8 vampire victim');

  // 9. The Seer's answers are always true.
  for (const r of next.nights) if (r.seer) assert.equal(r.seer.isVampire, players[r.seer.target].role === 'vampire', '#9 seer lied');

  // 10. Phone laps: a new lap visits exactly the living players once, in seating order from the lap start.
  if (next.phase.k === 'nightTurn' && next.phase.i === 0) {
    assert.deepEqual(next.phase.order, livingFrom(next, next.nightStart), '#10 night lap order');
    assert.equal(next.phase.order[0], next.nightStart, '#10 lap does not start at nightStart');
  }
  if (next.phase.k === 'secretVote' && next.phase.i === 0) assert.deepEqual(next.phase.order.slice().sort((x, y) => x - y), living(next), '#10 vote lap');
  if (prev.phase.k === 'nightTurn' && next.phase.k !== 'nightTurn') {
    const rec = next.nights[next.nights.length - 1];
    const actors = [...rec.vampireVotes.map((v) => v.p), ...rec.hunches.map((v) => v.p)];
    assert.equal(new Set(actors).size, actors.length, '#10 player acted twice');
    assert.equal(rec.vampireVotes.length, prev.phase.order.filter((p) => isVampire(prev, p)).length, '#10 a vampire missed a turn');
  }

  // Out records are consistent.
  for (const x of players) assert.equal(x.alive, x.out === undefined, 'out record mismatch');
  assert.equal(players.length, n);
}
