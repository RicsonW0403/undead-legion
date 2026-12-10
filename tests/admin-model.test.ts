// The stand-in admin's form model: every rules field as an editable row in the sheet's units.

import { expect, it } from 'vitest'
// @ts-expect-error plain JS module without types
import { badFields, fromForm, parseValue, percent, showValue, toForm } from '../src/admin-model.js'
import { checkRules, RULES } from '../server/legion-rules.ts'

it('turns the rules into fields and back without losing or changing anything', () => {
  const before = structuredClone(RULES)
  const back = fromForm(toForm(RULES))
  expect(back).toEqual(RULES)
  expect(RULES).toEqual(before)
  expect(checkRules(back)).toEqual([])
})

it('does not share arrays with the rules it was built from', () => {
  const back = fromForm(toForm(RULES))
  back.opening.soldier[0][0] = 1
  back.monsters.normal[0].hp = 1
  expect(RULES.opening.soldier[0][0]).toBe(1220)
  expect(RULES.monsters.normal[0].hp).toBe(50)
})

it('shows the optional soldiers per Feature Spin tier, defaulting to 1, 2, 3', () => {
  const old = structuredClone(RULES)
  delete old.featureSoldiers.perTier
  const fields = toForm(old).filter((f: { path: string }) => f.path.startsWith('featureSoldiers.perTier'))
  expect(fields.map((f: { value: number }) => f.value)).toEqual([1, 2, 3])
  expect(fromForm(toForm(old)).featureSoldiers.perTier).toEqual([1, 2, 3])
})

it('keeps an edited bet-step list of any length', () => {
  const r = structuredClone(RULES)
  r.betSteps = [100, 500]
  expect(fromForm(toForm(r)).betSteps).toEqual([100, 500])
})

it('formats basis points as percentages', () => {
  expect(percent(1220)).toBe('12.20%')
  expect(percent(29)).toBe('0.29%')
  expect(percent(0)).toBe('0.00%')
  expect(percent(10_000)).toBe('100.00%')
})

it('reads and shows each unit with integer math', () => {
  expect(showValue('bp', 1220)).toBe('12.20')
  expect(showValue('hundredths', 130)).toBe('1.30')
  expect(showValue('cents', 2500)).toBe('25')
  expect(showValue('int', 7)).toBe('7')
  expect(parseValue('bp', '6')).toBe(600)
  expect(parseValue('bp', '0.29')).toBe(29)
  expect(parseValue('hundredths', '1.3')).toBe(130)
  expect(parseValue('cents', '25')).toBe(2500)
  expect(parseValue('int', ' 12 ')).toBe(12)
  for (const bad of ['', 'x', '1.234', '-1', '1e3']) expect(parseValue('bp', bad)).toBeNaN()
  expect(parseValue('int', '1.5')).toBeNaN()
})

it('lists the fields whose typed text does not parse', () => {
  const fields = toForm(RULES)
  const crit = fields.findIndex((f: { path: string }) => f.path === 'critBp')
  const growth = fields.findIndex((f: { path: string }) => f.path === 'growth')
  expect(badFields(fields, new Map())).toEqual([])
  expect(badFields(fields, new Map([[crit, 'abc'], [growth, '1.30']]))).toEqual(['Crit chance'])
  expect(badFields(fields, new Map([[crit, ''], [growth, '-1']]))).toEqual(['Crit chance', 'Monster growth per stage from stage 6'])
})
