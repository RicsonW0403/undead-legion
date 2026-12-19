import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { PAY_UNIT, RULES } from '../server/legion-rules.ts'
// @ts-expect-error plain JS module without types
import { paytableRows } from '../src/game.js'
// @ts-expect-error plain JS module without types
import { toForm } from '../src/admin-model.js'
// @ts-expect-error plain JS module without types
import { S } from '../src/strings.js'

const p = paytableRows(RULES)

describe('names: the five families and the Armored Giant', () => {
  it('names a monster by its family and art level', () => {
    expect(S.monsters).toEqual(['Slime', 'Skeleton', 'Zombie', 'Demon', 'Death Knight'])
    expect(S.monsterLine(3, 12, 4_000)).toBe('Zombie Lv6 · 0.40×')
    expect(S.monsterLine(1, 4, 123_400)).toBe('Slime Lv8 · 12.34×')
    expect(S.monsterLine(2, 5, 10_100)).toBe('Skeleton Lv4 · 1.01×')
    expect(S.monsterLine(2, -1, 10_100)).toBe('Skeleton Lv8 · 1.01×')
    expect(S.monsterLine(2, undefined, 10_100)).toBe('Skeleton · 1.01×')
    expect(S.monsterLine(2, 1.5, 10_100)).toBe('Skeleton · 1.01×')
  })
  it('the paytable names its 25 monsters by family and level', () => {
    expect(p.monsterRows[0].name).toBe('Slime Lv4')
    expect(p.monsterRows[24].name).toBe('Death Knight Lv8')
  })
  it('the boss is the Armored Giant in every banner and line', () => {
    expect(S.undeadLord).toBe('Armored Giant')
    // the old banners are gone: the Feature result says it in capitals (Part 3 Task 3)
    for (const k of ['lordSurvives', 'lordFalls', 'notReached', 'clearPrize']) expect(S[k], k).toBeUndefined()
    expect([S.resultCleared, S.resultFailed, S.resultReward, S.resultTreasure, S.resultBossTotal, S.resultTotal, S.resultCollect])
      .toEqual(['BOSS DEFEATED', 'THE LEGION FALLS', 'BOSS REWARD', "GIANT'S TREASURE", 'BOSS TOTAL', 'TOTAL WIN', 'COLLECT'])
    expect(S.resultSlain(35)).toBe('MONSTERS SLAIN · 35')
    expect(S.resultBossLeft(3_210, 26_090)).toBe('BOSS · 3,210 / 26,090 HP LEFT')
    expect(S.resultKills(12, 35)).toBe('KILLS 12 / 35')
    expect(S.resultWhole(1_101 * PAY_UNIT)).toBe('1,101×')
    expect(S.resultWhole(325.5 * PAY_UNIT)).toBe('325.50×')
    expect([200, 150, 100, 500].map(S.resultTreasureX)).toEqual(['×2', '×1.5', '×1', '×5'])
    expect(S.ptFeatureSection).toBe('Feature Spin: Legion and Armored Giant')
    expect(S.ptBossCols).toEqual(['Tier', 'Kills', 'Giant HP', 'Counter', 'Prize'])
    expect(S.ptTreasure('×2')).toBe("Giant's Treasure multiplies the Clear Prize: ×2.")
    expect(S.ptBossExtras(p.feature)).toMatch(/^A crit on the Giant does /)
  })
  it('the Boss Warning\'s reward and treasure chips are in S, in the owner\'s words, with ×', () => {
    expect(S.battleReward(1_101)).toBe('Reward 1101×')
    expect(S.battleReward(12.5)).toBe('Reward 12.5×')
    expect(S.battleTreasure(2)).toBe('2×')
    const ui = readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8')
    expect(ui).not.toMatch(/'Reward |\+ 'x'/)
  })
  it('no text a player or the admin reads says Lord', () => {
    const texts: string[] = []
    const walk = (v: unknown) => { if (typeof v === 'string') texts.push(v); else if (Array.isArray(v)) v.forEach(walk) }
    // The functions that need other arguments than the sample (3, 12, 4_000); any other that throws on it fails here.
    const args: Record<string, unknown[]> = { ptRuleLines: [p], ptBossExtras: [p.feature] }
    for (const [k, v] of Object.entries(S as Record<string, unknown>)) {
      if (typeof v !== 'function') { walk(v); continue }
      walk((v as (...a: unknown[]) => unknown)(...(args[k] ?? [3, 12, 4_000])))
    }
    for (const f of toForm(RULES)) texts.push(f.label, f.section ?? '', f.row ?? '', f.col ?? '')
    expect(texts.length).toBeGreaterThan(100)
    expect(texts.filter((t) => /\bLord\b|Undead Lord/.test(t))).toEqual([])
    const admin = readFileSync(new URL('../src/admin.js', import.meta.url), 'utf8')
    expect(admin).toContain('the Armored Giant, its Clear Prize and Giant\\\'s Treasure')
    expect(admin).not.toMatch(/Undead Lord|Lord\\?'s Treasure/)
  })
  it('the admin labels name the Armored Giant', () => {
    const form = toForm(RULES) as { label: string, row?: string }[]
    const labels = form.map((f) => f.label)
    for (const l of ['Tier 1 kills before the Armored Giant', 'Tier 1 Armored Giant HP', 'Tier 1 Armored Giant counter-attack', "Giant's Treasure 1 (×)", "Giant's Treasure 1 chance", 'Crit on the Giant (× damage)']) expect(labels).toContain(l)
    const rows = form.map((f) => f.row)
    for (const r of ['Kills before the Giant', 'Armored Giant HP', 'Armored Giant']) expect(rows).toContain(r)
  })
})
