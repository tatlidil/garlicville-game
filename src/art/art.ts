// All art is SVG built in code: round little folk, cute vampires, the village at night, icons. Fixed markup and
// numbers only (never user text), so it is safe to insert with innerHTML.

import type { Role } from '../engine/types.ts';

/** 12 player colours, chosen to stay distinct for common colour-blindness (each also gets its own hat shape). */
export const PLAYER_COLORS = ['#ff8a5c', '#4fc3f7', '#ffd54f', '#81c784', '#ba68c8', '#f06292', '#4db6ac', '#a1887f', '#9575cd', '#e57373', '#aed581', '#90a4ae'];
const HATS = ['none', 'cap', 'bow', 'beanie', 'leaf', 'flower', 'band', 'bun', 'cap', 'bow', 'leaf', 'beanie'] as const;

const wrap = (inner: string, vb = '0 0 100 100') => `<svg viewBox="${vb}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${inner}</svg>`;

function face(o: { y?: number; fangs?: boolean; eyes?: 'open' | 'happy' | 'sleepy'; ink?: string } = {}) {
  const y = o.y ?? 56;
  const ink = o.ink ?? '#2a1838';
  const eyes =
    o.eyes === 'happy'
      ? `<path d="M36 ${y} q4 -5 8 0 M56 ${y} q4 -5 8 0" stroke="${ink}" stroke-width="3" fill="none" stroke-linecap="round"/>`
      : o.eyes === 'sleepy'
        ? `<path d="M36 ${y} q4 4 8 0 M56 ${y} q4 4 8 0" stroke="${ink}" stroke-width="3" fill="none" stroke-linecap="round"/>`
        : `<circle cx="40" cy="${y}" r="4.6" fill="${ink}"/><circle cx="60" cy="${y}" r="4.6" fill="${ink}"/><circle cx="41.6" cy="${y - 1.6}" r="1.5" fill="#fff"/><circle cx="61.6" cy="${y - 1.6}" r="1.5" fill="#fff"/>`;
  const cheeks = `<ellipse cx="33" cy="${y + 8}" rx="5" ry="3" fill="#ff8fa3" opacity=".55"/><ellipse cx="67" cy="${y + 8}" rx="5" ry="3" fill="#ff8fa3" opacity=".55"/>`;
  const mouth = `<path d="M45 ${y + 9} q5 4 10 0" stroke="${ink}" stroke-width="2.6" fill="none" stroke-linecap="round"/>`;
  const fangs = o.fangs ? `<path d="M46.5 ${y + 10.2} l1.6 4 l1.6 -3.4 Z M50.8 ${y + 10.8} l1.6 3.6 l1.6 -4 Z" fill="#fff" stroke="${ink}" stroke-width=".8" stroke-linejoin="round"/>` : '';
  return eyes + cheeks + mouth + fangs;
}

const body = (fill: string, belly = 'rgba(255,255,255,.22)') =>
  `<ellipse cx="50" cy="88" rx="26" ry="5" fill="rgba(0,0,0,.18)"/>` +
  `<path d="M50 24 C72 24 82 44 82 62 C82 80 70 88 50 88 C30 88 18 80 18 62 C18 44 28 24 50 24 Z" fill="${fill}"/>` +
  `<ellipse cx="50" cy="74" rx="17" ry="11" fill="${belly}"/>`;

export const garlicPath = (x: number, y: number, s: number) =>
  `<g transform="translate(${x} ${y}) scale(${s})"><path d="M0 -10 C2 -6 9 -4 9 3 C9 9 4 11 0 11 C-4 11 -9 9 -9 3 C-9 -4 -2 -6 0 -10 Z" fill="#fbf4e4" stroke="#d9c9a6" stroke-width="1.2"/><path d="M0 -6 C-3 0 -3 7 0 11 M0 -6 C3 0 3 7 0 11" stroke="#e2d3b3" stroke-width="1.1" fill="none"/><path d="M0 -10 q1 -4 3 -5" stroke="#8bc34a" stroke-width="1.6" fill="none" stroke-linecap="round"/></g>`;

function hat(kind: (typeof HATS)[number], c: string) {
  switch (kind) {
    case 'cap':
      return `<path d="M30 34 Q50 14 70 34 Z" fill="${c}" stroke="rgba(0,0,0,.25)" stroke-width="2"/><path d="M62 33 q14 0 18 4" stroke="rgba(0,0,0,.35)" stroke-width="4" stroke-linecap="round" fill="none"/>`;
    case 'bow':
      return `<path d="M50 26 l-12 -8 v14 Z M50 26 l12 -8 v14 Z" fill="#ff5c8a"/><circle cx="50" cy="25" r="4" fill="#e04878"/>`;
    case 'beanie':
      return `<path d="M30 36 Q50 6 70 36 Z" fill="#5c6bc0"/><rect x="29" y="32" width="42" height="7" rx="3.5" fill="#3f51b5"/><circle cx="50" cy="13" r="5" fill="#fff"/>`;
    case 'leaf':
      return `<path d="M50 25 q-2 -10 6 -14 q4 10 -6 14 Z" fill="#66bb6a"/><path d="M50 25 q2 -6 5 -11" stroke="#2e7d32" stroke-width="1.4" fill="none"/>`;
    case 'flower':
      return `<g transform="translate(64 28)"><circle r="4" cx="0" cy="-5" fill="#fff"/><circle r="4" cx="5" cy="0" fill="#fff"/><circle r="4" cx="0" cy="5" fill="#fff"/><circle r="4" cx="-5" cy="0" fill="#fff"/><circle r="3" fill="#ffca28"/></g>`;
    case 'band':
      return `<path d="M24 44 Q50 30 76 44" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round" opacity=".85"/>`;
    case 'bun':
      return `<circle cx="50" cy="22" r="8" fill="${shade(c, -0.35)}"/>`;
    default:
      return `<path d="M44 26 q6 -10 12 0" stroke="${shade(c, -0.35)}" stroke-width="3" fill="none" stroke-linecap="round"/>`;
  }
}

export function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k)));
  return '#' + [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => f(v).toString(16).padStart(2, '0')).join('');
}

/** A player's avatar (no role shown): their colour and hat. */
export function avatar(look: number, mood: 'open' | 'happy' | 'sleepy' = 'open'): string {
  const c = PLAYER_COLORS[look % 12];
  return wrap(body(c) + hat(HATS[look % 12], c) + face({ eyes: mood }));
}

/** An out player: a little sheet ghost, tinted with the player's colour. */
export function ghost(look: number): string {
  const c = PLAYER_COLORS[look % 12];
  return wrap(
    `<path d="M50 18 C70 18 80 34 80 54 L80 84 Q74 78 68 84 Q62 90 56 84 Q50 78 44 84 Q38 90 32 84 Q26 78 20 84 L20 54 C20 34 30 18 50 18 Z" fill="#f4f1ff" opacity=".92" stroke="${c}" stroke-width="3"/>` +
      `<ellipse cx="41" cy="50" rx="4" ry="5.5" fill="#3b2f55"/><ellipse cx="59" cy="50" rx="4" ry="5.5" fill="#3b2f55"/><ellipse cx="50" cy="63" rx="4" ry="3" fill="#3b2f55" opacity=".7"/>`,
  );
}

const cape = (c: string, lining: string) =>
  `<path d="M22 50 Q10 80 18 90 L82 90 Q90 80 78 50 Q50 64 22 50 Z" fill="${c}"/><path d="M28 42 L22 26 L40 38 Z M72 42 L78 26 L60 38 Z" fill="${lining}" stroke="${c}" stroke-width="2"/>`;

/** Role portraits. */
export function roleArt(role: Role): string {
  switch (role) {
    case 'vampire':
      return wrap(
        cape('#4a2a6b', '#e04878') + body('#d9d2f5', 'rgba(255,255,255,.35)') +
          `<path d="M24 46 Q30 22 50 22 Q70 22 76 46 Q64 34 56 36 L50 46 L44 36 Q36 34 24 46 Z" fill="#2c1a44"/>` +
          face({ fangs: true }) + `<path d="M40 82 l10 -8 l10 8" fill="#e04878"/>`,
      );
    case 'villager':
      return wrap(body('#ffcc80') + `<path d="M22 38 Q50 30 78 38 L72 30 Q50 14 28 30 Z" fill="#d7a35a"/><path d="M28 32 Q50 26 72 32" stroke="#a5743a" stroke-width="2" fill="none"/>` + face({ eyes: 'happy' }) + garlicPath(68, 74, 0.8));
    case 'doctor':
      return wrap(body('#ffd8b0') + `<path d="M22 70 Q50 96 78 70 L80 88 L20 88 Z" fill="#fff"/><path d="M30 34 Q50 18 70 34 L68 40 L32 40 Z" fill="#fff" stroke="#cfd8dc" stroke-width="1.5"/><path d="M47 26 h6 v4 h4 v6 h-4 v4 h-6 v-4 h-4 v-6 h4 Z" fill="#7cb342"/>` + face({}));
    case 'seer':
      return wrap(`<path d="M50 10 Q84 24 84 66 L84 88 L16 88 L16 66 Q16 24 50 10 Z" fill="#5e35b1"/>` + body('#ffe0b2') + `<path d="M50 14 Q78 26 78 52 Q66 34 50 34 Q34 34 22 52 Q22 26 50 14 Z" fill="#7e57c2"/>` + face({}) + `<circle cx="50" cy="80" r="11" fill="#b3e5fc" stroke="#4fc3f7" stroke-width="2"/><circle cx="46" cy="76" r="3" fill="#fff" opacity=".8"/><path d="M38 90 h24" stroke="#ffb300" stroke-width="5" stroke-linecap="round"/>`);
    case 'hunter':
      return wrap(body('#ffcc80') + `<path d="M26 38 Q50 12 74 38 Z" fill="#558b2f"/><path d="M22 38 h56" stroke="#33691e" stroke-width="5" stroke-linecap="round"/><path d="M70 32 q14 -16 10 -24 q-6 10 -14 20" fill="#ff7043"/>` + face({}) + `<path d="M28 70 Q50 84 72 70" stroke="#8d6e63" stroke-width="2" fill="none"/>` + garlicPath(36, 76, 0.55) + garlicPath(50, 80, 0.55) + garlicPath(64, 76, 0.55));
    case 'witch':
      return wrap(body('#c5e1a5') + `<path d="M50 2 L68 38 L32 38 Z" fill="#311b92"/><ellipse cx="50" cy="38" rx="28" ry="6" fill="#4527a0"/><path d="M38 30 h24" stroke="#ffca28" stroke-width="4"/>` + face({}) + `<path d="M34 80 Q34 70 50 70 Q66 70 66 80 Q66 90 50 90 Q34 90 34 80 Z" fill="#37474f"/><ellipse cx="50" cy="72" rx="15" ry="4" fill="#76ff03" opacity=".8"/><circle cx="46" cy="66" r="2.5" fill="#b2ff59"/><circle cx="55" cy="62" r="2" fill="#b2ff59"/>`);
    case 'cupid':
      return wrap(`<path d="M20 52 Q2 40 8 26 Q20 34 26 48 Z M80 52 Q98 40 92 26 Q80 34 74 48 Z" fill="#fff" stroke="#f8bbd0" stroke-width="2"/>` + body('#ffe0e6') + `<ellipse cx="50" cy="18" rx="16" ry="4" fill="none" stroke="#ffd54f" stroke-width="3"/>` + face({ eyes: 'happy' }) + `<path d="M50 84 C42 76 38 72 42 68 C45 65 49 67 50 70 C51 67 55 65 58 68 C62 72 58 76 50 84 Z" fill="#ff4081"/>`);
    case 'jester':
      return wrap(body('#ffe0b2') + `<path d="M28 38 Q20 14 8 22 Q22 22 34 34 Z" fill="#e53935"/><path d="M72 38 Q80 14 92 22 Q78 22 66 34 Z" fill="#1e88e5"/><path d="M28 38 Q50 22 72 38 Z" fill="#fdd835"/><circle cx="9" cy="22" r="4" fill="#ffd54f"/><circle cx="91" cy="22" r="4" fill="#ffd54f"/>` + face({ eyes: 'happy' }) + `<path d="M30 70 l10 8 l10 -8 l10 8 l10 -8" stroke="#e53935" stroke-width="4" fill="none" stroke-linejoin="round"/>`);
  }
}

/** The village at night (home screen and night screens). */
export function villageScene(): string {
  const house = (x: number, y: number, w: number, roof: string, wall: string, lit = true) =>
    `<g transform="translate(${x} ${y})"><path d="M0 ${w * 0.55} L${w / 2} 0 L${w} ${w * 0.55} Z" fill="${roof}"/><rect x="${w * 0.1}" y="${w * 0.5}" width="${w * 0.8}" height="${w * 0.6}" fill="${wall}"/>` +
    `<rect x="${w * 0.22}" y="${w * 0.66}" width="${w * 0.18}" height="${w * 0.18}" rx="2" fill="${lit ? '#ffd54f' : '#3a2f5a'}"/><rect x="${w * 0.56}" y="${w * 0.8}" width="${w * 0.2}" height="${w * 0.3}" rx="2" fill="#5d4037"/>` +
    `${garlicPath(w * 0.5, w * 0.36, w * 0.012)}</g>`;
  const bat = (x: number, y: number, s: number) =>
    `<path transform="translate(${x} ${y}) scale(${s})" d="M0 0 q-6 -6 -14 -2 q4 2 4 6 q-4 -2 -8 2 q8 0 12 4 q2 -4 6 -4 q4 0 6 4 q4 -4 12 -4 q-4 -4 -8 -2 q0 -4 4 -6 q-8 -4 -14 2 Z" fill="#2a1838"/>`;
  return wrap(
    `<defs><radialGradient id="mg" cx=".5" cy=".5" r=".5"><stop offset=".7" stop-color="#fff7d6"/><stop offset="1" stop-color="#fff7d6" stop-opacity="0"/></radialGradient></defs>` +
      `<circle cx="150" cy="58" r="44" fill="url(#mg)" opacity=".5"/><circle cx="150" cy="58" r="32" fill="#fff4c2"/><circle cx="140" cy="50" r="5" fill="#f3e3a0"/><circle cx="160" cy="66" r="7" fill="#f3e3a0"/>` +
      [12, 40, 70, 96, 186, 200, 120].map((x, i) => `<circle cx="${x}" cy="${14 + ((i * 37) % 50)}" r="${i % 2 ? 1.4 : 2}" fill="#fff" opacity=".8"/>`).join('') +
      bat(60, 40, 0.9) + bat(96, 26, 0.6) +
      `<path d="M0 150 Q50 118 100 134 Q150 112 210 136 L210 210 L0 210 Z" fill="#2b1d4f"/>` +
      house(20, 112, 44, '#7e57c2', '#ede7f6') + house(78, 100, 54, '#e57373', '#fff3e0') + house(146, 116, 42, '#4db6ac', '#e0f2f1', false) +
      `<path d="M0 176 Q100 160 210 176 L210 210 L0 210 Z" fill="#1d1338"/>`,
    '0 0 210 210',
  );
}

/** Small round icons (stroke = currentColor). */
const ic = (d: string, fill = false) =>
  `<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="${d}" ${fill ? 'fill="currentColor"' : 'fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"'}/></svg>`;
export const ICON = {
  back: ic('M15 5l-7 7 7 7'),
  gear: ic('M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.9 1.2V21a2 2 0 1 1-4 0v-.1A1.7 1.7 0 0 0 7 19.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.7 1.7 0 0 0 3 13.6H3a2 2 0 1 1 0-4h.1A1.7 1.7 0 0 0 4.7 7l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.7 1.7 0 0 0 10.4 3V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 2.9 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0 1.2 2.9H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z'),
  info: ic('M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z M12 16v-5 M12 8h.01'),
  plus: ic('M12 5v14 M5 12h14'),
  minus: ic('M5 12h14'),
  x: ic('M6 6l12 12 M18 6L6 18'),
  up: ic('M6 15l6-6 6 6'),
  down: ic('M6 9l6 6 6-6'),
  check: ic('M5 12.5l4.5 4.5L19 7.5'),
  menu: ic('M5 12h.01 M12 12h.01 M19 12h.01'),
  moon: ic('M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5Z'),
  sun: ic('M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10Z M12 1v2 M12 21v2 M4.2 4.2l1.4 1.4 M18.4 18.4l1.4 1.4 M1 12h2 M21 12h2 M4.2 19.8l1.4-1.4 M18.4 5.6l1.4-1.4'),
  heart: ic('M12 21s-8-5.3-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.7-8 11-8 11Z', true),
  eye: ic('M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z'),
  timer: ic('M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16Z M12 9v4l2.5 2.5 M9 2h6'),
  globe: ic('M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z M2 12h20 M12 2a15 15 0 0 1 0 20 M12 2a15 15 0 0 0 0 20'),
  users: ic('M16 20v-1.5a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4V20 M9.5 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z M21 20v-1.5a4 4 0 0 0-3-3.9 M15.5 4.2a3.5 3.5 0 0 1 0 6.6'),
  bat: ic('M12 9c-1 0-1.5 1-1.5 1L8 8c-2-1.5-5-1-6 1 2 0 3 1 3 3 1-1 3-1 4 1 1-1 2-1 3 1 1-2 2-2 3-1 1-2 3-2 4-1 0-2 1-3 3-3-1-2-4-2.5-6-1l-2.5 2S13 9 12 9Z', true),
};

/** The game logo: name with a garlic bulb, used on the home screen. */
export const garlicIcon = (size = 24) => `<svg viewBox="-12 -16 24 28" width="${size}" height="${size}" aria-hidden="true">${garlicPath(0, 0, 1)}</svg>`;
