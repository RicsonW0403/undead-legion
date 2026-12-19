# Undead Legion V7.2: design

**Source:** `.orca/drops/Undead_Legion_V7.2_完整游戏逻辑.pdf` ("Undead Legion V7.2 · 完整游戏逻辑", 4 pages: the merged V7.1 + V7.2 rules, which it declares authoritative), with `.orca/drops/Undead_Legion_V7.1至V7.2_改动清单.pdf` (the V7.1 → V7.2 change list, 2 pages) for its wrong-reading figures (§03 items 12–14). That folder is git-ignored, so **this document and `spec/undead-legion-settings.json` are the tracked spec**: every number the PDF fixes is restated here. Where this document and the PDF disagree on a number, the PDF wins; report the mismatch instead of guessing.

This document extends `2026-12-11-undead-legion-v61-design.md`, which extends `2026-12-10-undead-legion-design.md`. Where they differ, this one wins. Section numbers like §3.2 refer to the full-logic PDF. Words in **bold capitals** of the game (Conquest, Undead Lord, Legion Strength …) are defined in `GLOSSARY.md`.

The change list names a reference engine (`Undead_Legion_V7.2_程序代码.js`) and a simulator (`…_模拟器.html`). Neither has been provided. If the JS arrives and disagrees with a reading below, the JS wins: the reading is changed and re-measured, as a separate change.

## Decisions (the user, 2026-12-12)

1. **Implement all of V7.2** from the current V6.1 build: tables, Feature Spin as Conquest then a Boss fight, Legion Strength, Revival, War Horn, the pre-boss Auto / Manual Battle choice and every screen item of §02 of the change list. One spec, one plan; the engine and its RTP are measured before any screen work, and nothing is pushed until the end.
2. **English names** (now in `GLOSSARY.md`): Feature Spin (phases **Conquest** and **Boss fight**), **Undead Lord**, **Clear Prize**, **Lord's Treasure**, **Legion Strength** (one soldier: **Lone Soldier**), **Revival** 👻, **War Horn** 📯, **Auto Battle** / **Manual Battle**, **Strike**. 级 stays tier (Feature Spin 1–3, monster 1–5), level (soldier 1–3) and stage.
3. **Names follow the doc.** Soldiers: 步兵 **Infantry**, 重装 **Heavy Armour**, 骑士 **Knight** (were Footman, Armoured, Death Knight). Monsters, one roster for both modes: 骷髅兵 **Skeleton Soldier**, 腐尸 **Rotting Corpse**, 食尸鬼 **Ghoul**, 死亡骑士 **Death Knight**, 巫妖王 **Lich King** (tiers 1–5; were forest beasts and Feature Spin demons). The direct-Feature reel symbol is the **purple skull crystal** (紫色骷髅水晶; was the orb). The "-1…-5" variants are table rows and are never named on screen.
4. **Art:** all new art is pixel art drawn in code in `src/sprites.js`, in the current style, with no image files. The Knight is redrawn bright (silver plate, blue cape, on a horse); the Death Knight monster takes the dark horned look, on foot. The Undead Lord is a large skeletal lord, about twice a monster's height, with a crown, a tattered purple robe, glowing eyes and a staff, standing where monsters stand. Our own designs, not any existing game's characters. Backgrounds stay.
5. **Manual Battle** (§3.4):
   - (a) during Auto spin the dialog is skipped and the fight is Auto Battle;
   - (b) Skip during a Boss fight jumps to the round's end, in either mode;
   - (c) in Manual Battle each Strike waits up to 8 s whatever the speed; Auto Battle turns follow the speed;
   - (d) watching an old round from history is always Auto Battle, with no dialog;
   - (e) an unseen round replayed after a reload shows the dialog again;
   - (f) the 15 s and 8 s timers run only while the page is visible;
   - (g) the choice is asked at every Boss fight and never remembered;
   - (h) local and server mode behave the same.
6. **Strike:** during Manual Battle the big Spin button becomes **Strike ⚔** with the seconds left; Auto and Buy are disabled; a tap on the canvas, Space and Enter strike too.
7. **The dialog:** a panel over the battle lane with two large buttons, ⚙ **Auto Battle** and ⚔ **Manual Battle**, the line "Same result either way — Manual only sets the pace", and a 15 s countdown that picks Auto Battle.
8. **Wiped out before the Lord:** the banner "The Lord was not reached · 12 / 35 kills". Wiped out in the Boss fight: "Undead Lord survives · 3,210 / 26,090 HP".
9. **Feature Spin opening:** coffins replace the per-soldier reel spins. N coffins appear and open one at a time, each showing its soldier's type and level; a soldier's boosts (and Legion Strength) stay hidden until it enters the fight. Chest and War Horn reinforcements arrive with a banner and walk to the back of the queue. The purple-gold reveal (boost ×10 or more) plays at entry.
10. **Sound:** synthesized like today's: coffin opening, the Lord appearing and striking back, a crit on the Lord, Revival, the War Horn, the Lord falling.
11. **Admin editor:** every new number is editable, in a new "Boss & Legion" section, with `checkRules` validation. The Buy Feature switch stays.
12. **Paytable:** one monster table like the doc's (25 rows "Skeleton Soldier-1" … "Lich King-5", columns Normal HP, Normal pay, Feature HP, Feature pay), then a Feature Spin section: soldier counts, Legion Strength, the Conquest quota, the Undead Lord's HP and counter, the Clear Prize and the Lord's Treasure.
13. **Old replays:** rounds saved under V6.1 (no Boss, endless Feature Spin, per-soldier reels) still replay as they played.
14. **RTP pass rule:** the V6.1 method. Within 2 se of the PDF for total RTP and the buy means, and each tier's clear rate by soldier count within ±1 point. Measured, not tuned: a miss is reported.

## Readings settled by measurement

The PDF leaves some order-of-play questions open. A standalone calibration simulator (V7.2 Feature Spin only, 20M bought rounds per tier over 4 seeds) decided them against the PDF's own figures. Its baseline reading matches the PDF's medians (34 / 100 / 192), top-1% thresholds (690 / 1,683 / 3,459) and tier-3 cap rate (0.19%) exactly.

- **(n) A purple chest rolls only on Conquest kills before the quota is reached (provisional).** The kill that reaches the quota still pays, heals and rolls gold, but rolls no purple chest: the Boss fight starts. Measured with this spec's other readings, (r) included:

  | Reading | Tier 1 | Tier 2 | Tier 3 | Clear rate | By count (tier 1: N = 1 / 3, tier 2 and 3: N = 1 / 4) |
  |---|---|---|---|---|---|
  | PDF | 90.0× | 235.0× | 484.5× | 17.8 / 19.1 / 19.4% | 17.8 / 17.8 · 19.1 / 18.6 · 19.5 / 19.2 |
  | **(n)** | **89.92 ± 0.03** | **234.86 ± 0.07** | **484.10 ± 0.15** | **17.80 / 19.09 / 19.41** | 17.80 / 17.88 · 19.00 / 18.73 · 19.58 / 19.20 |
  | purple on the quota kill too | 90.05 ± 0.03 | 235.48 ± 0.07 | 484.98 ± 0.15 | 17.84 / 19.16 / 19.48 | 17.80 / 17.98 · 19.10 / 18.88 · 19.63 / 19.25 |
  | no chest at all on the quota kill | 88.09 | 231.44 | 478.95 | 17.43 / 18.80 / 19.25 | — |

  Neither of the first two fits every PDF figure: (n) is 0.08 / 0.14 / 0.40× under the means, the other 0.05 / 0.48 / 0.48× over. The PDF's own figures carry a sampling error it doesn't state. (n) is chosen because its clear rates round to the PDF's on all three tiers (the other only on tier 1) and its mean misses are smaller at tiers 2 and 3. **This reading is provisional until the reference JS settles it.** The engine keeps it as one isolated condition so it can be flipped by a one-line change.
- **(o) Revival is once per soldier, from its summoned HP.** Each Feature Spin soldier (reinforcements and the revived included) that falls gets one 15% roll if it has not been revived before. Revived HP = summoned HP × 50% (Legion Strength included, heals excluded), attack = current attack × 50%. Once per Feature Spin instead: tier 3 478.8×. Revival from the highest HP reached (heals included): tier-3 buy RTP 95.4%, the wrong-reading signature of change list item 12 (≈95.3%).
- **(p) The War Horn rolls on every Boss fight turn, the first included.** Skipping the first turn: 89.3 / 232.8 / 478.9×.
- **(q) A wounded monster waits for the next soldier** (as in V6.1). A fresh monster instead lowers tier 3 by 0.22 RTP points, change list item 13's signature (≈0.2).
- **(r) The attack floor applies before Legion Strength,** as §3.1 orders it: attack = max(100, round(level attack × boost)), then × Legion Strength, rounded. Before Legion Strength the floor never binds with the shipped tables (the least is 60 × 2 = 120). After it, it would (120 × 0.71 = 85 → 100), but the two orders differ by at most 0.07× (under 1 se) on every tier, so no figure can choose; the literal order is kept. A revived attack has no floor.
- **(s) A revived soldier keeps its streak.** Measured: resetting it to 0 instead lowers the buy means by about 0.2 / 0.2 / 0.06× (tier 1 to 89.78×, median 33.4) and fits the PDF's 90.0× and median 34 worse. Keep also follows §2.3's streak per soldier. (Corrected 2026-12-14; first written as reset.)

Estimated whole-game return, from (n)'s buy means and V6.1's measured entry rates (normal mode is unchanged): normal 66.41% + Feature Spin ≈ 28.47% ≈ 94.88%, against the PDF's 94.81% (66.4 + 28.4) at about 0.15 se for 100M spins.

## Rules shape (`server/legion-rules.ts`, `schema: 3`)

Changes to the V6.1 `Rules`:

```ts
interface Rules {
  schema: 3
  maxWin: number                       // hundredths; 500,000 = 5,000×
  featureSoldiers: {
    type: number[]; level: number[]; multValues: number[]; multWeights: number[][]   // as V6.1
    count: number[][]                  // [tier-1][n-1] ppm of n = 1..4 opening soldiers; each row sums to 1,000,000
    strength: number[][]               // [tier-1][n-1] Legion Strength in hundredths (113 = ×1.13)
    minAtk: number                     // attack floor in points, before Legion Strength
  }                                    // `perTier` is removed
  boss: {
    quota: number[]                    // kills before the Boss fight, tiers 1..3
    hp: number[]; counter: number[]    // Undead Lord HP and counter-attack damage, tiers 1..3
    prize: number[]                    // Clear Prize in hundredths, tiers 1..3
    treasure: Weighted[]               // Lord's Treasure: value in hundredths, weight ppm
    critMult: number                   // a crit on the Lord: damage × critMult / 100
    hornPpm: number                    // War Horn chance per Boss fight turn
  }
  revival: { ppm: number; hpPct: number; atkPct: number }
  // everything else as V6.1
}
```

`checkRules` requires `schema === 3`. Bounds: `count` 3 rows of 4 ppm summing to `PPM`; `strength` 3 rows of 4 integers 1–1,000; `minAtk` 0–100,000; `quota` 1–100,000 (a quota that is never reached makes an endless Feature Spin, as V6.1: the neutral test value); `hp` 1–10,000,000; `counter` 0–1,000,000; `prize` 1–`maxWin`; `treasure` 1–8 `{ value, weight }` with value 100–100,000 and weights summing to `PPM`; `critMult` 100–10,000; `hornPpm` and `revival.ppm` 0–`PPM`; `hpPct` and `atkPct` 1–100.

Draw labels added: `soldierCount`, `bossCrit`, `treasure`, `revive`, `horn`.

## Tables (V7.2; also `spec/undead-legion-settings.json`)

Unchanged from V6.1: the opening, soldier HP and attack, the Feature Spin type, level and boost tables, the chest-entered tier (65 / 27 / 8%), 8% crit, protected kills 2 / 5, stage lengths 3 / 5, stage weights, growth 1.30, the streak, all chests, both monster HP tables and the normal pays, the bet steps.

Changed or new:

- **Cap:** `maxWin` 500,000 (5,000×; was 10,000×).
- **Buy Feature prices:** 95 / 248 / **512** (was 513). *(Since 2026-12-19: 95 / 248 / 524, for the shared power-up.)*
- **Feature Spin pays** (§2.4, hundredths, table order): 27 41 67 70 81 | 97 108 113 121 124 | 162 172 186 194 207 | 216 230 243 257 270 | 280 294 307 318 332.
- **Soldier count** (§3.1, ppm for 1 / 2 / 3 / 4): tier 1 700,000 / 250,000 / 50,000 / 0; tier 2 200,000 / 450,000 / 300,000 / 50,000; tier 3 50,000 / 250,000 / 450,000 / 250,000.
- **Legion Strength** (hundredths for 1 / 2 / 3 / 4): tier 1 113 / 84 / 71 / 100 (the PDF's "—": unused while its weight is 0); tier 2 141 / 105 / 88 / 76; tier 3 163 / 120 / 99 / 87.
- **`minAtk`** 100.
- **Boss** (§3.2): quota 15 / 25 / 35; HP 4,320 / 9,890 / 26,090; counter 300 / 450 / 600; Clear Prize 21,700 / 53,200 / 110,100 (217× / 532× / 1,101×); Lord's Treasure ×1 / ×1.5 / ×2 / ×3 / ×5 (100 / 150 / 200 / 300 / 500) at 600,000 / 240,000 / 100,000 / 50,000 / 10,000; `critMult` 300; `hornPpm` 30,000.
- **Revival:** `ppm` 150,000, `hpPct` 50, `atkPct` 50.

## Rules of play (changes to R1–R13 and V6.1)

- **R3 Feature Spin soldier:** type, level, HP boost and attack boost are drawn as in V6.1. *(Changed by the owner, 2026-12-19: one HP boost and one attack boost are drawn on entry, after the soldier count, and every soldier of that Feature Spin has them, Reinforcements too.)* HP = base HP × HP boost; attack = max(`minAtk`, level attack × attack boost), both in points (exact: boosts are whole). An **opening** soldier then takes Legion Strength: HP = roundHalfUp(HP × s / 100), attack = roundHalfUp(attack × s / 100). A Reinforcement takes no Legion Strength. Its summoned HP is kept for Revival.
- **R4 Feature Spin entry** (any way: reels, purple chest, buy): `draw(PPM, 'soldierCount')` picks N from `count[T-1]`; s = `strength[T-1][N-1]`; N soldiers are summoned, the first fighting, the others queued. Kills, stage and protection start from 0 (as V6.1).
- **Conquest:** fights as V6.1's Feature Spin (R5–R7, the Feature Spin monster table, 5 kills a stage, the first 5 protected). A soldier who falls leaves its monster, wounded, to the next (q). After a kill's chests (heal, gold, then purple only while the world's kills are below `quota[T-1]`, reading (n)), when the kills have reached the quota the **Boss fight** starts; no monster is left on the lane.
- **Boss fight:** turns until the Lord falls or no soldier is left. Each turn:
  1. War Horn: `draw(PPM, 'horn') < hornPpm` adds a Reinforcement at the back of the queue (reading (p): every turn).
  2. The soldier strikes: `draw(PPM, 'bossCrit') < critPpm` makes damage = roundHalfUp(attack × critMult / 100), else attack. The Lord's HP falls by it (never below 0) and carries across soldiers.
  3. Lord at 0: `draw(PPM, 'treasure')` picks the Lord's Treasure t; the round is paid `prize[T-1] × t` units (cap applies). Feature Spin ends, cleared.
  4. Else the Lord strikes back for `counter[T-1]`; at HP ≤ 0 the soldier falls.
- **Fall (Feature Spin, either phase):** if the soldier was never revived, `draw(PPM, 'revive') < revival.ppm` revives it at the back of the queue with HP = max(1, roundHalfUp(summoned HP × hpPct / 100)), attack = max(1, roundHalfUp(attack × atkPct / 100)), streak kept, marked revived (reading (o), (s)). Then the next queued soldier takes over (the wounded monster in Conquest, the Lord in the Boss fight). With none, Feature Spin ends, not cleared, paying only what was won.
- **Leaving Feature Spin** restores the paused normal soldier, its HP, the world's kills, stage and its streak (V6.1, R4). No monster is carried: the normal monster was killed by the kill that dropped the purple chest.
- **R10 Cap:** `maxWin × 100` units, normal and Feature Spin together; the round ends the moment it is reached, Boss fight or not.

## Event script changes

- **`legion` (new)** `{ e: 'legion', tier, count, strength }`, right after `enterFeature`: the coffins. `strength` in hundredths.
- **Feature Spin summons have no `reels` event any more.** `SoldierView` gains `strength` (100 = none) and `revived` (boolean); `hp` and `atk` are final.
- **`boss` (new)** `{ e: 'boss', tier, hp, counter }` when the quota is reached (after that kill's chest events).
- **`horn` (new)** `{ e: 'horn' }`, followed by the Reinforcement's `summon` (queued).
- **`bossHit` (new)** `{ e: 'bossHit', dmg, crit, bossHp }`, `bossHp` after the hit.
- **`bossCounter` (new)** `{ e: 'bossCounter', dmg, soldierHp }`.
- **`revive` (new)** `{ e: 'revive', soldier }` right after its `fall`: the soldier's new view (same `id`, `revived: true`), now at the back of the queue.
- **`bossFall` (new)** `{ e: 'bossFall', prize, treasure, pay, total }`: `prize` the Clear Prize in units, `treasure` in hundredths, `pay` what was actually added (cap-truncated).
- **`exitFeature`** gains `cleared` (boolean), `kills`, `quota`, and `bossHp` / `bossMaxHp` (null when the Lord was never reached).
- **`RoundResult`** gains `features: { tier, count, cleared }[]` (one per Feature Spin entry, in order), `revivals` and `horns`.

## Page

- **Feature Spin opening:** after `enterFeature`, the `legion` beat sets N closed coffins on the lane and shows "Lone Soldier ×1.63" (N = 1) or "Legion Strength ×0.87". Each opening `summon` opens the next coffin and raises its soldier with its type and level only. Queued soldiers show "?" for their boosts.
- **Entry reveal:** when a soldier enters the fight (the first opening summon, and each `takeover`), its boost popups play, with the purple-gold style at ×10 or more, and Legion Strength when it is not ×1.
- **Reinforcements:** a purple chest in Conquest shows "Reinforcement!" and the soldier walks to the back of the queue; `horn` shows "📯 War Horn" first; `revive` shows "👻 Revival" and the soldier rises at the back.
- **Boss fight:** `boss` brings the Undead Lord onto the monster's platform with "Undead Lord" and its HP as numbers ("24,829 / 26,090", never a percentage), over an HP bar. `bossHit` and `bossCounter` lunge like `hit` and `counter`; a crit shows "CRIT ×3".
- **End of Feature Spin:** `bossFall` shows "Undead Lord falls!" then "Clear Prize 1,101× · Lord's Treasure ×2" and the pay; a failure shows decision 8's banner before `exitFeature` returns to the normal world.
- **Auto / Manual Battle:** decisions 5–7. The player holds before the `boss` beat while the choice is open (§3.4: the dialog comes before the Lord appears; each Boss fight asks again, even a second one in the same round), and in Manual Battle before each `bossHit` until a Strike; holding never changes the result. No timing bar, perfect-timing hint or charge ring (§3.4).
- **Old scripts:** V6.1 scripts (Feature Spin `reels`, no `legion`, no Boss) still play: a Feature Spin with no `legion` shows its soldiers as V6.1 did.

## Server, storage and modes

- No new tables. A stored rules revision of schema 2 fails `checkRules`, so the defaults (V7.2) are live (rules-store already does this); a debiting spin whose snapshot fails `checkRules` is refunded (V6.1). Old spins keep their events and replay.
- Local mode keeps its keys; saved test rules of schema 2 fail `checkRules` and the sheet's rules apply.
- Buy Feature, `price_changed` and `buy_off` work as in V6.1 at the new prices.

## Acceptance

- `node tools/simulate.mjs 100000000 1` measures total, normal and Feature Spin RTP within 2 se of 94.81 / 66.4 / 28.4, and reports hit rate (22.8%), spins ≥ 10× / ≥ 100× (1.48 / 0.065%), ≥ 1,000× (1 in ≈22,000) and the 5,000× cap (1 in ≈3.6M).
- `--buy=T` at 10M per tier measures means within 2 se of 90.0 / 235.0 / 484.5 (buy RTP 94.7 / 94.7 / 94.6%, none above 95%), clear rates within ±1 point of 17.8 / 19.1 / 19.4%, by soldier count (tier 1: N = 1 / 3: 17.8 / 17.8; tier 2: N = 1 / 4: 19.1 / 18.6; tier 3: N = 1 / 4: 19.5 / 19.2), and reports below-price share (≈80%), median (34 / 100 / 192) and top-1% threshold (690 / 1,683 / 3,459).
- Reports go to `docs/rtp/2026-12-12-v7.2.md`. A miss is reported, not tuned.
