// Screen switching, modal dialogs and toasts.

import { h, btn } from './dom.ts';
import { t } from '../i18n/index.ts';

const root = () => document.getElementById('screens')!;
const modals = () => document.getElementById('modals')!;

export let currentScreen = '';
/** Bumped on every screen change; async flows check it so they never act on a screen that is gone. */
export let screenToken = 0;
let cleanup: (() => void) | null = null;

/** Replaces the current screen. `onLeave` runs when the next screen is shown (timers, listeners). */
export function show(name: string, el: HTMLElement, onLeave?: () => void) {
  cleanup?.();
  cleanup = onLeave ?? null;
  screenToken++;
  closeModals();
  document.querySelectorAll('.sheet').forEach((x) => x.remove());
  document.querySelector('.toast')?.remove();
  currentScreen = name;
  el.classList.add('screen', 'screen-' + name);
  el.dataset.screen = name;
  const r = root();
  r.replaceChildren(el);
  // Ignore taps for a moment so a double tap on the previous screen cannot hit the new one (e.g. Done → I'm X).
  el.style.pointerEvents = 'none';
  setTimeout(() => (el.style.pointerEvents = ''), 500);
  r.scrollTop = 0;
  requestAnimationFrame(() => el.classList.add('in'));
  const focus = el.querySelector<HTMLElement>('[data-autofocus]');
  focus?.focus({ preventScroll: true });
}

export function closeModals() {
  modals().replaceChildren();
}

export function modal(title: string, body: string, actions: { label: string; cls?: string; value: string }[]): Promise<string> {
  return new Promise((resolve) => {
    const done = (v: string) => {
      wrap.remove();
      resolve(v);
    };
    const card = h(
      'div',
      { class: 'modal-card', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'modal-title' },
      h('h2', { id: 'modal-title', text: title }),
      body ? h('p', { text: body }) : null,
      h('div', { class: 'modal-actions' }, ...actions.map((a) => btn(a.label, () => done(a.value), a.cls ?? 'primary'))),
    );
    const wrap = h('div', { class: 'modal' }, card);
    wrap.addEventListener('click', (e) => {
      if (e.target === wrap) done('');
    });
    modals().append(wrap);
    requestAnimationFrame(() => wrap.classList.add('in'));
    card.querySelector<HTMLButtonElement>('button')?.focus();
  });
}

export async function confirmEnd(): Promise<boolean> {
  const v = await modal(t('endGameTitle'), t('endGameBody'), [
    { label: t('endGame'), cls: 'danger', value: 'quit' },
    { label: t('keepPlaying'), cls: 'ghost', value: '' },
  ]);
  return v === 'quit';
}

let toastTimer = 0;
export function toast(msg: string) {
  document.querySelector('.toast')?.remove();
  const el = h('div', { class: 'toast', role: 'status', text: msg });
  document.body.append(el);
  requestAnimationFrame(() => el.classList.add('in'));
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el.remove(), 2200);
}
