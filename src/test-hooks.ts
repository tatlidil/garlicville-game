// Test hooks for tools/e2e.ts. Only loaded by the dev server and VITE_GV_TEST=1 builds (see main.ts); the release
// bundle never contains this file.

import { testView, timing } from './ui/play.ts';
import { currentScreen } from './ui/app.ts';

export function installTestHooks() {
  (window as unknown as { __gv: unknown }).__gv = {
    screen: () => currentScreen,
    /** The full engine state (roles included) — tests only. */
    state: () => testView()?.s ?? null,
    saved: () => testView()?.cur ?? null,
    /** Shortens the 12-second private turn so e2e runs stay fast. */
    setMinTurn: (ms: number) => (timing.minTurnMs = ms),
    setCountdown: (ms: number) => (timing.countdownMs = ms),
  };
}
