# Undead Legion V7.2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move Undead Legion from V6.1 to V7.2:
- Feature Spin becomes Conquest (a kill quota) then a Boss fight with the Undead Lord;
- drawn soldier counts with Legion Strength, Revival and the War Horn;
- the V7.2 tables (5,000× cap, 512× tier-3 price, new Feature Spin pays);
- the doc's names and undead art, coffins, the Boss fight on screen, Auto / Manual Battle;
- RTP re-measured against V7.2's figures.

**Architecture:**
- **Engine first, measured before any screen work:** Tasks 1–2 build the rules and the engine (integer-only, pure), and Task 3 is the RTP gate.
- **Then the page:** names and art, the playback model, the scene and sound, Manual Battle (a hold in the player, decided by a small pure `src/battle.js`), and last the paytable, admin and docs.
- **The engine decides every outcome.** The page only paces Manual Battle; it never changes a result.

**Tech Stack:**
- Node ≥24 (type stripping), TypeScript 6, Vite 8, vitest 5.1.
- postgres.js 3.4.9 with embedded-postgres for tests.
- Playwright 1.49.1 (`source tools/env.sh`).
- Plain JS + Canvas 2D in `src/`.

**Spec:** `docs/superpowers/specs/2026-12-12-undead-legion-v72-design.md`. It extends the V6.1 spec (`2026-12-11-undead-legion-v61-design.md`) and the base design (`2026-12-10-undead-legion-design.md`). Read the V7.2 spec in full, and the other two where a task touches what they define. Names are defined in `GLOSSARY.md`.

## Global Constraints

- **Unit constants:** `PPM = 1_000_000` and `PAY_UNIT = 10_000` are imported from `server/legion-rules.ts`, never written as literals.
- **Sheet units:** rule tables keep sheet units.
  - Pays, multipliers, `maxWin`, `growth`, `streak`, `strength`, `prize`, `treasure` values and `critMult` are in hundredths.
  - HP, attack, `minAtk`, `quota` and `counter` are in points.
  - `hpPct` and `atkPct` are whole percent.
  - Bets and money are in cents.
  - Only round totals and event money are in pay units.
- **Draw values:** no test or tool writes a literal opening or chest draw value. Derive it from the rules (`openingDraw` in `tests/draws.ts`, `featureForce` in `src/game.js`, or `PPM - 1` for "never").
- **Measured, not tuned:** every rule value is copied verbatim from the spec. A measurement that misses V7.2's figures is reported (status BLOCKED), never fixed by changing a value.
- **Names:** use `GLOSSARY.md` terms in code comments, strings and docs: Infantry, Heavy Armour, Knight, Skeleton Soldier, Rotting Corpse, Ghoul, Death Knight (the monster only), Lich King, Undead Lord, Conquest, Boss fight, Clear Prize, Lord's Treasure, Legion Strength, Lone Soldier, Revival, War Horn, Auto Battle, Manual Battle, Strike. Specs and plans already written keep their old names.
- **Copy fixed by the spec**, in `src/strings.js`:
  - "Lone Soldier ×1.63" and "Legion Strength ×0.87";
  - "The Lord was not reached · 12 / 35 kills" and "Undead Lord survives · 3,210 / 26,090 HP";
  - "Undead Lord falls!" and "Clear Prize 1,101× · Lord's Treasure ×2";
  - "👻 Revival", "📯 War Horn", "Reinforcement!";
  - "⚙ Auto Battle", "⚔ Manual Battle", "Same result either way — Manual only sets the pace", "Strike ⚔".
- **Code style:** no semicolons in `server/` and `tests/`; semicolons in `src/`. No enums or parameter properties (type stripping).
- **Processes:** stop only processes you started, by PID. Never `pkill`, `killall` or a pattern kill: the user's dev servers on ports 5174–5178 must stay up. Port 5178 is this game's Vite dev server; the browser tools use it.
- **Commits:** one or more commits per task, never `--amend`. End every message with:
  ```
  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_01JC6A2yEGDDX67bU3SutWNn
  ```
- **Every task ends green:** `npx vitest run` and `npx tsc --noEmit`.
  - Tasks 1–3 change events the page doesn't know yet, so they run no browser tool.
  - Tasks 4 and 5 run `node tools/legion-test.mjs`. Only checks of rounds that enter Feature Spin may fail there (the scene learns the V7.2 events in Task 6); the report lists each such failure by name, and every other check passes.
  - From Task 6 on, `legion-test` passes in full, along with every other browser tool the task touches.
  - The last task runs them all: `legion-test`, `e2e-test` (after `npm run build`), `admin-test` and `perf-check`.
- **Not touched:** game-hub, and the deployed site (no push).

## Review Focus

1. **Skip while held:** Skip pressed while the Auto / Manual dialog is open or a Strike is pending ends the round at once. The dialog closes, the Spin button is Spin again, no timer fires later, and the next spin plays normally. Tests: Task 7 (`battle`, `player`, `rounds`).
2. **The tab hidden during a hold:** neither the 15 s choice nor the 8 s Strike runs down while the page is hidden; the remaining time continues when it is shown. Test: Task 7 (`battle`).
3. **A reload mid-Boss fight:** the unseen round replays from the start and the dialog appears again. An old round watched from history never shows it, and neither does an Auto spin. Tests: Task 7 (`rounds`) and browser.
4. **The cap reached by the Clear Prize:** the round pays exactly 5,000× the bet, `bossFall.pay` is truncated, and the round ends there with no `exitFeature`. Test: Task 2.
5. **A V6.1 round watched from history:** Feature Spin `reels`, no `legion`, no Boss. It folds and plays without errors and ends on its stored total. Tests: Task 5 (playback fold of the fixture) and Task 6 (browser).

---

### Task 1: Rules schema 3, the V7.2 tables, soldier counts and Legion Strength

**Files:**
- Create: `tests/fixtures/v61-feature-round.json`. Step 1 records it with the V6.1 engine, before anything else changes.
- Modify: `server/legion-rules.ts`, `server/engine.ts`, `spec/undead-legion-settings.json`, `tests/draws.ts`
- Modify (the `perTier` consumers): `src/game.js`, `src/strings.js`, `src/ui.js`, `src/main.js`, `src/paytable.js`, `src/admin-model.js`, `tools/legion-test.mjs`
- Test: `tests/legion-rules.test.ts`, `tests/engine-feature.test.ts`, `tests/game.test.ts`, `tests/admin-model.test.ts`

**Interfaces:**
- Produces, from `server/legion-rules.ts`:
  - `Rules` at `schema: 3`. `featureSoldiers` gains `count: number[][]`, `strength: number[][]` and `minAtk: number`, and loses `perTier`.
  - New `boss: { quota, hp, counter, prize: number[]; treasure: Weighted[]; critMult: number; hornPpm: number }` and `revival: { ppm, hpPct, atkPct }`. The engine ignores them until Task 2.
  - `Label` gains `'soldierCount' | 'bossCrit' | 'treasure' | 'revive' | 'horn'`.
  - `RULES` holds every V7.2 value in the spec's "Tables" section.
- Produces, from `server/engine.ts`:
  - `SoldierView` gains `strength: number` (100 = none) and `revived: boolean`.
  - New event `{ e: 'legion'; tier: 1 | 2 | 3; count: number; strength: number }`, right after `enterFeature`.
  - Feature Spin summons emit no `reels` event.
- Produces, from `src/game.js`: `soldierRange(rules, tier: 1 | 2 | 3): { min: number; max: number }`, the smallest and largest N with a nonzero `count` weight. `paytableRows(rules)` carries `soldierRanges: { min, max }[]` in place of `perTier`.
- Produces, from `tests/draws.ts`: `V59` and `QUIET` at schema 3 with neutral V7.2 mechanics.
  - Each tier always brings one soldier: `count` rows are `[PPM, 0, 0, 0]`.
  - Neutral values: strength all 100, `minAtk` 0, `quota` 100,000 each (never reached), `revival.ppm` 0, `hornPpm` 0.
  - Any valid values for the other boss fields.

- [ ] **Step 1: Record the V6.1 fixture.** With the engine as it is now, find a seed whose recorded spin has `enterFeature`, a Feature Spin `reels`, a `takeover` and `exitFeature`. Write its `events` with `{ id: 1, bet: 100, cost: 100, total, payout, opening, buy: null, refunded: false, seenAt: 1 }` to `tests/fixtures/v61-feature-round.json`. Commit it alone ("Fixture: a V6.1 Feature Spin round, for old-replay checks").

- [ ] **Step 2: Write the failing tests**

```ts
// tests/legion-rules.test.ts
it('RULES is V7.2: schema 3, 5,000× cap, prices 95/248/512, the new Feature Spin pays', () => {
  expect(RULES.schema).toBe(3); expect(RULES.maxWin).toBe(500_000)
  expect(RULES.buyFeature.price).toEqual([95, 248, 512])
  expect(RULES.monsters.feature.map((m) => m.pay)).toEqual([27, 41, 67, 70, 81, 97, 108, 113, 121, 124, 162, 172, 186, 194, 207, 216, 230, 243, 257, 270, 280, 294, 307, 318, 332])
  expect(RULES.featureSoldiers.count).toEqual([[700000, 250000, 50000, 0], [200000, 450000, 300000, 50000], [50000, 250000, 450000, 250000]])
  expect(RULES.featureSoldiers.strength).toEqual([[113, 84, 71, 100], [141, 105, 88, 76], [163, 120, 99, 87]])
  expect(RULES.featureSoldiers.minAtk).toBe(100)
  expect(RULES.boss).toEqual({ quota: [15, 25, 35], hp: [4320, 9890, 26090], counter: [300, 450, 600], prize: [21700, 53200, 110100],
    treasure: [{ value: 100, weight: 600000 }, { value: 150, weight: 240000 }, { value: 200, weight: 100000 }, { value: 300, weight: 50000 }, { value: 500, weight: 10000 }],
    critMult: 300, hornPpm: 30000 })
  expect(RULES.revival).toEqual({ ppm: 150000, hpPct: 50, atkPct: 50 })
  expect(checkRules(RULES)).toEqual([])
})
it('spec/undead-legion-settings.json rules equal RULES', () => { /* deep-equal, as the V6.1 test did */ })
// checkRules: one case per bound in the spec's "Rules shape" paragraph, e.g.
//   schema 2 · count row summing to 999,999 · count row of 3 · strength 0 · strength 1001 · minAtk -1 · quota 0
//   quota 100001 · boss hp 0 · counter -1 · prize above maxWin · treasure weights not summing · treasure value 99
//   9 treasure entries · critMult 99 · hornPpm PPM+1 · revival.ppm -1 · revival.hpPct 0 · revival.atkPct 101 · boss missing · revival missing
```

```ts
// tests/engine-feature.test.ts (QUIET with V7.2 featureSoldiers: count, strength and minAtk from RULES)
it('a tier-3 Feature Spin draws 4 soldiers and gives each opening soldier Legion Strength ×0.87', () => {
  // soldierCount draw 750000 → N = 4; Infantry L1 (HP 180, attack 60), boosts ×4 / ×4 (multWeights[2] index 1)
  // expect ev: enterFeature{tier 3} then legion{tier 3, count 4, strength 87} then 4 summons, the first queued false
  // expect the first summon's soldier toMatchObject({ hp: 626, atk: 209, hpMult: 400, atkMult: 400, strength: 87, revived: false })
  // expect no 'reels' event with world 'feature'
})
it('the attack floor applies before Legion Strength: minAtk 300 makes an attack of 240 into 300, then ×0.87 = 261', () => {})
it('a purple-chest Reinforcement takes no Legion Strength (strength 100, HP = base × boost)', () => {})
it('every Feature Spin entry (reels, chest, buy) emits legion with the drawn count', () => {})
```

```ts
// tests/game.test.ts
it('soldierRange: RULES gives 1–3, 1–4, 1–4', () => {
  expect([1, 2, 3].map((t) => soldierRange(RULES, t))).toEqual([{ min: 1, max: 3 }, { min: 1, max: 4 }, { min: 1, max: 4 }])
})
```

- [ ] **Step 3: Run them to make sure they fail.** Run `npx vitest run tests/legion-rules.test.ts tests/engine-feature.test.ts tests/game.test.ts`. Expected: FAIL on schema, the new fields and `legion`.

- [ ] **Step 4: Implement.**
  - **Rules and checkRules:** the rules shape and `checkRules` bounds of the spec, the `RULES` values, and the settings JSON. Its `notes.source` names the V7.2 PDF, and `notes.targets` are `rtpTotal 94.81`, `rtpNormal 66.4`, `rtpFeature 28.4`, `buyMean [90.0, 235.0, 484.5]`, `buyRtp [94.7, 94.7, 94.6]`, `clear [17.8, 19.1, 19.4]`.
  - **Engine:**
    - `enterFeature` draws `soldierCount` once (always, even for a one-weight row).
    - `summonFeatureSoldier(queued, tier, strength)` follows R3 of the spec, with `roundHalfUp` from `legion-rules.ts`.
    - Chest Reinforcements pass strength 100.
    - Remove the Feature Spin `reels` emission.
  - **Page consumers of `perTier`:**
    - the buy dialog row reads "Tier 3 · 1–4 soldiers", with `S.buyTier(tier, range)`;
    - the paytable's Buy Feature table and `ptBrings` use the ranges;
    - the admin model drops its `perTier` rows. Task 8 adds the new fields.
  - **Old fixtures:** the existing engine-feature tests keep passing on the neutral `QUIET`/`MANY` fixtures. `MANY`'s `count` rows give N = 1, 2 and 3.

- [ ] **Step 5: Run the tests to make sure they pass.** Run `npx vitest run` and `npx tsc --noEmit`. Expected: PASS.

- [ ] **Step 6: Commit** ("V7.2 rules (schema 3) and tables; Feature Spin draws its soldier count and gives the opening soldiers Legion Strength").

---

### Task 2: Conquest, the Boss fight, Revival and the War Horn

**Files:**
- Modify: `server/engine.ts`, `tests/draws.ts` (a `BOSSY` fixture if useful)
- Test: `tests/engine-feature.test.ts` (and `tests/engine.test.ts` for the cap)

**Interfaces:**
- Consumes: Task 1's `Rules.boss`, `Rules.revival`, the new labels, and `SoldierView.strength` / `revived`.
- Produces, from `server/engine.ts`:
  - The events `boss`, `horn`, `bossHit`, `bossCounter`, `revive` and `bossFall`, and `exitFeature { cleared, kills, quota, bossHp, bossMaxHp }`, exactly as in the spec's "Event script changes".
  - `RoundResult` gains `features: { tier: 1 | 2 | 3; count: number; cleared: boolean }[]`, `revivals: number` and `horns: number`.

- [ ] **Step 1: Write the failing tests** (the `play` helper and `checkRound` of `engine-feature.test.ts`; `checkRound` gains these invariants):
  - every `boss` is preceded, in its Feature Spin, by exactly `quota` kills;
  - `bossHit.bossHp` never rises within a Feature Spin;
  - `revive` immediately follows a `fall` of the same id, at most once per id per Feature Spin;
  - `horn` is always followed by a queued `summon`;
  - `features` matches the `legion` and `exitFeature` events.

```ts
it('the quota kill pays, heals and rolls gold, but rolls no purple chest; then the Boss fight starts', () => {
  // quota [2,2,2]: after the 2nd kill the log holds 'heal', 'gold' and no 'featureChest' before 'horn'; ev has boss{tier, hp, counter} after it
})
it('a Boss fight turn: the War Horn roll, then the strike, then the counter', () => {
  // tier 1, attack 200, Lord HP 4,320, counter 300: horn draw PPM-1, bossCrit draw PPM-1 → bossHit{dmg 200, crit false, bossHp 4120}, bossCounter{dmg 300}
})
it('a crit on the Lord does ×3 damage and is not a kill', () => { /* bossCrit 0 → dmg 600, crit true, bossHp 3720 */ })
it("felling the Lord pays Clear Prize × Lord's Treasure and ends Feature Spin, cleared", () => {
  // tier 1, treasure draw 840000 → ×2: bossFall{prize 2,170,000, treasure 200, pay 4,340,000}; exitFeature{cleared true}
})
it("the Lord's HP carries across soldiers", () => {})
it('a fallen soldier revives once, at the back of the queue, with half its summoned HP and half its attack, its streak kept', () => { // reading (s) corrected 2026-12-14
  // summoned HP 626 (heals since excluded) → revived HP 313; attack 209 → 105; revive draw 0; the soldier fights again after the queue
})
it('a revived soldier that falls again draws no second revive', () => {})
it('the War Horn adds a Reinforcement without Legion Strength', () => {})
it('wiped out in Conquest: exitFeature{cleared false, kills, quota, bossHp null, bossMaxHp null}; only kill pays', () => {})
it('wiped out in the Boss fight: exitFeature{cleared false, bossHp 3210, bossMaxHp 26090}', () => {})
it('a chest-entered Feature Spin returns to the paused normal soldier after the Lord falls', () => {})
it('the cap reached by the Clear Prize: pays exactly maxWin, bossFall.pay truncated, the round ends with no exitFeature', () => {})
it('RoundResult.features, revivals and horns count what the events show', () => {})
```

- [ ] **Step 2: Run them to make sure they fail.** Run `npx vitest run tests/engine-feature.test.ts`. Expected: FAIL (no `boss` event).

- [ ] **Step 3: Implement** the spec's "Rules of play":
  - **World state:** each Feature Spin world gains `phase: 'conquest' | 'boss'`, `bossHp`, and per soldier `summonHp` and `revived`.
  - **Draw order:** `horn` → `bossCrit` → (`treasure` on a kill); and on a fall, `revive` before the takeover.
  - **Leaving Feature Spin** keeps V6.1's pop: the paused normal world resumes.
  - **`MAX_EXCHANGES`** counts Boss fight turns too.
  - **Reading (n) is provisional:** put the "purple chest only before the quota" test in one place, a named constant or function with a comment citing reading (n), so the reference JS can flip it with a one-line change.

- [ ] **Step 4: Run the tests to make sure they pass.** Run `npx vitest run` and `npx tsc --noEmit`. Expected: PASS.

- [ ] **Step 5: Commit** ("Feature Spin is Conquest then a Boss fight with the Undead Lord; Revival and the War Horn").

---

### Task 3: The simulator's V7.2 report and the RTP measurement (gate)

**Files:**
- Modify: `server/simulate.ts`, `tools/simulate.mjs`, `tests/simulate.test.ts`
- Create: `docs/rtp/2026-12-12-v7.2.md`

**Interfaces:**
- Consumes: `RoundResult.features`.
- Produces, from `server/simulate.ts`:
  - `DEFAULT_CAPS = [500_000, 1_000_000, 250_000]`.
  - `SimStats.features: { tier: 1 | 2 | 3; entries: number; cleared: number; byCount: { count: number; entries: number; cleared: number }[] }[]`.
  - `BuyStats` gains `median` and `top1`: the 50th and 99th percentile payout in bets, from each round's total kept in a `Uint32Array`.
  - `SimStats.bigShares: { ge10, ge100, ge1000 }`: the shares of rounds with a total ≥ 10×, 100× and 1,000×.

- [ ] **Step 1: Write the failing tests.**
  - `features` entries sum to the result's entries.
  - `cleared ≤ entries` for every tier and count.
  - A buy run's `features` has one entry per round, all of the bought tier.
  - `median ≤ top1`, and both match a sort of the totals over 2,000 rounds.
  - `bigShares` matches a direct count.

- [ ] **Step 2: Run them to make sure they fail.** Run `npx vitest run tests/simulate.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement** the stats, and the tool's printout:
  - the "V7.2" target row (94.81 / 66.4 / 28.4);
  - clear rates per tier and per soldier count;
  - for buys: median, top-1% threshold, below-price share, buy RTP;
  - `bigShares`, and the cap line under 5,000×.

- [ ] **Step 4: Run the tests to make sure they pass.** Run `npx vitest run` and `npx tsc --noEmit`. Expected: PASS. Commit ("Simulator: clear rates by soldier count, buy medians and top 1%, big-win shares").

- [ ] **Step 5: Measure.** Run these together, each in the background, and keep their PIDs:
  - `node tools/simulate.mjs 100000000 1`
  - `node tools/simulate.mjs 10000000 1 --buy=1`
  - `node tools/simulate.mjs 10000000 1 --buy=2`
  - `node tools/simulate.mjs 10000000 1 --buy=3`

- [ ] **Step 6: Judge against the spec's "Acceptance"** and write `docs/rtp/2026-12-12-v7.2.md`, shaped like `2026-12-11-v6.1.md`. It holds:
  - the commands and their full output;
  - a table of measured vs PDF figures, each with its distance in se;
  - the reading (n) calibration note.

  A miss beyond 2 se, beyond ±1 clear-rate point, or a buy RTP above 95% is reported as BLOCKED with the figures and the commit of the report; nothing is tuned. Commit ("RTP measured for V7.2").

---

### Task 4: The doc's names and the undead art

**Files:**
- Modify:
  - `src/strings.js`, `src/assets.js`, `src/sprites.js`, `server/reels.ts`, `server/legion-rules.ts` (comments);
  - `src/admin-model.js`, `src/history.js`, `src/scene.js` (name lookups), `src/paytable.js` (names only);
  - `README.md`, and the tests that name soldiers or sprites.
- Test: `tests/sprites.test.ts`, `tests/reels.test.ts`, `tests/game.test.ts`

**Interfaces:**
- Produces, from `src/strings.js`: `S.soldiers = ['Infantry', 'Heavy Armour', 'Knight']`, `S.monsters = ['Skeleton Soldier', 'Rotting Corpse', 'Ghoul', 'Death Knight', 'Lich King']` and `S.undeadLord = 'Undead Lord'`. `S.beasts` and `S.demons` are removed.
- Produces, from `src/assets.js`:
  - `soldiers: ['infantry', 'heavyArmour', 'knight']`
  - `monsters: ['skeletonSoldier', 'rottingCorpse', 'ghoul', 'deathKnight', 'lichKing']`, the same in both modes
  - `boss: 'undeadLord'`, `coffin: 'coffin'`
  - `symbols: ['symInfantry', 'symHeavyArmour', 'symKnight', 'symCrystal', 'symSkull', 'symTombstone']`
- Produces, from `server/reels.ts`: `SYMBOLS = ['infantry', 'heavyArmour', 'knight', 'crystal', 'skull', 'tombstone']`. Same indexes, so stored cells keep their meaning.

- [ ] **Step 1: Write the failing tests** in `tests/sprites.test.ts`:
  - the manifest names only existing sprites (the existing test, now over the new keys);
  - none of `slime wolf boar treant bear imp hellhound fiend wraith pitLord footman armoured symOrb` remains in `SPRITES`;
  - `undeadLord` is drawn at least twice a monster's height in scene units (`h / (res ?? 1) >= 2 × 24`);
  - `coffin` exists;
  - every monster sprite is 24 scene units tall.

  In `tests/game.test.ts`, the paytable names come from `S.monsters`.

- [ ] **Step 2: Run them to make sure they fail.** Run `npx vitest run tests/sprites.test.ts`. Expected: FAIL.

- [ ] **Step 3: Draw and rename.** Draw everything in the existing sprite format (palette-indexed rows); spec decision 4 sets each look.
  - **Keep and rename:** the Footman art becomes `infantry` and the Armoured art `heavyArmour`.
  - **Redraw `knight`:** bright, with silver plate, a blue cape and a horse, at 48×48 res 2.
  - **Draw the five monsters** at 24×24 res 1, facing right (they are drawn flipped):
    - `skeletonSoldier`: bones, a rusty sword and a round shield;
    - `rottingCorpse`: a hunched green-grey corpse in rags;
    - `ghoul`: a lean, clawed, pale-blue ghoul;
    - `deathKnight`: dark plate, a horned helm and a red cape, on foot, with a greatsword;
    - `lichKing`: a crowned skeletal mage in a dark robe with a glowing staff.
  - **Draw the rest:**
    - `undeadLord` at 48×48 res 1;
    - `coffin`, 16×24 res 1, a closed dark-wood coffin. The open state is drawn by the scene sliding the lid sprite `coffinLid`, also new.
    - `symCrystal`, 16×16: a purple skull-shaped crystal.
  - **Rename all lookups.** The scene's `monsterName` uses `ASSETS.monsters` for both worlds.
  - **Update the README's** soldier and monster names.

- [ ] **Step 4: Run the tests to make sure they pass, and look.** Run `npx vitest run`, `npx tsc --noEmit` and `source tools/env.sh && node tools/legion-test.mjs`. Expected: all pass, except the Feature Spin checks the Global Constraints allow to fail until Task 6 (the report lists them). Open `shots/game-line-390x844.png` and `shots/game-line-844x390.png` and check that the new soldiers and monsters read clearly.

- [ ] **Step 5: Commit** ("Names from the V7.2 doc: Infantry, Heavy Armour, Knight; the undead monster roster; the purple skull crystal; Undead Lord and coffin art").

---

### Task 5: Playback model for V7.2 events

**Files:**
- Modify: `src/playback.js`, `tools/force-round.mjs`
- Test: `tests/playback.test.ts`

**Interfaces:**
- Consumes: Task 2's events.
- Produces, from `src/playback.js`:
  - `initialState()` gains `boss: null` (`{ hp, maxHp, counter }` during a Boss fight), `legion: null` (`{ count, strength }`) and `coffins: 0` (coffins still closed).
  - `apply` handles `legion`, Feature Spin `summon` (opens a coffin while `coffins > 0`), `boss`, `bossHit`, `bossCounter`, `horn`, `revive` (pushes the soldier to the queue's end), `bossFall` (total) and `exitFeature` (clears `boss`, `legion` and `coffins`).
  - `BEAT_MS` gains `legion: 900, boss: 1800, horn: 1100, bossHit: 420, bossCounter: 420, revive: 1300, bossFall: 2400`.
- Produces, from `tools/force-round.mjs`: the shapes `boss` (a round whose Feature Spin fells the Lord, shortest), `bossFail` (the Lord survives), `revive` (has a `revive`) and `horn` (has a `horn`).

- [ ] **Step 1: Write the failing tests.**

```ts
it('legion sets the closed coffins; each Feature Spin summon opens one', () => {})
it('boss puts the Undead Lord on the lane with full HP and no monster; bossHit lowers it; bossCounter the soldier', () => {})
it('revive puts the soldier back at the end of the queue, same id, with its new HP and attack', () => {})
it('exitFeature clears the Lord, the legion and the coffins and restores the paused normal world', () => {})
it('bossFall sets the total', () => {})
it('the V6.1 fixture still folds: its end state has the stored total and no Lord', () => {
  // tests/fixtures/v61-feature-round.json: stateAt(events, events.length - 1).total === fixture.total; boss === null
})
it('every new event has its beat length', () => {})
```

- [ ] **Step 2: Run them to make sure they fail.** Run `npx vitest run tests/playback.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement.** Also add the four shapes to `force-round.mjs`, and run `node tools/force-round.mjs boss` to check that it prints a `?force=` string that replays.

- [ ] **Step 4: Run the tests to make sure they pass.** Run `npx vitest run`, `npx tsc --noEmit` and `node tools/legion-test.mjs`. Expected: PASS (`legion-test` as the Global Constraints allow until Task 6).

- [ ] **Step 5: Commit** ("Playback: coffins, the Boss fight, Revival and the War Horn in the scene state; V6.1 scripts still fold").

---

### Task 6: The scene and sound of V7.2

**Files:**
- Modify: `src/scene.js`, `src/sfx.js`, `src/main.js` (`beatSound`), `src/strings.js`, `tools/legion-test.mjs`
- Test: `tests/scene.test.ts` (render without throwing for every new event at t = 0, 0.5 and 1, portrait and landscape), browser

**Interfaces:**
- Consumes: Task 4's sprites and names, and Task 5's state.
- Produces, from `src/sfx.js`: `coffin()`, `bossAppear()`, `bossCounter()`, `revive()`, `horn()` and `bossFall()`. A crit on the Lord uses `hit(true)`.
- Produces, from `src/strings.js`: `S.loneSoldier(x)`, `S.legionStrength(x)`, `S.notReached(kills, quota)`, `S.lordSurvives(hp, max)`, `S.lordFalls`, `S.clearPrize(prize, treasure)`, `S.revival`, `S.warHorn`, `S.reinforcement` and `S.lordHp(hp, max)`. Each gives the Global Constraints copy exactly: thousands separated by ",", multipliers by `mult()`, treasure "×2" / "×1.5".

- [ ] **Step 1: Write the failing tests.**
  - `tests/scene.test.ts`: `render` does not throw for each of `legion`, `boss`, `bossHit` (crit and not), `bossCounter`, `horn`, `revive` and `bossFall`, at t = 0, 0.5 and 1, in both layouts.
  - Every `S.*` above returns its spec copy for the spec's example values.

- [ ] **Step 2: Run them to make sure they fail.** Run `npx vitest run tests/scene.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement** the spec's "Page" section, except Auto / Manual Battle (Task 7):
  - coffins on the lane opening one by one;
  - the Legion Strength / Lone Soldier banner at the end of the `legion` beat;
  - queued soldiers' boosts shown as "?";
  - the entry reveal on the first opening summon and on each `takeover`, with the purple-gold style at ×10 or more and Legion Strength when it is not ×1;
  - the Undead Lord on the monster platform with "Undead Lord" and `S.lordHp` over its HP bar (never a percentage);
  - lunges and "CRIT ×3" on a crit;
  - the Revival, War Horn and Reinforcement banners;
  - the clear banners;
  - the failure banners before `exitFeature`.

  The Lord is drawn at the size spec decision 4 sets; check that it still fits the lane at 320×568 and 844×390. Map every new beat to its sound in `beatSound`.

- [ ] **Step 4: Browser check.** In `tools/legion-test.mjs`, add a "Boss fight" group that opens `?force=<the boss shape's string>&speed=4` at 390×844 and at 844×390, pauses on the `legion`, `boss`, `bossHit` and `bossFall` beats (`?beat=`), and writes `shots/game-boss-*.png`. It checks:
  - the hook's state has `coffins` / `boss` as expected;
  - the sounds include `bossFall`;
  - the balance at the end is start − bet + payout;
  - there are no page errors.

  Add a "bossFail" group the same way, and a "V6.1 replay" group. The V6.1 group puts `tests/fixtures/v61-feature-round.json` into the local save as a seen spin, watches it from History, and checks it ends without errors on its stored total.

  Run `node tools/legion-test.mjs`, open the new shots and check them. Expected: all checks pass.

- [ ] **Step 5: Commit** ("Scene: coffins, the entry reveal, the Undead Lord's fight with HP numbers, Revival, War Horn and their sounds").

---

### Task 7: Auto Battle and Manual Battle

**Files:**
- Create: `src/battle.js`, `tests/battle.test.ts`
- Modify: `src/player.js`, `src/rounds.js`, `src/main.js`, `src/ui.js`, `index.html`, `src/style.css`, `src/strings.js`, `tools/legion-test.mjs`
- Test: `tests/battle.test.ts`, `tests/player.test.ts`, `tests/rounds.test.ts`, browser

**Interfaces:**
- Produces, from `src/battle.js`:
  ```js
  export const CHOICE_MS = 15000;
  export const STRIKE_MS = 8000;
  /** Pure pacing for the Boss fight; never changes a result. `now()` ms; `hidden()` true while the page is hidden. */
  export function createBattle({ now, hidden }) → {
    begin(kind /* 'spin' | 'replay' | 'watch' */, autoRunning /* boolean */),  // 'watch' or autoRunning → Auto Battle
    holdBefore(ev) → boolean,   // a boss event resets the choice for this fight: true (opens the choice) unless the round is Auto Battle from the start;
                                // a bossHit: true in Manual Battle (waits for a Strike); anything else: false
    choose(mode /* 'auto' | 'manual' */) → boolean,   // true = release the player now (auto); manual keeps it held for the first Strike
    strike() → boolean,         // true when a pending Strike is released
    tick() → boolean,           // advances its clock by the visible time since the last tick; true when a deadline passed (the choice → Auto Battle; a Strike → released)
    end(),                      // the round ended or was skipped: nothing pending
    get view() → { phase: 'none' | 'choosing' | 'strike', mode: null | 'auto' | 'manual', leftMs: number },
  }
  ```
- Produces, from `src/player.js`: options `holdBefore(i, ev) → boolean` and `whileHeld() → boolean`, called on each frame while held (true releases). The player gains `release()` and `get held`.
  - A held beat has not started: it renders `render(state, events[i], 0)`, fires no `onEvent`, and a late frame cannot pass it.
  - `release()` starts the beat at `now()`.
  - `skip()` while held ends the round as usual.
- Produces, from `src/rounds.js`: `chooseBattle(mode)` and `strike()`. `begin` calls `battle.begin(kind, st.auto != null)`; the round's end and `skip()` call `battle.end()`.

- [ ] **Step 1: Write the failing tests.**

```ts
// tests/battle.test.ts (a fake now and hidden)
it('a spin round holds before the boss event (the Lord not yet shown) with the choice open for 15 s', () => {})
it('choosing Manual Battle holds every bossHit until strike(), or 8 s', () => {})
it('choosing Auto Battle releases and holds no bossHit for the rest of that fight', () => {})
it('a second Boss fight in the same round (a later Feature Spin) asks again', () => {})
it('15 s with no choice is Auto Battle', () => {})
it('a watch round, or one started by Auto, is Auto Battle from the start: no hold', () => {})
it('a replay round (reload) asks again', () => {})
it('time while hidden does not count: 10 s hidden then 5 s shown leaves 10 s of the choice', () => {})
it('end() clears the choice and any pending Strike; a late tick returns false', () => {})
it('never holds anything but boss and bossHit', () => {})
// tests/player.test.ts
it('holds before a beat holdBefore names: no onEvent, renders t = 0, a late frame does not pass it; release() starts it at now', () => {})
it('skip() while held finishes the round and calls onDone once', () => {})
it('whileHeld returning true releases on that frame', () => {})
// tests/rounds.test.ts
it('Skip during a held Boss fight ends the round, ends the battle, and the next spin plays', () => {})
it('an Auto run passes autoRunning true; watch passes kind watch; the reload replay passes replay', () => {})
```

- [ ] **Step 2: Run them to make sure they fail.** Run `npx vitest run tests/battle.test.ts tests/player.test.ts tests/rounds.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement.**
  - **Wiring in `main.js`:**
    - create the battle with `now = performance.now` and `hidden = () => document.hidden`;
    - pass `holdBefore: (i, ev) => battle.holdBefore(ev)` and `whileHeld: () => { const go = battle.tick(); drawBattle(); return go; }` to the player;
    - pass the battle to `rounds`.
  - **The dialog:** a `#battle-dialog` panel inside `#main`, over the lane, with buttons `#battle-auto` and `#battle-manual`, the note, and the seconds left.
  - **During a pending Strike:**
    - `#spin-btn` shows "Strike ⚔", with its `.act-price` showing the seconds left;
    - Auto and Buy are disabled;
    - Space, Enter and a canvas tap call `rounds.strike()`.
  - **Speed:** never shortens a hold.

- [ ] **Step 4: Browser check.** Add a "Manual Battle" group to `tools/legion-test.mjs` with the boss force string at `&speed=4`. It checks that:
  1. the dialog shows with its note before the Undead Lord appears (the hook's beat is the `boss` event, held);
  2. Manual Battle makes Spin read "Strike ⚔", disables Auto and Buy, and holds the round;
  3. Space releases one strike;
  4. Skip ends the round, closes everything and leaves Spin enabled;
  5. a second run with Auto Battle plays through with no further hold;
  6. a third run under Auto (×10) never shows the dialog;
  7. a reload mid-fight shows the dialog again;
  8. the 15 s default picks Auto Battle, using Playwright's `page.clock` or a test hook that advances the battle clock.

  Shots go to `shots/game-battle-dialog-390x844.png` and `shots/game-strike-844x390.png`. Run `node tools/legion-test.mjs`. Expected: all checks pass.

- [ ] **Step 5: Commit** ("Auto Battle / Manual Battle before the Undead Lord: a dialog, Strike, timers that run only while the page is visible").

---

### Task 8: Paytable, admin editor, docs, and the full check

**Files:**
- Modify: `src/game.js` (`paytableRows`), `src/paytable.js`, `src/strings.js`, `src/admin-model.js`, `src/admin.js`, `tools/admin-test.mjs`, `tools/e2e-test.mjs` (if it names soldiers or perTier), `README.md`, `docs/deploy.md` (if it states the cap or prices)
- Test: `tests/game.test.ts`, `tests/admin-model.test.ts`, browser (`admin-test`, `e2e-test`, `perf-check`, `legion-test`)

**Interfaces:**
- Produces, from `src/game.js`: `paytableRows(rules)` gains:
  - `monsterRows: { name: string; normalHp; normalPay; featureHp; featurePay }[]`: 25 rows named "Skeleton Soldier-1" … "Lich King-5";
  - `feature: { countOdds, strength, quota, bossHp, counter, prize, treasure }`, as display strings.
- Produces, from `src/admin-model.js`: a "Boss & Legion" section covering:
  - `featureSoldiers.count.T.N` (ppm, one `sum` group per tier) and `featureSoldiers.strength.T.N` (hundredths);
  - `featureSoldiers.minAtk` (int);
  - `boss.quota/hp/counter.T` (int), `boss.prize.T` (hundredths), `boss.treasure.K.value` (hundredths) and `.weight` (ppm, sum group);
  - `boss.critMult` (hundredths), `boss.hornPpm` (ppm);
  - `revival.ppm` (ppm), `revival.hpPct` and `revival.atkPct` (int).

- [ ] **Step 1: Write the failing tests.**
  - `paytableRows(RULES).monsterRows[0]` equals `{ name: 'Skeleton Soldier-1', normalHp: 50, normalPay: '0.23×', featureHp: 75, featurePay: '0.27×' }`, and row 24 is "Lich King-5" 615 / 1.03× / 923 / 3.32×.
  - `toForm` → `fromForm` round-trips RULES unchanged, and every new path appears once in the "Boss & Legion" section.

- [ ] **Step 2: Run them to make sure they fail.** Run `npx vitest run tests/game.test.ts tests/admin-model.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement** the paytable (spec decision 12: one monster table like the doc's, then the Feature Spin section) and the admin section. Rewrite the paytable's rule lines in plain words for V7.2: Conquest, the Undead Lord, Revival, the War Horn, Auto / Manual Battle being the same result, and the 5,000× cap. Update the README: the rules, names, cap and prices.

- [ ] **Step 4: Full check.** Run:
  - `npx vitest run` and `npx tsc --noEmit`;
  - `source tools/env.sh && node tools/legion-test.mjs`;
  - `npm run build && node tools/e2e-test.mjs`;
  - `node tools/admin-test.mjs` (saving a Boss & Legion value must take effect on the next round, as the existing rules test does);
  - `node tools/perf-check.mjs` (with `force-round.mjs long` regenerated if its shape changed).

  Expected: every one passes. Open `shots/game-paytable-390x844.png` and `shots/admin-1280x800.png` and check them.

- [ ] **Step 5: Commit** ("Paytable and admin editor for V7.2; README").
