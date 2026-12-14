import { describe, expect, it } from 'vitest'
import { checkRules, PAY_UNIT, PPM, RULES, seededDraw, type Draw, type Label, type Rules } from '../server/legion-rules.ts'
import { playRound, type RoundEvent, type RoundResult } from '../server/engine.ts'
import { readReels } from '../server/reels.ts'
import { forced, openingDraw, QUIET, V59 } from './draws.ts'

type Plan = Partial<Record<Label, number[]>>

/** Every unforced draw takes its top value: no chest, no crit, tier 5, config 4, the last legal protected config. */
const HIGH: Draw = (n) => n - 1

/** Plays a recorded round, checks the round invariants, and that every forced value was used. */
function play(rules: Rules, plan: Plan, fallback: Draw = HIGH) {
  const draw = forced(plan, fallback)
  const res = playRound(rules, draw, { record: true, reelDraw: seededDraw(99) })
  checkRound(rules, res)
  expect(draw.left()).toEqual({})
  return { res, ev: res.events!, log: draw.log }
}

const of = <K extends RoundEvent['e']>(ev: RoundEvent[], e: K) => ev.filter((x) => x.e === e) as Extract<RoundEvent, { e: K }>[]
const withRules = (base: Rules, edit: (r: Rules) => void) => {
  const r = structuredClone(base)
  edit(r)
  return r
}

/** The opening bands in R1 order, and where each Feature Spin tier's band and the blank band start. */
const BANDS = [...V59.opening.soldier.flat(), ...V59.opening.feature, V59.opening.blank]
const startOf = (i: number) => BANDS.slice(0, i).reduce((a, b) => a + b, 0)
const TIER = [startOf(9), startOf(10), startOf(11)]
const BLANK = startOf(12)

/** QUIET with a Feature Spin of tier T bringing T soldiers (the soldier count row is certain), to test the queue and takeovers from the opening. */
const MANY = withRules(QUIET, (r) => { r.featureSoldiers.count = [[PPM, 0, 0, 0], [0, PPM, 0, 0], [0, 0, PPM, 0]] })

/** QUIET with the table's Feature Spin chest odds back on: heal and gold stay off. */
const FEAT = withRules(QUIET, (r) => { r.chests.featurePpm = { ...V59.chests.featurePpm } })

/** A Footman L1 drawn with HP x2 and attack x2: HP 200, attack 100. */
const FOOTMAN_L1_X2 = { soldierType: [0], soldierLevel: [0], hpMult: [0], atkMult: [0] }

/**
 * Checks every invariant a recorded round must hold: one `reels` first (the opening's, the only one) and one `end` last that matches the
 * result, totals non-decreasing up to the cap, Feature Spin entries and exits alternating (open only at a capped
 * end), each payment in the subtotal of the world on top, monsters only in the world on top, takeovers in queue order (FIFO), protected monsters within the current soldier's attack, every Feature
 * Spin soldier shown on its own reel, and the counts in the result matching the events.
 */
function checkRound(rules: Rules, res: RoundResult) {
  const ev = res.events!
  expect(res.normal + res.feature).toBe(res.total)
  expect(ev[0]).toMatchObject({ e: 'reels', world: 'normal' })
  expect(readReels((ev[0] as Extract<RoundEvent, { e: 'reels' }>).cells)).toEqual(res.opening)
  expect(ev.filter((x) => x.e === 'end')).toHaveLength(1)
  expect(ev[ev.length - 1]).toEqual({ e: 'end', total: res.total, normal: res.normal, feature: res.feature, capped: res.capped, spent: (res.buy === null ? 1 : rules.buyFeature.price[res.buy - 1]) * PAY_UNIT })

  const worlds: { kind: 'normal' | 'feature'; queue: number[] }[] = []
  const top = () => worlds[worlds.length - 1]
  const atkOf = new Map<number, number>()
  const current = { normal: 0, feature: 0 }
  const paid = { normal: 0, feature: 0 }
  let last = 0
  let ids = 0
  let flips = ''
  for (let i = 1; i < ev.length - 1; i++) {
    const x = ev[i]
    expect(i === 1 || worlds.length > 0, `event ${i} ${x.e} after every world ended`).toBe(true)
    if (x.e === 'kill' || x.e === 'gold') {
      expect(x.total).toBeGreaterThanOrEqual(last)
      expect(x.total).toBeLessThanOrEqual(rules.maxWin * 100)
      expect(x.total - last).toBe(x.e === 'kill' ? x.pay : x.extra)
      paid[top().kind] += x.e === 'kill' ? x.pay : x.extra
      last = x.total
    } else if (x.e === 'summon') {
      expect(x.soldier.id).toBe(++ids)
      atkOf.set(x.soldier.id, x.soldier.atk)
      if (x.world === 'normal') {
        expect(i).toBe(1)
        worlds.push({ kind: 'normal', queue: [] })
        current.normal = x.soldier.atk
      } else {
        expect(x.queued).toBe(ev[i - 1].e !== 'legion')
        expect(x.soldier.strength === 100 || ev.slice(0, i).some((y) => y.e === 'legion' && y.strength === x.soldier.strength)).toBe(true)
        if (!x.queued) current.feature = x.soldier.atk
        else top().queue.push(x.soldier.id)
      }
    } else if (x.e === 'enterFeature') {
      expect(ev[i + 1]).toMatchObject({ e: 'legion', tier: x.tier })
      flips += 'E'
      worlds.push({ kind: 'feature', queue: [] })
    } else if (x.e === 'exitFeature') {
      flips += 'X'
      expect(worlds.pop()).toEqual({ kind: 'feature', queue: [] })
    } else if (x.e === 'takeover') {
      // FIFO: the soldier queued first takes over.
      expect(top().kind).toBe('feature')
      expect(x.soldier).toBe(top().queue.shift())
      current.feature = atkOf.get(x.soldier)!
    } else if (x.e === 'monster') {
      expect(x.world).toBe(top().kind)
      if (x.protected) expect(x.hp).toBeLessThanOrEqual(current[x.world])
    }
  }
  expect(last).toBe(res.total)
  // Each payment goes to the subtotal of the world it was earned in (R10, c).
  expect(paid).toEqual({ normal: res.normal, feature: res.feature })
  expect(flips).toMatch(res.capped ? /^(EX)*E?$/ : /^(EX)*$/)
  expect(of(ev, 'kill')).toHaveLength(res.kills)
  expect(of(ev, 'enterFeature')).toHaveLength(res.featureEntries)
  expect(of(ev, 'featureChest').filter((x) => x.world === 'feature')).toHaveLength(res.reinforcements)
  expect(of(ev, 'reels')).toHaveLength(1)
  expect(of(ev, 'legion')).toHaveLength(res.featureEntries)
}

describe('playRound, Feature Spin', () => {
  it('the opening bands run soldiers, Feature Spin tiers 1-3, blank, in R1 order (R1, R4)', () => {
    expect([...TIER, BLANK]).toEqual([300_000, 301_500, 302_500, 302_900])
    expect([1, 2, 3].map((tier) => openingDraw(V59, { kind: 'feature', tier: tier as 1 | 2 | 3 }))).toEqual(TIER)
    expect(openingDraw(V59, { kind: 'blank' })).toBe(BLANK)
    expect(openingDraw(V59, { kind: 'soldier', type: 0, level: 1 })).toBe(0)
    expect(openingDraw(V59, { kind: 'soldier', type: 1, level: 2 })).toBe(startOf(4))
    for (const t of [1, 2, 3] as const) {
      const ends = [TIER[t - 1], (t < 3 ? TIER[t] : BLANK) - 1]
      for (const opening of ends) {
        const plan: Plan = { opening: [opening], soldierType: Array(t).fill(0), soldierLevel: Array(t).fill(0), hpMult: Array(t).fill(0), atkMult: Array(t).fill(0) }
        const { res, ev } = play(MANY, plan)
        expect(res.opening).toEqual({ kind: 'feature', tier: t })
        expect(ev[1]).toEqual({ e: 'enterFeature', tier: t })
        expect(res.featureEntries).toBe(1)
      }
    }
    expect(play(QUIET, { opening: [TIER[0] - 1] }).res.opening).toEqual({ kind: 'soldier', type: 2, level: 3 })
    expect(play(QUIET, { opening: [BLANK] }).res.opening).toEqual({ kind: 'blank' })
  })

  it('a direct tier 3 draws its count (3), then summons three boosted soldiers with no reels event, the first fighting (R3, R4, g)', () => {
    const { res, ev, log } = play(MANY, {
      opening: [TIER[2]],
      soldierType: [0, 600_000, 900_000], soldierLevel: [0, 600_000, 900_000], hpMult: [0, 600_000, 950_000], atkMult: [600_000, 850_000, 950_000],
    })
    expect(res.opening).toEqual({ kind: 'feature', tier: 3 })
    expect(log.slice(0, 14)).toEqual(['opening', 'soldierCount', ...Array(3).fill(['soldierType', 'soldierLevel', 'hpMult', 'atkMult']).flat()])
    expect(ev.slice(0, 6).map((x) => x.e)).toEqual(['reels', 'enterFeature', 'legion', 'summon', 'summon', 'summon'])
    expect(ev[1]).toEqual({ e: 'enterFeature', tier: 3 })
    expect(ev[2]).toEqual({ e: 'legion', tier: 3, count: 3, strength: 100 })
    expect(of(ev, 'summon').slice(0, 3)).toEqual([
      // Footman L1: HP 100 x 2, attack 50 x 4.
      { e: 'summon', world: 'feature', queued: false, soldier: { id: 1, type: 0, level: 1, hp: 200, atk: 200, hpMult: 200, atkMult: 400, strength: 100, revived: false } },
      // Armoured L2: HP 200 x 4, attack 220 x 6.
      { e: 'summon', world: 'feature', queued: true, soldier: { id: 2, type: 1, level: 2, hp: 800, atk: 1320, hpMult: 400, atkMult: 600, strength: 100, revived: false } },
      // Death Knight L3: HP 300 x 8, attack 390 x 8.
      { e: 'summon', world: 'feature', queued: true, soldier: { id: 3, type: 2, level: 3, hp: 2400, atk: 3120, hpMult: 800, atkMult: 800, strength: 100, revived: false } },
    ])
    expect(ev.filter((x) => x.e === 'reels')).toHaveLength(1)
    expect(of(ev, 'monster')[0].world).toBe('feature')
    expect(of(ev, 'takeover')).toEqual([{ e: 'takeover', soldier: 2 }, { e: 'takeover', soldier: 3 }])
  })

  it('the neutral rules (every count row [PPM, 0, 0, 0]) make a direct tier 3 summon one soldier, with the opening still showing 5 orbs', () => {
    expect(QUIET.featureSoldiers.count).toEqual([[PPM, 0, 0, 0], [PPM, 0, 0, 0], [PPM, 0, 0, 0]])
    const { res, ev } = play(QUIET, { opening: [TIER[2]], soldierType: [0], soldierLevel: [0], hpMult: [0], atkMult: [0] })
    expect(res.opening).toEqual({ kind: 'feature', tier: 3 })
    expect(of(ev, 'summon')).toHaveLength(1)
    expect(of(ev, 'summon')[0].queued).toBe(false)
    expect(ev[1]).toEqual({ e: 'enterFeature', tier: 3 })
    const opening = ev[0] as Extract<RoundEvent, { e: 'reels' }>
    expect(opening.cells.filter((c) => c === 3)).toHaveLength(5)
    expect(readReels(opening.cells)).toEqual({ kind: 'feature', tier: 3 })
  })

  it('the first 5 Feature Spin monsters are protected within the attack, at stage 1; the 6th is not, at stage 2 (5)', () => {
    // Footman L2 x2 / x2: HP 200, attack 280. The top protected value picks index 5 (HP 270).
    const { res, ev, log } = play(QUIET, { opening: [TIER[0]], soldierType: [0], soldierLevel: [600_000], hpMult: [0], atkMult: [0] })
    const ms = of(ev, 'monster')
    expect(ms).toHaveLength(6)
    for (const m of ms.slice(0, 5)) expect(m).toEqual({ e: 'monster', world: 'feature', stage: 1, tier: 2, config: 5, hp: 270, pay: 14_200, protected: true })
    expect(ms[5]).toEqual({ e: 'monster', world: 'feature', stage: 2, tier: 5, config: 24, hp: 923, pay: 101_700, protected: false })
    expect(log.filter((l) => l === 'protected')).toHaveLength(5)
    expect(res).toMatchObject({ total: 71_000, normal: 0, feature: 71_000, kills: 5, capped: false })
  })

  it('a soldier who falls is replaced by the next in the queue, who fights the same monster at its HP (R8)', () => {
    const { res, ev } = play(MANY, {
      opening: [TIER[1]], soldierType: [0, 0], soldierLevel: [0, 0], hpMult: [0, 0], atkMult: [0, 0],
    })
    // Five protected 75-HP kills, then a 923-HP monster: soldier 1 (HP 200, attack 100) leaves it at 823.
    const m = ev.findIndex((x) => x.e === 'monster' && !x.protected)
    expect(ev.slice(m + 1)).toEqual([
      { e: 'hit', dmg: 100, crit: false, monsterHp: 823 },
      { e: 'counter', dmg: 823, soldierHp: -623 },
      { e: 'fall', soldier: 1 },
      { e: 'takeover', soldier: 2 },
      { e: 'hit', dmg: 100, crit: false, monsterHp: 723 },
      { e: 'counter', dmg: 723, soldierHp: -523 },
      { e: 'fall', soldier: 2 },
      { e: 'exitFeature' },
      { e: 'end', total: 32_000, normal: 0, feature: 32_000, capped: false, spent: PAY_UNIT },
    ])
    expect(res).toMatchObject({ kills: 5, featureEntries: 1, reinforcements: 0 })
  })

  it('protection checks the current soldier: after a takeover, the next monster is within the new attack (5)', () => {
    // Footman L1 attack 30 x 2 = 60 has no legal config (the lowest is 75), so the first monster is a normal draw.
    const rules = withRules(MANY, (r) => { r.soldiers[0].atk[0] = 30 })
    const { ev, log } = play(rules, {
      opening: [TIER[1]], soldierType: [0, 0], soldierLevel: [0, 600_000], hpMult: [0, 0], atkMult: [0, 0],
      tier: [0], config: [4], crit: [PPM - 1, PPM - 1],
    })
    expect(log.indexOf('protected')).toBeGreaterThan(log.indexOf('config'))
    const ms = of(ev, 'monster')
    expect(ms[0]).toEqual({ e: 'monster', world: 'feature', stage: 1, tier: 1, config: 4, hp: 225, pay: 19_200, protected: false })
    const t = ev.findIndex((x) => x.e === 'takeover')
    expect(ev.slice(t - 3, t + 4)).toEqual([
      { e: 'hit', dmg: 60, crit: false, monsterHp: 105 },
      { e: 'counter', dmg: 105, soldierHp: -70 },
      { e: 'fall', soldier: 1 },
      { e: 'takeover', soldier: 2 },
      // Soldier 2, Footman L2 attack 140 x 2 = 280, kills the 105 left; the next monster is protected within 280.
      { e: 'hit', dmg: 280, crit: false, monsterHp: 0 },
      { e: 'kill', pay: 19_200, total: 19_200, streak: 1, mult: 100 },
      { e: 'monster', world: 'feature', stage: 1, tier: 2, config: 5, hp: 270, pay: 14_200, protected: true },
    ])
  })

  it('a chest in the normal world enters Feature Spin; when it empties the normal soldier meets a monster of its own stage (R4, R7)', () => {
    // Footman L1 (HP 100, attack 50) kills six 50-HP monsters: normal kills 6, stage 3. The 6th drops the chest.
    // Feature Spin kills 5 (stage 2 at the normal length 3) and the round's 11 kills (stage 4) must not be used.
    const { res, ev, log } = play(FEAT, {
      opening: [0], protected: [0, 0, 0, 0, 0, 0], tier: [0, 0, 0, 0, 0], config: [0, 0, 0, 0, 0],
      featureChest: [PPM - 1, PPM - 1, PPM - 1, PPM - 1, PPM - 1, 0], featureTier: [0], ...FOOTMAN_L1_X2,
    })
    const c = ev.findIndex((x) => x.e === 'featureChest')
    expect(ev[c - 1]).toEqual({ e: 'kill', pay: 4_300, total: 25_800, streak: 6, mult: 100 })
    expect(ev.slice(c, c + 4).map((x) => x.e)).toEqual(['featureChest', 'enterFeature', 'legion', 'summon'])
    expect(ev[c]).toEqual({ e: 'featureChest', world: 'normal' })
    expect(ev[c + 1]).toEqual({ e: 'enterFeature', tier: 1 })
    expect(ev[c + 2]).toEqual({ e: 'legion', tier: 1, count: 1, strength: 100 })
    expect(ev[c + 3]).toEqual({ e: 'summon', world: 'feature', queued: false, soldier: { id: 2, type: 0, level: 1, hp: 200, atk: 100, hpMult: 200, atkMult: 200, strength: 100, revived: false } })
    const f = log.indexOf('featureTier')
    expect(log.slice(f - 1, f + 6)).toEqual(['featureChest', 'featureTier', 'soldierCount', 'soldierType', 'soldierLevel', 'hpMult', 'atkMult'])
    const x = ev.findIndex((e) => e.e === 'exitFeature')
    expect(ev.slice(x - 1)).toEqual([
      { e: 'fall', soldier: 2 },
      { e: 'exitFeature' },
      { e: 'monster', world: 'normal', stage: 3, tier: 5, config: 24, hp: 615, pay: 67_800, protected: false },
      // The normal soldier kept its 100 HP.
      { e: 'hit', dmg: 50, crit: false, monsterHp: 565 },
      { e: 'counter', dmg: 565, soldierHp: -465 },
      { e: 'fall', soldier: 1 },
      { e: 'end', total: 57_800, normal: 25_800, feature: 32_000, capped: false, spent: PAY_UNIT },
    ])
    expect(of(ev, 'kill').slice(6).map((k) => k.pay)).toEqual([6_400, 6_400, 6_400, 6_400, 6_400])
    expect(res).toMatchObject({ kills: 11, featureEntries: 1, reinforcements: 0 })
  })

  it('a chest inside Feature Spin adds one queued soldier and draws no tier (R7, 2)', () => {
    const { res, ev, log } = play(FEAT, {
      opening: [TIER[0]], featureChest: [0], soldierType: [0, 0], soldierLevel: [0, 0], hpMult: [0, 0], atkMult: [0, 0],
    })
    const k = ev.findIndex((x) => x.e === 'kill')
    expect(ev.slice(k, k + 3)).toEqual([
      { e: 'kill', pay: 6_400, total: 6_400, streak: 1, mult: 100 },
      { e: 'featureChest', world: 'feature' },
      { e: 'summon', world: 'feature', queued: true, soldier: { id: 2, type: 0, level: 1, hp: 200, atk: 100, hpMult: 200, atkMult: 200, strength: 100, revived: false } },
    ])
    expect(log).not.toContain('featureTier')
    const f = log.indexOf('featureChest')
    expect(log.slice(f, f + 5)).toEqual(['featureChest', 'soldierType', 'soldierLevel', 'hpMult', 'atkMult'])
    expect(of(ev, 'takeover')).toEqual([{ e: 'takeover', soldier: 2 }])
    expect(res).toMatchObject({ featureEntries: 1, reinforcements: 1, total: 32_000, feature: 32_000 })
  })

  it('heal and gold chests roll in Feature Spin as in normal, and gold pays to the Feature Spin subtotal (c)', () => {
    // V59: heal and gold on. The first Feature Spin kill (75 HP, pay 64) heals 350 and pays gold x20.
    const { res, ev, log } = play(V59, { opening: [TIER[0]], ...FOOTMAN_L1_X2, heal: [0], healAmount: [PPM - 1], gold: [0], goldMult: [PPM - 1] })
    const k = ev.findIndex((x) => x.e === 'kill')
    expect(ev.slice(k, k + 3)).toEqual([
      { e: 'kill', pay: 6_400, total: 6_400, streak: 1, mult: 100 },
      { e: 'heal', amount: 350, soldierHp: 550 },
      { e: 'gold', mult: 2000, extra: 121_600, total: 128_000 },
    ])
    const p = log.indexOf('protected')
    expect(log.slice(p, p + 6)).toEqual(['protected', 'heal', 'healAmount', 'gold', 'goldMult', 'featureChest'])
    // Four more protected kills (4 x 64), then the 923-HP monster's counter of 823 leaves 550 - 823.
    expect(of(ev, 'counter')).toEqual([{ e: 'counter', dmg: 823, soldierHp: -273 }])
    expect(res).toMatchObject({ total: 153_600, normal: 0, feature: 153_600, capped: false })
  })

  it('a round that opened on Feature Spin ends when the Feature Spin world empties', () => {
    const { res, ev } = play(QUIET, { opening: [TIER[0]], ...FOOTMAN_L1_X2 })
    expect(ev.slice(-3).map((x) => x.e)).toEqual(['fall', 'exitFeature', 'end'])
    expect(ev.filter((x) => 'world' in x && x.world === 'normal')).toEqual([ev[0]])
    expect(res).toMatchObject({ normal: 0, feature: 32_000, total: 32_000, capped: false })
  })

  it('the cap reached inside Feature Spin ends the round at once, with no exit and no return to normal (R10, d)', () => {
    const rules = withRules(FEAT, (r) => { r.maxWin = 100 })
    const { res, ev, log } = play(rules, { opening: [0], protected: [0, 0], featureChest: [0], featureTier: [0], ...FOOTMAN_L1_X2 })
    expect(ev.slice(-4)).toEqual([
      { e: 'monster', world: 'feature', stage: 1, tier: 1, config: 0, hp: 75, pay: 6_400, protected: true },
      { e: 'hit', dmg: 100, crit: false, monsterHp: 0 },
      { e: 'kill', pay: 5_700, total: rules.maxWin * 100, streak: 1, mult: 100 },
      { e: 'end', total: rules.maxWin * 100, normal: 4_300, feature: 5_700, capped: true, spent: PAY_UNIT },
    ])
    expect(of(ev, 'exitFeature')).toEqual([])
    expect(res).toMatchObject({ capped: true, total: rules.maxWin * 100, normal: 4_300, feature: 5_700, featureEntries: 1 })
    expect(log[log.length - 1]).toBe('protected')
  })
})

describe('V6.1 mechanics: streak, tier boosts, purple chest by world, bought rounds', () => {
  const FOOTMAN_L3 = openingDraw(QUIET, { kind: 'soldier', type: 0, level: 3 }) // HP 100, attack 250
  const streakRules = (streak: number[], extra: (r: Rules) => void = () => {}) =>
    withRules(QUIET, (r) => { r.streak = streak; r.protectedKills.normal = 6; extra(r) })

  it('a kill pays scaledPay × the streak for the soldier\'s kill number; kills 1–2 ×1, 3rd ×1.1 …', () => {
    const r = streakRules([100, 100, 110, 125, 150, 200])
    const { ev } = play(r, { opening: [FOOTMAN_L3], protected: [0, 0, 0, 0, 0, 0] })
    const kills = of(ev, 'kill').slice(0, 6)
    const monsters = of(ev, 'monster').slice(0, 6)
    expect(kills.map((k) => k.mult)).toEqual([100, 100, 110, 125, 150, 200])
    expect(kills.map((k) => k.streak)).toEqual([1, 2, 3, 4, 5, 6])
    kills.forEach((k, i) => expect(k.pay).toBe(monsters[i].pay * k.mult / 100))
  })

  it('the last streak value repeats past the end of the list', () => {
    const r = streakRules([100, 150])
    const { ev } = play(r, { opening: [FOOTMAN_L3], protected: [0, 0, 0, 0] })
    expect(of(ev, 'kill').slice(0, 4).map((k) => k.mult)).toEqual([100, 150, 150, 150])
  })

  it('gold multiplies the streaked amount', () => {
    const r = streakRules([100, 100, 110], (x) => { x.chests.goldPpm = 500_000; x.protectedKills.normal = 3 })
    const { ev } = play(r, { opening: [FOOTMAN_L3], protected: [0, 0, 0], gold: [PPM - 1, PPM - 1, 0], goldMult: [0] })
    const k = of(ev, 'kill')[2]
    expect(k).toMatchObject({ pay: 4_730, streak: 3, mult: 110 })
    expect(of(ev, 'gold')).toEqual([{ e: 'gold', mult: 200, extra: 4_730, total: 4_300 + 4_300 + 4_730 + 4_730 }])
  })

  it('a takeover starts the new soldier at kill 1; the normal soldier keeps its count across Feature Spin', () => {
    // Normal Footman L3: kills 1 and 2 (protected), the 2nd drops a chest into a tier 2 Feature Spin of two soldiers.
    // Soldier 1 kills one protected monster, then meets a 345-HP one it cannot kill and falls. Soldier 2 (attack x8) kills it
    // and falls to the next. The normal soldier resumes and its 3rd kill is its streak 3.
    const r = withRules(MANY, (x) => { x.chests.featurePpm = { normal: 100_000, feature: 0 }; x.protectedKills = { normal: 2, feature: 1 } })
    const { ev } = play(r, {
      opening: [FOOTMAN_L3], protected: [0, 0, 0], featureChest: [PPM - 1, 0], featureTier: [500_000],
      soldierType: [0, 0], soldierLevel: [0, 0], hpMult: [0, 0], atkMult: [0, PPM - 1],
      tier: [200_000, PPM - 1, 0], config: [4, 4, 0],
    })
    expect(of(ev, 'kill').map((k) => k.streak)).toEqual([1, 2, 1, 1, 3])
    expect(of(ev, 'takeover')).toEqual([{ e: 'takeover', soldier: 3 }])
  })

  it('reinforcements draw boosts from their Feature Spin tier row', () => {
    for (const tier of [1, 2, 3] as const) {
      const r = withRules(QUIET, (x) => {
        x.chests.featurePpm = { normal: 0, feature: 100_000 }
        x.featureSoldiers.multWeights = [[PPM, 0, 0, 0], [0, PPM, 0, 0], [0, 0, 0, PPM]]
      })
      const { ev } = play(r, { opening: [TIER[tier - 1]], featureChest: [0], ...FOOTMAN_L1_X2, hpMult: [0, 0], atkMult: [0, 0] })
      const summons = of(ev, 'summon').filter((x) => x.world === 'feature')
      const want = r.featureSoldiers.multValues[tier === 1 ? 0 : tier === 2 ? 1 : 3]
      expect(summons.length).toBeGreaterThanOrEqual(2)
      expect(summons.slice(0, 2).map((x) => [x.soldier.hpMult, x.soldier.atkMult])).toEqual([[want, want], [want, want]])
      expect(summons[1].queued).toBe(true)
    }
  })

  it('the purple chest uses featurePpm.normal in normal mode and featurePpm.feature in Feature Spin', () => {
    // normal 1000 / feature 0: a draw of 999 enters Feature Spin from normal; in Feature Spin the same draw adds nobody
    const a = withRules(QUIET, (x) => { x.chests.featurePpm = { normal: 1_000, feature: 0 } })
    const ra = play(a, { opening: [FOOTMAN_L3], protected: [0], featureChest: [999, 999], featureTier: [0], ...FOOTMAN_L1_X2 }).res
    expect(ra).toMatchObject({ featureEntries: 1, reinforcements: 0 })
    // normal 0 / feature 1000: a 0 draw in normal enters nothing; in Feature Spin a 999 adds a reinforcement
    const b = withRules(QUIET, (x) => { x.chests.featurePpm = { normal: 0, feature: 1_000 } })
    expect(play(b, { opening: [FOOTMAN_L3], protected: [0], featureChest: [0] }).res.featureEntries).toBe(0)
    const rb = play(b, { opening: [TIER[0]], featureChest: [999], ...FOOTMAN_L1_X2, hpMult: [0, 0], atkMult: [0, 0], soldierType: [0, 0], soldierLevel: [0, 0] }).res
    expect(rb.reinforcements).toBe(1)
  })

  it('a buy of tier T skips the opening draw, shows T + 2 orbs and brings T soldiers from its count row; end.spent = price × PAY_UNIT', () => {
    for (const tier of [1, 2, 3] as const) {
      const draw = forced({ soldierType: [0, 0, 0], soldierLevel: [0, 0, 0], hpMult: [0, 0, 0], atkMult: [0, 0, 0] }, HIGH)
      const res = playRound(MANY, draw, { record: true, reelDraw: seededDraw(5), buy: tier })
      checkRound(MANY, res)
      const ev = res.events!
      expect(draw.log).not.toContain('opening')
      expect(draw.log.slice(0, 2)).toEqual(['soldierCount', 'soldierType'])
      expect(res.buy).toBe(tier)
      expect(res.opening).toEqual({ kind: 'feature', tier })
      expect((ev[0] as Extract<RoundEvent, { e: 'reels' }>).cells.filter((c) => c === 3)).toHaveLength(tier + 2)
      expect(readReels((ev[0] as Extract<RoundEvent, { e: 'reels' }>).cells)).toEqual({ kind: 'feature', tier })
      expect(of(ev, 'summon')).toHaveLength(tier)
      expect(ev[ev.length - 1]).toMatchObject({ e: 'end', spent: MANY.buyFeature.price[tier - 1] * PAY_UNIT })
    }
    expect(playRound(QUIET, seededDraw(3)).buy).toBeNull()
  })

  it('a bought round reaching the cap pays exactly maxWin × 100 units and ends', () => {
    const r = withRules(QUIET, (x) => { x.maxWin = 100 })
    const cap = r.maxWin * 100
    const draw = forced({ protected: [0, 0], ...FOOTMAN_L1_X2 }, HIGH)
    const res = playRound(r, draw, { record: true, reelDraw: seededDraw(5), buy: 1 })
    expect(res).toMatchObject({ total: cap, feature: cap, normal: 0, capped: true, buy: 1 })
    const ev = res.events!
    expect(ev[ev.length - 1]).toEqual({ e: 'end', total: cap, normal: 0, feature: cap, capped: true, spent: r.buyFeature.price[0] * PAY_UNIT })
    expect(of(ev, 'exitFeature')).toEqual([])
  })
})

/** QUIET with the shipped soldiers, boosts, soldier counts, Legion Strength and attack floor (the V7.2 Feature Spin soldier tables). */
const V72 = withRules(QUIET, (r) => {
  const fs = structuredClone(RULES.featureSoldiers)
  r.soldiers = structuredClone(RULES.soldiers)
  r.featureSoldiers = fs
})
const sumTo = (row: number[], n: number) => row.slice(0, n).reduce((a, b) => a + b, 0)

describe('V7.2: the soldier count and Legion Strength of a Feature Spin entry (R3, R4)', () => {
  it('a tier-3 Feature Spin draws 4 soldiers and gives each opening soldier Legion Strength x0.87', () => {
    // The count draw at the start of the 4th band picks N = 4. Infantry L1 (HP 180, attack 60), boosts x4 / x4 (multWeights[2] index 1).
    const { ev, log } = play(V72, {
      opening: [TIER[2]], soldierCount: [sumTo(RULES.featureSoldiers.count[2], 3)],
      soldierType: [0], soldierLevel: [0], hpMult: [0], atkMult: [0],
    })
    expect(log.slice(0, 3)).toEqual(['opening', 'soldierCount', 'soldierType'])
    expect(ev.slice(1, 3)).toEqual([{ e: 'enterFeature', tier: 3 }, { e: 'legion', tier: 3, count: 4, strength: 87 }])
    const summons = of(ev, 'summon')
    expect(summons.map((x) => x.queued)).toEqual([false, true, true, true])
    expect(summons[0].soldier).toMatchObject({ hp: 626, atk: 209, hpMult: 400, atkMult: 400, strength: 87, revived: false })
    for (const x of summons) expect(x.soldier.strength).toBe(87)
    expect(ev.some((x) => x.e === 'reels' && x.world === 'feature')).toBe(false)
  })

  it('the count draw picks the first row index whose cumulative weight is above it', () => {
    for (const tier of [1, 2, 3] as const) {
      const row = RULES.featureSoldiers.count[tier - 1]
      for (let n = 1; n <= 4; n++) {
        if (row[n - 1] === 0) continue
        for (const d of [sumTo(row, n - 1), sumTo(row, n) - 1]) {
          const { ev } = play(V72, { opening: [TIER[tier - 1]], soldierCount: [d] })
          expect(of(ev, 'legion')[0]).toEqual({ e: 'legion', tier, count: n, strength: RULES.featureSoldiers.strength[tier - 1][n - 1] })
          expect(of(ev, 'summon').filter((x) => x.world === 'feature')).toHaveLength(n)
        }
      }
    }
  })

  it('the attack floor applies before Legion Strength: minAtk 300 makes an attack of 240 into 300, then x0.87 = 261', () => {
    const rules = withRules(V72, (r) => { r.featureSoldiers.minAtk = 300 })
    const { ev } = play(rules, {
      opening: [TIER[2]], soldierCount: [sumTo(RULES.featureSoldiers.count[2], 3)],
      soldierType: [0], soldierLevel: [0], hpMult: [0], atkMult: [0],
    })
    expect(of(ev, 'summon')[0].soldier).toMatchObject({ atk: 261, atkMult: 400, strength: 87 })
  })

  it('a purple-chest Reinforcement takes no Legion Strength (strength 100, HP = base x boost)', () => {
    const rules = withRules(V72, (r) => { r.chests.featurePpm = { normal: 0, feature: PPM } })
    const { res, ev } = play(rules, {
      opening: [TIER[0]], soldierCount: [0], featureChest: [0],
      soldierType: [0, 0], soldierLevel: [0, 0], hpMult: [0, 0], atkMult: [0, 0],
    })
    expect(res.reinforcements).toBeGreaterThanOrEqual(1)
    const [first, reinforcement] = of(ev, 'summon')
    // Tier 1, N = 1: Lone Soldier x1.13. Infantry L1 x2 / x2: HP 360, attack 120.
    expect(first.soldier).toMatchObject({ hp: 407, atk: 136, strength: 113 })
    expect(reinforcement).toMatchObject({ queued: true, soldier: { hp: 360, atk: 120, hpMult: 200, atkMult: 200, strength: 100, revived: false } })
  })

  it('every Feature Spin entry (reels, chest, buy) emits legion with the drawn count', () => {
    const rules = withRules(V72, (r) => { r.chests.featurePpm = { normal: PPM, feature: 0 } })
    const reels = play(V72, { opening: [TIER[1]], soldierCount: [sumTo(RULES.featureSoldiers.count[1], 1)] })
    expect(of(reels.ev, 'legion')).toEqual([{ e: 'legion', tier: 2, count: 2, strength: 105 }])
    const chest = play(rules, {
      opening: [0], featureChest: [0], featureTier: [0], soldierCount: [sumTo(RULES.featureSoldiers.count[0], 1)],
    })
    const c = chest.ev.findIndex((x) => x.e === 'enterFeature')
    expect(chest.ev.slice(c - 1, c + 2)).toMatchObject([{ e: 'featureChest', world: 'normal' }, { e: 'enterFeature', tier: 1 }, { e: 'legion', tier: 1, count: 2, strength: 84 }])
    for (const tier of [1, 2, 3] as const) {
      const draw = forced({ soldierCount: [sumTo(RULES.featureSoldiers.count[tier - 1], 1)] }, HIGH)
      const res = playRound(V72, draw, { record: true, reelDraw: seededDraw(5), buy: tier })
      checkRound(V72, res)
      expect(of(res.events!, 'legion')).toEqual([{ e: 'legion', tier, count: 2, strength: RULES.featureSoldiers.strength[tier - 1][1] }])
      expect(draw.log.slice(0, 2)).toEqual(['soldierCount', 'soldierType'])
    }
  })

  it('draws the count even when its row has one weight', () => {
    const { log } = play(QUIET, { opening: [TIER[0]] })
    expect(log.filter((l) => l === 'soldierCount')).toHaveLength(1)
  })

  it('holds the event invariants with the shipped counts, strengths and boosts (seeds 1-500)', () => {
    const rules = withRules(V72, (r) => {
      r.opening = structuredClone(RULES.opening)
      r.opening.feature = [100_000, 100_000, 100_000]
      r.opening.blank = PPM - r.opening.soldier.flat().reduce((a, b) => a + b, 0) - 300_000
      r.chests.featurePpm = { normal: 50_000, feature: 50_000 }
    })
    expect(checkRules(rules)).toEqual([])
    let entries = 0
    for (let seed = 1; seed <= 500; seed++) {
      const res = playRound(rules, seededDraw(seed), { record: true, reelDraw: seededDraw(seed + 1000) })
      checkRound(rules, res)
      entries += res.featureEntries
    }
    expect(entries).toBeGreaterThan(100)
  })
})

/** V59 with Feature Spin much likelier: 100,000 ppm per opening tier and a 50,000 ppm chest. */
const HEAVY = withRules(V59, (r) => {
  r.opening.feature = [100_000, 100_000, 100_000]
  r.opening.blank = PPM - r.opening.soldier.flat().reduce((a, b) => a + b, 0) - 300_000
  r.chests.featurePpm = { normal: 50_000, feature: 50_000 }
})

const scalars = (r: RoundResult) => ({ total: r.total, normal: r.normal, feature: r.feature, kills: r.kills, capped: r.capped, featureEntries: r.featureEntries, reinforcements: r.reinforcements, opening: r.opening })

describe('playRound, seeded rounds', () => {
  it('HEAVY passes the rule checks', () => {
    expect(checkRules(HEAVY)).toEqual([])
  })

  for (const [name, rules] of [['V59', V59], ['HEAVY', HEAVY]] as const) {
    it(`record does not change the round (${name}, seeds 1-500)`, () => {
      for (let s = 1; s <= 500; s++) {
        const plain = playRound(rules, seededDraw(s))
        const rec = playRound(rules, seededDraw(s), { record: true, reelDraw: seededDraw(s + 1e6) })
        expect(plain.events).toBeNull()
        expect(scalars(rec)).toEqual(scalars(plain))
      }
    })

    it(`holds the event invariants (${name}, seeds 1-2000)`, () => {
      const seen = { direct: 0, chest: 0, reinforcements: 0, takeovers: 0, exits: 0, resumed: 0, featureHeal: 0, featureGold: 0, capped: 0 }
      for (let s = 1; s <= 2000; s++) {
        const res = playRound(rules, seededDraw(s), { record: true, reelDraw: seededDraw(s + 1e6) })
        checkRound(rules, res)
        const ev = res.events!
        if (res.opening.kind === 'feature') seen.direct++
        seen.chest += of(ev, 'featureChest').filter((x) => x.world === 'normal').length
        seen.reinforcements += res.reinforcements
        seen.takeovers += of(ev, 'takeover').length
        seen.exits += of(ev, 'exitFeature').length
        seen.resumed += ev.filter((x, i) => x.e === 'exitFeature' && ev[i + 1].e === 'monster').length
        let depth = 0
        for (const x of ev) {
          if (x.e === 'enterFeature') depth++
          else if (x.e === 'exitFeature') depth--
          else if (depth > 0 && x.e === 'heal') seen.featureHeal++
          else if (depth > 0 && x.e === 'gold') seen.featureGold++
        }
        if (res.capped) seen.capped++
      }
      if (name === 'HEAVY') {
        for (const k of ['direct', 'chest', 'reinforcements', 'takeovers', 'exits', 'resumed', 'featureHeal', 'featureGold'] as const) expect(seen[k], k).toBeGreaterThan(0)
      }
    })
  }
})
