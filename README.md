# Garlicville

A pass-the-phone Vampire vs. Villagers party game (the Werewolf / Mafia family) for 4 to 20 players around one iPhone, in 11 languages, fully offline.

<p>
  <img src="docs/screenshots/home.jpg" width="240" alt="Home screen">
  <img src="docs/screenshots/night.jpg" width="240" alt="Private night turn in phone-narrator mode">
  <img src="docs/screenshots/narrator.jpg" width="240" alt="Human-narrator read-aloud script">
</p>

## What it does

- Two ways to play: the phone runs the night and everyone plays (each player takes a private turn), or one person narrates from a step-by-step read-aloud script.
- Eight roles: Vampire, Villager, Doctor, Seer, Hunter, Witch, Cupid (Lovers) and Jester, with setup limits enforced (4-20 players, at most one vampire per three players).
- Leak-resistant private turns: every role's night turn has the same steps, the same 12-second minimum, no sound and the same single haptic, so people at the table cannot tell roles apart. Non-power roles enter a "hunch" instead, which becomes an end-of-game award.
- Open or secret day vote, with one revote among tied players.
- A game in progress survives the app being killed; on resume it always opens on a neutral "pass the phone" screen, never on private content.
- 11 languages (English, Simplified Chinese, Hindi, Spanish, Arabic with RTL, French, Bengali, Portuguese, Russian, Indonesian, Turkish). All art is drawn in code as SVG and all sound is synthesized with Web Audio.

## Tech

- **Stack:** TypeScript, Vite, plain DOM (no UI framework), Capacitor 8 for iOS, Node's built-in test runner, puppeteer-core for end-to-end runs.
- **Rules first.** [`DESIGN.md`](DESIGN.md) is the full rule specification, with numbered sections. The engine and its tests cite those section numbers (for example `describe('§5.3 hunter', ...)`), so each rule can be traced from spec to code to test.
- **Pure engine.** `src/engine/` has no DOM, no clock and no randomness except a seeded RNG used only for dealing roles. `apply(state, action)` returns a new state or a typed error with the state unchanged; `legal.ts` lists every valid choice so the UI can grey out invalid options and the simulator can play random legal games.
- **Event-sourced saves.** A saved game is `setup + deal + action list` (`src/engine/game.ts`). Loading replays the actions through the engine, so a restored game is exactly the game that was played, and a corrupted or edited save is rejected instead of crashing or showing wrong roles.
- **Death resolution as a queue.** Night deaths, heartbreak between Lovers and the Hunter's shot are processed in one resolution loop until nothing is pending, followed by a single win check (DESIGN §8-§9).
- **UI driven by state.** `src/ui/play.ts` chooses the screen from the engine state on every render (`route()`), and every private moment starts from the pass screen.
- **Privacy by construction.** The release build's Content-Security-Policy is rewritten to `connect-src 'none'` by a small Vite plugin (`vite.config.ts`); test hooks (`src/test-hooks.ts`) are only included in dev and `VITE_GV_TEST=1` builds; `src/services/privacy.ts` silences sound during private turns.
- **i18n.** `src/i18n/en.ts` is the source of keys and types; each language is a separate chunk loaded on demand. Arabic sets `dir="rtl"` and wraps player names in Unicode isolates so Latin names keep their direction. `tools/i18n-check.ts` checks keys, placeholders and script per language.

## Project layout

```
src/
  engine/    types.ts, setup.ts (limits, dealing), engine.ts (state machine), legal.ts, game.ts (save/replay), rng.ts
  ui/        play.ts (game screens), menus.ts, app.ts, dom.ts
  i18n/      11 language files, index.ts (direction, formatting, isolation), langs.ts
  art/       art.ts (SVG village, characters, role art, icons)
  audio/     sfx.ts (Web Audio sound effects)
  meta/      state.ts (validated settings, players, current game)
  services/  storage.ts (Capacitor Preferences), haptics.ts, privacy.ts
tools/
  tests/     rules.test.ts, sim.test.ts, sim.ts, invariants.ts, helpers.ts
  sim.ts     long randomized simulation
  mutate.ts  mutation check of the test suite
  e2e.ts, test-matrix.sh   full games through the real UI in a headless browser
  i18n-check.ts, icon.ts, ios/ExportOptions.plist
ios/         Capacitor iOS project
DESIGN.md    rule specification and design
```

## Run it

Requires Node.js 22.18 or newer (the tools run `.ts` files directly with Node's type stripping).

```bash
npm ci
npm run dev                                  # http://localhost:5430
npm run build                                # type-check and production build into dist/
```

iOS (requires Xcode):

```bash
npm run build && npx cap sync ios && npx cap open ios
```

Set your own Apple Team ID in Xcode (Signing & Capabilities) before running on a device; `DEVELOPMENT_TEAM` is empty in this repository, and so is `teamID` in `tools/ios/ExportOptions.plist`. The bundle id is `com.tatlidil.garlicville`; change it if you sign with your own team.

## Tests

```bash
npm test             # tsc --noEmit, then 60 tests in 17 suites (about 1 minute)
npm run sim          # 50,000 random games (npm run sim 200000 for more)
npm run mutate       # plants 24 rule bugs one at a time; the tests must catch every one
```

- `tools/tests/rules.test.ts`: 58 scenario tests, one or more per numbered rule in DESIGN.md.
- `tools/tests/sim.test.ts`: every combination of the 6 optional roles (64 subsets) x 4-20 players x every allowed vampire count x both narrator modes x both vote styles (more than 15,000 setups played to the end), plus thousands of random games with random illegal actions mixed in.
- `tools/tests/invariants.ts`: 13 invariants checked after every action (out players never act, Lovers go out together, the game is over exactly when a win condition holds, replay gives an identical state, illegal actions leave the state unchanged, and so on).
- End-to-end: `npm run build:test && npm run preview:test`, then `sh tools/test-matrix.sh 6` plays full games through the real UI in every language at three iPhone sizes and checks for hidden-information leaks, layout overflow and console errors. It needs Google Chrome; set `CHROME_PATH` if it is not in `/Applications`.

## How it was built

Garlicville is a personal project. It was built with an AI-directed workflow: I set the product direction, the rules and design decisions in DESIGN.md, and the acceptance tests, and Claude Code agents wrote most of the implementation under that review.

## License

Copyright (c) 2026 Onur Tatlidil. All rights reserved. The source is published for review only.
