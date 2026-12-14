import { describe, expect, it } from 'vitest'
import { PAY_UNIT, RULES, seededDraw } from '../server/legion-rules.ts'
import { playRound, type RoundEvent, type SoldierView } from '../server/engine.ts'
// @ts-expect-error plain JS module without types
import { apply, BEAT_MS, beatMs, DEFAULT_BEAT_MS, initialState, resultLine, shownBalance, stateAt, timeline } from '../src/playback.js'
import { forced, openingDraw } from './draws.ts'

const round = (seed: number) => playRound(RULES, seededDraw(seed), { record: true, reelDraw: seededDraw(seed + 1000) })
const deepFreeze = <T>(o: T): T => { if (o && typeof o === 'object') { Object.values(o).forEach(deepFreeze); Object.freeze(o) } return o }
const sold = (id: number, hp = 100): SoldierView => ({ id, type: 0, level: 1, hp, atk: 10, hpMult: 100, atkMult: 100, strength: 100, revived: false })
const BET = 100

describe('resultLine against the cost', () => {
  it('payout 4,000 on a 9,500 cost is "Won back 40" (info, no win); ≥ cost is a win', () => {
    const buy = { bet: 100, cost: 9_500, refunded: false, total: 1 }
    expect(resultLine({ ...buy, payout: 4_000 })).toEqual({ text: 'Won back 40', kind: 'info' })
    expect(resultLine({ ...buy, payout: 9_500 })).toEqual({ text: 'You won 95!', kind: 'win' })
    expect(resultLine({ ...buy, payout: 0 })).toBeNull()
    expect(resultLine({ ...buy, payout: 10_000, total: 1_000_000 }).kind).toBe('big')
    expect(resultLine({ ...buy, payout: 9_499 }).kind).toBe('info')
  })
  it('a buy that wins 100x the bet but less than its cost is no big win and no win: "Won back", no celebration', () => {
    const buy = { bet: 100, cost: 51_300, refunded: false }
    expect(resultLine({ ...buy, payout: 20_000, total: 200 * PAY_UNIT })).toEqual({ text: 'Won back 200', kind: 'info' })
    expect(resultLine({ ...buy, payout: 51_299, total: 513 * PAY_UNIT - 1 }).kind).toBe('info')
    expect(resultLine({ ...buy, payout: 51_300, total: 513 * PAY_UNIT }).kind).toBe('big')
    expect(resultLine({ ...buy, payout: 51_300, total: 99 * PAY_UNIT }).kind).toBe('win')
  })
})

describe('stateAt', () => {
  it('ends at the engine total for seeds 1-300, and is initial for no events', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const r = round(seed)
      const ev = r.events!
      expect(stateAt(ev, ev.length - 1).total).toBe(r.total)
    }
    expect(stateAt([], -1)).toEqual(initialState())
    expect(stateAt([{ e: 'end', total: 500, normal: 500, feature: 0, capped: false, spent: PAY_UNIT }], -1)).toEqual(initialState())
  })
  it('apply never mutates its input', () => {
    for (let seed = 1; seed <= 60; seed++) {
      let s: any = deepFreeze(initialState())
      for (const e of round(seed).events!) s = deepFreeze(apply(s, deepFreeze(structuredClone(e))))
    }
  })
})

describe('worlds', () => {
  const script: RoundEvent[] = [
    { e: 'reels', world: 'normal', cells: [1, 2, 3, 4, 5, 6, 7, 8, 9] },
    { e: 'summon', world: 'normal', soldier: sold(1, 120), queued: false },
    { e: 'monster', world: 'normal', stage: 3, tier: 2, config: 0, hp: 50, pay: 1_000, protected: false },
    { e: 'counter', dmg: 20, soldierHp: 100 },
    { e: 'kill', pay: 1_000, total: 1_000, streak: 1, mult: 100 },
    { e: 'monster', world: 'normal', stage: 4, tier: 2, config: 0, hp: 50, pay: 1_000, protected: false },
    { e: 'heal', amount: 5, soldierHp: 105 },
    { e: 'featureChest', world: 'normal' },
    { e: 'enterFeature', tier: 2 },
    { e: 'reels', world: 'feature', cells: [9, 9, 9, 9, 9, 9, 9, 9, 9] },
    { e: 'summon', world: 'feature', soldier: sold(2), queued: false },
    { e: 'summon', world: 'feature', soldier: sold(3), queued: true },
    { e: 'summon', world: 'feature', soldier: sold(4), queued: true },
    { e: 'monster', world: 'feature', stage: 1, tier: 1, config: 0, hp: 80, pay: 700, protected: false },
    { e: 'hit', dmg: 30, crit: false, monsterHp: 50 },
    { e: 'fall', soldier: 2 },
    { e: 'takeover', soldier: 3 },
    { e: 'exitFeature', cleared: false, kills: 0, quota: 25, bossHp: null, bossMaxHp: null },
    { e: 'end', total: 9_900, normal: 1_000, feature: 8_900, capped: false, spent: PAY_UNIT },
  ]
  it('enterFeature starts a fresh world', () => {
    const s = stateAt(script, 8)
    expect(s).toMatchObject({ world: 'feature', featureTier: 2, kills: 0, stage: 1, soldier: null, queue: [], monster: null })
  })
  it('feature reels do not replace the opening reels', () => {
    expect(stateAt(script, 9).reels).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9])
  })
  it('exitFeature restores the normal soldier (with its healed HP), kills and stage, monster null', () => {
    const before = stateAt(script, 7)
    const s = stateAt(script, 17)
    expect(s.world).toBe('normal')
    expect(s.featureTier).toBe(0)
    expect(s.soldier).toEqual(before.soldier)
    expect(s.soldier!.hp).toBe(105)
    expect([s.kills, s.stage]).toEqual([1, 4])
    expect(s.monster).toBeNull()
    expect(stateAt(script, 18).total).toBe(9_900)
  })
  it('fall then takeover brings the first queued soldier, monster hp unchanged', () => {
    const a = stateAt(script, 14)
    const f = stateAt(script, 15)
    const t = stateAt(script, 16)
    expect(f.soldier).toBeNull()
    expect(t.soldier!.id).toBe(a.queue[0].id)
    expect(t.queue.map((x: any) => x.id)).toEqual([4])
    expect(t.monster!.hp).toBe(50)
    expect(t.monster!.maxHp).toBe(80)
  })
  it('featureReels holds the last Feature Spin reels shown, cleared on entering and leaving', () => {
    expect(initialState().featureReels).toBeNull()
    expect(stateAt(script, 8).featureReels).toBeNull()
    expect(stateAt(script, 9).featureReels).toEqual([9, 9, 9, 9, 9, 9, 9, 9, 9])
    expect(stateAt(script, 16).featureReels).toEqual([9, 9, 9, 9, 9, 9, 9, 9, 9])
    expect(stateAt(script, 17).featureReels).toBeNull()
    expect(stateAt(script, 0).featureReels).toBeNull()
  })
  it('a round that opens on Feature Spin and exits stays in the feature world', () => {
    const s = apply({ ...initialState(), world: 'feature', featureTier: 1 }, { e: 'exitFeature' })
    expect(s).toMatchObject({ world: 'feature', soldier: null, monster: null })
  })
})

describe('chest round trip on real engine scripts', () => {
  it('the normal soldier keeps its HP across Feature Spin', () => {
    let checked = 0
    let withHeal = 0
    for (let seed = 1; seed <= 4000 && checked < 25; seed++) {
      const ev = round(seed).events!
      const at = ev.findIndex((e) => e.e === 'enterFeature')
      if (at < 0) continue
      const before = stateAt(ev, at - 1)
      if (before.world !== 'normal' || !before.soldier) continue
      const exit = ev.findIndex((e, k) => k > at && e.e === 'exitFeature')
      if (exit < 0) continue
      const after = stateAt(ev, exit)
      expect(after.soldier).toEqual(before.soldier)
      expect(after.soldier!.hp).toBe(before.soldier.hp)
      expect([after.kills, after.stage]).toEqual([before.kills, before.stage])
      checked++
      if (ev.slice(0, at).some((e) => e.e === 'heal')) withHeal++
    }
    expect(checked).toBeGreaterThan(0)
    expect(withHeal).toBeGreaterThan(0)
  })
  it('a real round that opens on Feature Spin has no normal world to return to: it stays in hell to the end', () => {
    for (const seed of [3, 4, 5, 6, 7]) {
      const ev = playRound(RULES, forced({ opening: [openingDraw(RULES, { kind: 'feature', tier: 3 })] }, seededDraw(seed)), { record: true, reelDraw: seededDraw(seed + 1) }).events!
      const enter = ev.findIndex((e) => e.e === 'enterFeature')
      expect(enter).toBe(1)
      expect(stateAt(ev, enter).paused).toEqual([])
      const exit = ev.findIndex((e) => e.e === 'exitFeature')
      expect(stateAt(ev, exit)).toMatchObject({ world: 'feature', soldier: null, monster: null })
      expect(stateAt(ev, ev.length - 1).world).toBe('feature')
    }
  })
  it('forced draws still produce a playable script', () => {
    const r = playRound(RULES, forced({}, seededDraw(7)), { record: true, reelDraw: seededDraw(8) })
    expect(stateAt(r.events!, r.events!.length - 1).total).toBe(r.total)
  })
})

describe('timeline', () => {
  it('scales by speed and never goes backwards', () => {
    const ev = round(5).events!
    const t = timeline(ev, 2)
    expect(t).toHaveLength(ev.length)
    t.forEach((b: { i: number; at: number; ms: number }, k: number) => {
      expect(b.i).toBe(k)
      expect(b.ms).toBe(beatMs(ev[k]) / 2)
      if (k > 0) expect(b.at).toBeGreaterThanOrEqual(t[k - 1].at)
    })
    expect(timeline([], 1)).toEqual([])
  })
  it('gives inherited names and unknown events the default length, never NaN', () => {
    const t = timeline([{ e: 'toString' }, { e: 'constructor' }, { e: 'mystery' }, { e: '__proto__' }, { e: 'kill' }], 2)
    expect(t.map((b: { ms: number }) => b.ms)).toEqual([DEFAULT_BEAT_MS / 2, DEFAULT_BEAT_MS / 2, DEFAULT_BEAT_MS / 2, DEFAULT_BEAT_MS / 2, BEAT_MS.kill / 2])
    expect(DEFAULT_BEAT_MS).toBe(400)
    expect(beatMs({ e: 'toString' })).toBe(400)
    expect(beatMs({ e: 'hit' })).toBe(BEAT_MS.hit)
    expect(beatMs(undefined)).toBe(400)
  })
  it('ends a round that won nothing at once (a 0 ms end beat); a paying or capped end still holds', () => {
    expect(beatMs({ e: 'end', total: 0, capped: false })).toBe(0)
    expect(timeline([{ e: 'reels' }, { e: 'end', total: 0 }], 1).map((b: { ms: number }) => b.ms)).toEqual([BEAT_MS.reels, 0])
    expect(beatMs({ e: 'end', total: 4_300, capped: false })).toBe(BEAT_MS.end)
    expect(beatMs({ e: 'end', total: 0, capped: true })).toBe(BEAT_MS.end)
  })
  it('is fast for a 2,000-kill script', () => {
    const ev: RoundEvent[] = [{ e: 'summon', world: 'normal', soldier: sold(1), queued: false }]
    for (let k = 1; k <= 2000; k++) {
      ev.push({ e: 'monster', world: 'normal', stage: k, tier: 1, config: 0, hp: 10, pay: 100, protected: false })
      ev.push({ e: 'hit', dmg: 10, crit: false, monsterHp: 0 })
      ev.push({ e: 'kill', pay: 100, total: k, streak: 1, mult: 100 })
    }
    const t0 = performance.now()
    timeline(ev, 1)
    const t1 = performance.now()
    const s = stateAt(ev, ev.length - 1)
    const t2 = performance.now()
    expect(t1 - t0).toBeLessThan(50)
    expect(t2 - t1).toBeLessThan(50)
    expect([s.kills, s.total]).toEqual([2000, 2000])
  })
})

describe('balance and result line', () => {
  it('holds the payout back until finished', () => {
    expect(shownBalance(10_000, { payout: 43 }, false)).toBe(9_957)
    expect(shownBalance(10_000, { payout: 43 }, true)).toBe(10_000)
  })
  it('words the result', () => {
    expect(resultLine({ bet: BET, payout: 43, total: 4_300, refunded: false })).toEqual({ text: 'Won back 0.43', kind: 'info' })
    expect(resultLine({ bet: BET, payout: 143, total: 14_300, refunded: false })).toEqual({ text: 'You won 1.43!', kind: 'win' })
    expect(resultLine({ bet: BET, payout: 12_000, total: 1_200_000, refunded: false })).toEqual({ text: 'BIG WIN 120!', kind: 'big' })
    expect(resultLine({ bet: BET, payout: 250, total: 25_000, refunded: false }).text).toBe('You won 2.50!')
    expect(resultLine({ bet: BET, payout: 100_000, total: 1_000_000, refunded: false }).text).toBe('BIG WIN 1,000!')
    expect(resultLine({ bet: BET, payout: 0, total: 0, refunded: false })).toBeNull()
    expect(resultLine({ bet: BET, payout: 100, total: 0, refunded: true, events: [] }))
      .toEqual({ text: "This round couldn't be played. Your bet was returned.", kind: 'refund' })
  })
})

describe('streak and Feature Spin beat lengths', () => {
  it('streak follows the current soldier: kill sets it, takeover resets it, Feature Spin keeps the normal soldier\'s', () => {
    let s = initialState()
    expect(s.streak).toBe(0)
    s = apply(s, { e: 'summon', world: 'normal', soldier: sold(1), queued: false })
    s = apply(s, { e: 'kill', pay: 1_000, total: 1_000, streak: 3, mult: 125 })
    expect(s.streak).toBe(3)
    s = apply(s, { e: 'enterFeature', tier: 2 })
    expect(s.streak).toBe(0)
    s = apply(s, { e: 'summon', world: 'feature', soldier: sold(2), queued: false })
    s = apply(s, { e: 'summon', world: 'feature', soldier: sold(3), queued: true })
    s = apply(s, { e: 'kill', pay: 1_000, total: 2_000, streak: 2, mult: 110 })
    expect(s.streak).toBe(2)
    s = apply(s, { e: 'fall', soldier: 2 })
    s = apply(s, { e: 'takeover', soldier: 3 })
    expect(s.streak).toBe(0)
    s = apply(s, { e: 'exitFeature' })
    expect(s.streak).toBe(3)
    s = apply(s, { e: 'summon', world: 'normal', soldier: sold(9), queued: false })
    expect(s.streak).toBe(0)
  })
  it('enterFeature lasts 2000 / 2600 / 3200 ms for tiers 1 / 2 / 3', () => {
    expect([1, 2, 3].map((tier) => beatMs({ e: 'enterFeature', tier }))).toEqual([2000, 2600, 3200])
  })
})
