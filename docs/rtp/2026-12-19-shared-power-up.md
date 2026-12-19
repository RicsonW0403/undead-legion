# Measured RTP, the shared power-up (2026-12-19)

The owner's change to the V7.2 rules: one HP and attack boost is drawn as a Feature Spin starts, from the tier's own row
of weights, and every soldier in it has it (the opening legion, purple-chest and War Horn Reinforcements). Before, each
soldier drew its own. Types, levels, Legion Strength and every table are as they were.

Sharing one boost makes the whole legion strong or weak together. Normal spins return the same; a bought tier 3 returned
96.8% of its 512x price, over the 95% ceiling, so its price is now **524x**. Tiers 1 and 2 return a little less than
before and keep their prices (95x / 248x).

Seed 1, rules `RULES`, the engine's own simulator.

| Figure | shared | each its own (V7.2, 2026-12-14) |
|---|---|---|
| total RTP | 94.61% ± 0.15% | 94.63% ± 0.15% |
| normal RTP | 66.41% ± 0.03% | 66.41% ± 0.03% |
| Feature Spin RTP | 28.20% ± 0.14% | 28.22% ± 0.14% |
| Buy tier 1 mean, RTP | 88.961x, **93.643%** ± 0.047% at 95x | 89.903x, 94.635% at 95x |
| Buy tier 2 mean, RTP | 233.657x, **94.217%** ± 0.043% at 248x | 234.914x, 94.723% at 248x |
| Buy tier 3 mean, RTP | 495.642x, **94.588%** ± 0.041% at 524x | 484.025x, 94.536% at 512x |
| Clear rate in buys, tier 1 / 2 / 3 | 17.69 / 19.55 / 20.31% | 17.79 / 19.10 / 19.41% |
| Buy median (bets) | 32.25 / 96.86 / 191.58 | 33.77 / 99.56 / 191.85 |
| Cap (5,000x) | 29 of 100M spins, 0.20% of tier 3 buys | 33 of 100M spins, 0.19% of tier 3 buys |
| Cash RTP at 1 coin | 94.557% | 94.570% |

A rules revision an admin saved before this change keeps its own prices: if one is live, its tier 3 price must be raised
to 524 by hand.

## Commands and output

`node tools/simulate.mjs 100000000 1 --caps=500000`

```
100,000,000 rounds · seed 1 · caps 500000
cap        total             normal            Feature Spin
500000     94.61% ± 0.15%    66.41% ± 0.03%    28.20% ± 0.14%
V7.2       94.81%            66.40%            28.40%
(± is 1 standard error of each figure)
openings        soldier 22.704% · Feature Spin 0.089% · blank 77.206%
Feature Spin entries per million rounds: 1,766 (opening 893, chest 873)
reinforcements per million rounds: 160
kills per round: mean 0.831, max 76
hit rate 22.794% · biggest round 5,000x the bet
spins of 10x or more 1.474% · 100x or more 0.0636% · 1000x or more 0.0046% (1 in 21,891)
Feature Spin tier 1: 114,979 entries · cleared 17.88% (20,561) · by soldier count: 1 soldier 18.07% of 80,598 · 2 soldiers 17.43% of 28,681 · 3 soldiers 17.51% of 5,700
Feature Spin tier 2: 47,521 entries · cleared 19.45% (9,244) · by soldier count: 1 soldier 19.35% of 9,547 · 2 soldiers 19.12% of 21,141 · 3 soldiers 19.64% of 14,498 · 4 soldiers 21.67% of 2,335
Feature Spin tier 3: 14,116 entries · cleared 19.71% (2,782) · by soldier count: 1 soldier 19.60% of 745 · 2 soldiers 18.99% of 3,497 · 3 soldiers 19.47% of 6,363 · 4 soldiers 20.88% of 3,511
cap 5000x: 29 hits, about 1 in 3,448,276 rounds
cash RTP at the smallest bet (1 coin): 94.557%
180.9 s · 552,937 round-plays per second (1 caps, single thread)
```

`node tools/simulate.mjs 10000000 1 --buy=1`

```
10,000,000 rounds · seed 1 · caps 500000, 1000000, 250000
cap        total             normal            Feature Spin
500000     8896.07% ± 4.47%  0.00% ± 0.00%     8896.07% ± 4.47%
1000000    8896.07% ± 4.47%  0.00% ± 0.00%     8896.07% ± 4.47%
250000     8896.07% ± 4.47%  0.00% ± 0.00%     8896.07% ± 4.47%
V7.2       94.81%            66.40%            28.40%
(± is 1 standard error of each figure)
openings        soldier 0.000% · Feature Spin 100.000% · blank 0.000%
Feature Spin entries per million rounds: 1,000,000 (opening 1,000,000, chest 0)
reinforcements per million rounds: 63,700
kills per round: mean 11.056, max 15
hit rate 100.000% · biggest round 1,519.838x the bet
spins of 10x or more 77.624% · 100x or more 19.5963% · 1000x or more 0.1789% (1 in 559)
Feature Spin tier 1: 10,000,000 entries · cleared 17.69% (1,769,186) · by soldier count: 1 soldier 17.82% of 7,001,174 · 2 soldiers 17.43% of 2,499,147 · 3 soldiers 17.27% of 499,679
cap 5000x: 0 hits in 10,000,000 rounds (rate < 3/10,000,000 at 95%)
cap 10000x: 0 hits in 10,000,000 rounds (rate < 3/10,000,000 at 95%)
cap 2500x: 0 hits in 10,000,000 rounds (rate < 3/10,000,000 at 95%)
buy tier 1: price 95x · mean 88.961x ± 0.045 · RTP 93.643% ± 0.047%
buy payouts: median 32.2475x · top 1% from 690.8175x · below price 80.095%
buy payouts: below price 80.095% · under 10x 22.376% · under 50x 66.424% · under 200x 82.043% · 200x+ 17.957% · 1000x+ 0.179%
303.8 s · 98,740 round-plays per second (3 caps, single thread)
```

`node tools/simulate.mjs 10000000 1 --buy=2`

```
10,000,000 rounds · seed 1 · caps 500000, 1000000, 250000
cap        total             normal            Feature Spin
500000     23365.72% ± 10.73%0.00% ± 0.00%     23365.72% ± 10.73%
1000000    23365.72% ± 10.73%0.00% ± 0.00%     23365.72% ± 10.73%
250000     23310.77% ± 10.60%0.00% ± 0.00%     23310.77% ± 10.60%
V7.2       94.81%            66.40%            28.40%
(± is 1 standard error of each figure)
openings        soldier 0.000% · Feature Spin 100.000% · blank 0.000%
Feature Spin entries per million rounds: 1,000,000 (opening 1,000,000, chest 0)
reinforcements per million rounds: 124,007
kills per round: mean 21.367, max 25
hit rate 100.000% · biggest round 3,177.804x the bet
spins of 10x or more 96.489% · 100x or more 47.3202% · 1000x or more 3.3872% (1 in 30)
Feature Spin tier 2: 10,000,000 entries · cleared 19.55% (1,954,662) · by soldier count: 1 soldier 19.23% of 2,000,025 · 2 soldiers 19.24% of 4,500,057 · 3 soldiers 20.11% of 3,000,239 · 4 soldiers 20.16% of 499,679
cap 5000x: 0 hits in 10,000,000 rounds (rate < 3/10,000,000 at 95%)
cap 10000x: 0 hits in 10,000,000 rounds (rate < 3/10,000,000 at 95%)
cap 2500x: 19,518 hits, about 1 in 512 rounds
buy tier 2: price 248x · mean 233.657x ± 0.107 · RTP 94.217% ± 0.043%
buy payouts: median 96.8595x · top 1% from 1686.297x · below price 79.388%
buy payouts: below price 79.388% · under 10x 3.511% · under 50x 21.356% · under 200x 78.080% · 200x+ 21.920% · 1000x+ 3.387%
384.7 s · 77,987 round-plays per second (3 caps, single thread)
```

`node tools/simulate.mjs 10000000 1 --buy=3`

```
10,000,000 rounds · seed 1 · caps 500000, 1000000, 250000
cap        total             normal            Feature Spin
500000     49564.15% ± 21.34%0.00% ± 0.00%     49564.15% ± 21.34%
1000000    49706.74% ± 21.67%0.00% ± 0.00%     49706.74% ± 21.67%
250000     48027.31% ± 19.26%0.00% ± 0.00%     48027.31% ± 19.26%
V7.2       94.81%            66.40%            28.40%
(± is 1 standard error of each figure)
openings        soldier 0.000% · Feature Spin 100.000% · blank 0.000%
Feature Spin entries per million rounds: 1,000,000 (opening 1,000,000, chest 0)
reinforcements per million rounds: 201,888
kills per round: mean 34.586, max 35
hit rate 100.000% · biggest round 5,000x the bet
spins of 10x or more 100.000% · 100x or more 98.0520% · 1000x or more 20.3086% (1 in 5)
Feature Spin tier 3: 10,000,000 entries · cleared 20.31% (2,030,814) · by soldier count: 1 soldier 19.71% of 500,029 · 2 soldiers 20.04% of 2,499,563 · 3 soldiers 20.26% of 4,501,215 · 4 soldiers 20.79% of 2,499,193
cap 5000x: 20,127 hits, about 1 in 497 rounds
cap 10000x: 0 hits in 10,000,000 rounds (rate < 3/10,000,000 at 95%)
cap 2500x: 136,494 hits, about 1 in 73 rounds
buy tier 3: price 524x · mean 495.642x ± 0.213 · RTP 94.588% ± 0.041%
buy payouts: median 191.584x · top 1% from 3464.2835x · below price 79.385%
buy payouts: below price 79.385% · under 10x 0.000% · under 50x 0.355% · under 200x 54.803% · 200x+ 45.197% · 1000x+ 20.309%
483.7 s · 62,021 round-plays per second (3 caps, single thread)
```
