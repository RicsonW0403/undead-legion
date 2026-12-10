# Undead Legion — Plan A: rules, engine, simulator and server

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the headless half of Undead Legion. It has three parts:
- the rules module and the round engine, which plays a whole spin from a draw function and emits an event script;
- a seeded simulator that measures RTP;
- a game server that debits a bet, plays the round, stores it, and pays through game-hub's wallet.

All of it runs and is verified without a browser.

**Architecture:** This is scratch-card's architecture (copied from `/home/pc/orca/projects/scratch-card` at HEAD) with the card replaced by a spin. There is one pure rules-and-engine layer in `server/` (`legion-rules.ts`, `reels.ts`, `engine.ts`), shared by the server, the tools and (in Plan B) the page. The engine is integer-only, has no I/O, and takes an injected labelled `draw(n, label)`, so tests can force any branch: a 0.29% chest, a crit, a cap hit. The server computes the whole round at spin time, after the debit is confirmed, and credits the payout once.

**Tech Stack:** The same pins as scratch-card's `package.json`:
- Node ≥ 24 running `.ts` directly;
- TypeScript 6.0.3;
- postgres.js 3.4.9;
- vitest 5.1.0 with embedded-postgres 17.11.0-beta.19;
- Vite ^8.4.0, which Plan B needs; it is installed here so the config is the template's.

**Spec:**
- `docs/superpowers/specs/2026-12-10-undead-legion-design.md`: the design, rules R1–R13, the event script and readings (a)–(j);
- `spec/undead-legion-settings.json`: every table as integers;
- the source docx, `/home/pc/orca/projects/undead-legion/.orca/drops/Undead_Legion_V5.9_R2.docx`, which is git-ignored;
- game-hub's spec, Contracts 1–3 (`/home/pc/orca/projects/game-hub/docs/superpowers/specs/2026-12-09-game-hub-design.md`).

The design document wins over this plan.

**Sources to copy from** (copy and adapt; never import across repos):
- `/home/pc/orca/projects/scratch-card` at HEAD. Copy these files, renaming `scratch` → `legion` and `scratch-card` → `undead-legion`:
  - `package.json`, `tsconfig.json`, `vite.config.ts`, `.gitignore`;
  - `server/{http,ratelimit,db,app,api,index,platform-client,sessions,rules-store,admin-api}.ts`;
  - `server/cards.ts` (the template for `spins.ts`) and `server/scratch-api.ts` (the template for `legion-api.ts`);
  - `scripts/dev-db.ts`, `tests/{global-setup,helpers,fake-platform}.ts`;
  - `seeded()` from `server/scratch-rules.ts`.
- Do not copy scratch-card's reveal flow, its 10-minute auto-reveal, the `unrevealed` status or `autoRevealMs`. A spin settles at once.

## Global Constraints

- `engines.node` is `>=24`. The Vite dev server runs on port **5178** with `strictPort: true`. `scripts/dev-db.ts` defaults to port **54333**, with user and database `legion`.
- Identifiers:
  - game id `undead-legion`;
  - table prefix `legion_`, schema advisory lock `'legion_schema'`;
  - player API prefix `/api/legion/`;
  - wallet `ref` `undead legion spin <id>`;
  - tx ids `bet:<tx_ref>` and `win:<tx_ref>`, with `tx_ref` random per spin as in scratch-card.
- Environment variables: `DATABASE_URL` (or `DATABASE_URL_UNPOOLED`), `PLATFORM_URL`, `PLATFORM_GAME_KEY`, `ADMIN_SERVICE_KEY`. Optionally `RATE_LIMIT_PER_MIN`, `TRUST_PROXY`, `PORT`. Never use another game's or game-hub's database.
- Units, as in the design's "Units" section:
  - probabilities are integer bp out of 10,000;
  - pays, multipliers and totals are integer hundredths of the bet;
  - money is integer cents.
  - No floating point in `server/` except the statistics in `server/simulate.ts`.
- Bet steps (cents): `[100, 200, 300, 400, 500, 600, 800, 1000, 1500, 2000, 2500]`. Payout cents = `floor(bet × total / 100)`.
- Every table value is exactly as in `spec/undead-legion-settings.json`. Stage multipliers are m_6..m_10 = 130, 169, 220, 286, 371, computed as `roundHalfUp(130^(s−5) / 100^(s−6))` with BigInt, never by compounding rounded values.
- Spin statuses: `debiting` → `paying` → `settled`, `debiting` → `settled` (payout 0), or `debiting` → `void`.
- Code style is the template's:
  - `server/*.ts` and `tests/*.ts`: no semicolons, single quotes, type stripping only (no enums, no parameter properties);
  - `tools/*.mjs`: as scratch-card's.
- Commits: full-sentence messages that describe behaviour, ending with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Work on `master`. Never push.

## Review Focus

1. **The draw order changes between recording and not recording.** The simulator plays rounds without events and the server plays them with events. Reels must use a separate `reelDraw`, so the same `draw` seed gives the same total either way. Test: Task 4, `record does not change the round`.
2. **A round that reaches the cap mid-chest or inside Feature Spin.**
   - It must pay exactly `maxWin`, emit one `end` with `capped: true`, and roll nothing after that.
   - The normal and Feature Spin subtotals must still sum to the total.
   - Tests: Task 3 (cap on a kill), Task 3 (cap on a gold chest), Task 4 (cap inside Feature Spin).
3. **Protection with a reinforcement or a weak soldier.**
   - A protected draw never returns a config whose scaled HP exceeds the current attack.
   - With no legal config the draw is a normal one, with no crash and no forced kill.
   - A takeover keeps the monster's remaining HP.
   - Tests: Task 3 (`protected draw`), Task 4 (`takeover keeps the monster`).
4. **Bad admin rules that would never end, or overflow.**
   - `checkRules` refuses zero attack, zero pay, growth below 100, bp tables not summing to 10,000, and multipliers that are not multiples of 100.
   - It refuses any bet step × `maxWin` / 100 above 10^12.
   - The engine throws past its kill bound instead of looping.
   - Tests: Task 1 (`checkRules`), Task 3 (`kill bound`).
5. **A lost spin request or a wallet failure.**
   - The same `key` returns the first spin, and concurrent same-key requests debit once.
   - A credit failure leaves the spin `paying` until `settlePending` pays it once.
   - A spin under old rules keeps its snapshot.
   - Tests: Task 7.

---

## File map

| File | Responsibility | Task |
|---|---|---|
| `package.json`, `tsconfig.json`, `vite.config.ts`, `.gitignore` | scaffold | 1 |
| `server/legion-rules.ts` | `Rules` type, `RULES`, `checkRules`, `stageMult`, `scaledMonster`, `pickWeighted`, `seeded`, `Draw`/`Label` types | 1 |
| `server/reels.ts` | R13 layout and read-back | 2 |
| `server/engine.ts` | `playRound`: R1–R12 and the event script | 3, 4 |
| `server/simulate.ts`, `tools/simulate.mjs`, `docs/rtp/2026-12-10-v5.9-r2.md` | Monte Carlo statistics, CLI, measured report | 5 |
| `server/{http,ratelimit,db,app,api,index,platform-client,sessions}.ts`, `scripts/dev-db.ts`, `tests/{global-setup,helpers,fake-platform}.ts` | server foundation, sessions | 6 |
| `server/rules-store.ts`, `server/spins.ts`, `server/legion-api.ts` | rules revisions, spins, player API | 7 |
| `server/admin-api.ts` | admin rules endpoints | 8 |

---

### Task 1: Scaffold and the rules module

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `.gitignore`, `server/legion-rules.ts`
- Test: `tests/legion-rules.test.ts`
- Already present: `spec/undead-legion-settings.json`. Do not edit it.

**Interfaces:**
- Produces (`server/legion-rules.ts`):
  ```ts
  export const BP = 10_000
  export type Label = 'opening' | 'featureTier' | 'soldierType' | 'soldierLevel' | 'hpMult' | 'atkMult'
    | 'protected' | 'tier' | 'config' | 'crit' | 'heal' | 'healAmount' | 'gold' | 'goldMult' | 'featureChest' | 'reel'
  export type Draw = (n: number, label: Label) => number          // uniform integer in [0, n)
  export interface Weighted { value: number; weight: number }      // weight in bp
  export interface Monster { tier: number; hp: number; pay: number } // tier 1..5; pay in hundredths
  export interface Rules {
    maxWin: number; betSteps: number[]
    opening: { soldier: number[][]; feature: number[]; blank: number }   // soldier[type 0..2][level−1], feature[tier−1]; bp
    soldiers: { hp: number; atk: number[] }[]                           // index = type 0 Footman, 1 Armoured, 2 Death Knight
    featureSoldiers: { type: number[]; level: number[]; mults: Weighted[] }
    featureTierFromChest: number[]
    critBp: number
    protectedKills: { normal: number; feature: number }
    stageLength: { normal: number; feature: number }
    stageWeights: number[][]                                            // stages 1..5 × tiers 1..5
    growth: number                                                      // hundredths, 130
    monsters: { normal: Monster[]; feature: Monster[] }                 // 25 each, tier-major, table order
    chests: { healBp: number; heal: Weighted[]; goldBp: number; gold: Weighted[]; featureBp: number }
  }
  export const RULES: Rules
  export function checkRules(rules: unknown): string[]                  // [] = valid
  export function roundHalfUp(num: bigint, den: bigint): number
  export function stageOf(kills: number, length: number): number         // floor(kills / length) + 1
  export function stageMult(rules: Rules, stage: number): number         // 100 for stage ≤ 5; cached per growth
  export function tierWeights(rules: Rules, stage: number): number[]    // stageWeights row, or [2000 ×5] from stage 6
  export function scaledMonster(rules: Rules, world: 'normal' | 'feature', index: number, stage: number): Monster
  export function pickWeighted(weights: number[], r: number): number     // index whose cumulative range holds r
  export function seeded(seed: number): (n: number) => number            // copy scratch-card's
  export function seededDraw(seed: number): Draw                        // seeded(seed) ignoring the label
  ```

- [ ] **Step 1: Scaffold.**
  - Copy scratch-card's `package.json` (name `undead-legion`), `tsconfig.json`, `.gitignore` and `vite.config.ts`, with port 5178.
  - Until Task 6, leave out the `gameApi` plugin, its imports, `test.globalSetup` and the test timeouts, as scratch-card's Task 1 did.
  - Run `npm install`.
- [ ] **Step 2: Write the failing tests** in `tests/legion-rules.test.ts`:
  - `RULES matches the spec JSON`: `RULES` deep-equals `spec/undead-legion-settings.json`'s `rules` object, which is already in the exact `Rules` shape. Its `notes` object holds only the source, the targets and the stage-multiplier check, and is not part of `Rules`.
  - `bp tables sum to 10,000`: opening (all 13 entries), each stage row, type, level, mults, tier-from-chest, heal and gold.
  - `stage multipliers`: `stageMult(RULES, s)` is 100 for s = 1..5 and 130, 169, 220, 286, 371 for s = 6..10. Stage 11 is 483 (1.3^6 = 4.826809).
  - `scaledMonster`:
    - stage 1 of `normal` index 0 is `{ tier: 1, hp: 50, pay: 43 }`;
    - stage 6 of `normal` index 0 is `{ hp: 65, pay: 56 }` (50 × 1.30 = 65; 43 × 1.30 = 55.9 → 56);
    - stage 10 of `feature` index 24 is `{ hp: 3424, pay: 3773 }` (923 × 3.71 = 3424.33; 1017 × 3.71 = 3773.07).
  - `tierWeights(RULES, 2)` is `[1887, 2453, 1887, 1887, 1886]`, and `tierWeights(RULES, 6)` is `[2000 ×5]`.
  - `pickWeighted([1220, 645], 1219) === 0`, `pickWeighted([1220, 645], 1220) === 1`.
  - `stageOf(0,3) === 1`, `stageOf(2,3) === 1`, `stageOf(3,3) === 2`, `stageOf(4,5) === 1`, `stageOf(5,5) === 2`.
  - `checkRules(RULES)` is `[]`. Each single fault on a `structuredClone` gives a non-empty result:
    - a non-object;
    - an opening table not summing to 10,000;
    - a stage row with 4 entries;
    - a soldier attack of 0;
    - a monster pay of 0;
    - a monster list that is not 25 entries, tier-major 1..5 × 5;
    - growth 99;
    - a mult of 250 (not a multiple of 100) or below 100;
    - a gold mult below 100;
    - `critBp` above 10,000;
    - negative `protectedKills`;
    - `stageLength` 0;
    - `maxWin` 0 or above 10,000,000;
    - bet steps that are empty, unsorted, duplicated, not multiples of 100, or more than 30;
    - `max(betSteps) × maxWin / 100 > 10^12`.
- [ ] **Step 3: Run** `npx vitest run tests/legion-rules.test.ts`. Expect FAIL (module missing).
- [ ] **Step 4: Implement** the module. Its header comment says it is shared by the server, the page and the tools, and that all units are integers (design "Units").
- [ ] **Step 5: Run** the test file and expect PASS. Run `npx tsc --noEmit` and expect it to be clean.
- [ ] **Step 6: Commit** with the message "Undead Legion rules: the V5.9-R2 tables as integer bp and hundredths, stage multipliers from the exact power, weighted picks and rule checks".

---

### Task 2: Reels

**Files:**
- Create: `server/reels.ts`
- Test: `tests/reels.test.ts`

**Interfaces:**
- Consumes: `Draw` (Task 1).
- Produces:
  ```ts
  export const SYMBOLS = ['footman', 'armoured', 'deathKnight', 'portal', 'skull', 'tombstone'] as const
  export type ReelResult = { kind: 'soldier'; type: 0 | 1 | 2; level: 1 | 2 | 3 } | { kind: 'feature'; tier: 1 | 2 | 3 } | { kind: 'blank' }
  export function layoutReels(result: ReelResult, draw: Draw): number[]   // 9 symbol indexes, row-major; every draw labelled 'reel'
  export function readReels(cells: number[]): ReelResult                  // throws Error('invalid reels')
  ```
  The algorithm is R13 in the design.
  - The count draw is uniform over the level's range.
  - Fill draws are uniform over the open symbols.
  - The Fisher–Yates shuffle uses `draw(i + 1, 'reel')`.
  - `readReels` throws on any of these:
    - not exactly 9 cells;
    - a symbol outside 0..5;
    - two symbols at ≥ 3;
    - portals at 6 or more;
    - a filler symbol (4 or 5) at ≥ 3.

- [ ] **Step 1: Write the failing tests:**
  - For seeds 1–2000 and every `ReelResult`, `readReels(layoutReels(r, seededDraw(s)))` deep-equals `r`.
  - Every other symbol appears ≤ 2 times.
  - Over seeds 1–3000 the L1 soldier's match count takes each of 3, 4 and 5 at least 800 times.
  - `readReels` throws for 8 cells, two triples, 6 portals and three skulls.
  - The same seed gives the same cells.
- [ ] **Step 2: Run** the tests and expect FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the tests and expect PASS.
- [ ] **Step 5: Commit** with the message "Reels: the result drawn first, its symbol shown 3–5, 6–8 or 9 times (portals 3–5 for Feature Spin), every other symbol at most twice".

---

### Task 3: The engine, normal world

**Files:**
- Create: `server/engine.ts`
- Test: `tests/engine.test.ts`, plus `tests/draws.ts` (test helper)

**Interfaces:**
- Consumes: Tasks 1 and 2. The `RoundEvent` and `SoldierView` types are copied verbatim from the design's "Event script" into `engine.ts` and exported.
- Produces:
  ```ts
  export interface RoundResult {
    total: number; normal: number; feature: number; capped: boolean     // hundredths of the bet
    opening: ReelResult; kills: number; featureEntries: number; reinforcements: number
    events: RoundEvent[] | null                                         // null unless record
  }
  export function playRound(rules: Rules, draw: Draw, opts?: { record?: boolean; reelDraw?: Draw }): RoundResult
  export function payoutCents(bet: number, total: number): number      // floor(bet × total / 100), R11
  ```
  - `reelDraw` is required when `record` is true (throw otherwise). Reel layout never calls `draw`.
  - The engine throws `Error('round too long')` past `rules.maxWin + 1` kills (R12).
  - In this task the Feature Spin chest and the opening Feature Spin tiers are handled by stubs that throw `Error('feature not implemented')`. Task 4 replaces them.
- Test helper `tests/draws.ts`:
  ```ts
  export function forced(plan: Partial<Record<Label, number[]>>, fallback: Draw = seededDraw(1)): Draw & { left(): Partial<Record<Label, number[]>>; log: Label[] }
  export const QUIET: Rules   // RULES with healBp, goldBp and featureBp set to 0
  ```
  - Each call with a label that has queued values shifts the next one, which must be `< n` or the helper throws. Otherwise the call goes to `fallback`.
  - `left()` reports what was never consumed, so tests can assert that a forced branch was actually reached.
  - `log` lists every label drawn, in order, so tests can assert that nothing was drawn after a given event.
  - Tests that are not about chests use `QUIET` (a clone of `RULES` with no chests), so no random heal or gold changes their scripts.

- [ ] **Step 1: Write the failing tests.** Every test uses `forced` and makes every branch it names explicit.
  - **Blank:** `opening: [9999]` → total 0, events `[reels, end]`, `opening.kind === 'blank'`.
  - **Protected first kill (R5).**
    - Footman L1 (`opening: [0]`, attack 50): the only legal stage-1 config is index 0 (HP 50).
    - The first `monster` event has `protected: true` and `hp: 50`.
    - The first `hit` kills with `crit: false`, and no `crit` draw is consumed (h).
  - **Protected weights (e).**
    - A soldier with attack 140 (Footman L2, `opening: [1220]`) has 4 legal configs: tier 1 indexes 0–3 (HP 50, 75, 125, 130). HP 150 and every tier-2 HP are above 140.
    - They get 2500 bp each, so `protected: [2499]` → config 0, and `[2500]` → config 1.
    - Separately, unit-test the exported helper `protectedWeights(rules, world, stage, atk): { index: number; bp: number }[]` with attack 300 (Armoured L3). Its legal set is tier 1 (5), tier 2 (5) and tier 3 index 10 (HP 300): 11 configs at equal weight, 909 bp each (909 × 11 = 9999). The leftover 1 bp goes to the lowest pay, config 0 (pay 43), which gets 910.
  - **No legal config:**
    - Feature Spin and later stages are covered in Task 4.
    - Here, `protectedWeights` with attack 49 returns `[]`, and `playRound` then uses the `tier` and `config` labels with `protected: false`.
  - **Combat (R6, a).**
    - On `QUIET`, force a Footman L1 past protection (kills = 1, stage 1). The `tier` label draws over bp, so force the second monster with `tier: [8000]` (tier 5 at stage 1) and `config: [0]` (HP 520). Force `crit: [500]` (no crit).
    - Script: hit 50 → monster 470 → counter 470 → soldier −370 → `fall`, then `end`. Events: `hit{dmg:50, monsterHp:470, crit:false}`, `counter{dmg:470, soldierHp:-370}`.
  - **Crit:** the same setup with `crit: [499]` → `hit{crit:true, monsterHp:0}`, then `kill`.
  - **Chests (R7, b).**
    - Each test uses `QUIET` with only the chest under test switched on (`healBp` or `goldBp` back to 2000). `featureBp` stays 0, so no kill can reach Task 3's Feature Spin stub.
    - Heal: `heal: [0]`, `healAmount: [9999]` on the first kill → `heal{amount:350, soldierHp:450}`.
    - Gold: `gold: [0]`, `goldMult: [9999]` (×20) on a 43-pay kill → `gold{mult:2000, extra:817, total:860}`, since 43 × 19 = 817.
    - Order: on `RULES` with `forced({ heal: [9999], gold: [9999], featureChest: [9999] })`, the first kill's `log` reads `heal`, `gold`, `featureChest` in that order. End the round straight after by forcing a monster that kills the soldier.
    - Chest draws come in the order heal, gold, featureChest. Assert this with `left()` and with a draw-log wrapper.
  - **Stage scaling.** After 15 kills (forced), the 16th monster is stage 6. Its `hp` and `pay` equal `scaledMonster(RULES,'normal',i,6)`.
  - **Cap on a kill (R10, d).**
    - `QUIET` with `maxWin: 100`, Footman L1 (attack 50). Kill 1 is protected: config 0, pays 43.
    - Force kills 2 and 3 to `tier: [0]`, `config: [0]` (HP 50, one hit). Kill 2 pays 43 (total 86). Kill 3 pays only 14.
    - Expect `end{total:100, capped:true}`, and `log` holds no label after kill 3's draws.
  - **Cap on a gold chest:**
    - `QUIET` with `maxWin: 100` and `goldBp: 2000`. Force `gold: [0]` and `goldMult: [5250]` (×3).
    - The first kill pays 43, then gold would add 86 but adds 57: `gold.extra === 57`, `end{total:100, capped:true}`.
    - No `featureChest` label follows in `log`.
  - **Totals:** `normal + feature === total` in every test, and the `end` event repeats the result's fields.
  - **Kill bound (Review Focus 4):**
    - Use `QUIET` with every soldier attack 1,000,000 and `growth: 100`, so every monster dies in one hit and the soldier is never touched.
    - With every pay 1 and `maxWin: 5`, it ends capped after 5 kills.
    - With every pay 0 (bypassing `checkRules`), it throws `round too long` instead of looping.
  - `payoutCents(100, 43) === 43`, `payoutCents(2500, 1_000_000) === 25_000_000`, `payoutCents(150, 43) === 64`.
- [ ] **Step 2: Run** the tests and expect FAIL.
- [ ] **Step 3: Implement** `playRound`, the normal world and `protectedWeights`. Use one loop over a `World` state `{ kind, kills, soldier, queue, monster }`. Keep a stack so Task 4 can push a Feature Spin world.
- [ ] **Step 4: Run** the tests and expect PASS.
- [ ] **Step 5: Commit** with the message "Round engine, normal world: opening draw, protected first monster, combat with crits and counter-attacks, heal and gold chests, stage growth and the 10,000× cap".

---

### Task 4: The engine, Feature Spin

**Files:**
- Modify: `server/engine.ts`
- Test: `tests/engine-feature.test.ts`

**Interfaces:**
- Consumes: Task 3.
- Produces: no new exports. The stubs are replaced and `featureEntries` and `reinforcements` are counted.

- [ ] **Step 1: Write the failing tests:**
  - **Direct entry (R1, R4).**
    - The opening bands run cumulatively in R1 order: soldiers 0–2999, Feature Spin tier 1 3000–3014, tier 2 3015–3024, tier 3 3025–3028, blank 3029–9999. Compute the band starts from the table in the test, not from literals.
    - Tier 3 direct (`opening: [3025]`) gives the events `reels`, `enterFeature{tier:3}`, then three `(reels, summon)` pairs. The first summon has `queued:false` and the others `queued:true`.
    - Each soldier's `hp`/`atk` is `base × mult / 100` from forced `soldierType`/`soldierLevel`/`hpMult`/`atkMult` (g).
    - Each Feature Spin soldier's reel reads back as that soldier (`readReels`).
  - **Feature Spin protection (5):** the first 5 Feature Spin monsters are `protected` with `hp ≤ atk`. The 6th is not protected, and its stage is 2 (5 kills / length 5).
  - **Takeover keeps the monster (R8, Review Focus 3).**
    - Soldier 1 dies against a monster left at HP h.
    - The next events are `fall{soldier:1}`, then `takeover{soldier:2}`. Soldier 2's first `hit` starts from h, with no new `monster` event.
  - **Return to normal (R4):**
    - A normal-world kill with `featureChest: [0]` gives `featureChest{world:'normal'}`, then `enterFeature`.
    - When the Feature Spin world empties, `exitFeature` follows, then a new normal `monster` whose stage comes from the normal world's kill count kept from before.
    - Feature Spin payments go to `feature` and normal ones to `normal`.
  - **Reinforcement:** `featureChest: [0]` on a Feature Spin kill gives `featureChest{world:'feature'}`, `reels`, `summon{queued:true}`, and `reinforcements === 1`. No `featureTier` draw is consumed.
  - **Direct entry ends the round:** with no normal world, the round's `end` comes after `exitFeature`.
  - **Cap inside Feature Spin (d):** with `maxWin` small enough to cross inside Feature Spin, there is `end{capped:true}` and no `exitFeature`, and no normal-world event follows.
  - **`record does not change the round` (Review Focus 1):** for seeds 1–500, `playRound(RULES, seededDraw(s))` and `playRound(RULES, seededDraw(s), { record: true, reelDraw: seededDraw(s + 1e6) })` have equal `total`, `normal`, `feature`, `kills` and `capped`.
  - **Event invariants** for seeds 1–2000 (recorded):
    - the events start with `reels` and end with exactly one `end`;
    - every `kill.total` is non-decreasing and ≤ `maxWin`;
    - the last `kill.total` or `gold.total` equals `end.total`;
    - `enterFeature` and `exitFeature` alternate, except at a capped end.
- [ ] **Step 2: Run** the tests and expect FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** all tests and expect PASS. Run `npx tsc --noEmit` and expect it to be clean.
- [ ] **Step 5: Commit** with the message "Round engine, Feature Spin: direct and chest entry, tiered soldiers with boosted HP and attack, FIFO reinforcements that take over the same monster, return to the paused normal world".

---

### Task 5: Simulator and the measured RTP report

**Files:**
- Create: `server/simulate.ts`, `tools/simulate.mjs`, `docs/rtp/2026-12-10-v5.9-r2.md`
- Test: `tests/simulate.test.ts`

**Interfaces:**
- Consumes: `playRound`, `seeded`, `seededDraw`.
- Produces:
  ```ts
  export interface CapStats { cap: number; rtp: number; rtpNormal: number; rtpFeature: number; se: number; capHits: number }  // rtp as fractions of the bet
  export interface SimStats {
    rounds: number; byCap: CapStats[]                                   // one per cap, same seed = same battle paths
    openings: { soldier: number; feature: number; blank: number }
    featureEntries: { opening: number; chest: number }; reinforcements: number
    kills: { mean: number; max: number }; maxTotal: number; hitRate: number   // hitRate: rounds with total > 0
  }
  export function roundSeed(seed: number, i: number): number      // 32-bit mix of (seed, round index), e.g. murmur3 fmix32(seed ^ fmix32(i + 1))
  export function simulate(rules: Rules, rounds: number, seed: number, caps?: number[], onRound?: (i: number, totals: number[]) => void): SimStats
  ```
  - Round `i` always plays from its own `seededDraw(roundSeed(seed, i))`, whatever happened in earlier rounds.
  - For each cap, round `i` is replayed with `{ ...rules, maxWin: cap }` from that same seed. Its draws match the other caps' until the cap truncates it, so every cap sees the same battle paths (§06: "用同一批战斗路径比较不同最高赔付").
  - One shared stream would not do: a round cut short by a small cap uses fewer draws, and every later round would then diverge.
  - `se` is the sample standard deviation of `total/100` divided by √rounds.
  - `onRound(i, totals)` receives round `i`'s total under each cap, in `caps` order.
- `tools/simulate.mjs [rounds=10000000] [seed=1] [--caps=1000000,500000,2000000] [--rules=file.json] [--payouts=file.u32]` prints the following:
  - for each cap: total, normal and Feature Spin RTP as `95.12% ± 0.08%` (1 se);
  - the docx targets 66.50 / 28.50 / 95.00 beside them;
  - opening frequencies and Feature Spin entries per million rounds;
  - mean and max kills;
  - cap hits as a count and "about 1 in N rounds", or "0 hits in N rounds (rate < 3/N at 95%)" when there are none. Never a 2-decimal percent (§06).

  `--payouts` writes each round's total under the first cap as a little-endian Uint32 (§06: "保存每场赔付"). Any row can be reproduced alone with `playRound(rules, seededDraw(roundSeed(seed, i)))`. It runs single-threaded and prints rounds per second.

- [ ] **Step 1: Write the failing tests** (low-variance facts only; do not assert RTP):
  - `simulate(RULES, 1_000_000, 7)`:
    - `openings.blank / rounds` is within 0.002 of 0.6971;
    - `openings.soldier / rounds` is within 0.002 of 0.30;
    - `openings.feature` is within 170 of 2900 (3 sd);
    - `hitRate ≥ openings.soldier / rounds − 0.001`, because the first kill always lands (R5);
    - `rtpNormal + rtpFeature` is within 1e-9 of `rtp`.
  - Calling it twice with seed 7 gives identical `byCap`.
  - **Same battle paths:** with caps `[1_000_000, 100]` over 200,000 rounds, `onRound` shows `totals[1] === Math.min(totals[0], 100)` for every round.
  - `onRound` is called `rounds` times.
  - `roundSeed(1, i)` is distinct for i = 0..99,999.
- [ ] **Step 2: Run** the tests and expect FAIL.
- [ ] **Step 3: Implement** `simulate.ts` and `tools/simulate.mjs`.
- [ ] **Step 4: Run** the tests and expect PASS.
- [ ] **Step 5: Measure.**
  - Run `node tools/simulate.mjs 100000000 1 --caps=1000000,500000,2000000`. If it would take over 30 minutes at the printed rate, use the largest count that fits and say so.
  - Write `docs/rtp/2026-12-10-v5.9-r2.md` with the command, seed, rounds, runtime and the full output.
  - Add a short reading: each measured RTP against its target, inside or outside 2 se, and the cap-hit estimate.
  - **Do not change any rule value**, whatever the result (design decision 8).
- [ ] **Step 6: Commit** with the message "Seeded simulator: normal, Feature Spin and total return with standard errors, caps compared on the same battle paths, per-round payouts; measured report for V5.9-R2".

---

### Task 6: Server foundation and player sessions

**Files:**
- Create: copy scratch-card HEAD's `server/{http,ratelimit,db,app,api,index,platform-client,sessions}.ts`, `scripts/dev-db.ts` and `tests/{global-setup,helpers,fake-platform}.ts`, renamed. Remove card code.
- Modify: `vite.config.ts` (the `gameApi` plugin, `test.globalSetup`, the timeouts)
- Test: `tests/server.test.ts`, `tests/sessions.test.ts` (adapted from scratch-card's)

**Interfaces:**
- Produces: scratch-card HEAD's exports and signatures:
  - `createApi(opts: ApiOptions): Api` with `ready`, `close()` and `settlePending()`;
  - `createApp` with `hubOrigin`;
  - `createPlatform({ url, key, gameId?: 'undead-legion', fetch? })`;
  - `createSessions`, `freshDatabase`, `startServer`, `client`, `until`, `startFakePlatform`.

  `ApiOptions` has no `autoRevealMs`. `migrate(sql)` creates these tables under the lock `'legion_schema'`:
  - `legion_players`, `legion_logins` and `legion_rules_revisions`, as scratch-card's;
  - `legion_spins`:
    ```
    id bigserial pk, player_id uuid not null references legion_players(id), key text not null,
    tx_ref text not null default <as scratch-card>, bet integer not null, rules jsonb not null,   -- the Rules snapshot + revisionId
    opening jsonb, total integer not null default 0, normal integer not null default 0, feature integer not null default 0,
    capped boolean not null default false, kills integer not null default 0, payout bigint not null default 0, events jsonb,
    status text not null default 'debiting' check (status in ('debiting','paying','settled','void')),
    seen_at timestamptz, created_at timestamptz not null default now(), unique (player_id, key)
    ```

- [ ] **Step 1: Write the failing tests**, adapted from scratch-card's with the names changed:
  - `migrate` twice is fine;
  - `/api/status` reports platform false or true (with `hub`);
  - the CSP has `frame-ancestors 'self' <hub origin>` in platform mode;
  - unknown route → 404, POST without JSON → 415;
  - the launch and session cases;
  - the client sends `x-game-id: undead-legion`.
- [ ] **Step 2: Run** the tests and expect FAIL.
- [ ] **Step 3: Implement by copying.** Then `grep -riE 'scratch|card' server tests scripts` must find nothing except intentional words.
- [ ] **Step 4: Run** `npx vitest run` and `npx tsc --noEmit`, and expect both to be clean.
- [ ] **Step 5: Commit** with the message "Game server foundation and player sessions: HTTP app framed only by the hub, Postgres tables, platform launch, test Postgres and a stand-in platform".

---

### Task 7: Spins on the server, rules revisions and the player API

**Files:**
- Create: `server/rules-store.ts` (copy, typed to `Rules`), `server/spins.ts` (from `cards.ts`), `server/legion-api.ts` (from `scratch-api.ts`)
- Modify: `server/api.ts`
- Test: `tests/spins.test.ts`

**Interfaces:**
- Consumes: `playRound`, `payoutCents`, `checkRules`, `Platform`, sessions.
- Produces:
  ```ts
  // server/spins.ts
  export const MAX_OPEN = 5, PAGE = 20
  export type SpinStatus = 'debiting' | 'paying' | 'settled' | 'void'
  export interface SpinView { id: number; bet: number; opening: ReelResult | null; total: number; normal: number; feature: number; capped: boolean;
    kills: number; payout: number; status: SpinStatus; seenAt: number | null; createdAt: number; events?: RoundEvent[] }
  export function createSpins(o: { sql: Sql; platform: Platform; rules: RulesStore; draw: Draw; reelDraw: Draw; log: (...a: unknown[]) => void }): {
    spin(playerId: string, input: unknown): Promise<{ spin: SpinView } & BalanceReply>   // events included
    get(playerId: string, id: number): Promise<{ spin: SpinView } & BalanceReply>       // events included
    seen(playerId: string, id: number): Promise<{ spin: SpinView }>                     // sets seen_at once; idempotent
    list(playerId: string, before?: number): Promise<{ spins: SpinView[]; next: number | null }>   // no events
    settlePending(playerId?: string): Promise<void>
  }
  ```
  `createApi` builds `draw` and `reelDraw` from its `randInt` option (default `crypto.randInt`) as `(n) => randInt(n)`. Tests may pass a `draw` directly through a new `ApiOptions.draw?: Draw`.

  Routes:
  - `GET /api/legion/me` → `{ player, balance, rules, open, last, unseen }`. `rules` is the live `Rules`. `unseen` is the newest spin with status `paying`/`settled`, `seen_at` null and events, else null.
  - `POST /api/legion/spins { key, bet }`.
  - `GET /api/legion/spins/:id`.
  - `POST /api/legion/spins/:id/seen {}`.
  - `GET /api/legion/spins?before=`.

  Every player request first runs `settlePending(player)`.

  Spin flow:
  1. Validate:
     - `key` is 8–64 characters of `[A-Za-z0-9_-]`;
     - `bet` is one of the live `betSteps`, else 400 `bad_spin` "That bet isn't offered any more";
     - a repeated key → the original spin;
     - 5 spins in `debiting`/`paying` → 429 `too_many_open`.
  2. Insert the spin as `debiting` with the rules snapshot.
  3. Debit `bet` (`bet:<tx_ref>`). Only `insufficient_balance` makes the spin `void`; anything else leaves it `debiting` to retry.
  4. Once the debit is confirmed, in one transaction with the row locked and still `debiting`:
     - `playRound(snapshot, draw, { record: true, reelDraw })`;
     - `payout = payoutCents(bet, total)`;
     - store every field and the events;
     - set the status to `paying` (payout > 0) or `settled`.
  5. If `paying`: credit `payout` (`win:<tx_ref>`) → `settled`. Any failure leaves it `paying`, retried by the sweep.

- [ ] **Step 1: Write the failing tests** with the fake platform and `forced` draws (Task 3's helper):
  - **Blank spin:** one debit, no credit, `settled`, payout 0, and events `[reels, end]`.
  - **Winning spin (Footman L1 → 43 → dies):**
    - at bet 100, payout 43 and balance start − 100 + 43;
    - one debit and one credit;
    - `events` returned;
    - `GET` returns the same events.
  - **Cap:** with `maxWin` set by `rules.save` to 100 and a forced path, the spin has `capped`, total 100, and payout equal to the bet.
  - **Same key twice, including two concurrent requests** → one spin, one debit, one credit (**Review Focus 5**).
  - **`seen`:** after `seen`, `me().unseen` is null. `seen` again leaves `seenAt` unchanged. Another player's id → 404.
  - **`unseen`:** right after a settled spin, `me().unseen.id` is that spin.
  - **Debit failure:** `failNext('debit','down')` → `debiting`. A later `GET` plays and settles it with one debit. The same holds for `'lost'`.
  - **Credit failure:** `failNext('credit','down')` → `paying`, settled once by `settlePending()`, including after a server restart on the same database.
  - **Refused for balance** → `void`, events null, no credit.
  - **Stale rules (Review Focus 5):** after `rules.save` with `betSteps` lacking 100, bet 100 → 400 `bad_spin`. A spin made before a rules change keeps its snapshot, events and payout.
  - **Open limit:** five spins stuck `debiting` → the sixth is 429 `too_many_open`.
  - **Malformed bodies:** 400 `bad_spin` for a non-object body, a bad key, or a missing or non-integer bet.
  - **Listing:** `list` pages newest first without `events`.
- [ ] **Step 2: Run** the tests and expect FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the tests and expect PASS.
- [ ] **Step 5: Commit** with the message "Spins on the server: debit the bet, play the whole round from the rules snapshot, store its events, pay the win through the platform wallet, retried until settled; seen marks for replay".

---

### Task 8: Admin rules endpoints

**Files:**
- Create: `server/admin-api.ts` (adapted from scratch-card's)
- Modify: `server/api.ts`
- Test: `tests/admin.test.ts`

**Interfaces:**
- Consumes: `createRulesStore`, `checkRules`.
- Produces: scratch-card's Contract 3 routes and role checks, with the same error codes (401 `bad_admin_key`, 401 `bad_admin`, 403 `forbidden`) and 404 for every admin route when `ADMIN_SERVICE_KEY` is unset:
  - `GET /api/admin/me` (viewer);
  - `GET /api/admin/rules` → `{ rules, defaults, version, updatedAt }` (viewer). There is no expected return: RTP has no closed form here. The stand-in admin page (Plan B) simulates it.
  - `PUT /api/admin/rules { rules, version, note? }` (admin), which can fail with 400 `{ problems }` or 409 `stale_version`;
  - `GET /api/admin/rules/history` (viewer);
  - `POST /api/admin/rules/history/:id/restore { version }` (admin).

- [ ] **Step 1: Write the failing tests**, adapted from scratch-card's `admin.test.ts`:
  - the role and key cases;
  - an admin PUT with `critBp: 600` → version 1, `saved_by` that email, and the next spin's snapshot has `critBp` 600;
  - a PUT with an opening table summing to 9,999 → 400 with `problems`;
  - a stale version → 409;
  - restore → version 2 with the old rules;
  - `/api/admin/team` → 404.
- [ ] **Step 2: Run** the tests and expect FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the full `npx vitest run` and `npx tsc --noEmit`. Both must be clean.
- [ ] **Step 5: Commit** with the message "Admin API for the hub's Medusa admin: role headers, versioned rules with history and restore".
