// Test draws: forced values per label (falling back to a seeded draw), a log of every label drawn, and QUIET,
// the rules with no chests so random heals and gold never change a test's script.
import { PPM, RULES, seededDraw, type Draw, type Label, type Rules } from '../server/legion-rules.ts'
import type { ReelResult } from '../server/reels.ts'

export function forced(plan: Partial<Record<Label, number[]>>, fallback: Draw = seededDraw(1)): Draw & { left(): Partial<Record<Label, number[]>>; log: Label[] } {
  const queues: Partial<Record<Label, number[]>> = {}
  for (const k of Object.keys(plan) as Label[]) queues[k] = plan[k]!.slice()
  const log: Label[] = []
  const draw = (n: number, label: Label) => {
    log.push(label)
    const q = queues[label]
    if (q && q.length > 0) {
      const v = q.shift()!
      if (!Number.isInteger(v) || v < 0 || v >= n) throw new Error(`forced ${label}: ${v} is not below ${n}`)
      return v
    }
    return fallback(n, label)
  }
  const left = () => {
    const out: Partial<Record<Label, number[]>> = {}
    for (const k of Object.keys(queues) as Label[]) if (queues[k]!.length > 0) out[k] = queues[k]!.slice()
    return out
  }
  return Object.assign(draw, { left, log })
}

/** The V5.9-R2 tables with neutral V6.1 and V7.2 mechanics (one soldier per Feature Spin, Legion Strength 100, no attack floor, a Boss quota that is never reached, no Revival or War Horn, flat boosts, no streak, 5% crit, 1 protected normal kill, 0.29% purple chest): the frozen fixture for tests that assert V5.9 figures. */
export const V59: Rules = {
  schema: 3,
  maxWin: 1000000,
  betSteps: [100, 200, 300, 400, 500, 600, 800, 1000, 1500, 2000, 2500],
  opening: {
    soldier: [
      [122000, 64500, 4800],
      [64500, 34200, 2500],
      [4800, 2500, 200],
    ],
    feature: [1500, 1000, 400],
    blank: 697100,
  },
  soldiers: [
    {
      hp: 100,
      atk: [50, 140, 250],
    },
    {
      hp: 200,
      atk: [120, 220, 300],
    },
    {
      hp: 300,
      atk: [160, 250, 390],
    },
  ],
  featureSoldiers: {
    type: [600000, 300000, 100000],
    level: [600000, 300000, 100000],
    multValues: [200, 400, 600, 800],
    multWeights: [
      [600000, 250000, 100000, 50000],
      [600000, 250000, 100000, 50000],
      [600000, 250000, 100000, 50000],
    ],
    count: [[PPM, 0, 0, 0], [PPM, 0, 0, 0], [PPM, 0, 0, 0]],
    strength: [[100, 100, 100, 100], [100, 100, 100, 100], [100, 100, 100, 100]],
    minAtk: 0,
  },
  boss: {
    quota: [100_000, 100_000, 100_000],
    hp: [1000, 1000, 1000],
    counter: [100, 100, 100],
    prize: [10000, 10000, 10000],
    treasure: [{ value: 100, weight: PPM }],
    critMult: 300,
    hornPpm: 0,
  },
  revival: { ppm: 0, hpPct: 50, atkPct: 50 },
  featureTierFromChest: [500000, 350000, 150000],
  critPpm: 50000,
  protectedKills: { normal: 1, feature: 5 },
  stageLength: { normal: 3, feature: 5 },
  stageWeights: [
    [200000, 200000, 200000, 200000, 200000],
    [188700, 245300, 188700, 188700, 188600],
    [188700, 188700, 245300, 188700, 188600],
    [188700, 188700, 188700, 245300, 188600],
    [188700, 188700, 188700, 188700, 245200],
  ],
  growth: 130,
  streak: [100],
  monsters: {
    normal: [
      { tier: 1, hp: 50, pay: 43 },
      { tier: 1, hp: 75, pay: 64 },
      { tier: 1, hp: 125, pay: 107 },
      { tier: 1, hp: 130, pay: 111 },
      { tier: 1, hp: 150, pay: 128 },
      { tier: 2, hp: 180, pay: 95 },
      { tier: 2, hp: 200, pay: 105 },
      { tier: 2, hp: 210, pay: 110 },
      { tier: 2, hp: 225, pay: 118 },
      { tier: 2, hp: 230, pay: 121 },
      { tier: 3, hp: 300, pay: 172 },
      { tier: 3, hp: 320, pay: 183 },
      { tier: 3, hp: 345, pay: 198 },
      { tier: 3, hp: 360, pay: 206 },
      { tier: 3, hp: 385, pay: 221 },
      { tier: 4, hp: 400, pay: 328 },
      { tier: 4, hp: 425, pay: 348 },
      { tier: 4, hp: 450, pay: 369 },
      { tier: 4, hp: 475, pay: 389 },
      { tier: 4, hp: 500, pay: 410 },
      { tier: 5, hp: 520, pay: 573 },
      { tier: 5, hp: 545, pay: 601 },
      { tier: 5, hp: 570, pay: 628 },
      { tier: 5, hp: 590, pay: 650 },
      { tier: 5, hp: 615, pay: 678 },
    ],
    feature: [
      { tier: 1, hp: 75, pay: 64 },
      { tier: 1, hp: 113, pay: 96 },
      { tier: 1, hp: 188, pay: 160 },
      { tier: 1, hp: 195, pay: 167 },
      { tier: 1, hp: 225, pay: 192 },
      { tier: 2, hp: 270, pay: 142 },
      { tier: 2, hp: 300, pay: 157 },
      { tier: 2, hp: 315, pay: 165 },
      { tier: 2, hp: 338, pay: 177 },
      { tier: 2, hp: 345, pay: 181 },
      { tier: 3, hp: 450, pay: 258 },
      { tier: 3, hp: 480, pay: 275 },
      { tier: 3, hp: 518, pay: 297 },
      { tier: 3, hp: 540, pay: 310 },
      { tier: 3, hp: 578, pay: 331 },
      { tier: 4, hp: 600, pay: 491 },
      { tier: 4, hp: 638, pay: 522 },
      { tier: 4, hp: 675, pay: 553 },
      { tier: 4, hp: 713, pay: 584 },
      { tier: 4, hp: 750, pay: 614 },
      { tier: 5, hp: 780, pay: 860 },
      { tier: 5, hp: 818, pay: 901 },
      { tier: 5, hp: 855, pay: 943 },
      { tier: 5, hp: 885, pay: 976 },
      { tier: 5, hp: 923, pay: 1017 },
    ],
  },
  chests: {
    healPpm: 200000,
    heal: [
      { value: 50, weight: 500000 },
      { value: 80, weight: 280000 },
      { value: 120, weight: 120000 },
      { value: 200, weight: 70000 },
      { value: 350, weight: 30000 },
    ],
    goldPpm: 200000,
    gold: [
      { value: 200, weight: 525000 },
      { value: 300, weight: 305000 },
      { value: 500, weight: 145000 },
      { value: 1000, weight: 17500 },
      { value: 2000, weight: 7500 },
    ],
    featurePpm: { normal: 2900, feature: 2900 },
  },
  buyFeature: {
    enabled: true,
    price: [95, 248, 513],
  },
}

/** V5.9 with no chests, so random heals and gold never change a test's script. */
export const QUIET: Rules = structuredClone(V59)
QUIET.chests.healPpm = 0
QUIET.chests.goldPpm = 0
QUIET.chests.featurePpm = { normal: 0, feature: 0 }

/** QUIET with the shipped Boss fight (Undead Lord HP and counter, Clear Prize, Lord's Treasure, War Horn) and Revival, but a Conquest quota of 2 kills, so the Boss fight comes at once. */
export const BOSSY: Rules = structuredClone(QUIET)
BOSSY.boss = { ...structuredClone(RULES.boss), quota: [2, 2, 2] }
BOSSY.revival = structuredClone(RULES.revival)

/** The first opening draw of `result`'s band under `rules`: the bands are walked soldier[type][level], feature[tier], blank. */
export function openingDraw(rules: Rules, result: ReelResult): number {
  const bands = [...rules.opening.soldier.flat(), ...rules.opening.feature, rules.opening.blank]
  const index = result.kind === 'soldier' ? result.type * 3 + result.level - 1 : result.kind === 'feature' ? 9 + result.tier - 1 : 12
  return bands.slice(0, index).reduce((a, b) => a + b, 0)
}
