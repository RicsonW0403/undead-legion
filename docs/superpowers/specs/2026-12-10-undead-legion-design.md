# Undead Legion — design

> **V6.1 (2026-12-11) extends this design and wins where they differ:** `2026-12-11-undead-legion-v61-design.md` (the V6.1 tables, ppm units, kill streak, per-tier Feature Spin boosts, Buy Feature and the `_v2` storage). The text below is the V5.9-R2 design as first agreed.

**Source:** `/home/pc/orca/projects/undead-legion/.orca/drops/Undead_Legion_V5.9_R2.docx` (不死军团 V5.9-R2, 2026-12-05, Chinese). That folder is git-ignored, so **this document and `spec/undead-legion-settings.json` are the tracked spec**: every number the docx fixes is restated in them. Where this document and the docx disagree on a number, the docx wins, so report the mismatch instead of guessing. The decisions below were agreed with the user in a grilling session on 2026-12-10 (Q1–Q16). The items under "Rule readings to confirm" are this document's reading of the docx. At plan handoff the user explicitly accepted (a), (j) and whole-coin bets, and accepted the rest by approving the plans (2026-12-10).

**Platform contracts:** game-hub's spec `/home/pc/orca/projects/game-hub/docs/superpowers/specs/2026-12-09-game-hub-design.md`, Contract 1 (wallet API), Contract 2 (iframe) and Contract 3 (admin calls). Where this document and that spec disagree on the platform, that spec wins.

**Template:** `/home/pc/orca/projects/scratch-card` at HEAD (its plan: `docs/superpowers/plans/2026-12-09-scratch-card.md`). This game is scratch-card's architecture with the card replaced by a spin whose whole round is played on the server. Copy and adapt its files. Never import across repos.

## What the game is

A 3×3 reel summons one soldier, which then fights an endless line of monsters by itself until it dies, earning a reward for each kill. After pressing Spin the player makes no decisions. Kill chests can heal the soldier, multiply a kill's reward, or open **Feature Spin**: a hell world where boosted soldiers fight stronger monsters for bigger rewards. One spin is one round, and a round pays at most 10,000.00× the bet.

## Decisions (agreed, Q1–Q16)

1. **Round = spin.** Kill counts, stages and the 10,000.00× cap are per spin. On the kill (or gold chest) that reaches the cap, pay exactly up to the cap and end the round (rule R10).
2. **A Feature Spin summons one soldier, whatever its tier** (changed 2026-12-11 by the product owner, after a crosscheck with the docx. Before, tier N summoned N soldiers and measured 107.39%; see `docs/rtp/`). The count is `featureSoldiers.perTier`, now `[1, 1, 1]`. When the field is absent, as in older rule snapshots, the count is the tier, so those snapshots replay as they were played. Each soldier gets one 3×3 reel spin, shown in sequence. The first fights and any others wait in a FIFO queue. A Feature Spin chest *inside* Feature Spin adds exactly one reinforcement and draws no tier.
3. **Crit (5.00%) applies to every attack that would not kill on its own, by any soldier, in both worlds.**
4. **Heal has no cap.** HP can rise above the starting value.
5. **Protection follows world kills**, not soldiers. While a world's kills are below its protected count, each *newly generated* monster is drawn only from configs whose HP is ≤ the *current* soldier's attack. A reinforcement taking over a monster it cannot one-shot fights it normally. With no legal config, the draw is a normal one.
6. **Stage 6 and up:** the five monster tiers are equally likely (2000 bp each). HP and reward are both scaled by m_s = 1.30^(s−5) rounded half-up to hundredths, computed with integers (stage 10 is **3.71**, not 3.72 from compounding rounded values). There is no stage limit.
7. **Reels:** six symbols. Each of the 9 cells is drawn after the result (rule R13), and every non-winning symbol appears at most twice.
8. **RTP is measured, not tuned.** Implement the tables exactly and build a seeded Monte Carlo simulator. It reports normal, Feature Spin and total RTP with standard errors, trigger rates and cap hits. Parameters are never changed to hit 95%. All tables live in one rules object, so tuning later changes only data.
9. **Art:** original palette-indexed pixel sprites defined in code, behind an asset manifest so real art can replace them. The soldiers are human warriors (changed 2026-12-11 at the product owner's request; they were undead skeletons): the **Footman** is a swordsman with a red cape, the **Armoured** a knight in plate with a kite shield and a sword, and the **Death Knight** a horned knight in dark plate on a brown horse. They are drawn at twice the pixel detail of the monsters (48×48 at res 2). Their reel symbols are crossed swords, a shield and a horse, and the Feature Spin symbol is a purple orb, as in the product owner's reference image. Normal mode is a forest with beasts; Feature Spin is hell with demons. Nothing from the docx's images (the Slotbound screenshots and 12 GIFs) enters the repo, and no layout is matched to them frame by frame. The layout comes from the docx's text: reels on the left, a horizontal battle lane on the right with 5 stone platforms, balance/bet/win on top, Spin and Auto below.
10. **Two plans:** Plan A covers rules, engine, simulator and server. Plan B covers the page, playback, local mode, the stand-in admin, packaging and hub registration. Plan B plays back the event script Plan A's engine emits (below).
11. **Server computes the whole round at spin.** Validate, debit the bet, then in one transaction `playRound` and store the round with its event script. Then credit the payout, so money moves once per round (`bet:` and `win:`). There is no mid-round state on the server. A reload replays the stored unseen round.
12. **Money:** payout cents = `floor(bet × total / 100)`, where `total` is in hundredths of the bet. **Bet steps are whole coins:** 100, 200, 300, 400, 500, 600, 800, 1000, 1500, 2000, 2500 cents, so every payout is exact and RTP does not depend on the bet. (Q12 was accepted as "scratch-card's bet list", but scratch-card has one fixed price and no list. Plinko's list goes down to 10 cents. At that size, flooring 2-decimal multipliers to the cent would cost the player an estimated 1–1.5 points of RTP. Whole-coin steps were put to the user at plan handoff.)
13. **Long rounds:** speed 1× / 2× / 4× (saved), and **Skip**, which jumps to the end and shows the total. Auto-spin offers 10 / 25 / 50 / 100. It stops early when a Feature Spin triggers, when the balance is below the bet, or when a round wins ≥ 100× the bet. The next auto spin starts only after the previous playback ends.
14. **Admin, at scratch-card's level:** versioned rules with history and restore through `/api/admin/*` (role headers), plus a stand-in admin page with the rules editor and a browser simulator. A hub admin page comes in a later plan.
15. **Identity:**
    - Game id `undead-legion`, title "Undead Legion", repo `/home/pc/orca/projects/undead-legion`.
    - Database `undead_legion`, role `undead_legion_app`. Table prefix `legion_`. Player API prefix `/api/legion/`.
    - Dev port **5178**. Dev Postgres port **54333** (54330–54332 are taken).
    - English UI, all strings in `src/strings.js`.
16. **Hub registration** is Plan B's last task, committed in game-hub.

## Rule readings to confirm (the user's plan review confirms these)

- **(a) Counter-attack damage equals the monster's remaining HP** after the soldier's hit (§04.2 "按当前血量反击"). This is the most RTP-sensitive reading.
- **(b) Gold multiplies the kill's stage-scaled reward,** not the base table reward.
- **(c) Heal and gold chests roll in Feature Spin too,** with the same odds. Gold earned in Feature Spin counts as Feature Spin return.
- **(d) The payment that reaches the cap ends the round at once.** No later chest is rolled, and an open Feature Spin ends.
- **(e) Protected-draw rounding:** each legal config's weight becomes `floor(10000·w/Σw)` bp. The remaining bp go one each to the legal configs in ascending pay (then table order) until the total is 10,000 (§04.1 "先向下取整，再按低赔率优先补足").
- **(f) Within a tier, the five HP configs are equally likely** (§03: "种内五种血量各20.00%"). The protected draw weights each legal config by its tier's stage weight.
- **(g) Feature Spin soldiers' boosted HP and attack** are `base × mult / 100`. They are exact integers because the multipliers are 2/4/6/8. Feature Spin's minimum attack of 100 and minimum monster HP of 75 hold naturally, so they need no rule.
- **(h) A crit is rolled only on an attack that would not kill by itself.** This matches §04.2 ("保底阶段自然一击击杀；后续每次攻击独立5.00%暴击") and uses fewer draws.
- **(i) Local mode** (demo coins, the round drawn in the browser) exists as in the template, for development and demos.
- **(j) The win is credited at spin.** The page hides it until playback ends, and sends `hub:balance` only then. If the hub refreshes its own balance during a round, it can show the win early. Scratch-card avoided this by paying at reveal. Q11 chose pay-at-spin; revisit it if this matters.

## Units

- Probabilities are integer **basis points** (bp, out of 10,000).
- Rewards, multipliers and totals are integer **hundredths of the bet** (`43` = 0.43×; cap `1_000_000` = 10,000.00×).
- HP and attack are integers. Money is integer cents.
- No floating point in `server/`, except the simulator's statistics.

## Tables (also `spec/undead-legion-settings.json`)

**Opening outcome** (one draw of `randInt(10000)`, walked in this order):

| Outcome | L1 | L2 | L3 |
|---|---|---|---|
| Footman | 1220 | 645 | 48 |
| Armoured | 645 | 342 | 25 |
| Death Knight | 48 | 25 | 2 |
| Feature Spin tier 1 / 2 / 3 | 15 | 10 | 4 |
| Blank | 6971 | | |

**Soldiers.** Feature Spin soldiers draw type and level independently:
- type: Footman 6000, Armoured 3000, Death Knight 1000;
- level: L1 6000, L2 3000, L3 1000.

Their HP multiplier and attack multiplier are drawn independently from ×2 6000, ×4 2500, ×6 1000, ×8 500.

| Type | HP | L1 atk | L2 atk | L3 atk |
|---|---|---|---|---|
| Footman | 100 | 50 | 140 | 250 |
| Armoured | 200 | 120 | 220 | 300 |
| Death Knight | 300 | 160 | 250 | 390 |

**Feature Spin tier from a chest:** 5000 / 3500 / 1500 bp.

**Monsters**, `hp / pay` (pay in hundredths). Within a tier the configs are listed in this order:

| Tier | Normal | Feature Spin |
|---|---|---|
| 1 | 50/43, 75/64, 125/107, 130/111, 150/128 | 75/64, 113/96, 188/160, 195/167, 225/192 |
| 2 | 180/95, 200/105, 210/110, 225/118, 230/121 | 270/142, 300/157, 315/165, 338/177, 345/181 |
| 3 | 300/172, 320/183, 345/198, 360/206, 385/221 | 450/258, 480/275, 518/297, 540/310, 578/331 |
| 4 | 400/328, 425/348, 450/369, 475/389, 500/410 | 600/491, 638/522, 675/553, 713/584, 750/614 |
| 5 | 520/573, 545/601, 570/628, 590/650, 615/678 | 780/860, 818/901, 855/943, 885/976, 923/1017 |

**Stages:**
- A world's stage is `floor(kills / L) + 1`, with L = 3 in normal mode and 5 in Feature Spin.
- Protected kills: normal 1, Feature Spin 5.
- Tier weights per stage, in bp. Stage 6 and up is 2000 each.

| Stage | T1 | T2 | T3 | T4 | T5 |
|---|---|---|---|---|---|
| 1 | 2000 | 2000 | 2000 | 2000 | 2000 |
| 2 | 1887 | 2453 | 1887 | 1887 | 1886 |
| 3 | 1887 | 1887 | 2453 | 1887 | 1886 |
| 4 | 1887 | 1887 | 1887 | 2453 | 1886 |
| 5 | 1887 | 1887 | 1887 | 1887 | 2452 |

- Growth is 130 (1.30×). m_6..m_10 = 130, 169, 220, 286, 371.

**Chests**, rolled independently on every kill in the order heal, gold, Feature Spin:
- Heal 2000 bp. Amounts: 50 (5000), 80 (2800), 120 (1200), 200 (700), 350 (300).
- Gold 2000 bp. Multipliers: ×2 (5250), ×3 (3050), ×5 (1450), ×10 (175), ×20 (75).
- Feature Spin 29 bp.

**Other values:**
- Crit 500 bp.
- Cap 1,000,000 hundredths.
- Docx targets: normal 66.50%, Feature Spin 28.50%, total 95.00%. Its unverified history figures are 67.68 / 27.16 / 94.84.

## Rules of play (R1–R13; the plans cite these)

- **R1 Opening.** `randInt(10000)` walked over the opening table gives a soldier (type, level), a Feature Spin tier, or a blank. A blank round pays 0.
- **R2 Normal soldier.** HP from its type, attack from its level, no boost.
- **R3 Feature Spin soldier.** Draw type, level, HP multiplier and attack multiplier. HP = `typeHp × hpMult / 100`, attack = `levelAtk × atkMult / 100`.
- **R4 Worlds.**
  - The normal world exists unless the round opened on Feature Spin.
  - Entering Feature Spin (from the opening or a chest in the normal world) pauses the normal world with its soldier, monster and kills. It opens a fresh Feature Spin world (kills 0) with tier T: `featureSoldiers.perTier[T-1]` soldiers (R3; one in the shipped rules, T when the field is absent), the first fighting and the rest queued.
  - When the Feature Spin world's last soldier dies, the normal world resumes. Its soldier then meets a new monster, because the kill that dropped the chest finished the old one. If there is no normal world, the round ends.
- **R5 Monster generation**, whenever the current soldier has no monster. Stage `s` comes from the world's kills (R4).
  - **Protected** when kills < protected count and at least one config has scaled HP ≤ the current soldier's attack: draw `randInt(10000)` over the legal configs, weighted as in reading (e).
  - **Otherwise:** tier from `randInt(10000)` over the stage's row (2000 each from stage 6), then config from `randInt(5)`.
  - Scaled HP = `roundHalfUp(hp × m_s / 100)` and scaled pay = `roundHalfUp(pay × m_s / 100)`, with m_s = 100 for s ≤ 5. Feature Spin uses the Feature Spin columns.
- **R6 Combat.** The soldier attacks first.
  - If attack ≥ monster HP, the monster dies.
  - Otherwise roll crit `randInt(10000) < 500`: a crit kills.
  - Otherwise the monster's HP drops by the attack, and the monster counter-attacks for its remaining HP. The soldier dies at HP ≤ 0.
  - Exchanges repeat until one side dies.
- **R7 Kill.**
  1. Kills +1, and the reward is paid at once (R10 checks the cap).
  2. Heal (`randInt(10000) < 2000`, then an amount): the soldier's HP rises by the amount.
  3. Gold (`< 2000`, then a multiplier): pays `pay × (mult − 100) / 100` more (R10 checks it).
  4. Feature Spin chest (`< 29`): in the normal world it enters Feature Spin (tier from the chest table, R4). In Feature Spin it appends one R3 soldier to the queue.
- **R8 Soldier death in Feature Spin.** The next queued soldier takes over the *same* monster with its remaining HP. With an empty queue, the world ends (R4).
- **R9 Soldier death in the normal world** ends the round.
- **R10 Cap.** Payments are added to the round total and to the world's subtotal (normal or Feature Spin). If the total would reach `maxWin`, pay only up to `maxWin`, mark the round capped, and end it at once.
- **R11 Money.** Payout cents = `floor(bet × total / 100)`.
- **R12 Termination.**
  - Every kill pays ≥ 1 hundredth (rule check), so a round has at most `maxWin` kills.
  - Every exchange without a kill costs the soldier ≥ 1 HP, so every fight ends.
- **R13 Reels.**
  - Symbols: 0 Footman (crossed swords), 1 Armoured (shield), 2 Death Knight (horse), 3 Orb (Feature Spin), 4 Skull, 5 Tombstone.
  - A soldier of level L shows its symbol a uniform count from L1 {3, 4, 5}, L2 {6, 7, 8}, L3 {9}.
  - Feature Spin tier T shows T + 2 orbs. A blank shows nothing three times.
  - Each remaining cell is drawn uniformly from the symbols other than the result's symbol that appear fewer than 2 times. Then a Fisher–Yates shuffle.
  - Feature Spin soldiers each get their own reel showing their type and level. Orbs there are filler only.

## Event script (Plan A produces, Plan B plays)

`playRound(rules, draw, { record: true })` returns `events`, in order. HP and attack are integers. `pay`, `total`, `extra` and `mult` are hundredths.

```ts
type World = 'normal' | 'feature'
interface SoldierView { id: number; type: 0 | 1 | 2; level: 1 | 2 | 3; hp: number; atk: number; hpMult: number; atkMult: number } // mults 100 = none; id counts from 1 per round
type RoundEvent =
  | { e: 'reels'; world: World; cells: number[] }                      // one 3×3 spin shown (opening, or a Feature Spin soldier's)
  | { e: 'summon'; world: World; soldier: SoldierView; queued: boolean } // queued: waits in the Feature Spin queue
  | { e: 'monster'; world: World; stage: number; tier: number; config: number; hp: number; pay: number; protected: boolean }
  | { e: 'hit'; dmg: number; crit: boolean; monsterHp: number }          // monsterHp after the hit (0 on a kill)
  | { e: 'counter'; dmg: number; soldierHp: number }
  | { e: 'kill'; pay: number; total: number }                           // pay actually added (cap-truncated)
  | { e: 'heal'; amount: number; soldierHp: number }
  | { e: 'gold'; mult: number; extra: number; total: number }
  | { e: 'featureChest'; world: World }                                 // followed by enterFeature (normal) or reels+summon (feature)
  | { e: 'enterFeature'; tier: 1 | 2 | 3 }
  | { e: 'fall'; soldier: number }
  | { e: 'takeover'; soldier: number }
  | { e: 'exitFeature' }
  | { e: 'end'; total: number; normal: number; feature: number; capped: boolean }
```

A recorded round always starts with `reels` and ends with exactly one `end`.
