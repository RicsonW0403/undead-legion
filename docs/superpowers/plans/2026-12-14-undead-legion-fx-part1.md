# Undead Legion FX Part 1 (hit feel, health bars, chest drop) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every hit, counter, crit and kill in the battle window lands with the six layers of video 1 at the V7.2 spec's
values, every fighter has a readable health bar with a white "just lost" trail (and a green preview on a heal), and every
chest bursts out of the dead monster in its colour and lands in the lane before its existing opening plays.

**Architecture:** `src/scene.js` stays a pure function of (state, beat, t). A new pure module `src/fx.js` holds the seeded
effect math (bursts, sparks, shake curves, time warps, bar trails, squash). `src/playback.js` gets the spec's timelines
(`TL`), longer `BEAT_MS`, `beatWarps` / `beatClock` (hit-stop and slow motion as warps of a beat's local ms), and carries
in the playback state the little that outlives a beat (the Lord's bar trail, the killing blow's number, the soldier's
max HP). A new pure module `src/cues.js` turns a beat into timed, pitched sound cues; `src/sfx.js` gets one function per L-xx.

**Tech Stack:** plain JS (ES modules) + Canvas 2D, Web Audio, vitest, Playwright (`tools/legion-test.mjs`), Vite.

**Spec:** `docs/superpowers/specs/2026-12-14-undead-legion-fx-design.md` (the design: authority for decisions; Part 1,
decisions 2, 5, 6, 8, 9). Values come from `.orca/drops/UndeadLegion_FX_spec_V7.2.txt` sections 3 (B1–B9), 6 (K4–K6),
8 (FX), 9 (L-xx), 10 (S1–S4, hit-stop, slow motion). Look: `.orca/drops/video-hitfeel-frames.png`, `video-hpbar-frames.png`.

**Out of scope (later parts):** the chest reveal of decision 10 (C1's shake / open / reel / result, 4.3, 4.4 apart from
the drop sounds L-40 / L-41, C2, the speed modes for chests): the opening stays as today. Part 2: sprites, reel symbols,
fighter sizes (decision 7). Part 3: R1–R7, F1–F3, F6–F10, K1–K3, K7–K10 (the Lord's 250 ms hit-stop, its fall, the
560×22 Boss bar at the top), the win counter's 1.25× bump, atmosphere, L-01–L-12, L-42–L-60.

## Global Constraints

- Rendering stays a pure function of (state, beat, t), as `src/scene.js` is today: particles, sparks, debris and trails are seeded (the existing `hash()` style) from the beat and its index, never from `Math.random()` or wall-clock state.
- An effect that outlives its beat carries what it needs in the playback state (here: `apply()` in `src/playback.js`), and still draws the same at any speed; `?beat`, `__legion.show(n, t)` and `skip()` draw from `stateAt()` alone.
- Hit-stop and slow motion are time warps inside a beat (the beat's local t is remapped), not a global clock pause, so beat lengths stay the sum of their parts and the speeds still divide them.
- prefers-reduced-motion keeps its rule: no screen shake, white flashes, hit-stop or slow motion; everything else plays. (As today, the FX-09 body flashes all count as flashes.)
- Shake is regional: the battle window only, for battle events (spec 10); the cabinet and the stats bar never shake in Part 1.
- Banners stay inside the battle window and off the reels (spec 10), using the layout's existing `bannerBand`.
- Sounds are synthesised Web Audio in `src/sfx.js`, one function per L-xx (per chest kind for L-40 / L-41), honouring mute and the first-tap unlock.
- Keep English and our layouts: every new word is in `S` (`src/strings.js`); from the spec take colours, sizes, timings, effects and sounds, not its 1280×720 screen.
- Spec px → device px: `L.sp = L.laneW / 800` (the spec's battlefield is 800 px wide). Spec font px → device px: `specFont(px) = Math.round(L.font * px / 18.5)` (spec 24 px = today's damage number, `L.font × 1.3`). Screen shake alone: device px = `round(px × 0.4 × L.s)` (S2's 5 px = today's crit shake of 2 art px; by `L.sp` S1 would be under 1 CSS px).
- Code style: semicolons in `src/`, none in `tests/` and `server/`. New `tests/*.test.ts` import JS modules under `// @ts-expect-error plain JS module without types`.
- No change to the engine, the odds, the RTP, the server or the API; the admin page and the paytable are unchanged.
- All suites keep passing: `npx vitest run`, `npx tsc --noEmit`, `source tools/env.sh && node tools/legion-test.mjs <base>`, `npm run build` then `node tools/e2e-test.mjs`, `node tools/admin-test.mjs <base>`, `node tools/perf-check.mjs <base>` (median frame ≤ 33 ms).
- Browser tools: start your own dev server (`npx vite --port 5181 --strictPort &`, note its PID) and pass `http://localhost:5181`; stop it with `kill <PID>`. Never `pkill` / `killall`; ports 5174–5178 are the user's.
- Commits: on master, one per task; every message ends with the two lines `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` and `Claude-Session: https://claude.ai/code/session_01JC6A2yEGDDX67bU3SutWNn`. Stage exact paths (never `git add -A`, `-a` or `.`); never commit `shots/*.png`; never amend; never push.

## Review Focus

1. **Manual Battle holds a `bossHit` at t = 0 for up to 8 s.** The held frame must show the Lord's bar settled (no white sliver frozen mid-drain), no shake and no particles. (Test in Task 2: the trail is gone after `bossHit` + `bossCounter`; Task 3: the held frame draws no trail segment.)
2. **Reduced motion with sound on.** With no hit-stop the picture must still reach contact at the same real ms the impact sound plays. (Task 2: `beatClock` contact identical with and without reduced motion; Task 7: cues do not depend on reduced motion.)
3. **A replay at any speed, `?beat`, `show(n, t)` and Skip draw the same frame.** Two fresh scenes rendering the same (state, beat, t) record identical calls, and `Math.random` is never called while rendering. (Task 4, over every beat of real scripts, so it covers Tasks 5–6 too.)
4. **320×568 with long label lines.** "Heavy Armour L3 · ATK 12960" beside "Skeleton Soldier-5 · 12.34×" must not overlap or leave the window. (Task 3.)
5. **Bars at their edges.** A heal past the soldier's starting HP, a counter that leaves `soldierHp` negative, and an overkill must keep the fill within the bar and the trail between fill and the old value. (Task 3.)

---

### Task 1: The seeded effects helper

**Files:**
- Create: `src/fx.js`
- Modify: `src/scene.js:84-89` (delete the local `hash`, import it from `./fx.js`)
- Test: `tests/fx.test.ts`

**Interfaces:**
- Produces (all pure, no DOM; spec px, y down, ms):
  - `hash(n: number): number` (moved verbatim from scene.js), `rand(seed: number, k: number): number` = `hash(seed * 7919 + k)`
  - `SHAKE = { S1: { px: 2, deg: 0, ms: 80 }, S2: { px: 5, deg: 0.3, ms: 150 }, S3: { px: 10, deg: 1.5, ms: 250 }, S4: { px: 16, deg: 2, ms: 400 }, land: { px: 4, deg: 0, ms: 120 } }`
  - `shakeAmp(level, ms): { px, deg }`: `level × (1 − ms/level.ms)²` inside `[0, level.ms)`, else zeros
  - `warp(ms, segs: { at, len, rate }[]): number`: real beat ms → animation ms; during a segment time runs at `rate` (0 = frozen)
  - `burst(seed, n, ms, o): { x, y, size, alpha, rot }[]` (always n items; `alpha` 0 before start / after life). `o = { angle: [deg, deg] (0 right, −90 up), speed: [px/s, px/s], gravity = 0 (px/s²), floor = Infinity (px below origin where a particle stops dead: x, y, rot frozen), life: [ms, ms], size: [px, px], spin = 0 (deg/s), stagger = 0 (ms spread of starts), fade = true }`; particle k draws its randoms from `rand(seed, 8k + j)`
  - `sparks(path: (ms) => { x, y }, ms, { every = 20, life = 300, seed = 0, jitter = 0 }): { x, y, k }[]`: one spark per `every` ms of `path`'s past, alive for `life`, `k = 1 − age/life` (scale and alpha)
  - `trailValue(from, to, ms, { hold, drain }): number`: `from` until `hold`, then ease-in-out to `to` by `hold + drain`
  - `knock(ms, len = 180): { push, sx, sy }`: push 0→1 by 30 % of len, back with a small overshoot, rest (0, 1, 1) from `len`; at the peak `sx = 0.88`, `sy = 1.08`
  - `land(ms, len = 120, amount = 0.12): { sx, sy }`: `(1 + amount, 1 − amount)` at 0, eased back to (1, 1) by `len`

- [ ] **Step 1: Write the failing tests** (`tests/fx.test.ts`)

```ts
it('warp freezes for a hit-stop and halves for slow motion; no segments is the identity', () => {
  const stop = [{ at: 300, len: 80, rate: 0 }]
  expect([0, 300, 340, 380, 530].map((m) => warp(m, stop))).toEqual([0, 300, 300, 300, 450])
  const slow = [{ at: 0, len: 400, rate: 0.5 }]
  expect([0, 200, 400, 1400].map((m) => warp(m, slow))).toEqual([0, 100, 200, 1200])
  expect(warp(123, [])).toBe(123)
})
it('shakeAmp: S1 2 px for 80 ms, S2 5 px and 0.3° for 150 ms, decaying, zero outside', () => {
  expect(shakeAmp(SHAKE.S1, 0)).toEqual({ px: 2, deg: 0 })
  expect(shakeAmp(SHAKE.S1, 40).px).toBeCloseTo(0.5)
  expect(shakeAmp(SHAKE.S1, 80)).toEqual({ px: 0, deg: 0 })
  expect(shakeAmp(SHAKE.S2, 0)).toEqual({ px: 5, deg: 0.3 })
  expect(shakeAmp(SHAKE.S2, -1)).toEqual({ px: 0, deg: 0 })
})
it('burst is deterministic, seeded, n long, and stops on its floor', () => {
  const o = { angle: [-160, -20], speed: [200, 400], gravity: 1200, floor: 30, life: [5000, 5000], size: [3, 6], spin: 360 }
  expect(burst(7, 14, 300, o)).toEqual(burst(7, 14, 300, o))
  expect(burst(8, 14, 300, o)).not.toEqual(burst(7, 14, 300, o))
  expect(burst(7, 14, 300, o)).toHaveLength(14)
  expect(burst(7, 14, 4000, o).every((p: any) => p.y === 30)).toBe(true)
  expect(burst(7, 14, 4000, o)).toEqual(burst(7, 14, 4900, o)) // settled: nothing moves
})
it('sparks: one per 20 ms of flight, each fading over 300 ms', () => {
  const path = (ms: number) => ({ x: ms, y: 0 })
  const s = sparks(path, 400, { every: 20, life: 300 })
  expect(s.length).toBe(15)
  expect(Math.min(...s.map((p: any) => p.k))).toBeGreaterThan(0)
  expect(s.find((p: any) => p.x === 200)!.k).toBeCloseTo(1 - 200 / 300)
})
it('trailValue holds, then drains to the new value', () => {
  const T = { hold: 150, drain: 300 }
  expect([0, 150, 450, 900].map((m) => trailValue(100, 40, m, T))).toEqual([100, 100, 40, 40])
  const mid = trailValue(100, 40, 300, T)
  expect(mid).toBeGreaterThan(40); expect(mid).toBeLessThan(100)
})
it('knock and land: squash at the peak, rest after', () => {
  expect(knock(0)).toEqual({ push: 0, sx: 1, sy: 1 })
  expect(knock(54)).toEqual({ push: 1, sx: 0.88, sy: 1.08 })
  expect(knock(180)).toEqual({ push: 0, sx: 1, sy: 1 })
  expect(land(0)).toEqual({ sx: 1.12, sy: 0.88 })
  expect(land(120)).toEqual({ sx: 1, sy: 1 })
})
it('never calls Math.random', () => {
  const spy = vi.spyOn(Math, 'random').mockImplementation(() => { throw new Error('Math.random') })
  burst(1, 30, 500, { angle: [0, 360], speed: [10, 20], life: [900, 900], size: [1, 2] })
  sparks((m: number) => ({ x: m, y: 0 }), 500, { jitter: 4, seed: 3 })
  spy.mockRestore()
})
```

- [ ] **Step 2: Run to verify they fail**
Run: `npx vitest run tests/fx.test.ts` · Expected: FAIL (cannot find `../src/fx.js`)

- [ ] **Step 3: Implement `src/fx.js` with the signatures above; import `hash` in scene.js from it**

- [ ] **Step 4: Run tests**
Run: `npx vitest run && npx tsc --noEmit` · Expected: PASS (scene tests unchanged: same `hash`)

- [ ] **Step 5: Commit** `git add src/fx.js src/scene.js tests/fx.test.ts` · message `Effects helper: seeded bursts, sparks, shake curves, time warps and bar trails`

---

### Task 2: Beat timing at the spec's 1× and the state that outlives a beat

**Files:**
- Modify: `src/playback.js` (`TL`, `TRAIL`, `BEAT_MS`, `beatMs`, new `beatWarps`, `beatClock`, `apply`, `initialState`)
- Modify: `src/scene.js` `normalize()` (pass `bossTrail`)
- Modify: `tools/legion-test.mjs:89` (`setDefaultTimeout(30_000)`), `tools/perf-check.mjs:64,69` (timeouts 120 000), `tools/e2e-test.mjs:192` (`waitEnded` 60 000)
- Test: `tests/playback.test.ts`, `tests/player.test.ts`

**Interfaces:**
- Consumes: `warp`, `trailValue` (Task 1)
- Produces (`src/playback.js`):
  - `TL = { hit: { windup: 120, contact: 300, stop: 40, critStop: 80, back: [480, 740], toKill: 150 }, counter: { windup: 200, contact: 360, stop: 40, back: [560, 810] }, kill: { fade: [100, 450], souls: 150, reward: 250, coins: 700, roll: [1080, 1580], soldierBack: [30, 290] }, rise: { up: 400, ripple: 500, labels: [400, 550] }, drop: { burst: 80, land: 480, end: 700, heal: 1000 }, fall: { slow: 400, rate: 0.5, tip: 500, fade: [500, 1100], gray: [900, 1400] } }` (1× ms; `drop.heal` is when a heal beat's HP changes; `kill`, `rise`, `drop`, `fall` are animation ms)
  - `TRAIL = { fighter: { hold: 150, drain: 300 }, boss: { hold: 250, drain: 1000 }, gain: { hold: 150, drain: 250 } }`
  - `beatWarps(ev): { at, len, rate }[]`: hit / bossHit `[{ at: 300, len: crit ? 80 : 40, rate: 0 }]`; counter / bossCounter `[{ at: 360, len: 40, rate: 0 }]`; fall `[{ at: 0, len: 400, rate: 0.5 }]`; else `[]`
  - `beatClock(ev, t, reduced): { ms, anim }`: `ms = t × beatMs(ev)`, `anim = reduced ? ms : warp(ms, beatWarps(ev))`
  - State: `initialState().bossTrail = null`; `bossTrail: { from: number, age: number } | null` (age in 1× ms since contact, as of the end of the last applied beat); `soldier.maxHp` and queue entries' `maxHp`; `monster.config`; `monster.struck: { dmg, crit, from }` between a killing `hit` and its `kill` (`from`: the HP before that hit, for the trail)

**Beat lengths (1×), from the spec's timelines:**

| beat | arithmetic | ms (was) |
|---|---|---|
| `hit` (monster lives) | B2 return ends 740 + 40 normal hit-stop | 780 (380) |
| `hit` killing, not crit | contact 300 + stop 40 + B3's 150 to the kill (the soldier walks back in the kill beat) | 490 |
| `hit` crit (always a kill) | 300 + crit stop 80 + 150 | 530 |
| `counter`, `bossCounter` | B4 / K6 return ends 810 + 40 | 850 (380 / 420) |
| `bossHit` | B2 740 + 40, crit + 80 (K7's fall is Part 3, so the full return stays in this beat) | 780 / 820 (420) |
| `kill` | B5: coins land 1080, total rolls 0.5 s → 1580, + 20 | 1600 (550) |
| `monster` | B1 rise 400, ripple 500, labels 400–550; holds a stage banner (B8) 0.7 s | 700 (500) |
| `heal` / `gold` / `featureChest` | drop 700 + the opening as today 700 / 800 / 900 | 1400 / 1500 / 1600 |
| `fall` | B9 tip 0–500 + fade 500–1100 = 1100 anim; ×0.5 for 400 ms adds 200; desaturation back 900–1400 | 1400 (700) |

The fighter trail (150 + 300 = 450 ms) ends inside the beat it starts in (hit: 780 − 300 = 480; counter: 850 − 360 = 490), except
on a killing hit (490 / 530: 190 / 230 ms left), whose trail the kill beat continues from `monster.struck.from`. The Lord's trail
(250 + 1000 = 1250 ms, "within 1.5 s" per K4 / FX-16) is carried in `bossTrail`; after `bossHit` (480 left) + `bossCounter` (850) it
has drained (1330 ≥ 1250), so a Strike-held `bossHit` frame shows none (Review Focus 1). A full 1500 ms would leave a sliver
frozen on that held frame.

- [ ] **Step 1: Write the failing tests** (`tests/playback.test.ts`)

```ts
it('beat lengths follow the spec at 1×', () => {
  expect(BEAT_MS).toMatchObject({ monster: 700, hit: 780, counter: 850, kill: 1600, heal: 1400, gold: 1500, featureChest: 1600,
    fall: 1400, bossHit: 780, bossCounter: 850 })
  expect(beatMs({ e: 'hit', dmg: 9, crit: false, monsterHp: 0 })).toBe(490)
  expect(beatMs({ e: 'hit', dmg: 9, crit: true, monsterHp: 0 })).toBe(530)
  expect(beatMs({ e: 'hit', dmg: 9, crit: false, monsterHp: 5 })).toBe(780)
  expect(beatMs({ e: 'bossHit', dmg: 9, crit: true, bossHp: 5 })).toBe(820)
})
it('beatClock: a crit freezes 300–380; reduced motion runs straight through; contact is at 300 either way', () => {
  const crit = { e: 'hit', dmg: 50, crit: true, monsterHp: 0 }
  // ms / beatMs round trips are not exact in floating point: sample inside a segment, or use toBeCloseTo
  const c = beatClock(crit, 340 / 530, false)
  expect(c.ms).toBeCloseTo(340); expect(c.anim).toBe(300)
  expect(beatClock(crit, 400 / 530, false).anim).toBeCloseTo(320)
  expect(beatClock(crit, 340 / 530, true).anim).toBeCloseTo(340)
  for (const reduced of [false, true]) expect(beatClock(crit, 300 / 530, reduced).anim).toBeCloseTo(300)
  expect(beatClock({ e: 'fall', soldier: 1 }, 200 / 1400, false).anim).toBeCloseTo(100)
})
it('the Lord\'s trail: set at bossHit, aged by later beats, merged by a second hit, gone after a counter', () => {
  let s = { ...initialState(), soldier: sold(1), boss: { hp: 26_090, maxHp: 26_090, counter: 600 } }
  s = apply(s, { e: 'bossHit', dmg: 1_000, crit: false, bossHp: 25_090 })
  expect(s.bossTrail).toEqual({ from: 26_090, age: 480 })
  const top = trailValue(26_090, 25_090, 480 + 300, TRAIL.boss)
  const s2 = apply(s, { e: 'bossHit', dmg: 1_000, crit: false, bossHp: 24_090 })
  expect(s2.bossTrail).toEqual({ from: top, age: 480 })
  expect(apply(s, { e: 'bossCounter', dmg: 600, soldierHp: 10 }).bossTrail).toBeNull()
  for (const e of [{ e: 'boss', tier: 1, hp: 4_320, counter: 300 }, { e: 'exitFeature' }]) expect(apply(s, e).bossTrail).toBeNull()
})
it('soldier.maxHp: its HP when it enters, raised by a heal past it, kept by a counter', () => {
  let s = apply(initialState(), { e: 'summon', world: 'normal', soldier: sold(1, 180), queued: false })
  expect(s.soldier.maxHp).toBe(180)
  s = apply(s, { e: 'counter', dmg: 50, soldierHp: 130 }); expect(s.soldier.maxHp).toBe(180)
  s = apply(s, { e: 'heal', amount: 400, soldierHp: 530 }); expect(s.soldier.maxHp).toBe(530)
})
it('monster keeps its config; a killing hit leaves { dmg, crit } on it for the kill beat', () => {
  let s = apply(initialState(), { e: 'monster', world: 'normal', stage: 1, tier: 2, config: 7, hp: 50, pay: 1_000, protected: false })
  expect(s.monster.config).toBe(7)
  expect(apply(s, { e: 'hit', dmg: 20, crit: false, monsterHp: 30 }).monster.struck).toBeUndefined()
  expect(apply(s, { e: 'hit', dmg: 50, crit: true, monsterHp: 0 }).monster.struck).toEqual({ dmg: 50, crit: true, from: 50 })
})
```

Change the existing assertion in `every new event has its beat length` to `bossHit: 780, bossCounter: 850` (the others stay).
`beatMs({ e: 'hit' })` (no `monsterHp`) stays `BEAT_MS.hit`. Import `TRAIL`, `beatClock` and `trailValue` (from `../src/fx.js`).

- [ ] **Step 2: Run to verify they fail**
Run: `npx vitest run tests/playback.test.ts` · Expected: FAIL (old lengths; `beatClock` not exported)

- [ ] **Step 3: Implement in `src/playback.js`.** `BEAT_MS` takes the table's values. `beatMs` adds: `hit` with `monsterHp === 0` → `TL.hit.contact + (crit ? critStop : stop) + toKill`; `bossHit` crit → +40. `apply` = the per-event fold, then ages: an existing `bossTrail` (not the one this event created) gets `age += beatMs(ev)` and becomes `null` once `age ≥ hold + drain`; `boss`, `bossFall`, `enterFeature`, `exitFeature` clear it. `bossHit` sets `{ from: max(oldHp, current trail top at this contact), age: beatMs(ev) − 300 }`. `summon`, `revive` set `maxHp` to the soldier's `hp`; `heal` raises it. `monster` keeps `config: ev.config`. Add `bossTrail: isObj(s.bossTrail) ? s.bossTrail : null` to scene.js `normalize()`.

- [ ] **Step 4: Run all unit tests and the type check**
Run: `npx vitest run && npx tsc --noEmit` · Expected: PASS. A `tests/player.test.ts` failure that only reflects a longer beat is fixed by deriving its numbers from `beatMs` / `BEAT_MS`, never by hard-coding new ones.

- [ ] **Step 5: Raise the browser tools' waits** (rounds are ~1.8× longer at 1×: seeds 1–2000 p90 12.1 s → 20.9 s; the `long` round 123 s → 224 s): the three timeouts listed under Files.

- [ ] **Step 6: Commit** `git add src/playback.js src/scene.js tests/playback.test.ts tests/player.test.ts tools/legion-test.mjs tools/perf-check.mjs tools/e2e-test.mjs` · message `Playback: the spec's beat lengths at 1×, hit-stop and slow motion as warps, the Lord's bar trail in the state`

---

### Task 3: Health bars and labels

**Files:**
- Modify: `src/scene.js` (`computeLayout`: `L.sp`, `L.labelsBelow`; `drawSoldierLabels`, `drawMonsterLabels`, `drawLordLabels`, `drawQueueCount`; a new `drawBar`)
- Modify: `src/strings.js` (`soldierLine`, `monsterLine`)
- Test: `tests/scene.test.ts`

**Interfaces:**
- Consumes: `trailValue` (Task 1); `TRAIL`, `TL`, `beatClock`, `state.bossTrail`, `soldier.maxHp`, `monster.config` (Task 2)
- Produces:
  - `L.sp` (device px per spec px) and `L.labelsBelow` (boolean) on `computeLayout`'s result; `specFont(px)` inside `createScene`
  - `S.soldierLine(type, level, atk?)` → `"Infantry L1 · ATK 60"`, `"Infantry L1"` without `atk`; `S.monsterLine(tier, config, pay)` → `"Rotting Corpse-1 · 1.01×"` (`-n` = `config % 5 + 1`, left out when `config` is not an integer; pay by `mult`)
  - `drawBar(cx, y, { hp, max, color, trail?, gain? })` in `createScene`; `drawSoldier` / `drawMonster` take `{ hp, trail, gain }` (`trail`, `gain`: the value the white / pale segment reaches)
  - Test helpers in `tests/scene.test.ts` (Tasks 4–6 reuse them): `fakeContext` also records property writes as `['=' + key, [value]]`; `textAt(calls, str): { x, y } | undefined`; `callsAt(state, beat, ms, opts = {}, w = 390, h = 673): Call[]` (one render at `t = ms / beatMs(beat)`, `lineRoom` 40); `textsAt(...same): string[]`; `bars(calls, color): number[]` (widths of the `fillRect`s drawn in `color` whose height is the bar's); `barW(hp, max, L): number`
  - New colours are written in `src/` exactly as this plan writes them (upper-case hex), so tests can match `fillStyle`

**Look (decisions 5, 8; spec 1 血条; video 2):** a bar `round(120·sp)` × `max(3, round(10·sp))`, a 1 px `#06040a` frame, empty
`#2a1830`, fill soldier `#4CFF7A` / monster `#C07BFF`, the Lord's fill `#8A3FD1`; the white trail `#FFFFFF` (α .9) from the
fill to the trail value; a heal's gain in pale green `#B8FFC8` from the fill to the new HP, the fill growing into it
(`TRAIL.gain`). Under the bar the HP number (`L.font`, `#efe6d2`, no icon), then the type line (`round(L.font·0.8)`,
`#b8b0c8`). The level pips go (the type line carries the level); a soldier out of its coffin (`pipsOnly`, now `typeOnly`)
shows its type line without ATK and no bar.

**Placement:** `L.labelsBelow` when the room under the platforms (`L.laneBottom − (L.py + PLATFORM_H·s)`) holds bar + number
line + type line + 3 gaps; then the block hangs from just under the platform. Otherwise it stands over the head in the
room the layout already keeps (`labelsH`), mirrored: type line on top, number, bar just over the head. On today's canvases:
390×844 below; 320×568 and 844×390 above. The soldier's block stays in the lane's left half, the monster's in the right
(centres clamped), and the type lines share one size, shrunk (to no less than `9·dpr`) until both fit their halves. With
labels below, the queue's "+n" moves over the head of the last shown queued soldier. Damage numbers rise from over the
head, or over the labels when they are above. The Lord keeps its labels beside it (only its fill colour and the trail change).

**Values over a beat:** monster bar on `hit` and soldier bar on `counter` / `bossCounter` drop at contact (anim ≥ contact)
with the trail `trailValue(old, new, ms − contact, TRAIL.fighter)` (a killing hit's goes on in the kill beat: `from` = `struck.from`, age = `beatMs(hit) − 300 + ms`, as the labels fade); the Lord's on `bossHit` likewise with `TRAIL.boss`, and
in any later beat from `st.bossTrail` (`trailValue(from, boss.hp, age + ms, TRAIL.boss)`); the soldier's on `heal` jumps to
the gain at `TL.drop.heal` and fills over `TRAIL.gain`. Max: monster `maxHp`, soldier `max(maxHp ?? hp, hp shown)`; values clamp to `[0, max]`.

- [ ] **Step 1: Write the failing tests** (`tests/scene.test.ts`). Extend `fakeContext` so property writes are recorded too (`calls.push(['=' + key, [value]])` in its `set` trap); add a `bars(calls, color)` helper returning the `fillRect` widths drawn while `fillStyle` was `color`.

```ts
it('labels: the bar, the HP number and the type line, below the feet at 390x844, over the head at 320x568', () => {
  const st = { ...initialState(), soldier: { id: 1, type: 0, level: 1, hp: 180, atk: 60, maxHp: 180 },
    monster: { tier: 2, config: 5, hp: 530, maxHp: 530, pay: 10_100 } }
  for (const [w, h, below] of [[390, 673, true], [320, 397, false]] as const) {
    const calls: Call[] = []
    createScene(fakeCanvas(w, h, calls), { reducedMotion: false, lineRoom: 40 }).render(st)
    const L = computeLayout(w, h, 1, 40)
    expect(L.labelsBelow).toBe(below)
    const at = (str: string) => textAt(calls, str)
    for (const str of ['Infantry L1 · ATK 60', 'Rotting Corpse-1 · 1.01×', '180', '530']) expect(at(str), str).toBeTruthy()
    expect(at('180')!.y > L.py, `${w}`).toBe(below)
  }
})
it('320x568: the longest soldier and monster lines stay apart and inside the window', () => {
  // a context whose measureText follows the font size (0.6 em a letter)
  ... render { type: 1, level: 3, atk: 12_960 } beside { tier: 1, config: 4, pay: 123_400 } on fakeCanvas(320, 397)
  expect(right(soldierLine)).toBeLessThan(left(monsterLine))
  expect(left(soldierLine)).toBeGreaterThanOrEqual(L.laneX); expect(right(monsterLine)).toBeLessThanOrEqual(L.laneX + L.laneW)
})
it('a hit drops the monster bar at contact and leaves a white trail that is gone 450 ms later', () => {
  // state: monster hp 100 / max 100; beat { e: 'hit', dmg: 40, crit: false, monsterHp: 60 }, t from beatClock ms
  // sampled at 560: the trail is draining (held to 450) and Task 4's white slash and glow are over
  expect(bars(callsAt(st, hit, 560), '#C07BFF')).toContain(barW(60, 100, L))
  expect(bars(callsAt(st, hit, 560), '#FFFFFF').length).toBe(1)
  expect(bars(callsAt(st, hit, 779), '#FFFFFF').length).toBe(0)
})
it('a killing blow\'s trail goes on in the kill beat, from the HP before the hit', () => {
  // monster { hp: 0, maxHp: 100, struck: { dmg: 40, crit: false, from: 40 } }, beat { e: 'kill', ... } at ms 100: one white bar segment
  // ending at barW(40, 100, L); at ms 300 none
})
it('a heal shows the gain in pale green first, then the bar fills to it', () => {
  // soldier hp 100 / maxHp 180; beat { e: 'heal', amount: 60, soldierHp: 160 }
  expect(bars(callsAt(st, heal, 1050), '#B8FFC8').length).toBe(1)
  expect(bars(callsAt(st, heal, 1400), '#4CFF7A')).toContain(barW(160, 180, L))
})
it('bars at their edges: a heal past the starting HP, a negative HP and an overkill stay inside the bar', () => {
  // soldier hp 150 maxHp 180 healed to 480 → fill = full width; counter to soldierHp −35 → fill 0, number "0";
  // hit with monsterHp 0 on hp 40 / max 100 → fill 0, trail from 40; every fillRect width in [0, bar width]
})
it('a Strike-held bossHit (t = 0) after a counter draws the Lord\'s bar with no trail', () => {
  const s = [{ e: 'bossHit', dmg: 1_000, crit: false, bossHp: 25_090 }, { e: 'bossCounter', dmg: 600, soldierHp: 10 }]
    .reduce(apply, lordState)
  sc.render(s, { e: 'bossHit', dmg: 1_000, crit: false, bossHp: 24_090 }, 0)
  expect(bars(calls, '#FFFFFF').length).toBe(0)
  expect(bars(calls, '#8A3FD1')).toContain(lordBarW(25_090))
})
```

Update `390x844: the Total banner sits in the sky, clear of the fighters' HP labels`: with labels below, the banner's bottom
must clear the fighters' heads (`standAt` top + sprite top) instead of the pips; keep the `cy + 1` assertion.

- [ ] **Step 2: Run to verify they fail** · Run: `npx vitest run tests/scene.test.ts` · Expected: FAIL (no type lines, `labelsBelow` undefined)
- [ ] **Step 3: Implement** the look, placement and values above; add `S.soldierLine`, `S.monsterLine` (strings.js)
- [ ] **Step 4: Run** `npx vitest run && npx tsc --noEmit` · Expected: PASS
- [ ] **Step 5: Commit** `git add src/scene.js src/strings.js tests/scene.test.ts` · message `Health bars: soldier, monster and Lord bars with the white trail and the green heal preview; labels below the feet where they fit`

---

### Task 4: Hit feel: strikes, counters and the Lord's K4–K6

**Files:**
- Modify: `src/scene.js` (`beatFx`; `drawLane`'s `hit`, `counter`, `bossHit`, `bossCounter`; `drawSoldier` / `drawMonster` / `drawLord` transforms and tint; the window shake in `render`; new `floatText`, `slash`, `critStar`, `claws`, `bodyGlow`, `vignette`)
- Modify: `src/sprites.js` (`drawSprite` option `tint`)
- Modify: `src/strings.js` (`critKill`, `critDamage`, `lordDamage`, `counterNote`, `bossCounterNote`)
- Test: `tests/scene.test.ts`, `tests/sprites.test.ts`

**Interfaces:**
- Consumes: `burst`, `knock`, `shakeAmp`, `SHAKE`, `rand` (Task 1); `TL`, `beatClock` (Task 2); `drawBar` (Task 3)
- Produces:
  - `beatFx(beat, t, reduced): { shake, rot, flashSoldier, flashMonster, tintSoldier, tintMonster, vignette, gray }` (`shake` spec px and `rot` degrees of amplitude now; `vignette`, `gray` 0..1; `gray` is set by Task 5)
  - `drawSprite(ctx, name, x, y, scale, { flip, flash, alpha, tint = '#ffffff' })` (one cached silhouette per name and tint)
  - `drawSoldier` / `drawMonster` / `drawLord` options `{ sx = 1, sy = 1, rot = 0, tint }`: scaled and rotated about the feet's centre (rot about the back foot)
  - `floatText(str, x, y, age, { life = 800, size, color, rise = 40, pop = 1, weight = 900 })` (`rise` spec px; `pop` overshoot scale over its first 120 ms; fades over the last 25 %)
  - Strings: `S.critKill = 'Critical! One hit!'`, `S.critDamage(n)` → `"−360!"` (thousands grouped), `S.lordDamage(n)` → `"−24,829"`, `S.counterNote = "Counter = the monster's HP left"`, `S.bossCounterNote = "The Lord's fixed counter"`

**Choreography (animation ms from `beatClock`; distances × `L.sp`):**

| | strike (`hit`, `bossHit`) B2 / B3 / K4 / K5 | counter (`counter`, `bossCounter`) B4 / K6 |
|---|---|---|
| wind-up | 0–120: steps back 8 px (Knight: rears −10° about the back foot 0–150, dashes 150–300) | 0–200: leans back 6 px, `sy` 1.05 |
| dash | 120–300 ease-in, until the centres are 70 px apart (Lord: 150), never closer than the two half-widths − 2 art px | 200–360 to 80 px (the Lord: 170) |
| contact | 300: Heavy Armour shield-bashes +10 px for 100 ms; Knight's lance +20 px | 360 |
| return | 480–740 ease-in-out | 560–810 |
| struck body | `knock(anim − contact)`: monster 10 px, Lord 4 px, out and back in 180 ms with its squash | soldier 12 px, `knock` |
| flash FX-09 | tint at α `1 − (anim − contact)/150`: monster `#FFFFFF`, crit `#FFD34D`; plus `bodyGlow` (the Lord's radius 130 px) | soldier `#FF6060` |
| FX-06 slash | arc at the struck body, sweeping 125° in 90 ms from contact, radius 42 / thickness 10→0 white with a glow; crit radius 60, thickness 16, `#FFD34D` | claws: three parallel arcs, soul-green `#8AFFC8` (Lich King tier 5 and the Lord `#C07BFF`), 90 ms then fading 200 ms |
| FX-07 / FX-08 | crit: a gold `#FFD34D` 4-point star 32 px, spinning and growing, gone in 350 ms. Debris: `burst(seed, 8, …)` thin bone `#E8E2CF` shards (gold on a crit) flying back from the target for 300 ms | red vignette `#FF3030` 30 % on the window's edges for 250 ms (no gradients: 4 nested frames) |
| shake | S1; crit S2; the window only, rotated about its centre | S1 |
| hit-stop | 40 ms (crit 80) from contact (`beatWarps`) | 40 ms |
| numbers | at contact over the monster's head: `S.damage(dmg)` white `specFont(24)`, rising 0.8 s (this beat's rest); crit (always a kill here): `S.critKill` gold `specFont(32)`, `pop` 1.2, over the number. The Lord: `S.lordDamage` white `specFont(28)`; crit `S.critDamage` gold `specFont(44)` with `S.critTimes(x)` gold `specFont(24)` above | over the soldier: `S.damage(dmg)` `#FF6060` `specFont(24)`, and under it `S.counterNote` (Lord: `S.bossCounterNote`) grey `#a8a0b0` `round(L.font·0.8)` |

Seeds: `rand(seed, k)` with `seed` from the beat (`dmg`, `monsterHp` / `bossHp`) and the state's `kills`; nothing else.
Particles, glows and arcs use `fillRect` / `arc` only (no gradients: the fake context and the perf budget).

- [ ] **Step 1: Write the failing tests** (`tests/scene.test.ts`, `tests/sprites.test.ts`)

```ts
it('beatFx: S1 on a hit and a counter, S2 with 0.3° on a crit, from contact; tints by who is struck', () => {
  const at = (b: any, ms: number) => beatFx(b, ms / beatMs(b), false)
  const hit = { e: 'hit', dmg: 40, crit: false, monsterHp: 60 }, crit = { e: 'hit', dmg: 50, crit: true, monsterHp: 0 }
  // sampled 1 ms inside each segment (ms / beatMs is not exact in floating point)
  expect(at(hit, 299).shake).toBe(0)
  expect(at(hit, 341).shake).toBeGreaterThan(1.9)          // S1 (2 px) starts when the freeze ends
  expect(at(crit, 379)).toMatchObject({ shake: 5, rot: 0.3, tintMonster: '#FFD34D' })  // frozen at contact
  expect(at(hit, 301).tintMonster).toBe('#FFFFFF')
  expect(at({ e: 'counter', dmg: 20, soldierHp: 5 }, 390)).toMatchObject({ tintSoldier: '#FF6060' })
  expect(at({ e: 'counter', dmg: 20, soldierHp: 5 }, 390).vignette).toBeGreaterThan(0)
})
it('the texts of a crit kill, a counter and the Lord\'s crit and counter', () => {
  expect(textsAt(mon, { e: 'hit', dmg: 50, crit: true, monsterHp: 0 }, 420)).toEqual(expect.arrayContaining(['Critical! One hit!', '−50']))
  expect(textsAt(mon, { e: 'counter', dmg: 20, soldierHp: 80 }, 500)).toEqual(expect.arrayContaining(['−20', S.counterNote]))
  expect(textsAt(lord, { e: 'bossHit', dmg: 360, crit: true, bossHp: 24_469 }, 450)).toEqual(expect.arrayContaining(['−360!', 'CRIT ×3']))
  expect(textsAt(lord, { e: 'bossHit', dmg: 1_200, crit: false, bossHp: 23_629 }, 450)).toContain('−1,200')
  expect(textsAt(lord, { e: 'bossCounter', dmg: 600, soldierHp: 10 }, 500)).toEqual(expect.arrayContaining(['−600', S.bossCounterNote]))
})
it('replay: two fresh scenes draw every beat of real scripts identically, and never call Math.random', () => {
  const spy = vi.spyOn(Math, 'random').mockImplementation(() => { throw new Error('Math.random while rendering') })
  // both scenes get now: () => 0 (the ambient embers read the clock); compare and clear the two call lists after each frame
  for (const ev of scripts()) { /* fold as the player does; at t = 0, .13, .37, .5, .71, 1 render into A and B, both reduced and not */ }
  // per frame: expect(JSON.stringify(callsA)).toBe(JSON.stringify(callsB)); callsA.length = callsB.length = 0
  spy.mockRestore()
})
it('drawSprite: a tinted flash draws a second image; each tint is painted once', ...)  // tests/sprites.test.ts
```

Change the existing beatFx assertions that a normal hit and a non-crit `bossHit` do not shake (`peak(beats[1], 'shake')` and
`peak(cases[8][2], 'shake')`, both `toBe(0)`) to `toBeCloseTo(2)` (S1). The V7.2 Lord test's `'−360'` for a crit becomes
`'−360!'` (twice). The reduced-motion assertions stay as they are (all zero), extended to `rot`, `vignette` stays allowed.

- [ ] **Step 2: Run to verify they fail** · Run: `npx vitest run tests/scene.test.ts tests/sprites.test.ts` · Expected: FAIL
- [ ] **Step 3: Implement** the table above. Beats Part 1 does not restyle keep today's look in the new unit: `enterFeature` and `boss` shake 2.5 spec px, `bossFall` 5 (today's 1 and 2 art px). `render` translates the window by `Math.round((rand(step, 1)·2 − 1)·shake·0.4·L.s)` device px per axis and rotates by `(rand(step, 2)·2 − 1)·rot`° about the window's centre, `step = floor(anim / 16)`, inside the existing clip.
- [ ] **Step 4: Run** `npx vitest run && npx tsc --noEmit` · Expected: PASS
- [ ] **Step 5: Commit** `git add src/scene.js src/sprites.js src/strings.js tests/scene.test.ts tests/sprites.test.ts` · message `Hit feel: wind-up, dash and return, hit-stop, S1/S2 shake, coloured flashes, knockback with squash, slash, crit star, debris and the spec's numbers`

---

### Task 5: Kill, monster rise, stage banner and soldier fall

**Files:**
- Modify: `src/scene.js` (`drawLane`'s `kill`, `monster`, `fall`; `render`: the coins over the stats bar and the desaturation; `drawV72Banners` or a sibling for the stage banner)
- Modify: `src/strings.js` (`streakLine`, `stageBanner`)
- Test: `tests/scene.test.ts`

**Interfaces:**
- Consumes: `burst`, `shakeAmp`, `rand` (Task 1); `TL`, `beatClock`, `monster.struck`, `beatMs` (Task 2); `floatText`, `beatFx`, the transforms (Task 4)
- Produces: `S.streakLine(n, x)` → `"3 kills ×1.25"`; `S.stageBanner(n)` → `"Stage 4 · Monsters grow stronger"`; `beatFx(...).gray` (0..1); test helpers `hudTotal(state, beat, ms): string` (the stats bar's right-aligned total) and `compositeOps(state, beat, ms, opts): string[]` (the `globalCompositeOperation` values written)

**Kill (B5, B6; FX-10/11/12), animation ms of the kill beat:**
- the soldier walks back from the monster to its platform over `TL.kill.soldierBack` (30–290, ease-in-out; the killing hit ended mid-return);
- `monster.struck` continues the killing hit's number (and `S.critKill` on a crit): age = `beatMs(that hit) − 300 + ms`, until 800;
- 0: FX-10 `burst(kills + 1, 14, …)` bone `#E8E2CF` rectangles 3–6 px, spinning, gravity, stopping on the ground (they fade 1300–1600); the monster fades over 100–450;
- 150: FX-11 24 souls from the body, rising 0.9 s, white → soul-green `#8AFFC8`;
- 250: `S.reward(mult(pay))` gold `#FFD34D` `specFont(30)` pop over the monster's head; above it, when `mult > 100`, `S.streakLine(streak, (mult/100).toFixed(2))` `#FFB040` (`#FF6A4A` from 6) `specFont(20)`;
- 700: FX-12 six gold coins arc from the reward text to the stats bar's total, landing at 1080; drawn after the window's clip is restored (they leave the window), before `drawHud`;
- the stats bar's total rolls from `st.total` to `b.total` over 1080–1580.

**Monster rise (B1), monster beat:** it rises out of the ground at its platform (clipped at its feet, ease-out, 0–400, as
the soldier's summon rise) instead of walking in; 14 clods (FX-04: 7 dirt `#4a3826` with gravity stopping on the ground, 7
soul-green glow points rising) from its feet; a soul-green `#8AFFC8` ellipse ripple at its feet growing for 500 ms (Lich King
`#C07BFF`); S1 from 0; its labels fade in 400–550. **Stage banner (B8):** when `b.stage > st.stage`, `S.stageBanner(b.stage)`
in `#AAEEEE` at `specFont(34)` with `drawBanner`, in over 0–80 and out over 620–700 of the beat (the kill beat cannot know the
stage rises; the monster beat that raises it can).

**Fall (B9, F5's fall), fall beat:** the soldier tips back to −80° about its back foot and sinks 8 px (0–500, ease-in), with
10 grey dust puffs `#8a8478` α .5 spreading slowly; its alpha falls to 35 % over 500–1100, then to 0 over the beat's last
100 ms; slow motion ×0.5 for the first 400 ms (`beatWarps`); the window desaturates to 35 % (`gray` 0.65: a
`globalCompositeOperation = 'saturation'` grey fill over the window's inside) at once and recovers over `TL.fall.gray`
(real ms; under reduced motion too). Its labels fade over 0–150.

- [ ] **Step 1: Write the failing tests** (`tests/scene.test.ts`)

```ts
it('the kill: the reward at 250, the streak line, coins, and the total rolling 1080–1580', () => {
  const base = { ...initialState(), soldier: sol(1), streak: 2, kills: 4, total: 1_000, monster: { tier: 1, hp: 0, maxHp: 10, pay: 1_000, struck: { dmg: 10, crit: true } } }
  const kill = { e: 'kill', pay: 1_000, total: 2_000, streak: 3, mult: 125 }
  expect(textsAt(base, kill, 300)).toEqual(expect.arrayContaining([S.reward(mult(1_000)), '3 kills ×1.25', 'Critical! One hit!']))
  expect(hudTotal(base, kill, 1000)).toBe(mult(1_000))
  expect(hudTotal(base, kill, 1600)).toBe(mult(2_000))
})
it('a monster that raises the stage brings the stage banner; one that does not, none', () => {
  const m = (stage: number) => ({ e: 'monster', world: 'normal', stage, tier: 1, config: 0, hp: 10, pay: 1_000, protected: false })
  expect(textsAt({ ...initialState(), stage: 3 }, m(4), 350)).toContain('Stage 4 · Monsters grow stronger')
  expect(textsAt({ ...initialState(), stage: 4 }, m(4), 350)).not.toContain('Stage 4 · Monsters grow stronger')
})
it('the fall desaturates the window, also under reduced motion, and gives it back by the end', () => {
  const fall = { e: 'fall', soldier: 1 }
  for (const reducedMotion of [false, true]) {
    expect(compositeOps(st, fall, 300, { reducedMotion })).toContain('saturation')
    expect(compositeOps(st, fall, 1400, { reducedMotion })).not.toContain('saturation')
  }
})
```

Update `renders kill beats with a streak…` (`game feel beats`): its `'×1.25'`, `'×1.10'`, `'×1.50'`, `'×2.00'` become
`'3 kills ×1.25'` etc. at `t` = 300 / 1600 (the reward now appears at 250 ms, not 0.1 of the beat).

- [ ] **Step 2: Run to verify they fail** · Run: `npx vitest run tests/scene.test.ts` · Expected: FAIL
- [ ] **Step 3: Implement** as above; add `S.streakLine`, `S.stageBanner`
- [ ] **Step 4: Run** `npx vitest run && npx tsc --noEmit` · Expected: PASS
- [ ] **Step 5: Commit** `git add src/scene.js src/strings.js tests/scene.test.ts` · message `Kill, rise and fall: bone shards, souls, coins to the total, the streak line, the monster rising, the stage banner, the soldier's fall with slow motion and grey`

---

### Task 6: The chest drop

**Files:**
- Modify: `src/scene.js` (`CHEST_GLOW`; `drawChest`; the `heal` / `gold` / `featureChest` cases of `drawLane`; a new `chestDrop`)
- Test: `tests/scene.test.ts`

**Interfaces:**
- Consumes: `burst`, `sparks`, `land`, `SHAKE.land` (Task 1); `TL.drop` (Task 2); `bodyGlow` (Task 4)
- Produces: `drawChest(kind, t, at)` (`at` = the landed chest's top-left; `t` 0..1 of the opening as today, its own drop removed); test helpers `chestDraws(state, beat, ms): { x, y }[]` (the device position of each 16·s × 16·s `drawImage` inside the lane) and `fillStyles(state, beat, ms): string[]`

**The drop (decision 9), the first 700 ms (animation) of each chest beat:** colours `CHEST_GLOW = { heal: '#4CFF7A', gold:
'#FFCF4A', feature: '#C07BFF' }`.
- 0–80: at the dead monster's body centre (platform 4, mid-height; `state.monster` is already null) a burst of the chest's
  colour (`bodyGlow`, α .8 → 0) and 8 bone shards (`burst(kills·3 + kind index, 8, …)`), so the chest is seen to come out of
  what is left of the monster;
- 80–480: the chest arcs from there to the middle of the lane (platform 2, resting on it), the apex one fighter height
  (`FIGHTER·s`) above the start, turning −15° → 0; its trail is a soft streak (its last 100 ms of path, the chest's colour,
  α .35, `6·sp` wide) and `sparks(path, …, { every: 20, life: 300 })` in its colour, shrinking and fading;
- 480: it lands: `land(ms − 480)` squash, a ring of its colour at its feet (radius 0 → `60·sp`, line `4·sp` → 0, 300 ms), shake `SHAKE.land`;
- 480–700 it settles; 700 → the end: today's opening (`drawChest` with `t = span(anim, 700, beat length)`) at the landing
  spot, and the heal / gold / featureChest popups and the gold total's roll keep today's fractions of that opening part.
Several chests from one kill are separate beats, so they come out one after another and the next monster rises after the last.
On a heal, at `TL.drop.heal` the soldier flashes green (FX-09 `#4CFF7A`, 150 ms: `beatFx(...).tintSoldier`, off under reduced motion) as its bar shows the gain.

- [ ] **Step 1: Write the failing tests** (`tests/scene.test.ts`)

```ts
it('each chest bursts out where the monster stood, flies alone and lands in the middle of the lane before it opens', () => {
  // st: soldier, no monster, kills 3; the reel scale differs from the lane scale (assert L.rs !== L.s for the size)
  for (const [e, extra] of [['heal', { amount: 60, soldierHp: 160 }], ['gold', { mult: 300, extra: 2_000, total: 5_000 }], ['featureChest', { world: 'normal' }]]) {
    const b = { e, ...extra }
    const mid = chestDraws(st, b, 280)                 // drawImage of a 16·s × 16·s source inside the lane
    expect(mid).toHaveLength(1)
    expect(mid[0].x).toBeGreaterThan(L.platforms[2]); expect(mid[0].x).toBeLessThan(L.platforms[4] + 16 * L.s)
    const landed = chestDraws(st, b, 700)
    expect(landed[0].x).toBe(L.platforms[2] + ((32 - 16) / 2) * L.s)
  }
  expect(textsAt(st, { e: 'heal', amount: 60, soldierHp: 160 }, 600)).not.toContain('+60')     // not yet opened
  expect(textsAt(st, { e: 'heal', amount: 60, soldierHp: 160 }, 1100)).toContain('+60')
})
it('the drop is drawn in the chest\'s colour', () => {
  expect(fillStyles(st, { e: 'gold', mult: 300, extra: 2_000, total: 5_000 }, 300)).toContain('#FFCF4A')
  expect(fillStyles(st, { e: 'heal', amount: 60, soldierHp: 160 }, 300)).toContain('#4CFF7A')
  expect(fillStyles(st, { e: 'featureChest', world: 'normal' }, 300)).toContain('#C07BFF')
})
it('a heal flashes the soldier green as the gain shows; reduced motion does not', () => {
  const heal = { e: 'heal', amount: 60, soldierHp: 160 }
  expect(beatFx(heal, 1050 / 1400, false)).toMatchObject({ tintSoldier: '#4CFF7A' })
  expect(beatFx(heal, 1050 / 1400, false).flashSoldier).toBeGreaterThan(0)
  expect(beatFx(heal, 1050 / 1400, true).flashSoldier).toBe(0)
})
```

- [ ] **Step 2: Run to verify they fail** · Run: `npx vitest run tests/scene.test.ts` · Expected: FAIL (the chest drops onto platform 4)
- [ ] **Step 3: Implement** as above
- [ ] **Step 4: Run** `npx vitest run && npx tsc --noEmit` · Expected: PASS
- [ ] **Step 5: Commit** `git add src/scene.js tests/scene.test.ts` · message `Chest drop: each chest bursts out of the fallen monster in its colour, arcs with a trail and lands in the lane before it opens`

---

### Task 7: Sounds (L-13, L-20–L-29, L-40, L-41) and their timing

**Files:**
- Create: `src/cues.js`
- Modify: `src/sfx.js` (pitch in `tone` / `noise`; the new functions; drop `hit`, `counter`, `kill`, `fall`, `bossCounter` once unused)
- Modify: `src/main.js:291-320` (`beatSound` plays `beatCues`)
- Test: `tests/cues.test.ts`

**Interfaces:**
- Consumes: `TL`, `beatMs` (Task 2); `rand` (Task 1)
- Produces:
  - `beatCues(ev, before, { i, speed }): { sfx: string, args: unknown[] }[]`: `sfx` names an export of `src/sfx.js`; for the new functions `args = [{ at, pitch }]` (`at` seconds from the beat's start at this speed = 1× ms / 1000 / speed; `pitch` = `0.9 + 0.2·rand(i, layer)`, so ±10 % and the same on every replay); existing sounds keep their arguments (`reels(sec)`, `rumble(sec)`, `bossFall(sec)` …); `chest(kind, { at = 0 } = {})` gains a start delay. The table of today's `beatSound` (summon / coffin / boost bells / takeover) moves here unchanged.
  - `src/sfx.js`, each `(o = { at: 0, pitch: 1 })`, every frequency × `pitch`, start delayed by `at`:
    `rise` L-13 (low-pass noise 0.4 s + saw 70→110 Hz) · `swing` L-20 (noise sweep 2500→5000 Hz 0.08 s + 800 Hz short square) ·
    `impact` L-21 (low-pass noise + square 160→90 Hz; `o.heavy` lowers the noise for Heavy Armour, "更闷") · `thump` (video 1's low
    layer: sine 70→40 Hz 0.12 s) · `critRing` L-22 (1800→2600 Hz ding + 90→40 Hz sub) · `monsterAttack` L-23 (saw 220→110 Hz +
    band-pass noise) · `hurt` L-24 (square 300→150 Hz) · `killChime` L-25 (band-pass noise + three high square dings) · `coinIn`
    L-26 (two high square dings) · `streakUp(o)` L-27 (three-note arpeggio, start +2 semitones per kill: `o.n`) · `stageUp` L-28
    (C4-G4-C5 + a long G5, square) · `soldierFall` L-29 (G4 E4 C4 G3 + low-pass noise) · `chestDrop(o)` L-40 by `o.kind` (heal:
    sine 2400→900 Hz 0.4 s; gold: square 2200→600 Hz + a high hiss; feature: noise sweep 3000→300 Hz 0.5 s) · `chestLand(o)` L-41
    (heal: sine 300→120 Hz + a soft thud; gold: 90 Hz square + metallic noise + a high ding; feature: 55 Hz sub 0.5 s + low noise)

**Cue table (1× ms):** `monster`: `rise` 0, `stageUp` 0 when `ev.stage > before.stage` · `hit` / `bossHit`: `swing` 300, `impact`
330, `thump` 330, `critRing` 300 on a crit · `counter` / `bossCounter`: `monsterAttack` 0, `hurt` 360 · `kill`: `killChime` 0,
`streakUp` 250 when `mult > 100`, `coinIn` 1080 · `heal` / `gold` / `featureChest`: `chestDrop` 0, `chestLand` 480, `chest(kind, { at })`
at 700 (today's opening sound, given an `at`) · `fall`: `soldierFall` 0. Cues never depend on reduced motion (contact is at the same real ms with and without it).
`main.js` keeps pushing `ev.e` to the test hook's `sounds` when a beat has any cue (as today: the same events make sound).

- [ ] **Step 1: Write the failing tests** (`tests/cues.test.ts`)

```ts
it('a hit: swing at contact, impact and thump 30 ms later, a ring on a crit; scaled by speed', () => {
  const at = (cs: any[], name: string) => cs.find((c) => c.sfx === name)?.args[0].at
  const hit = beatCues({ e: 'hit', dmg: 9, crit: false, monsterHp: 5 }, st, { i: 7, speed: 1 })
  expect([at(hit, 'swing'), at(hit, 'impact'), at(hit, 'thump')]).toEqual([0.3, 0.33, 0.33])
  expect(at(beatCues({ e: 'hit', dmg: 9, crit: true, monsterHp: 0 }, st, { i: 7, speed: 2 }), 'critRing')).toBe(0.15)
  expect(hit.some((c: any) => c.sfx === 'critRing')).toBe(false)
})
it('pitches are within ±10 %, differ by layer and beat, and are the same on a replay', () => {
  const a = beatCues(hitEv, st, { i: 7, speed: 1 }), b = beatCues(hitEv, st, { i: 7, speed: 4 })
  for (const c of a) { expect(c.args[0].pitch).toBeGreaterThanOrEqual(0.9); expect(c.args[0].pitch).toBeLessThanOrEqual(1.1) }
  expect(a.map((c: any) => c.args[0].pitch)).toEqual(b.map((c: any) => c.args[0].pitch))
  expect(beatCues(hitEv, st, { i: 8, speed: 1 })[0].args[0].pitch).not.toBe(a[0].args[0].pitch)
})
it('the counter, kill, stage, chests and fall have their L-xx cues at the spec\'s times', () => { /* the cue table above */ })
it('every event that made a sound before still does, and only those', () => {
  // for each event of scripts(): (beatCues(...).length > 0) equals membership in the old list
  // reels summon monster hit counter kill heal gold featureChest enterFeature fall legion boss bossHit bossCounter horn revive bossFall (+ takeover when big)
})
```

- [ ] **Step 2: Run to verify they fail** · Run: `npx vitest run tests/cues.test.ts` · Expected: FAIL (no `src/cues.js`)
- [ ] **Step 3: Implement** `src/cues.js`, the `sfx.js` functions, and `beatSound` in main.js: `for (const c of beatCues(ev, before, { i, speed: player.speed })) sfx[c.sfx](...c.args)`
- [ ] **Step 4: Run** `npx vitest run && npx tsc --noEmit` · Expected: PASS. Then in the browser (own dev server): play a forced round with sound on and mute off/on once; the console stays clean.
- [ ] **Step 5: Commit** `git add src/cues.js src/sfx.js src/main.js tests/cues.test.ts` · message `Sound: the spec's L-13, L-20–L-29 and the chest drop's L-40/L-41, layered at contact with ±10 % pitch`

---

### Task 8: Browser checks, README and the screenshots

**Files:**
- Modify: `tools/force-round.mjs` (shapes `crit`: a normal-world `hit` with `crit`; `counter`: has a `counter`)
- Modify: `tools/legion-test.mjs` (a `hit feel` group per size; its header comment)
- Modify: `README.md` (Playback section: hit feel, bars, chest drop, the spec's beat lengths; the files table: `src/fx.js`, `src/cues.js`; the `force-round` row: the new shapes)

**Interfaces:**
- Consumes: everything above; the page hooks `?force=`, `&beat=`, `window.__legion.show(n, t)`, `window.__texts`

- [ ] **Step 1: Add the `hit feel` group** for 390×844 and 844×390 (plus the bars at 320×568). For each shot: open the round
  (`findRound(shape)`) with `force=…&speed=4&beat=<n>`, wait for `__legion.paused === n`, call `__legion.show(n, ms / beatMs(ev))`,
  check the canvas texts named below, save the shot:

| shot (`shots/fx-<name>-<size>.png`) | round · beat | ms | the canvas shows |
|---|---|---|---|
| `hit` | `counter` · the first `hit` with `monsterHp > 0` | 400 | `−<dmg>` |
| `crit` | `crit` · the crit `hit` | 420 | `Critical! One hit!` |
| `counter` | `counter` · its first `counter` | 460 | `S.counterNote` |
| `kill` | `chest` · the first `kill` | 420 | `S.reward(mult(pay))` |
| `chest-heal`, `chest-gold` | `chest` · the `heal`, the `gold` | 280 | — |
| `chest-feature` | `feature` · the `featureChest` | 280 | — |
| `chest-land` | `chest` · the `gold` | 520 | — |
| `bars-trail` | `counter` · the first non-killing `hit` | 500 | the monster's new HP |
| `bars-heal` | `chest` · the `heal` | 1080 | the healed HP |
| `bars-320x568` (320×568 only) | `counter` · the first non-killing `hit` | 500 | the soldier's and the monster's type lines |

- [ ] **Step 2: Run the whole verification** (own dev server on 5181, stopped by PID afterwards):
  `npx vitest run`, `npx tsc --noEmit`, `source tools/env.sh && node tools/legion-test.mjs http://localhost:5181`,
  `node tools/admin-test.mjs http://localhost:5181`, `node tools/perf-check.mjs http://localhost:5181`,
  `npm run build && node tools/e2e-test.mjs` · Expected: every line PASS, perf medians ≤ 33 ms. A browser check that fails
  only because it waited a fixed time sized for the old beats gets its wait derived from `beatMs` / `timeline`.
- [ ] **Step 3: Look at every `shots/fx-*.png`** and fix what reads wrong (labels touching, an effect over the reels or the
  controls, a chest drawn twice); rerun Step 2 after any change.
- [ ] **Step 4: Update README.md** as listed under Files.
- [ ] **Step 5: Commit** `git add tools/force-round.mjs tools/legion-test.mjs README.md` (the screenshots stay uncommitted) ·
  message `Browser checks and screenshots of the hit feel, the bars and the chest drop; README`
- [ ] **Step 6: Report** the shot paths (`shots/fx-*.png`) for the owner to look at.
