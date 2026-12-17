// Test driver: builds games with fixed roles and plays them step by step. Every action is checked against the
// invariants and against input immutability; `expectError` checks that an illegal action leaves the state unchanged.

import assert from 'node:assert/strict';
import {
  apply, checkWin, currentNight, newGame, replay, validPicks,
  type Action, type GameState, type NarratorMode, type OptionalRole, type Role, type SavedGame, type VoteMode,
} from '../../src/engine/index.ts';
import { checkInvariants } from './invariants.ts';

export interface Opts {
  narrator?: NarratorMode;
  vote?: VoteMode;
  start?: number;
}

export class G {
  s: GameState;
  saved: SavedGame;
  constructor(roles: Role[], o: Opts = {}) {
    const setup = {
      players: roles.map((_, i) => `P${i}`),
      vampires: roles.filter((r) => r === 'vampire').length,
      roles: roles.filter((r) => r !== 'vampire' && r !== 'villager') as OptionalRole[],
      narrator: o.narrator ?? 'phone',
      vote: o.vote ?? 'open',
    };
    const deal = { roles, start: o.start ?? 0 };
    this.s = newGame(setup, deal);
    this.saved = { v: 1, setup, deal, actions: [] };
  }

  do(a: Action): this {
    const before = structuredClone(this.s);
    const r = apply(this.s, a);
    assert.deepEqual(this.s, before, 'apply mutated its input');
    if (!r.ok) assert.fail(`rejected ${JSON.stringify(a)}: ${r.error} (phase ${JSON.stringify(this.s.phase)})`);
    checkInvariants(this.s, a, r.state);
    this.s = r.state;
    this.saved.actions.push(a);
    return this;
  }

  expectError(a: Action, code?: string): this {
    const before = structuredClone(this.s);
    const r = apply(this.s, a);
    assert.equal(r.ok, false, `accepted illegal ${JSON.stringify(a)}`);
    if (code && !r.ok) assert.equal(r.error, code);
    assert.deepEqual(this.s, before, 'rejected action changed the state');
    return this;
  }

  get phase() {
    return this.s.phase;
  }
  /** The phase without narrowing, for reading phase-specific fields in tests. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  get ph(): any {
    return this.s.phase;
  }
  alive(p: number): boolean {
    return this.s.players[p].alive;
  }
  get living(): number[] {
    return this.s.players.flatMap((x, i) => (x.alive ? [i] : []));
  }

  /** Reveal lap. Phone-mode Cupid passes `lovers`. */
  reveal(lovers?: [number, number]): this {
    while (this.s.phase.k === 'reveal') {
      const p = this.s.phase.order[this.s.phase.i];
      const cupid = this.s.setup.narrator === 'phone' && this.s.players[p].role === 'cupid';
      this.do(cupid ? { t: 'reveal', p, lovers: lovers ?? [0, 1] } : { t: 'reveal', p });
    }
    return this;
  }

  /**
   * Phone-mode night lap. `picks[p]` is the pick of seat p (a number, or {pick, rescue} for the Witch).
   * Seats without an entry make the first valid pick (Witch: no potion).
   */
  night(picks: Record<number, number | null | { pick: number | null; rescue?: boolean }> = {}): this {
    assert.equal(this.s.phase.k, 'nightTurn');
    while (this.s.phase.k === 'nightTurn') {
      const p = this.s.phase.order[this.s.phase.i];
      const e = picks[p];
      const isWitchTurn = this.s.players[p].role === 'witch' && (this.s.witch.rescue || this.s.witch.poison);
      if (e !== undefined && e !== null && typeof e === 'object') this.do({ t: 'turn', p, pick: e.pick, rescue: e.rescue });
      else if (e !== undefined) this.do({ t: 'turn', p, pick: e });
      else this.do({ t: 'turn', p, pick: isWitchTurn ? null : validPicks(this.s)[0] });
    }
    return this;
  }

  /** Human-narrator night. Steps not given take the first valid input. */
  hnight(o: { cupid?: [number, number]; seer?: number; doctor?: number; vampires?: number; witch?: { rescue?: boolean; poison?: number | null } } = {}): this {
    assert.equal(this.s.phase.k, 'nightStep');
    while (this.s.phase.k === 'nightStep') {
      const step = this.s.phase.steps[this.s.phase.i];
      const vp = validPicks(this.s);
      if (step === 'cupid') this.do({ t: 'step', step, pair: o.cupid ?? [0, 1] });
      else if (step === 'lovers' || step === 'vampiresMeet') this.do({ t: 'step', step });
      else if (step === 'witch') {
        const w = this.s.players.findIndex((x) => x.role === 'witch');
        const active = this.s.players[w].alive && (this.s.witch.rescue || this.s.witch.poison);
        this.do(active ? { t: 'step', step, pick: o.witch?.poison ?? null, rescue: o.witch?.rescue } : { t: 'step', step, pick: null });
      } else {
        const want = (o as Record<string, number | undefined>)[step];
        this.do({ t: 'step', step, pick: vp.length === 0 ? null : (want ?? vp[0]) });
      }
    }
    return this;
  }

  ack(): this {
    return this.do({ t: 'ack' });
  }
  /** Acks every announcement (taking no Hunter shot). */
  ackAll(): this {
    while (this.s.phase.k === 'announce') this.ack();
    return this;
  }
  shoot(t: number): this {
    return this.do({ t: 'shoot', target: t });
  }
  banish(t: number): this {
    return this.do({ t: 'openVote', result: 'banish', target: t });
  }
  tie(tied: number[]): this {
    return this.do({ t: 'openVote', result: 'tie', tied });
  }
  nobody(): this {
    return this.do({ t: 'openVote', result: 'nobody' });
  }
  /** Secret vote lap: `ballots[p]` = target of seat p. */
  secret(ballots: Record<number, number>): this {
    this.do({ t: 'startSecret' });
    while (this.s.phase.k === 'secretVote') {
      const p = this.s.phase.order[this.s.phase.i];
      assert.ok(ballots[p] !== undefined, `no ballot for seat ${p}`);
      this.do({ t: 'ballot', p, target: ballots[p] });
    }
    return this;
  }

  get winner() {
    return this.s.winner;
  }
  night_(): ReturnType<typeof currentNight> {
    return currentNight(this.s);
  }

  /** Replay from the saved action log must give the identical state. */
  checkReplay(): this {
    assert.deepEqual(replay(JSON.parse(JSON.stringify(this.saved))), this.s, 'replay differs');
    return this;
  }
}

export { checkWin };
