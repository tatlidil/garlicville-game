// Home, settings, how to play, players and game setup.

import { h, btn, iconBtn, svg } from './dom.ts';
import { show, modal, toast, closeModals } from './app.ts';
import { t, setLang, langNames, fmt, list } from '../i18n/index.ts';
import { LANGS, type Lang } from '../i18n/langs.ts';
import { sfx } from '../audio/sfx.ts';
import { haptic } from '../services/haptics.ts';
import { ICON, avatar, roleArt, villageScene, garlicIcon } from '../art/art.ts';
import {
  settings, players, prefs, lastVamps, saveSettings, savePlayers, savePrefs, saveCurrent, clearCurrent, loadCurrent,
  cleanName, sameName, TIMER_CHOICES, type Player, type Prefs,
} from '../meta/state.ts';
import {
  MAX_PLAYERS, MIN_PLAYERS, OPTIONAL_ROLES, deal, maxVampires, newGame, recommendedVampires, validateSetup,
  type OptionalRole, type Role, type Setup,
} from '../engine/index.ts';
import { startPlay } from './play.ts';

declare const __APP_VERSION__: string;

function bar(title: string, onBack?: () => void, right?: HTMLElement): HTMLElement {
  return h(
    'div',
    { class: 'bar' },
    onBack ? iconBtn(ICON.back, t('back'), onBack, 'flip') : h('span', { class: 'bar-spacer' }),
    h('h1', { text: title }),
    right ?? h('span', { class: 'bar-spacer' }),
  );
}

// ---------- home ----------

export function homeScreen() {
  sfx.music(true);
  const saved = loadCurrent();
  const actions = h('div', { class: 'stack' });
  if (saved) {
    actions.append(
      btn(t('continueGame'), () => startPlay(saved.cur, saved.state), 'primary big'),
      btn(t('newGame'), async () => {
        const v = await modal(t('newGameTitle'), t('newGameBody'), [
          { label: t('newGame'), cls: 'danger', value: 'new' },
          { label: t('cancel'), cls: 'ghost', value: '' },
        ]);
        if (v === 'new') {
          clearCurrent();
          playersScreen();
        }
      }, 'secondary'),
    );
  } else {
    actions.append(btn(t('play'), () => playersScreen(), 'primary big'));
  }
  actions.append(btn(t('howToPlay'), () => howScreen(homeScreen), 'ghost'));
  const el = h(
    'div',
    {},
    h('div', { class: 'home-top' }, iconBtn(ICON.globe, t('language'), () => pickLanguage(homeScreen)), iconBtn(ICON.gear, t('settings'), () => settingsScreen())),
    h(
      'div',
      { class: 'logo' },
      svg(villageScene(), 'logo-scene'),
      h('div', { class: 'logo-title' }, svg(garlicIcon(34), 'logo-garlic'), h('span', { text: 'Garlicville' })),
      h('p', { class: 'tagline', text: t('tagline') }),
    ),
    actions,
  );
  show('home', el);
}

async function pickLanguage(back: () => void) {
  const names = await langNames();
  const wrap = h('div', { class: 'modal' });
  const card = h('div', { class: 'modal-card', role: 'dialog', 'aria-modal': 'true', 'aria-label': t('language') }, h('h2', { text: t('language') }));
  const grid = h('div', { class: 'lang-grid' });
  for (const l of LANGS) {
    const b = h('button', { class: 'lang-btn' + (l.id === settings.lang ? ' on' : ''), type: 'button', lang: l.bcp, dir: l.rtl ? 'rtl' : 'ltr', text: names[l.id] });
    b.addEventListener('click', async () => {
      sfx.tap();
      await chooseLang(l.id);
      closeModals();
      back();
    });
    grid.append(b);
  }
  card.append(grid, btn(t('close'), () => closeModals(), 'ghost'));
  wrap.append(card);
  wrap.addEventListener('click', (e) => e.target === wrap && closeModals());
  document.getElementById('modals')!.replaceChildren(wrap);
  requestAnimationFrame(() => wrap.classList.add('in'));
}

async function chooseLang(id: Lang) {
  settings.lang = id;
  saveSettings();
  await setLang(id);
}

// ---------- settings ----------

function toggleRow(label: string, get: () => boolean, set: (v: boolean) => void): HTMLElement {
  const b = h('button', { class: 'toggle', type: 'button', role: 'switch', 'aria-checked': String(get()) }, h('span', { class: 'toggle-knob' }));
  const row = h('label', { class: 'set-row' }, h('span', { text: label }), b);
  b.addEventListener('click', () => {
    const v = !get();
    set(v);
    b.setAttribute('aria-checked', String(v));
    sfx.toggle(v);
    haptic.light();
  });
  return row;
}

function settingsScreen() {
  const el = h(
    'div',
    {},
    bar(t('settings'), homeScreen),
    h(
      'div',
      { class: 'scroll' },
      h('div', { class: 'panel' },
        toggleRow(t('sound'), () => settings.sound, (v) => ((settings.sound = v), saveSettings())),
        toggleRow(t('music'), () => settings.music, (v) => ((settings.music = v), saveSettings(), sfx.music(v))),
        toggleRow(t('haptics'), () => settings.haptics, (v) => ((settings.haptics = v), saveSettings())),
      ),
      btn(t('language'), () => pickLanguage(settingsScreen), 'ghost', ICON.globe),
      h('p', { class: 'muted center', text: t('privacy') }),
      h('p', { class: 'muted center small', text: t('version', { v: typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '1.0' }) }),
    ),
  );
  show('settings', el);
}

// ---------- how to play ----------

const ALL_ROLES: Role[] = ['vampire', 'villager', ...OPTIONAL_ROLES];

export function roleDesc(r: Role, narrator: Setup['narrator'] = 'human'): string {
  if (r === 'witch' && narrator === 'phone') return t('desc_witchPhone');
  return t(`desc_${r}` as never);
}

export function howScreen(back: () => void) {
  const sec = (title: string, body: string) => h('div', { class: 'panel how' }, h('h3', { text: title }), h('p', { text: body }));
  const roles = h('div', { class: 'panel how' }, h('h3', { text: t('howRolesTitle') }));
  for (const r of ALL_ROLES) {
    roles.append(h('div', { class: 'how-role' }, svg(roleArt(r), 'how-role-art'), h('div', {}, h('b', { text: t(`role_${r}` as never) }), h('p', { class: 'muted', text: roleDesc(r) }))));
  }
  const el = h(
    'div',
    {},
    bar(t('howTitle'), back),
    h('div', { class: 'scroll' },
      sec(t('how1Title'), t('how1Body')),
      sec(t('how2Title'), t('how2Body')),
      sec(t('how3Title'), t('how3Body')),
      sec(t('how4Title'), t('how4Body')),
      sec(t('howTieTitle'), t('howTieBody')),
      roles,
    ),
  );
  show('how', el);
}

// ---------- players ----------

export async function askName(title: string, initial: string): Promise<string | null> {
  return new Promise((resolve) => {
    const input = h('input', { class: 'name-input', type: 'text', maxlength: 40, autocomplete: 'off', autocapitalize: 'words', 'aria-label': t('newPlayerName'), placeholder: t('newPlayerName') });
    input.value = initial;
    const done = (v: string | null) => {
      wrap.remove();
      resolve(v);
    };
    const form = h('form', { class: 'modal-card', role: 'dialog', 'aria-modal': 'true' }, h('h2', { text: title }), input,
      h('div', { class: 'modal-actions' }, btn(t('done'), () => form.requestSubmit(), 'primary'), btn(t('cancel'), () => done(null), 'ghost')));
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      done(input.value);
    });
    const wrap = h('div', { class: 'modal' }, form);
    document.getElementById('modals')!.append(wrap);
    requestAnimationFrame(() => {
      wrap.classList.add('in');
      input.focus();
      input.select();
    });
  });
}

function freeLook(ps: Player[]): number {
  for (let i = 0; i < 12; i++) if (!ps.some((p) => p.look === i)) return i;
  return ps.length % 12;
}

export function playersScreen() {
  sfx.music(true);
  const ps: Player[] = players.map((p) => ({ ...p }));
  const listEl = h('ol', { class: 'player-list' });
  const count = h('p', { class: 'muted center' });
  const next = btn(t('next'), () => {
    savePlayers(ps);
    setupScreen();
  }, 'primary big');

  const nameOk = (name: string, except = -1): string | null => {
    if (!name) return t('nameEmpty');
    if (ps.some((p, i) => i !== except && sameName(p.name, name))) return t('nameTaken');
    return null;
  };

  const render = () => {
    listEl.replaceChildren(
      ...ps.map((p, i) => {
        const nameBtn = h('button', { class: 'pl-name', type: 'button', text: p.name, 'aria-label': `${t('renameTitle')}: ${p.name}` });
        nameBtn.addEventListener('click', async () => {
          sfx.tap();
          const v = await askName(t('renameTitle'), p.name);
          if (v === null) return;
          const name = cleanName(v);
          const err = nameOk(name, i);
          if (err) return toast(err);
          p.name = name;
          savePlayers(ps);
          render();
        });
        const up = iconBtn(ICON.up, t('moveUp', { name: p.name }), () => move(i, -1), 'sm');
        const down = iconBtn(ICON.down, t('moveDown', { name: p.name }), () => move(i, 1), 'sm');
        up.disabled = i === 0;
        down.disabled = i === ps.length - 1;
        return h('li', { class: 'pl-row' },
          h('span', { class: 'pl-num', text: fmt(i + 1) }),
          svg(avatar(p.look), 'pl-av'),
          nameBtn, up, down,
          iconBtn(ICON.x, t('removePlayer', { name: p.name }), () => {
            ps.splice(i, 1);
            sfx.remove();
            savePlayers(ps);
            render();
          }, 'sm'),
        );
      }),
    );
    count.textContent = t('playersCount', { n: ps.length }) + (ps.length < MIN_PLAYERS ? ' · ' + t('tooFewPlayers') : '');
    next.disabled = ps.length < MIN_PLAYERS;
    addBtn.disabled = ps.length >= MAX_PLAYERS;
  };
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= ps.length) return;
    [ps[i], ps[j]] = [ps[j], ps[i]];
    savePlayers(ps);
    render();
  };
  const addBtn = btn(t('addPlayer'), async () => {
    if (ps.length >= MAX_PLAYERS) return toast(t('tooManyPlayers'));
    let k = ps.length + 1;
    while (ps.some((p) => sameName(p.name, t('defaultPlayerName', { n: k })))) k++;
    const v = await askName(t('addPlayer'), t('defaultPlayerName', { n: k }));
    if (v === null) return;
    const name = cleanName(v);
    const err = nameOk(name);
    if (err) return toast(err);
    ps.push({ name, look: freeLook(ps) });
    sfx.add();
    savePlayers(ps);
    render();
    listEl.lastElementChild?.scrollIntoView({ block: 'nearest' });
  }, 'secondary', ICON.plus);

  const el = h('div', {}, bar(t('playersTitle'), homeScreen), h('div', { class: 'scroll' }, h('p', { class: 'muted center', text: t('playersHint') }), listEl, addBtn), h('div', { class: 'footer' }, count, next));
  render();
  show('players', el);
}

// ---------- setup ----------

function seg<T extends string | number>(options: { v: T; label: string; desc?: string }[], get: () => T, set: (v: T) => void, cls = ''): HTMLElement {
  const wrap = h('div', { class: 'seg ' + cls, role: 'radiogroup' });
  const desc = h('p', { class: 'muted seg-desc' });
  const render = () => {
    wrap.replaceChildren(
      ...options.map((o) => {
        const b = h('button', { class: 'seg-btn' + (get() === o.v ? ' on' : ''), type: 'button', role: 'radio', 'aria-checked': String(get() === o.v), text: o.label });
        b.addEventListener('click', () => {
          set(o.v);
          sfx.toggle(true);
          render();
        });
        return b;
      }),
    );
    const d = options.find((o) => o.v === get())?.desc;
    desc.textContent = d ?? '';
    desc.hidden = !d;
  };
  render();
  return h('div', {}, wrap, desc);
}

function roleInfo(r: Role, narrator: Setup['narrator']) {
  void modal(t(`role_${r}` as never), roleDesc(r, narrator), [{ label: t('close'), cls: 'ghost', value: '' }]);
}

export function setupScreen() {
  const n = players.length;
  const p: Prefs = { ...prefs, roles: [...prefs.roles] };
  const vampires = () => Math.min(p.vampires ?? recommendedVampires(n), maxVampires(n));
  const body = h('div', { class: 'scroll' });
  const summary = h('div', { class: 'summary' });
  const startBtn = btn(t('dealRoles'), () => start(), 'primary big');

  const setupNow = (): Setup => ({ players: players.map((x) => x.name), vampires: vampires(), roles: p.roles, narrator: p.narrator, vote: p.vote });

  const render = () => {
    // Keep the setup valid when the player count is small (DESIGN §3.3) and say so.
    let changed = false;
    if (p.vampires !== null && p.vampires > maxVampires(n)) {
      p.vampires = maxVampires(n);
      changed = true;
    }
    while (vampires() + p.roles.length > n) {
      p.roles.pop();
      changed = true;
    }
    if (changed) toast(t('rolesFull'));
    const vm = vampires();
    const stepper = h('div', { class: 'stepper' },
      iconBtn(ICON.minus, t('less'), () => ((p.vampires = Math.max(1, vm - 1)), render()), 'sm'),
      h('span', { class: 'stepper-val', text: fmt(vm), 'aria-live': 'polite' }),
      iconBtn(ICON.plus, t('more'), () => ((p.vampires = Math.min(maxVampires(n), vm + 1)), render()), 'sm'),
    );
    (stepper.children[0] as HTMLButtonElement).disabled = vm <= 1;
    (stepper.children[2] as HTMLButtonElement).disabled = vm >= maxVampires(n);
    const full = vm + p.roles.length >= n;
    const roles = h('div', { class: 'role-grid' },
      ...OPTIONAL_ROLES.map((r) => {
        const on = p.roles.includes(r);
        const b = h('button', { class: 'role-tile' + (on ? ' on' : ''), type: 'button', role: 'switch', 'aria-checked': String(on) },
          svg(roleArt(r), 'role-tile-art'), h('span', { text: t(`role_${r}` as never) }));
        b.disabled = !on && full;
        b.addEventListener('click', () => {
          if (on) p.roles = p.roles.filter((x) => x !== r);
          else p.roles = [...p.roles, r];
          sfx.toggle(!on);
          haptic.light();
          render();
        });
        const info = iconBtn(ICON.info, t(`role_${r}` as never), () => roleInfo(r, p.narrator), 'role-info');
        return h('div', { class: 'role-cell' }, b, info);
      }),
    );
    body.replaceChildren(
      h('section', { class: 'panel' }, h('h3', { text: t('narratorTitle') }),
        seg([{ v: 'phone', label: t('narratorPhone'), desc: t('narratorPhoneDesc') }, { v: 'human', label: t('narratorHuman'), desc: t('narratorHumanDesc') + ' ' + t('narratorNotPlaying') }], () => p.narrator, (v) => ((p.narrator = v as Prefs['narrator']), render()))),
      h('section', { class: 'panel' }, h('h3', { text: t('voteTitle') }),
        seg([{ v: 'open', label: t('voteOpen'), desc: t('voteOpenDesc') }, { v: 'secret', label: t('voteSecret'), desc: t('voteSecretDesc') }], () => p.vote, (v) => ((p.vote = v as Prefs['vote']), render()))),
      h('section', { class: 'panel' }, h('div', { class: 'row-between' }, h('h3', { text: t('vampiresTitle') }), stepper),
        h('p', { class: 'muted', text: t('vampiresMax', { n: maxVampires(n) }) + ' ' + t('recommended', { n: recommendedVampires(n) }) })),
      h('section', { class: 'panel' }, h('h3', { text: t('rolesTitle') }), h('p', { class: 'muted', text: full ? t('rolesFull') : t('rolesHint') }), roles),
      h('section', { class: 'panel' }, h('h3', { text: t('timerTitle') }),
        seg(TIMER_CHOICES.map((m) => ({ v: m, label: m === 0 ? t('timerOff') : t('timerMinutes', { n: m }) })), () => p.timer, (v) => ((p.timer = v), render()), 'seg-small')),
    );
    summary.replaceChildren(h('b', { text: t('inThisGame') + ': ' }), document.createTextNode(roleSummary(setupNow())));
    startBtn.disabled = validateSetup(setupNow()).length > 0;
    savePrefs(p);
  };

  const start = () => {
    const setup = setupNow();
    if (validateSetup(setup).length) return toast(t('notPossible'));
    const seed = crypto.getRandomValues(new Uint32Array(1))[0];
    const was = setup.players.flatMap((name, i) => (lastVamps.some((v) => sameName(v, name)) ? [i] : []));
    const d = deal(setup, seed, was);
    const game = { v: 1 as const, setup, deal: d, actions: [] };
    const cur = { game, looks: players.map((x) => x.look), timer: p.timer };
    saveCurrent(cur);
    sfx.music(false);
    startPlay(cur, newGame(setup, d));
  };

  const el = h('div', {}, bar(t('setupTitle'), playersScreen), body, h('div', { class: 'footer' }, summary, startBtn));
  render();
  show('setup', el);
}

/** "Vampire ×2, Seer, Doctor, Villager ×3" in the current language. */
export function roleSummary(s: Setup): string {
  const villagers = s.players.length - s.vampires - s.roles.length;
  const parts = [t('roleCount', { role: t('role_vampire'), n: s.vampires })];
  for (const r of OPTIONAL_ROLES) if (s.roles.includes(r as OptionalRole)) parts.push(t(`role_${r}` as never));
  if (villagers > 0) parts.push(t('roleCount', { role: t('role_villager'), n: villagers }));
  return list(parts);
}
