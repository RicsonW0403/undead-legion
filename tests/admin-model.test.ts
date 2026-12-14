// The stand-in admin's form model: every rules field as an editable row in the sheet's units.

import { expect, it } from 'vitest'
// @ts-expect-error plain JS module without types
import { badFields, fromForm, parseValue, showValue, toForm } from '../src/admin-model.js'
import { checkRules, RULES } from '../server/legion-rules.ts'

it('turns the rules into fields and back without losing or changing anything it carries', () => {
  const before = structuredClone(RULES)
  const back = fromForm(toForm(RULES))
  expect(back).toEqual(RULES)
  expect(RULES).toEqual(before)
  expect(checkRules({ ...RULES, ...back, featureSoldiers: { ...RULES.featureSoldiers, ...back.featureSoldiers } })).toEqual([])
})

it('does not share arrays with the rules it was built from', () => {
  const before = structuredClone(RULES)
  const back = fromForm(toForm(RULES))
  back.opening.soldier[0][0] = 1
  back.monsters.normal[0].hp = 1
  expect(RULES.opening.soldier[0][0]).toBe(before.opening.soldier[0][0])
  expect(RULES.monsters.normal[0].hp).toBe(before.monsters.normal[0].hp)
  expect(RULES).toEqual(before)
})

it('shows the streak and the Buy Feature switch and prices', () => {
  const r = structuredClone(RULES)
  r.streak = [100, 100, 110]
  r.buyFeature = { enabled: false, price: [10, 20, 30] }
  const values = (prefix: string) => toForm(r).filter((f: { path: string }) => f.path.startsWith(prefix)).map((f: { value: number }) => f.value)
  expect(values('streak')).toEqual([100, 100, 110])
  expect(values('buyFeature')).toEqual([0, 10, 20, 30])
  expect(fromForm(toForm(r))).toEqual(r)
})

it('shows Buy Feature on/off as a checkbox field, the boost weights as a 3 x 6 grid and the streak as Kill 1 to Kill 6+', () => {
  const fields = toForm(RULES) as { path: string; unit: string; table: string; row?: string; col?: string; sum?: string }[]
  expect(fields.find((f) => f.path === 'buyFeature.enabled')?.unit).toBe('bool')
  const grid = fields.filter((f) => f.table === 'fsMultWeights')
  expect(grid).toHaveLength(18)
  expect([...new Set(grid.map((f) => f.row))]).toEqual(['Tier 1', 'Tier 2', 'Tier 3'])
  expect([...new Set(grid.map((f) => f.col))]).toEqual(RULES.featureSoldiers.multValues.map((v) => `×${v / 100}`))
  expect([...new Set(grid.map((f) => f.sum))]).toEqual(['fsMultWeights0', 'fsMultWeights1', 'fsMultWeights2'])
  expect(fields.filter((f) => f.table === 'streak').map((f) => f.col)).toEqual(['Kill 1', 'Kill 2', 'Kill 3', 'Kill 4', 'Kill 5', 'Kill 6+'])
  expect(showValue('bool', 1)).toBe('1')
  expect(parseValue('bool', '0')).toBe(0)
  expect(parseValue('bool', '2')).toBeNaN()
})

it('keeps an edited bet-step list of any length', () => {
  const r = structuredClone(RULES)
  r.betSteps = [100, 500]
  expect(fromForm(toForm(r)).betSteps).toEqual([100, 500])
})

it('reads and shows each unit with integer math', () => {
  expect(showValue('ppm', 122_000)).toBe('12.20')
  expect(showValue('ppm', 585)).toBe('0.0585')
  expect(showValue('ppm', 2_900)).toBe('0.29')
  expect(showValue('ppm', 1_000_000)).toBe('100.00')
  expect(showValue('hundredths', 130)).toBe('1.30')
  expect(showValue('cents', 2500)).toBe('25')
  expect(showValue('int', 7)).toBe('7')
  expect(parseValue('ppm', '6')).toBe(60_000)
  expect(parseValue('ppm', '0.29')).toBe(2_900)
  expect(parseValue('ppm', '0.0585')).toBe(585)
  expect(parseValue('hundredths', '1.3')).toBe(130)
  expect(parseValue('cents', '25')).toBe(2500)
  expect(parseValue('int', ' 12 ')).toBe(12)
  for (const bad of ['', 'x', '1.23456', '-1', '1e3']) expect(parseValue('ppm', bad)).toBeNaN()
  expect(parseValue('hundredths', '1.234')).toBeNaN()
  expect(parseValue('int', '1.5')).toBeNaN()
})

it('lists the fields whose typed text does not parse', () => {
  const fields = toForm(RULES)
  const crit = fields.findIndex((f: { path: string }) => f.path === 'critPpm')
  const growth = fields.findIndex((f: { path: string }) => f.path === 'growth')
  expect(badFields(fields, new Map())).toEqual([])
  expect(badFields(fields, new Map([[crit, 'abc'], [growth, '1.30']]))).toEqual(['Crit chance'])
  expect(badFields(fields, new Map([[crit, ''], [growth, '-1']]))).toEqual(['Crit chance', 'Monster growth per stage from stage 6'])
})

it('carries every Boss & Legion path once, in that section', () => {
  const fields = toForm(RULES) as { path: string; section: string; unit: string; sum?: string }[]
  const paths = ['featureSoldiers.minAtk', 'boss.critMult', 'boss.hornPpm', 'revival.ppm', 'revival.hpPct', 'revival.atkPct']
  for (let t = 0; t < 3; t++) {
    paths.push(`boss.quota.${t}`, `boss.hp.${t}`, `boss.counter.${t}`, `boss.prize.${t}`)
    for (let n = 0; n < 4; n++) paths.push(`featureSoldiers.count.${t}.${n}`, `featureSoldiers.strength.${t}.${n}`)
  }
  RULES.boss.treasure.forEach((_, k) => paths.push(`boss.treasure.${k}.value`, `boss.treasure.${k}.weight`))
  for (const p of paths) {
    const hit = fields.filter((f) => f.path === p)
    expect(hit, p).toHaveLength(1)
    expect(hit[0].section, p).toBe('Boss & Legion')
  }
  expect(fields.filter((f) => f.section === 'Boss & Legion')).toHaveLength(paths.length)
  expect(new Set(fields.filter((f) => f.path.startsWith('featureSoldiers.count.')).map((f) => f.sum)).size).toBe(3)
})
