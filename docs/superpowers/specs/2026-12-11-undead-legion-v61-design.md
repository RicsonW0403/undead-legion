# Undead Legion V6.1: design

**Source:** `.orca/drops/Undead_Legion_V6.1_Feature强化版_含售价.pdf` ("Undead Legion V6.1 · Feature 强化版", 5 pages). That folder is git-ignored, so **this document and `spec/undead-legion-settings.json` are the tracked spec**: every number the PDF fixes is restated here. Where this document and the PDF disagree on a number, the PDF wins; report the mismatch instead of guessing. This document extends `2026-12-10-undead-legion-design.md` (decisions 1–16, R1–R13). Where the two differ, this one wins. Section numbers like §05 refer to the PDF.

## Decisions (the user, 2026-12-11)

1. **Implement all of V6.1.** This means its tables and mechanics, Buy Feature, and a re-measured RTP.
2. **Buy Feature everywhere** (local and server mode), with an on/off switch in the rules, `buyFeature.enabled`, for markets that don't allow it (§10 names the UK).
3. **Prices: 95× / 248× / 513×** the bet for tiers 1 / 2 / 3 (§01).
4. **Game feel (§09): only the items tied to the new rules.** These are a kill-streak counter, a purple-gold reveal for ×10 and ×12 boosts, soldiers entering one at a time from hellfire (longer intros at higher tiers), and no celebration when a round wins less than it cost. Hit-stop, shake, particles, a stage bar and win tiers are not in scope.
5. **Measured, not tuned** (decision 8 stands). The tables are used as written.

## Readings settled by measurement

The PDF leaves three things open. A standalone calibration simulator decided them by matching the PDF's own figures. First it reproduced the PDF's corrected V5.9-R2 numbers exactly: hit 30.3%, kills per soldier 1.70, summons winning ≥1× 50.8%, Feature Spin 1 in 226 (PDF: 228), RTP 95.70%.

- **(k) The kill streak multiplies the gold chest too.** Gold multiplies the kill's streaked reward. Without this, normal RTP is 61.25%; with it, 66.34%. The PDF says 66.38%.
  - Normal mode then matches the PDF on every published figure. The win buckets (§08) are 10.02 / 5.07 / 4.44 / 1.79 / 1.33 / 0.08 / 0.06. The hit rate is 22.79%, kills per normal soldier 3.54, summons winning ≥1× 55.9%, and Feature Spin comes 1 in 565.
- **(l) Stage weights for stages 1–5 are V5.9's table.** "阶段 1–5 权重表不变" refers to V6.0, which the repo doesn't have. V5.9's table reproduces the figures above.
- **(m) Protection counts the Feature Spin world's kills, as today.** The first 5 monsters of a Feature Spin are protected, each checked against the attack of the soldier fighting it at that moment. Neither a queued soldier nor a reinforcement starts a protection count of its own. Measured at 2M rounds per tier:

  | Tier | PDF | World count | Each soldier its own 5 | Only reinforcements own |
  |---|---|---|---|---|
  | 1 | 90.1× | **90.11×** | 90.81× | 90.81× |
  | 2 | 235.0× | **235.00×** | 245.51× | 236.53× |
  | 3 | 486.3× | **486.18×** | 508.95× | 490.91× |

  The buckets agree too. For tier 1 the PDF has 25.1 / 36.2 / 22.3 / 16.4 / 0.074 and the world count gives 25.1 / 36.1 / 22.3 / 16.4 / 0.075.
- **Long rounds:** no calibration round needed more than 144 attack exchanges, so the 100,000-exchange refund remains a backstop only.

## Units (replacing design "Units")

- **Probabilities are in ppm, out of `PPM = 1_000_000`.** V6.1 has 4-decimal odds such as 0.0585% (585) and 0.1085% (1085). Every draw that used `BP` uses `PPM`. Draw labels are unchanged.
- **Rule-table values stay in sheet units:**
  - pays, multipliers, `maxWin`, `growth` and the streak table in hundredths of the bet;
  - HP and attack in points;
  - money in cents.
- **Round money is in pay units, `PAY_UNIT = 10_000` per bet (1/10,000 of the bet).** This covers totals, subtotals and every money field in events.
  - A kill pays `scaledPay × streak` units. `scaledPay` is the stage-scaled pay, rounded half-up to hundredths *before* the streak multiplies (the PDF's "赔率两位小数"). `streak` is in hundredths.
  - Gold adds `amount × (goldMult − 100) / 100`. This is exact because gold multipliers are whole (multiples of 100 hundredths).
  - The cap is `maxWin × 100` units.
- **Payout cents = `floor(bet × total / PAY_UNIT)`**, computed with BigInt. This is the only rounding in a round (§09-2: "整局结算时只向下取整一次").
  - Payouts are no longer exact at every bet (design decision 12): at a 1-coin bet a round loses under 1 cent.
  - The simulator reports the cash RTP at the smallest bet step so the cost is measured.
- **`schema: 2`** is a field of `Rules`, and `checkRules` refuses rules without it. Older test rules, snapshots and revisions are then never played as V6.1.

## Rules shape (`server/legion-rules.ts`)

```ts
interface Rules {
  schema: 2
  maxWin: number                                   // hundredths (1,000,000 = 10,000×)
  betSteps: number[]                               // cents
  opening: { soldier: number[][]; feature: number[]; blank: number }   // ppm
  soldiers: { hp: number; atk: number[] }[]
  featureSoldiers: {
    type: number[]; level: number[]                // ppm
    multValues: number[]                           // hundredths, 6 values: ×2 … ×12
    multWeights: number[][]                        // [tier-1][value index], ppm; a row sums to 1,000,000
    perTier: number[]                              // soldiers a Feature Spin of tier 1, 2, 3 brings
  }
  featureTierFromChest: number[]                   // ppm
  critPpm: number
  protectedKills: { normal: number; feature: number }
  stageLength: { normal: number; feature: number }
  stageWeights: number[][]                         // ppm
  growth: number                                   // hundredths
  streak: number[]                                 // hundredths by the soldier's kill number 1, 2, …; the last repeats
  monsters: { normal: Monster[]; feature: Monster[] }   // pay in hundredths
  chests: { healPpm: number; heal: Weighted[]; goldPpm: number; gold: Weighted[]; featurePpm: { normal: number; feature: number } }
  buyFeature: { enabled: boolean; price: number[] } // price: whole multiples of the bet, tiers 1..3
}
```

`Weighted.weight` is in ppm. Gold `value`s must be multiples of 100. `streak` is 1 to 20 values, each 100–10,000.

## Tables (V6.1; also `spec/undead-legion-settings.json`)

- **Opening (ppm):**
  - Footman 87,400 / 31,200 / 6,200; Armoured 50,800 / 18,200 / 3,600; Death Knight 20,700 / 7,400 / 1,500. The row totals are 12.48% / 7.26% / 2.96%, and all soldiers together 22.70%.
  - Feature Spin tiers 585 / 243 / 72 (0.09% together); blank 772,100.
- **Soldiers:** Footman HP 180, attack 60 / 140 / 250. Armoured HP 320, attack 110 / 210 / 320. Death Knight HP 480, attack 160 / 260 / 400.
- **Feature Spin soldiers:**
  - Type 60 / 30 / 10% and level 60 / 30 / 10%, the same for every tier.
  - Tier T brings T soldiers: `perTier` is [1, 2, 3].
  - HP and attack each draw from their tier's table:

    | Boost | ×2 | ×4 | ×6 | ×8 | ×10 | ×12 |
    |---|---|---|---|---|---|---|
    | Tier 1 | 60% | 25% | 10% | 5% | — | — |
    | Tier 2 | 26% | 40% | 22% | 9% | 3% | — |
    | Tier 3 | — | 11% | 35% | 30% | 15% | 9% |

- **Fights:**
  - The chest-entered Feature Spin tier is 65 / 27 / 8%.
  - Crit is 8% on every attack.
  - Protected kills: the first 2 in normal mode and the first 5 in Feature Spin.
  - Stages 1–5 use V5.9's weights in ppm: 200,000 each, then the rows that put 245,300 on one tier (245,200 on tier 5) and 188,700 / 188,600 on the others.
  - Stage 6 and up: growth 1.30.
- **Streak** (§07, the same soldier's kills): [100, 100, 110, 125, 150, 200]. Kills 1–2 pay ×1, kill 3 ×1.1, kill 4 ×1.25, kill 5 ×1.5, and kill 6 on ×2.
- **Monster HP** is unchanged from V5.9 in both worlds.
  - Normal pays, in table order: 0.23 0.29 0.40 0.41 0.44 | 0.49 0.52 0.53 0.57 0.57 | 0.67 0.69 0.72 0.74 0.78 | 0.80 0.83 0.85 0.88 0.91 | 0.93 0.95 0.99 1.01 1.03.
  - Feature Spin pays: 0.33 0.50 0.82 0.85 0.99 | 1.18 1.32 1.38 1.48 1.51 | 1.97 2.10 2.27 2.37 2.53 | 2.63 2.80 2.96 3.13 3.29 | 3.42 3.59 3.75 3.88 4.05. Each equals HP ÷ 150 × 0.6576, rounded half-up to hundredths, and all three tiers share them.
- **Chests:**
  - Heal 25%: +60 / 100 / 150 / 250 / 400 at 45 / 30 / 14 / 8 / 3%.
  - Gold 17.9%: ×2 / 3 / 5 / 10 / 25 / 50 at 50 / 28 / 14 / 5.5 / 2 / 0.5%. The per-kill odds are 8.950 / 5.012 / 2.506 / 0.985 / 0.358 / 0.090%.
  - Purple: 0.1085% per kill in normal mode, 0.60% inside Feature Spin.
- **Buy Feature:** enabled; prices 95 / 248 / 513. **Cap:** 10,000×. **Bets:** unchanged.

## Rules of play (changes to R1–R13)

- **R1 Opening:** `draw(PPM, 'opening')`. A **buy** of tier T skips the opening draw. Its opening is `{ kind: 'feature', tier: T }`, and the reels show T + 2 orbs.
- **R3 Feature Spin soldier:**
  - Type and level are drawn as before.
  - HP and attack multipliers are drawn separately from `multWeights[T-1]`, where T is the tier of the Feature Spin the soldier joins. Reinforcements use the current Feature Spin's tier.
- **R4 Worlds:** pausing the normal world also keeps its soldier's streak count. Nothing of the normal soldier changes during Feature Spin.
- **R5 Protection:** unchanged; reading (m). Normal mode now protects 2 kills.
- **R6 Combat:** crit `critPpm`. A crit is still rolled only on an attack that would not kill by itself.
- **R7 Kill:**
  1. The soldier's kill count k goes up by one. The kill pays `scaledPay × streak[min(k, len) − 1]` units.
  2. Then the chests roll in order: heal (`healPpm`), gold (`goldPpm`, on the streaked amount), then purple (`featurePpm.normal` or `featurePpm.feature`, by world).
  3. A purple chest in normal mode enters Feature Spin; inside Feature Spin it queues one reinforcement.
  4. The cap stops everything, as before.
- **R10 Cap:** `maxWin × 100` units.

## Event script changes

- **Money in pay units:** every money field is in units, namely `monster.pay`, `kill.pay`, `kill.total`, `gold.extra`, `gold.total` and `end.total` / `normal` / `feature`.
- **`kill` gains `streak` and `mult`:** `streak` is the soldier's kill count and `mult` the streak multiplier in hundredths. `pay` is the streaked amount actually paid.
- **`end` gains `spent`:** what the round cost, in units. That is `PAY_UNIT` for a spin and `price × PAY_UNIT` for a buy.
- **`RoundResult` gains `buy`:** the tier, or null.

## Buy Feature

- **Request:** `POST /api/legion/spins { key, bet, buy? }`, where `buy` is 1, 2 or 3.
  - Refused with 400 `buy_off` when `buyFeature.enabled` is false.
  - Refused with 400 `bad_spin` for any other value.
  - The local backend behaves the same.
- **Cost:** `bet × price[buy−1]` cents, fixed on the spin row at insert from the rules snapshot.
  - The debit (`bet:<tx_ref>`, every retry) and a refund both use that stored cost.
  - A normal spin's cost is its bet.
- **`SpinView` gains `buy` and `cost`:** `buy` is the tier or null; `cost` is in cents.
  - The page's settled balance uses `cost` instead of `bet`.
  - History shows a buy's opening as "Buy · Feature Spin T2" and its cost.
- **Page:** a BUY button sits over the scene at the reel frame's top-right corner. It shows only when the rules enable Buy Feature, and works only when a spin could start.
  - It opens the Buy Feature dialog. For each tier the dialog shows the soldier count, the price (×), the cost in coins at the current bet, and a "Buy" button. A tier's button is disabled when the balance is below its cost.
  - Under the tiers it says: "Feature Spin wins vary widely: most buys win back less than their price."
  - A buy plays like a spin. Auto never buys.
- **Result line:** compares the payout with the cost.
  - payout ≥ cost: a win; the big-win line and Auto stop still need ≥ 100× the bet.
  - 0 < payout < cost: a plain line, "Won back X", with no jingle.
  - payout = 0: the loss line.

## Game feel

- **Streak counter:**
  - The kill beat shows the streak multiplier (for example "×1.25") beside the coin popup when it is above ×1.
  - Under the stage label, the HUD shows "Streak N" while the current soldier has 2 or more kills.
- **Big boosts:** a summon's boost popups at ×10 or more are purple-gold (gold text, purple outline) and larger, and play a stronger chime.
- **Entering Feature Spin:**
  - The `enterFeature` beat lasts 2,000 / 2,600 / 3,200 ms at 1× for tiers 1 / 2 / 3.
  - In Feature Spin, each summon (queued ones too) rises from a burst of hellfire at its spot, so a tier-3 Feature Spin brings its three soldiers out of the fire one after another.
- **No celebration below the cost:** the end banner's celebration, the win jingle and the win line need `end.total ≥ end.spent`.

## Storage

- **Server:** new tables `legion_spins_v2` (with columns `buy smallint` and `cost bigint not null`) and `legion_rules_revisions_v2`. The V5.9 tables are left as they are and never read.
- **Local mode:** saves under `undead-legion-local-v2`, test rules under `undead-legion-test-rules-v2`.
- **Old snapshots:** a debiting spin whose snapshot fails `checkRules` is refunded like a round that is too long.

## Acceptance

- `node tools/simulate.mjs 100000000 1` measures total, normal and Feature Spin RTP within 3 se of 94.89 / 66.38 / 28.51.
- `--buy=T` measures 10M per tier, with means within 3 se of 90.1 / 235.0 / 486.3 and Buy Feature RTP of 94.9 / 94.7 / 94.8%, none above 95%.
- The reports go to `docs/rtp/`. A miss is reported, not tuned.
