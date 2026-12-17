# Garlicville — design

> Some of your neighbours have tiny fangs. Find them before they take over the village.

A pass-the-phone Vampire–Villager party game (Werewolf / Mafia family) for 4–20 players in one room. One iPhone,
portrait, fully offline. No accounts, no network. 11 languages. Cartoon, bloodless,
cute vampires. This file is the full rule set and design. **Every rule the engine implements is written here first;
the engine and its tests follow this file, not the other way round.**

Rules marked **[Q1]…[Q7]** were real design choices between alternatives; the decisions and the rejected options are
listed in §14.

---

## 1. Name

Garlicville: a cosy lantern-lit village where every door has a garlic braid, and yet some neighbours have tiny fangs.
Garlic is the village's whole personality: garlic lanterns, the garlic bell at dawn, the Hunter's garlic dart.
The name is funny on sight (vampires hiding in the one town that is all garlic), it tells the genre without saying
"vampire", it gives the game its own objects and sounds (garlic braids, the dawn bell), and it is easy to say aloud.
The brand stays "Garlicville" in Latin letters in every language; the subtitle is localized ("Vampire party game for
one phone" etc.). Alternatives considered: Fang Hollow, Batsville.

---

## 2. Words used in this file
- **Player**: a person who has a role. In human-narrator mode the narrator is not a player.
- **Living / out**: a player is living until they go *out*. Out players never come back.
- **Team**: Village or Vampires. Everybody except Vampires is on the Village team (Doctor, Seer, Hunter, Witch, Cupid,
  Villager), except the **Jester**, who is on no team.
- **Resolution**: one death source together with everything it triggers (heartbreak, the Hunter's shot), processed
  until nothing is pending. See §8.

## 3. Players and roles

### 3.1 Player count
- 4 to 20 players. In human-narrator mode the narrator comes on top (5–21 people in the room).
- Names are optional ("Player 1…" in the chosen language). Seating order = the order in the list (move up/down buttons);
  phone-narrator night turns and secret votes follow it.

### 3.2 Roles
| Role | Team | Count | Short rule |
|---|---|---|---|
| Vampire | Vampires | 1…max | Each night the vampires visit one non-vampire, who goes out. Vampires know each other. |
| Villager | Village | the rest | No power. |
| Doctor | Village | 0/1 | Each night protects one living player from the vampires' visit. |
| Seer | Village | 0/1 | Each night checks one living player: "Vampire" or "Not a vampire". |
| Hunter | Village | 0/1 | When the Hunter goes out (any cause), they take one living player out with them. |
| Witch | Village | 0/1 | One rescue potion and one poison potion per game. |
| Cupid | Village | 0/1 | On the first night links two players as Lovers. If one Lover goes out, the other goes out too. |
| Jester | none | 0/1 | Wins alone if banished by the day vote. |

- Default setup: Vampires + Villagers only. Every other role is a toggle on the setup screen, each with a one-line
  explanation and an ⓘ card. Each optional role is 0 or 1.
- The role list of the game is **public**: it is shown on the setup screen, on the day screen and in the narrator
  script ("In this game: 2 Vampires, Seer, Doctor, 5 Villagers").

### 3.3 Limits (the setup screen enforces them; the engine rejects anything else)
- `1 ≤ vampires ≤ floor(players / 3)`. So 4–5 players: 1; 6–8: up to 2; 9–11: up to 3; … 18–20: up to 6.
  This guarantees that vampires are fewer than the others at the start and still fewer after the first night's
  visit.
- `vampires + optional roles ≤ players`. Zero plain Villagers is allowed.
- Recommended vampire count (pre-selected): 1 for 4–7 players, 2 for 8–11, 3 for 12–15, 4 for 16–20.
- If the player count drops below what the chosen roles need, the setup screen lowers the vampire count / turns off
  the last added role and says so; it never starts an invalid game.

### 3.4 Dealing
- Roles are shuffled with a seeded RNG (seed stored with the game, so a game can be replayed exactly in tests).
- Fairness across "Play again": a player who was a Vampire last game is drawn with lower weight for Vampire, so the same
  person is rarely a Vampire twice in a row. The draw stays random; nobody is excluded.

## 4. Game flow

```
Setup → Role reveal → Night 1 → Dawn → Day 1 (discussion → vote → banish) → Night 2 → Dawn → Day 2 → … → End
```

- The game starts with **Night 1**. **[Q2]** The vampires visit on Night 1 too (classic).
- The win check runs after every resolution (§9). The game ends the moment a side has won; nothing after that
  (no further night, no Hunter shot that was not already triggered — see §9.2) happens.
- Nights and days are numbered from 1. Day *n* follows Night *n*.

### 4.1 Role reveal
Every player privately sees their role card (what it does, their goal). Vampires also see the names of the other
vampires. Cupid (if any) chooses the Lovers during their own reveal turn in phone-narrator mode (§6.3); in
human-narrator mode Cupid acts on Night 1 as usual.

### 4.2 Night order (human-narrator script, and the order in which phone-mode actions are resolved)
1. Night 1 only: **Cupid** wakes, points at two players → the narrator taps them. Cupid sleeps.
2. Night 1 only: **Lovers** wake, see each other, sleep.
3. Night 1 only: **Vampires** wake, see each other (every later night they skip this line).
4. **Seer** wakes, points at a player; the narrator taps the player and shows the answer by gesture (nod = vampire,
   head-shake = not a vampire; the app shows which).
5. **Doctor** wakes, points at a player to protect.
6. **Vampires** wake, agree silently, point at a victim.
7. **Witch** wakes; the narrator points at the vampires' victim; the Witch signals rescue yes/no, then may point at
   someone to poison.
8. Dawn.

Roles that are out (or have nothing left to do, e.g. a Witch with both potions used) are **still called** in human-
narrator mode, so nobody learns who is out or what is used up: the script shows the line greyed with "(out — read the
line anyway, wait about 5 seconds, tap Next)".

### 4.3 Dawn
- The app announces who went out tonight, in seating order, **without the cause** (bite and poison look the same).
  If nobody went out: "Everyone woke up! Nobody went out tonight." It never says who was saved or by whom.
- Then any Hunter shot is taken (§5.3), then heartbreak (§5.5) — all as one resolution (§8).
- Role reveal on going out: **[Q6]** the role of every player who goes out is shown to everyone.

### 4.4 Day
1. **Discussion**: optional timer (Off, 1, 2, 3, 5 minutes; default Off). The public day screen shows the living
   players, the out players (with their role, [Q6]), the public role list and the day number.
2. **Vote**: open or secret, chosen at setup (§7).
3. **Banish**: the chosen player goes out (resolution, §8). Banished Jester → Jester wins (§5.7).
4. Night falls.

## 5. Role rules in full

### 5.1 Vampires
- Each night the vampires choose exactly one victim. They cannot skip.
- Valid victims: any **living non-vampire** (vampires can never target a vampire, including in phone-narrator mode
  where vampire names are shown greyed with a bat badge).
- Multiple vampires: in human-narrator mode they agree silently and the narrator taps one victim. In phone-narrator
  mode each living vampire votes on their own turn and sees the votes of the vampires who went before them that night
  ("Vlad → Maya"). The victim is the player with the most vampire votes; if tied, the tied player picked **most
  recently** wins (the last vampire's word counts). The vampire screen explains this.
- The victim goes out at dawn unless protected by the Doctor or rescued by the Witch.
- A vampire stays a vampire if they are a Lover; they may vote to visit their own Lover (and would then go out of
  heartbreak).

### 5.2 Doctor
- Each night protects exactly one living player. Protection blocks **only the vampires' visit** that night. It does
  not block poison, the Hunter's shot, heartbreak or the day vote.
- **Never the same player two nights in a row** (the player protected on the Doctor's previous night is greyed).
- Self-protection: **[Q3]** allowed (but not two nights in a row either).
- The Doctor is never told whether the protection mattered.

### 5.3 Hunter
- When the Hunter goes out for **any** reason (visit, poison, banishment, heartbreak), they immediately take one
  **living** player out with them. They must choose; there is no "hold fire".
- The shot is public: the app says "Maya was the Hunter! Maya, choose who you take with you." (This reveals the Hunter
  role even if [Q6] hides roles.)
- Hunter going out at night: the shot happens at dawn after the night's deaths are announced. Heartbreak from the same
  dawn is applied first, so the Hunter only chooses among players who are still living.
- The Hunter's target goes out regardless of the Doctor and the Witch.
- If nobody is left alive when the Hunter would shoot (everyone went out in the same resolution), there is no shot.
- If the shot hits a Lover, the partner goes out of heartbreak (same resolution).
- Chains end: there is one Hunter and one pair of Lovers, so a resolution has at most: 2 night deaths → heartbreak →
  Hunter shot → heartbreak. The engine still processes a generic queue and the tests assert termination.

### 5.4 Witch
- Has one **rescue** potion and one **poison** potion for the whole game. She may use both on the same night.
- **Rescue** saves the vampires' victim of that night. She may rescue herself.
- **Poison** sends one living player out at dawn (any player except herself). Poison ignores the Doctor.
- She cannot rescue and poison the same player on the same night.
- Human-narrator mode: the narrator shows her the vampires' victim **even if the Doctor protected that player**
  (the Witch never learns about the Doctor). If she rescues an already protected player, the rescue is still used up.
- Phone-narrator mode: **[Q7]** *armed rescue*. On her turn she cannot know the victim yet (the phone
  visits players in seating order, so the vampires may come after her). Instead she can **arm** the rescue: "If the
  vampires visit someone tonight, save them." The armed rescue is used up only if it actually saves someone (i.e. the
  Doctor did not already protect the victim); otherwise it stays in her bottle and she is told so on her next turn.
  (Rejected alternative: an extra lap every night while she holds the rescue potion.)

### 5.5 Cupid and the Lovers
- Cupid chooses two different living players on Night 1 (phone mode: during their reveal turn). Cupid may choose
  themself. Cupid has no power after that and is a Village player.
- Each Lover learns **who** their partner is, not the partner's role.
- If one Lover goes out for any reason, the other goes out at once ("heartbreak"), in the same resolution.
  Protection and rescue never stop heartbreak.
- Lovers on opposite teams (one Vampire): **[Q5]** each keeps their own team and goal; the link only
  means they go out together. (A Village Lover whose Vampire partner is banished goes out too; if the Village then
  wins, that Lover still wins with the Village, like every out teammate.)
- Lovers may vote for each other and the vampires may visit a Lover.

### 5.6 Seer
- Each night checks one living player other than themself. Answer: "Vampire" or "Not a vampire". The Jester, Cupid,
  Lovers and everyone else who is not a Vampire show as "Not a vampire".
- Re-checking the same player is allowed (it is just a wasted night).

### 5.7 Jester
- Counts as a non-vampire for the vampire win (§9) and for the Seer.
- Wins **only** if banished by the day vote (including a revote). Going out any other way (visit, poison, Hunter,
  heartbreak) is just going out.
- A Jester banishment ends the game immediately: the Jester wins alone, everybody else loses, even if the same
  banishment would also have triggered heartbreak or a Hunter shot.

## 6. Phone-narrator mode (everyone plays)

### 6.1 Principle: every private turn looks and lasts the same
- The phone visits every **living** player once per lap, in seating order. The starting player moves one seat to the
  next living player each night, so it is not always the same person first.
- Every turn has the same shape: **Pass screen** ("Pass the phone to MAYA", no role info) → Maya presses "It's me" →
  **Step 1: choose a player** (the full list of living players, including "You", in seating order; invalid choices are
  greyed, never removed, so every list has the same length) → Confirm → **Step 2: information** → Done.
- **The choice is saved only when Done is pressed** (step 2 shows the result of a dry run). If the app is closed
  before Done, the turn starts again at the pass screen and nothing was recorded.
- **Fixed duration:** the Done button only appears when 12 seconds have passed since the turn opened (a soft ring
  fills up). Every role, every night. If someone is slower, it simply takes longer, as it would for anyone.
- No sound during private turns; the same single haptic on every Confirm and every Done. Same night colours for every
  role; the role name is small at the top, no role-coloured art on the turn screen.
- What Step 1 asks:
  - Vampire: "Who do the vampires visit?" (vampires greyed with 🦇; pack votes so far shown).
  - Doctor: "Who do you protect?" (last night's choice greyed; self per [Q3]).
  - Seer: "Whom do you check?" (self greyed).
  - Witch: "Use a potion?" — the same list with two toggles above it ("Arm rescue", "Poison: pick a player"),
    or "No potion"; empty bottles are shown empty.
  - Everyone else (Villager, Jester, Hunter, Cupid after Night 1, Lovers): **"Hunch: who do you think is a vampire?"**
    (self greyed). Hunches are never used during the game and never shown before the end. At the end they become the
    "Sharpest nose" award (most hunches on real vampires). So the decoy tap means something without leaking anything.
- What Step 2 shows: Seer → the answer. Vampire → "Your pack: …; tonight's choice so far: …". Lovers (Night 1) →
  "💘 You are in love with X". Everyone else → "Got it. Sleep tight."

### 6.2 Out players
- Out players are **skipped** at night and do not vote. The set of out players is public, so skipping leaks nothing.
  They become little ghosts on the village screen and are asked to stay silent (the app shows "Ghosts don't talk 🤫"
  on the day screen).

### 6.3 Role reveal lap
- Same turn shape and the same 12-second minimum: Step 1 is the role card (hold to view), Step 2 is: Cupid → choose
  the two Lovers; Vampire → names of the pack; everyone else → "Got it".
- Night 1 is a separate lap after the reveal lap, so the Lovers can be told on their Night 1 turn no matter where they
  sit relative to Cupid.

### 6.4 Night resolution order
The phone collects all choices during the lap, then resolves them in the §4.2 order: Seer result (already shown),
Doctor protection, vampire victim, Witch (armed rescue / poison) → dawn.

### 6.5 Day in phone mode
- Dawn and the day are on the public screen. The Hunter's shot is chosen on the public screen.
- Open vote: the group points, someone enters the result. Secret vote: phone lap (§7.2).

## 7. Day vote

### 7.1 Open vote
- The app says: "Discuss, then everyone points at their suspect on 3."
- Someone enters the result: the player with the most fingers, or **Tie** (choose the tied players), or **Nobody**
  (the group decides not to banish today). A confirmation shows the name before anything happens.
- Tie: **[Q4]** one revote among the tied players only; if still tied → nobody is banished today.

### 7.2 Secret vote
- The phone visits each living player in seating order (same pass screen as at night). Each picks one living player
  other than themself. There is no abstain (like pointing on 3).
- The app counts. The player with the most votes is banished. A tie is handled by the same [Q4] rule (secret revote
  among the tied; tied players vote too, but not for themselves).
- The public result shows the number of votes each player got, never who voted for whom.

### 7.3 Whatever the style
- Only living players vote and only living players can be banished.
- Banishment goes through the normal resolution (§8): heartbreak, Hunter shot, then the win check.

## 8. Resolution (how deaths are processed)

```
resolve(initialOuts):
  queue ← initialOuts (in seating order)
  while queue not empty:
    p ← pop(queue); if p already out: continue
    mark p out (cause recorded for the end screen only)
    if p is a Lover and partner living: push partner (heartbreak)
    if p is the Hunter: pendingShot ← true
    if queue is empty and pendingShot: Hunter chooses a living target → push target; pendingShot ← false
  then: win check (§9)
```

- Night: `initialOuts` = victim (unless protected/rescued) ∪ poison target. Day: `initialOuts` = banished player,
  but if that player is the Jester, the game ends with the Jester's win before anything else.
- The Hunter's choice waits until all automatic consequences (heartbreak) are applied, so the Hunter cannot pick
  someone who is already going out.

## 9. Winning

### 9.1 Conditions, checked in this order after every resolution
1. **Jester** banished by vote → Jester wins alone. (Checked at the banishment itself.)
2. **No living vampires** → **Village wins** (even if no Village player is left alive either).
3. **Living vampires ≥ living non-vampires** (Jester counts as non-vampire) → **Vampires win**.
4. Otherwise the game continues.

### 9.2 Consequences
- Team wins include out teammates: every Village player wins when the Village wins, every Vampire when the Vampires win.
  The Jester only wins in case 1.
- The check runs after the dawn resolution, after the banishment resolution, and (as a guard) at the start of every
  night and day. It is impossible for a game to continue with a winner, or to end without one.
- A Hunter shot that was triggered inside a resolution is always taken before the check (a Hunter's last stand can
  change the outcome). A Jester win ends the game instantly, even if the Jester was a Lover or this would have
  triggered the Hunter.

## 10. Human-narrator mode (one person narrates)
- The narrator sets up the game (players exclude the narrator). Roles are dealt by passing the phone round once
  (each player sees only their role), then the phone goes back to the narrator.
- **Narrator sheet:** a hold-to-view list of every player's role and status, always available to the narrator.
- **Script:** each night is a sequence of cards with the exact line to read aloud (large text, in the chosen language)
  and the input the narrator taps (Cupid's two players, the Seer's target with the answer gesture, the Doctor's
  choice, the vampires' victim, the Witch's decisions). Back is allowed within the current night until "Dawn" is
  tapped; after that the night is final.
- Out/finished roles are still called (§4.2), so the narrator never leaks information by skipping.
- Dawn, day, vote and Hunter work as in §4.3–§7, read by the narrator. Secret vote: the narrator passes the phone
  round the players.
- Input validation is identical to phone mode: the narrator cannot enter an invalid choice (e.g. the Doctor's last
  target is greyed with the reason shown).

## 11. Persistence and resume
- The game is stored as `setup + seed + list of actions`. State is always `replay(setup, seed, actions)`, so a
  restored game is exactly the game that was being played.
- Saved after every action (Capacitor Preferences on iOS). Killing the app or sending it to the background loses
  nothing.
- On resume during a private moment (a reveal, a night turn, a secret vote, the narrator sheet), the app opens on the
  neutral **pass screen** for that player (never on private content). A half-made choice that was not confirmed is
  discarded; the 12-second clock restarts.
- One game in progress at a time; "New game" asks for confirmation before discarding it.

## 12. Look, sound, language
- **Look:** a cosy storybook village at night (deep indigo sky, a huge soft moon, warm lantern windows, garlic
  braids), turning to a pastel morning for the day. Vampires are round, chibi, pastel-caped, rosy-cheeked, with two
  tiny fangs; villagers are round folk with hats; Cupid has a heart bow, the Witch a little cauldron, the Hunter a
  garlic crossbow, the Seer a crystal ball, the Doctor a garlic-green cross bag, the Jester a bell hat.
  Out players turn into little sheet-ghosts. No blood, no bodies, no coffins, no weapons pointed at faces.
  All art is drawn in code (Canvas/SVG paths); no stock images.
- **Words of the world:** vampires "visit"; out players "went out" / "are ghosts"; the day vote "banishes".
  The Witch's poison is a "sleeping potion" in the UI (same rule). Each language picks its own warm, natural words.
- **Sound:** procedural Web Audio (no files): owl and crickets at night fall, the dawn bell, a soft organ sting at the
  end, a cartoon "poof" when someone becomes a ghost, a fanfare for the winners. Private turns are silent (§6.1).
  Sound, music and haptics can each be turned off.
- **Languages:** `en`, `zh-Hans`, `hi`, `es`, `ar` (RTL), `fr`, `bn`, `pt`, `ru`, `id`, `tr`.
  UI and narrator scripts are written natively in each language (one writer + one independent reviewer per language),
  not machine-literal. Arabic uses `dir="rtl"` and CSS logical properties; plurals via `Intl.PluralRules`, digits via
  `Intl.NumberFormat`. System fonts for every script. Small iPhone (375×667) is the layout baseline.
- Accessibility: 44 pt targets, contrast ≥ 4.5:1, reduce-motion respected.

## 13. Engine and tests ("no logic errors" is the top priority)

### 13.1 Engine
- `src/engine/` is pure TypeScript with no DOM, no time and no randomness except a seeded RNG passed in. The UI only
  sends actions and renders state.
- `validateSetup(setup)` → list of errors (empty = OK). `newGame(setup, seed)` → state.
  `legalActions(state)` / `apply(state, action)` → new state, or a typed error with the state unchanged.
- The engine tells the UI what is pending: whose private turn, which choices are valid, what the narrator reads.
- Narrator script lines are i18n keys produced by the engine, so the script order is tested with the rules.

### 13.2 Tests (`npm test`)
- **Unit tests per rule** in this file: every numbered rule in §3–§11 has at least one test that names the section.
- **Every role combination**: all 2⁶ = 64 subsets of the optional roles × player counts 4…20 × allowed vampire counts
  × both narrator modes × both vote styles: setup validation, dealing, and a scripted game.
- **Edge cases**, at least: Doctor self/same target; Witch rescue + Doctor on the same victim (both modes); Witch
  rescue and poison on one night; Witch poisoned target protected by Doctor; Hunter bitten, banished, poisoned,
  heartbroken; Hunter shoots a Lover; Hunter is a Lover; Lovers on opposite teams for every win path; Cupid picks
  self; Jester banished while a Lover / in a revote; Jester visited/poisoned/shot; ties and revotes (open and secret);
  last vampire and last villager going out together (Village wins); two night deaths reaching parity; vampire vote
  ties in phone mode; game resumed from every possible action prefix.
- **Randomized simulation**: thousands of complete games with random setups and random legal actions in both modes.
  After every action the invariants are asserted:
  1. Out players never come back, never act, never vote, are never valid targets.
  2. Lovers are both living or both out after every resolution (except a Jester win, which stops everything).
  3. The game is over **iff** a §9 condition holds; there is exactly one winner side; winners match the rule.
  4. Doctor never protects the same player on two consecutive nights; self rule per [Q3].
  5. Each Witch potion is used at most once; she never poisons herself.
  6. The Hunter shoots exactly once iff they went out and the game was not ended by a Jester win first.
  7. The Jester wins iff banished by a vote.
  8. Vampires never target a vampire; at least one vampire lives while the game runs.
  9. The Seer's answers are always true.
  10. Phone mode: each lap gives every living player exactly one turn, with the same step count; out players none.
  11. Replay of the action log gives an identical state; save → load round-trips exactly.
  12. Illegal actions are rejected and leave the state unchanged.
  13. Every resolution terminates.

### 13.3 Mutation check (`npm run mutate`)
A copy of the engine gets one realistic rule bug at a time (24 of them: no heartbreak, Doctor may repeat, parity
needs a majority, Jester never wins, Hunter skipped, pack tie reversed, potions reusable, dead roles skipped in the
script, out players get turns, …). The tests must fail for every one. If a mutation survives, a rule is not covered.

### 13.4 Release test rounds
Before release, two separate, independent test rounds are run, each covering all three areas below. Round 2 starts
after the round-1 findings are fixed.
1. **UI:** every screen in all 11 languages at 375×667, 390×844 and 430×932; Arabic RTL mirrored correctly; no text
   overflow (longest strings per language); 44 pt targets; dark night / light day contrast; reduce-motion; app killed
   and resumed at every kind of screen (lands on the pass screen, never on private content); iOS simulator, small
   and large iPhone.
2. **Gameplay:** full games in both narrator modes × both vote styles × several role sets, played through the real
   UI by tapping (not through the engine); every role's power used at least once; ties, revotes, Hunter chains,
   Lovers, Jester win, Witch both modes; the narrator script read aloud in order; the end screen and awards correct.
3. **Security and privacy:**
   - No network: no `fetch`/XHR/WebSocket/external URLs in the bundle; a CSP that forbids connections; the network
     log stays empty while playing.
   - Data stays on the device (Capacitor Preferences only); nothing in logs; iOS privacy manifest present.
   - No secrets in the repo or the bundle (no API keys or signing keys inside the project).
   - Test hooks (`VITE_GV_TEST`) absent from the release bundle; the release CSP is `connect-src 'none'`.
   - Saved-game tampering: a corrupted or edited save is refused (never crashes, never shows wrong roles).
   - Information leaks inside the game: identical night turns (same steps, same minimum time, no sound, same
     haptics) for every role; no role hints in the DOM, accessibility labels, VoiceOver or screen titles while
     the phone is passed; the app switcher snapshot does not show private screens; resuming never reveals a role.

## 14. Design decisions

| # | Question | Decided | Rejected alternatives |
|---|---|---|---|
| Q1 | Name | Garlicville | Fang Hollow, Batsville |
| Q2 | Do vampires visit on Night 1? | Yes (classic, faster) | No: Night 1 only introductions (Cupid, Seer, vampires meet) |
| Q3 | Doctor self-protection | Allowed, never the same player twice in a row | Self only once per game; never self |
| Q4 | Tie in the day vote | One revote among the tied; still tied → nobody banished | Nobody banished at once; random among the tied |
| Q5 | Lovers on opposite teams | Keep own teams; only go out together | Classic: they become a third team and win only if they are the last two alive |
| Q6 | Show the role of players who go out? | Yes | No (harder deduction); a setup toggle |
| Q7 | Witch in phone-narrator mode | Armed rescue (one lap per night) | Extra lap each night while she has the rescue potion (classic Witch, nights twice as long) |

### Other fixed decisions
- 4–20 players; vampires ≤ players/3; each optional role at most once.
- The game starts at night. Dawn names who went out, never the cause, never who was saved.
- The vampire win is "vampires ≥ non-vampires"; the Jester counts as a non-vampire; "no vampires left" beats it.
- Doctor protection only blocks the vampires. Poison, the Hunter and heartbreak ignore it.
- Witch: may rescue herself, may not poison herself, may use both potions in one night; in human mode she is told the
  victim even if the Doctor protected them (rescue then still used up).
- Hunter must shoot; shoots after heartbreak; the shot is public.
- Lovers know each other's name, not role. Cupid may pick themself.
- Jester banished → game over at once, Jester wins alone.
- Phone mode: out players are skipped at night; every turn 12 s minimum, identical shape, silent; non-power roles
  give a "hunch" that is only used for an end-of-game award.
- Phone-mode multi-vampire choice: most votes, tie → the most recent pick.
- Secret vote has no abstain; open vote has "Nobody" for when the group agrees not to banish.

## 15. Product rules
- No accounts, no analytics, no network. Player names stay on the device.
- No hidden, switched-off or "coming soon" features, no placeholders. Every role, mode and language in the build is
  complete.
- Test hooks only in the dev server and `VITE_GV_TEST=1` builds.
- iPhone only, portrait, iOS 15+. Dev server port 5430.
