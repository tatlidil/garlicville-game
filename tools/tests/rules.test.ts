// One or more tests per rule in DESIGN.md; each test names its section.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  canUndo, deal, load, maxVampires, newGame, recommendedVampires, replay, save, tallyVampireVotes, turnKind, undo,
  validateSetup, winners, type Role, type Setup,
} from '../../src/engine/index.ts';
import { G } from './helpers.ts';

const setup = (n: number, vampires: number, roles: Setup['roles'] = [], extra: Partial<Setup> = {}): Setup => ({
  players: Array.from({ length: n }, (_, i) => `P${i}`), vampires, roles, narrator: 'phone', vote: 'open', ...extra,
});

describe('§3 setup limits and dealing', () => {
  it('§3.1 player count 4–20', () => {
    assert.ok(validateSetup(setup(3, 1)).includes('tooFewPlayers'));
    assert.ok(validateSetup(setup(21, 1)).includes('tooManyPlayers'));
    assert.deepEqual(validateSetup(setup(4, 1)), []);
    assert.deepEqual(validateSetup(setup(20, 6)), []);
  });
  it('§3.3 vampire limits', () => {
    const table: [number, number][] = [[4, 1], [5, 1], [6, 2], [8, 2], [9, 3], [11, 3], [12, 4], [18, 6], [20, 6]];
    for (const [n, m] of table) assert.equal(maxVampires(n), m, `max for ${n}`);
    assert.ok(validateSetup(setup(6, 3)).includes('vampiresTooMany'));
    assert.ok(validateSetup(setup(6, 0)).includes('vampiresTooFew'));
    for (let n = 4; n <= 20; n++) {
      const r = recommendedVampires(n);
      assert.ok(r >= 1 && r <= maxVampires(n));
      // At the start and after the first night's visit vampires are still fewer than the others.
      const m = maxVampires(n);
      assert.ok(m < n - m && m < n - m - 1, `limit for ${n}`);
    }
    assert.equal(recommendedVampires(7), 1);
    assert.equal(recommendedVampires(8), 2);
    assert.equal(recommendedVampires(12), 3);
    assert.equal(recommendedVampires(16), 4);
  });
  it('§3.3 roles fit, each at most once, names unique', () => {
    assert.ok(validateSetup(setup(4, 1, ['doctor', 'seer', 'hunter', 'witch'])).includes('tooManyRoles'));
    assert.deepEqual(validateSetup(setup(4, 1, ['doctor', 'seer', 'hunter'])), []);
    assert.ok(validateSetup(setup(6, 1, ['doctor', 'doctor'])).includes('duplicateRole'));
    assert.ok(validateSetup(setup(6, 1, ['wizard' as never])).includes('unknownRole'));
    assert.ok(validateSetup({ ...setup(4, 1), players: ['A', 'a', 'B', 'C'] }).includes('duplicateName'));
    assert.ok(validateSetup({ ...setup(4, 1), players: ['A', ' ', 'B', 'C'] }).includes('emptyName'));
    assert.ok(validateSetup({ ...setup(4, 1), narrator: 'robot' as never }).includes('badMode'));
  });
  it('§3.4 dealing matches the setup and is deterministic', () => {
    const s = setup(12, 3, ['doctor', 'seer', 'hunter', 'witch', 'cupid', 'jester']);
    for (let seed = 0; seed < 300; seed++) {
      const d = deal(s, seed);
      assert.deepEqual(d, deal(s, seed));
      const c = (r: Role) => d.roles.filter((x) => x === r).length;
      assert.equal(c('vampire'), 3);
      for (const r of s.roles) assert.equal(c(r), 1);
      assert.equal(c('villager'), 3);
      assert.ok(d.start >= 0 && d.start < 12);
      newGame(s, d);
    }
    assert.throws(() => deal(setup(3, 1), 1));
  });
  it('§3.4 last game\'s vampire is drawn less often, never excluded', () => {
    const s = setup(6, 1);
    let hits = 0;
    const N = 6000;
    for (let seed = 0; seed < N; seed++) if (deal(s, seed, [0]).roles[0] === 'vampire') hits++;
    const f = hits / N; // expected 1/16 = 0.0625
    assert.ok(f > 0.04 && f < 0.085, `frequency ${f}`);
  });
  it('newGame rejects a deal that does not match the setup', () => {
    assert.throws(() => newGame(setup(4, 1), { roles: ['vampire', 'vampire', 'villager', 'villager'], start: 0 }));
    assert.throws(() => newGame(setup(4, 1), { roles: ['vampire', 'villager', 'villager', 'villager'], start: 4 }));
    assert.throws(() => newGame(setup(4, 1, ['seer']), { roles: ['vampire', 'villager', 'villager', 'villager'], start: 0 }));
  });
});

describe('§4.1 / §6.3 role reveal', () => {
  it('phone Cupid chooses the Lovers during their reveal', () => {
    const g = new G(['vampire', 'cupid', 'villager', 'villager']);
    g.do({ t: 'reveal', p: 0 });
    g.expectError({ t: 'reveal', p: 2 }, 'notYourTurn');
    g.expectError({ t: 'reveal', p: 1 }, 'badLovers');
    g.expectError({ t: 'reveal', p: 1, lovers: [2, 2] }, 'badLovers');
    g.expectError({ t: 'reveal', p: 1, lovers: [2, 9] }, 'badLovers');
    g.do({ t: 'reveal', p: 1, lovers: [1, 3] }); // Cupid may pick themself
    g.expectError({ t: 'reveal', p: 2, lovers: [0, 1] }, 'unexpectedLovers');
    g.do({ t: 'reveal', p: 2 }).do({ t: 'reveal', p: 3 });
    assert.deepEqual(g.s.lovers, [1, 3]);
    assert.equal(g.phase.k, 'nightTurn');
  });
  it('human Cupid does not choose at reveal', () => {
    const g = new G(['vampire', 'cupid', 'villager', 'villager'], { narrator: 'human' });
    g.expectError({ t: 'reveal', p: 0, lovers: [1, 2] }, 'unexpectedLovers');
    g.reveal();
    assert.equal(g.s.lovers, null);
    assert.equal(g.phase.k, 'nightStep');
  });
});

describe('§4.2 human-narrator night order', () => {
  it('full order on Night 1 and later nights', () => {
    const roles: Role[] = ['vampire', 'cupid', 'seer', 'doctor', 'witch', 'hunter', 'jester', 'villager', 'villager'];
    const g = new G(roles, { narrator: 'human' }).reveal();
    assert.deepEqual(g.ph.steps, ['cupid', 'lovers', 'vampiresMeet', 'seer', 'doctor', 'vampires', 'witch']);
    g.hnight({ cupid: [7, 8], seer: 0, doctor: 3, vampires: 3 }).ackAll();
    assert.equal(g.phase.k, 'day');
    g.nobody().ack();
    assert.deepEqual(g.ph.steps, ['seer', 'doctor', 'vampires', 'witch']);
  });
  it('default game: vampires only', () => {
    const g = new G(['vampire', 'villager', 'villager', 'villager'], { narrator: 'human' }).reveal();
    assert.deepEqual(g.ph.steps, ['vampiresMeet', 'vampires']);
  });
  it('an out role is still called but takes no input', () => {
    const g = new G(['vampire', 'seer', 'doctor', 'villager', 'villager', 'villager'], { narrator: 'human' }).reveal();
    g.hnight({ seer: 0, doctor: 2, vampires: 1 }).ackAll(); // Seer bitten
    assert.equal(g.alive(1), false);
    g.nobody().ack();
    g.expectError({ t: 'step', step: 'seer', pick: 0 }, 'roleOut');
    g.do({ t: 'step', step: 'seer', pick: null });
    g.expectError({ t: 'step', step: 'vampires', pick: 3 }, 'wrongStep');
  });
});

describe('§4.3 dawn and §6.1 laps', () => {
  it('dawn names the outs in seating order, never the cause', () => {
    const g = new G(['villager', 'witch', 'vampire', 'villager', 'villager', 'villager']).reveal();
    g.night({ 1: { pick: 0 }, 2: 5 });
    assert.deepEqual(g.phase, { k: 'announce', kind: 'dawn', n: 1, outs: [0, 5] });
  });
  it('nobody out', () => {
    const g = new G(['vampire', 'doctor', 'villager', 'villager']).reveal();
    g.night({ 0: 2, 1: 2 });
    assert.deepEqual(g.phase, { k: 'announce', kind: 'dawn', n: 1, outs: [] });
  });
  it('the lap starts one living seat later each night', () => {
    const g = new G(['villager', 'villager', 'vampire', 'villager', 'villager', 'villager', 'villager'], { start: 0 }).reveal();
    assert.deepEqual(g.ph.order, [0, 1, 2, 3, 4, 5, 6]);
    g.night({ 2: 1 }).ackAll().nobody().ack(); // seat 1 out
    assert.deepEqual(g.ph.order, [2, 3, 4, 5, 6, 0]); // skips out seat 1
    g.night({ 2: 3 }).ackAll().nobody().ack();
    assert.deepEqual(g.ph.order, [4, 5, 6, 0, 2]);
  });
  it('every living player gets a turn; the right kind', () => {
    const g = new G(['vampire', 'doctor', 'seer', 'witch', 'hunter', 'jester', 'cupid', 'villager']).reveal([4, 5]);
    const kinds = [0, 1, 2, 3, 4, 5, 6, 7].map((p) => turnKind(g.s, p));
    assert.deepEqual(kinds, ['vampire', 'doctor', 'seer', 'witch', 'hunch', 'hunch', 'hunch', 'hunch']);
    g.do({ t: 'turn', p: 0, pick: 7 });
    g.expectError({ t: 'turn', p: 0, pick: 7 }, 'notYourTurn');
    g.expectError({ t: 'turn', p: 1, pick: 3, rescue: true }, 'notWitch');
  });
});

describe('§5.1 vampires', () => {
  it('cannot target a vampire', () => {
    const g = new G(['vampire', 'vampire', 'villager', 'villager', 'villager', 'villager']).reveal();
    g.expectError({ t: 'turn', p: 0, pick: 1 }, 'targetIsVampire');
    g.expectError({ t: 'turn', p: 0, pick: 0 }, 'targetIsVampire');
  });
  it('phone pack: most votes, tie → most recent pick', () => {
    assert.equal(tallyVampireVotes([{ p: 0, target: 3 }, { p: 1, target: 4 }]), 4);
    assert.equal(tallyVampireVotes([{ p: 0, target: 3 }, { p: 1, target: 4 }, { p: 2, target: 3 }]), 3);
    assert.equal(tallyVampireVotes([{ p: 0, target: 3 }, { p: 1, target: 3 }, { p: 2, target: 4 }]), 3);
    assert.equal(tallyVampireVotes([{ p: 0, target: 5 }, { p: 1, target: 3 }, { p: 2, target: 4 }]), 4);
    const g = new G(['vampire', 'vampire', 'villager', 'villager', 'villager', 'villager']).reveal();
    g.night({ 0: 2, 1: 3 });
    assert.deepEqual(g.ph.outs, [3]);
  });
  it('a vampire may vote to visit their own Lover and goes out of heartbreak', () => {
    const g = new G(['vampire', 'cupid', 'villager', 'villager', 'villager', 'villager', 'vampire']).reveal([0, 2]);
    g.night({ 0: 2, 6: 2 });
    assert.deepEqual(g.ph.outs, [0, 2]);
  });
});

describe('§5.2 doctor', () => {
  it('protection blocks the visit', () => {
    const g = new G(['vampire', 'doctor', 'villager', 'villager', 'villager']).reveal();
    g.night({ 0: 3, 1: 3 });
    assert.deepEqual(g.ph.outs, []);
  });
  it('never the same player two nights in a row; self allowed but not twice; again after a gap', () => {
    const g = new G(['vampire', 'doctor', 'villager', 'villager', 'villager', 'villager', 'villager']).reveal();
    g.night({ 0: 2, 1: 1 }).ackAll().nobody().ack(); // Doctor protects self, seat 2 out
    assert.equal(g.ph.order[0], 1); // Night 2 lap starts with the Doctor
    g.expectError({ t: 'turn', p: 1, pick: 1 }, 'sameAsLastNight');
    g.do({ t: 'turn', p: 1, pick: 3 });
    g.night({ 0: 4 }).ackAll().nobody().ack(); // seat 4 out
    // Night 3: self again is fine after a gap; 3 (last night's) is not.
    while (g.ph.order[g.ph.i] !== 1) g.do({ t: 'turn', p: g.ph.order[g.ph.i], pick: g.ph.order[g.ph.i] === 0 ? 5 : 0 });
    g.expectError({ t: 'turn', p: 1, pick: 3 }, 'sameAsLastNight');
    g.do({ t: 'turn', p: 1, pick: 1 });
  });
  it('same target twice rejected (human + phone)', () => {
    const h = new G(['vampire', 'doctor', 'villager', 'villager', 'villager', 'villager', 'villager'], { narrator: 'human' }).reveal();
    h.hnight({ doctor: 1, vampires: 2 }).ackAll().nobody().ack();
    h.expectError({ t: 'step', step: 'doctor', pick: 1 }, 'sameAsLastNight');
    h.do({ t: 'step', step: 'doctor', pick: 3 }).do({ t: 'step', step: 'vampires', pick: 1 });
    h.ackAll();
    assert.equal(h.alive(1), false, 'the Doctor protected 3, so the visit on the Doctor went through');
  });
  it('protection does not block poison or the vote', () => {
    const g = new G(['vampire', 'doctor', 'witch', 'villager', 'villager', 'villager', 'villager']).reveal();
    g.night({ 0: 4, 1: 3, 2: { pick: 3 } });
    assert.deepEqual(g.ph.outs, [3, 4]);
  });
});

describe('§5.3 hunter', () => {
  it('bitten Hunter shoots at dawn, after the announcement', () => {
    const g = new G(['vampire', 'hunter', 'villager', 'villager', 'villager', 'villager']).reveal();
    g.night({ 0: 1 });
    assert.deepEqual(g.phase, { k: 'announce', kind: 'dawn', n: 1, outs: [1] });
    g.ack();
    assert.deepEqual(g.phase, { k: 'hunter', hunter: 1, n: 1 });
    g.expectError({ t: 'ack' }, 'wrongAction');
    g.expectError({ t: 'shoot', target: 1 }, 'badTarget');
    g.shoot(2);
    assert.deepEqual(g.phase, { k: 'announce', kind: 'shot', n: 1, outs: [2] });
    g.ack();
    assert.equal(g.phase.k, 'day');
  });
  it('last stand changes the outcome: banished Hunter shoots the last vampire', () => {
    const g = new G(['vampire', 'hunter', 'villager', 'villager']).reveal();
    g.night({ 0: 2 }).ackAll().banish(1);
    assert.deepEqual(g.ph.outs, [1]);
    g.ack().shoot(0).ack();
    assert.equal(g.winner, 'village');
  });
  it('poisoned Hunter shoots; shot ignores the Doctor', () => {
    const g = new G(['vampire', 'hunter', 'witch', 'doctor', 'villager', 'villager', 'villager']).reveal();
    g.night({ 0: 4, 2: { pick: 1 }, 3: 5 });
    assert.deepEqual(g.ph.outs, [1, 4]);
    g.ack().shoot(5).ack();
    assert.equal(g.alive(5), false);
  });
  it('heartbroken Hunter shoots after heartbreak; shooting a Lover takes the partner', () => {
    const g = new G(['vampire', 'hunter', 'cupid', 'villager', 'villager', 'villager', 'villager', 'villager', 'villager']).reveal([1, 3]);
    g.night({ 0: 3 });
    assert.deepEqual(g.ph.outs, [1, 3]);
    g.ack();
    assert.equal(g.phase.k, 'hunter');
    g.expectError({ t: 'shoot', target: 3 }, 'badTarget'); // already out of heartbreak
    g.shoot(4).ack();
    const g2 = new G(['vampire', 'hunter', 'cupid', 'villager', 'villager', 'villager', 'villager', 'villager', 'villager']).reveal([4, 5]);
    g2.night({ 0: 1 }).ack().shoot(4);
    assert.deepEqual(g2.ph.outs, [4, 5]);
  });
  it('no shot when nobody is left; Village wins with nobody alive', () => {
    const g = new G(['vampire', 'hunter', 'witch', 'cupid', 'villager']).reveal([0, 1]);
    g.night({ 0: 4 }).ackAll(); // seat 4 out
    g.banish(3).ack(); // Cupid out → V, H, W
    g.night({ 0: 2, 2: { pick: 0 } }); // V visits the Witch, Witch poisons V → Hunter heartbreak
    assert.deepEqual(g.ph.outs, [0, 1, 2]);
    g.ack();
    assert.equal(g.winner, 'village');
    assert.equal(g.s.shots.length, 0);
  });
});

describe('§5.4 witch', () => {
  const H: Role[] = ['vampire', 'witch', 'doctor', 'villager', 'villager', 'villager', 'villager'];
  it('human: rescue saves the victim and is used up', () => {
    const g = new G(H, { narrator: 'human' }).reveal();
    g.hnight({ doctor: 6, vampires: 3, witch: { rescue: true } });
    assert.deepEqual(g.ph.outs, []);
    assert.equal(g.s.witch.rescue, false);
    g.ackAll().nobody().ack();
    g.do({ t: 'step', step: 'doctor', pick: 5 }).do({ t: 'step', step: 'vampires', pick: 3 });
    g.expectError({ t: 'step', step: 'witch', pick: null, rescue: true }, 'rescueUsed');
  });
  it('human: rescue on a victim the Doctor protected is still used up', () => {
    const g = new G(H, { narrator: 'human' }).reveal();
    g.hnight({ doctor: 3, vampires: 3, witch: { rescue: true } });
    assert.equal(g.s.witch.rescue, false);
    assert.equal(g.s.nights[0].rescueSpent, true);
  });
  it('human: rescue and poison the same night; not on the same player; never herself', () => {
    const g = new G(H, { narrator: 'human' }).reveal();
    g.do({ t: 'step', step: 'vampiresMeet' }).do({ t: 'step', step: 'doctor', pick: 6 }).do({ t: 'step', step: 'vampires', pick: 3 });
    g.expectError({ t: 'step', step: 'witch', pick: 3, rescue: true }, 'rescueAndPoisonSame');
    g.expectError({ t: 'step', step: 'witch', pick: 1 }, 'self');
    g.expectError({ t: 'step', step: 'witch', pick: 0, pair: [1, 2] }, 'unexpectedPair');
    g.do({ t: 'step', step: 'witch', pick: 0, rescue: true });
    assert.deepEqual(g.ph.outs, [0]);
    g.ack();
    assert.equal(g.winner, 'village');
  });
  it('human: she may rescue herself', () => {
    const g = new G(H, { narrator: 'human' }).reveal();
    g.hnight({ doctor: 6, vampires: 1, witch: { rescue: true } });
    assert.deepEqual(g.ph.outs, []);
  });
  it('phone: armed rescue saves whoever is visited and is used up', () => {
    const g = new G(H).reveal();
    g.night({ 0: 4, 1: { pick: null, rescue: true }, 2: 6 });
    assert.deepEqual(g.ph.outs, []);
    assert.equal(g.s.witch.rescue, false);
  });
  it('phone: armed rescue stays in the bottle if the Doctor already saved the victim', () => {
    const g = new G(H).reveal();
    g.night({ 0: 4, 1: { pick: null, rescue: true }, 2: 4 });
    assert.deepEqual(g.ph.outs, []);
    assert.equal(g.s.witch.rescue, true);
    assert.equal(g.s.nights[0].rescueSpent, false);
  });
  it('phone: armed rescue + poison on the visited player → out, rescue kept', () => {
    const g = new G(H).reveal();
    g.night({ 0: 4, 1: { pick: 4, rescue: true }, 2: 6 });
    assert.deepEqual(g.ph.outs, [4]);
    assert.equal(g.s.witch.rescue, true);
    assert.equal(g.s.witch.poison, false);
  });
  it('phone: both potions in one night, then she only gives hunches', () => {
    const g = new G(H).reveal();
    g.night({ 0: 4, 1: { pick: 5, rescue: true }, 2: 6 });
    assert.deepEqual(g.ph.outs, [5]);
    g.ackAll().nobody().ack();
    assert.equal(turnKind(g.s, 1), 'hunch');
  });
  it('phone: self-poison rejected; potions cannot be reused', () => {
    const g = new G(H).reveal();
    g.do({ t: 'turn', p: 0, pick: 4 });
    g.expectError({ t: 'turn', p: 1, pick: 1 }, 'self');
    g.do({ t: 'turn', p: 1, pick: 3 });
  });
  it('human: an out Witch is still called and takes no input', () => {
    const g = new G(H, { narrator: 'human' }).reveal();
    g.hnight({ doctor: 6, vampires: 1 }).ackAll().nobody().ack();
    g.do({ t: 'step', step: 'doctor', pick: 5 }).do({ t: 'step', step: 'vampires', pick: 3 });
    g.expectError({ t: 'step', step: 'witch', pick: null, rescue: true }, 'roleOut');
    g.do({ t: 'step', step: 'witch', pick: null });
  });
});

describe('§5.5 Cupid and the Lovers', () => {
  it('banishing one Lover takes the other (cross-team: keep own teams)', () => {
    const g = new G(['vampire', 'cupid', 'villager', 'villager', 'villager', 'villager']).reveal([0, 2]);
    g.night({ 0: 3 }).ackAll();
    g.banish(0);
    assert.deepEqual(g.phase, { k: 'announce', kind: 'banish', n: 1, outs: [0, 2] });
    g.ack();
    assert.equal(g.winner, 'village');
    assert.ok(winners(g.s).includes(2), 'the out Village Lover still wins with the Village');
    assert.ok(!winners(g.s).includes(0));
  });
  it('a vampire Lover still wins with the vampires', () => {
    const g = new G(['vampire', 'cupid', 'villager', 'villager', 'villager']).reveal([0, 4]);
    g.night({ 0: 2 }).ackAll().banish(3).ack();
    g.night({ 0: 1 }).ack();
    assert.equal(g.winner, 'vampires');
    assert.deepEqual(winners(g.s), [0]);
  });
  it('human Cupid links on Night 1 and may pick themself', () => {
    const g = new G(['vampire', 'cupid', 'villager', 'villager', 'villager'], { narrator: 'human' }).reveal();
    g.expectError({ t: 'step', step: 'cupid', pair: [1, 1] }, 'badLovers');
    g.hnight({ cupid: [1, 3], vampires: 1 });
    assert.deepEqual(g.ph.outs, [1, 3]);
  });
});

describe('§5.6 seer', () => {
  it('answers are true; Jester shows "not a vampire"; not self', () => {
    const g = new G(['vampire', 'seer', 'jester', 'villager', 'villager', 'villager']).reveal();
    g.do({ t: 'turn', p: 0, pick: 3 });
    g.expectError({ t: 'turn', p: 1, pick: 1 }, 'self');
    g.do({ t: 'turn', p: 1, pick: 2 });
    assert.deepEqual(g.s.nights[0].seer, { target: 2, isVampire: false });
    const h = new G(['vampire', 'seer', 'jester', 'villager', 'villager', 'villager'], { narrator: 'human' }).reveal();
    h.hnight({ seer: 0, vampires: 3 });
    assert.deepEqual(h.s.nights[0].seer, { target: 0, isVampire: true });
  });
});

describe('§5.7 jester', () => {
  it('banished Jester wins alone, game ends at once', () => {
    const g = new G(['vampire', 'jester', 'villager', 'villager', 'villager']).reveal();
    g.night({ 0: 2 }).ackAll().banish(1);
    assert.deepEqual(g.phase, { k: 'end', winner: 'jester' });
    assert.deepEqual(winners(g.s), [1]);
    g.expectError({ t: 'ack' }, 'gameOver');
  });
  it('Jester Lover banished: partner stays, no Hunter shot', () => {
    const g = new G(['vampire', 'jester', 'cupid', 'hunter', 'villager', 'villager', 'villager']).reveal([1, 3]);
    g.night({ 0: 4 }).ackAll().banish(1);
    assert.equal(g.winner, 'jester');
    assert.ok(g.alive(3));
    assert.equal(g.s.shots.length, 0);
  });
  it('Jester banished in a revote wins', () => {
    const g = new G(['vampire', 'jester', 'villager', 'villager', 'villager'], { vote: 'secret' }).reveal();
    g.night({ 0: 2 }).ackAll();
    g.secret({ 0: 1, 1: 3, 3: 1, 4: 3 });
    assert.deepEqual(g.phase, { k: 'day', n: 1, round: 2, candidates: [1, 3] });
    g.secret({ 0: 1, 1: 3, 3: 1, 4: 1 });
    assert.equal(g.winner, 'jester');
  });
  it('Jester visited / shot is just out; counts as non-vampire', () => {
    const g = new G(['vampire', 'jester', 'villager', 'villager']).reveal();
    g.night({ 0: 2 }).ackAll();
    assert.equal(g.phase.k, 'day'); // 1 vampire vs Jester + villager
    g.nobody().ack().night({ 0: 1 }).ack();
    assert.equal(g.winner, 'vampires');
  });
});

describe('§7 day vote', () => {
  it('open: tie → revote among the tied → still tied → nobody', () => {
    const g = new G(['vampire', 'villager', 'villager', 'villager', 'villager', 'villager']).reveal();
    g.night({ 0: 1 }).ackAll();
    g.expectError({ t: 'openVote', result: 'tie', tied: [2] }, 'badTie');
    g.expectError({ t: 'openVote', result: 'tie', tied: [2, 2] }, 'badTie');
    g.expectError({ t: 'openVote', result: 'tie', tied: [1, 2] }, 'badTarget');
    g.expectError({ t: 'startSecret' }, 'wrongVoteMode');
    g.tie([3, 2]);
    assert.deepEqual(g.phase, { k: 'day', n: 1, round: 2, candidates: [2, 3] });
    g.expectError({ t: 'openVote', result: 'banish', target: 4 }, 'notACandidate');
    g.tie([2, 3]);
    assert.deepEqual(g.phase, { k: 'announce', kind: 'noBanish', n: 1, outs: [] });
    g.ack();
    assert.equal(g.phase.k, 'nightTurn');
  });
  it('open: revote banishes one of the tied', () => {
    const g = new G(['vampire', 'villager', 'villager', 'villager', 'villager', 'villager']).reveal();
    g.night({ 0: 1 }).ackAll().tie([0, 2]).banish(0).ack();
    assert.equal(g.winner, 'village');
  });
  it('open: nobody', () => {
    const g = new G(['vampire', 'villager', 'villager', 'villager', 'villager']).reveal();
    g.night({ 0: 1 }).ackAll().nobody();
    assert.equal(g.phase.k, 'announce');
  });
  it('secret: no self vote, tally shown, majority banishes', () => {
    const g = new G(['vampire', 'villager', 'villager', 'villager', 'villager', 'villager'], { vote: 'secret' }).reveal();
    g.night({ 0: 1 }).ackAll();
    g.expectError({ t: 'openVote', result: 'nobody' }, 'wrongVoteMode');
    g.do({ t: 'startSecret' });
    const order = g.ph.order;
    assert.deepEqual(order, [0, 2, 3, 4, 5]); // starts at the night's starting seat; seat 1 is out
    g.expectError({ t: 'ballot', p: 0, target: 0 }, 'self');
    g.expectError({ t: 'ballot', p: 0, target: 1 }, 'badTarget');
    for (const [p, t] of [[0, 2], [2, 3], [3, 2], [4, 2], [5, 3]]) g.do({ t: 'ballot', p, target: t });
    assert.deepEqual(g.phase, { k: 'announce', kind: 'banish', n: 1, outs: [2], tally: [0, 0, 3, 2, 0, 0] });
  });
  it('secret: tie twice → nobody', () => {
    const g = new G(['vampire', 'villager', 'villager', 'villager', 'villager'], { vote: 'secret' }).reveal();
    g.night({ 0: 1 }).ackAll();
    g.secret({ 0: 2, 2: 3, 3: 2, 4: 3 });
    assert.equal(g.phase.k, 'day');
    g.do({ t: 'startSecret' });
    g.expectError({ t: 'ballot', p: g.ph.order[0], target: 4 });
    const g2 = new G(['vampire', 'villager', 'villager', 'villager', 'villager'], { vote: 'secret' }).reveal();
    g2.night({ 0: 1 }).ackAll().secret({ 0: 2, 2: 3, 3: 2, 4: 3 }).secret({ 0: 2, 2: 3, 3: 2, 4: 3 });
    assert.deepEqual(g2.phase, { k: 'announce', kind: 'noBanish', n: 1, outs: [], tally: [0, 0, 2, 2, 0] });
  });
});

describe('§9 winning', () => {
  it('vampires win at parity after a banishment', () => {
    const g = new G(['vampire', 'villager', 'villager', 'villager']).reveal();
    g.night({ 0: 1 }).ackAll().banish(2);
    assert.equal(g.winner, null); // decided only after the resolution is acknowledged
    g.ack();
    assert.equal(g.winner, 'vampires');
  });
  it('vampires win at parity after a night', () => {
    const g = new G(['vampire', 'villager', 'villager', 'villager', 'villager']).reveal();
    g.night({ 0: 1 }).ackAll().nobody().ack();
    g.night({ 0: 2 }).ackAll().nobody().ack();
    g.night({ 0: 3 }).ack();
    assert.equal(g.winner, 'vampires');
  });
  it('two night deaths can reach parity', () => {
    const g = new G(['vampire', 'vampire', 'witch', 'villager', 'villager', 'villager', 'villager']).reveal();
    g.night({ 0: 3, 1: 3, 2: { pick: 4 } }).ack();
    assert.equal(g.winner, null); // 2 vs 3
    g.banish(5).ack();
    assert.equal(g.winner, 'vampires'); // 2 vs 2
  });
  it('last vampire and last villager out together → Village', () => {
    const g = new G(['vampire', 'witch', 'villager', 'villager']).reveal();
    g.night({ 0: 2, 1: { pick: 0 } }).ack();
    assert.equal(g.winner, 'village');
  });
  it('nothing is accepted after the end', () => {
    const g = new G(['vampire', 'villager', 'villager', 'villager']).reveal();
    g.night({ 0: 1 }).ackAll().banish(0).ack();
    for (const a of [{ t: 'ack' }, { t: 'startSecret' }, { t: 'openVote', result: 'nobody' }] as const) g.expectError(a, 'gameOver');
  });
});

describe('§10 human narrator back', () => {
  it('Back works inside the night, never after dawn', () => {
    const h = new G(['vampire', 'seer', 'villager', 'villager', 'villager'], { narrator: 'human' }).reveal();
    assert.equal(canUndo(h.s), false);
    h.do({ t: 'step', step: 'vampiresMeet' }).do({ t: 'step', step: 'seer', pick: 2 });
    assert.equal(canUndo(h.s), true);
    const u = undo(h.saved, h.s);
    assert.equal((u.state.phase as { i: number }).i, 1);
    assert.equal(u.state.nights[0].seer, null);
    h.do({ t: 'step', step: 'vampires', pick: 2 });
    assert.equal(canUndo(h.s), false);
    assert.throws(() => undo(h.saved, h.s));
  });
});

describe('§11 persistence', () => {
  it('every prefix of a game saves, loads and replays identically', () => {
    const g = new G(['vampire', 'hunter', 'witch', 'cupid', 'doctor', 'seer', 'jester', 'villager', 'vampire'], { vote: 'secret' });
    g.reveal([2, 7]).night({ 0: 7, 8: 4, 2: { pick: null, rescue: true }, 4: 4 }).ackAll();
    const all = g.saved.actions.slice();
    for (let k = 0; k <= all.length; k++) {
      const saved = { ...g.saved, actions: all.slice(0, k) };
      const back = load(save(saved));
      assert.ok(back);
      assert.deepEqual(back!.state, replay(saved));
    }
    g.checkReplay();
  });
  it('garbage and tampered saves are refused', () => {
    assert.equal(load(null), null);
    assert.equal(load('nope'), null);
    assert.equal(load('{"v":2}'), null);
    const g = new G(['vampire', 'villager', 'villager', 'villager']).reveal();
    const bad = { ...g.saved, actions: [...g.saved.actions, { t: 'turn', p: 0, pick: 0 }] };
    assert.equal(load(JSON.stringify(bad)), null);
    const badDeal = { ...g.saved, deal: { roles: ['vampire', 'vampire', 'villager', 'villager'], start: 0 } };
    assert.equal(load(JSON.stringify(badDeal)), null);
  });
});
