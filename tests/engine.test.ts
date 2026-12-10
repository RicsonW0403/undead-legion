import { describe, expect, it } from 'vitest'
import { RULES, scaledMonster, seededDraw, type Label, type Rules } from '../server/legion-rules.ts'
import { MAX_EXCHANGES, payoutCents, playRound, protectedWeights, type RoundEvent } from '../server/engine.ts'
import { forced, QUIET } from './draws.ts'

type Plan = Partial<Record<Label, number[]>>

/** Plays a recorded round, checks the invariants every round must hold, and that every forced value was used. */
function play(rules: Rules, plan: Plan) {
  const draw = forced(plan)
  const res = playRound(rules, draw, { record: true, reelDraw: seededDraw(99) })
  const ev = res.events!
  expect(res.normal + res.feature).toBe(res.total)
  expect(ev[0].e).toBe('reels')
  expect(ev.filter((x) => x.e === 'end')).toHaveLength(1)
  expect(ev[ev.length - 1]).toEqual({ e: 'end', total: res.total, normal: res.normal, feature: res.feature, capped: res.capped })
  expect(draw.left()).toEqual({})
  return { res, ev, log: draw.log }
}

const of = <K extends RoundEvent['e']>(ev: RoundEvent[], e: K) => ev.filter((x) => x.e === e) as Extract<RoundEvent, { e: K }>[]
const withRules = (base: Rules, edit: (r: Rules) => void) => {
  const r = structuredClone(base)
  edit(r)
  return r
}
/** A 615-HP tier-5 monster at stage <= 5 with no crit: it kills any normal soldier of HP <= 565 at its first counter. */
const KILLER = { tier: [8000], config: [4], crit: [9999] }

describe('playRound, normal world', () => {
  it('a blank opening pays nothing and shows only the reels', () => {
    const { res, ev } = play(QUIET, { opening: [9999] })
    expect(res.total).toBe(0)
    expect(res.opening.kind).toBe('blank')
    expect(res.kills).toBe(0)
    expect(ev.map((x) => x.e)).toEqual(['reels', 'end'])
  })

  it('summons the opening soldier with its type, level, HP and attack and no boost', () => {
    const { res, ev } = play(QUIET, { opening: [1220], protected: [0], ...KILLER, crit: [9999] })
    expect(res.opening).toEqual({ kind: 'soldier', type: 0, level: 2 })
    expect(ev[1]).toEqual({ e: 'summon', world: 'normal', queued: false, soldier: { id: 1, type: 0, level: 2, hp: 100, atk: 140, hpMult: 100, atkMult: 100 } })
  })

  it('the protected first monster is the one config a Footman L1 kills in one hit, with no crit draw (R5, h)', () => {
    const { ev, log } = play(QUIET, { opening: [0], protected: [0], ...KILLER })
    const m = of(ev, 'monster')[0]
    expect(m).toEqual({ e: 'monster', world: 'normal', stage: 1, tier: 1, config: 0, hp: 50, pay: 43, protected: true })
    expect(of(ev, 'hit')[0]).toEqual({ e: 'hit', dmg: 50, crit: false, monsterHp: 0 })
    expect(of(ev, 'kill')[0]).toEqual({ e: 'kill', pay: 43, total: 43 })
    expect(log.slice(0, 2)).toEqual(['opening', 'protected'])
    expect(log.indexOf('crit')).toBeGreaterThan(log.indexOf('tier'))
  })

  it('weights the protected draw equally over the four configs an attack of 140 can kill (e)', () => {
    const a = play(QUIET, { opening: [1220], protected: [2499], ...KILLER })
    expect(of(a.ev, 'monster')[0]).toMatchObject({ config: 0, hp: 50, protected: true })
    const b = play(QUIET, { opening: [1220], protected: [2500], ...KILLER })
    expect(of(b.ev, 'monster')[0]).toMatchObject({ config: 1, hp: 75, protected: true })
  })

  it('protectedWeights lists the legal configs in table order, the leftover bp to the lowest pay (e, f)', () => {
    expect(protectedWeights(RULES, 'normal', 1, 140)).toEqual([0, 1, 2, 3].map((index) => ({ index, bp: 2500 })))
    const w = protectedWeights(RULES, 'normal', 1, 300)
    expect(w.map((x) => x.index)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
    expect(w.map((x) => x.bp)).toEqual([910, 909, 909, 909, 909, 909, 909, 909, 909, 909, 909])
    expect(w.reduce((s, x) => s + x.bp, 0)).toBe(10_000)
  })

  it('weights legal configs by their tier stage weight and gives the leftover cyclically by pay', () => {
    // Stage 2 (1887, 2453, ...), attack 200: tier 1 (5 configs) and tier 2 indexes 5, 6 (HP 180, 200).
    const w = protectedWeights(RULES, 'normal', 2, 200)
    expect(w.map((x) => x.index)).toEqual([0, 1, 2, 3, 4, 5, 6])
    // 5 x 1887 + 2 x 2453 = 14341; floor(10000 x 1887 / 14341) = 1315, floor(10000 x 2453 / 14341) = 1710.
    // 5 x 1315 + 2 x 1710 = 9995: 5 bp left, one each to pays 43, 64, 95 (index 5), 105 (index 6), 107.
    expect(w.map((x) => x.bp)).toEqual([1316, 1316, 1316, 1315, 1315, 1711, 1711])
    expect(w.reduce((s, x) => s + x.bp, 0)).toBe(10_000)
  })

  it('a tier of stage weight 0 has no legal protected config', () => {
    const rules = withRules(RULES, (r) => { r.stageWeights[0] = [0, 2500, 2500, 2500, 2500] })
    expect(protectedWeights(rules, 'normal', 1, 140)).toEqual([])
    expect(protectedWeights(rules, 'normal', 1, 200)).toEqual([{ index: 5, bp: 5000 }, { index: 6, bp: 5000 }])
  })

  it('with no legal config the first monster is a normal draw (R5)', () => {
    expect(protectedWeights(RULES, 'normal', 1, 49)).toEqual([])
    const weak = withRules(QUIET, (r) => { r.soldiers[0].atk[0] = 49 })
    // Monster 50 HP: hit 49 (no crit) -> 1, counter 1 -> 99, hit 49 kills. Then the killer.
    const { ev, log } = play(weak, { opening: [0], tier: [0, 8000], config: [0, 4], crit: [9999, 9999] })
    expect(of(ev, 'monster')[0]).toEqual({ e: 'monster', world: 'normal', stage: 1, tier: 1, config: 0, hp: 50, pay: 43, protected: false })
    expect(of(ev, 'counter')[0]).toEqual({ e: 'counter', dmg: 1, soldierHp: 99 })
    expect(log).not.toContain('protected')
  })

  it('a hit that does not kill drops the monster by the attack and the monster counters for its remaining HP (R6, a)', () => {
    const { res, ev } = play(QUIET, { opening: [0], protected: [0], tier: [8000], config: [0], crit: [500] })
    expect(of(ev, 'monster')[1]).toEqual({ e: 'monster', world: 'normal', stage: 1, tier: 5, config: 20, hp: 520, pay: 573, protected: false })
    expect(ev.slice(-4)).toEqual([
      { e: 'hit', dmg: 50, crit: false, monsterHp: 470 },
      { e: 'counter', dmg: 470, soldierHp: -370 },
      { e: 'fall', soldier: 1 },
      { e: 'end', total: 43, normal: 43, feature: 0, capped: false },
    ])
    expect(ev[ev.length - 5].e).toBe('monster')
    expect(res.kills).toBe(1)
  })

  it('a soldier dies at exactly 0 HP (R6)', () => {
    const { ev } = play(QUIET, { opening: [0], protected: [0], tier: [0], config: [4], crit: [9999] })
    expect(of(ev, 'monster')[1]).toMatchObject({ hp: 150 })
    expect(ev.slice(-4)).toEqual([
      { e: 'hit', dmg: 50, crit: false, monsterHp: 100 },
      { e: 'counter', dmg: 100, soldierHp: 0 },
      { e: 'fall', soldier: 1 },
      { e: 'end', total: 43, normal: 43, feature: 0, capped: false },
    ])
  })

  it('a crit kills a monster the attack alone would not', () => {
    const { res, ev } = play(QUIET, { opening: [0], protected: [0], tier: [8000, 8000], config: [0, 4], crit: [499, 9999] })
    const i = ev.findIndex((x) => x.e === 'hit' && x.crit)
    expect(ev[i]).toEqual({ e: 'hit', dmg: 520, crit: true, monsterHp: 0 })
    expect(ev[i + 1]).toEqual({ e: 'kill', pay: 573, total: 616 })
    expect(res.kills).toBe(2)
    expect(res.total).toBe(616)
  })

  it('a heal chest raises the soldier HP with no cap (R7, 4)', () => {
    const rules = withRules(QUIET, (r) => { r.chests.healBp = 2000 })
    const { ev } = play(rules, { opening: [0], protected: [0], heal: [0], healAmount: [9999], ...KILLER })
    expect(of(ev, 'heal')).toEqual([{ e: 'heal', amount: 350, soldierHp: 450 }])
    const kill = ev.findIndex((x) => x.e === 'kill')
    expect(ev[kill + 1].e).toBe('heal')
    expect(of(ev, 'counter')[0]).toEqual({ e: 'counter', dmg: 565, soldierHp: -115 })
  })

  it('a gold chest pays the kill reward again times (mult - 1) (R7, b)', () => {
    const rules = withRules(QUIET, (r) => { r.chests.goldBp = 2000 })
    const { res, ev } = play(rules, { opening: [0], protected: [0], gold: [0], goldMult: [9999], ...KILLER })
    expect(of(ev, 'gold')).toEqual([{ e: 'gold', mult: 2000, extra: 817, total: 860 }])
    expect(res.total).toBe(860)
    expect(res.normal).toBe(860)
  })

  it('rolls the chests in the order heal, gold, Feature Spin, right after the kill pays', () => {
    const { log } = play(RULES, { opening: [0], protected: [0], heal: [9999], gold: [9999], featureChest: [9999], ...KILLER })
    expect(log).toEqual(['opening', 'protected', 'heal', 'gold', 'featureChest', 'tier', 'config', 'crit'])
  })

  it('from stage 6 the monster HP and pay are scaled by m_6 = 1.30', () => {
    const { ev } = play(QUIET, {
      opening: [0], protected: [0],
      tier: [...Array(14).fill(0), 8000], config: [...Array(14).fill(0), 2], crit: [9999],
    })
    const ms = of(ev, 'monster')
    expect(ms).toHaveLength(16)
    expect(ms[14]).toMatchObject({ stage: 5, hp: 50, pay: 43 })
    const s = scaledMonster(RULES, 'normal', 22, 6)
    expect(s).toEqual({ tier: 5, hp: 741, pay: 816 })
    expect(ms[15]).toEqual({ e: 'monster', world: 'normal', stage: 6, tier: 5, config: 22, hp: s.hp, pay: s.pay, protected: false })
  })

  it('the kill that reaches the cap pays only up to it and ends the round at once (R10, d)', () => {
    const rules = withRules(QUIET, (r) => { r.maxWin = 100 })
    const { res, ev, log } = play(rules, { opening: [0], protected: [0], tier: [0, 0], config: [0, 0] })
    expect(of(ev, 'kill')).toEqual([
      { e: 'kill', pay: 43, total: 43 },
      { e: 'kill', pay: 43, total: 86 },
      { e: 'kill', pay: 14, total: 100 },
    ])
    expect(ev[ev.length - 2].e).toBe('kill')
    expect(ev[ev.length - 1]).toEqual({ e: 'end', total: 100, normal: 100, feature: 0, capped: true })
    expect(res.capped).toBe(true)
    expect(log.slice(-2)).toEqual(['tier', 'config'])
    expect(log.filter((l) => l === 'tier')).toHaveLength(2)
  })

  it('a gold chest that reaches the cap pays only up to it and rolls nothing more', () => {
    const rules = withRules(QUIET, (r) => { r.maxWin = 100; r.chests.goldBp = 2000 })
    const { res, ev, log } = play(rules, { opening: [0], protected: [0], gold: [0], goldMult: [5250] })
    expect(of(ev, 'gold')).toEqual([{ e: 'gold', mult: 300, extra: 57, total: 100 }])
    expect(ev.slice(-2).map((x) => x.e)).toEqual(['gold', 'end'])
    expect(res).toMatchObject({ total: 100, normal: 100, feature: 0, capped: true, kills: 1 })
    expect(log[log.length - 1]).toBe('goldMult')
    expect(log).not.toContain('featureChest')
  })

  it('returns null events unless recording, with the same round', () => {
    const plan = { opening: [0], protected: [0], tier: [8000], config: [0], crit: [500] }
    const a = playRound(QUIET, forced(plan))
    const b = playRound(QUIET, forced(plan), { record: true, reelDraw: seededDraw(5) })
    expect(a.events).toBeNull()
    expect({ ...a, events: null }).toEqual({ ...b, events: null })
  })

  it('needs a reel draw to record', () => {
    expect(() => playRound(QUIET, forced({ opening: [0] }), { record: true })).toThrow()
  })

  it('the opening reels show the opening result', () => {
    const { ev } = play(QUIET, { opening: [1865], protected: [0], ...KILLER })
    const reels = of(ev, 'reels')[0]
    expect(reels.world).toBe('normal')
    const counts = [0, 0, 0, 0, 0, 0]
    for (const c of reels.cells) counts[c]++
    expect(counts[0]).toBe(9)
  })

  describe('kill bound (R12)', () => {
    const strong = (pay: number, maxWin: number) => withRules(QUIET, (r) => {
      r.maxWin = maxWin
      r.growth = 100
      for (const s of r.soldiers) s.atk = [1_000_000, 1_000_000, 1_000_000]
      for (const m of r.monsters.normal) m.pay = pay
    })

    it('ends capped after maxWin kills of pay 1', () => {
      const res = playRound(strong(1, 5), forced({ opening: [0] }))
      expect(res).toMatchObject({ total: 5, normal: 5, feature: 0, capped: true, kills: 5 })
    })

    it('throws on kill maxWin + 2 instead of looping when kills pay nothing', () => {
      const draw = forced({ opening: [0] })
      expect(() => playRound(strong(0, 5), draw)).toThrow('round too long')
      // Kills 1..6 each roll the chests; kill 7 throws before paying.
      expect(draw.log.filter((l) => l === 'heal')).toHaveLength(6)
    })
  })

  it('throws round too long after a million exchanges of a fight nobody can win (rules that skipped checkRules)', () => {
    const endless = withRules(QUIET, (r) => {
      r.critBp = 0
      for (const m of r.monsters.normal) m.hp = 1_000_000_000
      for (const s of r.soldiers) s.hp = 1e17
    })
    expect(() => playRound(endless, forced({ opening: [0] }))).toThrow('round too long')
  })

  it('holds the event invariants over seeded rounds with heal and gold chests on', () => {
    const rules = withRules(RULES, (r) => {
      r.chests.featureBp = 0
      r.opening.blank += r.opening.feature.reduce((a, b) => a + b, 0)
      r.opening.feature = [0, 0, 0]
    })
    for (let s = 1; s <= 1000; s++) {
      const res = playRound(rules, seededDraw(s), { record: true, reelDraw: seededDraw(s + 1_000_000) })
      const ev = res.events!
      expect(res.normal + res.feature).toBe(res.total)
      expect(res.feature).toBe(0)
      expect(ev[0].e).toBe('reels')
      expect(ev.filter((x) => x.e === 'end')).toHaveLength(1)
      expect(ev[ev.length - 1]).toEqual({ e: 'end', total: res.total, normal: res.normal, feature: 0, capped: res.capped })
      const atk = of(ev, 'summon')[0]?.soldier.atk ?? 0
      let last = 0
      for (const x of ev) {
        if (x.e === 'kill' || x.e === 'gold') {
          expect(x.total).toBeGreaterThanOrEqual(last)
          expect(x.total).toBeLessThanOrEqual(rules.maxWin)
          last = x.total
        }
        if (x.e === 'monster' && x.protected) expect(x.hp).toBeLessThanOrEqual(atk)
      }
      expect(last).toBe(res.total)
      expect(of(ev, 'kill')).toHaveLength(res.kills)
      const plain = playRound(rules, seededDraw(s))
      expect({ ...plain, events: null }).toEqual({ ...res, events: null })
    }
  })

  it('payoutCents floors bet x total / 100 (R11)', () => {
    expect(payoutCents(100, 43)).toBe(43)
    expect(payoutCents(2500, 1_000_000)).toBe(25_000_000)
    expect(payoutCents(150, 43)).toBe(64)
  })
})

describe('forced', () => {
  it('throws on a forced value outside [0, n) and returns one inside', () => {
    expect(() => forced({ crit: [10_000] })(10_000, 'crit')).toThrow()
    expect(() => forced({ crit: [-1] })(10_000, 'crit')).toThrow()
    expect(() => forced({ crit: [1.5] })(10_000, 'crit')).toThrow()
    expect(forced({ crit: [9999] })(10_000, 'crit')).toBe(9999)
    expect(forced({ crit: [0] })(10_000, 'crit')).toBe(0)
  })
})

describe('the exchange backstop', () => {
  /** One monster of `hp`, an attack of 1, no crits and a soldier no counter can fell: the round is exactly `hp` exchanges. */
  const longFight = (hp: number) => withRules(QUIET, (r) => {
    r.critBp = 0
    r.maxWin = 100
    r.soldiers[0] = { hp: 1e13, atk: [1, 1, 1] }
    for (const m of r.monsters.normal) { m.hp = hp; m.pay = 100 }
  })

  it('is 100,000 exchanges', () => {
    expect(MAX_EXCHANGES).toBe(100_000)
  })

  it('a fight of exactly MAX_EXCHANGES exchanges completes, and one more throws round too long', () => {
    const run = (hp: number) => playRound(longFight(hp), forced({ opening: [0] }), { record: false })
    expect(run(MAX_EXCHANGES)).toMatchObject({ total: 100, capped: true, kills: 1 })
    expect(() => run(MAX_EXCHANGES + 1)).toThrow('round too long')
  })
})
