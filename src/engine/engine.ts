// Garlicville rules engine: a pure state machine. `apply(state, action)` returns a new state or an error and never
// mutates its input. Every rule here is written in DESIGN.md first; section numbers are given next to the code.

import type {
  Action, ApplyResult, Cause, Deal, GameState, NightRecord, Phase, Role, Setup, StepId, Winner,
} from './types.ts';
import { validateSetup } from './setup.ts';

class RuleError extends Error {}
const fail = (code: string): never => {
  throw new RuleError(code);
};

// ---------- small queries (exported for the UI and the tests) ----------

export const isAlive = (s: GameState, p: number): boolean => p >= 0 && p < s.players.length && s.players[p].alive;
export const living = (s: GameState): number[] => s.players.flatMap((x, i) => (x.alive ? [i] : []));
export const seatOf = (s: GameState, role: Role): number => s.players.findIndex((x) => x.role === role);
export const isVampire = (s: GameState, p: number): boolean => s.players[p]?.role === 'vampire';
export const partnerOf = (s: GameState, p: number): number | null =>
  s.lovers ? (s.lovers[0] === p ? s.lovers[1] : s.lovers[1] === p ? s.lovers[0] : null) : null;
export const currentNight = (s: GameState): NightRecord => s.nights[s.nights.length - 1];

/** Living seats in seating order starting at `start` (or the next living seat after it). */
export function livingFrom(s: GameState, start: number): number[] {
  const n = s.players.length;
  const out: number[] = [];
  for (let k = 0; k < n; k++) {
    const p = (start + k) % n;
    if (s.players[p].alive) out.push(p);
  }
  return out;
}

/** The player the Doctor may not protect tonight (DESIGN §5.2): the one protected on the previous night. */
export function doctorBlocked(s: GameState): number | null {
  const prev = s.nights[s.nights.length - 2];
  return prev ? prev.protect : null;
}

/** What a phone-mode night turn asks the player (DESIGN §6.1). */
export type TurnKind = 'vampire' | 'doctor' | 'seer' | 'witch' | 'hunch';
export function turnKind(s: GameState, p: number): TurnKind {
  const r = s.players[p].role;
  if (r === 'vampire' || r === 'doctor' || r === 'seer') return r;
  if (r === 'witch' && (s.witch.rescue || s.witch.poison)) return 'witch';
  return 'hunch';
}

/** DESIGN §9.1 conditions 2–3 (the Jester win is decided at the banishment itself). */
export function checkWin(s: GameState): Winner | null {
  let v = 0;
  let o = 0;
  for (const x of s.players) if (x.alive) x.role === 'vampire' ? v++ : o++;
  if (v === 0) return 'village';
  if (v >= o) return 'vampires';
  return null;
}

/** Phone-mode pack choice (DESIGN §5.1): most votes; a tie goes to the tied target picked most recently. */
export function tallyVampireVotes(votes: { p: number; target: number }[]): number {
  const count = new Map<number, number>();
  const last = new Map<number, number>();
  votes.forEach((v, i) => {
    count.set(v.target, (count.get(v.target) ?? 0) + 1);
    last.set(v.target, i);
  });
  let best = -1;
  for (const [t, c] of count) {
    const b = count.get(best) ?? 0;
    if (c > b || (c === b && last.get(t)! > last.get(best)!)) best = t;
  }
  return best;
}

// ---------- creation ----------

export function newGame(setup: Setup, deal: Deal): GameState {
  const errs = validateSetup(setup);
  if (errs.length) throw new Error(`invalid setup: ${errs.join(',')}`);
  const n = setup.players.length;
  const want: Role[] = [
    ...Array<Role>(setup.vampires).fill('vampire'),
    ...setup.roles,
    ...Array<Role>(n - setup.vampires - setup.roles.length).fill('villager'),
  ].sort();
  if (deal.roles.length !== n || deal.roles.slice().sort().join() !== want.join()) throw new Error('deal does not match setup');
  if (!Number.isInteger(deal.start) || deal.start < 0 || deal.start >= n) throw new Error('bad deal start');
  return {
    setup: structuredClone(setup),
    deal: structuredClone(deal),
    players: setup.players.map((name, i) => ({ name: name.trim(), role: deal.roles[i], alive: true })),
    lovers: null,
    phase: { k: 'reveal', order: Array.from({ length: n }, (_, i) => i), i: 0 },
    nightStart: deal.start,
    nights: [],
    witch: { rescue: true, poison: true },
    res: null,
    events: [],
    shots: [],
    winner: null,
  };
}

// ---------- apply ----------

// The state is plain JSON (it is what gets saved), so a JSON round trip is a full, fast deep copy.
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

export function apply(state: GameState, a: Action): ApplyResult {
  const s = clone(state);
  try {
    step(s, a);
  } catch (e) {
    if (e instanceof RuleError) return { ok: false, error: e.message };
    throw e;
  }
  return { ok: true, state: s };
}

function step(s: GameState, a: Action): void {
  const ph = s.phase;
  switch (ph.k) {
    case 'reveal':
      return onReveal(s, ph, a);
    case 'nightTurn':
      return onTurn(s, ph, a);
    case 'nightStep':
      return onStep(s, ph, a);
    case 'announce':
      if (a.t !== 'ack') fail('wrongAction');
      return onAck(s, ph);
    case 'hunter':
      if (a.t !== 'shoot') fail('wrongAction');
      return onShoot(s, ph, (a as { target: number }).target);
    case 'day':
      return onDay(s, ph, a);
    case 'secretVote':
      return onBallot(s, ph, a);
    case 'end':
      fail('gameOver');
  }
}

const validPair = (s: GameState, pair: unknown): pair is [number, number] =>
  Array.isArray(pair) && pair.length === 2 && pair[0] !== pair[1] && pair.every((p) => Number.isInteger(p) && isAlive(s, p));

const noInput = (a: { pick?: number | null; pair?: unknown; rescue?: boolean }) =>
  (a.pick === undefined || a.pick === null) && a.pair === undefined && !a.rescue;

function needLiving(s: GameState, p: unknown, code = 'badTarget'): number {
  if (typeof p !== 'number' || !Number.isInteger(p) || !isAlive(s, p)) fail(code);
  return p as number;
}

// DESIGN §4.1, §6.3
function onReveal(s: GameState, ph: Extract<Phase, { k: 'reveal' }>, a: Action) {
  if (a.t !== 'reveal') fail('wrongAction');
  const ar = a as Extract<Action, { t: 'reveal' }>;
  if (ar.p !== ph.order[ph.i]) fail('notYourTurn');
  const cupidNow = s.setup.narrator === 'phone' && s.players[ar.p].role === 'cupid';
  if (cupidNow) {
    if (!validPair(s, ar.lovers)) fail('badLovers');
    s.lovers = [ar.lovers![0], ar.lovers![1]];
  } else if (ar.lovers !== undefined) fail('unexpectedLovers');
  ph.i++;
  if (ph.i === ph.order.length) startNight(s, 1);
}

function startNight(s: GameState, n: number) {
  if (s.winner || checkWin(s)) throw new Error('night started with a winner');
  if (n > 1) s.nightStart = livingFrom(s, (s.nightStart + 1) % s.players.length)[0];
  s.nights.push({ n, vampireVotes: [], protect: null, seer: null, rescue: false, poison: null, hunches: [] });
  if (s.setup.narrator === 'phone') {
    s.phase = { k: 'nightTurn', n, order: livingFrom(s, s.nightStart), i: 0 };
    return;
  }
  const has = (r: string) => (s.setup.roles as string[]).includes(r);
  const steps: StepId[] = [];
  if (n === 1 && has('cupid')) steps.push('cupid', 'lovers');
  if (n === 1) steps.push('vampiresMeet');
  if (has('seer')) steps.push('seer');
  if (has('doctor')) steps.push('doctor');
  steps.push('vampires');
  if (has('witch')) steps.push('witch');
  s.phase = { k: 'nightStep', n, steps, i: 0 };
}

// DESIGN §6.1 (phone-mode night turn)
function onTurn(s: GameState, ph: Extract<Phase, { k: 'nightTurn' }>, a: Action) {
  if (a.t !== 'turn') fail('wrongAction');
  const at = a as Extract<Action, { t: 'turn' }>;
  const p = at.p;
  if (p !== ph.order[ph.i]) fail('notYourTurn');
  const rec = currentNight(s);
  const kind = turnKind(s, p);
  if (at.rescue && kind !== 'witch') fail('notWitch');
  switch (kind) {
    case 'vampire': {
      const t = needLiving(s, at.pick);
      if (isVampire(s, t)) fail('targetIsVampire');
      rec.vampireVotes.push({ p, target: t });
      break;
    }
    case 'doctor': {
      const t = needLiving(s, at.pick);
      if (t === doctorBlocked(s)) fail('sameAsLastNight');
      rec.protect = t;
      break;
    }
    case 'seer': {
      const t = needLiving(s, at.pick);
      if (t === p) fail('self');
      rec.seer = { target: t, isVampire: isVampire(s, t) };
      break;
    }
    case 'witch': {
      if (at.rescue && !s.witch.rescue) fail('rescueUsed');
      if (at.pick !== null && at.pick !== undefined) {
        if (!s.witch.poison) fail('poisonUsed');
        const t = needLiving(s, at.pick);
        if (t === p) fail('self');
        rec.poison = t;
      }
      rec.rescue = !!at.rescue;
      break;
    }
    case 'hunch': {
      const t = needLiving(s, at.pick);
      if (t === p) fail('self');
      rec.hunches.push({ p, target: t });
      break;
    }
  }
  ph.i++;
  if (ph.i === ph.order.length) resolveNight(s);
}

// DESIGN §4.2, §10 (human-narrator night script)
function onStep(s: GameState, ph: Extract<Phase, { k: 'nightStep' }>, a: Action) {
  if (a.t !== 'step') fail('wrongAction');
  const as = a as Extract<Action, { t: 'step' }>;
  const id = ph.steps[ph.i];
  if (as.step !== id) fail('wrongStep');
  const rec = currentNight(s);
  const acting = (role: Role) => {
    const p = seatOf(s, role);
    return p >= 0 && s.players[p].alive ? p : -1;
  };
  if (id !== 'cupid' && as.pair !== undefined) fail('unexpectedPair');
  if (id !== 'witch' && as.rescue) fail('notWitch');
  switch (id) {
    case 'cupid':
      if (as.pick !== undefined && as.pick !== null) fail('unexpectedPick');
      if (!validPair(s, as.pair)) fail('badLovers');
      s.lovers = [as.pair![0], as.pair![1]];
      break;
    case 'lovers':
    case 'vampiresMeet':
      if (!noInput(as)) fail('unexpectedPick');
      break;
    case 'seer': {
      const p = acting('seer');
      if (p < 0) {
        if (!noInput(as)) fail('roleOut');
        break;
      }
      const t = needLiving(s, as.pick);
      if (t === p) fail('self');
      rec.seer = { target: t, isVampire: isVampire(s, t) };
      break;
    }
    case 'doctor': {
      const p = acting('doctor');
      if (p < 0) {
        if (!noInput(as)) fail('roleOut');
        break;
      }
      const t = needLiving(s, as.pick);
      if (t === doctorBlocked(s)) fail('sameAsLastNight');
      rec.protect = t;
      break;
    }
    case 'vampires': {
      const t = needLiving(s, as.pick);
      if (isVampire(s, t)) fail('targetIsVampire');
      rec.vampireVotes = [{ p: -1, target: t }];
      break;
    }
    case 'witch': {
      const p = acting('witch');
      if (p < 0 || (!s.witch.rescue && !s.witch.poison)) {
        if (!noInput(as)) fail('roleOut');
        break;
      }
      const victim = rec.vampireVotes[0].target;
      if (as.rescue && !s.witch.rescue) fail('rescueUsed');
      if (as.pick !== null && as.pick !== undefined) {
        if (!s.witch.poison) fail('poisonUsed');
        const t = needLiving(s, as.pick);
        if (t === p) fail('self');
        if (as.rescue && t === victim) fail('rescueAndPoisonSame');
        rec.poison = t;
      }
      rec.rescue = !!as.rescue;
      break;
    }
  }
  ph.i++;
  if (ph.i === ph.steps.length) resolveNight(s);
}

// DESIGN §5.1, §5.2, §5.4, §6.4, §4.3
function resolveNight(s: GameState) {
  const rec = currentNight(s);
  const phone = s.setup.narrator === 'phone';
  const victim = phone ? tallyVampireVotes(rec.vampireVotes) : rec.vampireVotes[0].target;
  if (victim < 0 || !isAlive(s, victim) || isVampire(s, victim)) throw new Error('no valid vampire victim');
  rec.victim = victim;
  let bitten = rec.protect !== victim;
  rec.rescueSpent = false;
  if (rec.rescue) {
    if (!phone) {
      // Human mode: the Witch chose to rescue the victim she was shown; the potion is used even if the Doctor
      // already protected them.
      bitten = false;
      rec.rescueSpent = true;
    } else if (bitten && rec.poison !== victim) {
      // Phone mode, armed rescue: used up only if it is what saves the victim.
      bitten = false;
      rec.rescueSpent = true;
    }
  }
  if (rec.rescueSpent) s.witch.rescue = false;
  if (rec.poison !== null) s.witch.poison = false;
  const outs: { p: number; cause: Cause }[] = [];
  if (bitten) outs.push({ p: victim, cause: 'bite' });
  if (rec.poison !== null && !(bitten && rec.poison === victim)) outs.push({ p: rec.poison, cause: 'poison' });
  outs.sort((x, y) => x.p - y.p);
  startResolution(s, outs, 'night', rec.n, 'day', 'dawn');
}

// ---------- resolution (DESIGN §8) ----------

function startResolution(
  s: GameState,
  outs: { p: number; cause: Cause }[],
  phase: 'night' | 'day',
  n: number,
  next: 'day' | 'night',
  kind: 'dawn' | 'banish',
  tally?: number[],
) {
  s.res = { queue: outs, phase, n, pendingShots: [], next };
  const newly = runQueue(s);
  // Dawn names everyone in seating order so heartbreak and poison cannot be told apart (DESIGN §4.3).
  if (kind === 'dawn') newly.sort((x, y) => x - y);
  s.phase = { k: 'announce', kind, n, outs: newly, ...(tally ? { tally } : {}) };
}

function runQueue(s: GameState): number[] {
  const res = s.res!;
  const newly: number[] = [];
  let guard = 0;
  while (res.queue.length) {
    if (++guard > 1000) throw new Error('resolution did not terminate');
    const { p, cause } = res.queue.shift()!;
    if (!s.players[p].alive) continue;
    s.players[p].alive = false;
    s.players[p].out = { cause, phase: res.phase, n: res.n };
    s.events.push({ t: 'out', n: res.n, p });
    newly.push(p);
    const partner = partnerOf(s, p);
    if (partner !== null && s.players[partner].alive) res.queue.push({ p: partner, cause: 'heartbreak' });
    if (s.players[p].role === 'hunter') res.pendingShots.push(p);
  }
  return newly;
}

function onAck(s: GameState, ph: Extract<Phase, { k: 'announce' }>) {
  if (ph.kind === 'noBanish') return startNight(s, ph.n + 1);
  const res = s.res;
  if (!res) throw new Error('announce without resolution');
  // The Hunter's last stand always comes before the win check (DESIGN §9.2); with nobody left there is no shot.
  if (res.pendingShots.length && living(s).length === 0) res.pendingShots = [];
  if (res.pendingShots.length) {
    s.phase = { k: 'hunter', hunter: res.pendingShots[0], n: res.n };
    return;
  }
  s.res = null;
  const w = checkWin(s);
  if (w) {
    s.winner = w;
    s.phase = { k: 'end', winner: w };
  } else if (res.next === 'day') {
    s.phase = { k: 'day', n: res.n, round: 1, candidates: null };
  } else {
    startNight(s, res.n + 1);
  }
}

// DESIGN §5.3
function onShoot(s: GameState, ph: Extract<Phase, { k: 'hunter' }>, target: number) {
  const t = needLiving(s, target);
  const res = s.res!;
  res.pendingShots.shift();
  s.shots.push({ hunter: ph.hunter, target: t });
  s.events.push({ t: 'shot', n: ph.n, p: ph.hunter, target: t });
  res.queue.push({ p: t, cause: 'hunter' });
  const newly = runQueue(s);
  s.phase = { k: 'announce', kind: 'shot', n: ph.n, outs: newly };
}

// ---------- day (DESIGN §7) ----------

function onDay(s: GameState, ph: Extract<Phase, { k: 'day' }>, a: Action) {
  const inCands = (p: number) => ph.candidates === null || ph.candidates.includes(p);
  if (a.t === 'startSecret') {
    if (s.setup.vote !== 'secret') fail('wrongVoteMode');
    s.phase = {
      k: 'secretVote', n: ph.n, round: ph.round, candidates: ph.candidates,
      order: livingFrom(s, s.nightStart), i: 0, ballots: [],
    };
    return;
  }
  if (a.t !== 'openVote') fail('wrongAction');
  if (s.setup.vote !== 'open') fail('wrongVoteMode');
  const av = a as Extract<Action, { t: 'openVote' }>;
  if (av.result === 'banish') {
    const t = needLiving(s, av.target);
    if (!inCands(t)) fail('notACandidate');
    return banish(s, ph.n, t);
  }
  if (av.result === 'tie') {
    const tied = av.tied;
    if (!Array.isArray(tied) || tied.length < 2 || new Set(tied).size !== tied.length) fail('badTie');
    for (const p of tied) if (!inCands(needLiving(s, p))) fail('notACandidate');
    if (ph.round === 1) {
      s.phase = { k: 'day', n: ph.n, round: 2, candidates: tied.slice().sort((x, y) => x - y) };
      return;
    }
    return noBanish(s, ph.n);
  }
  if (av.result === 'nobody') return noBanish(s, ph.n);
  fail('badVote');
}

function onBallot(s: GameState, ph: Extract<Phase, { k: 'secretVote' }>, a: Action) {
  if (a.t !== 'ballot') fail('wrongAction');
  const ab = a as Extract<Action, { t: 'ballot' }>;
  if (ab.p !== ph.order[ph.i]) fail('notYourTurn');
  const t = needLiving(s, ab.target);
  if (t === ab.p) fail('self');
  if (ph.candidates !== null && !ph.candidates.includes(t)) fail('notACandidate');
  ph.ballots.push({ p: ab.p, target: t });
  ph.i++;
  if (ph.i < ph.order.length) return;
  const tally = new Array(s.players.length).fill(0);
  for (const b of ph.ballots) tally[b.target]++;
  const max = Math.max(...tally);
  const top = tally.flatMap((c, i) => (c === max ? [i] : []));
  if (top.length === 1) return banish(s, ph.n, top[0], tally);
  s.events.push({ t: 'banishVote', n: ph.n, tally });
  if (ph.round === 1) s.phase = { k: 'day', n: ph.n, round: 2, candidates: top };
  else noBanish(s, ph.n, tally);
}

function banish(s: GameState, n: number, t: number, tally?: number[]) {
  s.events.push({ t: 'banishVote', n, target: t, ...(tally ? { tally } : {}) });
  if (s.players[t].role === 'jester') {
    // DESIGN §5.7: the game ends at once; nothing else is resolved.
    s.players[t].alive = false;
    s.players[t].out = { cause: 'banish', phase: 'day', n };
    s.events.push({ t: 'out', n, p: t });
    s.winner = 'jester';
    s.phase = { k: 'end', winner: 'jester' };
    return;
  }
  startResolution(s, [{ p: t, cause: 'banish' }], 'day', n, 'night', 'banish', tally);
}

function noBanish(s: GameState, n: number, tally?: number[]) {
  s.events.push({ t: 'noBanish', n });
  s.phase = { k: 'announce', kind: 'noBanish', n, outs: [], ...(tally ? { tally } : {}) };
}

// ---------- results ----------

export function teamOf(role: Role): 'village' | 'vampires' | 'none' {
  return role === 'vampire' ? 'vampires' : role === 'jester' ? 'none' : 'village';
}

/** Seats that won (DESIGN §9.2): the whole winning team, living or out; the Jester wins alone. */
export function winners(s: GameState): number[] {
  if (!s.winner) return [];
  return s.players.flatMap((x, i) => {
    if (s.winner === 'jester') return x.role === 'jester' ? [i] : [];
    return teamOf(x.role) === s.winner ? [i] : [];
  });
}
