// Procedural sound: every effect and the menu music are built from oscillators and one noise buffer. No audio files.
// The AudioContext is created on the first user gesture (iOS requires it).

import { settings } from '../meta/state.ts';
import { privateMode } from '../services/privacy.ts';

let ctx: AudioContext | null = null;
let master: GainNode;
let sfxBus: GainNode;
let musicBus: GainNode;
let noise: AudioBuffer;
let musicTimer = 0;
let musicOn = false;
let musicStep = 0;
let musicNext = 0;

function init(): AudioContext | null {
  if (ctx) return ctx;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.9;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -10;
  comp.ratio.value = 6;
  master.connect(comp).connect(ctx.destination);
  sfxBus = ctx.createGain();
  sfxBus.connect(master);
  musicBus = ctx.createGain();
  musicBus.gain.value = 0.22;
  musicBus.connect(master);
  noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return ctx;
}

const now = () => ctx!.currentTime + 0.005;

interface ToneO {
  type?: OscillatorType;
  f: number;
  to?: number;
  at?: number;
  dur: number;
  vol: number;
  attack?: number;
  bus?: GainNode;
}

function tone({ type = 'sine', f, to, at = 0, dur, vol, attack = 0.005, bus }: ToneO) {
  const c = ctx!;
  const t = now() + at;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(bus ?? sfxBus);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function hiss(at: number, dur: number, vol: number, f: number, q = 1, type: BiquadFilterType = 'bandpass', to?: number) {
  const c = ctx!;
  const t = now() + at;
  const s = c.createBufferSource();
  s.buffer = noise;
  const fl = c.createBiquadFilter();
  fl.type = type;
  fl.frequency.setValueAtTime(f, t);
  if (to) fl.frequency.exponentialRampToValueAtTime(to, t + dur);
  fl.Q.value = q;
  const g = c.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(fl).connect(g).connect(sfxBus);
  s.start(t, Math.random() * 0.5);
  s.stop(t + dur + 0.02);
}

/** Marimba-like note: sine + quick overtone. */
function mallet(f: number, at: number, vol: number, bus?: GainNode) {
  tone({ f, at, dur: 0.45, vol, bus });
  tone({ f: f * 4, at, dur: 0.08, vol: vol * 0.25, bus });
}

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

function play(fn: () => void) {
  if (!settings.sound || privateMode.on) return;
  if (!init()) return;
  try {
    fn();
  } catch {
    /* audio failures never break the game */
  }
}

export const sfx = {
  unlock() {
    const c = init();
    if (c && c.state !== 'running') void c.resume();
  },
  suspend() {
    if (ctx && ctx.state === 'running') void ctx.suspend();
  },
  resume() {
    if (ctx && ctx.state !== 'running') void ctx.resume();
  },
  tap: () => play(() => mallet(hz(79), 0, 0.12)),
  back: () => play(() => mallet(hz(72), 0, 0.1)),
  toggle: (on: boolean) => play(() => mallet(hz(on ? 84 : 76), 0, 0.1)),
  add: () => play(() => (mallet(hz(76), 0, 0.12), mallet(hz(83), 0.06, 0.12))),
  remove: () => play(() => tone({ f: 500, to: 250, dur: 0.15, vol: 0.12, type: 'triangle' })),
  pass: () => play(() => [72, 76, 79].forEach((m, i) => mallet(hz(m), i * 0.07, 0.1))),
  /** Night falls: an owl's two hoots over crickets. */
  night: () =>
    play(() => {
      tone({ f: hz(64), to: hz(62), at: 0, dur: 0.35, vol: 0.16, attack: 0.05 });
      tone({ f: hz(64), to: hz(61), at: 0.5, dur: 0.6, vol: 0.16, attack: 0.05 });
      for (let i = 0; i < 6; i++) hiss(1.1 + i * 0.12, 0.05, 0.05, 4500, 8);
    }),
  /** Dawn: the garlic bell (three warm bell strokes). */
  dawn: () =>
    play(() =>
      [0, 0.45, 0.9].forEach((a, i) => {
        const f = hz([72, 76, 79][i]);
        tone({ f, at: a, dur: 1.4, vol: 0.14, attack: 0.002 });
        tone({ f: f * 2.76, at: a, dur: 0.6, vol: 0.05, attack: 0.002 });
        tone({ f: f * 5.4, at: a, dur: 0.25, vol: 0.02, attack: 0.002 });
      }),
    ),
  /** Someone becomes a ghost: a soft cartoon "poof" + a little "wooo". */
  poof: () =>
    play(() => {
      hiss(0, 0.35, 0.3, 900, 0.6, 'lowpass', 200);
      tone({ type: 'sine', f: hz(67), to: hz(74), at: 0.25, dur: 0.6, vol: 0.08, attack: 0.1 });
    }),
  nobody: () => play(() => [72, 79, 84].forEach((m, i) => mallet(hz(m), i * 0.08, 0.14))),
  beep: (last = false) => play(() => tone({ type: 'square', f: last ? 1046 : 660, dur: last ? 0.35 : 0.12, vol: 0.07 })),
  tick: () => play(() => (tone({ type: 'square', f: 1800, dur: 0.03, vol: 0.05 }), hiss(0, 0.03, 0.08, 3000, 3))),
  timeUp: () => play(() => [0, 0.18, 0.36].forEach((a) => tone({ type: 'square', f: 880, at: a, dur: 0.12, vol: 0.08 }))),
  /** Banishment: a short organ sting. */
  banish: () =>
    play(() => {
      [55, 58, 62].forEach((m) => tone({ type: 'sawtooth', f: hz(m), dur: 0.9, vol: 0.05, attack: 0.02 }));
      tone({ type: 'sine', f: hz(43), dur: 1, vol: 0.2 });
    }),
  win: () =>
    play(() => {
      [60, 64, 67, 72].forEach((m, i) => mallet(hz(m), i * 0.1, 0.14));
      [72, 76, 79, 84].forEach((m) => tone({ type: 'triangle', f: hz(m), at: 0.45, dur: 0.9, vol: 0.07, attack: 0.03 }));
    }),
  /** Vampires win: spooky organ chord, then a bat squeak. */
  vampireWin: () =>
    play(() => {
      [50, 53, 57, 60].forEach((m, i) => tone({ type: 'sawtooth', f: hz(m), at: i * 0.12, dur: 1.4, vol: 0.045, attack: 0.03 }));
      tone({ type: 'sine', f: 2400, to: 3600, at: 1.2, dur: 0.08, vol: 0.06 });
      tone({ type: 'sine', f: 2600, to: 3800, at: 1.32, dur: 0.08, vol: 0.06 });
    }),
  /** Jester wins: a bouncy kazoo-ish "ta-da". */
  jesterWin: () =>
    play(() => {
      tone({ type: 'square', f: hz(72), to: hz(74), dur: 0.18, vol: 0.06 });
      tone({ type: 'square', f: hz(79), to: hz(84), at: 0.2, dur: 0.5, vol: 0.07 });
      [0, 0.1, 0.2, 0.3].forEach((a) => tone({ f: hz(96), at: 0.25 + a, dur: 0.06, vol: 0.04 }));
    }),

  /** Gentle music-box waltz on menus; never during play so people can hear each other. */
  music(on: boolean) {
    musicOn = on && settings.music;
    if (!musicOn) {
      if (musicTimer) clearInterval(musicTimer);
      musicTimer = 0;
      if (ctx) musicBus.gain.setTargetAtTime(0, ctx.currentTime, 0.2);
      return;
    }
    if (!init() || musicTimer) return;
    musicBus.gain.setTargetAtTime(0.2, ctx!.currentTime, 0.3);
    musicNext = ctx!.currentTime + 0.1;
    // D minor-ish, cosy-spooky waltz (3/4): bass on 1, music-box notes on 2 and 3.
    const BARS = [
      [50, 69, 65], [50, 69, 65], [46, 70, 65], [46, 70, 67],
      [48, 72, 67], [48, 72, 64], [45, 69, 64], [45, 73, 69],
    ];
    const step = 0.28;
    musicTimer = window.setInterval(() => {
      if (!ctx || ctx.state !== 'running') return;
      while (musicNext < ctx.currentTime + 0.3) {
        const bar = BARS[Math.floor(musicStep / 3) % BARS.length];
        const beat = musicStep % 3;
        const at = musicNext - ctx.currentTime - 0.005;
        if (beat === 0) tone({ f: hz(bar[0]), at, dur: 0.8, vol: 0.16, bus: musicBus, attack: 0.02 });
        else mallet(hz(bar[beat] + 12), at, 0.07, musicBus);
        musicStep++;
        musicNext += step;
      }
    }, 100);
  },
};
