// End-to-end: plays complete games through the real UI (real clicks, real press-and-hold), in both narrator modes,
// both vote styles and several role sets, for the given languages and screen size. At every screen it checks:
//   - the private content shown matches the engine (role card, Seer answer, pack, Lovers),
//   - pass screens and public screens never show a secret (no role names on pass screens),
//   - every night turn has the same shape (one chip per living player, same buttons) whatever the role,
//   - announcements match the engine state, no horizontal scroll, no clipped text, no console errors.
// Needs a dev server or a VITE_GV_TEST=1 build on GV_URL (default http://localhost:5430/).
//
//   node tools/e2e.ts [width] [height] [langs comma-separated | all] [--shots] [--games N]

import puppeteer, { type Page } from 'puppeteer-core';
import { mkdirSync } from 'node:fs';
import { LANGS } from '../src/i18n/langs.ts';
import { OPTIONAL_ROLES, type GameState, type OptionalRole } from '../src/engine/index.ts';

const W = Number(process.argv[2] ?? 390);
const H = Number(process.argv[3] ?? 844);
const langArg = process.argv[4] ?? 'en';
const SHOTS = process.argv.includes('--shots');
const gi = process.argv.indexOf('--games');
const GAMES = gi > 0 ? Number(process.argv[gi + 1]) : 4;
const langs = langArg === 'all' ? LANGS.map((l) => l.id) : langArg.split(',');
const URL = process.env.GV_URL ?? 'http://localhost:5430/';
const OUT = `tools/out/e2e-${W}x${H}`;
mkdirSync(OUT, { recursive: true });

const problems: string[] = [];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let seed = 12345;
const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const pickOne = <T,>(xs: T[]): T => xs[Math.floor(rnd() * xs.length)];

const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
const page: Page = await browser.newPage();
await page.setViewport({ width: W, height: H, deviceScaleFactor: Number(process.env.GV_DPR ?? 2), isMobile: true, hasTouch: false });
let ctx = '';
page.on('console', (m) => m.type() === 'error' && problems.push(`[${ctx}] console: ${m.text()}`));
page.on('pageerror', (e) => problems.push(`[${ctx}] pageerror: ${(e as Error).message}`));
const fail = (msg: string) => problems.push(`[${ctx}] ${msg}`);

let shot = 0;
const shotsTaken = new Set<string>();
async function snap(name: string, once = true) {
  if (!SHOTS) return;
  const key = `${ctx.split(' ')[0]}-${name}`;
  if (once && shotsTaken.has(key)) return;
  shotsTaken.add(key);
  await page.screenshot({ path: `${OUT}/${key}-${String(++shot).padStart(3, '0')}.png` });
}

const screen = () => page.evaluate(() => (window as any).__gv?.screen() ?? 'none') as Promise<string>;
const state = () => page.evaluate(() => (window as any).__gv?.state()) as Promise<GameState | null>;
const text = () => page.evaluate(() => document.getElementById('screens')!.innerText.replace(/[\u2068\u2069]/g, '')) as Promise<string>;

/** Marks the current screen element; waitNewScreen() then waits until a different one is shown. */
const markScreen = () => page.evaluate(() => document.querySelector('#screens > .screen')?.setAttribute('data-e2e-old', '1'));
async function waitNewScreen(timeout = 8000) {
  const t0 = Date.now();
  while (await page.evaluate(() => !!document.querySelector('#screens > .screen[data-e2e-old]'))) {
    if (Date.now() - t0 > timeout) throw new Error(`stuck on ${await screen()}`);
    await sleep(40);
  }
  await sleep(560); // the app ignores taps for 500 ms after every screen change (double-tap guard)
}

/** Clicks the nth visible, enabled element matching sel (last one if nth < 0). */
async function click(sel: string, nth = -1) {
  const ok = await page.evaluate((sel, nth) => {
    const els = [...document.querySelectorAll<HTMLElement>(sel)].filter((e) => e.offsetParent !== null && !(e as HTMLButtonElement).disabled && !e.hidden);
    const el = nth < 0 ? els[els.length - 1] : els[nth];
    if (!el) return false;
    el.click();
    return true;
  }, sel, nth);
  if (!ok) throw new Error(`no clickable ${sel} on ${await screen()}`);
  await sleep(90);
}
/** Clicks chip number i in seating order (index among all chips, enabled or not). */
async function clickChip(i: number) {
  const ok = await page.evaluate((i) => {
    const b = document.querySelectorAll<HTMLButtonElement>('#screens .chip')[i];
    if (!b || b.disabled) return false;
    b.click();
    return true;
  }, i);
  if (!ok) throw new Error(`chip ${i} not clickable on ${await screen()}`);
  await sleep(90);
}
const count = (sel: string) => page.evaluate((sel) => [...document.querySelectorAll<HTMLElement>(sel)].filter((e) => e.offsetParent !== null).length, sel);
const enabledChips = () => page.evaluate(() => [...document.querySelectorAll<HTMLButtonElement>('#screens .chip')].map((b, i) => (b.disabled ? -1 : i)).filter((i) => i >= 0));
const chipNames = () => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('#screens .chip .chip-name')].map((e) => e.textContent ?? ''));

async function checkLayout(where: string) {
  const issues = await page.evaluate(() => {
    const out: string[] = [];
    if (document.documentElement.scrollWidth > innerWidth + 1) out.push(`page scrolls horizontally (${document.documentElement.scrollWidth})`);
    for (const el of document.querySelectorAll<HTMLElement>('#screens h1,#screens h2,#screens h3,#screens p,#screens .btn span,#screens .chip-name,#screens .role-tag,#screens .seg-btn,#screens .role-tile span,.modal-card h2,.modal-card .btn span')) {
      if (!el.offsetParent) continue;
      const cs = getComputedStyle(el);
      if (cs.textOverflow === 'ellipsis') continue;
      if (el.scrollWidth > el.clientWidth + 2) out.push(`text overflows: "${el.textContent?.slice(0, 50)}" (${el.scrollWidth}>${el.clientWidth})`);
      const r = el.getBoundingClientRect();
      if (r.right > innerWidth + 1 || r.left < -1) out.push(`off screen: "${el.textContent?.slice(0, 50)}"`);
    }
    for (const b of document.querySelectorAll<HTMLElement>('#screens button, .modal button')) {
      if (!b.offsetParent) continue;
      const r = b.getBoundingClientRect();
      if (r.height < 36 || r.width < 36) out.push(`small target ${Math.round(r.width)}x${Math.round(r.height)}: "${b.textContent?.slice(0, 30) || b.getAttribute('aria-label')}"`);
    }
    return out;
  });
  for (const i of issues) fail(`${where}: ${i}`);
}

let roleWords: string[] = [];
async function loadRoleWords(lang: string) {
  const s = (await import(`../src/i18n/${lang}.ts`)).default as Record<string, string>;
  roleWords = ['vampire', 'doctor', 'seer', 'hunter', 'witch', 'cupid', 'jester'].map((r) => s[`role_${r}`]);
  return s;
}

async function setLangViaStorage(lang: string) {
  await page.goto(URL);
  await page.evaluate((lang) => {
    localStorage.clear();
    localStorage.setItem('gv.settings', JSON.stringify({ lang, sound: false, music: false, haptics: false }));
  }, lang);
  await page.reload();
  await page.waitForFunction(() => (window as any).__gv);
  await page.evaluate(() => {
    (window as any).__gv.setMinTurn(30);
    (window as any).__gv.setCountdown(5);
  });
  await sleep(300);
}

async function addPlayers(n: number, S: Record<string, string>) {
  for (let i = 0; i < n; i++) {
    await click('.screen-players .btn.secondary');
    await sleep(120);
    // GV_STORE_NAMES=1: plain names for screenshots (the default names stress length, accents and duplicates).
    const name = process.env.GV_STORE_NAMES
      ? ['Ada', 'Ben', 'Chloé', 'Dmitri', 'Max', 'Fatima', 'Gita', 'Hùng', 'Zoe', 'Leo', 'Mia', 'Omar', 'Sara', 'Kenji', 'Lena', 'Ravi', 'Nora', 'Theo', 'Ivy', 'Sam'][i]
      : i % 5 === 4 ? `Maximilian-${i}` : `${['Ada', 'Ben', 'Céline', 'Dmitri', 'Eşref', 'Fatima', 'Gita', 'Hùng'][i % 8]}${i}`;
    await page.evaluate((v) => {
      const inp = document.querySelector<HTMLInputElement>('.modal .name-input')!;
      inp.value = v;
    }, name);
    await click('.modal .btn.primary');
    await sleep(80);
  }
  void S;
}

async function configure(narrator: 'phone' | 'human', vote: 'open' | 'secret', roles: OptionalRole[], vampires: number) {
  // seg groups in order: narrator, vote, timer.
  await page.evaluate((ni, vi) => {
    const segs = document.querySelectorAll('.screen-setup .seg');
    (segs[0].children[ni] as HTMLElement).click();
    (document.querySelectorAll('.screen-setup .seg')[1].children[vi] as HTMLElement).click();
  }, narrator === 'phone' ? 0 : 1, vote === 'open' ? 0 : 1);
  await sleep(80);
  // Clear roles, then turn on the wanted ones.
  for (let k = 0; k < 6; k++) {
    const on = await page.evaluate((k) => document.querySelectorAll('.screen-setup .role-tile')[k].classList.contains('on'), k);
    const want = roles.includes(OPTIONAL_ROLES[k]);
    if (on !== want) await page.evaluate((k) => (document.querySelectorAll('.screen-setup .role-tile')[k] as HTMLElement).click(), k);
    await sleep(40);
  }
  for (let guard = 0; guard < 10; guard++) {
    const v = await page.evaluate(() => Number(document.querySelector('.stepper-val')!.textContent!.replace(/[^\d٠-٩০-৯०-९]/g, '')) || -1);
    const cur = await page.evaluate(() => (document.querySelector('.stepper-val')!.textContent ?? ''));
    void v;
    const num = Number([...cur].map((c) => '0123456789٠١٢٣٤٥٦٧٨٩০১২৩৪৫৬৭৮৯०१२३४५६७८९'.indexOf(c) % 10).join(''));
    if (num === vampires) break;
    await click(num < vampires ? '.stepper .icon-btn:last-child' : '.stepper .icon-btn:first-child');
  }
}

/** Plays from the current screen to the end screen, verifying as it goes. */
async function playToEnd(S: Record<string, string>) {
  for (let step = 0; step < 3000; step++) {
    const sc = await screen();
    const st = (await state())!;
    await markScreen();
    if (sc === 'end') {
      const txt = await text();
      const want = st.winner === 'village' ? S.winVillage : st.winner === 'vampires' ? S.winVampires : S.winJester;
      if (!txt.includes(want)) fail(`end screen does not say "${want}"`);
      await checkLayout('end');
      await snap('end-' + st.winner);
      return st;
    }
    switch (sc) {
      case 'pass': {
        const txt = await text();
        for (const w of roleWords) if (w && txt.includes(w)) fail(`pass screen shows a role word "${w}"`);
        await checkLayout('pass');
        await snap('pass');
        await click('.footer .btn.primary');
        break;
      }
      case 'turn':
        await doPrivate(st, S);
        break;
      case 'night':
      case 'vote':
        if ((await count('.chip')) > 0) await doOpenVoteEntry(st);
        else {
          await checkLayout(sc);
          await snap(sc + '-intro');
          await click('.footer .btn.primary');
        }
        break;
      case 'narrator':
        await doNarrator(st, S);
        break;
      case 'announce': {
        const a = st.phase as Extract<GameState['phase'], { k: 'announce' }>;
        const txt = await text();
        for (const p of a.outs) if (!txt.includes(st.players[p].name)) fail(`announce misses ${st.players[p].name}`);
        if (a.kind === 'dawn' && a.outs.length === 0 && !txt.includes(S.nobodyOut)) fail('dawn without "nobody out"');
        await checkLayout('announce-' + a.kind);
        await snap('announce-' + a.kind);
        await click('.footer .btn.primary');
        break;
      }
      case 'hunter':
        await checkLayout('hunter');
        await snap('hunter');
        await clickChip(pickOne(await enabledChips()));
        await sleep(150);
        await click('.modal .btn.danger');
        break;
      case 'day':
        await checkLayout('day');
        await snap('day');
        await click('.footer .btn.primary');
        break;
      default:
        throw new Error(`unexpected screen ${sc}`);
    }
    await waitNewScreen();
  }
  throw new Error('game did not end');
}

async function doPrivate(st: GameState, S: Record<string, string>) {
  const ph = st.phase;
  if (ph.k === 'reveal') {
    const p = ph.order[ph.i];
    const role = st.players[p].role;
    // Real press-and-hold.
    const box = await page.$('.hold-card');
    const bb = await box!.boundingBox();
    await page.mouse.move(bb!.x + bb!.width / 2, bb!.y + bb!.height / 2);
    await page.mouse.down();
    await sleep(120);
    const shown = await page.evaluate(() => document.querySelector('.role-name')?.textContent ?? '');
    if (shown !== S[`role_${role}`]) fail(`reveal shows "${shown}" for ${role}`);
    await snap('reveal-' + role);
    await checkLayout('reveal-open');
    await page.mouse.up();
    await sleep(80);
    if (await page.evaluate(() => !!document.querySelector('.role-name'))) fail('role still in DOM after release');
    await click('.turn .btn.primary');
    if ((await count('.chip')) > 0) {
      // Phone Cupid picks two Lovers.
      const en = await enabledChips();
      const a = pickOne(en);
      const b = pickOne(en.filter((x) => x !== a));
      await clickChip(a);
      await clickChip(b);
      await click('.turn .btn.primary');
    }
    const info = await text();
    if (role === 'vampire') {
      const others = st.players.filter((x, i) => x.role === 'vampire' && i !== p).map((x) => x.name);
      for (const o of others) if (!info.includes(o)) fail(`vampire pack misses ${o}`);
    }
    await snap('reveal-info-' + role);
    await sleep(60);
    await click('.footer .btn.ring');
    return;
  }
  if (ph.k === 'nightTurn') {
    const p = ph.order[ph.i];
    const living = st.players.filter((x) => x.alive).length;
    const chips = await count('.chip');
    if (chips !== living) fail(`night turn chips ${chips} != living ${living} (${st.players[p].role})`);
    const buttons = await count('.turn .btn');
    if (buttons !== 1) fail(`night turn has ${buttons} buttons (${st.players[p].role})`);
    await checkLayout('night-turn-' + st.players[p].role);
    await snap('turn-' + st.players[p].role);
    const isWitch = st.players[p].role === 'witch' && (st.witch.rescue || st.witch.poison);
    if (isWitch && (await count('.toggle-row')) > 0 && rnd() < 0.5) await click('.toggle-row');
    const en = await enabledChips();
    if (!isWitch || rnd() < 0.5) if (en.length) await clickChip(pickOne(en));
    const target = await page.evaluate(() => [...document.querySelectorAll('#screens .chip')].findIndex((c) => c.classList.contains('on')));
    await click('.turn .btn.primary');
    const info = await text();
    if (st.players[p].role === 'seer' && target >= 0) {
      const names = st.players.filter((x) => x.alive).map((x) => x.name);
      const tp = st.players.findIndex((x) => x.name === names[target]);
      const yes = S.info_seerYes.replace('{name}', st.players[tp].name);
      const no = S.info_seerNo.replace('{name}', st.players[tp].name);
      const right = st.players[tp].role === 'vampire' ? yes : no;
      if (!info.includes(right)) fail(`seer answer wrong for ${st.players[tp].name}`);
    }
    if (st.lovers?.includes(p)) {
      const partner = st.lovers[0] === p ? st.lovers[1] : st.lovers[0];
      if (!info.includes(st.players[partner].name)) fail('lover not told partner');
    }
    await snap('turn-info-' + st.players[p].role);
    await click('.footer .btn.ring');
    return;
  }
  if (ph.k === 'secretVote') {
    await checkLayout('ballot');
    await snap('ballot');
    await clickChip(pickOne(await enabledChips()));
    await click('.turn .btn.primary');
    await click('.footer .btn.ring');
    return;
  }
  throw new Error('private screen in phase ' + ph.k);
}

async function doNarrator(st: GameState, S: Record<string, string>) {
  await checkLayout('narrator');
  if ((await count('.read')) === 0) {
    await click('.footer .btn.primary'); // "pass to the narrator"
    return;
  }
  const ph = st.phase as Extract<GameState['phase'], { k: 'nightStep' }>;
  const step = ph.steps[ph.i];
  await snap('narrator-' + step);
  if ((await count('.toggle-row')) > 0 && rnd() < 0.4) await click('.toggle-row');
  const en = await enabledChips();
  if (step === 'cupid') {
    const a = pickOne(en);
    await clickChip(a);
    await clickChip(pickOne(en.filter((x) => x !== a)));
  } else if (en.length && (step !== 'witch' || rnd() < 0.5)) {
    await clickChip(pickOne(en));
    if (step === 'seer') {
      const txt = await text();
      if (!txt.includes(S.seerAnswerYes.split('{name}')[0].trim()) && !txt.includes(S.seerAnswerNo.split('{name}')[0].trim())) fail('narrator seer answer missing');
    }
  }
  // A Witch rescue + sleeping potion on the same player is not allowed: the button is disabled then.
  const disabled = await page.evaluate(() => (document.querySelector('.footer .btn.primary') as HTMLButtonElement).disabled);
  if (disabled) await click('.toggle-row');
  // Occasionally test Back.
  if (ph.i > 0 && rnd() < 0.08 && (await count('.bar .icon-btn.flip')) > 0) {
    await click('.bar .icon-btn.flip');
    return;
  }
  await click('.footer .btn.primary');
}

async function doOpenVoteEntry(st: GameState) {
  await checkLayout('vote-entry');
  await snap('vote-entry');
  const ph = st.phase as Extract<GameState['phase'], { k: 'day' }>;
  const r = rnd();
  const en = await enabledChips();
  if (r < 0.15 && en.length >= 2) {
    await click('.row2 .btn.secondary'); // tie mode
    const a = pickOne(en);
    await clickChip(a);
    await clickChip(pickOne(en.filter((x) => x !== a)));
    await click('.footer > .btn.primary');
  } else if (r < 0.2) {
    await click('.row2 .btn.ghost');
    await sleep(120);
    await click('.modal .btn.primary');
  } else {
    await clickChip(pickOne(en));
    await sleep(120);
    await click('.modal .btn.danger');
  }
  void ph;
}

const SCENARIOS: { narrator: 'phone' | 'human'; vote: 'open' | 'secret'; roles: OptionalRole[]; n: number; v: number }[] = [
  { narrator: 'phone', vote: 'open', roles: ['doctor', 'seer', 'witch', 'hunter', 'cupid', 'jester'], n: 9, v: 2 },
  { narrator: 'human', vote: 'secret', roles: ['doctor', 'seer', 'witch', 'hunter', 'cupid', 'jester'], n: 8, v: 2 },
  { narrator: 'phone', vote: 'secret', roles: [], n: 5, v: 1 },
  { narrator: 'human', vote: 'open', roles: ['seer', 'witch', 'cupid'], n: 6, v: 1 },
  { narrator: 'phone', vote: 'open', roles: ['witch', 'hunter', 'jester'], n: 4, v: 1 },
  { narrator: 'human', vote: 'open', roles: ['doctor', 'hunter'], n: 12, v: 3 },
];

const results: Record<string, number> = {};
for (const lang of langs) {
  const S = await loadRoleWords(lang);
  for (let g = 0; g < GAMES; g++) {
    const sc = SCENARIOS[g % SCENARIOS.length];
    ctx = `${lang} #${g} ${sc.narrator}/${sc.vote}/${sc.roles.join('+') || 'basic'}`;
    try {
      await setLangViaStorage(lang);
      await checkLayout('home');
      await snap('home');
      await sleep(400);
      await click('.screen-home .btn.primary');
      await sleep(600);
      await addPlayers(sc.n, S);
      await checkLayout('players');
      await snap('players');
      await click('.footer .btn.primary');
      await sleep(600);
      await configure(sc.narrator, sc.vote, sc.roles, sc.v);
      await checkLayout('setup');
      await snap('setup');
      await click('.footer .btn.primary');
      await sleep(300);
      const st0 = (await state())!;
      if (st0.setup.narrator !== sc.narrator || st0.setup.vote !== sc.vote || st0.setup.vampires !== sc.v || st0.setup.roles.length !== sc.roles.length) fail(`setup mismatch ${JSON.stringify(st0.setup)}`);
      // Kill-and-resume check: reload in the middle of the reveal lap, must land on a pass screen.
      if (g % 2 === 1) {
        await page.reload();
        await page.waitForFunction(() => (window as any).__gv);
        await page.evaluate(() => ((window as any).__gv.setMinTurn(30), (window as any).__gv.setCountdown(5)));
        await sleep(400);
        await sleep(600);
        await click('.screen-home .btn.primary'); // Continue game
        await sleep(600);
        if ((await screen()) !== 'pass') fail(`resume landed on ${await screen()}`);
      }
      const end = await playToEnd(S);
      results[end.winner!] = (results[end.winner!] ?? 0) + 1;
      console.log(`ok   ${ctx} → ${end.winner} after ${end.nights.length} nights`);
    } catch (e) {
      fail(`crashed: ${(e as Error).message}`);
      console.log(`FAIL ${ctx}: ${(e as Error).message}`);
      await page.screenshot({ path: `${OUT}/crash-${lang}-${g}.png` });
    }
  }
}
await browser.close();
console.log(`winners ${JSON.stringify(results)}`);
if (problems.length) {
  console.log(`${problems.length} problem(s):`);
  for (const p of [...new Set(problems)].slice(0, 80)) console.log('  ' + p);
  process.exit(1);
}
console.log('E2E OK');
