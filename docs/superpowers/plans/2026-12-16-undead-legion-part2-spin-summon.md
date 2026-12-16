# Part 2: Spin and Summon Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Soldier wins need 3 in a line; reel 3 nudges into a line; every spin gets the spec's R1–R5 and R7, and a
normal summon becomes the R6 band of light from the reels to the battlefield.

**Architecture:**
- The server only changes how it lays out a board it has already decided (its own `reel` draw stream), plus a stricter
  board check.
- Everything else is presentation.
  - `src/playback.js` reads a board into a small pure description: the winning cells in counting order, the nudge and
    the near miss.
  - Beat lengths follow that description.
  - `src/scene.js` draws from it, as a pure function of (state, beat, t).
  - `src/cues.js` and `src/sfx.js` play L-01 to L-12.

**Tech Stack:** Plain JS + Canvas 2D (`src/`), TypeScript (`server/`), Vite 8, vitest, Playwright tools
(`source tools/env.sh`).

**Spec:** `docs/superpowers/specs/2026-12-14-undead-legion-fx-design.md` (decisions 2, 11, 12, 13; Part 2; Part 4's
"Spin", "Summon" and "Crystal Feature Spin" bullets). The effects spec is `.orca/drops/UndeadLegion_FX_spec_V7.2.txt`,
section 2 (R1–R7). Read both. Where this plan gives a value, it is the brisker-pace version of the spec's (decision 2).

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
- Such a board gets no nudge. All its copies light and count.

### Rendering
- Rendering stays pure: no `Math.random()` or wall clock in anything new. Seed effects with `rand`/`hash` from
  `src/fx.js`.
- Reduced motion turns off screen shake, white flashes and slow motion. The nudge, the counting, the dim, the letterbox
  and the light still play.
- **Shake is regional.** Spin events shake the cabinet only (the reels, the lever and the cabinet's frame); the
  landing shakes the battle window only.
- Banners stay inside the battle window. The light band is drawn outside the window's clip, so it crosses from the
  cabinet into the window in both portrait and landscape.

### Process and style
- Text is English, in `S` (`src/strings.js`).
- Code style: semicolons in `src/` and `tools/`; none in `server/` and `tests/`. Tests import plain JS modules with
  `// @ts-expect-error plain JS module without types` where the existing tests do.
- Pace: the existing test `pace: the 90th percentile of seeds 1–2000 at 1× is at most 15.5 s` keeps passing.
  - Today it measures 14,640 ms.
  - With this plan's timings the estimate is about 15,300 ms, which leaves Part 4 about 200 ms.
  - Report the measured value in Task 2's report.
- Never `git add -A`; stage exact paths. Never commit `shots/*.png`. Never push. Never kill a process you did not
  start (the owner's dev servers on ports 5174–5178 stay up).

### Timings at 1× (the brisker versions of R1–R7)

| Moment | Value |
|---|---|
| Lever | down 0–150 ms, back 150–350 ms (back curve, ~10 % overshoot) |
| Columns stop | 750 / 950 / 1150 ms, each overshooting 8 spec px down and settling over 160 ms (back curve) |
| Verdict | last stop + 120 ms |
| Empty spin (R3) | board dims 30 % from 1270 ms, back by 1400 ms; beat 1400 ms (unchanged) |
| Near miss (R4) | from stop 2 (950 ms): both crystals pulse ±7 % (period 500 ms) with a purple glow, a 50 % vignette, text `S.nearMiss`; column 3 runs at half speed and stops at 1850 ms; crystals go grey (35 %), text `S.soClose`, vignette clears by 2250 ms; beat 2250 ms |
| Nudge | column 3 stops one cell off at 1150 ms, holds, slides one cell into place over 1200–1300 ms (with the 8 px overshoot and settle); verdict 1400 ms |
| Soldier win, reels beat | ends at the verdict: 1270 ms, or 1400 ms with a nudge |
| Crystal win (R7), in the reels beat | count from the verdict (50 ms per cell, each pop 160 ms); then the crystals keep pulsing, text `S.featureTier(n)` in purple, cabinet shake S2, and 900 ms later the beat ends (enterFeature follows) |
| Summon (R6) count | the normal world's opening summon only; cell k (counting order) pops at k·50 ms (1 → 1.25 → 1 over 160 ms), type-colour glow, ring radius 10 → 60 spec px over 200 ms; label under the reels `S.countSoldier(type, k+1)`, then `S.soldierLevel(type, level)` |
| Summon (R6) orbs | cell k becomes an orb (radius 16, white core, type colour) at k·50 + 160 ms and reaches the reels' centre 150 ms later (ease-in); its cell shows empty from then until the beat ends |
| Summon (R6) merge | gather = (n−1)·50 + 310 ms (n = number of winning cells); one orb of radius 20 + level·10 with a ring |
| Summon (R6) level 3 | + 320 ms after the merge: window dimmed 55 %, letterbox bars 44 spec px; flight in slow motion ×0.5 for 600 real ms |
| Summon (R6) flight | 300 ms (level 3: as above), on an arc peaking 160 spec px above the straight line (clamped to the canvas), dropping type-colour trail sparks (`sparks()` from `src/fx.js`) |
| Summon (R6) landing | the soldier drops 140 spec px over 220 ms, fading in; ring radius 90 + level·30; 12 + level·8 particles (`burst()`); level 2+ a vertical pillar for 400 ms (silver level 2, gold level 3); the soldier flashes its type colour; window shake S1 / S2 / S3 by level; the beat ends 100 ms after the drop |
| Summon (R6) level 3 extras | white flash 25 %; banner `S.levelThreeBanner(type)` in gold for 900 ms; letterbox and dim clear 900 ms after landing |
| Shake | cabinet S1 at 150 ms (lever down), cabinet S1 × 0.5 at each column stop, cabinet S2 at R7's count end; window S1/S2/S3 at landing |

### Strings (exact)
- `nearMiss`: `One more crystal for Feature Spin…`
- `soClose`: `So close`
- `countSoldier(type, n)`: `${S.soldiers[type]} ×${n}`
- `countCrystal(n)`: `Crystal ×${n}`
- `soldierLevel(type, level)`: `${S.soldiers[type]} Lv${level}`
- `featureTier(n)`: `☠ ${S.feature} · Tier ${n}`
- `levelThreeBanner(type)`: `Lv3 ${S.soldiers[type]} · All nine!`

### Text over the soldier
R6's "Knight Lv3 · ATK 400" text over the soldier's head is **left out**. The owner's art decision is no level indicator
over soldiers; the count label under the reels says the level.

### Sounds (synthesised in `src/sfx.js`, one function each, `{ at, pitch }` options like the Part 1 sounds)

| ID | Function | Sound | When |
|---|---|---|---|
| L-01 | `leverPull` | short square click + falling square | 0 ms |
| L-02 | `reelDrone(sec)` | quiet low square hum through a 900 Hz lowpass | 150 ms to the verdict; `hush()` cuts it |
| L-03 | `reelStop({ col })` | C3 / E3 / G3 (130.81 / 164.81 / 196.00 Hz) + a lowpass noise thud | each stop |
| L-04 | `emptySpin` | low square puff, 0.15 s | the verdict of an empty spin |
| L-05 | `nearMissRiser` | square 150 → 600 Hz over 0.7 s + two 55 Hz heartbeat drums | stop 2 of a near miss |
| L-06 | `nearMissFail` | triangle D5 → G#4 (587.33 → 415.30 Hz) | the near miss's last stop |
| L-07 | `countTick({ k })` | short square, C5 × 2^(2k/12) | each counted cell |
| L-08 | `orbWhoosh` | noise swept 400 → 2000 Hz over 0.3 s | the first orb |
| L-09 | `orbFly` | sine 500 → 1400 Hz | the flight |
| L-10 | `summonLand({ level })` | square arpeggio of 2 / 3 / 4 notes by level + a low boom | the landing |
| L-11 | `levelThree` | 7-note rising arpeggio + a sawtooth chord, 1.2 s | a level 3 landing |
| L-12 | `crystalFeature` | 55 Hz for 1 s + three slightly detuned sawtooth notes in a dark chord | R7's count end |

The old `reels` sound and the old `summon` / `boostBig` sounds stop playing for the reels beat and the normal world's
opening summon. Feature Spin summons keep theirs.

## Review Focus

1. **A stored pre-Part-2 board with 3–5 of a soldier symbol and no line** replays from history without error. There is
   no nudge; all copies light, count and become orbs. Tested in Task 2 (`readBoard`) and Task 4 (a frame).
2. **The same round draws the same frames** at 1×, 2× and 4×, and at a `?beat` snapshot. The nudge's extra cell, the
   orbs and the sparks come from the cells and the beat only. Tested in Task 3 and Task 4: the same `draw(state, beat, t)`
   twice gives identical pixels.
3. **Skip or a lost tab mid-spin** cuts the L-02 drone. It is scheduled ahead, so it must go through `track()` like the
   other long sounds. Tested in Task 5 (the cue list) and in legion-test's existing Skip check.
4. **The count label and the light at 320×568 and 844×390** stay on the canvas, the label stays off the reels'
   symbols, and neither covers Spin, Skip or the lever. Tested in Task 4 (legion-test layout frames).
5. **A bought Feature Spin** (its board is laid out with crystals too) plays R7's count and then its entry, and never
   R4. Tested in Task 2 (`readBoard`) and Task 3 (a frame).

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

  Run: `npx vitest run tests/reels.test.ts tests/engine-feature.test.ts tests/engine.test.ts tests/simulate.test.ts`

  Expected: PASS. Then run the whole suite with `npx vitest run`; expected: PASS. Draw-sequence snapshots that include
  `reel` draws may move; update only those, and list them in the report.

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
  - `export const TL.spin` and `TL.summon`: the Global Constraints timings, named
    `TL.spin = { lever: [0, 150], back: [150, 350], stops: [750, 950, 1150], settle: 160, overshoot: 8, verdict: 120, dim: [1270, 1400], nudge: [1200, 1300], nearMiss: { stop3: 1850, gray: [1850, 2250] }, countStep: 50, pop: 160, featureHold: 900 }`
    and
    `TL.summon = { step: 50, pop: 160, toCentre: 150, l3Hold: 320, flight: 300, l3Flight: 600, l3Rate: 0.5, drop: 220, settle: 100, l3Banner: 900, l3Clear: 900 }`.
  - `export function readBoard(cells)`: for any value, returns
    `{ win: number | null, level: 0|1|2|3, tier: 0|1|2|3, order: number[], nudge: { dir: 'down'|'up', col: [number, number, number] } | null, nearMiss: boolean }`.
    - `win` is the symbol shown 3 or more times.
    - `level` and `tier` follow the counts, with no line check.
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
    - soldier win: 1270, or 1400 with a nudge
    - crystal win: 1270 + n·50 + 160 + 900
    - near miss: 2250
    - otherwise: 1400
  - **`annotate`** gives the normal world's opening summon (`world === 'normal'` and `queued` not true, with a reels event
    before it in the round) `from: number[]`, the reels' `readBoard(...).order`.
  - **`beatMs` for a summon** with `from` (n = `from.length`, L = `soldier.level`):
    - level 1 or 2: `(n−1)·50 + 310 + 300 + 220 + 100`
    - level 3: `(n−1)·50 + 310 + 320 + 600 + 220 + 900`
    - without `from` (Feature Spin, unannotated): 700, as today.
  - **`beatWarps`** for a level 3 summon with `from`: `[{ at: gather + 320, len: 600, rate: 0.5 }]`, where gather is
    `(n−1)·50 + 310`.

- [ ] **Step 1: Write the failing tests** in `tests/playback.test.ts`
  - `it('readBoard: a soldier win counts its line first, then the other copies row-major')`:
    `readBoard([0,1,0, 1,0,2, 0,4,5])` gives `win 0`, `level 1`, `order [2, 4, 6, 0]`, and a non-null nudge.
  - `it('readBoard: a stored board with no line still counts every copy, with no nudge')`:
    `readBoard([0,0,1, 1,4,0, 0,2,2])` gives `win 0`, `level 1`, `order [0, 1, 5, 6]`, `nudge null`.
  - `it('readBoard: a column line gives no nudge')`: `readBoard([0,1,2, 0,4,5, 0,1,2])` has `nudge null`.
  - `it('readBoard: the nudge column breaks every row and diagonal line')`:
    - `[1,1,1, 0,4,5, 2,0,4]` gives `nudge` `{ dir: 'down', col: [5, 4, 5] }`. That is `[c5, c8, x]`, and `x` is
      Tombstone because the board already shows two Skulls.
    - `[0,1,0, 1,0,2, 0,4,5]` gives `{ dir: 'down', col: [2, 5, 4] }`.
  - `it('readBoard: near miss only on a blank with one crystal in each of the first two columns')`:
    - true for `[3,3,0, 1,4,5, 2,0,1]`
    - false for `[3,0,3, 1,4,5, 2,0,1]` (second crystal in column 3)
    - false for any feature board
  - `it('readBoard: junk gives no win')`: for `null`, `[1,2]` and `[0,0,0,0,0,0,0,0,9]`.
  - `it('reels beat lengths')`:
    - a blank is 1400
    - the near-miss board above is 2250
    - the nudge board above is 1400
    - `[0,1,2, 0,4,5, 0,1,2]` is 1270
    - a 3-crystal board is 1270 + 150 + 160 + 900
  - `it('a normal summon gets its winning cells; a Feature Spin summon does not')`: use `round(seed)` for a seed that
    opens with a soldier, and a forced tier-1 Feature Spin opening.
  - `it('summon beat lengths and the level 3 slow motion')`:
    - level 1 with 3 cells: 100 + 310 + 300 + 220 + 100 = 1030
    - level 3 with 9 cells: `beatWarps` gives one segment at 400 + 310 + 320 with len 600 and rate 0.5
  - Keep the existing pace test unchanged.

- [ ] **Step 2: Run the tests to see them fail**

  Run: `npx vitest run tests/playback.test.ts`

  Expected: FAIL (`readBoard` is not exported).

- [ ] **Step 3: Implement** `readBoard`, the `TL` entries, `beatMs`, `beatWarps` and `annotate` as specified. Keep
  `BEAT_MS.reels` / `BEAT_MS.summon` as the fallbacks.

- [ ] **Step 4: Run the tests to see them pass, then measure the pace**
  - Run: `npx vitest run`

    Expected: PASS. The pace test holds.
  - Measure p90 with a scratch script (the pace test's loop, printing `ms[Math.floor(0.9 * 1999)]`). Report it.
  - If it is over 15,400 ms: set `TL.summon.step` and `TL.spin.countStep` to 40, then measure again. Report both
    values.

- [ ] **Step 5: Commit**
  ```bash
  git add src/playback.js tests/playback.test.ts
  git commit -m "Reading the board: winning cells in counting order, the nudge and the near miss; the spin and summon beats' lengths"
  ```

### Task 3: The reels beat (R1–R5, R7 and the nudge)

**Files:**
- Modify: `src/scene.js` (`drawReels`, `leverFx`, the cabinet's part of `draw`; a new pure `spinFx(beat, t, reduced)`
  beside `beatFx`)
- Modify: `src/strings.js` (`nearMiss`, `soClose`, `countCrystal`, `featureTier`)
- Modify: `tools/legion-test.mjs` (frames)
- Test: `tests/scene.test.ts` (`spinFx`)

**Interfaces:**
- Consumes: `readBoard`, `TL.spin`, `beatClock` from Task 2.
- Produces: `export function spinFx(beat, t, reduced)`, returning
  `{ shake, dim, vignette, slowCol3, pulse, gray }`:
  - `shake`: spec px of the cabinet's shake
  - `dim`: 0..1, the board's darkening
  - `vignette`: 0..1, the near miss's
  - `slowCol3`: column 3 at half speed in a near miss
  - `pulse`: the scale of the pulsing crystals, 1 ± 0.07
  - `gray`: the near miss's failed crystals

  Values follow `TL.spin`. Under `reduced`, `shake` is 0.

- [ ] **Step 1: Write the failing tests** in `tests/scene.test.ts`
  - `it('spinFx: the lever and each stop shake the cabinet; reduced motion does not')`: nonzero `shake` at 150 ms, 750
    and 950 ms; 0 under `reduced`.
  - `it('spinFx: an empty spin dims between 1270 and 1400 ms')`.
  - `it('spinFx: a near miss vignettes from 950 ms and greys its crystals from 1850 ms')`.
  - `it('spinFx: a crystal win shakes S2 at its count end')`.

- [ ] **Step 2: Run them to see them fail**

  Run: `npx vitest run tests/scene.test.ts`

  Expected: FAIL.

- [ ] **Step 3: Implement**
  - **The spinning columns:** stop at `TL.spin.stops`; symbols stretched 1.6× tall at 50 % alpha while spinning; each
    column overshoots `overshoot · L.s / L.rs` art px and settles over 160 ms.
  - **The nudge:** column 3 shows `nudge.col` from its stop until 1200 ms, then slides one cell (`'down'` moves the
    strip down, `'up'` moves it up) and lands with the overshoot.
  - **The win lighting:** cells light only from the verdict, from `readBoard(...).order` rather than from counts, so a
    stored no-line board lights all copies.
  - **The empty-spin dim** and **the near miss:** the pulse, the vignette over the cabinet and the window, the slow
    column 3, then grey crystals. The texts sit in the battle window's banner band.
  - **R7:** count the crystals (pop and ring, label `S.countCrystal(k)`), then `S.featureTier(tier)` in purple and the
    pulsing.
  - **The cabinet shake:** redraw the cabinet's rectangle (`layout().reels`) of the chrome canvas offset by the shake,
    with the reels and the lever drawn at the same offset. The battle window does not move.
  - **Strings:** add the four `S` strings exactly as in Global Constraints.
  - **legion-test frames:** draw with `__legion.draw` at 390×844, 320×568 and 844×390, and check the result by reading
    pixels as legion-test already does:
    - a nudge board at t just before 1200 ms: column 3's top cell is not the final cell 2
    - the same board at the beat's end: the final cells
    - the near miss at 1500 ms and at 2200 ms
    - an R7 board at its count end
    - the same frame drawn twice: pixel-identical
    - an empty spin at 1400 ms: no dim left

- [ ] **Step 4: Run the tests to see them pass**

  Run: `npx vitest run && npx tsc --noEmit && source tools/env.sh && node tools/legion-test.mjs`

  Expected: all PASS.

- [ ] **Step 5: Commit**
  ```bash
  git add src/scene.js src/strings.js tools/legion-test.mjs tests/scene.test.ts
  git commit -m "The spin: lever, columns stopping with an overshoot, the empty-spin dim, the crystal near miss, the nudge and the crystal count"
  ```

### Task 4: The summon's band of light (R5 count and R6)

**Files:**
- Modify: `src/scene.js` (the summon case for the normal world's opening summon with `from`; `beatFx` for the landing
  shake, the flash, the dim and the letterbox)
- Modify: `src/strings.js` (`countSoldier`, `soldierLevel`, `levelThreeBanner`)
- Modify: `tools/legion-test.mjs` (frames and layout checks)
- Test: `tests/scene.test.ts` (`beatFx` for a summon; a pure `orbPath(from, to, u)` if you add one)

**Interfaces:**
- Consumes: `TL.summon`, the summon's `from`, `beatWarps`/`beatClock` from Task 2; `layout().reels` and
  `layout().window`.
- Produces: `beatFx` for a summon with `from`:
  - `shake` S1 / S2 / S3 by level from the landing
  - `flashSoldier` in the type colour (`GLOW`) at the landing
  - level 3 only:
    - a white flash of 25 % (a new field `flashWhite`, or the existing whole-window flash if there is one)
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
  - **The count:** the label `S.countSoldier(type, k+1)` and then `S.soldierLevel(type, level)`, in the type colour,
    bumping on each count. It sits under the reels (on the cabinet's ledge, centred on the columns), clamped inside the
    canvas.
  - **The orbs:** they leave their cells, which show empty until the beat ends. They merge at the reels' centre, then
    the merged orb arcs to the soldier's stand (`standAt(0)` / `first`) with trail sparks.
  - **Draw order:** all of this is drawn after `drawReels`, outside the window's clip, so it crosses the window's edge.
  - **The landing** (in the window, under its clip): the drop and fade-in, the ring, the burst, the pillar (level 2+)
    and the flash.
  - **Level 3:** the slow motion through `beatWarps`, the letterbox bars inside the window, the dim and the banner
    `S.levelThreeBanner(type)` in the banner band.
  - **No text over the soldier's head.**
  - **legion-test frames** at 390×844, 320×568 and 844×390:
    - mid-flight: light pixels both inside and outside the window's rectangle
    - the count label's box inside the canvas, off the reels' symbol cells, and off Spin, Skip and the lever (reuse the
      existing overlap helpers)
    - a level 3 landing: letterbox rows dark at the window's top and bottom
    - a stored no-line board (`[0,0,1, 1,4,0, 0,2,2]` with an Infantry level 1 summon whose `from` is
      `[0, 1, 5, 6]`): four orbs leave
    - the same frame twice: pixel-identical

- [ ] **Step 4: Run the tests to see them pass**

  Run: `npx vitest run && npx tsc --noEmit && source tools/env.sh && node tools/legion-test.mjs && node tools/perf-check.mjs`

  Expected: all PASS; perf median within its budget.

- [ ] **Step 5: Commit**
  ```bash
  git add src/scene.js src/strings.js tools/legion-test.mjs tests/scene.test.ts
  git commit -m "The summon: winning cells count up, turn to light, fly to the battlefield and become the soldier"
  ```

### Task 5: The sounds L-01 to L-12

**Files:**
- Modify: `src/sfx.js`
- Modify: `src/cues.js`
- Test: `tests/cues.test.ts`

**Interfaces:**
- Consumes: `readBoard`, `TL.spin` and `TL.summon` (Task 2); a summon's `from`.
- Produces: the twelve `sfx.js` exports named in Global Constraints' sound table, each taking
  `{ at, pitch, ...extra }`. `reelDrone` is registered with `track()`, so `hush()` stops it.

- [ ] **Step 1: Write the failing tests** in `tests/cues.test.ts`
  - `it('a reels beat: lever, drone, three stops in rising pitch, then the verdict sound')`:
    - an empty spin gives the `sfx` names `leverPull`, `reelDrone`, `reelStop`×3 (`col` 0, 1, 2) and `emptySpin`, at
      0, 150, 750, 950, 1150 and 1270 ms (÷ 1000 ÷ speed)
    - a near miss adds `nearMissRiser` at 950 and `nearMissFail` at 1850
    - a soldier win has no `emptySpin`
    - a crystal win adds `countTick` × n and `crystalFeature`
  - `it('a normal summon: count ticks, whoosh, flight, landing; level 3 adds levelThree')`: one `countTick` per cell
    with `k` 0…n−1; no old `summon`.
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

### Task 6: Shots, docs and the full check

**Files:**
- Modify: `tools/legion-test.mjs` (named shots), `README.md`, `GLOSSARY.md`

- [ ] **Step 1:** Add named shots at a DPR of 3 for 390×844 and 844×390:
  - a nudge before and after its slide
  - a near miss (pulsing, then greyed)
  - an R7 count
  - an L1, an L2 and an L3 summon mid-flight and at the landing

  Use `tools/force-round.mjs` to find seeds or force strings, and write the shots under `shots/` (not committed).
- [ ] **Step 2:** In `GLOSSARY.md`, add **Line** (three of a symbol in a row, column or diagonal; a summon needs one)
  and **Nudge** (reel 3 stopping a cell off and sliding into a line), with no implementation detail. Update `README.md`'s
  description of the spin and the summon in a few sentences.
- [ ] **Step 3:** Run everything:
  `npx vitest run && npx tsc --noEmit && npm run build && source tools/env.sh && node tools/legion-test.mjs && node tools/admin-test.mjs && node tools/perf-check.mjs && node tools/e2e-test.mjs`.

  Expected: all PASS. Report the p90 again.
- [ ] **Step 4: Commit**
  ```bash
  git add tools/legion-test.mjs README.md GLOSSARY.md
  git commit -m "Spin and summon shots; README and glossary: the line and the nudge"
  ```
