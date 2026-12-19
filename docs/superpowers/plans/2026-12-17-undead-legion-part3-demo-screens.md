# Part 3: The Owner's Demo Screens Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every screen of the owner's UI demo except "Feature 入场", per decision 18:
- big win and MAX WIN
- kill popups flying to TOTAL
- the Feature result
- the Armored Giant's bar
- stage banners
- Buy Feature cards
- the enhancement wheel and the soldier power-up

**Architecture:**
- Long screens are parts of existing beats, never new events. Their lengths come from `beatMs` (with the speed) and
  their look-ahead from `annotate`, so replay, `?beat` and skip keep working.
- A new pure full-screen canvas, `#overlay`, drawn by `src/overlay.js` as `render(state, beat, t, speed)`, carries the
  full-screen screens: big win, MAX WIN, the Feature result and the wheel.
- The in-window ones (popups, the Giant's bar, stage banners, the power-up) are drawn by `src/scene.js` as today.
- A tap on an overlay jumps the player to the beat's next **tap mark** (`player.jump()`).
- Buy Feature stays DOM, in `#modal`, restyled as cards.

**Tech Stack:** Plain JS + Canvas 2D (`src/`), TypeScript (`server/`), Vite 8, vitest, Playwright tools
(`source tools/env.sh`).

**Spec:** `docs/superpowers/specs/2026-12-14-undead-legion-fx-design.md`, in particular decisions 14–16 and decision 18
(each bullet is one task below). The owner's demo is the look reference:
- `docs/superpowers/specs/2026-12-16-ui-demo/index.html`: `bigWin`, `maxWin`, `popups`, `result`, `boss`, `banners`
  and `buy`
- `wheel.html`
- `soldier.html`

Read the function your task names. Where the demo and the spec differ, the demo wins (decision 14). The exceptions
are names: "ARMORED GIANT", "GIANT'S TREASURE", "TIER n" with Arabic numerals.

## Global Constraints

### Rules and results
- The odds, the RTP, the API and the server are unchanged. Nothing in this part touches `server/` except importing
  from it.
- Never show an RTP figure. The demo's "Theoretical RTP ≈ 95%" footer is not taken.

### Rendering
- Rendering stays pure: (state, beat, t) plus `speed` for the overlay. There is no `Math.random()` and no wall clock
  in drawing. Particles, rain and wedge choice are seeded with `rand`/`hash` (`src/fx.js`) from the beat index.
- Reduced motion turns off screen shake, white or coloured full-screen flashes, hit-stop and slow motion. Everything
  else plays, including pops, slams, counts, sweeps and the wheel's spin.
- Everything is pixel style. Text is in the Jersey face (`src/fonts/Jersey10-Regular.ttf`, already `@font-face
  Jersey`). Number and title outlines are #07040a.
- The demo's palette:

  | Use | Colour |
  |---|---|
  | Gold | #ffd04a |
  | Pale gold | #fff3b0 |
  | Black | #07040a |
  | Panel | #1a0f2a |
  | Muted | #a89fb8 |
  | Cream | #efe6d2 |
  | ATK | #ff8a2a |
  | HP | #5fd16a |
  | Legion and treasure | #b46aff |
  | Red | #ff3a2a |

- Both layouts work: 390×844, 844×390 and 320×568. The overlay lays out in a design box, 1920×1080 in landscape and
  1080×1920 in portrait, fitted (contain) to the viewport. Nothing drawn falls outside the viewport.

### Timing
- Round length (2026-12-18, the owner, for Task 9's 500 ms walks; it was 30,000): the 90th percentile of seeds 1–2000 at 1× is at most 33,000 ms
  real (the pace test, through `timeline`). It is 16,720 beat ms, 25,080 real ms, today. This plan's estimate is about
  19,300 beat ms, ≈ 19,300 × 1.5 ≈ 29,000 real ms.
- Speeds (the owner, 2026-12-17): the 1× / 2× / 4× button speeds up only the battle beats (Task 4b, `beatSpeed`); every other
  beat plays at 1×. A beat's real length is `realMs(beatMs(ev, s), s)` with `s = beatSpeed(ev, speed)` (`src/playback.js`: beat ms × `PACE` (1.5) /
  speed). Beat ms (TL, BEAT_MS, the screens' timings in this plan) stay the design's units; only real time stretches.
  The full-screen screens (big win, MAX WIN, the Feature result, the wheel) always run at 1×.
- Skip and STOP still fold the round to its end and call `onDone` once. A tap on an overlay calls `player.jump()`,
  never `skip`.

### Copy and naming
- New titles and banners are in capitals, as in the demo. The game keeps "Lv1" and "Tier 3" in its old copy.
- New strings go in `src/strings.js` under `S`. No literals in drawing code.

### Process and code style
- Semicolons in `src/` and `tools/`, none in `server/` and `tests/`. Stage exact paths, never `git add -A`. Never
  commit `shots/*.png`.
- Commits end with:
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`
  `Claude-Session: https://claude.ai/code/session_01JC6A2yEGDDX67bU3SutWNn`
- Don't touch the owner's uncommitted files. Never kill processes by name. The dev server on 5178 stays up.

## Review Focus

1. **A tap on the overlay must not also hit what is under it.** On a phone, the tap that ends a big win must not press
   SPIN, Buy or Auto. Expected: the overlay swallows the pointer event, and S/Esc still skip. Task 1 pins it.
2. **A History replay shows the same screens as the live round,** with the same numbers. That includes the
   stage-6+ multipliers and the boss banner's reward, which come from the rules passed to `annotate`. Expected:
   identical frames for the same events and rules. Task 1 pins it.
3. **Skip or STOP in the middle of an overlay** (count half done, at 2×, with Auto on). Expected:
   - the round lands on its end state with the final number
   - the WIN box and balance are right
   - `onDone` fires once
   - the overlay hides when the next round starts

   Task 2 pins it.
4. **A hidden tab, or a late frame, during a long screen** (MAX WIN's 10 s, the 17 s wheel and power-up). Expected:
   the player catches up as today, with no stuck overlay, and Auto continues. Task 1 pins it with `?beat` on an
   overlay beat.
5. **The largest numbers fit at 320×568:** "5,000×", "LEGENDARY", "2,275.40×", "26,090 / 26,090",
   "REWARD 1,101× · TREASURE UP TO ×5". Expected: no text leaves its panel or the viewport. Task 7 shots and Task 2/5/6
   layout tests pin it.

---

### Task 1: The overlay canvas, tap marks, rules in annotate, and the big win

**Files:**
- Create: `src/overlay.js`, `tests/overlay.test.ts`
- Modify:
  - `src/playback.js`: `beatMs`, `annotate`, `BIG_TIERS`, `bigWinPlan`, `tapMarks`, `resultLine`
  - `src/player.js`: `play`, `jump`, the speed in `lengthOf`
  - `src/main.js`: the overlay's render with the scene, tap wiring
  - `src/rounds.js:212`: pass `st.rules`
  - `index.html`, `src/style.css`, `src/strings.js`, `src/cues.js`, `src/sfx.js`
  - `src/scene.js`: the end banner is skipped when the overlay shows the big win
- Test: `tests/overlay.test.ts`, `tests/playback.test.ts`, `tests/player.test.ts`, `tests/cues.test.ts`,
  `tools/legion-test.mjs`

**Interfaces:**
- Produces:
  - `beatMs(ev, speed = 1)`
  - `annotate(events, rules = RULES)`
  - `player.play(list, speed, board, rules)`
  - `player.jump()`
  - `tapMarks(ev, speed = 1) -> number[]`: ascending beat ms
  - `BIG_TIERS`
  - `bigWinTier(x) -> -1..3`
  - `bigWinPlan(from, to, speed) -> { count, hold, len }`: ms
  - `bigWinValue(from, to, ms, plan) -> number`: a multiplier
  - `overlayAt(state, beat, t, speed) -> null | { screen, ms, ... }`
  - `createOverlay(canvas) -> { render(state, beat, t, speed), resize(), get active }`
- The `end` beat's annotation `ev.big = { from, to }` (multipliers) or absent.
- Later tasks add screens to `overlayAt` and fields to annotations; they keep these names.

- [ ] **Step 1: Write the failing tests**

`tests/playback.test.ts`:

```ts
it('big win tiers: 10 / 50 / 200 / 1000', () => {
  expect([9.99, 10, 49.99, 50, 200, 999, 1000, 4000].map(bigWinTier)).toEqual([-1, 0, 0, 1, 2, 2, 3, 3])
  expect(BIG_TIERS.map(t => t.title)).toEqual(['BIG WIN', 'MEGA WIN', 'EPIC WIN', 'LEGENDARY'])
})
it('bigWinPlan: min(9 s, 2.5 s + 2 s · log10 win), a 1.5 s hold; at 4× only the final number for 0.9 s', () => {
  expect(bigWinPlan(0, 381.62, 1).count).toBe(Math.round(Math.min(9000, 2500 + 2000 * Math.log10(381.62))))
  expect(bigWinPlan(0, 1e6, 1).count).toBe(9000)
  expect(bigWinPlan(0, 20, 1).hold).toBe(1500)
  expect(bigWinPlan(0, 20, 4)).toEqual({ count: 0, hold: 3600, len: 3600 }) // 0.9 s real at 4×
  // counting on from an earlier big win: the formula's difference, at least 1.5 s
  expect(bigWinPlan(60, 250, 1).count).toBe(Math.max(1500, Math.round(2000 * Math.log10(250 / 60))))
})
it('bigWinValue eases out (1 − (1 − k)^2.2) from `from` to `to`', () => {
  const p = bigWinPlan(0, 100, 1)
  expect(bigWinValue(0, 100, 0, p)).toBe(0)
  expect(bigWinValue(0, 100, p.count, p)).toBe(100)
  expect(bigWinValue(0, 100, p.count / 2, p)).toBeCloseTo(100 * (1 - 0.5 ** 2.2), 6)
})
it('the end beat of a round winning 10× or more carries its big win and lasts its plan', () => {
  const end = { e: 'end', total: 381.62 * PAY_UNIT, normal: 0, feature: 0, capped: false, spent: PAY_UNIT }
  const [a] = annotate([end])
  expect(a.big).toEqual({ from: 0, to: 381.62 })
  expect(beatMs(a, 1)).toBe(bigWinPlan(0, 381.62, 1).len)
  expect(beatMs(a, 4)).toBe(3600)
  expect(annotate([{ ...end, total: 9.99 * PAY_UNIT }])[0].big).toBeUndefined()
  expect(annotate([{ ...end, capped: true }])[0].big).toBeUndefined() // MAX WIN instead (Task 2)
  expect(tapMarks(a, 1)).toEqual([bigWinPlan(0, 381.62, 1).count, bigWinPlan(0, 381.62, 1).len])
})
it('resultLine names the big win tier from 10×', () => {
  expect(resultLine(spinOf(63.2 * PAY_UNIT)).text).toBe(S.bigWinLine('MEGA WIN', '63.20×'))
})
```

`tests/player.test.ts`:
- `jump()` moves the current beat's clock to its next tap mark: `render` is called with t = mark / len.
- After the last mark, `jump()` ends the beat; the next beat starts and `onEvent` fires for it.
- `jump()` on a beat with no marks does nothing.
- `play(list, speed, board, rules)` passes `rules` to `annotate`: a spy or a rules object with a changed boss prize
  shows up in the boss beat's annotation, which Task 5 adds. For now assert `annotate` receives it.

`tests/overlay.test.ts`:
- `overlayAt` is null on non-overlay beats.
- On a big-win end beat it is `{ screen: 'bigWin', ms, value, tier }`, with `tier` rising as the value passes 10, 50,
  200 and 1000.
- `createOverlay` on the scene tests' fake-canvas stub (copy its helper from `tests/scene.test.ts`) draws "BIG WIN",
  then "MEGA WIN", for a 63× count at the right ms, and the amount "63.20×" at the end.
- Nothing is drawn outside the canvas at 390×844, 844×390 and 320×568.
- `active` is true only while a screen shows.

`tests/cues.test.ts`: a big-win end beat cues `bigWinTick`, about one per 90 ms of count, and `bigWinTier` once per
tier reached, at the ms its value crosses the tier.

`tools/legion-test.mjs`, a new group on a forced round that wins 10× or more (Task 9's `bigWin` shape, or the
`?force=` string you find with it):
- While the big win shows, a tap on the overlay over the SPIN button moves the count to its end, and no new spin
  starts.
- The S key still skips the round.
- `?beat=<end index>` draws the overlay.
- After `onDone`, with Auto on, the next spin starts and the overlay is hidden.

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run tests/playback.test.ts tests/player.test.ts tests/overlay.test.ts tests/cues.test.ts`
Expected: FAIL, with the new names undefined.

- [ ] **Step 3: Implement**

**Playback and the player:**
- `beatMs(ev, speed)`. The player's `lengthOf` passes `speed`.
- `annotate(events, rules)`:
  - It marks the `end` beat with `big` when `!capped` and `total / PAY_UNIT >= 10`.
  - `from` is the multiplier a Feature result's big win already showed in this round (Task 3 sets it). Until Task 3,
    `from` is 0.
  - The end beat plays a big win only when `bigWinTier(to) > bigWinTier(from)`.
- `player.jump()` moves `beatStart` so the clock lands on the next tap mark, or ends the beat if none is left. It is
  pure clock arithmetic; the state fold is unchanged.
- `rounds.js:212` passes `st.rules`.

**The overlay canvas:**
- `#overlay` is `<canvas id="overlay" class="overlay" hidden>`: `position:fixed; inset:0; z-index:30`, under `#modal`
  (40).
- It is shown while `createOverlay(...).active`. A `pointerdown` on it calls `player.jump()` and `preventDefault()`.
- `main.js` renders the overlay with every scene frame, from the same `(state, beat, t)` and the player's speed.

**The big-win look** (demo `bigWin`, lines 76-101):
- A dark veil over the game, not the hellfire picture.
- Emblem row: crown, crown, skull, skull with crown.
- The title at 250 design px, with the demo's gradient per tier.
- The plaque and the amount at 180 px.
- Rays: 24, rotating once per 30 s, by beat ms.
- Coin and gem rain at the tier's rate, seeded.
- On each tier-up: the title pops (0.45 s), the emblem pops (0.5 s), a burst of 60 + 40·i, and a white flash of
  260 ms. From EPIC there is a shake.
- At the end: bump, the amount turns #fff3b0, a burst of 120, and a gold flash of 300 ms.

**Elsewhere:**
- `scene.js` draws no "Total x" end banner while the end beat has `big`.
- `resultLine`'s big line from 10×: `S.bigWinLine(title, multiplier)`, e.g. "MEGA WIN 63.20×!". The Auto stop stays
  at 100× (`BIG_WIN`, `autoNext`).
- Sounds in `sfx.js` and `cues.js`:
  - `bigWinTick`: a short high square blip.
  - `bigWinTier(i)`: a rising fanfare, one step higher per tier.
- Strings: the four tier titles and `bigWinLine`.

- [ ] **Step 4: Run the tests and the full suite**

Run: `npx vitest run && npx tsc --noEmit`, then `source tools/env.sh && node tools/legion-test.mjs`. Add the `bigWin`
shape to `tools/force-round.mjs` here: the shortest round with `end.total` ≥ 10×.
Expected: all pass. Update older tests where the end banner or `resultLine` changed; name each in the commit message.

- [ ] **Step 5: Commit**

```bash
git add src/overlay.js src/playback.js src/player.js src/main.js src/rounds.js src/scene.js src/strings.js src/cues.js src/sfx.js src/style.css index.html tests/overlay.test.ts tests/playback.test.ts tests/player.test.ts tests/cues.test.ts tools/legion-test.mjs tools/force-round.mjs
git commit -m "Big win: a full-screen overlay counts the round's win through BIG / MEGA / EPIC / LEGENDARY; a tap jumps to the result"
```

---

### Task 2: MAX WIN

**Files:** Modify `src/overlay.js`, `src/playback.js`, `src/scene.js` (the old "MAX WIN x" banner goes),
`src/strings.js`, `src/cues.js`, `src/sfx.js`. Test: `tests/overlay.test.ts`, `tests/playback.test.ts`,
`tests/cues.test.ts`, `tests/scene.test.ts` (the old `'MAX WIN 2,300.00×'` pin is replaced).

**Interfaces:**
- Consumes: Task 1's overlay, `tapMarks` and `annotate`.
- Produces:
  - `MAXWIN` timeline constants in `playback.js`
  - the `end` beat's annotation `ev.max = { to }`, with `to` = `end.total / PAY_UNIT`

- [ ] **Step 1: Write the failing tests**

```ts
it('a capped end beat is MAX WIN: 10 s, its count racing to the cap in 1.6 s', () => {
  const [a] = annotate([{ e: 'end', total: 5000 * PAY_UNIT, normal: 0, feature: 0, capped: true, spent: PAY_UNIT }])
  expect(a.max).toEqual({ to: 5000 })
  expect(beatMs(a, 1)).toBe(10000)
  expect(MAXWIN.count).toEqual([1380, 2980])
  expect(tapMarks(a, 1)).toEqual([2980, 10000])
})
```

`tests/overlay.test.ts`:
- `overlayAt` gives `screen: 'maxWin'`.
- The count text follows `Math.round(to · (1 − (1 − k)^3))` with "en-US" grouping and "×", and reads "5,000×" from
  2980 ms.
- "MAX WIN" is drawn from 500 ms, "THE LEGION CONQUERS" from 1080 and "MAXIMUM WIN REACHED" from 1380.
- Under reduced motion: no flash fill and no shake offset.

`tests/scene.test.ts`: a capped round draws no "MAX WIN" banner in the window.

- [ ] **Step 2: Run to fail.** Run: `npx vitest run tests/overlay.test.ts tests/playback.test.ts` and expect FAIL.

- [ ] **Step 3: Implement** (demo `maxWin`, lines 104-139), in beat ms:

| ms | What happens |
|---|---|
| 150–550 | the red veil |
| 500 | white flash 500 and shake; "MAX WIN" slams (550 ms) |
| 830 | shake, gold flash 300, burst of 160 |
| 1080 | the ribbon "THE LEGION CONQUERS" and the crown |
| 1380 | the plaque, two red gems and "MAXIMUM WIN REACHED"; the count runs 1380–2980 |
| 2980 | bump, shake, white flash 400, burst of 220; rain at 120 a second; coin piles grow by 2 every 60 ms |
| 10000 | ends |

Throughout: lightning, an 18 % chance a frame of two bolts, chosen by `hash` of the frame's 60 ms step; the fire
strip; 32 rays (18 s a turn).

Other steps:
- The "Total"/"MAX WIN" window banner goes for capped rounds.
- Sounds: `maxWinSlam` (a low boom and a crash), `maxWinCount` (ticks), `maxWinDone` (a fanfare), and thunder with
  each lightning step that has bolts.

- [ ] **Step 4: Run.** Run: `npx vitest run && npx tsc --noEmit` and expect all to pass.

- [ ] **Step 5: Commit**

```bash
git add src/overlay.js src/playback.js src/scene.js src/strings.js src/cues.js src/sfx.js tests/overlay.test.ts tests/playback.test.ts tests/cues.test.ts tests/scene.test.ts
git commit -m "MAX WIN: the red screen, lightning and the race to the cap replace the Max Win banner"
```

---

### Task 3: The Feature result (cleared and failed), and the big win before it

**Files:** Modify `src/playback.js`, `src/overlay.js`, `src/scene.js` (the bossFall and failure banners go),
`src/strings.js`, `src/cues.js`, `src/sfx.js`. Test: `tests/playback.test.ts`, `tests/overlay.test.ts`,
`tests/scene.test.ts`, `tests/names.test.ts`, `tests/cues.test.ts`.

**Interfaces:**
- Consumes: Task 1's `bigWinPlan`, `bigWinValue` and `tapMarks`.
- Produces the `exitFeature` beat's annotation `ev.result`, only when `cleared` is a boolean (V6.1 rounds get none):

```
{
  cleared,
  slain: { n, x },      // the Feature Spin's kills and their pay, as a multiplier
  reward, treasure,     // from the bossFall before it; null when failed
  boss: x,              // bossFall.pay as a multiplier; null when failed
  win,                  // the Feature Spin's whole win as a multiplier: round total at exitFeature minus at enterFeature
  big: { from, to } | null,
  left: { hp, max } | { kills, quota },   // failed only
}
```

`annotate` passes `big.to` on so the round's `end` gets `big.from`.

- [ ] **Step 1: Write the failing tests**

```ts
it('a cleared Feature Spin ends on its result: big win first when its win is 10× or more', () => {
  // a script: enterFeature, monsters and kills paying 73.40× in all, bossFall {prize 110100, treasure 200, pay 2202×}, exitFeature {cleared: true}, end
  const a = annotate(script)
  const r = a.find((e: any) => e.e === 'exitFeature').result
  expect(r).toMatchObject({ cleared: true, slain: { n: 35, x: 73.4 }, reward: 1101, treasure: 2, boss: 2202, win: 2275.4 })
  expect(r.big).toEqual({ from: 0, to: 2275.4 })
  expect(a.at(-1).big).toBeUndefined() // the round total is in the same tier: no second big win
  expect(beatMs(a.find((e: any) => e.e === 'exitFeature'), 1)).toBe(bigWinPlan(0, 2275.4, 1).len + RESULT.cleared.end)
})
it('a failed Feature Spin: THE LEGION FALLS with the Giant left standing, or the kills short of the quota', () => {
  // exitFeature {cleared: false, bossHp 3210, bossMaxHp 26090} → left { hp: 3210, max: 26090 }; with bossHp null → left { kills, quota }
})
it('the old banners are gone: no "Armored Giant falls!", no Clear Prize line, no failure banner in the window', () => {})
```

`RESULT` timeline constants, in ms from the result's start (after any big win):
- **Cleared:**
  - title slam 0–500
  - rows at 500, 850 and 1200, with the treasure flip 1200–3132 (14 steps, step i lasting 60 + 12·i ms, cycling ×1,
    ×1.5, ×2, ×3, ×5 and settling on the real treasure)
  - BOSS TOTAL at 3532
  - TOTAL WIN at 3882, counting 1800 ms (`1 − (1 − k)^2.5`) to 5682
  - COLLECT at 5882
  - `end` 8882
- **Failed:**
  - title 0–500
  - MONSTERS SLAIN 500; the BOSS or KILLS row 850
  - TOTAL WIN 1200–3000
  - COLLECT 3200
  - `end` 6200

`tapMarks`: the big win's marks (if any), then the result's TOTAL WIN end and its `end`.

`tests/overlay.test.ts`, by ms:
- Cleared: "BOSS DEFEATED", "MONSTERS SLAIN · 35" with "73.40×", "BOSS REWARD" with "1,101×", "GIANT'S TREASURE"
  flipping then "×2", "BOSS TOTAL" with "2,202×", "TOTAL WIN" counting to "2,275.40×", then "COLLECT".
- Failed: "THE LEGION FALLS" in grey-red, the dimmed "BOSS · 3,210 / 26,090 HP LEFT" or "KILLS 12 / 35", and
  "TOTAL WIN".

- [ ] **Step 2: Run to fail.**

- [ ] **Step 3: Implement** (demo `result`, lines 196-209; the failed variant uses the same panel):
- The failed title gradient goes from #d8d0d8 to #a0302a. Its rows are muted.
- The Giant's fall still plays in `bossFall`, without its banners.
- The total in the HUD still rolls in `bossFall` as today.
- Sounds:
  - `resultRow`: a pop on each row
  - `treasureFlip`: a tick on each flip step
  - `treasureSettle`: a chime
  - `bigWinTick` while TOTAL WIN counts
  - `collect`: a soft bell when COLLECT appears

- [ ] **Step 4: Run.** Run `npx vitest run && npx tsc --noEmit`. Update the pinned tests listed in the Files line.

- [ ] **Step 5: Commit**

```bash
git add src/playback.js src/overlay.js src/scene.js src/strings.js src/cues.js src/sfx.js tests/playback.test.ts tests/overlay.test.ts tests/scene.test.ts tests/names.test.ts tests/cues.test.ts
git commit -m "Feature result: BOSS DEFEATED with the treasure reveal, or THE LEGION FALLS, replaces the Clear Prize and failure banners"
```

---

### Task 4: Kill popups fly to TOTAL

**Files:** Modify `src/playback.js` (`TL.kill`, `KILL_MS`, `payIn`), `src/scene.js` (`coins`, the reward and streak
lines, `drawHud`), `src/strings.js`, `src/cues.js`. Test: `tests/playback.test.ts`, `tests/scene.test.ts`,
`tests/cues.test.ts`.

**Interfaces:**
- Consumes: none.
- Produces: `TL.kill.popup = { pop: [180, 530], fly: [930, 1380], bump: [1380, 1680] }`; `KILL_MS` becomes plain
  1380, +200 with a chest, 1900 with a stage rise (Task 6's banner), and at least 1380 with `ahead.boss`.

- [ ] **Step 1: Write the failing tests**

```ts
it('kill beats hold the popup: 1380, 1580 with a chest, 1900 with a stage rise', () => {})
it('pace: the 90th percentile of seeds 1–2000 at 1× is at most 30 s (real ms, the beats the player plays)') // existing test; must still pass
```

`tests/scene.test.ts`:
- At kill ms 300 the popup "+0.92×" is drawn over the monster.
- With `mult > 100` a chip "STREAK 4 ×1.25" is drawn above it: gold below streak 6, red (#ff3a2a, white text) from 6.
- A gold chest's popup carries "GOLD CHEST ×10".
- At 1150 the popup is between the monster and the HUD total.
- At 1380 the HUD shows the new total.
- From 1380 to 1680, in the next beat, the total is drawn at up to 1.12× scale, flashing #fff3b0 for 250 ms.
- No FX-12 coins are drawn.
- The HUD reads "TOTAL" before the multiplier.

- [ ] **Step 2: Run to fail.**

- [ ] **Step 3: Implement** (demo `popups`, lines 142-166; the spec's 0.4 s hold wins over the demo's 650):

**The popup:**
- It pops 180–530: scale .2 → 1.18 (at 60 %) → 1.
- It holds to 930.
- It flies 930–1380 on `cubic-bezier(.5,0,.8,.4)` to the HUD total, at scale .4 and alpha .2.
- Sizes are `specFont(30)` × 1 for a plain kill, ×1.2 for a streak below 6, ×1.4 for a streak from 6, and ×1.6 for a
  gold chest.

**Around it:**
- 18 coins burst at the kill, 60 for a gold chest. They are seeded and do not fly to the total.
- The total's roll, bump and flash ride on `payIn` (as the roll does today), so they finish in the next beat.
- `killChime` stays at 0. `coinIn` moves to 1380.
- Strings: `S.total` ("TOTAL"), `S.streakChip(n, m)` ("STREAK 4 ×1.25"), `S.goldChip(m)` ("GOLD CHEST ×10").
- The old reward and streak lines and FX-12 coins go.

- [ ] **Step 4: Run.** Run `npx vitest run && npx tsc --noEmit`. Report the pace test's p90; this plan expects about
19,300 beat ms (≈ 29,000 real ms). If it is over 30,000 real ms, stop and report.

- [ ] **Step 5: Commit**

```bash
git add src/playback.js src/scene.js src/strings.js src/cues.js tests/playback.test.ts tests/scene.test.ts tests/cues.test.ts
git commit -m "Kill popups: +x× pops over the monster with its streak chip, holds 0.4 s and flies to TOTAL, which bumps and counts"
```

---

### Task 4b: The speed button speeds up only the battle (the owner, 2026-12-17)

The owner: "only the battle progress is affected by the play speed, others remain the default speed." The 1× / 2× / 4×
button now applies to the battle alone; everything else always plays at 1× (still with `PACE`).

**Files:** Modify `src/playback.js` (`BATTLE_BEATS`, `beatSpeed(ev, speed)`, `beatMs`, `timeline`, `tapMarks`,
`bigWinPlan`'s 4× case), `src/player.js` (`lengthOf`, the speed passed to `render`), `src/cues.js`, `src/main.js`
(the speed passed to the overlay and to `lateCues`/`cuesFrom`). Test: `tests/playback.test.ts`, `tests/player.test.ts`,
`tests/cues.test.ts`, `tests/overlay.test.ts`, `tools/legion-test.mjs`.

**Interfaces:**
- Produces: `BATTLE_BEATS` (a Set of event names) and `beatSpeed(ev, speed) -> number`: `speed` for a battle beat, else
  1. Every place that turns beat ms into real ms, or hands a speed to the scene, the overlay or the cues, uses
  `beatSpeed(ev, speed)` for that beat.
- **Battle beats** (the owner chose all four groups): `monster`, `hit`, `counter`, `kill`, `heal`, `gold`,
  `featureChest`, `fall`, `takeover`, `horn`, `revive`, `boss`, `bossHit`, `bossCounter`, `bossFall`, and a
  Reinforcement's `summon` (a Feature Spin summon after the opening legion is done). Task 9's walk-ins ride on `monster`
  and `takeover`, so they follow the speed too.
- **Always 1×:** `reels` (recruit spins too), the opening `summon`s (and Task 8's wheel and power-up on them), `legion`,
  `enterFeature`, `exitFeature` (the Feature result and its big win), `end` (the big win, MAX WIN), and any unknown beat.
- A banner riding on a battle beat (Task 6's stage banners on `kill`, the boss banner on `boss`) runs at that beat's
  speed, as part of it.
- The big win always counts at 1×: `bigWinPlan`'s 4× case (final number only, 3600) goes, since the `end` beat is no
  longer sped up. Its tests change accordingly.

- [ ] **Step 1: Write the failing tests**
  - `beatSpeed({ e: 'hit' }, 4) === 4`; `beatSpeed({ e: 'reels' }, 4) === 1`; `beatSpeed({ e: 'end', big }, 4) === 1`;
    a Reinforcement `summon` at 4× is 4, an opening `summon` 1.
  - At 4× a round's `timeline` gives each battle beat `realMs(beatMs(ev), 4)` and every other beat `realMs(beatMs(ev), 1)`.
  - The player at 4×: a `reels` beat lasts `beatMs × PACE`; a `hit` beat `beatMs × PACE / 4`.
  - Cues at 4×: a `reels` beat's cue times equal its 1× times; a `hit` beat's are a quarter.
  - The big win at 4× counts in full (its tap marks equal the 1× marks).
  - legion-test: at 4× the spin and the big win take their 1× real time (± a frame); a fight's hits take a quarter.

- [ ] **Step 2: Run to fail.**
- [ ] **Step 3: Implement** as above. The speed-change rule stays: a change applies from the next beat.
- [ ] **Step 4: Run** `npx vitest run && npx tsc --noEmit` and the full legion-test on your own server. The pace test
  (1×) is unchanged.
- [ ] **Step 5: Commit**: "The speed button speeds up only the battle: spins, summons, the big win and the Feature
  screens always play at normal speed".

---

### Task 5: The Armored Giant's bar and its hits

**Files:** Modify `src/scene.js` (`bossMeter`, `drawLordLabels`, the boss hit numbers), `src/playback.js`
(`TRAIL.boss`, the boss crit stop), `src/fx.js` if a slash helper is shared, `src/strings.js`, `src/cues.js`. Test:
`tests/scene.test.ts`, `tests/playback.test.ts`.

**Interfaces:**
- Consumes: none.
- Produces: `TRAIL.boss = { hold: 400, drain: 500 }` and `TL.hit.bossCritStop = 60`. A crit `bossHit` beat is
  `600 + 60 − 40` = 620 ms. `S.giantBar(tier)` is "ARMORED GIANT · TIER 3".

- [ ] **Step 1: Write the failing tests**

- The bar spans the window's width at its top, less a margin and the speed button's room.
- "ARMORED GIANT · TIER 3" is on the left in #ff3a2a; "26,090 / 26,090" is on the right.
- The red fill drops by contact + 120 ms. The pale ghost (#fff3b0) holds 400 ms after contact, then drains over 500
  ms with ease-in.
- A crit hit:
  - "CRIT!" in #ff2a1a, tilted −8°
  - the slash for 220 ms
  - the S2 shake
  - a red flash of 260 ms
  - a 60 ms hit-stop
- A normal hit shows the white number and an S1 shake.
- The meter still clears the speed button at 320×568, and `fitLabels` still uses the bar's bottom.

- [ ] **Step 2: Run to fail.**

- [ ] **Step 3: Implement** (demo `boss`, lines 266-286):
- The track is #2a0608 with a #8a2020 ring.
- The fill is stripes #ff3a2a and #c8201a, 28/4, with the light and dark inset rows.
- The old gold frame, ticks and finials go.
- The boss beat's annotation gets `tier` for the title.

- [ ] **Step 4: Run.** Run `npx vitest run && npx tsc --noEmit`. Update the boss-meter tests named in the Files line.

- [ ] **Step 5: Commit** the files above: "The Armored Giant's bar: full width, red first and a pale ghost; CRIT! with
  a slash".

---

### Task 6: Stage banners and the boss banner

**Files:** Modify `src/playback.js` (`annotate`: `ahead.stageInfo`, the boss beat's `banner`), `src/scene.js` (B8's
banner), `src/strings.js`. Test: `tests/playback.test.ts`, `tests/scene.test.ts`.

**Interfaces:**
- Consumes: Task 1's `annotate(events, rules)`.
- Produces:
  - a kill's `ahead.stageInfo = { stage, tier }` for stages 2–5, with `tier` = the stage, the highest monster tier it
    adds
  - from stage 6: `{ stage, mult }` with `mult = stageMult(rules, stage) / 100`
  - the boss beat's `banner = { reward: rules.boss.prize[tier − 1] / 100, treasureMax: max(rules.boss.treasure values) / 100 }`

- [ ] **Step 1: Write the failing tests**

- The banner sweeps in from the left over 300 ms (ease-out), holds 1000 and sweeps out right over 300 (ease-in), from
  kill ms 300 to 1900.
- Stages 2–5: "STAGE 2", "NEW STAGE", "MORE TIER-2 MONSTERS" in #ffd04a.
- Stage 7 with growth 130: "STAGE 7", "MONSTERS GROW STRONGER", "REWARD ×1.69 · HP ×1.69" in #ff3a2a.
- The boss beat: "BOSS", "THE ARMORED GIANT AWAKENS", "REWARD 1,101× · TREASURE UP TO ×5" in #b46aff, with an S2
  shake at 600 ms.
- A rules object with growth 120 changes the stage-7 line to "×1.44".
- The banner stays inside the battle window at all three sizes.

- [ ] **Step 2: Run to fail.**

- [ ] **Step 3: Implement** (demo `banners`, lines 288-300):
- The band is the window's full width, its height ∝ the window.
- The gradient fades to transparent at the edges, with 6-unit borders in the variant colour.
- The big word, then two lines on its right.
- On the boss beat (1800 ms), the banner runs 0–1600.
- Strings: `S.stageWord`, `S.newStage`, `S.moreTier`, `S.growStronger`, `S.stageMults`, `S.bossWord`, `S.giantAwakens`,
  `S.bossOdds`.
- The old `S.stageBanner` goes; update `tests/names.test.ts` if it pins it.

- [ ] **Step 4: Run.** Run `npx vitest run && npx tsc --noEmit`; the pace test still passes.

- [ ] **Step 5: Commit**: "Stage banners sweep across the window: new stage, stronger monsters, the Giant awakens".

---

### Task 7: Buy Feature cards

**Files:** Modify `src/ui.js` (`openBuy`), `src/main.js` (`buy()` passes each tier's quota and prize), `src/style.css`,
`src/strings.js`, `tools/legion-test.mjs` (the Buy Feature groups, lines 781-912). Test: `tests/ui.test.ts`.

**Interfaces:**
- Consumes: `RULES.boss.quota`, `RULES.boss.prize`, `soldierRange`, `buyFeature.price`, and the art `boss-1..3.png`.
- Produces: `openBuy({ prices, bet, balance, ranges, quotas, prizes }, onBuy)`.
- The same selectors stay: `#modal`, `#modal-title`, `.buy-row`, `.buy-tier`, `.buy-price`, `.buy-cost`,
  `.buy-go[data-tier]`. A card is `li.buy-row.buy-card`.

- [ ] **Step 1: Write the failing tests** (`tests/ui.test.ts`, with the DOM stub the file already uses)

- Three cards. Card 2 reads "TIER 2", "SOLDIERS 1–4", "KILLS TO BOSS 25", "BOSS REWARD 532×", "248×" on its price
  button and its cost in coins.
- A card the balance can't pay has a disabled button.
- One tap buys (as today). `S.buyNote` is shown and there is no RTP text.
- `tools/legion-test.mjs` reads the new card text in its existing Buy Feature groups.

- [ ] **Step 2: Run to fail.**

- [ ] **Step 3: Implement** (demo `buy`, lines 298-311):

**Layout:**
- The title is "BUY FEATURE".
- The cards pop in 120 ms apart (`pop .4s`, with CSS animation delays). Each is 500×700 design units, sized to fit.
- Tier colours: green #5fd16a, purple #b46aff, red #ff3a2a.
- Each card shows the Giant (`boss-n.png`, pixelated), then the three rows, then the price button.
- The modal's dark veil stays.

**Selection:**
- The hovered or focused card scales to 105 %, glows, and its price button breathes (1.2 s). The others sit at 97 %.
- Under reduced motion, nothing pops or breathes.

**Layouts:**
- Wide (landscape, ≥ 700 px): three in a row.
- Narrow (portrait): a column of three short cards: the art on the left, the rows and the button on the right.

- [ ] **Step 4: Run** `npx vitest run && npx tsc --noEmit`, then `source tools/env.sh && node tools/legion-test.mjs`.
Expected: all pass.

- [ ] **Step 5: Commit**: "Buy Feature cards: the three tiers as cards with their Giant, soldiers, kills to boss and
  reward".

---

### Task 8: The enhancement wheel and the soldier power-up

**Files:** Modify `src/playback.js` (`annotate`: `ev.power`; `beatMs`, `tapMarks`, `TL.power`), `src/overlay.js` (the
wheel), `src/scene.js` (the power-up; `entryReveal`'s popups go for these soldiers), `src/strings.js`, `src/cues.js`,
`src/sfx.js`. Test: `tests/playback.test.ts`, `tests/overlay.test.ts`, `tests/scene.test.ts`, `tests/cues.test.ts`.

**Interfaces:**
- Consumes: Task 1's overlay and `tapMarks`; `annotate(events, rules)` for the wheel's table
  (`rules.featureSoldiers.multValues`, `multWeights[tier − 1]`).
- Produces: `ev.power = { full, tier, atk, hp, legion, table }` on:
  - the first soldier of each Feature Spin: `summon` with `world: 'feature'` and `queued: false`, after a `legion`
    beat, `full: true`
  - each later fighter that takes over in a Feature Spin, not revived, `full: false`

  Here `atk` = `soldier.atkMult / 100`, `hp` = `hpMult / 100`, and `legion` = `strength / 100`, or null when 100.
  Revived soldiers and V6.1 rounds (no `legion` beat) get none and keep today's popups.

- [ ] **Step 1: Write the failing tests**

```ts
it('the first Feature Spin soldier gets the full wheel and power-up; later ones a short one', () => {
  // full: wheel 0–6800 (outer 700–4300, inner 700–5500, result plate 5850), power-up 6800–17450
  // short: wheel at double speed 0–3400, power-up 3400–5700 (three tokens together, rolls 600, march 600)
  // tapMarks(full) = [5850, 6800, 6800 + 7850, 17450]; tapMarks(short) = [3400, 5700]
})
```

`tests/overlay.test.ts`:
- The wheel's two rings carry wedges whose angles sum to the table's odds per value (±0.5°): tier 1 is 60 / 25 / 10 /
  5 % for ×2 / ×4 / ×6 / ×8.
- The demo's `SPLIT`, `ORDER_O` and `ORDER_I` are used for the default tables; any other table gets one wedge per
  value, in value order.
- At 4300 the outer ring's pointer wedge is an `atk` wedge, and at 5500 the inner ring's is an `hp` wedge.
- The plate reads "ATK ×8   HP ×6".

`tests/scene.test.ts`:
- The tokens "ATK ×8", "HP ×6" and "LEGION ×1.20" arrive in order.
- The ATK number rolls from the base to the boosted value; the HP bar stretches.
- "READY FOR BATTLE" shows, then the soldier walks to its place.
- With `legion` null there is no LEGION token.

- [ ] **Step 2: Run to fail.**

- [ ] **Step 3: Implement** (`wheel.html` and `soldier.html`):

**The wheel** (overlay; beat ms at full speed):

| ms | What happens |
|---|---|
| 0 | the rings pop (450 ms) |
| 700–4300 | the outer ATK ring, 6 turns clockwise, `1 − (1 − k)^4` |
| 700–5500 | the inner HP ring, 7 turns the other way |
| 4300 | the outer ring stops: an orange flash of .35, the other wedges dim to .6, the chosen wedge gets a gold outline |
| 5500 | the inner ring stops: the same, green |
| 5850 | the result plate |
| 6800 | the wheel ends |

- The wedge it lands on is chosen by `hash` of the beat index among the pieces of the drawn value, at a point inside
  the middle 70 %.
- The studs chase every 120 ms.
- The rims, the hub skull, "TIER n" and the ATK/HP tags are as in the demo.
- The side cards are left out: the overlay has no room for them in portrait.

**The power-up** (in the battle window, at the soldier; ms after the wheel):
- 800: the ATK token.
- Each token enters for 550 ms from above, waits 500 and flies into the soldier over 550.
- On arrival:
  - a flash in its colour
  - 40 sparks
  - the aura
  - the soldier scales by 1.08, 1.14 or 1.2
  - its number rolls (`1 − (1 − k)^3`): ATK for 800 ms, HP for 900 with the bar stretching, LEGION for 700
  - a 450 ms wait
- "READY FOR BATTLE" pops for 450 ms and holds 1600.
- The march takes 1200 ms.
- The short power-up runs all three tokens together, rolls 600 and marches 600, with no READY banner.

**Sounds:**
- `wheelTick` on each stud step while a ring turns
- `wheelStop` (a thunk) per ring
- `tokenIn` per token
- `powerUp` on arrival, pitched up per token
- `readyFanfare`

- [ ] **Step 4: Run** `npx vitest run && npx tsc --noEmit`. Update the pinned reveal tests
(`tests/scene.test.ts:525, 661, 677, 685`). Keep the V6.1 test unchanged.

- [ ] **Step 5: Commit**: "The enhancement wheel and the soldier power-up: ATK and HP spun on two rings, then the
  tokens fly into the soldier".

---

### Task 9: The fighters walk in and meet in the middle (the owner, 2026-12-17)

The owner: "I want the soldier and enemy encounter at the middle of the map (currently flying across to fight). Just
fight in the middle of the map." Chosen: each new fighter visibly **walks in** from its side to the middle, then they
fight there with short lunges. It comes after Task 8 so the popups, banners and the power-up are moved with it.

**Files:** Modify `src/scene.js` (where fighters stand and walk; `strikeMotion` / `counterMotion` reach; labels),
`src/playback.js` (`TL.walk`, the beats that carry a walk), `src/cues.js` and `src/sfx.js` (footsteps), `src/strings.js`
if any copy changes. Test: `tests/scene.test.ts`, `tests/playback.test.ts`, `tests/cues.test.ts`, `tools/legion-test.mjs`.

**Interfaces:**
- Produces: `TL.walk = { soldier: 500, monster: 500 }` (beat ms, before PACE), and in `scene.js` the two fighting spots:
  `meetAt('soldier')` and `meetAt('monster')`, mirrored about the lane's centre (the middle platform's centre), each
  fighter's front edge 4 art px from the centre. The Armored Giant's front edge uses the same gap, so it fills the right
  half.
- Consumes: Task 4's popups (from the monster's spot), Task 5's bar, Task 6's banners, Task 8's power-up march.

**Behaviour:**
- **A monster** rises on the rightmost platform as today, then walks to `meetAt('monster')`; the `monster` beat grows by
  `TL.walk.monster`. Its labels walk with it.
- **The opening soldier** lands on the leftmost platform as today (the summon), then walks to `meetAt('soldier')`; the
  summon beat grows by `TL.walk.soldier`.
- **Feature Spin:** the power-up's march (Task 8) ends at `meetAt('soldier')`. A takeover's next soldier walks from the
  queue to the middle (the takeover beat grows by `TL.walk.soldier`). A Revival rises where its soldier fell (the
  middle) with no walk. Reinforcements still walk to the back of the queue. The queue stays on the left.
- **The Armored Giant** rises at its spot in the right half (no walk); the soldier is already in the middle.
- **After a kill** the soldier stays in the middle; the monster falls where it stood; the next monster rises on the right
  and walks in.
- **Hits and counters** keep their timings; `reach` becomes the short gap between the two spots, so each is a lunge, not a
  dash across the lane.
- The walk uses the sprites' step frames where they have them (`stepOf` in `src/assets.js`), else a small seeded bob; a
  soft footstep sound per step.
- Under reduced motion the walk still plays (it is movement, not a flash or shake).

- [ ] **Step 1: Write the failing tests**
  - Positions: at a `hit` beat the soldier's and monster's boxes sit either side of the lane's centre, 8 art px apart
    (± 1 device px), at 390×844, 844×390 and 320×568.
  - A `monster` beat draws the monster on the rightmost platform at its start and at `meetAt('monster')` at its end; a
    summon beat ends with the soldier at `meetAt('soldier')`.
  - `strikeMotion`'s contact `dx` equals the new short reach.
  - The fighters' labels (HP bars, names, ATK) never overlap each other or leave the window at the three sizes.
  - Kill popups start over the monster's new spot (Task 4's test updated).
  - Pace: the 90th percentile of seeds 1–2000 at 1× stays at most 33,000 real ms (the owner raised it from 30,000 on
    2026-12-18 to keep `TL.walk` at 500; measured 32,865). Update the pace test's limit and title. Over 33,000: stop and
    report.

- [ ] **Step 2: Run to fail.**
- [ ] **Step 3: Implement** as above.
- [ ] **Step 4: Run** `npx vitest run && npx tsc --noEmit`, then the full legion-test on your own server; update the tests
  pinned to the old positions and name them in the commit message. Report the p90.
- [ ] **Step 5: Commit**: "The fighters walk in and meet in the middle: short lunges instead of dashes across the lane".

---

### Task 10: Shots, docs and the full check

**Files:** Modify `tools/legion-test.mjs` (Part 3 shots and checks), `tools/force-round.mjs` (shape
`capped`, if any seed in 1–200000 caps; otherwise the capped shot uses a synthetic script through the local test
hooks), `README.md`, `GLOSSARY.md`.

- [ ] **Step 1:** Add `shots/part3-<screen>-<phase>-<size>.png` at DPR 3, for 390×844, 844×390 and 320×568, of:
  - the big win: each tier, plus the final number
  - MAX WIN: the slam and the count's end
  - the Feature result, cleared and failed
  - the kill popup: popped, mid-flight, and the TOTAL bump
  - the Giant's bar: a normal hit and a crit
  - the three stage banners
  - the Buy Feature cards
  - the wheel: spinning and its result
  - the power-up: tokens, then READY
  - the walk-in: a monster mid-walk, and the two fighters meeting in the middle

  Each shot asserts something real: a text drawn, a colour sampled at a known place, or a canvas hash change.

- [ ] **Step 2:** README: rewrite the round's end, the kill, the fighters meeting in the middle, the boss fight, the Feature result and Buy Feature
  paragraphs. GLOSSARY: add **Big win** (a round or a Feature Spin winning 10× or more; its tier) and **Power-up**.

- [ ] **Step 3: Verify**

Run:
```bash
npx vitest run
npx tsc --noEmit
npm run build
source tools/env.sh && node tools/legion-test.mjs && node tools/e2e-test.mjs && node tools/perf-check.mjs
```

Expected:
- all pass
- the pace test's p90 is at most 33,000 real ms
- perf-check is within its budget

- [ ] **Step 4: Commit** the tools and docs: "Part 3 shots, README and glossary".
