# Undead Legion V6.1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move Undead Legion from requirement V5.9-R2 to V6.1, which means:
- the new tables, finer units, the kill streak and per-tier boosts;
- Buy Feature (an admin switch; 95× / 248× / 513×);
- the rules-tied game feel;
- RTP re-measured against V6.1's figures.

**Architecture:** Three numeric gates come first:
1. units only, with V5.9 values: RTP unchanged;
2. new mechanics with neutral values: identical rounds;
3. V6.1 values: RTP matches V6.1.

Then the server, the page logic, the Buy Feature UI, the game feel and the admin page are built on the measured engine. The engine stays pure and integer-only.

**Tech Stack:**
- Node ≥24 (type stripping), TypeScript 6, Vite 8, vitest 5.1.
- postgres.js 3.4.9 with embedded-postgres for tests.
- Playwright 1.49.1 (`source tools/env.sh`).
- Plain JS + Canvas 2D in `src/`.

**Spec:** `docs/superpowers/specs/2026-12-11-undead-legion-v61-design.md`, which extends `docs/superpowers/specs/2026-12-10-undead-legion-design.md`. Read both.

## Global Constraints

- **Unit constants:** `PPM = 1_000_000` (probabilities) and `PAY_UNIT = 10_000` (round money per bet) are exported from `server/legion-rules.ts`. No other file writes either number as a literal: import the constants.
- **Sheet units:** rule tables keep sheet units. Pays, multipliers, `maxWin`, `growth` and `streak` are in hundredths; HP and attack in points; bets and money in cents. Only round totals and event money are in pay units.
- **Draw values:** no test or tool writes a literal opening or chest draw value. Derive it from the rules: the `openingDraw` helper (Task 1), `featureForce` in `src/game.js`, or `PPM - 1` for "never".
  - Literals of this kind exist today and break silently under new units, for example `opening:3000`, `opening:9999`, `featureChest: [9999]` and `BIG_WIN = 10_000`.
- **Measured, not tuned:** every rule value is copied verbatim from the spec. A measurement that misses V6.1's figures is reported (status BLOCKED), never fixed by changing a value.
- **Code style:** no semicolons in `server/` and `tests/`; semicolons in `src/`. No enums or parameter properties (type stripping).
- **Processes:** stop only processes you started, by PID. Never `pkill`, `killall` or a pattern kill: the user's dev servers on ports 5174–5178 must stay up. Port 5178 is this game's Vite dev server; the browser tools use it.
- **Commits:** one or more commits per task, never `--amend`. End every message with:
  ```
  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_01JC6A2yEGDDX67bU3SutWNn
  ```
- **Every task ends green:** `npx vitest run`, `npx tsc --noEmit`, and every browser tool the task touches.
- **Not touched:** game-hub, and the deployed site (no push).

## Review Focus

1. **A buy the balance can't cover:** refused with `insufficient_balance`. Nothing is debited and the page says "Not enough coins for this bet." Tests: Task 4 server and Task 5 local and rounds.
2. **A buy request resent after a lost reply, with prices changed meanwhile:** the same key returns the original spin, charged its stored cost once. Test: Task 4.
3. **Buy Feature switched off while the dialog is open:** the buy gets `buy_off`. The line says "Buy Feature isn't available right now.", the rules are refetched and BUY hides. Tests: Task 5 rounds and Task 6 browser.
4. **A browser with a V5.9 local save or V5.9 test rules:** starts on the V6.1 save (1,000,000 demo coins) and V6.1 rules, with no error. Test: Task 5.
5. **A bought round that reaches the cap:** pays exactly 10,000× the bet (not of the cost) and ends at once; `end.spent` is the price. Test: Task 2.

---

### Task 1: Units: probabilities in ppm, round money in pay units (V5.9 values)

**Files:**
- Modify: `server/legion-rules.ts`, `server/engine.ts`, `server/simulate.ts`, `tools/simulate.mjs`, `spec/undead-legion-settings.json`
- Modify: `src/format.js`, `src/playback.js`, `src/game.js`, `src/admin-model.js`, `src/admin.js`, `src/local-backend.js`, `src/scene.js` (labels), `src/history.js`, `src/paytable.js`, `src/sim-worker.js`
- Modify: `tests/draws.ts` and every test and tool listed by `grep -rln "opening:[0-9]\|opening: \[[0-9]\|BIG_WIN\|10_000\b\|featureChest: \[" tests tools src`
- Test: `tests/legion-rules.test.ts`, `tests/engine.test.ts`, `tests/engine-feature.test.ts`, `tests/format.test.ts` (create if absent), `tests/game.test.ts`, `tests/simulate.test.ts`

**Interfaces:**
- Produces, from `server/legion-rules.ts`:
  - `export const PPM = 1_000_000`, `export const PAY_UNIT = 10_000`; `BP` is removed.
  - `Rules` gains `schema: 2`. Renames: `critBp` → `critPpm`; `chests.healBp`, `goldBp`, `featureBp` → `healPpm`, `goldPpm`, `featurePpm`. Every probability and weight is ×100 its V5.9 bp value.
  - `tierWeights(rules, stage)` gives 200,000 each from stage 6. `checkRules` checks sums against `PPM` and requires `schema === 2`.
- Produces, from `server/engine.ts`:
  - `payoutCents(bet: number, total: number): number`, equal to `floor(bet × total / PAY_UNIT)`, computed with BigInt.
  - `RoundResult` totals and every event money field in pay units. `monster.pay` is `scaledPay × 100`.
- Produces, from `src/format.js`: `mult(units: number): string`, which floors to hundredths: 10,700 → "1.07×", 100,000,000 → "10,000.00×".
- Produces, from `src/playback.js`: `BIG_WIN = 100 * PAY_UNIT`.
- Produces, from `src/game.js`: `percent(ppm: number): string` with 2 to 4 decimals, trailing zeros past 2 dropped. 585 → "0.0585%", 87,400 → "8.74%", 6,000 → "0.60%", 1,000,000 → "100.00%".
- Produces, from `tests/draws.ts`: `openingDraw(rules: Rules, result: ReelResult): number`, the first draw value of that opening's band.
- Produces, from `src/local-backend.js`: save key `undead-legion-local-v2`, `RULES_KEY = 'undead-legion-test-rules-v2'`.

- [ ] **Step 1: Write the failing tests**

```ts
// tests/legion-rules.test.ts
it('exports PPM and PAY_UNIT, and RULES carries schema 2', () => {
  expect(PPM).toBe(1_000_000); expect(PAY_UNIT).toBe(10_000); expect(RULES.schema).toBe(2)
  expect(RULES.opening.blank).toBe(697_100); expect(RULES.critPpm).toBe(50_000); expect(RULES.chests.featurePpm).toBe(2_900)
})
it('refuses rules without schema 2', () => {
  const { schema: _, ...old } = structuredClone(RULES)
  expect(checkRules(old)).toContain('schema must be 2')
})
// tests/engine.test.ts
it('pays in pay units: payoutCents floors bet × total / 10,000 once', () => {
  expect(payoutCents(100, 4_300)).toBe(43)
  expect(payoutCents(100, 4_399)).toBe(43)
  expect(payoutCents(2_500, 100_000_000)).toBe(25_000_000)
})
// tests/format.test.ts
it('mult shows pay units as a multiplier floored to hundredths', () => {
  expect(mult(10_700)).toBe('1.07×'); expect(mult(10_799)).toBe('1.07×'); expect(mult(100_000_000)).toBe('10,000.00×')
})
// tests/game.test.ts
it('percent shows ppm with 2 to 4 decimals', () => {
  expect([585, 87_400, 6_000, 1_085, 1_000_000].map(percent)).toEqual(['0.0585%', '8.74%', '0.60%', '0.1085%', '100.00%'])
})
```

Existing engine tests that assert money figures change by ×100 (a 43-pay kill is `pay: 4_300`). Opening draw values come from `openingDraw` / `featureForce`.

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run tests/legion-rules.test.ts tests/engine.test.ts tests/format.test.ts tests/game.test.ts`. Expected: FAIL (`PPM` is not exported; `schema` is undefined).

- [ ] **Step 3: Convert the rules, the engine and the simulator**
  - Rules, engine and simulator: convert to the Interfaces above. `simulate` reports `rtp` as `sum / PAY_UNIT / rounds`. Its caps stay in hundredths, so a cap variant's `maxWin` is unchanged.
  - Spec JSON: rewrite `spec/undead-legion-settings.json` in the new units. It must deep-equal `RULES`, checked by the existing test.

- [ ] **Step 4: Convert the page and the tools**
  - Page code: convert every consumer (format, playback, game, admin model and page, local backend, scene labels, history, paytable, sim worker) to the units above.
  - Admin page fields: show probabilities with up to 4 decimals.
  - Tools: replace literal draw values in `tools/legion-test.mjs`, `tools/e2e-test.mjs` and `tools/force-round.mjs` with values derived from `RULES` (import `featureForce` and `RULES`).

- [ ] **Step 5: Run everything**

Run: `npx vitest run && npx tsc --noEmit`. Expected: all pass.

Run: `source tools/env.sh && node tools/legion-test.mjs && node tools/e2e-test.mjs && node tools/admin-test.mjs && node tools/perf-check.mjs`. Expected: all PASS (the dev server on 5178 is already running; don't start or stop it).

- [ ] **Step 6: Gate: RTP unchanged under the new units**

Run: `node tools/simulate.mjs 20000000 1 --caps=1000000`. Expected: total within 2 se of 95.45%, normal 68.00%, Feature Spin 27.45%. These are the 20M figures measured on 2026-12-11 under bp units; the random stream differs, so the totals won't be identical.

Put the printed output in the task report. Task 2 compares against it.

- [ ] **Step 7: Commit**

`git commit -m "Units: probabilities in ppm, round money in 1/10,000 of the bet (V5.9 values, RTP unchanged)"`, plus the trailer.

---

### Task 2: New mechanics with neutral values: streak, per-tier boosts, chest by world, buy rounds

**Files:**
- Modify: `server/legion-rules.ts`, `server/engine.ts`, `server/simulate.ts`, `tools/simulate.mjs`, `spec/undead-legion-settings.json`
- Modify: page consumers of the changed fields: `src/game.js` (`paytableRows`, `featureForce`), `src/admin-model.js`
- Test: `tests/engine-feature.test.ts`, `tests/engine.test.ts`, `tests/legion-rules.test.ts`, `tests/simulate.test.ts`

**Interfaces:**
- Consumes: Task 1's units.
- Produces, from `Rules`:
  - `featureSoldiers.multValues: number[]` and `featureSoldiers.multWeights: number[][]` replace `mults`. There is one row per tier, each the length of `multValues`, each summing to `PPM`.
  - `perTier: number[]` is required.
  - `streak: number[]`, with 1–20 values, each 100–10,000.
  - `chests.featurePpm: { normal: number; feature: number }`.
  - `buyFeature: { enabled: boolean; price: number[] }`, with 3 integer prices from 1 to 100,000.
  - The neutral values here:
    - `multValues` [200, 400, 600, 800]; every tier's weights [600000, 250000, 100000, 50000]; `perTier` [1, 1, 1];
    - `streak` [100]; `featurePpm` { normal: 2900, feature: 2900 };
    - `buyFeature` { enabled: true, price: [95, 248, 513] }.
- Produces, from `server/engine.ts`:
  - `playRound(rules, draw, { record?, reelDraw?, buy?: 1 | 2 | 3 })`.
  - `RoundResult.buy: 1 | 2 | 3 | null`.
  - Events: `kill` gains `{ streak: number, mult: number }`; `end` gains `spent: number` (pay units).
  - A soldier's kill count is kept per soldier, and the paused normal soldier keeps its count. Reinforcements draw boosts from their Feature Spin's tier row.
- Produces, from `server/simulate.ts`:
  - `simulate(rules, rounds, seed, caps?, onRound?, opts?: { buy?: 1 | 2 | 3; cashBet?: number })`.
  - `SimStats` gains `buy` and `cashRtp`. `cashRtp` is the average of `payoutCents(cashBet, total) / cashBet`, where `cashBet` defaults to the smallest bet step.
  - With `buy`, `SimStats` also gains `buyStats { mean, se, price, rtp, belowPrice, buckets: { lt10, lt50, lt200, ge200, ge1000 } }`.
  - `tools/simulate.mjs` takes `--buy=T`.

- [ ] **Step 1: Write the failing tests** (`tests/engine-feature.test.ts` unless noted)

```ts
it('a kill pays scaledPay × the streak for the soldier's kill number; kills 1–2 ×1, 3rd ×1.1 …', () => {
  const r = withRules(QUIET, (x) => { x.streak = [100, 100, 110, 125, 150, 200] })
  // force a normal soldier through six protected-or-easy kills (all protectedKills raised), then check
  // of(ev, 'kill').map(k => k.mult) equals [100, 100, 110, 125, 150, 200] and each pay = monster.pay × mult / 100
})
it('gold multiplies the streaked amount', () => { /* kill 3 (×1.1) of a 4300-unit monster with gold ×2: gold.extra === 4730 */ })
it('a takeover starts the new soldier at kill 1; the normal soldier keeps its count across Feature Spin', () => { /* kill.streak values */ })
it('reinforcements draw boosts from their Feature Spin tier row', () => { /* multWeights[2] = [0, 0, 0, PPM]: a tier-3 reinforcement's hpMult === multValues[3] */ })
it('the purple chest uses featurePpm.normal in normal mode and featurePpm.feature in Feature Spin', () => {})
it('a buy of tier T skips the opening draw, shows T + 2 orbs and brings perTier[T-1] soldiers; end.spent = price × PAY_UNIT', () => {})
it('a bought round reaching the cap pays exactly maxWin × 100 units and ends', () => {})   // Review Focus 5
// tests/simulate.test.ts
it('neutral mechanics change nothing: 200,000 rounds give the same totals as without streak/tier tables', () => {
  // compare simulate(RULES, 200_000, 1) with a copy using streak [100,100,100] and equal multWeights rows: identical byCap
})
it('buy mode reports mean, se, price and rtp = mean / price', () => {})
```

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run tests/engine-feature.test.ts tests/simulate.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement the rules shape, `checkRules`, the engine and the simulator**
  - Rules, engine, simulator: implement the Interfaces above.
  - `checkRules` messages:
    - `'buyFeature must hold enabled (true or false) and 3 integer prices from 1 to 100000'`;
    - `'streak must be 1 to 20 integers from 100 to 10000'`;
    - `'featureSoldiers.multWeights must have one row per tier, each as long as multValues and summing to 1000000'`.

- [ ] **Step 4: Update the spec JSON and page consumers; run everything**
  - Update the spec JSON to the neutral values, and the page consumers of the renamed fields.
  - Run `npx vitest run && npx tsc --noEmit` and the four browser tools as in Task 1. Expected: all pass.

- [ ] **Step 5: Gate: identical rounds**

Run: `node tools/simulate.mjs 20000000 1 --caps=1000000`. Expected: output identical to Task 1's (same seed, neutral mechanics, the same draws in the same order).

- [ ] **Step 6: Commit**

`git commit -m "Kill streak, per-tier boost tables, purple chest by world and bought rounds in the engine (neutral values: rounds unchanged)"`, plus the trailer.

---

### Task 3: V6.1 values and the RTP measurement

**Files:**
- Modify: `server/legion-rules.ts` (`RULES`), `spec/undead-legion-settings.json`, `tests/draws.ts` and the tests that assert V5.9 figures
- Create: `docs/rtp/2026-12-11-v6.1.md`
- Modify: `docs/rtp/2026-12-11-one-soldier.md` (a "Superseded" line)
- Test: `tests/legion-rules.test.ts`

**Interfaces:**
- Produces: `tests/draws.ts` exports `V59: Rules`, a frozen copy of Task 2's `RULES` (the V5.9 values with neutral mechanics). `QUIET` derives from `V59`. Every existing test that asserts a V5.9 figure (soldier stats, a 43-pay monster, crit 5%) plays under `V59`, so its numbers stay meaningful. New tests of V6.1 behaviour use `RULES`.
- Produces: `RULES` with the spec's V6.1 tables, verbatim.
  - `spec/undead-legion-settings.json` has `notes.source` naming the PDF.
  - `notes.targets`: `{ rtpTotal: 94.89, rtpNormal: 66.38, rtpFeature: 28.51, buyMean: [90.1, 235.0, 486.3], buyRtp: [94.9, 94.7, 94.8] }`.

- [ ] **Step 1: Write the failing tests: the PDF's redundant columns**

```ts
it('V6.1: opening rows total 12.48 / 7.26 / 2.96%, soldiers 22.70%, Feature Spin 0.09%', () => {
  expect(RULES.opening.soldier.map((r) => r.reduce((a, b) => a + b))).toEqual([124_800, 72_600, 29_600])
  expect(RULES.opening.feature.reduce((a, b) => a + b)).toBe(900)
})
it('V6.1: Feature Spin pay = round(HP ÷ 150 × 0.6576) to hundredths, for all 25', () => {
  for (const m of RULES.monsters.feature) expect(m.pay).toBe(Math.round(m.hp * 6576 / 15_000))  // HP ÷ 150 × 0.6576, in hundredths
})
it('V6.1: per-kill gold odds 8.950 / 5.012 / 2.506 / 0.985 / 0.358 / 0.090%', () => {
  expect(RULES.chests.gold.map((g) => Math.round(RULES.chests.goldPpm * g.weight / PPM / 100) / 100)).toEqual([8.95, 5.01, 2.51, 0.98, 0.36, 0.09])
})
it('V6.1: per-kill heal odds 11.25 / 7.50 / 3.50 / 2.00 / 0.75%', () => {})
it('V6.1: boosts by tier, streak, crit 8%, protection 2 / 5, prices 95 / 248 / 513', () => {
  expect(RULES.featureSoldiers.multWeights).toEqual([[600000, 250000, 100000, 50000, 0, 0], [260000, 400000, 220000, 90000, 30000, 0], [0, 110000, 350000, 300000, 150000, 90000]])
  expect(RULES.streak).toEqual([100, 100, 110, 125, 150, 200])
  expect(RULES.critPpm).toBe(80_000)
  expect(RULES.protectedKills).toEqual({ normal: 2, feature: 5 })
  expect(RULES.buyFeature).toEqual({ enabled: true, price: [95, 248, 513] })
})
```

The Feature Spin pay formula gives exactly the spec's list, 33 … 405. It was checked against the PDF on 2026-12-11.

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run tests/legion-rules.test.ts`. Expected: FAIL.

- [ ] **Step 3: Copy the tables**

Copy the spec's "Tables" section into `RULES` and the spec JSON, verbatim in the spec's units. Tests that relied on V5.9 values (soldier HP, pays, crit) keep using rules they build themselves, such as `QUIET` or `withRules`, so they stay meaningful.

- [ ] **Step 4: Run everything**

Run `npx vitest run && npx tsc --noEmit` and the four browser tools. Expected: all pass.

- [ ] **Step 5: Measure**

```
node tools/simulate.mjs 100000000 1
node tools/simulate.mjs 10000000 1 --buy=1
node tools/simulate.mjs 10000000 1 --buy=2
node tools/simulate.mjs 10000000 1 --buy=3
```

Expected: total, normal and Feature Spin within 3 se of 94.89 / 66.38 / 28.51. Buy means within 3 se of 90.1 / 235.0 / 486.3. Buy RTP at most 95% for every tier.

If any figure misses, stop and report BLOCKED with the output. Do not change a value.

- [ ] **Step 6: Write the RTP report**

Write `docs/rtp/2026-12-11-v6.1.md` in the style of `docs/rtp/2026-12-11-one-soldier.md`. Include:
- the commands and outputs;
- a table of measured against V6.1 against the gap in se;
- the cash RTP at the smallest bet and its cost against the exact RTP;
- the buy buckets against §01's buckets;
- the cap hits.

Add a "Superseded by `2026-12-11-v6.1.md`" line to `2026-12-11-one-soldier.md`.

- [ ] **Step 7: Commit**

`git commit -m "V6.1 tables; measured RTP <total>% (normal <n>% / Feature Spin <f>%), Buy Feature <r1>/<r2>/<r3>%"`, plus the trailer.

---

### Task 4: Server: V6.1 tables, Buy Feature spins with a stored cost

**Files:**
- Modify: `server/db.ts`, `server/rules-store.ts`, `server/spins.ts`, `server/legion-api.ts` (header comment), `tests/spins.test.ts`, `tests/server.test.ts`, `tests/helpers.ts`

**Interfaces:**
- Consumes: `playRound(…, { buy })` and `RoundResult.buy` (Task 2); `payoutCents` (Task 1).
- Produces:
  - **Tables:** `legion_spins_v2` (the columns of `legion_spins` plus `buy smallint` (null or 1..3) and `cost bigint not null`) and `legion_rules_revisions_v2`. The V5.9 tables are neither read nor dropped.
  - **`SpinView`** gains `buy: 1 | 2 | 3 | null` and `cost: number` (cents).
  - **`spins.spin(playerId, { key, bet, buy? })`**:
    - `buy` absent or null makes a spin.
    - With 1..3 and `buyFeature.enabled`, it inserts `cost = bet × price[buy−1]` from the snapshot.
    - With `buyFeature.enabled` false: `HttpError(400, "Buy Feature isn't available", 'buy_off')`.
    - Any other `buy` value: `bad_spin`.
  - **Debit and refund:**
    - The debit amount is the stored `cost`.
    - A refund (round too long, or a snapshot failing `checkRules`) pays back `cost`.
  - **`rules.live()`** returns the defaults (version = the newest row's version) when the newest row fails `checkRules`.
  - **Clean rules:** `clean()` lists the V6.1 `Rules` keys.

- [ ] **Step 1: Write the failing tests** (`tests/spins.test.ts`)

```ts
it('a buy of tier 2 at bet 100 debits 24,800 cents once and plays a tier-2 Feature Spin with 2 soldiers', () => {})
it('a buy with Buy Feature off is refused 400 buy_off and nothing is debited', () => {})
it('a buy the balance cannot cover is void (insufficient_balance) and charges nothing', () => {})          // Review Focus 1
it('a resent buy key after the prices changed returns the original spin, charged its stored cost once', () => {}) // Review Focus 2
it('a refunded buy pays back its cost', () => {})
it('a debiting spin whose snapshot fails checkRules is refunded its cost', () => {})
it('live rules fall back to the defaults when the newest revision fails checkRules', () => {})
```

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run tests/spins.test.ts tests/server.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement the Interfaces above**

Rename every query's table to the `_v2` name. Update the header comments of `spins.ts` and `legion-api.ts` to describe `buy`, `cost` and `buy_off`.

- [ ] **Step 4: Run everything**

Run `npx vitest run && npx tsc --noEmit` and `node tools/e2e-test.mjs`. Expected: all pass.

- [ ] **Step 5: Commit**

`git commit -m "Server: V6.1 tables v2, Buy Feature spins charged a cost fixed at insert, buy_off when switched off"`, plus the trailer.

---

### Task 5: Page logic: buys, results against the cost, the V6.1 paytable

**Files:**
- Modify: `src/local-backend.js`, `src/server-backend.js`, `src/rounds.js`, `src/playback.js`, `src/history.js`, `src/game.js` (`paytableRows`), `src/paytable.js`, `src/strings.js`
- Test: `tests/local-backend.test.ts`, `tests/rounds.test.ts`, `tests/playback.test.ts`, `tests/game.test.ts`, `tests/server-backend.test.ts`

**Interfaces:**
- Consumes: `SpinView.buy` and `cost` (Task 4); the server's `buy_off`.
- Produces:
  - **Backends:** `backend.spin({ key, bet, buy? })` on both backends. The local one mirrors the server: cost, `buy_off`, `insufficient_balance`.
  - **`rounds.buy(tier: 1 | 2 | 3): Promise<boolean>`:** like `spin()`, but refused unless idle, not in Auto, Buy Feature enabled in `st.rules`, and `st.shown >= st.bet × price`.
    - A `buy_off` reply sets the line `S.buyOff`, refetches `me()`, and leaves the round idle.
  - **`settledBalance(balance, spin, before)`** uses `spin.cost ?? spin.bet`.
  - **`resultLine(spin)`:**
    - refund;
    - big (payout ≥ 100 × bet);
    - win (payout ≥ cost);
    - `{ text: S.wonBack(coins), kind: 'info' }` (0 < payout < cost);
    - loss.
    - No jingle for `info`.
  - **`openingText(o, buy)`:** "Buy · Feature Spin T2" for a buy; history shows the cost for a buy.
  - **`paytableRows(rules)`** adds:
    - `streak: string[]` ("×1.10");
    - `featureBoosts: { values: string[], tiers: string[][] }`;
    - `chests.feature: { normal, feature, tiers }`;
    - `buy: { enabled, prices: number[] } | null`.
  - **Strings:**
    - `S.buy = 'Buy'`, `S.buyTitle = 'Buy Feature'`;
    - `S.buyNote = 'Feature Spin wins vary widely: most buys win back less than their price.'`;
    - `S.buyOff = "Buy Feature isn't available right now."`;
    - `S.wonBack = (c) => \`Won back ${c}\``;
    - `S.buyOpening = (t) => \`Buy · Feature Spin T${t}\``.

- [ ] **Step 1: Write the failing tests**

```ts
// tests/local-backend.test.ts
it('a local buy of tier 1 at bet 100 costs 9,500 cents and plays a tier-1 Feature Spin', async () => {})
it('a V5.9 save (undead-legion-local-v1) and V5.9 test rules are ignored: a fresh 1,000,000-coin V6.1 game', async () => {}) // Review Focus 4
// tests/rounds.test.ts
it('buy(2) sends { key, bet, buy: 2 }, shows balance − cost while it plays, and settles to balance − cost + payout', async () => {})
it('buy is refused while Auto runs and when the shown balance is below the cost', async () => {})
it('a buy_off reply shows S.buyOff, refetches me(), and plays nothing', async () => {})                 // Review Focus 3
// tests/playback.test.ts
it('resultLine: payout 4,000 on a 9,500 cost is "Won back 40" (info, no win); ≥ cost is a win', () => {})
// tests/game.test.ts
it('paytableRows shows the streak ×1.10 … ×2.00, the boost table by tier and the buy prices', () => {})
```

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run tests/local-backend.test.ts tests/rounds.test.ts tests/playback.test.ts tests/game.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement the Interfaces above**

The paytable shows these sections:
- the V6.1 odds with 4-decimal percents;
- the streak line;
- the boost table (3 rows × 6 columns, "—" for 0%);
- the purple chest per world;
- a Buy Feature section: tier, soldiers, price ×, "off" when disabled.

- [ ] **Step 4: Run everything**

Run `npx vitest run && npx tsc --noEmit` and `node tools/legion-test.mjs`. Expected: all pass.

- [ ] **Step 5: Commit**

`git commit -m "Page: buys on both backends, results judged against the cost, the V6.1 paytable and history"`, plus the trailer.

---

### Task 6: Buy Feature UI

**Files:**
- Modify: `index.html` (a `<button id="buy-btn">` inside `<main>`), `src/ui.js`, `src/main.js`, `src/style.css`, `tools/legion-test.mjs`, `tools/e2e-test.mjs`

**Interfaces:**
- Consumes: `rounds.buy(tier)`, `paytableRows(rules).buy`, and the strings (Task 5).
- Produces:
  - `placeBuy(layout)` in `src/ui.js`. It puts `#buy-btn` at the reel frame's top-right corner, centred on the corner (from `layout.reels`, in CSS px).
  - `render(v)` takes `v.buy: { shown, enabled }`. `shown` is the rules enabling Buy Feature with no watch round on screen; `enabled` is the same as `canSpin`.
  - `openBuy({ prices, bet, balance, perTier }, onBuy)` in `src/ui.js`. It opens the modal with three rows: "Tier T · N soldiers · price× · cost coins", each with a "Buy" button, disabled when `balance < bet × price`. Then `S.buyNote`.
  - `main.js` wires `on.buy` → `openBuy`, and the row button → `closeModal(); game.buy(t)`.

- [ ] **Step 1: Write the failing browser checks** (`tools/legion-test.mjs`, a new group "Buy Feature")
  - BUY shows over the reel frame and lies inside the viewport at 320×568, 390×844 and 844×390.
  - Its dialog lists 3 tiers at 95× / 248× / 513× and costs 95 / 248 / 513 coins at bet 1.
  - Buying tier 2 takes 248 coins and plays a tier-2 Feature Spin with 2 soldiers.
  - At a balance of 200 coins, tier 2 and tier 3 are disabled.
  - Test rules with `buyFeature.enabled` false hide BUY.
  - Screenshot: `shots/game-buy-390x844.png`.
  - `tools/e2e-test.mjs`: a server-mode buy of tier 1 at bet 1 makes the stand-in platform record one debit of 9,500 cents.

- [ ] **Step 2: Run and see them fail**

Run: `source tools/env.sh && node tools/legion-test.mjs`. Expected: FAIL on the new group.

- [ ] **Step 3: Implement the Interfaces above**

BUY hides while a round plays, in watch mode, and when rules disable it. The layout check (`layoutProblems`) must also accept BUY, so BUY must not overlap the reels' symbols or the line.

- [ ] **Step 4: Run all browser tools and unit tests**

Expected: all pass.

- [ ] **Step 5: Commit**

`git commit -m "Buy Feature button and dialog: three tiers at their price and cost, disabled when the balance can't cover one"`, plus the trailer. Force-add the new screenshot.

---

### Task 7: Game feel tied to the new rules

**Files:**
- Modify: `src/playback.js`, `src/scene.js`, `src/sfx.js`, `src/main.js` (beat sounds), `src/strings.js`
- Test: `tests/playback.test.ts`, `tests/scene.test.ts`

**Interfaces:**
- Consumes: `kill.streak` and `kill.mult`, `end.spent`, and `summon.soldier.hpMult` / `atkMult` (Task 2).
- Produces:
  - **SceneState** gains `streak` (the current soldier's kill count).
    - `apply` sets it from `kill.streak`; to 0 on an unqueued summon and on `takeover`.
    - It saves the count in `paused` on `enterFeature` and restores it on `exitFeature`.
  - **Beat lengths:** `beatMs(ev)` gives `enterFeature` 2000 / 2600 / 3200 ms by `ev.tier`.
  - **`sfx.boostBig()`:** a stronger chime, played by main.js's beat sounds when a summon's boost is ≥ 1000 hundredths.
  - **Scene:**
    - the streak popup "×1.25" on kill beats with `mult > 100`;
    - "Streak N" under the stage label while `streak ≥ 2`;
    - boost popups ≥ ×10 drawn purple-gold and 1.3× larger;
    - in the feature world, every summon (queued too) rises from a hellfire burst at its spot;
    - the end banner's celebration only when `total ≥ spent`.
  - **Strings:** `S.streak = (n) => \`Streak ${n}\``.

- [ ] **Step 1: Write the failing tests**

```ts
// tests/playback.test.ts
it('streak follows the current soldier: kill sets it, takeover resets it, Feature Spin keeps the normal soldier's', () => {})
it('enterFeature lasts 2000 / 2600 / 3200 ms for tiers 1 / 2 / 3', () => {
  expect([1, 2, 3].map((tier) => beatMs({ e: 'enterFeature', tier }))).toEqual([2000, 2600, 3200])
})
// tests/scene.test.ts
it('renders kill beats with a streak, summons with ×12 boosts and a hellfire burst, and an end below its spent without throwing', () => {})
```

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run tests/playback.test.ts tests/scene.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement the Interfaces above**

- [ ] **Step 4: Run everything**

Run `npx vitest run`, `node tools/legion-test.mjs` and `node tools/perf-check.mjs`. Expected: all pass, with the median frame ≤ 33 ms.

Take screenshots with `node tools/shot.mjs` of a tier-3 entry with three soldiers rising from hellfire, and a kill beat showing a streak.

- [ ] **Step 5: Commit**

`git commit -m "Game feel: streak counter, purple-gold big boosts, hellfire entrances by tier, no celebration below the cost"`, plus the trailer.

---

### Task 8: Stand-in admin page and docs for V6.1

**Files:**
- Modify: `src/admin-model.js`, `src/admin.js`, `admin.html`, `src/admin.css`, `tools/admin-test.mjs`, `tests/admin-model.test.ts`, `tests/admin.test.ts`
- Modify: `README.md`, `docs/deploy.md`, `docs/superpowers/specs/2026-12-10-undead-legion-design.md` (a header line pointing to the V6.1 spec)

**Interfaces:**
- Consumes: the V6.1 `Rules` (Tasks 2–3); `simulate` with `buy` (Task 2).
- Produces:
  - **Field units:** `toForm` / `fromForm` round-trip every V6.1 field. They add units `'ppm'` (shown as a percentage with up to 4 decimals) and `'bool'` (a checkbox), and grids for the per-tier boost weights (3 × 6) and the streak (6).
  - **Simulation panel:** offers "Normal spins" or "Buy tier 1/2/3", and shows the buy mean and RTP against `notes.targets`.

- [ ] **Step 1: Write the failing tests**
  - `tests/admin-model.test.ts`: `fromForm(toForm(RULES))` deep-equals `RULES`, in V6.1 key order.
  - `tools/admin-test.mjs`: switching Buy Feature off and saving hides BUY in the game tab, and a buy-tier-1 simulation shows a mean and an RTP.

- [ ] **Step 2: Run and see them fail**

- [ ] **Step 3: Implement the Interfaces above**

- [ ] **Step 4: Update the docs**
  - README: the rules summary, units, Buy Feature, the RTP table from `docs/rtp/2026-12-11-v6.1.md`, and the storage keys.
  - `docs/deploy.md`: the curl example's `jq` path for switching Buy Feature off (`.buyFeature.enabled = false`), and the `_v2` tables.

- [ ] **Step 5: Run everything**

Run `npx vitest run`, `npx tsc --noEmit` and all four browser tools. Expected: all pass.

- [ ] **Step 6: Commit**

`git commit -m "Stand-in admin edits every V6.1 field and simulates buys; README and deploy guide for V6.1"`, plus the trailer.
