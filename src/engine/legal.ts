// Every legal action in a state. Used by the randomized simulation and by the UI to grey out invalid choices.
// It is written independently of the validation in engine.ts on purpose: the tests check that both agree.

import type { Action, GameState } from './types.ts';
import { currentNight, doctorBlocked, isVampire, living, seatOf, turnKind } from './engine.ts';

/** Valid single picks for the current private turn / step (empty when the turn takes no pick). */
export function validPicks(s: GameState): number[] {
  const ph = s.phase;
  const alive = living(s);
  if (ph.k === 'nightTurn') {
    const p = ph.order[ph.i];
    switch (turnKind(s, p)) {
      case 'vampire':
        return alive.filter((t) => !isVampire(s, t));
      case 'doctor':
        return alive.filter((t) => t !== doctorBlocked(s));
      case 'witch':
        return s.witch.poison ? alive.filter((t) => t !== p) : [];
      default:
        return alive.filter((t) => t !== p);
    }
  }
  if (ph.k === 'nightStep') {
    const actor = (r: 'seer' | 'doctor' | 'witch') => {
      const p = seatOf(s, r);
      return p >= 0 && s.players[p].alive ? p : -1;
    };
    switch (ph.steps[ph.i]) {
      case 'seer': {
        const p = actor('seer');
        return p < 0 ? [] : alive.filter((t) => t !== p);
      }
      case 'doctor':
        return actor('doctor') < 0 ? [] : alive.filter((t) => t !== doctorBlocked(s));
      case 'vampires':
        return alive.filter((t) => !isVampire(s, t));
      case 'witch': {
        const p = actor('witch');
        return p < 0 || !s.witch.poison ? [] : alive.filter((t) => t !== p);
      }
      default:
        return [];
    }
  }
  if (ph.k === 'hunter') return alive;
  if (ph.k === 'day') return ph.candidates ?? alive;
  if (ph.k === 'secretVote') {
    const p = ph.order[ph.i];
    return (ph.candidates ?? alive).filter((t) => t !== p);
  }
  return [];
}

const pairs = (xs: number[]): [number, number][] => xs.flatMap((a, i) => xs.slice(i + 1).map((b) => [a, b] as [number, number]));

export function legalActions(s: GameState): Action[] {
  const ph = s.phase;
  const picks = validPicks(s);
  switch (ph.k) {
    case 'reveal': {
      const p = ph.order[ph.i];
      if (s.setup.narrator === 'phone' && s.players[p].role === 'cupid') {
        return pairs(living(s)).map((lv) => ({ t: 'reveal', p, lovers: lv }));
      }
      return [{ t: 'reveal', p }];
    }
    case 'nightTurn': {
      const p = ph.order[ph.i];
      if (turnKind(s, p) !== 'witch') return picks.map((t) => ({ t: 'turn', p, pick: t }));
      const out: Action[] = [];
      for (const rescue of s.witch.rescue ? [false, true] : [false]) {
        out.push({ t: 'turn', p, pick: null, rescue });
        for (const t of picks) out.push({ t: 'turn', p, pick: t, rescue });
      }
      return out;
    }
    case 'nightStep': {
      const step = ph.steps[ph.i];
      if (step === 'cupid') return pairs(living(s)).map((pair) => ({ t: 'step', step, pair }));
      if (step === 'lovers' || step === 'vampiresMeet') return [{ t: 'step', step }];
      if (step === 'witch') {
        const w = seatOf(s, 'witch');
        if (!s.players[w].alive || (!s.witch.rescue && !s.witch.poison)) return [{ t: 'step', step, pick: null }];
        const victim = currentNight(s).vampireVotes[0].target;
        const out: Action[] = [];
        for (const rescue of s.witch.rescue ? [false, true] : [false]) {
          out.push({ t: 'step', step, pick: null, rescue });
          for (const t of picks) if (!(rescue && t === victim)) out.push({ t: 'step', step, pick: t, rescue });
        }
        return out;
      }
      if (picks.length === 0) return [{ t: 'step', step, pick: null }];
      return picks.map((t) => ({ t: 'step', step, pick: t }));
    }
    case 'announce':
      return [{ t: 'ack' }];
    case 'hunter':
      return picks.map((t) => ({ t: 'shoot', target: t }));
    case 'day': {
      if (s.setup.vote === 'secret') return [{ t: 'startSecret' }];
      const out: Action[] = picks.map((t) => ({ t: 'openVote', result: 'banish', target: t }));
      out.push({ t: 'openVote', result: 'nobody' });
      for (const pr of pairs(picks)) out.push({ t: 'openVote', result: 'tie', tied: pr });
      if (picks.length > 2) out.push({ t: 'openVote', result: 'tie', tied: picks.slice() });
      return out;
    }
    case 'secretVote': {
      const p = ph.order[ph.i];
      return picks.map((t) => ({ t: 'ballot', p, target: t }));
    }
    case 'end':
      return [];
  }
}
