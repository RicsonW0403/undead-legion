import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  PAY_UNIT, PPM, RULES, checkRules, pickWeighted, scaledMonster, seeded, seededDraw, stageMult, stageOf, tierWeights,
  type Rules,
} from '../server/legion-rules.ts'
import { V59 } from './draws.ts'

const spec = JSON.parse(readFileSync(new URL('../spec/undead-legion-settings.json', import.meta.url), 'utf8'))
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0)

describe('RULES', () => {
  it('exports PPM and PAY_UNIT, and RULES carries schema 3', () => {
    expect(PPM).toBe(1_000_000); expect(PAY_UNIT).toBe(10_000); expect(RULES.schema).toBe(3)
    expect(RULES.opening.blank).toBe(772_100); expect(RULES.critPpm).toBe(80_000); expect(RULES.chests.featurePpm).toEqual({ normal: 1_085, feature: 6_000 })
  })

  it('is V7.2: schema 3, 5,000× cap, prices 95/248/524, the new Feature Spin pays', () => {
    expect(RULES.schema).toBe(3); expect(RULES.maxWin).toBe(500_000)
    expect(RULES.buyFeature.price).toEqual([95, 248, 524])
    expect(RULES.monsters.feature.map((m) => m.pay)).toEqual([27, 41, 67, 70, 81, 97, 108, 113, 121, 124, 162, 172, 186, 194, 207, 216, 230, 243, 257, 270, 280, 294, 307, 318, 332])
    expect(RULES.featureSoldiers.count).toEqual([[700000, 250000, 50000, 0], [200000, 450000, 300000, 50000], [50000, 250000, 450000, 250000]])
    expect(RULES.featureSoldiers.strength).toEqual([[113, 84, 71, 100], [141, 105, 88, 76], [163, 120, 99, 87]])
    expect(RULES.featureSoldiers.minAtk).toBe(100)
    expect(RULES.boss).toEqual({ quota: [15, 25, 35], hp: [4320, 9890, 26090], counter: [300, 450, 600], prize: [21700, 53200, 110100],
      treasure: [{ value: 100, weight: 600000 }, { value: 150, weight: 240000 }, { value: 200, weight: 100000 }, { value: 300, weight: 50000 }, { value: 500, weight: 10000 }],
      critMult: 300, hornPpm: 30000 })
    expect(RULES.revival).toEqual({ ppm: 150000, hpPct: 50, atkPct: 50 })
    expect(checkRules(RULES)).toEqual([])
  })

  it('matches the spec JSON', () => {
    expect(RULES).toEqual(spec.rules)
    expect(spec.notes.targets).toEqual({ rtpTotal: 94.81, rtpNormal: 66.4, rtpFeature: 28.4, buyMean: [89.0, 233.7, 495.6], buyRtp: [93.6, 94.2, 94.6], clear: [17.7, 19.5, 20.3] })
  })

  it('ppm tables sum to 1,000,000', () => {
    expect(sum(RULES.opening.soldier.flat()) + sum(RULES.opening.feature) + RULES.opening.blank).toBe(PPM)
    expect(RULES.opening.soldier.flat().length + RULES.opening.feature.length + 1).toBe(13)
    for (const row of RULES.stageWeights) expect(sum(row)).toBe(PPM)
    expect(sum(RULES.featureSoldiers.type)).toBe(PPM)
    expect(sum(RULES.featureSoldiers.level)).toBe(PPM)
    for (const row of RULES.featureSoldiers.multWeights) expect(sum(row)).toBe(PPM)
    for (const row of RULES.featureSoldiers.count) expect(sum(row)).toBe(PPM)
    expect(sum(RULES.boss.treasure.map((t) => t.weight))).toBe(PPM)
    expect(sum(RULES.featureTierFromChest)).toBe(PPM)
    expect(sum(RULES.chests.heal.map((m) => m.weight))).toBe(PPM)
    expect(sum(RULES.chests.gold.map((m) => m.weight))).toBe(PPM)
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
    expect(scaledMonster(V59, 'normal', 0, 1)).toEqual({ tier: 1, hp: 50, pay: 43 })
    expect(scaledMonster(V59, 'normal', 0, 6)).toMatchObject({ hp: 65, pay: 56 })
    expect(scaledMonster(V59, 'feature', 24, 10)).toMatchObject({ hp: 3424, pay: 3773 })
    expect(scaledMonster(RULES, 'normal', 0, 1)).toEqual({ tier: 1, hp: 50, pay: 23 })
    expect(scaledMonster(RULES, 'normal', 0, 6)).toMatchObject({ hp: 65, pay: 30 })
    expect(scaledMonster(RULES, 'feature', 24, 10)).toMatchObject({ hp: 3424, pay: 1232 })
  })
  it('does not hand out a reference into RULES', () => {
    const m = scaledMonster(RULES, 'normal', 0, 1)
    m.hp = 1
    expect(RULES.monsters.normal[0].hp).toBe(50)
  })
})

describe('tierWeights', () => {
  it('reads the stage row, then 200,000 each', () => {
    expect(tierWeights(RULES, 2)).toEqual([188_700, 245_300, 188_700, 188_700, 188_600])
    expect(tierWeights(RULES, 6)).toEqual([200_000, 200_000, 200_000, 200_000, 200_000])
  })
  it('cannot be used to mutate RULES', () => {
    try { tierWeights(RULES, 2)[0] = 1 } catch { /* frozen is fine */ }
    expect(RULES.stageWeights[1][0]).toBe(188_700)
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
  const MIN_PAY = Math.min(...RULES.monsters.normal.map((m) => m.pay), ...RULES.monsters.feature.map((m) => m.pay))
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
    ['opening not summing', (r) => { r.opening.blank = 697_000 }],
    ['stage row of 4', (r) => { r.stageWeights[0] = [250_000, 250_000, 250_000, 250_000] }],
    ['soldier attack 0', (r) => { r.soldiers[1].atk[0] = 0 }],
    ['monster pay 0', (r) => { r.monsters.feature[3].pay = 0 }],
    ['24 monsters', (r) => { r.monsters.normal.pop() }],
    ['monsters not tier-major', (r) => { r.monsters.normal[0].tier = 2 }],
    ['growth 99', (r) => { r.growth = 99 }],
    ['mult 250', (r) => { r.featureSoldiers.multValues[0] = 250 }],
    ['mult below 100', (r) => { r.featureSoldiers.multValues[0] = 0 }],
    ['gold mult below 100', (r) => { r.chests.gold[0].value = 99 }],
    ['critPpm above 1,000,000', (r) => { r.critPpm = 1_000_001 }],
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
    ['heal weights', (r) => { r.chests.heal[0].weight = 499_900 }],
    ['chest ppm over 1,000,000', (r) => { r.chests.featurePpm.feature = 700_000 }],
    ['tier from chest', (r) => { r.featureTierFromChest = [500_000, 500_000, 1] }],
    ['soldier hp over 100,000', (r) => { r.soldiers[0].hp = 100_001 }],
    ['soldier attack over 100,000', (r) => { r.soldiers[2].atk[2] = 100_001 }],
    ['feature mult over 10,000', (r) => { r.featureSoldiers.multValues[3] = 10_100 }],
    ['heal over 10,000', (r) => { r.chests.heal[4].value = 10_001 }],
    ['gold mult over 100,000', (r) => { r.chests.gold[4].value = 100_001 }],
    ['monster hp over 1,000,000', (r) => { r.monsters.feature[24].hp = 1_000_001 }],
    ['monster pay over maxWin', (r) => { r.monsters.normal[24].pay = r.maxWin + 1 }],
    ['growth over 1,000', (r) => { r.growth = 1001 }],
    ['maxWin over 100,000 times the smallest pay', (r) => { r.maxWin = MIN_PAY * 100_000 + MIN_PAY }],
    ['bet step over 100,000,000 cents', (r) => { r.betSteps = [100_000_100]; r.maxWin = 10_000 }],
    ['count row summing to 999,999', (r) => { r.featureSoldiers.count[0][0]-- }],
    ['count row of 3', (r) => { r.featureSoldiers.count[1] = [200_000, 450_000, 350_000] }],
    ['count with 2 rows', (r) => { r.featureSoldiers.count.pop() }],
    ['count negative', (r) => { r.featureSoldiers.count[0] = [1_000_001, -1, 0, 0] }],
    ['count missing', (r) => { delete r.featureSoldiers.count }],
    ['strength 0', (r) => { r.featureSoldiers.strength[0][0] = 0 }],
    ['strength 1001', (r) => { r.featureSoldiers.strength[2][3] = 1001 }],
    ['strength row of 3', (r) => { r.featureSoldiers.strength[1].pop() }],
    ['strength fraction', (r) => { r.featureSoldiers.strength[1][1] = 10.5 }],
    ['strength missing', (r) => { delete r.featureSoldiers.strength }],
    ['minAtk -1', (r) => { r.featureSoldiers.minAtk = -1 }],
    ['minAtk 100,001', (r) => { r.featureSoldiers.minAtk = 100_001 }],
    ['minAtk missing', (r) => { delete r.featureSoldiers.minAtk }],
    ['boss missing', (r) => { delete r.boss }],
    ['revival missing', (r) => { delete r.revival }],
    ['quota 0', (r) => { r.boss.quota[0] = 0 }],
    ['quota 100,001', (r) => { r.boss.quota[2] = 100_001 }],
    ['quota of 2', (r) => { r.boss.quota.pop() }],
    ['boss hp 0', (r) => { r.boss.hp[1] = 0 }],
    ['boss hp 10,000,001', (r) => { r.boss.hp[1] = 10_000_001 }],
    ['counter -1', (r) => { r.boss.counter[0] = -1 }],
    ['counter 1,000,001', (r) => { r.boss.counter[0] = 1_000_001 }],
    ['prize 0', (r) => { r.boss.prize[0] = 0 }],
    ['prize above maxWin', (r) => { r.boss.prize[2] = r.maxWin + 1 }],
    ['treasure weights not summing', (r) => { r.boss.treasure[0].weight-- }],
    ['treasure value 99', (r) => { r.boss.treasure[0].value = 99 }],
    ['treasure value 100,001', (r) => { r.boss.treasure[4].value = 100_001 }],
    ['9 treasure entries', (r) => { r.boss.treasure = Array.from({ length: 9 }, (_, i) => ({ value: 100, weight: i === 0 ? PPM - 8 : 1 })) }],
    ['no treasure entries', (r) => { r.boss.treasure = [] }],
    ['critMult 99', (r) => { r.boss.critMult = 99 }],
    ['critMult 10,001', (r) => { r.boss.critMult = 10_001 }],
    ['hornPpm above PPM', (r) => { r.boss.hornPpm = PPM + 1 }],
    ['hornPpm -1', (r) => { r.boss.hornPpm = -1 }],
    ['revival.ppm -1', (r) => { r.revival.ppm = -1 }],
    ['revival.ppm above PPM', (r) => { r.revival.ppm = PPM + 1 }],
    ['revival.hpPct 0', (r) => { r.revival.hpPct = 0 }],
    ['revival.hpPct 101', (r) => { r.revival.hpPct = 101 }],
    ['revival.atkPct 0', (r) => { r.revival.atkPct = 0 }],
    ['revival.atkPct 101', (r) => { r.revival.atkPct = 101 }],
    ['multWeights missing a tier row', (r) => { r.featureSoldiers.multWeights.pop() }],
    ['multWeights row of the wrong length', (r) => { r.featureSoldiers.multWeights[1].pop() }],
    ['multWeights row not summing to 1,000,000', (r) => { r.featureSoldiers.multWeights[2][0]++ }],
    ['multWeights negative', (r) => { r.featureSoldiers.multWeights[0][0] = -1; r.featureSoldiers.multWeights[0][1] += 1 }],
    ['streak empty', (r) => { r.streak = [] }],
    ['streak of 21', (r) => { r.streak = Array(21).fill(100) }],
    ['streak below 100', (r) => { r.streak = [99] }],
    ['streak above 10,000', (r) => { r.streak = [10_001] }],
    ['streak fraction', (r) => { r.streak = [100.5] }],
    ['featurePpm as a number', (r) => { (r.chests as any).featurePpm = 2_900 }],
    ['featurePpm negative', (r) => { r.chests.featurePpm.normal = -1 }],
    ['buyFeature missing', (r) => { delete (r as any).buyFeature }],
    ['buyFeature.enabled not boolean', (r) => { (r.buyFeature as any).enabled = 1 }],
    ['buyFeature 2 prices', (r) => { r.buyFeature.price = [95, 248] }],
    ['buyFeature price 0', (r) => { r.buyFeature.price[0] = 0 }],
    ['buyFeature price 100,001', (r) => { r.buyFeature.price[2] = 100_001 }],
    ['buyFeature price fraction', (r) => { r.buyFeature.price[1] = 1.5 }],
    ['gold not whole', (r) => { r.chests.gold[0].value = 250 }],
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
      (r) => { r.featureSoldiers.multValues[3] = 10_000 },
      (r) => { r.chests.heal[4].value = 10_000 },
      (r) => { r.chests.gold[4].value = 100_000 },
      (r) => { r.monsters.feature[24].hp = 1_000_000 },
      (r) => { r.monsters.normal[24].pay = r.maxWin },
      (r) => { r.growth = 1000 },
      (r) => { r.maxWin = MIN_PAY * 100_000 },
      (r) => { r.betSteps = [100_000_000]; r.maxWin = 10_000; r.boss.prize = [1, 1, 10_000] },
      (r) => { r.featureSoldiers.strength[0][0] = 1; r.featureSoldiers.strength[2][3] = 1000 },
      (r) => { r.featureSoldiers.minAtk = 0 },
      (r) => { r.featureSoldiers.minAtk = 100_000 },
      (r) => { r.boss.quota = [1, 100_000, 100_000] },
      (r) => { r.boss.hp = [1, 10_000_000, 10_000_000] },
      (r) => { r.boss.counter = [0, 1_000_000, 0] },
      (r) => { r.boss.prize = [1, r.maxWin, r.maxWin] },
      (r) => { r.boss.treasure = [{ value: 100_000, weight: PPM }] },
      (r) => { r.boss.treasure = Array.from({ length: 8 }, (_, i) => ({ value: 100, weight: i === 0 ? PPM - 7 : 1 })) },
      (r) => { r.boss.critMult = 100 },
      (r) => { r.boss.critMult = 10_000 },
      (r) => { r.boss.hornPpm = PPM },
      (r) => { r.revival = { ppm: PPM, hpPct: 100, atkPct: 1 } },
    ]
    for (const mutate of ok) expect(faulty(mutate), String(mutate)).toEqual([])
  })
  it('refuses rules without schema 3', () => {
    const { schema: _, ...old } = structuredClone(RULES)
    expect(checkRules(old)).toContain('schema must be 3')
    expect(faulty((r) => { r.schema = 2 })).toContain('schema must be 3')
  })
  it('rejects non-objects', () => {
    for (const bad of [null, 5, 'x', [], undefined]) expect(checkRules(bad).length).toBeGreaterThan(0)
  })
})

describe('V6.1 tables: the PDF\'s redundant columns', () => {
  it('V6.1: opening rows total 12.48 / 7.26 / 2.96%, soldiers 22.70%, Feature Spin 0.09%', () => {
    expect(RULES.opening.soldier.map((r) => sum(r))).toEqual([124_800, 72_600, 29_600])
    expect(sum(RULES.opening.soldier.flat())).toBe(227_000)
    expect(sum(RULES.opening.feature)).toBe(900)
  })
  it('V6.1: per-kill gold odds 8.950 / 5.012 / 2.506 / 0.985 / 0.358 / 0.090%', () => {
    expect(RULES.chests.gold.map((g) => Math.round(RULES.chests.goldPpm * g.weight / PPM / 100) / 100)).toEqual([8.95, 5.01, 2.51, 0.98, 0.36, 0.09])
  })
  it('V6.1: per-kill heal odds 11.25 / 7.50 / 3.50 / 2.00 / 0.75%', () => {
    expect(RULES.chests.heal.map((h) => RULES.chests.healPpm * h.weight / PPM / 10_000)).toEqual([11.25, 7.5, 3.5, 2, 0.75])
  })
  it('V6.1: boosts by tier, streak, crit 8%, protection 2 / 5, prices 95 / 248 / 524', () => {
    expect(RULES.featureSoldiers.multValues).toEqual([200, 400, 600, 800, 1000, 1200])
    expect(RULES.featureSoldiers.multWeights).toEqual([[600000, 250000, 100000, 50000, 0, 0], [260000, 400000, 220000, 90000, 30000, 0], [0, 110000, 350000, 300000, 150000, 90000]])
    expect(RULES.streak).toEqual([100, 100, 110, 125, 150, 200])
    expect(RULES.critPpm).toBe(80_000)
    expect(RULES.protectedKills).toEqual({ normal: 2, feature: 5 })
    expect(RULES.buyFeature).toEqual({ enabled: true, price: [95, 248, 524] })
    expect(RULES.featureTierFromChest).toEqual([650_000, 270_000, 80_000])
    expect(RULES.chests.featurePpm).toEqual({ normal: 1_085, feature: 6_000 })
  })
})

