import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  RULES, checkRules, pickWeighted, scaledMonster, seeded, seededDraw, stageMult, stageOf, tierWeights,
  type Rules,
} from '../server/legion-rules.ts'

const spec = JSON.parse(readFileSync(new URL('../spec/undead-legion-settings.json', import.meta.url), 'utf8'))
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0)

describe('RULES', () => {
  it('matches the spec JSON', () => {
    expect(RULES).toEqual(spec.rules)
  })

  it('bp tables sum to 10,000', () => {
    expect(sum(RULES.opening.soldier.flat()) + sum(RULES.opening.feature) + RULES.opening.blank).toBe(10_000)
    expect(RULES.opening.soldier.flat().length + RULES.opening.feature.length + 1).toBe(13)
    for (const row of RULES.stageWeights) expect(sum(row)).toBe(10_000)
    expect(sum(RULES.featureSoldiers.type)).toBe(10_000)
    expect(sum(RULES.featureSoldiers.level)).toBe(10_000)
    expect(sum(RULES.featureSoldiers.mults.map((m) => m.weight))).toBe(10_000)
    expect(sum(RULES.featureTierFromChest)).toBe(10_000)
    expect(sum(RULES.chests.heal.map((m) => m.weight))).toBe(10_000)
    expect(sum(RULES.chests.gold.map((m) => m.weight))).toBe(10_000)
  })
})

describe('stage multipliers', () => {
  it('is 100 up to stage 5 and the exact power after', () => {
    for (let s = 1; s <= 5; s++) expect(stageMult(RULES, s)).toBe(100)
    expect([6, 7, 8, 9, 10].map((s) => stageMult(RULES, s))).toEqual([130, 169, 220, 286, 371])
    expect(stageMult(RULES, 11)).toBe(483)
  })
  it('is 100 at every stage when growth is 100', () => {
    const flat = { ...RULES, growth: 100 }
    for (const s of [1, 6, 50, 5000]) expect(stageMult(flat, s)).toBe(100)
  })
  it('clamps at 10^12 so it can never overflow', () => {
    const steep = { ...RULES, growth: 1000 }
    expect([6, 14, 15].map((s) => stageMult(steep, s))).toEqual([1000, 10 ** 11, 10 ** 12])
    expect(stageMult(steep, 16)).toBe(10 ** 12)
    expect(stageMult(steep, 5 + 3000)).toBe(10 ** 12)
    expect(Number.isSafeInteger(stageMult({ ...RULES, growth: 10 ** 6 }, 400))).toBe(true)
  })
})

describe('scaledMonster', () => {
  it('scales hp and pay with round half up', () => {
    expect(scaledMonster(RULES, 'normal', 0, 1)).toEqual({ tier: 1, hp: 50, pay: 43 })
    expect(scaledMonster(RULES, 'normal', 0, 6)).toMatchObject({ hp: 65, pay: 56 })
    expect(scaledMonster(RULES, 'feature', 24, 10)).toMatchObject({ hp: 3424, pay: 3773 })
  })
  it('does not hand out a reference into RULES', () => {
    const m = scaledMonster(RULES, 'normal', 0, 1)
    m.hp = 1
    expect(RULES.monsters.normal[0].hp).toBe(50)
  })
})

describe('tierWeights', () => {
  it('reads the stage row, then 2000 each', () => {
    expect(tierWeights(RULES, 2)).toEqual([1887, 2453, 1887, 1887, 1886])
    expect(tierWeights(RULES, 6)).toEqual([2000, 2000, 2000, 2000, 2000])
  })
  it('cannot be used to mutate RULES', () => {
    try { tierWeights(RULES, 2)[0] = 1 } catch { /* frozen is fine */ }
    expect(RULES.stageWeights[1][0]).toBe(1887)
  })
})

describe('pickWeighted and stageOf', () => {
  it('picks by cumulative range', () => {
    expect(pickWeighted([1220, 645], 1219)).toBe(0)
    expect(pickWeighted([1220, 645], 1220)).toBe(1)
  })
  it('numbers stages from 1', () => {
    expect([stageOf(0, 3), stageOf(2, 3), stageOf(3, 3), stageOf(4, 5), stageOf(5, 5)]).toEqual([1, 1, 2, 1, 2])
  })
})

describe('seeded', () => {
  it('is deterministic and ignores the label', () => {
    const a = seeded(7)
    const d = seededDraw(7)
    for (let i = 0; i < 20; i++) expect(d(10_000, 'reel')).toBe(a(10_000))
  })
})

describe('checkRules', () => {
  const faulty = (mutate: (r: any) => void) => {
    const r = structuredClone(RULES) as any
    mutate(r)
    return checkRules(r)
  }
  it('accepts the shipped rules', () => {
    expect(checkRules(RULES)).toEqual([])
    expect(checkRules(structuredClone(RULES) as Rules)).toEqual([])
  })
  const faults: [string, (r: any) => void][] = [
    ['opening not summing', (r) => { r.opening.blank = 6970 }],
    ['stage row of 4', (r) => { r.stageWeights[0] = [2500, 2500, 2500, 2500] }],
    ['soldier attack 0', (r) => { r.soldiers[1].atk[0] = 0 }],
    ['monster pay 0', (r) => { r.monsters.feature[3].pay = 0 }],
    ['24 monsters', (r) => { r.monsters.normal.pop() }],
    ['monsters not tier-major', (r) => { r.monsters.normal[0].tier = 2 }],
    ['growth 99', (r) => { r.growth = 99 }],
    ['mult 250', (r) => { r.featureSoldiers.mults[0].value = 250 }],
    ['mult below 100', (r) => { r.featureSoldiers.mults[0].value = 0 }],
    ['gold mult below 100', (r) => { r.chests.gold[0].value = 99 }],
    ['critBp above 10000', (r) => { r.critBp = 10_001 }],
    ['negative protected', (r) => { r.protectedKills.feature = -1 }],
    ['stageLength 0', (r) => { r.stageLength.normal = 0 }],
    ['maxWin 0', (r) => { r.maxWin = 0 }],
    ['maxWin too big', (r) => { r.maxWin = 10_000_001 }],
    ['no bet steps', (r) => { r.betSteps = [] }],
    ['unsorted bet steps', (r) => { r.betSteps = [200, 100] }],
    ['duplicate bet steps', (r) => { r.betSteps = [100, 100] }],
    ['bet step not whole coin', (r) => { r.betSteps = [150] }],
    ['31 bet steps', (r) => { r.betSteps = Array.from({ length: 31 }, (_, i) => (i + 1) * 100) }],
    ['payout bound', (r) => { r.betSteps = [100_000_000]; r.maxWin = 10_000_000 }],
    ['heal weights', (r) => { r.chests.heal[0].weight = 4999 }],
    ['chest bp over 10000', (r) => { r.chests.featureBp = 7000 }],
    ['tier from chest', (r) => { r.featureTierFromChest = [5000, 5000, 1] }],
    ['soldier hp over 100,000', (r) => { r.soldiers[0].hp = 100_001 }],
    ['soldier attack over 100,000', (r) => { r.soldiers[2].atk[2] = 100_001 }],
    ['feature mult over 10,000', (r) => { r.featureSoldiers.mults[3].value = 10_100 }],
    ['heal over 10,000', (r) => { r.chests.heal[4].value = 10_001 }],
    ['gold mult over 100,000', (r) => { r.chests.gold[4].value = 100_001 }],
    ['monster hp over 1,000,000', (r) => { r.monsters.feature[24].hp = 1_000_001 }],
    ['monster pay over maxWin', (r) => { r.monsters.normal[24].pay = r.maxWin + 1 }],
    ['growth over 1,000', (r) => { r.growth = 1001 }],
    ['maxWin over 100,000 times the smallest pay', (r) => { r.maxWin = 43 * 100_000 + 43 }],
    ['bet step over 100,000,000 cents', (r) => { r.betSteps = [100_000_100]; r.maxWin = 10_000 }],
    ['perTier null', (r) => { r.featureSoldiers.perTier = null }],
    ['perTier of 2', (r) => { r.featureSoldiers.perTier = [1, 2] }],
    ['perTier 0', (r) => { r.featureSoldiers.perTier[0] = 0 }],
    ['perTier 11', (r) => { r.featureSoldiers.perTier[2] = 11 }],
    ['perTier fraction', (r) => { r.featureSoldiers.perTier[1] = 1.5 }],
  ]
  for (const [name, mutate] of faults) {
    it(`rejects ${name}`, () => {
      expect(faulty(mutate).length).toBeGreaterThan(0)
    })
  }
  it('accepts each limit itself', () => {
    const ok: ((r: any) => void)[] = [
      (r) => { r.soldiers[0].hp = 100_000 },
      (r) => { r.soldiers[2].atk[2] = 100_000 },
      (r) => { r.featureSoldiers.mults[3].value = 10_000 },
      (r) => { r.chests.heal[4].value = 10_000 },
      (r) => { r.chests.gold[4].value = 100_000 },
      (r) => { r.monsters.feature[24].hp = 1_000_000 },
      (r) => { r.monsters.normal[24].pay = r.maxWin },
      (r) => { r.growth = 1000 },
      (r) => { r.maxWin = 43 * 100_000 },
      (r) => { r.betSteps = [100_000_000]; r.maxWin = 10_000 },
      (r) => { r.featureSoldiers.perTier = [1, 10, 5] },
      (r) => { delete r.featureSoldiers.perTier },
    ]
    for (const mutate of ok) expect(faulty(mutate)).toEqual([])
  })
  it('rejects non-objects', () => {
    for (const bad of [null, 5, 'x', [], undefined]) expect(checkRules(bad).length).toBeGreaterThan(0)
  })
})
