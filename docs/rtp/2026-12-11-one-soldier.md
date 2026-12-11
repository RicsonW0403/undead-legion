# Measured RTP, V5.9-R2 rules with one soldier per Feature Spin (2026-12-11)

**Superseded by `2026-12-11-v6.1.md`** (the V6.1 tables, kill streak, per-tier boosts and Buy Feature replace the values measured here).

The product owner chose one soldier per Feature Spin (2026-12-11), so `featureSoldiers.perTier` is now `[1, 1, 1]`.
The tier (3, 4 or 5 orbs) still shows on the reels but no longer changes the soldier count. The sheet gives all three
tiers the same soldier tables and states no count per tier, and its reference animation reveals one soldier on three
reels (type, level, boost). This replaces `2026-12-10-v5.9-r2.md` (`[1, 2, 3]`, 107.39%). No other rule value changed;
crit still applies in both worlds (design decision 3).

Command: `node tools/simulate.mjs 100000000 1 --caps=1000000,500000,2000000`
Seed 1, 100,000,000 rounds, rules `RULES` from `server/legion-rules.ts` (equal to `spec/undead-legion-settings.json`),
single thread, Node 24. Every cap replays each round from the same per-round seed, so all three see the same battle paths.

## Output

```
100,000,000 rounds · seed 1 · caps 1000000, 500000, 2000000
cap        total             normal            Feature Spin
1000000    95.61% ± 0.08%    68.06% ± 0.02%    27.55% ± 0.08%
500000     95.61% ± 0.08%    68.06% ± 0.02%    27.55% ± 0.08%
2000000    95.61% ± 0.08%    68.06% ± 0.02%    27.55% ± 0.08%
docx       95.00%            66.50%            28.50%
(± is 1 standard error of each figure)
openings        soldier 30.000% · Feature Spin 0.290% · blank 69.710%
Feature Spin entries per million rounds: 4,374 (opening 2,895, chest 1,479)
reinforcements per million rounds: 165
kills per round: mean 0.566, max 100
hit rate 30.290% · biggest round 1,451.91x the bet
cap 10000x: 0 hits in 100,000,000 rounds (rate < 3/100,000,000 at 95%)
cap 5000x: 0 hits in 100,000,000 rounds (rate < 3/100,000,000 at 95%)
cap 20000x: 0 hits in 100,000,000 rounds (rate < 3/100,000,000 at 95%)
273.7 s · 1,096,231 round-plays per second (3 caps, single thread)
```

## Reading

| | measured | target | sheet's history estimate | gap to target |
|---|---|---|---|---|
| total | 95.61% ± 0.08% | 95.00% | 94.84% | +0.61 points, about 8 se |
| normal | 68.06% ± 0.02% | 66.50% | 67.68% | +1.56 points, about 80 se |
| Feature Spin | 27.55% ± 0.08% | 28.50% | 27.16% | −0.95 points, about 12 se |

- The total is 0.61 points above the 95.00% target, outside 2 se. Normal mode runs 1.56 points high and Feature Spin
  0.95 points low, so the 7:3 split is off as well. Normal mode does not depend on `perTier`; it measured 68.06% before
  the change too.
- Every figure is close to the sheet's own history estimate (94.84 / 67.68 / 27.16), which the sheet says is not an
  acceptance figure.
- Cap hits: none at 5,000×, 10,000× or 20,000× in 100M rounds (rate below 3 in 100,000,000 at 95%); the biggest round
  was 1,451.91×.
- Feature Spin entries: 4,374 per million rounds (2,895 from the opening, 1,479 from chests); reinforcements from
  purple chests inside Feature Spin: 165 per million rounds.
- An earlier 20M-round check with crit only in normal mode (the sheet's §01 says "每次普通士兵攻击") measured 94.63%
  total (Feature Spin 26.63%). That reading was not adopted.
