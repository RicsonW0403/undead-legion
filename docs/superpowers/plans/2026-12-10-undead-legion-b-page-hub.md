# Undead Legion — Plan B: the page, playback, local mode and hub registration

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Prerequisite:** Plan A (`docs/superpowers/plans/2026-12-10-undead-legion-a-engine-server.md`) is complete. This plan uses its rules module, engine, event script, player API and admin API unchanged.

**Goal:** The playable Undead Legion page. It covers:
- a pixel-art 3×3 reel and battle lane that animates a round's event script, at 1×/2×/4× speed or skipped;
- bets and auto-spin;
- a browser-only local mode and a server mode inside game-hub's iframe;
- a stand-in admin page with a browser simulator;
- packaging, and the game's registration in game-hub.

**Architecture:**
- The page never decides an outcome in server mode. It plays back the `events` of a spin that the server has already settled.
- There is one backend interface with two implementations: `src/local-backend.js` runs Plan A's engine in the browser; `src/server-backend.js` calls `/api/legion/*`.
- Playback is split into two parts:
  - a pure model, `src/playback.js`, which folds events into a `SceneState` and gives each event a duration;
  - a canvas renderer, `src/scene.js` with `src/sprites.js`, which draws a `SceneState` plus the current beat's progress.
- Sprites are palette-indexed grids in code, behind `src/assets.js`, so real art can replace them later.

**Tech Stack:** Plan A's pins. Plain JS in `src/` (scratch-card style), Canvas 2D, Playwright 1.49.1 tools.

**Spec:** `docs/superpowers/specs/2026-12-10-undead-legion-design.md`. This plan relies on decisions 9, 11, 12, 13, 15 and 16, readings (i) and (j), and the event script. Game-hub's Contracts 2 (iframe) and 3 (admin) also apply. The design document wins over this plan.

**Sources to copy from** (copy and adapt; never import across repos):
- `/home/pc/orca/projects/scratch-card` at HEAD:
  - `src/{random,format,sfx,history,strings,server-backend,hub,main,ui}.js`, `src/local-backend.js` (the template), `index.html`, `src/style.css`;
  - `admin.html` with `src/admin*.{js,css}` and `src/sim-worker.js`;
  - `tools/{env.sh,shot.mjs,e2e-test.mjs}`;
  - `Dockerfile`, `compose.yaml`, `render.yaml`, `.env.example`, `docs/deploy.md`, and the `README.md` layout.
- **Never** copy, trace or match any image from the docx (the Slotbound screenshots and the 12 GIFs). All art is original (design decision 9).

## Global Constraints

- Plan A's Global Constraints hold: port 5178, ids, units, bet steps, code style and commits.
- localStorage keys:
  - `undead-legion-local-v1`: the local save;
  - `undead-legion-test-rules-v1`: the stand-in admin's rules;
  - `undead-legion-session-v1`: the server session token;
  - `undead-legion-mute-v1`: the mute setting;
  - `undead-legion-speed-v1`: the playback speed;
  - `undead-legion-bet-v1`: the last bet.
- Local mode starts at 1,000,000 coins (100,000,000 cents). The "+1,000 demo coins" button (100,000 cents) appears only in local mode, and only while the balance is below the smallest bet.
- Text is English only, and every string lives in `src/strings.js`. Names:
  - soldiers: Footman, Armoured, Death Knight;
  - the feature: "Feature Spin";
  - buttons: Spin, Auto, Skip, and the speeds 1×, 2×, 4×.
- Layout:
  - **Landscape:** the reels on the left; on the right a horizontal battle lane with 5 stone platforms (the soldier stands on the leftmost, the queue behind it, the monster on the rightmost, and the middle ones are walking room); balance, bet and win on top; Spin and Auto below.
  - **Portrait:** the reels above the lane.
  - It must fit 844×390, 390×844 and 320×568 with no scrolling. Pixels are crisp at any `devicePixelRatio` (integer scale, `imageSmoothingEnabled = false`).
- Scenes: normal mode is a forest with beasts. Feature Spin is hell with demons. Chests are green (heal), gold (gold) and purple (Feature Spin).
- Money shown is coins (`format.js`). Multipliers are shown as `0.43×` from hundredths.
- `prefers-reduced-motion` turns off screen shake and flashes but keeps the beats.

## Review Focus

1. **The balance shows the win before the round has played.**
   - The server credits at spin (reading j), so the page shows `balance − payout` until playback ends or is skipped.
   - `hub:balance` is posted only then, once per spin.
   - Tests: Task 3 (`shownBalance`), Task 7 (`hub` timing), Task 7 e2e case 1.
2. **Reload or close mid-playback.**
   - A reload replays the `unseen` spin from the start, with no new spin and no new charge. `seen` is sent only after the end or Skip.
   - A reload after `seen` shows the idle board with the last result line.
   - Tests: Task 2, Task 5 browser test, Task 7 e2e case 2.
3. **Auto-spin.**
   - It never starts a spin during playback.
   - It stops on these, and says why:
     - a Feature Spin in the round;
     - a win ≥ 100× the bet;
     - a balance below the bet;
     - any error;
     - the count reaching 0;
     - the player pressing Stop.
   - Hiding the tab pauses it (the next spin waits until the tab is shown).
   - Tests: Task 5 (`autoNext`), Task 5 browser test.
4. **Very long rounds.**
   - A capped round with thousands of events builds its timeline in linear time and renders at least 30 fps at 4×.
   - Skip jumps to `stateAt(last)` from any beat, mid-reel or mid-Feature Spin, and shows the full total.
   - Tests: Task 3 (2,000-kill script), Task 4 browser check.
5. **Lost or repeated requests.**
   - The server backend retries a spin with the same `key` and body, and retries `seen`.
   - A corrupted local save starts fresh.
   - `hub:*` messages go only to the hub origin, only when framed, and never with `'*'`.
   - Tests: Task 2, Task 7.

---

## File map

| File | Responsibility | Task |
|---|---|---|
| `index.html`, `src/main.js`, `src/style.css`, `src/strings.js`, `src/format.js`, `src/sprites.js`, `src/assets.js`, `src/scene.js`, `tools/env.sh`, `tools/shot.mjs` | sprites and the static scene | 1 |
| `src/random.js`, `src/local-backend.js` | local mode backend | 2 |
| `src/playback.js` | pure playback model | 3 |
| `src/player.js`, `src/scene.js` (beats) | animated playback, speed, Skip | 4 |
| `src/game.js`, `src/ui.js`, `src/history.js`, `src/paytable.js`, `src/sfx.js`, `tools/legion-test.mjs` | the full local game | 5 |
| `admin.html`, `src/admin.js`, `src/admin-model.js`, `src/admin.css`, `src/sim-worker.js`, `tools/admin-test.mjs` | stand-in admin page | 6 |
| `src/server-backend.js`, `src/hub.js`, `tools/e2e-test.mjs` | server mode in the hub's iframe | 7 |
| `README.md`, `.env.example`, `Dockerfile`, `compose.yaml`, `render.yaml`, `docs/deploy.md` | packaging | 8 |
| game-hub: `apps/platform/src/hub/games.ts`, `apps/platform/tests/hub-games.test.ts`, `apps/admin/src/lib/services.ts`, `apps/admin/src/admin/lib/api.ts`, `apps/admin/README.md`, `docs/deploy.md`, the game-hub design spec's dev-port and service tables | hub registration | 9 |

---

### Task 1: Sprites and the static scene (showcase)

**Files:**
- Create: `index.html`, `src/main.js`, `src/style.css`, `src/strings.js`, `src/format.js` (copy), `src/sprites.js`, `src/assets.js`, `src/scene.js`, `tools/env.sh` and `tools/shot.mjs` (copy, default port 5178)
- Test: `tests/sprites.test.ts`

**Interfaces:**
- Produces:
  ```js
  // src/sprites.js — palette-indexed pixel art. rows: strings of w chars; '.' transparent, '0'-'9a-f' palette index.
  export const SPRITES          // { [name]: { w, h, palette: string[], rows: string[] } }
  export function drawSprite(ctx, name, x, y, scale, { flip = false, flash = 0, alpha = 1 } = {})   // flash 0..1 tints white
  // src/assets.js — the manifest; the only place that maps game roles to art (real art can replace it later)
  export const ASSETS = {
    soldiers: ['footman', 'armoured', 'deathKnight'],          // type 0..2
    beasts: ['slime', 'wolf', 'boar', 'treant', 'bear'],        // normal tiers 1..5
    demons: ['imp', 'hellhound', 'fiend', 'wraith', 'pitLord'], // Feature Spin tiers 1..5
    symbols: ['symFootman', 'symArmoured', 'symDeathKnight', 'symPortal', 'symSkull', 'symTombstone'], // SYMBOLS order
    chests: { heal: 'chestGreen', gold: 'chestGold', feature: 'chestPurple' },
    platform: 'platform',
  }
  // src/scene.js
  // SceneState = { world: 'normal'|'feature', reels: number[9] | null, soldier: SoldierView | null, queue: SoldierView[],
  //   monster: { tier, hp, maxHp, pay, protected } | null, kills: number, stage: number, total, featureTier: 0|1|2|3, banner: string | null }
  //   kills and stage are the current world's.
  export function createScene(canvas) // { render(state, beat = null, t = 0), resize() }   beat: a RoundEvent being animated, t: 0..1
  ```
  - Soldiers and monsters are 24×24 sprites, symbols and chests 16×16, and the platform 32×8.
  - Backgrounds (forest layers; hell with lava glow) are drawn procedurally at the pixel scale.
  - HP and attack labels sit above each fighter.

- [ ] **Step 1: Write the failing tests:**
  - every sprite has `rows.length === h` and every row `length === w`;
  - every non-`.` char indexes into `palette`;
  - every palette entry is `#rrggbb`;
  - every name in `ASSETS` (flattened) exists in `SPRITES`;
  - `ASSETS.symbols.length === SYMBOLS.length` (from `server/reels.ts`).
- [ ] **Step 2: Run** the tests and expect FAIL.
- [ ] **Step 3: Implement.**
  - The art: undead soldiers that read clearly as three types (rags and sword, plate and shield, horned helm and greatsword); five beasts and five demons growing in size and menace by tier; legible reel symbols.
  - `main.js` reads `?scene=forest|hell` and shows a fixed sample `SceneState`: a level-2 Armoured against a tier-3 monster, the reels showing a 6-of-a-kind, and in `hell` two queued soldiers. This is for screenshots.
  - The layout follows Global Constraints.
- [ ] **Step 4: Run** the tests and expect PASS. Then:
  - Start `npm run dev`.
  - Take `node tools/shot.mjs "http://localhost:5178/?scene=forest" shots/scene-forest-844x390.png 844 390`, and the same at 390×844 and 320×568, and `?scene=hell` at 844×390.
  - Look at every screenshot: nothing is cut off, pixels are crisp, and HP/attack labels are legible at 320 px.
- [ ] **Step 5: Commit** with the message "Original pixel sprites and the static scene: reels beside a five-platform battle lane, forest and hell backdrops".
- [ ] **Step 6: Showcase (not a stop):** give the user the URLs and screenshot paths, then continue.

---

### Task 2: Local backend

**Files:**
- Create: `src/random.js` (copy scratch-card's `cryptoInt`), `src/local-backend.js`
- Test: `tests/local-backend.test.ts`

**Interfaces:**
- Consumes: `RULES`, `checkRules`, `playRound`, `payoutCents`, `Draw`, plus Plan A's `forced` semantics (re-implemented here as `forcedDraw`, since `src/` must not import `tests/`).
- Produces:
  ```js
  export function localRules(storage = localStorage)    // valid undead-legion-test-rules-v1, else RULES
  export function forcedDraw(spec, fallback)            // spec 'opening:3025,featureChest:0' → Draw with those queues (from ?force=)
  export function createLocalBackend({ storage = localStorage, draw, reelDraw, rules } = {})
  // Backend interface (Task 7's server backend implements the same):
  //   me()                 → { balance, rules, open: [], last: SpinView | null, unseen: SpinView | null, local: true }
  //   spin({ key, bet })   → { spin: SpinView (with events), balance }   balance already includes the payout
  //   getSpin(id)          → { spin, balance }
  //   seen(id)             → { spin }
  //   spins({ before })    → { spins (no events), next }   newest first, 20 a page
  //   topUp()              → { balance }
  // SpinView as Plan A Task 7. Local spins go straight to 'settled'. Errors carry .code:
  //   'insufficient_balance' | 'bad_spin' | 'no_spin' | 'topup_refused'
  ```
  - `draw` and `reelDraw` default to `(n) => cryptoInt(n)`.
  - The save keeps the last 200 spins, but events only for the newest 20. Older spins keep their totals and drop their events.

- [ ] **Step 1: Write the failing tests** (in-memory storage):
  - A fresh backend has balance 100,000,000.
  - A forced Footman L1 that dies after one kill pays 43 at bet 100, so the balance is −100 + 43. The spin is `settled` with events, and `me().unseen` is that spin.
  - After `seen(id)`, `unseen` is null.
  - The same key twice → one spin, one debit.
  - A bet that is not a step → `bad_spin`. Not enough balance → `insufficient_balance`, with the balance unchanged.
  - A reload (a new backend, same storage) returns `last` and `unseen` unchanged (**Review Focus 2**).
  - `topUp` is refused at or above the smallest bet.
  - Storage holding `"{bad"`, the wrong `v`, or a negative balance → a fresh save (**Review Focus 5**).
  - Paging works.
  - `forcedDraw('opening:3025,featureChest:0', fb)` consumes those values for those labels.
- [ ] **Step 2: Run** the tests and expect FAIL.
- [ ] **Step 3: Implement**, with a header comment listing the interface as scratch-card's has.
- [ ] **Step 4: Run** the tests and expect PASS.
- [ ] **Step 5: Commit** with the message "Local mode backend: demo coins, whole rounds played in the browser, unseen spins kept for replay, forced draws for testing".

---

### Task 3: The playback model

**Files:**
- Create: `src/playback.js`
- Test: `tests/playback.test.ts`

**Interfaces:**
- Consumes: the event script (design) and `SceneState` (Task 1).
- Produces:
  ```js
  export const BEAT_MS = { reels: 1400, summon: 700, monster: 500, hit: 380, counter: 380, kill: 550, heal: 700, gold: 800,
    featureChest: 900, enterFeature: 2000, fall: 700, takeover: 500, exitFeature: 1400, end: 900 }
  export const SPEEDS = [1, 2, 4]
  export function apply(state, event)            // → next SceneState (pure; never mutates)
  export function initialState()                 // forest, empty lane, total 0
  export function stateAt(events, i)             // fold events[0..i]; i = events.length − 1 is the end state
  export function timeline(events, speed)        // [{ i, at, ms }], at/ms in ms at that speed; O(n)
  export function shownBalance(balanceAfter, spin, finished)   // finished ? balanceAfter : balanceAfter − spin.payout
  export function resultLine(spin, bet)          // { text, kind: 'win' | 'big' | 'loss' }  'big' when total ≥ 10,000 (100×)
  ```
  - `apply` keeps the paused normal state on a stack at `enterFeature` and restores it at `exitFeature`.
  - Queue order follows `summon{queued}`, `fall` and `takeover`.
  - The `monster` gets `maxHp` from its `monster` event.
  - `total` follows `kill.total` and `gold.total`.
  - Feature Spin `reels` events after `enterFeature` do not replace the opening reels in state. They are animated beats only.

- [ ] **Step 1: Write the failing tests**, with scripts made by `playRound(..., { record: true })` and Plan A's `forced` helper (tests may import `tests/draws.ts`):
  - For seeds 1–300, `stateAt(events, last).total === end.total`.
  - `apply` never mutates its input (deep-freeze the input).
  - `enterFeature` sets `world: 'feature'`, `kills: 0`, `stage: 1`.
  - `exitFeature` restores the exact normal soldier, its HP, `kills` and `stage`, and leaves `monster` null until the next `monster` event.
  - After `fall` then `takeover`, `state.soldier.id` is the queue's first id, and `monster.hp` is unchanged.
  - `timeline(events, 2)[k].ms === BEAT_MS[events[k].e] / 2`, and the `at` values are non-decreasing.
  - **Review Focus 4:** a hand-built 2,000-kill script (generate events programmatically) gets a timeline in under 50 ms, and `stateAt` gets its end in under 50 ms.
  - **Review Focus 1:** `shownBalance(10_000, { payout: 43 }, false) === 9_957` and `shownBalance(10_000, { payout: 43 }, true) === 10_000`.
  - `resultLine` formats with the copied `format.js` (whole coins show bare, cents show two decimals: "5", "2.50", "1,000"). It gives three texts:
    - "You won 0.43!" (payout 43 cents);
    - "BIG WIN 120!" (payout 12,000 cents from a total ≥ 100×);
    - "The legion fell. No win."
- [ ] **Step 2: Run** the tests and expect FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the tests and expect PASS.
- [ ] **Step 5: Commit** with the message "Playback model: events folded into the scene state, beat timings at each speed, the balance held back until the round has played".

---

### Task 4: Animated playback, speed and Skip

**Files:**
- Create: `src/player.js`
- Modify: `src/scene.js` (beat animations), `src/main.js`
- Test: `tests/player.test.ts`

**Interfaces:**
- Consumes: Tasks 1 and 3.
- Produces:
  ```js
  export function createPlayer({ scene, now = () => performance.now(), raf = requestAnimationFrame, onEvent, onDone })
  //   .play(events, speed)   starts at events[0]; onEvent(i, event) as each beat starts; onDone(endState) once
  //   .setSpeed(speed)       takes effect from the next beat
  //   .skip()                renders stateAt(last), calls onDone once; no further onEvent
  //   .playing               boolean
  ```
  Beat animations in `scene.render(state, beat, t)`:
  - `reels`: the columns spin and stop left to right.
  - `summon`: the soldier rises from the ground with a glow in its type's colour. A queued soldier appears behind.
  - `monster`: it walks in from the right.
  - `hit` / `counter`: a lunge, a flash on the target, a damage number; a crit shows a bigger number with "CRIT".
  - `kill`: the monster fades out with a reward popup (`+0.43×`).
  - `heal`: a green chest opens, with a green number on the soldier.
  - `gold`: a gold chest with the multiplier.
  - `featureChest`: a purple chest.
  - `enterFeature`: the forest burns into hell and a tier banner appears. Each Feature Spin soldier's `reels` + `summon` plays in sequence.
  - `fall`: the soldier collapses. `takeover`: the next soldier steps forward.
  - `exitFeature`: back to the forest.
  - `end`: a total banner.

- [ ] **Step 1: Write the failing tests** with a fake scene, fake `now` and a manual `raf`:
  - Each `onEvent` fires once and in order.
  - `onDone` fires once, with `stateAt(last)`.
  - `skip()` during beat 3 calls `onDone` once with the end state, and no further `onEvent`.
  - `skip()` after done does nothing.
  - `setSpeed(4)` halves the remaining beats relative to 2×.
- [ ] **Step 2: Run** the tests and expect FAIL.
- [ ] **Step 3: Implement.**
  - `main.js` in local mode reads `?force=` (Task 2) and `?auto=1`, plays one spin at bet 1 and stops on the end banner. This is for screenshots.
  - `?beat=N` pauses at beat N with `t = 0.5`.
- [ ] **Step 4: Run** the tests and expect PASS. Then, with the dev server, take screenshots at 844×390 of:
  - a normal round with a kill (`?force=opening:0&auto=1&beat=…`);
  - a heal and a gold chest;
  - a Feature Spin tier 3 entry from the opening (`opening:3025`) during the transition;
  - the third Feature Spin reel;
  - a takeover.

  Look at each one. For **Review Focus 4**, play a forced long round at 4× while a Playwright script samples `requestAnimationFrame` deltas; the median must be ≤ 33 ms. Then press Skip mid-Feature Spin and check that the end banner shows `end.total`.
- [ ] **Step 5: Commit** with the message "Animated playback: spinning reels, summons, attacks and counters, chests, the forest-to-hell Feature Spin, takeovers; 1×/2×/4× and Skip".

---

### Task 5: The full local game

**Files:**
- Create: `src/game.js`, `src/ui.js`, `src/history.js`, `src/paytable.js`, `src/sfx.js`, `tools/legion-test.mjs`
- Modify: `index.html`, `src/main.js`, `src/style.css`, `src/strings.js`
- Test: `tests/game.test.ts`

**Interfaces:**
- Consumes: the backend interface (Task 2), the player (Task 4), `shownBalance` and `resultLine` (Task 3).
- Produces (pure, `src/game.js`):
  ```js
  export const AUTO_COUNTS = [10, 25, 50, 100]
  export function canSpin({ playing, balance, bet, busy })                  // false while playing or busy, or balance < bet
  export function stepBet(steps, bet, dir)                                  // next/previous step, clamped
  export function autoNext(auto, { spin, balanceShown, bet, error, hidden }) // → { auto: { left } | null, stop: null | 'feature' | 'bigWin' | 'balance' | 'error' | 'done' | 'hidden' }
  export function paytableRows(rules)                                       // soldiers (HP, atk by level, opening odds), monsters (hp, pay × by tier), chests
  ```
  - `autoNext` stops for `feature` when the spin's events contain `enterFeature`, and for `bigWin` when `total ≥ 10_000`.
  - `hidden` means wait, not stop: it returns the same `auto` with `stop: 'hidden'`, and the caller retries on `visibilitychange`.

- [ ] **Step 1: Write the failing tests** for `canSpin`, `stepBet` (clamped at both ends) and `autoNext`:
  - each stop reason;
  - `left` decrements;
  - `left: 1` → `done` after the spin;
  - `hidden` keeps `left`.

  `paytableRows(RULES)` has 3 soldier rows, 5 tiers × 5 monsters, a Footman L1 opening of "12.20%", and a Feature Spin chest of "0.29%".
- [ ] **Step 2: Run** the tests and expect FAIL.
- [ ] **Step 3: Implement** the page:
  - **Top bar:** ⌂ (as scratch-card), "UNDEAD LEGION", balance, bet with −/+, last win, Paytable, History, Mute.
  - **Bottom:** **Spin**; **Auto** (a picker for 10/25/50/100, which becomes **Stop · N**); a speed toggle (1×/2×/4×, saved); **Skip** while playing.
  - **One spin:**
    1. Disable Spin and call `backend.spin({ key, bet })`. The key comes from `crypto.randomUUID()` with dashes removed.
    2. Show `shownBalance(..., false)` and play the events.
    3. On done, show the real balance and the result line, play the jingle on a win, then call `seen(id)`.
  - **On load:** if `me().unseen` exists, replay it with the banner "Replaying your last round", and call `seen` after it.
  - **History:** time, bet, opening (soldier/Feature Spin/blank), multiplier, win. Tapping a row whose events are still held replays it without money (watch-only).
  - **Paytable** from `paytableRows`, plus the rules in plain words (one soldier per spin; the first monster always falls; chests; Feature Spin; the 10,000× cap).
  - **Sounds**, synthesized as in scratch-card: a reel tick, hits, a chest, a Feature Spin rumble, a jingle.
  - **`tools/legion-test.mjs [base]`** prints PASS/FAIL for:
    - a forced win, where the balance shows start − bet until the end and then start − bet + win (**Review Focus 1**);
    - reload during playback, which replays without a new spin and leaves the balance correct (**Review Focus 2**);
    - reload after the end, which shows no replay;
    - auto-spin 10 with a forced Feature Spin on spin 2, which stops after spin 2 with "Stopped: Feature Spin" (**Review Focus 3**);
    - Spin disabled during playback;
    - no overflow at 320×568, 390×844 and 844×390 (with screenshots saved).
- [ ] **Step 4: Run** `npx vitest run`, then `source tools/env.sh && node tools/legion-test.mjs` against `npm run dev`. All checks must PASS. Look at the screenshots.
- [ ] **Step 5: Commit** with the message "The full local game: bets, spins played to the end before the win shows, unseen rounds replayed, auto-spin with stop reasons, paytable and history, sound and layout".

---

### Task 6: Stand-in admin page

**Files:**
- Create: `admin.html`, `src/admin.js`, `src/admin-model.js`, `src/admin.css`, `src/sim-worker.js`, `tools/admin-test.mjs`
- Test: `tests/admin-model.test.ts`

**Interfaces:**
- Consumes: `RULES`, `checkRules`, and `simulate` (Plan A Task 5; the worker imports it).
- Produces:
  ```js
  // src/admin-model.js
  export function toForm(rules)      // flat field list: [{ path: 'chests.goldBp', label, value, unit: 'bp' | 'hundredths' | 'int' }]
  export function fromForm(fields)   // → rules
  export function percent(bp)        // 1220 → '12.20%'
  ```
  - The page edits every table in sections, shown in the docx's units: percentages for bp, `×` for hundredths.
  - Checks are live and come from `checkRules`.
  - **Simulate** runs N rounds (default 1,000,000) in `sim-worker.js` with progress, and shows `simulate`'s figures, including ± se and the 66.50 / 28.50 / 95.00 targets.
  - Save writes `undead-legion-test-rules-v1`, and is refused with the `checkRules` messages. In platform mode, Save shows the `PUT /api/admin/rules` JSON instead.
  - Export and Import JSON, and "Reset to V5.9-R2".
  - The game tab reloads rules on the `storage` event only between spins.
- [ ] **Step 1: Write the failing test:**
  - `fromForm(toForm(RULES))` deep-equals `RULES`;
  - `percent(1220) === '12.20%'`, `percent(29) === '0.29%'`.
- [ ] **Step 2: Run** the test and expect FAIL.
- [ ] **Step 3: Implement.** `tools/admin-test.mjs` checks two things:
  - setting the crit to 6.00% and saving makes the game tab's Paytable show 6.00%;
  - an opening table summing to 99.99% is refused with a message.
- [ ] **Step 4: Run** vitest and `node tools/admin-test.mjs`. Both must PASS.
- [ ] **Step 5: Commit** with the message "Stand-in admin page: every V5.9-R2 table editable with live checks, a browser simulator with standard errors against the 95% target".

---

### Task 7: Server mode inside the hub's iframe

**Files:**
- Create: `src/server-backend.js` (from scratch-card's), `src/hub.js` (copy), `tools/e2e-test.mjs` (from scratch-card's)
- Modify: `src/main.js`, `src/ui.js`, `src/strings.js`
- Test: `tests/server-backend.test.ts`, `tests/hub.test.ts`

**Interfaces:**
- Consumes: Plan A's player API, the backend interface (Task 2), and `createHubLink` (copied).
- Produces: `createServerBackend({ token, fetch, retries = 3 })` with `me`, `spin`, `getSpin`, `seen` and `spins` (no `topUp`).
  - Errors keep the server's `code`; a 401 becomes `no_session`.
  - `spin()` and `seen()` retry thrown fetches and 502/503 replies with backoff, using the **same body and key**. They never retry a 4xx.
  - Mode choice, launch tokens and "Open Undead Legion from the games site" are as in scratch-card's `main.js`.
  - A spin reply in `debiting` or `paying` shows "Waiting for the wallet…" and polls `getSpin` every 1.5 s. Playback starts once the reply has `events`. A `void` spin shows "Not enough coins for this bet."
  - `hub.balanceChanged()` is called **once per spin, when playback ends or is skipped** (**Review Focus 1**), and after an unseen replay ends. It is never called at the spin reply.
  - A `bad_spin` reply refetches `me` and says "The bets changed. Pick a bet and spin again."
- [ ] **Step 1: Write the failing tests:**
  - **server-backend** (fake fetch):
    - a spin POST that throws once is sent twice with identical bodies and resolves once;
    - a `seen` that gets a 503 is retried;
    - a 401 → `no_session`;
    - a 400 `bad_spin` is not retried;
    - every call sends `x-session-token`.
  - **hub:** scratch-card's cases, plus a UI-level test with a fake player: `balanceChanged` is not called at the spin reply, and is called exactly once at `onDone`, or at `skip()`.
- [ ] **Step 2: Run** the tests and expect FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the tests and expect PASS. Run the full `npx vitest run` and `npx tsc --noEmit`, and expect both to be clean.
- [ ] **Step 5: Write `tools/e2e-test.mjs`**, adapted from scratch-card's: its own embedded Postgres, the fake platform, the built `dist`, and a stand-in hub page that opens `<game>/?launch=<token>` in an iframe. The server runs with a forced draw (`ApiOptions.draw`). Cases:
  1. A forced winning spin. During playback, the page's balance shows start − bet and no `hub:balance` has arrived. After the end, the page shows start − bet + payout, matching the fake platform, and exactly one `hub:balance` has arrived.
  2. Reload the iframe mid-playback with a new launch token. The round replays, the platform saw one debit and one credit, and `seen` is set only after the replay ends.
  3. ⌂ posts `hub:close`, and the iframe's location is unchanged.
  4. The HTML response has `frame-ancestors 'self' <stand-in hub origin>`.

  Run `npm run build && source tools/env.sh && node tools/e2e-test.mjs`. It must PASS.
- [ ] **Step 6: Commit** with the message "Server mode in the page: launch sessions, spins played by the game server with same-key retries, the hub told of the balance only after the round has played".

---

### Task 8: Packaging and the README

**Files:**
- Create: `README.md`, `.env.example`, `Dockerfile`, `compose.yaml`, `render.yaml`, `docs/deploy.md`

- [ ] **Step 1: Packaging,** copied from scratch-card:
  - the service name `undead-legion`, region singapore, `healthCheckPath: /api/status`, secrets `sync: false`;
  - `.env.example` with no values;
  - run `docker build .` only if Docker is available; otherwise say so.
- [ ] **Step 2: README and deploy notes.**
  - The README follows scratch-card's layout:
    - the "Demo coins only" line;
    - the commands (port 5178) and the modes;
    - the URL parameters (`mode=local`, `force=`, `scene=`, `auto=`, `beat=`, `launch=`);
    - the rules in plain words and the tables;
    - **RTP:** the docx targets, the figures measured in `docs/rtp/2026-12-10-v5.9-r2.md`, the statement that the parameters were not tuned, and §06's warning that real money needs independent maths and compliance review;
    - the endpoints with each admin route's minimum role;
    - the code and tools tables.
  - `docs/deploy.md`:
    - the database `undead_legion` and role `undead_legion_app` in game-hub's Neon project, using scratch-card's SQL with the names changed;
    - the `PLATFORM_GAMES` entry `{"id":"undead-legion","url":"<this service>","key":"<32+ chars>"}` (locally `http://localhost:5178`, key `dev-undead-legion-key-0123456789abcdef`);
    - the admin `GAMES` entry;
    - release order: the game, then the hub entries.
- [ ] **Step 3: Verify.** Run `npx vitest run`, `npx tsc --noEmit` and `npm run build`; all must be clean. Commit with the message "README, env example, Docker/Render files and deploy steps".

---

### Task 9: Register the game in game-hub

Work in `/home/pc/orca/projects/game-hub`, on its current branch (`admin` on 2026-12-10). If `git status` there is not clean, stop and ask the user before editing.

**Files (game-hub):**
- Modify:
  - `apps/platform/src/hub/games.ts`: add `{ id: 'undead-legion', title: 'Undead Legion', tag: 'NEW', launch: 'undead-legion', emoji: '💀', bg: ['#1b1029', '#7a1f2b'] }` after Scratch Card. Name the game in `SITE.ticker`: "…Plinko, Scratch Card and Undead Legion, one balance for all of them."
  - `apps/platform/tests/hub-games.test.ts`: add `['undead-legion', 'undead-legion']` to the expected list, and rename the test "lists the five games…".
  - `apps/admin/src/lib/services.ts`: add `"undead-legion": "Undead Legion"` to `NAMES`.
  - `apps/admin/src/admin/lib/api.ts`: add `"undead-legion": "Undead Legion"` to `SERVICE_NAMES`.
  - Both maps are display labels only. Unknown ids fall back to the raw id (`services.ts:48`, `api.ts:9`, used by `team-gate.tsx`), so no admin page is needed behind the name.
  - `apps/admin/README.md`: add the id to its list.
  - `docs/deploy.md`: add the `PLATFORM_GAMES` and `GAMES` entries next to scratch-card's.
  - `docs/superpowers/specs/2026-12-09-game-hub-design.md`: add `5178 undead-legion` to "Dev ports", and the database and service rows next to scratch-card's.

- [ ] **Step 1: Write the failing change:** edit `hub-games.test.ts` first. Run `npx vitest run tests/hub-games.test.ts` in `apps/platform` and expect FAIL.
- [ ] **Step 2: Make the edits above.**
- [ ] **Step 3: Run** the platform's `npx vitest run tests/hub-games.test.ts` and the admin's type check (`npx tsc --noEmit` in `apps/admin`). Expect PASS and clean.
- [ ] **Step 4: Commit in game-hub** with the message "Hub: Undead Legion tile, ticker, admin service names, deploy entries and dev port 5178", ending with the Co-Authored-By line.
