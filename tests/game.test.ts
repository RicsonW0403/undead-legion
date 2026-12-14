import { describe, expect, it } from 'vitest'
import { V59 } from './draws.ts'
// @ts-expect-error plain JS module without types
import { AUTO_COUNTS, autoNext, canSpin, FEATURE_TESTS, featureForce, paytableRows, percent, soldierRange, spinControls, stepBet, validBet } from '../src/game.js'
// @ts-expect-error plain JS module without types
import { forcedDraw } from '../src/local-backend.js'
import { playRound } from '../server/engine.ts'
import { PPM, RULES, seededDraw } from '../server/legion-rules.ts'
// @ts-expect-error plain JS module without types
import { S } from '../src/strings.js'

const STEPS = [100, 200, 300, 400, 500, 600, 800, 1000, 1500, 2000, 2500]
const plain = (over = {}) => ({ id: 1, total: 43, payout: 43, refunded: false, events: [{ e: 'reels' }, { e: 'end', total: 4_300 }], ...over })
const ctx = (over = {}) => ({ spin: plain(), balanceShown: 100_000, bet: 100, error: false, hidden: false, ...over })

describe('percent', () => {
  it('shows ppm with 2 to 4 decimals', () => {
    expect([585, 87_400, 6_000, 1_085, 1_000_000].map(percent)).toEqual(['0.0585%', '8.74%', '0.60%', '0.1085%', '100.00%'])
  })
})

describe('AUTO_COUNTS', () => {
  it('offers 10, 25, 50 and 100', () => {
    expect(AUTO_COUNTS).toEqual([10, 25, 50, 100])
  })
})

describe('spinControls', () => {
  it('the lever is enabled exactly when Spin would start a spin: never while Auto runs, a round plays (not allowed) or a Strike is pending', () => {
    for (const auto of [null, { left: 3 }]) for (const loadFailed of [false, true]) for (const busy of [false, true])
      for (const allowed of [false, true]) for (const strike of [false, true]) {
        const c = spinControls({ auto, loadFailed, busy, allowed, strike })
        const ready = !auto && (loadFailed ? !busy : allowed)
        expect(c.ready).toBe(ready)
        expect(c.spin).toBe(ready || strike)
        expect(c.lever).toBe(c.spin && !strike)
        expect(c.auto).toBe(ready && !loadFailed)
      }
    expect(spinControls({ auto: null, loadFailed: false, busy: false, allowed: true, strike: false }).lever).toBe(true)
    expect(spinControls({ auto: null, loadFailed: false, busy: false, allowed: false, strike: true })).toEqual({ ready: false, spin: true, auto: false, lever: false })
  })
})

describe('canSpin', () => {
  it('is true when idle and the balance covers the bet', () => {
    expect(canSpin({ playing: false, balance: 100, bet: 100, busy: false })).toBe(true)
  })
  it('is false while playing or busy', () => {
    expect(canSpin({ playing: true, balance: 1000, bet: 100, busy: false })).toBe(false)
    expect(canSpin({ playing: false, balance: 1000, bet: 100, busy: true })).toBe(false)
  })
  it('is false when the balance is below the bet or unknown', () => {
    expect(canSpin({ playing: false, balance: 99, bet: 100, busy: false })).toBe(false)
    expect(canSpin({ playing: false, balance: null, bet: 100, busy: false })).toBe(false)
  })
})

describe('stepBet', () => {
  it('moves one step up or down', () => {
    expect(stepBet(STEPS, 100, 1)).toBe(200)
    expect(stepBet(STEPS, 800, 1)).toBe(1000)
    expect(stepBet(STEPS, 1000, -1)).toBe(800)
  })
  it('is clamped at both ends', () => {
    expect(stepBet(STEPS, 100, -1)).toBe(100)
    expect(stepBet(STEPS, 2500, 1)).toBe(2500)
  })
  it('moves from a bet that is not a step to the nearest step in that direction', () => {
    expect(stepBet(STEPS, 700, 1)).toBe(800)
    expect(stepBet(STEPS, 700, -1)).toBe(600)
    expect(stepBet(STEPS, 50, -1)).toBe(100)
    expect(stepBet(STEPS, 9000, 1)).toBe(2500)
  })
})

describe('validBet', () => {
  it('keeps a bet that is a step, else the smallest step', () => {
    expect(validBet(STEPS, 1500)).toBe(1500)
    expect(validBet(STEPS, 700)).toBe(100)
    expect(validBet(STEPS, NaN)).toBe(100)
    expect(validBet(STEPS, null)).toBe(100)
  })
})

describe('autoNext', () => {
  it('decrements left and goes on', () => {
    expect(autoNext({ left: 10 }, ctx())).toEqual({ auto: { left: 9 }, stop: null })
    expect(autoNext({ left: 2 }, ctx())).toEqual({ auto: { left: 1 }, stop: null })
  })
  it("keeps the run's token as it counts down", () => {
    expect(autoNext({ left: 10, run: 3 }, ctx())).toEqual({ auto: { left: 9, run: 3 }, stop: null })
    expect(autoNext({ left: 10, run: 3 }, ctx({ hidden: true }))).toEqual({ auto: { left: 10, run: 3 }, stop: 'hidden' })
  })
  it('stops with done after the last spin (left: 1)', () => {
    expect(autoNext({ left: 1 }, ctx())).toEqual({ auto: null, stop: 'done' })
  })
  it('stops for a Feature Spin when the events contain enterFeature', () => {
    const spin = plain({ events: [{ e: 'reels' }, { e: 'enterFeature', tier: 1 }, { e: 'end', total: 0 }], total: 0, payout: 0 })
    expect(autoNext({ left: 10 }, ctx({ spin }))).toEqual({ auto: null, stop: 'feature' })
  })
  it('stops for a big win at total ≥ 1,000,000 (100× the bet), not below', () => {
    expect(autoNext({ left: 10 }, ctx({ spin: plain({ total: 1_000_000 }) }))).toEqual({ auto: null, stop: 'bigWin' })
    expect(autoNext({ left: 10 }, ctx({ spin: plain({ total: 999_999 }) }))).toEqual({ auto: { left: 9 }, stop: null })
  })
  it('stops when the balance shown is below the bet', () => {
    expect(autoNext({ left: 10 }, ctx({ balanceShown: 99, bet: 100 }))).toEqual({ auto: null, stop: 'balance' })
    expect(autoNext({ left: 10 }, ctx({ balanceShown: 100, bet: 100 }))).toEqual({ auto: { left: 9 }, stop: null })
  })
  it('stops on an error', () => {
    expect(autoNext({ left: 10 }, ctx({ error: true, spin: null }))).toEqual({ auto: null, stop: 'error' })
  })
  it('waits while hidden: the same auto, left kept', () => {
    const auto = { left: 7 }
    const r = autoNext(auto, ctx({ hidden: true }))
    expect(r).toEqual({ auto: { left: 7 }, stop: 'hidden' })
    // calling it again once shown decrements once
    expect(autoNext(r.auto, ctx())).toEqual({ auto: { left: 6 }, stop: null })
  })
  it('stops rather than waits when a stop reason holds while hidden', () => {
    expect(autoNext({ left: 1 }, ctx({ hidden: true }))).toEqual({ auto: null, stop: 'done' })
    expect(autoNext({ left: 5 }, ctx({ hidden: true, balanceShown: 0 }))).toEqual({ auto: null, stop: 'balance' })
  })
  it('has a fixed precedence: error, feature, bigWin, done, balance, hidden', () => {
    const feature = plain({ total: 2_000_000, events: [{ e: 'enterFeature', tier: 2 }] })
    const all = { spin: feature, balanceShown: 0, bet: 100, hidden: true }
    expect(autoNext({ left: 1 }, { ...all, error: true }).stop).toBe('error')
    expect(autoNext({ left: 1 }, { ...all, error: false }).stop).toBe('feature')
    expect(autoNext({ left: 1 }, { ...all, error: false, spin: plain({ total: 2_000_000 }) }).stop).toBe('bigWin')
    expect(autoNext({ left: 1 }, { ...all, error: false, spin: plain() }).stop).toBe('done')
    expect(autoNext({ left: 2 }, { ...all, error: false, spin: plain() }).stop).toBe('balance')
  })
  it('does nothing without an auto run', () => {
    expect(autoNext(null, ctx())).toEqual({ auto: null, stop: null })
  })
  it('a refunded spin (no events) stops with error', () => {
    expect(autoNext({ left: 3 }, ctx({ spin: plain({ refunded: true, events: [], total: 0, payout: 100 }) })))
      .toEqual({ auto: null, stop: 'error' })
  })
})

describe('paytableRows V7.2', () => {
  const p = paytableRows(RULES)
  it('has 25 monster rows named per tier and place, normal and Feature Spin', () => {
    expect(p.monsterRows).toHaveLength(25)
    expect(p.monsterRows[0]).toEqual({ name: 'Skeleton Soldier-1', normalHp: 50, normalPay: '0.23×', featureHp: 75, featurePay: '0.27×' })
    expect(p.monsterRows[24]).toEqual({ name: 'Lich King-5', normalHp: 615, normalPay: '1.03×', featureHp: 923, featurePay: '3.32×' })
  })
  it('shows the Feature Spin section as display strings', () => {
    expect(p.feature.quota).toBe('15 / 25 / 35')
    expect(p.feature.bossHp).toBe('4,320 / 9,890 / 26,090')
    expect(p.feature.counter).toBe('300 / 450 / 600')
    expect(p.feature.prize).toBe('217× / 532× / 1,101×')
    expect(p.feature.treasure).toContain('×1.5')
    expect(p.feature.strength).toContain('×1.13')
    expect(p.feature.countOdds).toContain('70.00%')
  })
})

describe('paytableRows V6.1', () => {
  const p = paytableRows(RULES)
  it('shows the streak ×1.10 … ×2.00, the boost table by tier and the buy prices', () => {
    expect(p.streak).toEqual(['×1.00', '×1.00', '×1.10', '×1.25', '×1.50', '×2.00'])
    expect(p.featureBoosts.values).toEqual(['×2', '×4', '×6', '×8', '×10', '×12'])
    expect(p.featureBoosts.tiers).toHaveLength(3)
    for (const row of p.featureBoosts.tiers) expect(row).toHaveLength(p.featureBoosts.values.length)
    RULES.featureSoldiers.multWeights.forEach((row, t) => row.forEach((w, i) => {
      expect(p.featureBoosts.tiers[t][i]).toBe(w === 0 ? '—' : percent(w))
    }))
    expect(p.chests.feature).toMatchObject({ normal: percent(RULES.chests.featurePpm.normal), feature: percent(RULES.chests.featurePpm.feature) })
    expect(p.buy).toEqual({ enabled: true, prices: RULES.buyFeature.price })
    expect(paytableRows({ ...RULES, buyFeature: undefined }).buy).toBeNull()
  })
})

describe('paytableRows', () => {
  const p = paytableRows(V59)
  it('has 3 soldier rows with HP, attack by level and opening odds', () => {
    expect(p.soldiers).toHaveLength(3)
    expect(p.soldiers[0]).toEqual({ type: 0, hp: 100, atk: [50, 140, 250], odds: ['12.20%', '6.45%', '0.48%'] })
    expect(p.soldiers[2].odds).toEqual(['0.48%', '0.25%', '0.02%'])
  })
  it('has the Feature Spin and blank openings', () => {
    expect(p.featureOpening).toEqual(['0.15%', '0.10%', '0.04%'])
    expect(p.blank).toBe('69.71%')
  })
  it('has 5 tiers × 5 monsters, normal and Feature Spin, pays as multipliers', () => {
    expect(p.monsters).toHaveLength(5)
    for (const t of p.monsters) {
      expect(t.normal).toHaveLength(5)
      expect(t.feature).toHaveLength(5)
    }
    expect(p.monsters[0].tier).toBe(1)
    expect(p.monsters[0].normal[0]).toEqual({ hp: 50, pay: '0.43×' })
    expect(p.monsters[4].feature[4]).toEqual({ hp: 923, pay: '10.17×' })
  })
  it('names a monster per tier from S.monsters, the same in both modes, and the soldiers and the Lord', () => {
    expect(S.monsters).toEqual(['Skeleton Soldier', 'Rotting Corpse', 'Ghoul', 'Death Knight', 'Lich King'])
    expect(p.monsters.map((t: { tier: number }) => S.monsters[t.tier - 1])).toEqual(S.monsters)
    expect(S.soldiers).toEqual(['Infantry', 'Heavy Armour', 'Knight'])
    expect(S.undeadLord).toBe('Undead Lord')
    expect(S).not.toHaveProperty('beasts')
    expect(S).not.toHaveProperty('demons')
  })
  it('has the chests: heal, gold and a Feature Spin chest of 0.29%', () => {
    expect(p.chests.heal.chance).toBe('20.00%')
    expect(p.chests.heal.values[0]).toEqual({ value: 50, chance: '50.00%' })
    expect(p.chests.gold.chance).toBe('20.00%')
    expect(p.chests.gold.values.at(-1)).toEqual({ value: 20, chance: '0.75%' })
    expect(p.chests.feature.normal).toBe('0.29%')
    expect(p.chests.feature.tiers).toEqual(['50.00%', '35.00%', '15.00%'])
  })
  it('has the crit chance, the protected kills and the cap', () => {
    expect(p.crit).toBe('5.00%')
    expect(p.maxWin).toBe('10,000.00×')
    expect(p.protectedKills).toEqual({ normal: 1, feature: 5 })
  })
})

describe('the paytable\'s Feature Spin and cap lines follow the rules', () => {
  const withFs = (fs: Record<string, unknown>) => ({ ...V59, featureSoldiers: { ...V59.featureSoldiers, ...fs } })
  const featureLine = (rules: typeof V59) => S.ptRuleLines(paytableRows(rules)).find((l: string) => l.startsWith(`${S.feature} starts with Conquest`))
  it('the neutral rules: each Feature Spin brings one soldier, HP and attack ×2 to ×8', () => {
    const p = paytableRows(V59)
    expect(p.soldierRanges).toEqual([{ min: 1, max: 1 }, { min: 1, max: 1 }, { min: 1, max: 1 }])
    expect(p.featureMultRange).toEqual({ min: 2, max: 8 })
    expect(featureLine(V59)).toContain('Each Feature Spin brings one soldier')
  })
  it('count rows with several nonzero weights: tier 1/2/3 brings 1–3/1–4/1–4 soldiers', () => {
    const rules = withFs({ count: RULES.featureSoldiers.count })
    expect(paytableRows(rules).soldierRanges).toEqual([{ min: 1, max: 3 }, { min: 1, max: 4 }, { min: 1, max: 4 }])
    expect(featureLine(rules)).toContain('Tier 1/2/3 brings 1–3/1–4/1–4 soldiers')
  })
  it('the multiplier range follows featureSoldiers.multValues', () => {
    const rules = withFs({ multValues: [300, 1250], multWeights: [[500_000, 500_000], [500_000, 500_000], [500_000, 500_000]] })
    expect(paytableRows(rules).featureMultRange).toEqual({ min: 3, max: 12.5 })
    expect(featureLine(rules)).toContain('(×3 to ×12.5)')
  })
  it('says the normal fight resumes only after a chest-entered Feature Spin', () => {
    const lines = S.ptRuleLines(paytableRows(V59)).join('\n')
    expect(lines).toContain('the normal fight resumes if the Feature Spin came from a chest; a round that opened on Feature Spin ends')
    expect(lines).not.toContain('forest fight goes on')
  })
  it('describes Conquest, the Undead Lord, Revival (streak kept), the War Horn and Auto / Manual Battle in plain words', () => {
    const lines = S.ptRuleLines(paytableRows(RULES)).join('\n')
    for (const w of ['Conquest', 'Boss fight', 'Undead Lord', 'Clear Prize', "Lord's Treasure", 'Revival', 'War Horn', 'Auto Battle', 'Manual Battle', 'The result is the same either way']) expect(lines).toContain(w)
    expect(lines).toContain('keeps its streak')
    expect(lines).not.toMatch(/streak (is )?reset|resets/)
  })
  it('the cap: the payment that reaches it ends the round, a kill or a gold chest', () => {
    const cap = S.ptRuleLines(paytableRows(V59)).find((l: string) => l.startsWith('A round pays at most'))
    expect(cap).toBe('A round pays at most 10,000.00× the bet; the payment that reaches it ends the round at once, even in the Boss fight.')
  })
})


describe('soldierRange', () => {
  it('RULES gives 1–3, 1–4, 1–4', () => {
    expect([1, 2, 3].map((t) => soldierRange(RULES, t))).toEqual([{ min: 1, max: 3 }, { min: 1, max: 4 }, { min: 1, max: 4 }])
  })
  it('is the smallest and largest N with a nonzero weight, whatever lies between', () => {
    const rules = { ...V59, featureSoldiers: { ...V59.featureSoldiers, count: [[0, 500_000, 0, 500_000], [PPM, 0, 0, 0], [0, 0, PPM, 0]] } }
    expect([1, 2, 3].map((t) => soldierRange(rules, t))).toEqual([{ min: 2, max: 4 }, { min: 1, max: 1 }, { min: 3, max: 3 }])
  })
  it('the Buy Feature dialog row reads "Tier 3 · 1–4 soldiers"', () => {
    expect(S.buyTier(3, soldierRange(RULES, 3))).toBe('Tier 3 · 1–4 soldiers')
    expect(S.buyTier(1, { min: 1, max: 1 })).toBe('Tier 1 · 1 soldier')
  })
})

describe('featureForce: the local-mode Feature Spin test triggers', () => {
  it('offers tiers 1, 2, 3 and a chest', () => {
    expect(FEATURE_TESTS).toEqual([1, 2, 3, 'chest'])
  })
  it('forces the start of each tier band, and the strongest soldier with a chest on its first kill', () => {
    expect([1, 2, 3].map((k) => featureForce(V59, k))).toEqual(['opening:300000', 'opening:301500', 'opening:302500'])
    // Knight L3 (attack 390) is the last soldier band, starting at 300,000 - 200.
    expect(featureForce(V59, 'chest')).toBe('opening:299800,featureChest:0')
  })
  it('every trigger makes the engine play that Feature Spin, whatever the other draws (seeds 1-300)', () => {
    for (let seed = 1; seed <= 300; seed++) {
      for (const k of [1, 2, 3] as const) {
        const r = playRound(V59, forcedDraw(featureForce(V59, k), seededDraw(seed)))
        expect(r.opening).toEqual({ kind: 'feature', tier: k })
      }
      const r = playRound(V59, forcedDraw(featureForce(V59, 'chest'), seededDraw(seed)), { record: true, reelDraw: seededDraw(seed) })
      expect(r.opening).toEqual({ kind: 'soldier', type: 2, level: 3 })
      expect(r.events!.map((e) => e.e).slice(0, 6)).toEqual(['reels', 'summon', 'monster', 'hit', 'kill', expect.any(String)])
      expect(r.featureEntries).toBeGreaterThanOrEqual(1)
      expect(r.events!.findIndex((e) => e.e === 'featureChest')).toBeLessThan(r.events!.findIndex((e) => e.e === 'monster' && e.world === 'feature'))
    }
  })
  it('is null when the rules give that Feature Spin no chance, or for an unknown kind', () => {
    const r = structuredClone(V59)
    r.opening.feature[1] = 0
    r.chests.featurePpm = { normal: 0, feature: 0 }
    expect(featureForce(r, 2)).toBeNull()
    expect(featureForce(r, 'chest')).toBeNull()
    expect(featureForce(r, 1)).toBe('opening:300000')
    expect(featureForce(V59, 4)).toBeNull()
  })
})
