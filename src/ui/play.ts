// The game itself: every screen is chosen from the engine state (`route()`), so a resumed game always lands on the
// right screen. Private moments (role reveal, night turns, secret ballots) always start at a neutral pass screen.
// Rules live in src/engine; this file only shows state and sends actions.

import { h, btn, iconBtn, svg, wait } from './dom.ts';
import { show, modal, toast, confirmEnd, screenToken } from './app.ts';
import { t, fmt, list } from '../i18n/index.ts';
import { sfx } from '../audio/sfx.ts';
import { haptic } from '../services/haptics.ts';
import { privateMode } from '../services/privacy.ts';
import { ICON, avatar, ghost, roleArt } from '../art/art.ts';
import { saveCurrent, clearCurrent, saveLastVamps, type Current } from '../meta/state.ts';
import {
  act as engineAct, apply, canUndo, undo, currentNight, doctorBlocked, isVampire, partnerOf, tallyVampireVotes,
  turnKind, validPicks, winners, deal, newGame,
  type Action, type GameState, type Role, type StepId,
} from '../engine/index.ts';
import { homeScreen, howScreen, playersScreen, roleDesc, roleSummary } from './menus.ts';

let cur: Current;
let s: GameState;
/** UI-only "intro already shown" marks, so a resumed game shows them again (harmless). */
const seen = new Set<string>();
/** True while a private screen (role / night turn / ballot / narrator sheet) is visible. */
let privateOpen = false;
const setPrivate = (v: boolean) => {
  privateOpen = v;
  privateMode.on = v;
};
/** Human narrator + secret vote: after the lap the phone must go back to the narrator before anything else. */
let needNarratorPass = false;
/** Minimum length of a phone-mode private turn (DESIGN §6.1). Test builds may shorten it. */
export const timing = { minTurnMs: 12000, countdownMs: 800 };

export function startPlay(c: Current, st: GameState) {
  cur = c;
  s = st;
  seen.clear();
  needNarratorPass = !!c.narratorPass;
  sfx.music(false);
  route();
}

/** For test hooks only. */
export const testView = () => (cur ? { cur, s } : null);

const phone = () => s.setup.narrator === 'phone';
const nameOf = (p: number) => s.players[p].name;
const roleName = (r: Role) => t(`role_${r}` as never);

/** Commits an action: engine first, then storage. Returns false (with a toast) if the engine refuses it. */
function commit(a: Action): boolean {
  const r = engineAct(cur.game, s, a);
  if ('error' in r) {
    toast(t('notPossible'));
    return false;
  }
  cur = { ...cur, game: r.game };
  s = r.state;
  saveCurrent(cur);
  return true;
}

// Leaving the app during a private moment drops back to the pass screen (DESIGN §11).
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) return;
  document.querySelectorAll('.sheet').forEach((x) => x.remove());
  if (privateOpen && cur && s.phase.k !== 'end') route();
});

// ---------- shared pieces ----------

function topBar(title: string, extra?: HTMLElement): HTMLElement {
  return h('div', { class: 'bar' }, extra ?? h('span', { class: 'bar-spacer' }), h('h1', { text: title }), iconBtn(ICON.menu, t('menu'), gameMenu));
}

async function gameMenu() {
  const v = await modal(t('menu'), '', [
    { label: t('howToPlay'), cls: 'ghost', value: 'how' },
    { label: t('endGame'), cls: 'danger', value: 'end' },
    { label: t('close'), cls: 'ghost', value: '' },
  ]);
  if (v === 'how') howScreen(route);
  if (v === 'end' && (await confirmEnd())) {
    clearCurrent();
    homeScreen();
  }
}

interface Chip {
  p: number;
  enabled: boolean;
  note?: string;
}

/** The player grid used for every pick: always every living player in seating order (same length for every role). */
function chipGrid(chips: Chip[], selected: Set<number>, onTap: (p: number) => void, self = -1): HTMLElement {
  return h('div', { class: 'chips' }, ...chips.map((c) => {
    const b = h('button', { class: 'chip' + (selected.has(c.p) ? ' on' : ''), type: 'button', 'aria-pressed': String(selected.has(c.p)) },
      svg(avatar(cur.looks[c.p]), 'chip-av'),
      h('span', { class: 'chip-name', text: nameOf(c.p) }),
      c.note || c.p === self ? h('span', { class: 'chip-note', text: c.note ?? t('you') }) : null);
    b.disabled = !c.enabled;
    b.addEventListener('click', () => {
      sfx.tap();
      haptic.light();
      onTap(c.p);
    });
    return b;
  }));
}

const livingSeats = () => s.players.flatMap((x, i) => (x.alive ? [i] : []));

/** Pass screen: nothing private on it. */
function passScreen(p: number, onOpen: () => void, intro?: HTMLElement) {
  setPrivate(false);
  const el = h('div', {},
    topBar(''),
    h('div', { class: 'pass' },
      intro ?? null,
      h('p', { class: 'eyebrow', text: t('passTo') }),
      svg(avatar(cur.looks[p], 'sleepy'), 'pass-av'),
      h('p', { class: 'big-name', text: nameOf(p) }),
      h('p', { class: 'muted center', text: t('passHint', { name: nameOf(p) }) }),
    ),
    h('div', { class: 'footer' }, btn(t('itsMe', { name: nameOf(p) }), () => {
      sfx.pass();
      haptic.medium();
      onOpen();
    }, 'primary big')),
  );
  show('pass', el);
}

/**
 * A private turn in two steps with a fixed minimum length (phone mode), the same shape for every role:
 * step 1 = `first` (must call `toStep2` when confirmed), step 2 = info, then Done after the ring fills.
 */
function privateTurn(title: string, first: (toStep2: (info: HTMLElement, onDone: () => void) => void) => HTMLElement, minMs: number) {
  setPrivate(true);
  const t0 = performance.now();
  let timer = 0;
  const body = h('div', { class: 'scroll turn' });
  const footer = h('div', { class: 'footer' });
  const el = h('div', {}, h('div', { class: 'bar' }, h('span', { class: 'bar-spacer' }), h('h1', { text: title }), h('span', { class: 'bar-spacer' })), body, footer);
  body.append(first((info, onDone) => {
    haptic.turn();
    body.replaceChildren(info);
    const done = btn(t('doneNext'), () => {
      if (performance.now() - t0 < minMs) return;
      clearInterval(timer);
      haptic.turn();
      setPrivate(false);
      onDone();
    }, 'primary big ring');
    const hint = h('p', { class: 'muted center small', text: t('waitRing') });
    const tick = () => {
      const k = Math.min(1, (performance.now() - t0) / Math.max(1, minMs));
      done.style.setProperty('--k', String(k));
      done.disabled = k < 1;
      hint.hidden = k >= 1;
    };
    timer = window.setInterval(tick, 100);
    tick();
    footer.replaceChildren(hint, done);
  }));
  show('turn', el, () => {
    setPrivate(false);
    clearInterval(timer);
  });
}

function roleCard(p: number): HTMLElement {
  const r = s.players[p].role;
  const goal = r === 'vampire' ? t('goal_vampires') : r === 'jester' ? t('goal_jester') : t('goal_village');
  return h('div', { class: 'role-card' },
    svg(roleArt(r), 'role-art'),
    h('p', { class: 'eyebrow', text: t('youAre') }),
    h('h2', { class: 'role-name', text: roleName(r) }),
    h('p', { class: 'role-desc', text: roleDesc(r, s.setup.narrator) }),
    h('p', { class: 'role-goal', text: goal }));
}

/** Press-and-hold card: the role is only in the DOM while the finger is down. */
function holdCard(p: number, onFirstPeek: () => void): HTMLElement {
  const box = h('div', { class: 'hold-card', role: 'button', tabindex: 0, 'aria-label': t('holdToSee') });
  const closed = () => box.replaceChildren(svg(ICON.eye, 'hold-eye'), h('p', { text: t('holdToSee') }));
  let peeked = false;
  const open = (e: Event) => {
    e.preventDefault();
    box.classList.add('open');
    box.replaceChildren(roleCard(p));
    haptic.light();
    if (!peeked) {
      peeked = true;
      onFirstPeek();
    }
  };
  const close = () => {
    box.classList.remove('open');
    closed();
  };
  box.addEventListener('pointerdown', open);
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) box.addEventListener(ev, close);
  box.addEventListener('keydown', (e) => (e as KeyboardEvent).key === ' ' && open(e));
  box.addEventListener('keyup', close);
  closed();
  return box;
}

/** "Pass the phone to the narrator": nothing private on it. */
function narratorPass(then: () => void) {
  setPrivate(false);
  const el = h('div', {}, topBar(''), h('div', { class: 'pass' }, h('p', { class: 'eyebrow', text: t('passTo') }), h('p', { class: 'big-name', text: t('narratorTitle') })),
    h('div', { class: 'footer' }, btn(t('continue'), then, 'primary big')));
  show('pass', el);
}

// ---------- router ----------

function route() {
  const ph = s.phase;
  if (needNarratorPass && s.setup.narrator === 'human' && ph.k !== 'secretVote') {
    return narratorPass(() => {
      needNarratorPass = false;
      cur = { ...cur, narratorPass: false };
      saveCurrent(cur);
      route();
    });
  }
  switch (ph.k) {
    case 'reveal':
      return passScreen(ph.order[ph.i], () => revealTurn(ph.order[ph.i]));
    case 'nightTurn': {
      const key = `night${ph.n}`;
      if (ph.i === 0 && !seen.has(key)) return nightIntro(ph.n, ph.order[0], key);
      return passScreen(ph.order[ph.i], () => nightTurn(ph.order[ph.i]));
    }
    case 'nightStep':
      return narratorStep();
    case 'announce':
      return announce();
    case 'hunter':
      return hunterScreen();
    case 'day':
      return dayScreen();
    case 'secretVote': {
      const key = `vote${ph.n}.${ph.round}`;
      if (ph.i === 0 && !seen.has(key)) return secretIntro(key);
      return passScreen(ph.order[ph.i], () => ballotTurn(ph.order[ph.i]));
    }
    case 'end':
      return endScreen();
  }
}

// ---------- role reveal (DESIGN §4.1, §6.3) ----------

function revealTurn(p: number) {
  const r = s.players[p].role;
  const minMs = phone() ? timing.minTurnMs : 0;
  privateTurn(s.players[p].name, (toStep2) => {
    const next = btn(t('next'), () => step2(), 'primary big');
    next.disabled = true;
    const step2 = () => {
      if (r === 'cupid' && phone()) return cupidPick();
      toStep2(revealInfo(p), () => commit({ t: 'reveal', p }) && route());
    };
    const cupidPick = () => {
      const sel = new Set<number>();
      const grid = h('div', {});
      const ok = btn(t('confirm'), () => {
        const pair = [...sel] as [number, number];
        toStep2(h('div', { class: 'info' }, h('p', { class: 'info-big', text: t('loversChosen', { a: nameOf(pair[0]), b: nameOf(pair[1]) }) })), () => commit({ t: 'reveal', p, lovers: pair }) && route());
      }, 'primary big');
      const draw = () => {
        grid.replaceChildren(chipGrid(livingSeats().map((q) => ({ p: q, enabled: true })), sel, (q) => {
          if (sel.has(q)) sel.delete(q);
          else if (sel.size < 2) sel.add(q);
          draw();
        }, p));
        ok.disabled = sel.size !== 2;
      };
      draw();
      const box = (next.parentElement as HTMLElement).parentElement!;
      box.replaceChildren(h('h2', { class: 'q', text: t('cupidPick') }), h('p', { class: 'muted', text: t('cupidPickHint') }), grid, ok);
    };
    return h('div', { class: 'stack' }, holdCard(p, () => (next.disabled = false)), h('div', {}, next));
  }, minMs);
}

function revealInfo(p: number): HTMLElement {
  const r = s.players[p].role;
  const lines: string[] = [];
  if (r === 'vampire') {
    const pack = s.players.flatMap((x, i) => (x.role === 'vampire' && i !== p ? [x.name] : []));
    lines.push(pack.length ? t('yourPack', { names: list(pack) }) : t('packAlone'));
  }
  // Step 2 stays on screen without holding, so it shows no role art or role name (DESIGN §6.1, §6.3).
  lines.push(t('revealDone'));
  return h('div', { class: 'info' }, svg(ICON.moon, 'info-moon'), ...lines.map((l) => h('p', { class: 'info-big', text: l })));
}

// ---------- phone-narrator night (DESIGN §6) ----------

function nightIntro(n: number, first: number, key: string) {
  setPrivate(false);
  sfx.night();
  const el = h('div', { class: 'night-bg' },
    topBar(t('turnTitle', { n })),
    h('div', { class: 'scroll center-col' },
      svg(ICON.moon, 'big-moon'),
      h('h2', { class: 'title-xl', text: t('nightFalls', { n }) }),
      h('p', { class: 'center', text: t('nightIntro') })),
    h('div', { class: 'footer' }, btn(t('nightStartWith', { name: nameOf(first) }), () => {
      seen.add(key);
      route();
    }, 'primary big')),
  );
  show('night', el);
}

function nightTurn(p: number) {
  const n = (s.phase as { n: number }).n;
  const kind = turnKind(s, p);
  const role = s.players[p].role;
  const picks = new Set(validPicks(s));
  const blocked = doctorBlocked(s);
  privateTurn(t('turnTitle', { n }), (toStep2) => {
    const sel = new Set<number>();
    let rescue = false;
    const grid = h('div', {});
    const confirm = btn(t('confirm'), () => submit(), 'primary big');
    const notes = (q: number) => {
      if (kind === 'vampire' && isVampire(s, q)) return t('fellowVampire');
      if (kind === 'doctor' && q === blocked) return t('protectedLastNight');
      return undefined;
    };
    const draw = () => {
      grid.replaceChildren(chipGrid(livingSeats().map((q) => ({ p: q, enabled: picks.has(q), note: notes(q) })), sel, (q) => {
        if (sel.has(q)) sel.delete(q);
        else {
          sel.clear();
          sel.add(q);
        }
        draw();
      }, p));
      confirm.disabled = kind !== 'witch' && sel.size !== 1;
    };
    const submit = () => {
      const pick = sel.size ? [...sel][0] : null;
      const a: Action = kind === 'witch' ? { t: 'turn', p, pick, rescue } : { t: 'turn', p, pick };
      // Dry run: the action is only committed on Done, so a half-finished turn is never saved (DESIGN §11).
      const r = apply(s, a);
      if (!r.ok) return toast(t('notPossible'));
      toStep2(turnInfo(p, kind, a, r.state), () => commit(a) && route());
    };
    draw();
    const head: (HTMLElement | null)[] = [h('p', { class: 'role-line', text: `${t('youAre')} ${roleName(role)}` })];
    const q = { vampire: 'q_vampire', doctor: 'q_doctor', seer: 'q_seer', witch: 'q_witch', hunch: 'q_hunch' } as const;
    head.push(h('h2', { class: 'q', text: t(q[kind]) }));
    if (kind === 'hunch') head.push(h('p', { class: 'muted', text: t('hunchNote') }));
    if (kind === 'vampire') {
      const votes = currentNight(s).vampireVotes.map((v) => `${nameOf(v.p)} → ${nameOf(v.target)}`);
      head.push(h('p', { class: 'muted', text: votes.length ? t('packVotesSoFar', { votes: list(votes) }) : t('packFirst') }), h('p', { class: 'muted small', text: t('packTieRule') }));
    }
    if (kind === 'witch') {
      const prev = s.nights[s.nights.length - 2];
      if (prev && prev.rescue && !prev.rescueSpent && s.witch.rescue) head.push(h('p', { class: 'muted', text: t('witchKept') }));
      if (s.witch.rescue) {
        const tg = h('button', { class: 'toggle-row', type: 'button', role: 'switch', 'aria-checked': 'false' }, h('span', {}, h('b', { text: t('witchRescueArm') }), h('br'), h('small', { text: t('witchRescueArmDesc') })), h('span', { class: 'toggle' }, h('span', { class: 'toggle-knob' })));
        tg.addEventListener('click', () => {
          rescue = !rescue;
          tg.setAttribute('aria-checked', String(rescue));
          (tg.lastElementChild as HTMLElement).setAttribute('aria-checked', String(rescue));
          haptic.light();
        });
        head.push(tg);
      } else head.push(h('p', { class: 'muted', text: t('witchRescueEmpty') }));
      head.push(h('p', { class: 'muted', text: s.witch.poison ? t('witchPoisonPick') : t('witchPoisonEmpty') }));
    }
    return h('div', { class: 'stack' }, ...head, grid, confirm);
  }, timing.minTurnMs);
}

function turnInfo(p: number, kind: ReturnType<typeof turnKind>, a: Extract<Action, { t: 'turn' }>, after: GameState): HTMLElement {
  const lines: string[] = [];
  const pick = a.pick;
  if (kind === 'vampire') lines.push(t('info_vampire', { name: nameOf(tallyVampireVotes(currentNight(after).vampireVotes)) }));
  if (kind === 'doctor') lines.push(t('info_doctor', { name: nameOf(pick!) }));
  if (kind === 'seer') lines.push(isVampire(s, pick!) ? t('info_seerYes', { name: nameOf(pick!) }) : t('info_seerNo', { name: nameOf(pick!) }));
  if (kind === 'witch') {
    if (a.rescue) lines.push(t('info_witchRescue'));
    if (pick !== null && pick !== undefined) lines.push(t('info_witchPoison', { name: nameOf(pick) }));
    if (!a.rescue && (pick === null || pick === undefined)) lines.push(t('info_witchNothing'));
  }
  if (kind === 'vampire') {
    const pack = s.players.flatMap((x, i) => (x.role === 'vampire' && i !== p ? [x.name] : []));
    lines.push(pack.length ? t('yourPack', { names: list(pack) }) : t('packAlone'));
  }
  if (kind === 'hunch') lines.push(t('info_hunch'));
  const partner = partnerOf(s, p);
  if (partner !== null) lines.push(t('info_lover', { name: nameOf(partner) }));
  return h('div', { class: 'info' }, svg(ICON.moon, 'info-moon'), ...lines.map((l, i) => h('p', { class: i === 0 ? 'info-big' : 'info-line', text: l })));
}

// ---------- human-narrator night (DESIGN §4.2, §10) ----------

function narratorSheetBtn(): HTMLElement {
  const b = h('button', { class: 'sheet-btn', type: 'button', 'aria-label': t('narratorSheetHold') }, svg(ICON.users, 'ic'), h('span', { text: t('narratorSheet') }));
  const panel = h('div', { class: 'sheet' });
  const open = (e: Event) => {
    e.preventDefault();
    setPrivate(true);
    panel.replaceChildren(h('h2', { text: t('narratorSheetTitle') }), h('ol', { class: 'sheet-list' }, ...s.players.map((x, i) => h('li', { class: x.alive ? '' : 'out' },
      svg(x.alive ? avatar(cur.looks[i]) : ghost(cur.looks[i]), 'sheet-av'), h('span', { text: x.name }), h('b', { text: roleName(x.role) }),
      s.lovers?.includes(i) ? svg(ICON.heart, 'ic heart') : null))));
    document.body.append(panel);
  };
  const close = () => {
    setPrivate(false);
    panel.remove();
  };
  b.addEventListener('pointerdown', open);
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(ev, close);
  return b;
}

const STEP_LINES: Record<StepId, string> = { cupid: 's_cupid', lovers: 's_lovers', vampiresMeet: 's_vampiresMeet', seer: 's_seer', doctor: 's_doctor', vampires: 's_vampires', witch: 's_witch' };

function narratorStep() {
  setPrivate(false);
  const ph = s.phase as Extract<GameState['phase'], { k: 'nightStep' }>;
  const step = ph.steps[ph.i];
  const last = ph.i === ph.steps.length - 1;
  if (ph.n === 1 && ph.i === 0 && !seen.has('narrator')) {
    // After the reveal lap the phone goes back to the narrator.
    seen.add('narrator');
    return narratorPass(() => narratorStep());
  }
  if (ph.i === 0) sfx.night();
  const actor = (r: Role) => s.players.findIndex((x) => x.role === r);
  const alive = (r: Role) => {
    const p = actor(r);
    return p >= 0 && s.players[p].alive;
  };
  const sel = new Set<number>();
  let rescue = false;
  const inputs = h('div', { class: 'stack' });
  const doLine = h('p', { class: 'do-line' });
  const nextBtn = btn(last ? t('dawnBtn') : t('next'), () => submit(), 'primary big');
  let needs: 'none' | 'one' | 'two' | 'witch' = 'none';
  const picks = new Set(validPicks(s));
  const rec = currentNight(s);
  const victim = rec.vampireVotes[0]?.target ?? -1;

  const grid = (max: 1 | 2, notes?: (p: number) => string | undefined) => {
    const g = h('div', {});
    const draw = () => {
      g.replaceChildren(chipGrid(livingSeats().map((q) => ({ p: q, enabled: max === 2 || picks.has(q), note: notes?.(q) })), sel, (q) => {
        if (sel.has(q)) sel.delete(q);
        else {
          if (max === 1) sel.clear();
          if (sel.size < max) sel.add(q);
        }
        draw();
        refresh();
      }));
    };
    draw();
    return g;
  };
  const refresh = () => {
    nextBtn.disabled = (needs === 'one' && sel.size !== 1) || (needs === 'two' && sel.size !== 2) || (needs === 'witch' && rescue && sel.has(victim));
    if (step === 'seer' && needs === 'one' && sel.size === 1) {
      const q = [...sel][0];
      doLine.textContent = isVampire(s, q) ? t('seerAnswerYes', { name: nameOf(q) }) : t('seerAnswerNo', { name: nameOf(q) });
      doLine.classList.add('answer');
    }
  };

  const outLine = (r: Role) => t('roleOutLine', { role: roleName(r) });
  switch (step) {
    case 'cupid':
      needs = 'two';
      doLine.textContent = t('do_cupid');
      inputs.append(grid(2));
      break;
    case 'lovers':
      doLine.textContent = t('do_lovers', { a: nameOf(s.lovers![0]), b: nameOf(s.lovers![1]) });
      break;
    case 'vampiresMeet':
      doLine.textContent = t('do_vampiresMeet', { names: list(s.players.flatMap((x) => (x.role === 'vampire' ? [x.name] : []))) });
      break;
    case 'seer':
      if (alive('seer')) {
        needs = 'one';
        doLine.textContent = t('do_seer');
        inputs.append(grid(1));
      } else doLine.textContent = outLine('seer');
      break;
    case 'doctor':
      if (alive('doctor')) {
        needs = 'one';
        doLine.textContent = t('do_doctor');
        const b = doctorBlocked(s);
        inputs.append(grid(1, (q) => (q === b ? t('protectedLastNight') : undefined)));
      } else doLine.textContent = outLine('doctor');
      break;
    case 'vampires':
      needs = 'one';
      doLine.textContent = t('do_vampires');
      inputs.append(grid(1, (q) => (isVampire(s, q) ? t('fellowVampire') : undefined)));
      break;
    case 'witch':
      if (!alive('witch')) doLine.textContent = outLine('witch');
      else if (!s.witch.rescue && !s.witch.poison) doLine.textContent = t('witchEmptyLine');
      else {
        needs = 'witch';
        doLine.textContent = t('do_witch', { name: nameOf(victim) });
        if (s.witch.rescue) {
          const tg = h('button', { class: 'toggle-row', type: 'button', role: 'switch', 'aria-checked': 'false' }, h('b', { text: t('witchRescueUse', { name: nameOf(victim) }) }), h('span', { class: 'toggle' }, h('span', { class: 'toggle-knob' })));
          tg.addEventListener('click', () => {
            rescue = !rescue;
            tg.setAttribute('aria-checked', String(rescue));
            (tg.lastElementChild as HTMLElement).setAttribute('aria-checked', String(rescue));
            refresh();
          });
          inputs.append(tg);
        } else inputs.append(h('p', { class: 'muted', text: t('witchRescueEmpty') }));
        if (s.witch.poison) inputs.append(h('p', { class: 'muted', text: t('witchPoisonPick') }), grid(1));
        else inputs.append(h('p', { class: 'muted', text: t('witchPoisonEmpty') }));
      }
      break;
  }

  const submit = () => {
    const pick = sel.size === 1 ? [...sel][0] : null;
    let a: Action;
    if (needs === 'two') a = { t: 'step', step, pair: [...sel] as [number, number] };
    else if (needs === 'witch') a = { t: 'step', step, pick, rescue };
    else if (needs === 'one') a = { t: 'step', step, pick };
    else a = step === 'lovers' || step === 'vampiresMeet' ? { t: 'step', step } : { t: 'step', step, pick: null };
    if (!commit(a)) return;
    route();
  };

  const lines = [t(STEP_LINES[step] as never)];
  if (step === 'seer') lines.push(t('s_seerEnd'));
  if (ph.i === 0) lines.unshift(t('s_sleep'));
  const back = canUndo(s)
    ? iconBtn(ICON.back, t('back'), () => {
        const u = undo(cur.game, s);
        cur = { ...cur, game: u.game };
        s = u.state;
        saveCurrent(cur);
        route();
      }, 'flip')
    : undefined;
  const el = h('div', { class: 'night-bg' },
    topBar(t('turnTitle', { n: ph.n }), back),
    h('div', { class: 'scroll' },
      h('div', { class: 'row-between' }, h('span', { class: 'step-count', text: `${fmt(ph.i + 1)}/${fmt(ph.steps.length)}` }), narratorSheetBtn()),
      h('section', { class: 'read' }, h('p', { class: 'eyebrow', text: t('readAloud') }), ...lines.map((l) => h('p', { class: 'read-line', text: l }))),
      h('section', { class: 'panel' }, h('p', { class: 'eyebrow', text: t('youDo') }), doLine, inputs)),
    h('div', { class: 'footer' }, nextBtn));
  refresh();
  show('narrator', el);
}

// ---------- announcements (DESIGN §4.3, §5.3, §7) ----------

function outRow(p: number, line?: string): HTMLElement {
  return h('div', { class: 'out-row' }, svg(ghost(cur.looks[p]), 'out-av'), h('div', {}, h('b', { text: nameOf(p) }), line ? h('p', { class: 'muted', text: line }) : null), h('span', { class: 'role-tag', text: roleName(s.players[p].role) }));
}

function tallyBox(tally?: number[]): HTMLElement | null {
  if (!tally) return null;
  const rows = tally.map((c, p) => [p, c]).filter(([, c]) => c > 0).sort((a, b) => b[1] - a[1]);
  return h('section', { class: 'panel' }, h('h3', { text: t('votesTitle') }), ...rows.map(([p, c]) => h('div', { class: 'tally-row' }, h('span', { text: nameOf(p) }), h('b', { text: fmt(c) }))));
}

function announce() {
  setPrivate(false);
  const ph = s.phase as Extract<GameState['phase'], { k: 'announce' }>;
  const items: HTMLElement[] = [];
  let title = '';
  if (ph.kind === 'dawn') {
    title = t('dayTitle', { n: ph.n });
    sfx.dawn();
    if (s.setup.narrator === 'human') items.push(h('section', { class: 'read' }, h('p', { class: 'eyebrow', text: t('readAloud') }), h('p', { class: 'read-line', text: t('wakeUp') })));
    if (ph.outs.length === 0) items.push(h('p', { class: 'info-big center', text: t('nobodyOut') }));
    else {
      items.push(h('p', { class: 'eyebrow', text: t('wentOut') }), ...ph.outs.map((p) => outRow(p)));
      setTimeout(() => sfx.poof(), 900);
    }
  } else if (ph.kind === 'banish') {
    title = t('dayTitle', { n: ph.n });
    sfx.banish();
    items.push(h('p', { class: 'info-big center', text: t('banished', { name: nameOf(ph.outs[0]) }) }), outRow(ph.outs[0]));
    for (const p of ph.outs.slice(1)) items.push(outRow(p, t('heartbreak', { name: nameOf(p) })));
    const tb = tallyBox(ph.tally);
    if (tb) items.push(tb);
  } else if (ph.kind === 'shot') {
    const shot = s.shots[s.shots.length - 1];
    title = roleName('hunter');
    sfx.poof();
    items.push(h('p', { class: 'info-big center', text: t('hunterShot', { hunter: nameOf(shot.hunter), name: nameOf(shot.target) }) }));
    for (const p of ph.outs) items.push(outRow(p, p === shot.target ? undefined : t('heartbreak', { name: nameOf(p) })));
  } else {
    title = t('dayTitle', { n: ph.n });
    items.push(h('p', { class: 'info-big center', text: t('noBanishTitle') }));
    const tb = tallyBox(ph.tally);
    if (tb) items.push(tb);
  }
  if (ph.outs.length) items.push(h('p', { class: 'muted center', text: t('ghostNote') }));
  const el = h('div', { class: ph.kind === 'dawn' ? 'dawn-bg' : '' },
    topBar(title, s.setup.narrator === 'human' ? narratorSheetBtn() : undefined),
    h('div', { class: 'scroll' }, ph.kind === 'dawn' ? svg(ICON.sun, 'big-sun') : null, ph.kind === 'dawn' ? h('h2', { class: 'title-xl', text: t('morning') }) : null, ...items),
    h('div', { class: 'footer' }, btn(t('continue'), () => commit({ t: 'ack' }) && route(), 'primary big')));
  show('announce', el);
}

function hunterScreen() {
  setPrivate(false);
  const ph = s.phase as Extract<GameState['phase'], { k: 'hunter' }>;
  const sel = new Set<number>();
  const grid = h('div', {});
  const draw = () =>
    grid.replaceChildren(chipGrid(livingSeats().map((q) => ({ p: q, enabled: true })), sel, async (q) => {
      const v = await modal(t('hunterConfirm', { name: nameOf(q) }), '', [
        { label: t('confirm'), cls: 'danger', value: 'y' },
        { label: t('cancel'), cls: 'ghost', value: '' },
      ]);
      if (v === 'y' && commit({ t: 'shoot', target: q })) route();
    }));
  draw();
  const el = h('div', {}, topBar(roleName('hunter'), s.setup.narrator === 'human' ? narratorSheetBtn() : undefined),
    h('div', { class: 'scroll' }, svg(roleArt('hunter'), 'hero-art'), h('h2', { class: 'title-xl', text: t('hunterTitle', { name: nameOf(ph.hunter) }) }), h('p', { class: 'center', text: t('hunterAsk', { name: nameOf(ph.hunter) }) }), grid));
  show('hunter', el);
}

// ---------- day and votes (DESIGN §4.4, §7) ----------

function villageBoard(): HTMLElement {
  const alive = s.players.map((x, i) => [x, i] as const).filter(([x]) => x.alive);
  const out = s.players.map((x, i) => [x, i] as const).filter(([x]) => !x.alive);
  return h('div', { class: 'stack' },
    h('section', { class: 'panel' }, h('h3', { text: `${t('inVillage')} · ${fmt(alive.length)}` }),
      h('div', { class: 'board' }, ...alive.map(([x, i]) => h('div', { class: 'board-p' }, svg(avatar(cur.looks[i]), 'board-av'), h('span', { text: x.name }))))),
    out.length
      ? h('section', { class: 'panel' }, h('h3', { text: `${t('ghosts')} · ${fmt(out.length)}` }), h('p', { class: 'muted', text: t('ghostsQuiet') }),
          h('div', { class: 'board' }, ...out.map(([x, i]) => h('div', { class: 'board-p out' }, svg(ghost(cur.looks[i]), 'board-av'), h('span', { text: x.name }), h('small', { text: roleName(x.role) })))))
      : null,
    h('p', { class: 'muted center small', text: `${t('inThisGame')}: ${roleSummary(s.setup)}` }));
}

let timerHandle = 0;
function dayScreen() {
  setPrivate(false);
  const ph = s.phase as Extract<GameState['phase'], { k: 'day' }>;
  const top: HTMLElement[] = [];
  if (ph.round === 2) {
    top.push(h('section', { class: 'panel revote' }, h('h3', { text: t('revoteTitle') }), h('p', { text: t('revoteBetween', { names: list(ph.candidates!.map(nameOf)) }) })));
    const tie = [...s.events].reverse().find((e) => e.t === 'banishVote' && e.n === ph.n && e.target === undefined);
    const tb = tallyBox(tie?.tally);
    if (tb) top.push(tb);
  } else top.push(h('p', { class: 'center', text: t('dayHint') }));
  if (cur.timer > 0 && ph.round === 1) {
    const clock = h('span', { class: 'clock', text: fmtTime(cur.timer * 60) });
    const startB = btn(t('startTimer'), () => {
      startB.remove();
      let left = cur.timer * 60;
      clearInterval(timerHandle);
      timerHandle = window.setInterval(() => {
        left--;
        clock.textContent = left > 0 ? fmtTime(left) : t('timeUp');
        if (left <= 5 && left > 0) sfx.tick();
        if (left <= 0) {
          clearInterval(timerHandle);
          sfx.timeUp();
          haptic.warning();
        }
      }, 1000);
    }, 'ghost', ICON.timer);
    top.push(h('div', { class: 'timer-row' }, clock, startB));
  }
  const voteBtn = btn(s.setup.vote === 'secret' ? t('startSecretVote') : t('goVote'), () => {
    clearInterval(timerHandle);
    if (s.setup.vote === 'secret') {
      if (commit({ t: 'startSecret' })) route();
    } else openVote();
  }, 'primary big');
  const el = h('div', { class: 'day-bg' },
    topBar(t('dayTitle', { n: ph.n }), s.setup.narrator === 'human' ? narratorSheetBtn() : undefined),
    h('div', { class: 'scroll' }, ...top, villageBoard()),
    h('div', { class: 'footer' }, voteBtn));
  show('day', el, () => clearInterval(timerHandle));
}

const fmtTime = (sec: number) => `${fmt(Math.floor(sec / 60))}:${String(sec % 60).padStart(2, '0').replace(/\d/g, (d) => fmt(Number(d)))}`;

function openVote() {
  const ph = s.phase as Extract<GameState['phase'], { k: 'day' }>;
  const el = h('div', { class: 'day-bg' }, topBar(ph.round === 2 ? t('revoteTitle') : t('openVoteTitle'), s.setup.narrator === 'human' ? narratorSheetBtn() : undefined));
  const body = h('div', { class: 'scroll center-col' });
  const count = h('div', { class: 'countdown', text: '' });
  const go = btn(t('openVoteTitle'), async () => {
    go.disabled = true;
    const token = screenToken; // leaving this screen (Back, End game) cancels the countdown
    for (const k of [3, 2, 1]) {
      count.textContent = fmt(k);
      sfx.beep();
      haptic.light();
      await wait(timing.countdownMs);
      if (token !== screenToken) return;
    }
    count.textContent = t('pointNow');
    sfx.beep(true);
    haptic.heavy();
    await wait(timing.countdownMs);
    if (token !== screenToken) return;
    enterResult();
  }, 'primary big');
  body.append(h('p', { class: 'center', text: t('openVoteCountdown') }), count);
  el.append(body, h('div', { class: 'footer' }, go, btn(t('back'), () => route(), 'ghost')));
  show('vote', el);

  const enterResult = () => {
    const cands = new Set(validPicks(s));
    let tieMode = false;
    const sel = new Set<number>();
    const grid = h('div', {});
    const help = h('p', { class: 'muted', text: t('openVoteEnter') });
    const tieBtn = btn(t('tieBtn'), () => {
      tieMode = !tieMode;
      sel.clear();
      help.textContent = tieMode ? t('tiePick') : t('openVoteEnter');
      tieGo.hidden = !tieMode;
      draw();
    }, 'secondary');
    const tieGo = btn(t('tieConfirm'), () => {
      if (commit({ t: 'openVote', result: 'tie', tied: [...sel] })) route();
    }, 'primary');
    tieGo.hidden = true;
    const nobody = btn(t('nobodyBtn'), async () => {
      const v = await modal(t('nobodyConfirmTitle'), '', [{ label: t('confirm'), cls: 'primary', value: 'y' }, { label: t('cancel'), cls: 'ghost', value: '' }]);
      if (v === 'y' && commit({ t: 'openVote', result: 'nobody' })) route();
    }, 'ghost');
    const draw = () => {
      grid.replaceChildren(chipGrid(livingSeats().map((q) => ({ p: q, enabled: cands.has(q) })), sel, async (q) => {
        if (tieMode) {
          if (sel.has(q)) sel.delete(q);
          else sel.add(q);
          tieGo.disabled = sel.size < 2;
          return draw();
        }
        const v = await modal(t('banishConfirmTitle', { name: nameOf(q) }), '', [{ label: t('banishBtn'), cls: 'danger', value: 'y' }, { label: t('cancel'), cls: 'ghost', value: '' }]);
        if (v === 'y' && commit({ t: 'openVote', result: 'banish', target: q })) route();
      }));
      tieGo.disabled = sel.size < 2;
    };
    draw();
    const e2 = h('div', { class: 'day-bg' }, topBar(ph.round === 2 ? t('revoteTitle') : t('openVoteTitle'), iconBtn(ICON.back, t('back'), () => route(), 'flip')),
      h('div', { class: 'scroll' }, help, grid),
      h('div', { class: 'footer' }, tieGo, h('div', { class: 'row2' }, tieBtn, nobody)));
    show('vote', e2);
  };
}

function secretIntro(key: string) {
  setPrivate(false);
  const ph = s.phase as Extract<GameState['phase'], { k: 'secretVote' }>;
  const el = h('div', { class: 'day-bg' }, topBar(ph.round === 2 ? t('revoteTitle') : t('secretVoteTitle')),
    h('div', { class: 'scroll center-col' }, h('h2', { class: 'title-xl', text: t('secretVoteTitle') }), h('p', { class: 'center', text: t('secretVoteIntro') }),
      ph.candidates ? h('p', { class: 'center', text: t('revoteBetween', { names: list(ph.candidates.map(nameOf)) }) }) : null),
    h('div', { class: 'footer' }, btn(t('nightStartWith', { name: nameOf(ph.order[0]) }), () => {
      seen.add(key);
      route();
    }, 'primary big')));
  show('vote', el);
}

function ballotTurn(p: number) {
  const ph = s.phase as Extract<GameState['phase'], { k: 'secretVote' }>;
  const picks = new Set(validPicks(s));
  privateTurn(ph.round === 2 ? t('revoteTitle') : t('secretVoteTitle'), (toStep2) => {
    const sel = new Set<number>();
    const grid = h('div', {});
    const ok = btn(t('confirm'), () => {
      const a: Action = { t: 'ballot', p, target: [...sel][0] };
      if (!apply(s, a).ok) return toast(t('notPossible'));
      toStep2(h('div', { class: 'info' }, h('p', { class: 'info-big', text: t('ballotSaved') })), () => {
        if (!commit(a)) return;
        // Human narrator: the last voter must not keep the phone (the narrator screens show every role).
        if (s.phase.k !== 'secretVote' && s.setup.narrator === 'human') {
          needNarratorPass = true;
          cur = { ...cur, narratorPass: true };
          saveCurrent(cur);
        }
        route();
      });
    }, 'primary big');
    const draw = () => {
      grid.replaceChildren(chipGrid(livingSeats().map((q) => ({ p: q, enabled: picks.has(q) })), sel, (q) => {
        sel.clear();
        sel.add(q);
        draw();
      }, p));
      ok.disabled = sel.size !== 1;
    };
    draw();
    return h('div', { class: 'stack' }, h('h2', { class: 'q', text: t('q_ballot') }), grid, ok);
  }, 0);
}

// ---------- end (DESIGN §9) ----------

function endScreen() {
  setPrivate(false);
  const w = s.winner!;
  saveLastVamps(s.players.filter((x) => x.role === 'vampire').map((x) => x.name));
  const win = new Set(winners(s));
  if (w === 'vampires') sfx.vampireWin();
  else if (w === 'jester') sfx.jesterWin();
  else sfx.win();
  haptic.success();
  const jester = s.players.findIndex((x) => x.role === 'jester');
  const title = w === 'village' ? t('winVillage') : w === 'vampires' ? t('winVampires') : t('winJester');
  const sub = w === 'village' ? t('winVillageSub') : w === 'vampires' ? t('winVampiresSub') : t('winJesterSub', { name: nameOf(jester) });
  const hero = roleArt(w === 'village' ? 'villager' : w === 'vampires' ? 'vampire' : 'jester');
  const rows = s.players.map((x, i) => h('div', { class: 'end-row' + (win.has(i) ? ' won' : '') },
    svg(x.alive ? avatar(cur.looks[i], win.has(i) ? 'happy' : 'open') : ghost(cur.looks[i]), 'out-av'),
    h('b', { text: x.name }), s.lovers?.includes(i) ? svg(ICON.heart, 'ic heart') : null, h('span', { class: 'role-tag', text: roleName(x.role) })));
  const extra: HTMLElement[] = [];
  if (s.lovers) extra.push(h('p', { class: 'muted', text: t('loversWere', { a: nameOf(s.lovers[0]), b: nameOf(s.lovers[1]) }) }));
  // "Sharpest nose": most hunches on real vampires (phone mode only).
  const hits = new Map<number, number>();
  for (const r of s.nights) for (const hn of r.hunches) if (isVampire(s, hn.target)) hits.set(hn.p, (hits.get(hn.p) ?? 0) + 1);
  const top = Math.max(0, ...hits.values());
  const noses = [...hits.entries()].filter(([, c]) => c === top && c > 0).map(([p]) => nameOf(p));
  if (noses.length) extra.push(h('section', { class: 'panel award' }, h('h3', { text: t('awardNose', { name: list(noses) }) }), h('p', { class: 'muted', text: t('awardNoseSub', { n: top }) })));
  const again = () => {
    const setup = s.setup;
    const seed = crypto.getRandomValues(new Uint32Array(1))[0];
    const was = s.players.flatMap((x, i) => (x.role === 'vampire' ? [i] : []));
    const d = deal(setup, seed, was);
    const c: Current = { game: { v: 1, setup, deal: d, actions: [] }, looks: cur.looks, timer: cur.timer };
    saveCurrent(c);
    startPlay(c, newGame(setup, d));
  };
  const el = h('div', { class: 'end-bg end-' + w },
    topBar(''),
    h('div', { class: 'scroll' }, svg(hero, 'hero-art'), h('h2', { class: 'title-xl', text: title }), h('p', { class: 'center', text: sub }),
      h('p', { class: 'center winners-line', text: `${t('winnersTitle')}: ${list([...win].map(nameOf))}` }),
      h('section', { class: 'panel' }, h('h3', { text: t('everyoneWas') }), ...rows), ...extra),
    h('div', { class: 'footer' }, btn(t('playAgain'), again, 'primary big'), h('div', { class: 'row2' }, btn(t('changeSetup'), () => (clearCurrent(), playersScreen()), 'ghost small'), btn(t('home'), () => (clearCurrent(), homeScreen()), 'ghost small'))));
  show('end', el);
}
