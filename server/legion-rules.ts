// The Undead Legion rules shared by the server, the page and the tools: the V7.2 tables as one rules
// object, the stage multipliers, weighted picks, the rule checks and a seeded random source.
// All units are integers (design "Units"): probabilities in ppm out of 1,000,000, pays and multipliers in
// hundredths of the bet, round money in pay units (PAY_UNIT per bet), HP and attack in points, money in cents.
// This module imports nothing at runtime, so the page can load it in a browser.

export const PPM = 1_000_000
/** Round totals and event money are in pay units: PAY_UNIT of them make one bet. A pay of p hundredths is p × 100 units. */
export const PAY_UNIT = 10_000
/** Attack exchanges after which the engine gives up on a round (shipped rules use a few hundred). checkRules does not bound a round's length, so a round past this is refunded: the engine throws 'round too long' and the server returns the bet. */
export const MAX_EXCHANGES = 100_000

export type Label = 'opening' | 'featureTier' | 'soldierType' | 'soldierLevel' | 'hpMult' | 'atkMult'
  | 'protected' | 'tier' | 'config' | 'crit' | 'heal' | 'healAmount' | 'gold' | 'goldMult' | 'featureChest' | 'reel'
  | 'soldierCount' | 'bossCrit' | 'treasure' | 'revive' | 'horn'
/** A uniform integer in [0, n). */
export type Draw = (n: number, label: Label) => number
/** `weight` is in ppm. */
export interface Weighted { value: number; weight: number }
/** `tier` 1..5; `pay` in hundredths of the bet (a kill pays `pay` × 100 pay units). */
export interface Monster { tier: number; hp: number; pay: number }
export interface Rules {
  schema: 3
  /** In hundredths of the bet: 500,000 is 5,000×. */
  maxWin: number
  betSteps: number[]
  /** soldier[type 0..2][level-1], feature[tier-1], blank; ppm. */
  opening: { soldier: number[][]; feature: number[]; blank: number }
  /** Index = type: 0 Infantry, 1 Heavy Armour, 2 Knight. */
  soldiers: { hp: number; atk: number[] }[]
  /**
   * `multValues`: the HP and attack boosts in hundredths; `multWeights[tier - 1][i]`: ppm of `multValues[i]` in a Feature Spin of that tier.
   * `count[tier - 1][n - 1]`: ppm of n = 1..4 opening soldiers; `strength[tier - 1][n - 1]`: Legion Strength in hundredths (113 = ×1.13);
   * `minAtk`: the attack floor in points, applied before Legion Strength.
   */
  featureSoldiers: { type: number[]; level: number[]; multValues: number[]; multWeights: number[][]; count: number[][]; strength: number[][]; minAtk: number }
  /** The Boss fight, tiers 1..3: Conquest `quota` kills, the Undead Lord's `hp` and `counter` (points), the Clear Prize `prize` and Lord's Treasure `treasure` (hundredths, weights ppm); `critMult` in hundredths; `hornPpm`: the War Horn chance per turn. */
  boss: { quota: number[]; hp: number[]; counter: number[]; prize: number[]; treasure: Weighted[]; critMult: number; hornPpm: number }
  /** Revival: the ppm chance, and the percent of summoned HP and of attack a revived soldier keeps. */
  revival: { ppm: number; hpPct: number; atkPct: number }
  featureTierFromChest: number[]
  critPpm: number
  protectedKills: { normal: number; feature: number }
  stageLength: { normal: number; feature: number }
  /** Stages 1..5 by tiers 1..5. */
  stageWeights: number[][]
  /** Per-stage growth from stage 6, in hundredths. */
  growth: number
  /** Pay multiplier in hundredths by the soldier's kill number 1, 2, …; the last value repeats. */
  streak: number[]
  /** 25 each, tier-major, in table order. */
  monsters: { normal: Monster[]; feature: Monster[] }
  chests: { healPpm: number; heal: Weighted[]; goldPpm: number; gold: Weighted[]; featurePpm: { normal: number; feature: number } }
  /** Buy Feature: `price` in whole bets for tiers 1..3. */
  buyFeature: { enabled: boolean; price: number[] }
}

export const RULES: Rules = {
  schema: 3,
  maxWin: 500_000,
  betSteps: [100, 200, 300, 400, 500, 600, 800, 1000, 1500, 2000, 2500],
  opening: {
    soldier: [
      [87400, 31200, 6200],
      [50800, 18200, 3600],
      [20700, 7400, 1500],
    ],
    feature: [585, 243, 72],
    blank: 772100,
  },
  soldiers: [
    {
      hp: 180,
      atk: [60, 140, 250],
    },
    {
      hp: 320,
      atk: [110, 210, 320],
    },
    {
      hp: 480,
      atk: [160, 260, 400],
    },
  ],
  featureSoldiers: {
    type: [600000, 300000, 100000],
    level: [600000, 300000, 100000],
    multValues: [200, 400, 600, 800, 1000, 1200],
    multWeights: [
      [600000, 250000, 100000, 50000, 0, 0],
      [260000, 400000, 220000, 90000, 30000, 0],
      [0, 110000, 350000, 300000, 150000, 90000],
    ],
    count: [
      [700000, 250000, 50000, 0],
      [200000, 450000, 300000, 50000],
      [50000, 250000, 450000, 250000],
    ],
    strength: [
      [113, 84, 71, 100],
      [141, 105, 88, 76],
      [163, 120, 99, 87],
    ],
    minAtk: 100,
  },
  boss: {
    quota: [15, 25, 35],
    hp: [4320, 9890, 26090],
    counter: [300, 450, 600],
    prize: [21700, 53200, 110100],
    treasure: [
      { value: 100, weight: 600000 },
      { value: 150, weight: 240000 },
      { value: 200, weight: 100000 },
      { value: 300, weight: 50000 },
      { value: 500, weight: 10000 },
    ],
    critMult: 300,
    hornPpm: 30000,
  },
  revival: { ppm: 150000, hpPct: 50, atkPct: 50 },
  featureTierFromChest: [650000, 270000, 80000],
  critPpm: 80_000,
  protectedKills: { normal: 2, feature: 5 },
  stageLength: { normal: 3, feature: 5 },
  stageWeights: [
    [200000, 200000, 200000, 200000, 200000],
    [188700, 245300, 188700, 188700, 188600],
    [188700, 188700, 245300, 188700, 188600],
    [188700, 188700, 188700, 245300, 188600],
    [188700, 188700, 188700, 188700, 245200],
  ],
  growth: 130,
  streak: [100, 100, 110, 125, 150, 200],
  monsters: {
    normal: [
      { tier: 1, hp: 50, pay: 23 },
      { tier: 1, hp: 75, pay: 29 },
      { tier: 1, hp: 125, pay: 40 },
      { tier: 1, hp: 130, pay: 41 },
      { tier: 1, hp: 150, pay: 44 },
      { tier: 2, hp: 180, pay: 49 },
      { tier: 2, hp: 200, pay: 52 },
      { tier: 2, hp: 210, pay: 53 },
      { tier: 2, hp: 225, pay: 57 },
      { tier: 2, hp: 230, pay: 57 },
      { tier: 3, hp: 300, pay: 67 },
      { tier: 3, hp: 320, pay: 69 },
      { tier: 3, hp: 345, pay: 72 },
      { tier: 3, hp: 360, pay: 74 },
      { tier: 3, hp: 385, pay: 78 },
      { tier: 4, hp: 400, pay: 80 },
      { tier: 4, hp: 425, pay: 83 },
      { tier: 4, hp: 450, pay: 85 },
      { tier: 4, hp: 475, pay: 88 },
      { tier: 4, hp: 500, pay: 91 },
      { tier: 5, hp: 520, pay: 93 },
      { tier: 5, hp: 545, pay: 95 },
      { tier: 5, hp: 570, pay: 99 },
      { tier: 5, hp: 590, pay: 101 },
      { tier: 5, hp: 615, pay: 103 },
    ],
    feature: [
      { tier: 1, hp: 75, pay: 27 },
      { tier: 1, hp: 113, pay: 41 },
      { tier: 1, hp: 188, pay: 67 },
      { tier: 1, hp: 195, pay: 70 },
      { tier: 1, hp: 225, pay: 81 },
      { tier: 2, hp: 270, pay: 97 },
      { tier: 2, hp: 300, pay: 108 },
      { tier: 2, hp: 315, pay: 113 },
      { tier: 2, hp: 338, pay: 121 },
      { tier: 2, hp: 345, pay: 124 },
      { tier: 3, hp: 450, pay: 162 },
      { tier: 3, hp: 480, pay: 172 },
      { tier: 3, hp: 518, pay: 186 },
      { tier: 3, hp: 540, pay: 194 },
      { tier: 3, hp: 578, pay: 207 },
      { tier: 4, hp: 600, pay: 216 },
      { tier: 4, hp: 638, pay: 230 },
      { tier: 4, hp: 675, pay: 243 },
      { tier: 4, hp: 713, pay: 257 },
      { tier: 4, hp: 750, pay: 270 },
      { tier: 5, hp: 780, pay: 280 },
      { tier: 5, hp: 818, pay: 294 },
      { tier: 5, hp: 855, pay: 307 },
      { tier: 5, hp: 885, pay: 318 },
      { tier: 5, hp: 923, pay: 332 },
    ],
  },
  chests: {
    healPpm: 250_000,
    heal: [
      { value: 60, weight: 450000 },
      { value: 100, weight: 300000 },
      { value: 150, weight: 140000 },
      { value: 250, weight: 80000 },
      { value: 400, weight: 30000 },
    ],
    goldPpm: 179_000,
    gold: [
      { value: 200, weight: 500000 },
      { value: 300, weight: 280000 },
      { value: 500, weight: 140000 },
      { value: 1000, weight: 55000 },
      { value: 2500, weight: 20000 },
      { value: 5000, weight: 5000 },
    ],
    featurePpm: { normal: 1_085, feature: 6_000 },
  },
  buyFeature: { enabled: true, price: [95, 248, 512] },
}

const MAX_TOTAL = 2 ** 48
const MAX_WIN_LIMIT = 10_000_000
const MAX_PAYOUT_CENTS = 10 ** 12
const MAX_STAGE_MULT = 10 ** 12
const MAX_BET_CENTS = 100_000_000
const MAX_SOLDIER_STAT = 100_000
const MAX_FEATURE_MULT = 10_000
const MAX_HEAL = 10_000
const MAX_GOLD_MULT = 100_000
const MAX_MONSTER_HP = 1_000_000
const MAX_GROWTH = 1_000
const MAX_KILLS_TO_CAP = 100_000
const MAX_STRENGTH = 1_000
const MAX_MIN_ATK = 100_000
const MAX_QUOTA = 100_000
const MAX_BOSS_HP = 10_000_000
const MAX_COUNTER = 1_000_000
const MAX_CRIT_MULT = 10_000
const MAX_TREASURE = 100_000

/** round(num / den) with halves rounding up, for non-negative integers. */
export function roundHalfUp(num: bigint, den: bigint): number {
  return Number((2n * num + den) / (2n * den))
}

/** floor(kills / length) + 1. */
export function stageOf(kills: number, length: number): number {
  return Math.floor(kills / length) + 1
}

const multCache = new Map<number, number[]>()

/** 100 for stage <= 5; from stage 6, roundHalfUp(growth^k / 100^(k-1)) with k = stage - 5, from the exact power. */
export function stageMult(rules: Rules, stage: number): number {
  if (stage <= 5 || rules.growth === 100) return 100
  let cache = multCache.get(rules.growth)
  if (!cache) multCache.set(rules.growth, cache = [])
  const k = stage - 5
  let m = cache[k]
  if (m === undefined) {
    m = Math.min(MAX_STAGE_MULT, roundHalfUp(BigInt(rules.growth) ** BigInt(k), 100n ** BigInt(k - 1)))
    cache[k] = m
  }
  return m
}

/** The stage's tier weights in ppm: its row for stages 1..5, then 200,000 each. Always a fresh array. */
export function tierWeights(rules: Rules, stage: number): number[] {
  return stage <= 5 ? rules.stageWeights[stage - 1].slice() : [200_000, 200_000, 200_000, 200_000, 200_000]
}

/** A monster of the world's table with HP and pay scaled by the stage multiplier, rounded half up. */
export function scaledMonster(rules: Rules, world: 'normal' | 'feature', index: number, stage: number): Monster {
  const base = rules.monsters[world][index]
  const m = BigInt(stageMult(rules, stage))
  return { tier: base.tier, hp: roundHalfUp(BigInt(base.hp) * m, 100n), pay: roundHalfUp(BigInt(base.pay) * m, 100n) }
}

/** The index whose cumulative range holds `r`, for `r` in [0, sum of weights). */
export function pickWeighted(weights: number[], r: number): number {
  let upTo = 0
  for (let i = 0; i < weights.length; i++) {
    upTo += weights[i]
    if (r < upTo) return i
  }
  throw new RangeError(`pickWeighted: ${r} is outside the weights`)
}

/** A seeded randInt (mulberry32), for the simulator and tests. Uniform below n for n up to 2^48. */
export function seeded(seed: number): (n: number) => number {
  let s = seed >>> 0
  const next32 = () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return (t ^ (t >>> 14)) >>> 0
  }
  return (n: number) => {
    if (!Number.isInteger(n) || n < 1 || n > MAX_TOTAL) throw new Error(`randInt: n must be 1–2^48, not ${n}`)
    const range = n <= 2 ** 32 ? 2 ** 32 : MAX_TOTAL
    const limit = Math.floor(range / n) * n
    let v: number
    do v = range === 2 ** 32 ? next32() : (next32() & 0xffff) * 2 ** 32 + next32()
    while (v >= limit)
    return v % n
  }
}

/** A Draw from `seeded(seed)` that ignores the label. */
export function seededDraw(seed: number): Draw {
  const next = seeded(seed)
  return (n) => next(n)
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v)
const isIntArr = (v: unknown, len: number): v is number[] => Array.isArray(v) && v.length === len && v.every(isInt)

/** The faults in `rules`, as messages; an empty array means the rules are valid. */
export function checkRules(rules: unknown): string[] {
  const errs: string[] = []
  if (!isObj(rules)) return ['rules must be an object']
  const r = rules as Record<string, any>
  if (r.schema !== 3) errs.push('schema must be 3')
  const ppmSum = (name: string, a: unknown, len: number) => {
    if (!isIntArr(a, len) || a.some((x) => x < 0)) errs.push(`${name} must be ${len} non-negative integers`)
    else if (a.reduce((x, y) => x + y, 0) !== PPM) errs.push(`${name} must sum to ${PPM}`)
  }
  const weighted = (name: string, a: unknown, len: number | [number, number], minValue: number, whole: boolean, maxValue: number) => {
    const [lo, hi] = typeof len === 'number' ? [len, len] : len
    if (!Array.isArray(a) || a.length < lo || a.length > hi || !a.every((e) => isObj(e) && isInt(e.value) && isInt(e.weight) && e.weight >= 0)) {
      errs.push(`${name} must be ${lo === hi ? lo : `${lo} to ${hi}`} { value, weight } integer pairs`)
      return
    }
    for (const e of a as Weighted[]) {
      if (e.value < minValue) errs.push(`${name} values must be at least ${minValue}`)
      else if (e.value > maxValue) errs.push(`${name} values must be at most ${maxValue}`)
      else if (whole && e.value % 100 !== 0) errs.push(`${name} values must be multiples of 100`)
    }
    if ((a as Weighted[]).reduce((x, e) => x + e.weight, 0) !== PPM) errs.push(`${name} weights must sum to ${PPM}`)
  }

  if (!isInt(r.maxWin) || r.maxWin < 1 || r.maxWin > MAX_WIN_LIMIT) errs.push(`maxWin must be an integer from 1 to ${MAX_WIN_LIMIT}`)

  const steps = r.betSteps
  if (!Array.isArray(steps) || steps.length < 1 || steps.length > 30 || !steps.every((s) => isInt(s) && s > 0 && s % 100 === 0)) {
    errs.push('betSteps must be 1 to 30 positive whole-coin cent amounts')
  } else {
    if (!steps.every((s, i) => i === 0 || s > steps[i - 1])) errs.push('betSteps must be strictly ascending')
    if (steps.some((s) => s > MAX_BET_CENTS)) errs.push(`every bet step must be at most ${MAX_BET_CENTS} cents`)
    if (isInt(r.maxWin) && BigInt(steps[steps.length - 1]) * BigInt(r.maxWin) / 100n > BigInt(MAX_PAYOUT_CENTS)) {
      errs.push('the largest bet times maxWin must not exceed 10^12 cents')
    }
  }

  const o = r.opening
  if (!isObj(o) || !Array.isArray(o.soldier) || o.soldier.length !== 3 || !o.soldier.every((row: unknown) => isIntArr(row, 3))
    || !isIntArr(o.feature, 3) || !isInt(o.blank)) {
    errs.push('opening must hold soldier 3x3, feature 3 and blank')
  } else {
    const all = [...o.soldier.flat(), ...o.feature, o.blank]
    if (all.some((x: number) => x < 0)) errs.push('opening entries must not be negative')
    if (all.reduce((x: number, y: number) => x + y, 0) !== PPM) errs.push(`opening must sum to ${PPM}`)
  }

  if (!Array.isArray(r.soldiers) || r.soldiers.length !== 3 || !r.soldiers.every((s: any) => isObj(s) && isInt(s.hp) && s.hp > 0 && isIntArr(s.atk, 3) && s.atk.every((a: number) => a > 0))) {
    errs.push('soldiers must be 3 types with hp > 0 and 3 attacks > 0')
  } else if (r.soldiers.some((s: any) => s.hp > MAX_SOLDIER_STAT || s.atk.some((a: number) => a > MAX_SOLDIER_STAT))) {
    errs.push(`soldier hp and attack must be at most ${MAX_SOLDIER_STAT}`)
  }

  const fs = r.featureSoldiers
  if (!isObj(fs)) errs.push('featureSoldiers must be an object')
  else {
    ppmSum('featureSoldiers.type', fs.type, 3)
    ppmSum('featureSoldiers.level', fs.level, 3)
    const mv = fs.multValues
    if (!Array.isArray(mv) || mv.length < 1 || mv.length > 12 || !mv.every((v: unknown) => isInt(v) && v >= 100 && v <= MAX_FEATURE_MULT && v % 100 === 0)) {
      errs.push(`featureSoldiers.multValues must be 1 to 12 whole multiples of 100 from 100 to ${MAX_FEATURE_MULT}`)
    } else if (!Array.isArray(fs.multWeights) || fs.multWeights.length !== 3
      || !fs.multWeights.every((row: unknown) => isIntArr(row, mv.length) && row.every((x: number) => x >= 0) && row.reduce((a: number, b: number) => a + b, 0) === PPM)) {
      errs.push(`featureSoldiers.multWeights must have one row per tier, each as long as multValues and summing to ${PPM}`)
    }
    if (!Array.isArray(fs.count) || fs.count.length !== 3) errs.push('featureSoldiers.count must have one row per tier')
    else fs.count.forEach((row: unknown, i: number) => ppmSum(`featureSoldiers.count[${i}]`, row, 4))
    if (!Array.isArray(fs.strength) || fs.strength.length !== 3 || !fs.strength.every((row: unknown) => isIntArr(row, 4) && row.every((x: number) => x >= 1 && x <= MAX_STRENGTH))) {
      errs.push(`featureSoldiers.strength must have one row per tier of 4 integers from 1 to ${MAX_STRENGTH}`)
    }
    if (!isInt(fs.minAtk) || fs.minAtk < 0 || fs.minAtk > MAX_MIN_ATK) errs.push(`featureSoldiers.minAtk must be an integer from 0 to ${MAX_MIN_ATK}`)
  }
  ppmSum('featureTierFromChest', r.featureTierFromChest, 3)

  if (!isInt(r.critPpm) || r.critPpm < 0 || r.critPpm > PPM) errs.push(`critPpm must be an integer from 0 to ${PPM}`)
  for (const k of ['protectedKills', 'stageLength'] as const) {
    const v = r[k]
    if (!isObj(v) || !isInt(v.normal) || !isInt(v.feature)) errs.push(`${k} must hold integer normal and feature`)
    else if (k === 'protectedKills' && (v.normal < 0 || v.feature < 0)) errs.push('protectedKills must not be negative')
    else if (k === 'stageLength' && (v.normal < 1 || v.feature < 1)) errs.push('stageLength must be at least 1')
  }

  if (!Array.isArray(r.stageWeights) || r.stageWeights.length !== 5) errs.push('stageWeights must have 5 rows')
  else r.stageWeights.forEach((row: unknown, i: number) => ppmSum(`stageWeights[${i}]`, row, 5))

  if (!Array.isArray(r.streak) || r.streak.length < 1 || r.streak.length > 20 || !r.streak.every((v: unknown) => isInt(v) && v >= 100 && v <= 10_000)) {
    errs.push('streak must be 1 to 20 integers from 100 to 10000')
  }
  if (!isInt(r.growth) || r.growth < 100 || r.growth > MAX_GROWTH) errs.push(`growth must be an integer from 100 to ${MAX_GROWTH}`)

  const m = r.monsters
  let minPay = Infinity
  for (const w of ['normal', 'feature'] as const) {
    const list = isObj(m) ? m[w] : undefined
    if (!Array.isArray(list) || list.length !== 25) {
      errs.push(`monsters.${w} must have 25 entries, tier-major 1..5 x 5`)
      continue
    }
    list.forEach((e: any, i: number) => {
      if (!isObj(e) || !isInt(e.tier) || !isInt(e.hp) || !isInt(e.pay)) errs.push(`monsters.${w}[${i}] must hold integer tier, hp and pay`)
      else {
        if (e.tier !== Math.floor(i / 5) + 1) errs.push(`monsters.${w}[${i}] must be tier ${Math.floor(i / 5) + 1}`)
        if (e.hp < 1) errs.push(`monsters.${w}[${i}] hp must be at least 1`)
        else if (e.hp > MAX_MONSTER_HP) errs.push(`monsters.${w}[${i}] hp must be at most ${MAX_MONSTER_HP}`)
        if (e.pay < 1) errs.push(`monsters.${w}[${i}] pay must be at least 1`)
        else if (isInt(r.maxWin) && e.pay > r.maxWin) errs.push(`monsters.${w}[${i}] pay must not exceed maxWin`)
        else if (isInt(r.maxWin) && e.pay >= 1 && minPay > e.pay) minPay = e.pay
      }
    })
  }

  if (isInt(r.maxWin) && minPay < Infinity && Math.floor(r.maxWin / minPay) > MAX_KILLS_TO_CAP) {
    errs.push(`maxWin divided by the smallest monster pay must not exceed ${MAX_KILLS_TO_CAP}`)
  }

  const c = r.chests
  if (!isObj(c)) errs.push('chests must be an object')
  else {
    const fp = c.featurePpm
    if (!isInt(c.healPpm) || !isInt(c.goldPpm) || !isObj(fp) || !isInt(fp.normal) || !isInt(fp.feature) || c.healPpm < 0 || c.goldPpm < 0 || fp.normal < 0 || fp.feature < 0
      || c.healPpm + c.goldPpm + Math.max(fp.normal, fp.feature) > PPM) errs.push(`chests healPpm, goldPpm and featurePpm (normal and feature) must be non-negative and sum to at most ${PPM}`)
    weighted('chests.heal', c.heal, 5, 1, false, MAX_HEAL)
    weighted('chests.gold', c.gold, [1, 6], 100, true, MAX_GOLD_MULT)
  }
  const bf = r.buyFeature
  if (!isObj(bf) || typeof bf.enabled !== 'boolean' || !isIntArr(bf.price, 3) || bf.price.some((p: number) => p < 1 || p > 100_000)) {
    errs.push('buyFeature must hold enabled (true or false) and 3 integer prices from 1 to 100000')
  }

  const b = r.boss
  if (!isObj(b)) errs.push('boss must be an object')
  else {
    const three = (name: string, a: unknown, lo: number, hi: number) => {
      if (!isIntArr(a, 3) || a.some((x) => x < lo || x > hi)) errs.push(`boss.${name} must be 3 integers from ${lo} to ${hi}`)
    }
    three('quota', b.quota, 1, MAX_QUOTA)
    three('hp', b.hp, 1, MAX_BOSS_HP)
    three('counter', b.counter, 0, MAX_COUNTER)
    three('prize', b.prize, 1, isInt(r.maxWin) ? r.maxWin : 0)
    weighted('boss.treasure', b.treasure, [1, 8], 100, false, MAX_TREASURE)
    if (!isInt(b.critMult) || b.critMult < 100 || b.critMult > MAX_CRIT_MULT) errs.push(`boss.critMult must be an integer from 100 to ${MAX_CRIT_MULT}`)
    if (!isInt(b.hornPpm) || b.hornPpm < 0 || b.hornPpm > PPM) errs.push(`boss.hornPpm must be an integer from 0 to ${PPM}`)
  }
  const rv = r.revival
  if (!isObj(rv)) errs.push('revival must be an object')
  else {
    if (!isInt(rv.ppm) || rv.ppm < 0 || rv.ppm > PPM) errs.push(`revival.ppm must be an integer from 0 to ${PPM}`)
    for (const k of ['hpPct', 'atkPct'] as const) if (!isInt(rv[k]) || rv[k] < 1 || rv[k] > 100) errs.push(`revival.${k} must be an integer from 1 to 100`)
  }
  return errs
}
