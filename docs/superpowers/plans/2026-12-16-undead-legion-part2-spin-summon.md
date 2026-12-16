# Part 2: Spin and Summon Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:**
- Soldier wins need 3 in a line, and reel 3 nudges into a line.
- Every spin gets the spec's R1–R4 and R7, with the owner's demo look for the reels.
- A normal summon becomes the R6 band of light from the reels to the battlefield.
- The SPIN button breathes, sinks, and turns into STOP while a round plays.

**Architecture:**
- The server only changes how it lays out a board it has already decided (its own `reel` draw stream), plus a stricter
  board check.
- Everything else is presentation:
  - `src/playback.js` reads a board into a small pure description (the winning cells in order, the nudge, the near
    miss); beat lengths follow it.
  - `src/scene.js` draws from it, as a pure function of (state, beat, t).
  - `src/cues.js` and `src/sfx.js` play L-01 to L-12.
  - `src/ui.js`, `index.html` and `src/style.css` change the SPIN button.

**Tech Stack:** Plain JS + Canvas 2D (`src/`), TypeScript (`server/`), Vite 8, vitest, Playwright tools
(`source tools/env.sh`).

**Spec:** `docs/superpowers/specs/2026-12-14-undead-legion-fx-design.md`. Read it all, and in particular:
- decisions 11–13 (the line, the nudge, the band of light)
- decisions 14–17, added 2026-12-16: the owner's demo is final, round length is 20 s, and Part 2 takes the demo's reels
  and SPIN button
- Part 4's "Spin", "Summon" and "Crystal Feature Spin" bullets

The owner's demo is in `docs/superpowers/specs/2026-12-16-ui-demo/index.html`. Its `reels()` and `spinBtn()` functions
are the reference for this part's look; read them. The effects spec is `.orca/drops/UndeadLegion_FX_spec_V7.2.txt`,
section 2 (R1–R7). Where the demo and the spec differ, the demo wins (decision 14).

## Global Constraints

### Rules and results
- The odds, the RTP and the API do not change.
- The board is laid out after the result is drawn, from the `reelDraw` stream only. Draws labelled anything other than
  `'reel'` keep their order and count.

### Lines
- A line is three cells in a row, a column or a diagonal. Cells are indexed row-major, 0–8. The 8 lines, in this order:
  `[0,1,2] [3,4,5] [6,7,8] [0,3,6] [1,4,7] [2,5,8] [0,4,8] [2,4,6]`.
- **Soldier boards:**
  - A soldier result (type 0–2) shows at least one line of its symbol.
  - Every other copy of that symbol counts toward the level: 3–5 is level 1, 6–8 is level 2, 9 is level 3.
  - A board with 3 or more of a soldier symbol and no line of it is invalid. `readReels` throws `Error('invalid reels')`.
- **Other boards:** Crystals (3) count anywhere; 3/4/5 give tier 1/2/3. Blank boards are unchanged: every symbol shows
  at most twice.

### Old rounds
- Boards already stored in history can show 3 or more of a soldier symbol with no line. The client never checks for
  lines, and plays any stored board without error.
- Such a board gets no nudge. All its copies frame, count and become orbs.

### Rendering
- Rendering stays pure: no `Math.random()` or wall clock in anything new. Seed effects with `rand`/`hash` from
  `src/fx.js`.
- Reduced motion turns off screen shake, white flashes, slow motion, the button's breathing and the WIN roll. The nudge,
  the frames, the dim, the letterbox and the light still play.
- **Shake is regional.** Spin events shake the cabinet only (the reels, the lever and the cabinet's frame); the
  landing shakes the battle window only.
- Banners stay inside the battle window, in its banner band. Each one fits the window's width at 320×568, shrinking
  its type size the way the existing banners do.
- The light band is drawn outside the window's clip, so it crosses from the cabinet into the window in both portrait
  and landscape.

### Process and style
- Text is English, in `S` (`src/strings.js`). New banner texts are in capitals (decision 14). Levels are "LV1", not "I".
- Code style: semicolons in `src/` and `tools/`; none in `server/` and `tests/`. Tests import plain JS modules with
  `// @ts-expect-error plain JS module without types` where the existing tests do.
- Never `git add -A`; stage exact paths. Never commit `shots/*.png`. Never push. Never kill a process you did not
  start (the owner's dev servers on ports 5174–5178 stay up).

### Round length (decision 16)
- The pace test becomes
  `pace: the 90th percentile of seeds 1–2000 at 1× is at most 20 s` (`toBeLessThanOrEqual(20_000)`).
- This part's own target is a p90 ≤ 16,700 ms (estimated 16,600), which leaves Part 3 its ~3.4 s.
- Report the measured value in Task 2's and Task 7's reports.

### Timings at 1× (the spec's full values; the demo's where it has them)

| Moment | Value |
|---|---|
| Lever | down 0–150 ms (ease-in), back 150–350 ms (back curve, ~10 % overshoot) |
| Columns spin | from 150 ms; symbols stretched 1.6× tall at 50 % alpha |
| Columns stop | 750 / 950 / 1150 ms, each overshooting 8 spec px down and settling over 160 ms (back curve) |
| Verdict | last stop + 120 ms |
| Empty spin (R3) | board dims 30 % from 1270 ms, back by 1520 ms; beat 1550 ms (within 0.4 s of the last stop) |
| Nudge | column 3 stops one cell off at 1150 ms, holds, slides one cell into place over 1300–1450 ms (with the overshoot and settle); verdict 1570 ms; beat 1570 ms |
| Near miss (R4 + demo) | from stop 2 (950 ms): both crystals pulse ±7 % (period 500 ms) with a purple glow; column 3 gets a pulsing purple frame (demo `pulseCol`, 400 ms period) and the edges a 50 % vignette; column 3 runs at half speed and stops 1.2 s late, at 2350 ms; the crystals go grey (35 %), the frame and vignette clear, and the banner `S.noFeature` pops; beat 3270 ms |
| Soldier win, reels beat | ends at the verdict: 1270 ms, or 1570 ms with a nudge |
| Winning-cell frames (demo) | losing cells dim to 35 % from the frames' start; cell k (in `order`) gets a gold frame (`#ffd04a` inset, glow) and a gold fill at k·120 ms, and its symbol bumps twice (1 → 1.14 → 1, 350 ms each) |
| Crystal win (R7), in the reels beat | from the verdict: the crystals frame in purple at k·120 ms with the same bumps; then they keep pulsing, the banner `S.featureTier(n)` pops in purple, the cabinet shakes S2, and 900 ms later the beat ends (enterFeature follows): beat = 1270 + (n−1)·120 + 700 + 900 |
| Summon (R6) frames | the normal world's opening summon only: the frames above from 0 ms; the banner `S.summoned(type, level)` pops (350 ms, demo `pop`) at (n−1)·120 ms and stays until the merge |
| Summon (R6) orbs | head = (n−1)·120 + 700. At head every winning cell becomes an orb (radius 16, white core, type colour) and flies, accelerating, to the reels' centre over 300 ms; its cell shows empty from then until the beat ends |
| Summon (R6) merge | at head + 300: one orb of radius 20 + level·10 with a ring |
| Summon (R6) level 3 | + 320 ms after the merge: window dimmed 55 %, letterbox bars 44 spec px |
| Summon (R6) flight | 450 animation ms (level 3: 700, the first 600 real ms of it in slow motion ×0.5, so 1000 real ms), on an arc peaking 160 spec px above the straight line (clamped to the canvas), dropping type-colour trail sparks (`sparks()` from `src/fx.js`) |
| Summon (R6) landing | the soldier drops 140 spec px over 220 ms, fading in; ring radius 90 + level·30; 12 + level·8 particles (`burst()`); level 2+: a vertical pillar for 400 ms (silver level 2, gold level 3); the soldier flashes its type colour; window shake S1 / S2 / S3 by level; the beat ends 300 ms after the drop (level 3: 1100 ms) |
| Summon (R6) level 3 extras | white flash 25 %; banner `S.levelThreeBanner(type)` in gold for 1100 ms; the letterbox and dim clear 900 ms after the landing |
| Cabinet shake | S1 at 150 ms (lever down), S1 × 0.5 at each column stop, S2 at R7's banner |
| SPIN button (demo) | idle: a breathing gold glow (1.6 s period); pressed: sinks 4 px for 80 ms; while a round plays: grey, "■ STOP"; the WIN box glows gold and rolls from 0 to the round's win over 700 ms when the win is shown |

### Strings (exact)
- `summoned(type, level)`: `${S.soldiers[type].toUpperCase()} LV${level} SUMMONED!`
- `noFeature`: `NO FEATURE · 2 CRYSTALS`
- `featureTier(n)`: `☠ ${S.feature.toUpperCase()} · TIER ${n}`
- `levelThreeBanner(type)`: `LV3 ${S.soldiers[type].toUpperCase()} · ALL NINE!`
- `stop`: `STOP`

### Text left out
- R4's text during the near miss is left out; the demo shows none, only the purple frame.
- R5's count label is replaced by the frames and the SUMMONED banner (decision 17).
- R6's text over the soldier's head is left out (the owner's art decision: no level indicator over soldiers).

### Sounds (synthesised in `src/sfx.js`, one function each, `{ at, pitch }` options like the Part 1 sounds)

| ID | Function | Sound | When |
|---|---|---|---|
| L-01 | `leverPull` | short square click + falling square | 0 ms |
| L-02 | `reelDrone(sec)` | quiet low square hum through a 900 Hz lowpass | 150 ms to the verdict; `hush()` cuts it |
| L-03 | `reelStop({ col })` | C3 / E3 / G3 (130.81 / 164.81 / 196.00 Hz) + a lowpass noise thud | each stop |
| L-04 | `emptySpin` | low square puff, 0.15 s | the verdict of an empty spin |
| L-05 | `nearMissRiser` | square 150 → 600 Hz over 0.7 s + two 55 Hz heartbeat drums | stop 2 of a near miss |
| L-06 | `nearMissFail` | triangle D5 → G#4 (587.33 → 415.30 Hz) | the near miss's last stop |
| L-07 | `countTick({ k })` | short square, C5 × 2^(2k/12) | each framed cell |
| L-08 | `orbWhoosh` | noise swept 400 → 2000 Hz over 0.3 s | the orbs leave |
| L-09 | `orbFly` | sine 500 → 1400 Hz | the flight |
| L-10 | `summonLand({ level })` | square arpeggio of 2 / 3 / 4 notes by level + a low boom | the landing |
| L-11 | `levelThree` | 7-note rising arpeggio + a sawtooth chord, 1.2 s | a level 3 landing |
| L-12 | `crystalFeature` | 55 Hz for 1 s + three slightly detuned sawtooth notes in a dark chord | R7's banner |

The old `reels` sound and the old `summon` / `boostBig` sounds stop playing for the reels beat and the normal world's
opening summon. Feature Spin summons keep theirs.

## Review Focus

1. **A stored pre-Part-2 board with 3–5 of a soldier symbol and no line** replays from history without error. There is
   no nudge; all copies frame, count and become orbs. Tested in Task 2 (`readBoard`) and Task 4 (a frame).
2. **The same round draws the same frames** at 1×, 2× and 4×, and at a `?beat` snapshot. The nudge's extra cell, the
   orbs and the sparks come from the cells and the beat only. Tested in Task 3 and Task 4: the same
   `draw(state, beat, t)` twice gives identical pixels.
3. **STOP during a Manual boss fight**: the button is Strike there, never STOP. Pressing it must strike, not skip.
   Tested in Task 5 (legion-test's Manual fight check).
4. **Skip or a lost tab mid-spin** cuts the L-02 drone. It is scheduled ahead, so it must go through `track()` like the
   other long sounds. Tested in Task 6 (the cue list) and in legion-test's STOP check.
5. **The SUMMONED banner and the light at 320×568 and 844×390** fit the window and stay off the reels' symbols, STOP and
   the lever. "HEAVY ARMOUR LV2 SUMMONED!" is the longest. Tested in Task 4 (legion-test layout frames).

---

### Task 1: The line rule on the server

**Files:**
- Modify: `server/reels.ts`
- Test: `tests/reels.test.ts`

**Interfaces:**
- Produces:
  - `export const LINES: readonly (readonly [number, number, number])[]`: the 8 lines, in the Global Constraints order.
  - `export function linesOf(cells: number[], sym: number): number[]`: the indexes into `LINES` whose three cells all
    show `sym`, ascending.
  - `layoutReels` and `readReels` keep their signatures.

- [ ] **Step 1: Write the failing tests** in `tests/reels.test.ts`
  - Extend `round-trips every result for seeds 1-2000…`: for soldier results, also
    `expect(linesOf(cells, r.type).length).toBeGreaterThan(0)`.
  - `it('puts the line on each of the 8 lines over seeds 1-3000 for an L1 soldier')`: every index 0–7 is seen in
    `linesOf(...)` at least 200 times.
  - `it('rejects a soldier board with no line')`:
    - `readReels([0, 0, 1, 1, 0, 0, 2, 2, 4])` throws `'invalid reels'` (four Infantry in no line).
    - `readReels([0, 1, 0, 1, 0, 2, 0, 4, 5])` returns `{ kind: 'soldier', type: 0, level: 1 }` (diagonal 2-4-6).
  - `it('a plain shuffle can break level 2: six copies around a full diagonal of others is invalid')`:
    `readReels([4, 0, 0, 0, 5, 0, 0, 0, 1])` throws.
  - `it('crystals count without a line')`: `readReels([3, 0, 3, 1, 4, 3, 2, 5, 0])` returns
    `{ kind: 'feature', tier: 1 }`.
  - `it('linesOf')`:
    - `linesOf([2,2,2, 2,1,0, 2,0,1], 2)` returns `[0, 3]`.
    - `linesOf([0,1,2, 3,4,5, 0,1,2], 0)` returns `[]`.

- [ ] **Step 2: Run the tests to see them fail**

  Run: `npx vitest run tests/reels.test.ts`

  Expected: FAIL (`linesOf` is not exported; the no-line boards don't throw).

- [ ] **Step 3: Implement**
  - **`layoutReels`, soldier results:** lay out constructively, with no rejection sampling.
    1. `draw(8, 'reel')` picks the line.
    2. The other six cells get the remaining `count − 3` copies plus the fillers, chosen as today (each other symbol
       at most twice).
    3. Shuffle those six among themselves (Fisher–Yates with `draw(i + 1, 'reel')`).
  - **`layoutReels`, other results:** feature and blank layouts are unchanged.
  - **`readReels`:** a soldier symbol with ≥ 3 copies and `linesOf(...).length === 0` throws `Error('invalid reels')`.
  - Update the file's header comment for decision 11.

- [ ] **Step 4: Run the tests to see them pass**
  - Run: `npx vitest run tests/reels.test.ts tests/engine-feature.test.ts tests/engine.test.ts tests/simulate.test.ts`

    Expected: PASS.
  - Then run the whole suite with `npx vitest run`; expected: PASS. Draw-sequence snapshots that include `reel` draws
    may move. Update only those, and list them in the report.

- [ ] **Step 5: Commit**
  ```bash
  git add server/reels.ts tests/reels.test.ts   # plus any snapshot tests named in the report
  git commit -m "Summons need 3 in a line: the server lays a soldier board out around one line, and the board check rejects one with none"
  ```

### Task 2: Reading the board, and the beats' lengths

**Files:**
- Modify: `src/playback.js`
- Test: `tests/playback.test.ts`

**Interfaces:**
- Consumes: `LINES` and `linesOf` from `server/reels.ts` (`src/playback.js` already imports from `server/`).
- Produces:
  - **`TL.spin`:** `{ lever: [0, 150], back: [150, 350], spin: 150, stops: [750, 950, 1150], settle: 160, overshoot: 8, verdict: 120, dim: [1270, 1520], empty: 1550, nudge: [1300, 1450], nearMiss: { slow: 1200, stop3: 2350, end: 3270 }, frame: 120, bump: 350, featureHold: 900 }`
  - **`TL.summon`:** `{ frame: 120, bump: 350, toCentre: 300, l3Hold: 320, flight: 450, l3Flight: 700, l3Slow: 600, l3Rate: 0.5, drop: 220, tail: 300, l3Tail: 1100, l3Clear: 900 }`
  - **`export function readBoard(cells)`:** for any value, returns
    `{ win: number | null, level: 0|1|2|3, tier: 0|1|2|3, order: number[], nudge: { dir: 'down'|'up', col: [number, number, number] } | null, nearMiss: boolean }`.
    - `win` is the symbol shown 3 or more times; `level` and `tier` follow the counts, with no line check.
    - `order` lists the winning cells: first the cells of the first line of `linesOf` (ascending), then the other copies
      row-major. With no line, all copies row-major. Empty when there is no win.
    - `nudge` is set only for a soldier `win` with a row or diagonal line (`LINES` index 0, 1, 2, 6 or 7). `col` is
      column 3 as shown before it slides, top to bottom:
      - `'down'` (stopped a cell short, slides down): `[c5, c8, x]`, where cN is the final cell N.
      - `'up'` (a cell past, slides up): `[x, c2, c5]`.
      - Pick `'down'` if the board with that column has no row or diagonal line of `win`; else `'up'` if that one has
        none; else `nudge` is null.
      - `x` is Skull (4), or Tombstone (5) when the final board already shows two Skulls.
    - `nearMiss` is true only when there is no win and exactly one crystal is in column 1 (cells 0, 3, 6) and one in
      column 2 (cells 1, 4, 7).
    - A value that isn't 9 integers 0–5 gives `{ win: null, level: 0, tier: 0, order: [], nudge: null, nearMiss: false }`.
  - **`beatMs` for a reels beat** (from `readBoard(ev.cells)`):
    - soldier win: 1270, or 1570 with a nudge
    - crystal win: 1270 + (n−1)·120 + 700 + 900
    - near miss: 3270
    - otherwise: 1550
  - **`annotate`** gives the normal world's opening summon (`world === 'normal'` and `queued` not true, with a reels event
    before it in the round) `from: number[]`, the reels' `readBoard(...).order`.
  - **`beatMs` for a summon** with `from` (n = `from.length`, head = (n−1)·120 + 700):
    - level 1 or 2: `head + 300 + 450 + 220 + 300`
    - level 3: `head + 300 + 320 + 1000 + 220 + 1100`
    - without `from` (Feature Spin, unannotated): 700, as today.
  - **`beatWarps`** for a level 3 summon with `from`: `[{ at: head + 300 + 320, len: 600, rate: 0.5 }]`.

- [ ] **Step 1: Write the failing tests** in `tests/playback.test.ts`
  - `it('readBoard: a soldier win counts its line first, then the other copies row-major')`:
    `readBoard([0,1,0, 1,0,2, 0,4,5])` gives `win 0`, `level 1`, `order [2, 4, 6, 0]`, and
    `nudge { dir: 'down', col: [2, 5, 4] }`.
  - `it('readBoard: a stored board with no line still counts every copy, with no nudge')`:
    `readBoard([0,0,1, 1,4,0, 0,2,2])` gives `win 0`, `level 1`, `order [0, 1, 5, 6]`, `nudge null`.
  - `it('readBoard: a column line gives no nudge')`: `readBoard([0,1,2, 0,4,5, 0,1,2])` has `nudge null`.
  - `it('readBoard: the nudge column breaks every row and diagonal line')`: `[1,1,1, 0,4,5, 2,0,4]` gives
    `{ dir: 'down', col: [5, 4, 5] }`. That is `[c5, c8, x]`, and `x` is Tombstone because the board shows two Skulls.
  - `it('readBoard: near miss only on a blank with one crystal in each of the first two columns')`:
    - true for `[3,3,0, 1,4,5, 2,0,1]`
    - false for `[3,0,3, 1,4,5, 2,0,1]`
    - false for any feature board
  - `it('readBoard: junk gives no win')`: for `null`, `[1,2]` and `[0,0,0,0,0,0,0,0,9]`.
  - `it('reels beat lengths')`:
    - a blank is 1550
    - the near-miss board is 3270
    - `[0,1,0, 1,0,2, 0,4,5]` (nudge) is 1570
    - `[0,1,2, 0,4,5, 0,1,2]` is 1270
    - a 3-crystal board is 1270 + 240 + 700 + 900
  - `it('a normal summon gets its winning cells; a Feature Spin summon does not')`: use `round(seed)` for a seed that
    opens with a soldier, and a forced tier-1 Feature Spin opening.
  - `it('summon beat lengths and the level 3 slow motion')`:
    - level 1 with 3 cells: 940 + 300 + 450 + 220 + 300 = 2210
    - level 3 with 9 cells: 4600, and `beatWarps` is `[{ at: 2280, len: 600, rate: 0.5 }]`
  - Change the pace test to the 20 s limit (Global Constraints).

- [ ] **Step 2: Run the tests to see them fail**

  Run: `npx vitest run tests/playback.test.ts`

  Expected: FAIL (`readBoard` is not exported).

- [ ] **Step 3: Implement** `readBoard`, the `TL` entries, `beatMs`, `beatWarps` and `annotate` as specified. Keep
  `BEAT_MS.reels` / `BEAT_MS.summon` as the fallbacks.

- [ ] **Step 4: Run the tests to see them pass, then measure the pace**
  - Run: `npx vitest run`

    Expected: PASS.
  - Measure p90 with a scratch script (the pace test's loop, printing `ms[Math.floor(0.9 * 1999)]`), and report it.
    If it is over 16,700 ms, report that and stop; do not shorten timings yourself.

- [ ] **Step 5: Commit**
  ```bash
  git add src/playback.js tests/playback.test.ts
  git commit -m "Reading the board: winning cells in order, the nudge and the near miss; the spin and summon beats' lengths; rounds may run to 20 s"
  ```

### Task 3: The reels beat (R1–R4, R7 and the nudge)

**Files:**
- Modify: `src/scene.js`:
  - `drawReels`, `leverFx`, and the cabinet's part of `draw`
  - a new pure `spinFx(beat, t, reduced)` beside `beatFx`
- Modify: `src/strings.js` (`noFeature`, `featureTier`)
- Modify: `tools/legion-test.mjs` (frames)
- Test: `tests/scene.test.ts` (`spinFx`)

**Interfaces:**
- Consumes: `readBoard`, `TL.spin`, `beatClock` from Task 2.
- Produces: `export function spinFx(beat, t, reduced)`, returning
  `{ shake, dim, vignette, colFrame, slowCol3, pulse, gray }`:
  - `shake`: spec px of the cabinet's shake
  - `dim`: 0..1, the empty spin's darkening
  - `vignette`: 0..1, the near miss's
  - `colFrame`: 0..1, the purple frame on column 3's pulse
  - `slowCol3`: column 3 at half speed in a near miss
  - `pulse`: the crystals' scale, 1 ± 0.07
  - `gray`: the near miss's failed crystals

  Values follow `TL.spin`. Under `reduced`, `shake` is 0.

- [ ] **Step 1: Write the failing tests** in `tests/scene.test.ts`
  - `it('spinFx: the lever and each stop shake the cabinet; reduced motion does not')`: nonzero `shake` at 150 ms, 750
    and 950 ms; 0 under `reduced`.
  - `it('spinFx: an empty spin dims between 1270 and 1520 ms')`.
  - `it('spinFx: a near miss frames column 3 and vignettes from 950 ms, then greys its crystals from 2350 ms')`.
  - `it('spinFx: a crystal win shakes S2 at its banner')`.

- [ ] **Step 2: Run them to see them fail**

  Run: `npx vitest run tests/scene.test.ts`

  Expected: FAIL.

- [ ] **Step 3: Implement**
  - **The spinning columns:** they spin from 150 ms and stop at `TL.spin.stops`. While spinning, symbols are stretched
    1.6× tall at 50 % alpha. Each column overshoots 8 spec px (in art px: `8 · L.s / L.rs`) and settles over 160 ms.
  - **The nudge:** column 3 shows `nudge.col` from its stop until 1300 ms, then slides one cell (`'down'` moves the
    strip down, `'up'` moves it up) and lands with the overshoot.
  - **Cell lighting:** from the verdict, cells light by `readBoard(...).order` rather than by counts, so a stored
    no-line board lights all copies. In the reels beat a soldier win shows its plain board; the frames come in the summon
    beat (Task 4).
  - **The empty-spin dim.**
  - **The near miss:** the crystal pulse and glow, column 3's purple frame, the vignette over the cabinet and the window,
    the slow column 3, then grey crystals and the `S.noFeature` banner.
  - **R7:** purple frames with the bumps, then `S.featureTier(tier)` in purple and the pulsing.
  - **The cabinet shake:** redraw the cabinet's rectangle (`layout().reels`) of the chrome canvas offset by the shake,
    with the reels and the lever drawn at the same offset. The battle window does not move.
  - **Strings:** add the two `S` strings exactly as in Global Constraints.
  - **legion-test frames:** draw with `__legion.draw` at 390×844, 320×568 and 844×390, and check the result by reading
    pixels as legion-test already does:
    - a nudge board just before 1300 ms: column 3's top cell is not the final cell 2
    - the same board at the beat's end: the final cells
    - the near miss at 1500 ms and at 3000 ms
    - an R7 board at its banner
    - the same frame drawn twice: pixel-identical
    - an empty spin at its end: no dim left

- [ ] **Step 4: Run the tests to see them pass**

  Run: `npx vitest run && npx tsc --noEmit && source tools/env.sh && node tools/legion-test.mjs`

  Expected: all PASS.

- [ ] **Step 5: Commit**
  ```bash
  git add src/scene.js src/strings.js tools/legion-test.mjs tests/scene.test.ts
  git commit -m "The spin: lever, columns stopping with an overshoot, the empty-spin dim, the crystal near miss, the nudge and the crystal count"
  ```

### Task 4: The summon (the demo's frames, and R6's band of light)

**Files:**
- Modify: `src/scene.js`:
  - the summon case for the normal world's opening summon with `from`
  - `beatFx` for the landing shake, the flashes, the dim and the letterbox
- Modify: `src/strings.js` (`summoned`, `levelThreeBanner`)
- Modify: `tools/legion-test.mjs` (frames and layout checks)
- Test: `tests/scene.test.ts` (`beatFx` for a summon; a pure `orbPath(from, to, u)` if you add one)

**Interfaces:**
- Consumes: `TL.summon`, the summon's `from`, `beatWarps`/`beatClock` from Task 2; `layout().reels` and
  `layout().window`.
- Produces: `beatFx` for a summon with `from`:
  - `shake` S1 / S2 / S3 by level from the landing
  - `flashSoldier` in the type colour (`GLOW`) at the landing
  - level 3 only:
    - a 25 % white flash (a new field `flashWhite`)
    - `dim` 0.55
    - `letterbox` in spec px (44), clearing 900 ms after the landing

  Under `reduced`: no shake and no flashes; the dim and the letterbox stay.

- [ ] **Step 1: Write the failing tests** in `tests/scene.test.ts`
  - `it('beatFx: a summon lands with S1/S2/S3 by level')`.
  - `it('beatFx: a level 3 summon dims, letterboxes and flashes white; reduced motion keeps the dim and the letterbox only')`.
  - `it('beatFx: a Feature Spin summon (no from) is unchanged')`: deep-equal to today's output for the same beat.

- [ ] **Step 2: Run them to see them fail**

  Run: `npx vitest run tests/scene.test.ts`

  Expected: FAIL.

- [ ] **Step 3: Implement**
  - **The frames:** the losing cells dim to 35 %; the winning cells get the gold frames one by one, with their bumps.
    Read the demo's `reels()` for the look: a gold inset frame, a warm gold fill, and an outer glow. Scale it to the
    reels' art px.
  - **The banner:** `S.summoned(type, level)` in the banner band, gold background with dark text (as the demo's), popping
    in.
  - **The orbs:** they leave their cells, which show empty until the beat ends. They merge at the reels' centre, then
    the merged orb arcs to the soldier's stand (`standAt(0)` / `first`) with trail sparks.
  - **Draw order:** all of this is drawn after `drawReels`, outside the window's clip, so it crosses the window's edge.
  - **The landing** (in the window, under its clip): the drop and fade-in, the ring, the burst, the pillar (level 2+)
    and the flash.
  - **Level 3:** the slow motion through `beatWarps`, the letterbox bars inside the window, the dim and the banner
    `S.levelThreeBanner(type)`.
  - **No text over the soldier's head.**
  - **Strings:** add the two `S` strings exactly as in Global Constraints.
  - **legion-test frames** at 390×844, 320×568 and 844×390:
    - mid-flight: light pixels both inside and outside the window's rectangle
    - the banner "HEAVY ARMOUR LV2 SUMMONED!" inside the window and off the reels' symbol cells, STOP and the lever
      (reuse the existing overlap helpers)
    - a level 3 landing: letterbox rows dark at the window's top and bottom
    - a stored no-line board (`[0,0,1, 1,4,0, 0,2,2]` with an Infantry level 1 summon whose `from` is
      `[0, 1, 5, 6]`): four frames, four orbs
    - the same frame twice: pixel-identical

- [ ] **Step 4: Run the tests to see them pass**

  Run: `npx vitest run && npx tsc --noEmit && source tools/env.sh && node tools/legion-test.mjs && node tools/perf-check.mjs`

  Expected: all PASS; perf median within its budget.

- [ ] **Step 5: Commit**
  ```bash
  git add src/scene.js src/strings.js tools/legion-test.mjs tests/scene.test.ts
  git commit -m "The summon: winning cells framed, the SUMMONED banner, the cells turn to light and fly to the battlefield"
  ```

### Task 5: The SPIN button becomes STOP; the WIN box rolls

**Files:**
- Modify: `index.html`, `src/style.css`, `src/ui.js`, `src/main.js`
- Modify: `src/strings.js` (`stop`)
- Modify: `tools/legion-test.mjs`, `tools/e2e-test.mjs` (every Skip-button check moves to STOP)
- Test: `tests/game.test.ts` or a new `tests/ui.test.ts` (whatever already covers `render(v)`)

**Interfaces:**
- Consumes: the view `v` that `render(v)` already gets (`playing`, `canSpin`, `battle`, `win`).
- Produces:
  - `#spin-btn` shows "■ STOP" while `v.playing` and no Manual fight is on. It is enabled then, and its press calls
    `on.skip()`.
  - During a Manual fight the button is Strike exactly as today.
  - `#skip-btn` and `placeSkip` are removed. The keys `s`, `S` and `Escape` still skip.
  - `#win` gets the class `rolling` while its number rolls.

- [ ] **Step 1: Write the failing tests**
  - `it('while a round plays the spin button is STOP and skips')`.
  - `it('in a Manual fight the button is Strike, not STOP')`.
  - `it('the WIN box rolls from 0 to the win over 700 ms, and shows it at once under reduced motion')`. Use the
    existing fake timers or the injected clock the UI tests already use.

- [ ] **Step 2: Run them to see them fail.**

- [ ] **Step 3: Implement**
  - **The button's look**, from the demo's `spinBtn()` and `btnCanvas()`: a round pixel button with a dark outline.
    - Idle: the gold palette `['#ffd04a', '#ff9a2a', '#d8601a', '#fff3b0']` and a breathing glow, `breathe` 1.6 s.
    - Pressed: sinks 4 px for 80 ms.
    - STOP: the grey palette `['#a89fb8', '#6a5a80', '#3a2e52', '#d8d0e8']` with "■" over the `S.stop` label.

    Use CSS (or a small canvas inside the button). The labels stay DOM text, and the control bar keeps its layout.
  - **The WIN box:** a gold glow and a 700 ms roll when the round's win is shown.
  - **Reduced motion:** no breathing and no roll.
  - **Tests:** update legion-test's and e2e-test's Skip checks to press STOP. Delete the "Skip off the symbols / the
    lever" layout checks, because Skip no longer floats.

- [ ] **Step 4: Run the tests to see them pass**

  Run: `npx vitest run && npx tsc --noEmit && source tools/env.sh && node tools/legion-test.mjs && node tools/e2e-test.mjs`

  Expected: all PASS.

- [ ] **Step 5: Commit**
  ```bash
  git add index.html src/style.css src/ui.js src/main.js src/strings.js tools/legion-test.mjs tools/e2e-test.mjs tests/<the ui test file>
  git commit -m "The SPIN button breathes and turns into STOP while a round plays (Skip's job); the WIN box glows and rolls"
  ```

### Task 6: The sounds L-01 to L-12

**Files:**
- Modify: `src/sfx.js`, `src/cues.js`
- Test: `tests/cues.test.ts`

**Interfaces:**
- Consumes: `readBoard`, `TL.spin` and `TL.summon` (Task 2); a summon's `from`.
- Produces: the twelve `sfx.js` exports named in Global Constraints' sound table, each taking
  `{ at, pitch, ...extra }`. `reelDrone` is registered with `track()`, so `hush()` stops it.

- [ ] **Step 1: Write the failing tests** in `tests/cues.test.ts`
  - `it('a reels beat: lever, drone, three stops in rising pitch, then the verdict sound')`:
    - an empty spin gives the `sfx` names `leverPull`, `reelDrone`, `reelStop`×3 (`col` 0, 1, 2) and `emptySpin`, at
      0, 150, 750, 950, 1150 and 1270 ms (÷ 1000 ÷ speed)
    - a near miss adds `nearMissRiser` at 950 and `nearMissFail` at 2350
    - a soldier win has no `emptySpin`
    - a crystal win adds `countTick` × n (at 1270 + k·120) and `crystalFeature`
  - `it('a normal summon: a tick per framed cell, whoosh, flight, landing; level 3 adds levelThree')`: one `countTick`
    per cell with `k` 0…n−1 at k·120; no old `summon`.
  - `it('a Feature Spin summon keeps its old sounds')`: the existing expectations unchanged.
  - `it('speed divides every at')`: at 4×, each `at` is a quarter of the 1× value.

- [ ] **Step 2: Run them to see them fail**

  Run: `npx vitest run tests/cues.test.ts`

  Expected: FAIL.

- [ ] **Step 3: Implement** the sfx functions per the table (Web Audio through the existing `tone`/`noise` helpers,
  honouring mute and the first-tap unlock as they do now), and the cues for the reels beat and the summon.

- [ ] **Step 4: Run the tests to see them pass**

  Run: `npx vitest run && npx tsc --noEmit`

  Expected: PASS.

- [ ] **Step 5: Commit**
  ```bash
  git add src/sfx.js src/cues.js tests/cues.test.ts
  git commit -m "Spin and summon sounds L-01 to L-12"
  ```

### Task 7: Shots, docs and the full check

**Files:**
- Modify: `tools/legion-test.mjs` (named shots), `README.md`, `GLOSSARY.md`

- [ ] **Step 1:** Add named shots at a DPR of 3 for 390×844 and 844×390:
  - a nudge before and after its slide
  - a near miss (framed, then greyed)
  - an R7 banner
  - an L1, an L2 and an L3 summon: framed, mid-flight and at the landing
  - the SPIN button idle and as STOP

  Use `tools/force-round.mjs` to find seeds or force strings, and write the shots under `shots/` (not committed).
- [ ] **Step 2:** In `GLOSSARY.md`, add **Line** (three of a symbol in a row, column or diagonal; a summon needs one)
  and **Nudge** (reel 3 stopping a cell off and sliding into a line), with no implementation detail. Update `README.md`
  in a few sentences: the spin, the summon, STOP, and the 20 s pace limit.
- [ ] **Step 3:** Run everything:
  `npx vitest run && npx tsc --noEmit && npm run build && source tools/env.sh && node tools/legion-test.mjs && node tools/admin-test.mjs && node tools/perf-check.mjs && node tools/e2e-test.mjs`.

  Expected: all PASS. Report the p90 again.
- [ ] **Step 4: Commit**
  ```bash
  git add tools/legion-test.mjs README.md GLOSSARY.md
  git commit -m "Spin and summon shots; README and glossary: the line, the nudge and STOP"
  ```
