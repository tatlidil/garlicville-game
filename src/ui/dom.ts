// Tiny DOM kit. User text (player names) is only ever set with textContent / value, never as HTML.
// `svg()` takes markup built by our own art code (fixed strings and numbers), never user input.

import { sfx } from '../audio/sfx.ts';

type Child = Node | string | null | undefined | false;
type Attrs = Record<string, string | number | boolean | undefined | ((e: Event) => void)>;

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...kids: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v as EventListener);
    else if (k === 'class') el.className = String(v);
    else if (k === 'text') el.textContent = String(v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, String(v));
  }
  for (const c of kids) if (c !== null && c !== undefined && c !== false) el.append(c);
  return el;
}

export function svg(markup: string, cls = ''): HTMLSpanElement {
  const s = document.createElement('span');
  s.className = 'svg ' + cls;
  s.innerHTML = markup;
  return s;
}

/** A big tappable button with a sound. */
export function btn(label: string, onClick: () => void, cls = 'primary', icon?: string): HTMLButtonElement {
  const b = h('button', { class: 'btn ' + cls, type: 'button' });
  if (icon) b.append(svg(icon, 'btn-ic'));
  b.append(h('span', { text: label }));
  b.addEventListener('click', () => {
    if (b.disabled) return;
    if (cls.includes('ghost') || cls.includes('back')) sfx.back();
    else sfx.tap();
    onClick();
  });
  return b;
}

export function iconBtn(icon: string, label: string, onClick: () => void, cls = ''): HTMLButtonElement {
  const b = h('button', { class: 'icon-btn ' + cls, type: 'button', 'aria-label': label, title: label });
  b.append(svg(icon));
  b.addEventListener('click', () => {
    sfx.tap();
    onClick();
  });
  return b;
}

/** Shrinks the font size of `el` until its text fits its box (single or multi-line). */
export function fitText(el: HTMLElement, maxPx: number, minPx = 16) {
  let size = maxPx;
  el.style.fontSize = size + 'px';
  const fits = () => el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1;
  while (size > minPx && !fits()) {
    size -= 2;
    el.style.fontSize = size + 'px';
  }
}

export const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
