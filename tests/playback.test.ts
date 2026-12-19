import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { PAY_UNIT, RULES, seededDraw, stageMult } from '../server/legion-rules.ts'
import { playRound, type RoundEvent, type SoldierView } from '../server/engine.ts'
// @ts-expect-error plain JS module without types
import { annotate, playbackBeats, apply, BATTLE_BEATS, BEAT_MS, beatClock, beatMs, beatSpeed, beatWarps, BIG_TIERS, bigWinPlan, bigWinTier, bigWinUps, bigWinValue, DEFAULT_BEAT_MS, featureBannerMs, hasFrom, initialState, MAXWIN, maxWinBolts, maxWinValue, PACE, powerPlan, powerShown, powerStats, readBoard, tapsBattle, walkOf, realMs, rewardPlan, RESULT, resultCount, resultLine, spinStops, shownBalance, stateAt, summonMoments, tapMarks, timeline, TL, TRAIL, treasureShown, treasureSteps, giantTrail } from '../src/playback.js'
// @ts-expect-error plain JS module without types
import { S } from '../src/strings.js'
import { forced, openingDraw } from './draws.ts'

const round = (seed: number) => playRound(RULES, seededDraw(seed), { record: true, reelDraw: seededDraw(seed + 1000) })
const deepFreeze = <T>(o: T): T => { if (o && typeof o === 'object') { Object.values(o).forEach(deepFreeze); Object.freeze(o) } return o }
const sold = (id: number, hp = 100): SoldierView => ({ id, type: 0, level: 1, hp, atk: 10, hpMult: 100, atkMult: 100, strength: 100, revived: false })
const BET = 100

describe('the kill reward: the streak multiplies it, its chests play, then it goes to TOTAL', () => {
  const kill = { e: 'kill', pay: 12_500, total: 22_500, streak: 4, mult: 125 }
  const plain = { ...kill, pay: 10_000, total: 20_000, streak: 1, mult: 100 }
  const chests = (...kinds: string[]) => ({ chests: kinds, stage: null })
  const mon = (pay = 100) => ({ e: 'monster', tier: 1, config: 1, hp: 50, stage: 1, pay, protected: false })
  it('a ×1 kill keeps its timing; from ×1.1 the streak\'s rate flies in over 530–880 and the reward leaves at 1360', () => {
    expect(rewardPlan({ ...plain, ahead: chests() })).toEqual({ pop: [180, 530], token: null, toTotal: [930, 1380], chest: null })
    expect(rewardPlan({ ...kill, ahead: chests() })).toEqual({ pop: [180, 530], token: { pop: null, fly: [530, 880], swell: [880, 1060] }, toTotal: [1360, 1810], chest: null })
    expect(beatMs({ ...plain, ahead: chests() })).toBe(1380)
    expect(beatMs({ ...kill, ahead: chests() })).toBe(1810)
    // straight before the Giant TOTAL's bump is over first; a stage banner still has its 1900
    expect(beatMs({ ...plain, ahead: { ...chests(), boss: true } })).toBe(1630)
    expect(beatMs({ ...kill, ahead: { ...chests(), boss: true } })).toBe(2060)
    expect(beatMs({ ...kill, ahead: { chests: [], stage: 4 } })).toBe(1900)
  })
  it('a kill that drops a chest keeps its reward: the chest comes after the rate is up (and multiplied)', () => {
    expect(rewardPlan({ ...plain, ahead: chests('heal') })).toMatchObject({ toTotal: null, chest: { burst: 530, land: 830, end: 930 } })
    expect(rewardPlan({ ...kill, ahead: chests('gold') })).toMatchObject({ toTotal: null, chest: { burst: 880, land: 1180, end: 1280 } })
    expect(beatMs({ ...plain, ahead: chests('heal') })).toBe(930)
    expect(beatMs({ ...kill, ahead: chests('gold') })).toBe(1280)
  })
  it('only the last chest sends the reward to TOTAL, after its own effect; the gold\'s rate flies to the reward first', () => {
    const script = annotate([mon(), plain, { e: 'heal', amount: 20, soldierHp: 120 }, { e: 'gold', mult: 500, extra: 40_000, total: 60_000 }, { e: 'featureChest', world: 'normal' },
      { e: 'enterFeature', tier: 1 }])
    expect(script.slice(2, 5).map((b: any) => b.pays === true)).toEqual([false, false, true])
    expect(rewardPlan(script[2]).toTotal).toBeNull()
    expect(rewardPlan(script[3])).toMatchObject({ token: { pop: [800, 1000], fly: [1060, 1360], swell: [1360, 1540] }, toTotal: null }) // it drops itself first: + 500
    expect(rewardPlan(script[4]).toTotal).toEqual([1260, 1710])
    expect(script.slice(2, 5).map((b: any) => beatMs(b))).toEqual([700, 1740, 1710])
    const alone = annotate([mon(), plain, { e: 'gold', mult: 500, extra: 40_000, total: 60_000 }, mon()])[2]
    expect(rewardPlan(alone)).toMatchObject({ token: { pop: [300, 500], fly: [560, 860], swell: [860, 1040] }, toTotal: [1240, 1690] })
    expect(beatMs(alone)).toBe(1690)
    expect(beatMs(annotate([mon(), plain, { e: 'heal', amount: 20, soldierHp: 120 }, mon()])[2])).toBe(1010)
    // a chest straight before the Giant (its beat may be held for a choice): TOTAL's bump is over first
    const last = annotate([mon(), plain, { e: 'heal', amount: 20, soldierHp: 120 }, { e: 'boss', tier: 1, hp: 9, counter: 1 }])[2]
    expect(beatMs(last)).toBe(1260)
  })
  it('the state holds the reward over its chests, grows it by the gold, and lets it go with the last one', () => {
    const script = annotate([mon(), kill, { e: 'heal', amount: 20, soldierHp: 120 }, { e: 'gold', mult: 500, extra: 50_000, total: 72_500 }, mon()])
    const start = { ...initialState(), soldier: { ...sold(1), maxHp: 100 }, total: 10_000 }
    const states = [start]
    for (const ev of script) states.push(apply(states.at(-1)!, ev))
    const monster = states[1].monster
    expect(states[2]).toMatchObject({ total: 22_500, payIn: null, streak: 4, streakMult: 125, held: { from: 10_000, pay: 12_500, gold: 500, streak: 4, mult: 125, monster } })
    expect(states[3].held).toEqual(states[2].held)
    expect(states[3].payIn).toBeNull()
    expect(states[4]).toMatchObject({ total: 72_500, held: null, payIn: { from: 10_000, age: 0 } })
    expect(states[5].payIn).toBeNull()
  })
  it('every real round: each held reward is let go by the last chest, and TOTAL gets exactly kill pay + gold extra', () => {
    for (let seed = 1; seed <= 300; seed++) {
      let s = initialState()
      for (const b of playbackBeats(round(seed).events!)) {
        const was = s
        s = apply(s, b)
        if (b.pays) {
          expect(s.held).toBeNull()
          expect(s.total).toBe(was.held.from + was.held.pay + (b.extra ?? 0))
        }
        if (!['kill', 'heal', 'gold', 'featureChest'].includes(b.e)) expect(s.held, `${seed} ${b.e}`).toBeNull()
        const plan = rewardPlan(b)
        if (plan?.toTotal) expect(beatMs(b)).toBeGreaterThanOrEqual(plan.toTotal[1])
      }
    }
  })
  it('the streak\'s rate is kept by a paused and a revived soldier, and starts over with a new one', () => {
    const s = { ...initialState(), soldier: { ...sold(1), maxHp: 100 }, streak: 4, streakMult: 125 }
    const inside = apply(s, { e: 'enterFeature', tier: 1 })
    expect(inside).toMatchObject({ streak: 0, streakMult: 100 })
    expect(apply(inside, { e: 'exitFeature' })).toMatchObject({ streak: 4, streakMult: 125 })
    const back = apply(s, { e: 'revive', soldier: sold(1), hp: 50 })
    expect(apply({ ...back, streak: 2, streakMult: 100 }, { e: 'takeover', soldier: 1 })).toMatchObject({ streak: 4, streakMult: 125 })
    expect(apply(s, { e: 'summon', world: 'normal', soldier: sold(2), queued: false })).toMatchObject({ streak: 0, streakMult: 100 })
  })
})

describe('a Feature chest\'s or the War Horn\'s soldier is spun up on the reels (the owner, 2026-12-19)', () => {
  const bought = (seed: number) => playRound(RULES, seededDraw(seed), { record: true, reelDraw: seededDraw(seed + 1000), buy: 3 }).events!
  it('every purple chest in a Feature Spin and every War Horn: one spin that lands on the soldier who then joins; the round itself is untouched', () => {
    let chests = 0, horns = 0
    for (let seed = 1; seed <= 150; seed++) {
      const events = bought(seed)
      const beats = playbackBeats(events)
      beats.forEach((b: any, i: number) => {
        if (b.e === 'horn') horns++
        else if (b.e === 'featureChest' && b.world === 'feature') chests++
        else return
        const [spin, summon] = [beats[i + 1], beats[i + 2]]
        expect(spin).toMatchObject({ e: 'reels', world: 'feature', recruit: true, reinforcement: true })
        expect(summon).toMatchObject({ e: 'summon', queued: true, reinforcement: true })
        expect(readBoard(spin.cells)).toMatchObject({ win: summon.soldier.type, level: summon.soldier.level })
        expect(beats[i + 3].recruit).toBeUndefined() // no empty spin after it
      })
      // taking the cosmetic spins out leaves annotate's own beats
      expect(beats.filter((b: any) => !b.recruit && b.e !== 'empower').map((b: any) => b.e)).toEqual(annotate(events).map((b: any) => b.e))
    }
    expect(chests).toBeGreaterThan(20)
    expect(horns).toBeGreaterThan(0)
  })
  it('its spin is the battle\'s: it follows the speed button, the opening soldiers\' spins do not', () => {
    expect(beatSpeed({ e: 'reels', world: 'feature', recruit: true, reinforcement: true, cells: [] }, 4)).toBe(4)
    expect(beatSpeed({ e: 'reels', world: 'feature', recruit: true, cells: [] }, 4)).toBe(1)
  })
})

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
    expect(resultLine({ ...buy, payout: 51_300, total: 99 * PAY_UNIT }).kind).toBe('big') // a big win from 10× (decision 18)
    expect(resultLine({ ...buy, payout: 51_300, total: 9 * PAY_UNIT }).kind).toBe('win')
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

describe('PACE: beat ms are real ms at 1× (the owner\'s timing document, 2026-12-19)', () => {
  it('realMs: beat ms × PACE / speed; the document\'s ms', () => {
    expect(PACE).toBe(1)
    expect(realMs(1000, 1)).toBe(1000)
    expect(realMs(1000, 2)).toBe(500)
    expect(realMs(1000, 4)).toBe(250)
    expect(realMs(1000)).toBe(1000)
    expect(realMs(0, 4)).toBe(0)
    expect(beatMs({ e: 'kill' })).toBe(1380) // beat ms: the popup's hold
  })
})

describe('timeline', () => {
  it('scales the battle beats by speed (real ms: realMs at beatSpeed) and never goes backwards', () => {
    const ev = round(5).events!
    const t = timeline(ev, 2)
    expect(t).toHaveLength(ev.length)
    t.forEach((b: { i: number; at: number; ms: number }, k: number) => {
      expect(b.i).toBe(k)
      expect(b.ms).toBe(realMs(beatMs(ev[k]), beatSpeed(ev[k], 2)))
      if (k > 0) expect(b.at).toBeGreaterThanOrEqual(t[k - 1].at)
    })
    expect(timeline([], 1)).toEqual([])
  })
  it('gives inherited names and unknown events the default length at 1×, never NaN', () => {
    const t = timeline([{ e: 'toString' }, { e: 'constructor' }, { e: 'mystery' }, { e: '__proto__' }, { e: 'kill' }], 2)
    const d = realMs(DEFAULT_BEAT_MS, 1) // an unknown beat is not the battle's: always 1×
    expect(t.map((b: { ms: number }) => b.ms)).toEqual([d, d, d, d, realMs(BEAT_MS.kill, 2)])
    expect(DEFAULT_BEAT_MS).toBe(400)
    expect(beatMs({ e: 'toString' })).toBe(400)
    expect(beatMs({ e: 'hit' })).toBe(BEAT_MS.hit)
    expect(beatMs(undefined)).toBe(400)
  })
  it('ends a round that won nothing at once (a 0 ms end beat); a paying or capped end still holds', () => {
    expect(beatMs({ e: 'end', total: 0, capped: false })).toBe(0)
    expect(timeline([{ e: 'reels' }, { e: 'end', total: 0 }], 1).map((b: { ms: number }) => b.ms)).toEqual([realMs(BEAT_MS.reels, 1), 0])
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

describe('beatSpeed: the speed button speeds up only the battle (Task 4b, the owner 2026-12-17)', () => {
  /** A V7.2 Feature Spin round (tier 3, from the opening) with a Reinforcement: a purple chest's or the War Horn's. */
  const reinforced = () => {
    for (let seed = 1; ; seed++) {
      const ev = playRound(RULES, forced({ opening: [openingDraw(RULES, { kind: 'feature', tier: 3 })] }, seededDraw(seed)), { record: true, reelDraw: seededDraw(seed + 1) }).events!
      if (ev.some((e: any, k: number) => (e.e === 'horn' || (e.e === 'featureChest' && e.world === 'feature')) && ev[k + 1]?.e === 'summon')) return ev
    }
  }
  it('the battle beats follow the speed; reels, summons, legion, the Feature screens, the end and unknown beats play at 1×', () => {
    expect([...BATTLE_BEATS].sort()).toEqual(['boss', 'bossCounter', 'bossFall', 'bossHit', 'counter', 'fall', 'featureChest', 'gold', 'heal', 'hit',
      'horn', 'kill', 'monster', 'revive', 'takeover'])
    for (const e of BATTLE_BEATS) for (const speed of [1, 2, 4]) expect(beatSpeed({ e }, speed)).toBe(speed)
    expect(beatSpeed({ e: 'hit' }, 4)).toBe(4)
    expect(beatSpeed({ e: 'reels' }, 4)).toBe(1)
    expect(beatSpeed({ e: 'reels', world: 'feature', recruit: true, cells: [] }, 4)).toBe(1)
    expect(beatSpeed({ e: 'end', big: { from: 0, to: 381.62 } }, 4)).toBe(1)
    for (const e of ['summon', 'legion', 'enterFeature', 'exitFeature', 'end', 'mystery', 'toString', '__proto__']) expect(beatSpeed({ e }, 4)).toBe(1)
    expect(beatSpeed(undefined, 4)).toBe(1)
    expect(beatSpeed(null, 2)).toBe(1)
  })
  it('a Reinforcement\'s summon (a Feature Spin summon after the opening legion) follows the speed; an opening summon plays at 1×', () => {
    const ev = reinforced()
    const beats = playbackBeats(ev)
    const count = beats.find((b: any) => b.e === 'legion').count
    const feature = beats.filter((b: any) => b.e === 'summon' && b.world === 'feature')
    expect(feature.length).toBeGreaterThan(count)
    feature.forEach((b: any, k: number) => {
      expect(b.reinforcement === true).toBe(k >= count)
      expect(beatSpeed(b, 4)).toBe(k >= count ? 4 : 1)
    })
    // a Reinforcement follows the War Horn or a purple chest, and its spin
    beats.forEach((b: any, k: number) => {
      if (b.reinforcement && b.e === 'summon') {
        expect(beats[k - 1]).toMatchObject({ e: 'reels', reinforcement: true })
        expect(['horn', 'featureChest']).toContain(beats[k - 2].e)
      }
    })
    // the normal world's opening summon: 1×
    const normal = playbackBeats(round(5).events!).find((b: any) => b.e === 'summon')
    if (normal) expect(beatSpeed(normal, 4)).toBe(1)
    expect(beatSpeed({ e: 'summon', world: 'feature', soldier: sold(1), queued: true }, 4)).toBe(1) // not annotated: not a Reinforcement
    // annotating twice changes nothing; the mark is the annotation's own
    const a = annotate(ev)
    expect(annotate(a)).toEqual(a)
    expect(annotate(a.map((e: any) => (e.e === 'summon' ? { ...e, reinforcement: true } : e)))).toEqual(a)
  })
  it('timeline at 4×: each battle beat is realMs(beatMs, 4), every other beat realMs(beatMs, 1)', () => {
    const fight = () => { for (let seed = 1; ; seed++) { const ev = round(seed).events!; if (ev.some((e: any) => e.e === 'hit')) return ev } }
    for (const ev of [fight(), reinforced()]) {
      const beats = playbackBeats(ev)
      const t = timeline(beats, 4)
      expect(t.some((b: any) => b.ms > 0 && BATTLE_BEATS.has(beats[b.i].e))).toBe(true)
      t.forEach((b: { i: number; ms: number }) => {
        const battle = BATTLE_BEATS.has(beats[b.i].e) || beats[b.i].reinforcement === true
        expect(b.ms).toBe(realMs(beatMs(beats[b.i]), battle ? 4 : 1))
      })
    }
  })
  it('the big win at 4× counts in full: its length and tap marks are the 1× ones', () => {
    const [a] = annotate([{ e: 'end', total: 381.62 * PAY_UNIT, normal: 0, feature: 0, capped: false, spent: PAY_UNIT }])
    expect(beatMs(a, 4)).toBe(beatMs(a, 1))
    expect(tapMarks(a, 4)).toEqual(tapMarks(a, 1))
    expect(tapMarks(a, 4)).toHaveLength(2)
    expect(timeline([a], 4)).toEqual(timeline([a], 1))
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
    expect(resultLine({ bet: BET, payout: 12_000, total: 1_200_000, refunded: false })).toEqual({ text: 'MEGA WIN 120.00×!', kind: 'big' })
    expect(resultLine({ bet: BET, payout: 250, total: 25_000, refunded: false }).text).toBe('You won 2.50!')
    expect(resultLine({ bet: BET, payout: 100_000, total: 1_000_000, refunded: false }).text).toBe('MEGA WIN 100.00×!')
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
  it('enterFeature lasts 2000 / 2150 / 2300 ms (150 more a lamp) for tiers 1 / 2 / 3', () => {
    expect([1, 2, 3].map((tier) => beatMs({ e: 'enterFeature', tier }))).toEqual([2000, 2150, 2300])
  })
})

describe('V7.2 events', () => {
  const rv = (id: number, hp: number, atk: number): SoldierView => ({ ...sold(id, hp), atk, revived: true })
  const enter: RoundEvent[] = [
    { e: 'summon', world: 'normal', soldier: sold(1), queued: false },
    { e: 'kill', pay: 1_000, total: 1_000, streak: 4, mult: 100 },
    { e: 'featureChest', world: 'normal' },
    { e: 'enterFeature', tier: 2 },
    { e: 'legion', tier: 2, count: 3, strength: 87 },
  ]
  const feat = (s: any, ev: any[]) => ev.reduce((a, e) => apply(a, e), s)
  const base = () => feat(initialState(), enter)
  it('starts with no Lord, no legion and no coffins', () => {
    expect(initialState()).toMatchObject({ boss: null, legion: null, coffins: 0 })
  })
  it('legion sets the closed coffins; each Feature Spin summon opens one', () => {
    let s = base()
    expect(s).toMatchObject({ legion: { count: 3, strength: 87 }, coffins: 3 })
    s = apply(s, { e: 'summon', world: 'feature', soldier: sold(2), queued: false })
    expect(s.coffins).toBe(2)
    s = apply(s, { e: 'summon', world: 'feature', soldier: sold(3), queued: true })
    s = apply(s, { e: 'summon', world: 'feature', soldier: sold(4), queued: true })
    expect(s.coffins).toBe(0)
    s = apply(s, { e: 'summon', world: 'feature', soldier: sold(5), queued: true })
    expect(s.coffins).toBe(0)
    expect(apply(initialState(), { e: 'summon', world: 'normal', soldier: sold(1), queued: false }).coffins).toBe(0)
  })
  it('boss puts the Undead Lord on the lane with full HP and no monster; bossHit lowers it; bossCounter the soldier', () => {
    let s = feat(base(), [
      { e: 'summon', world: 'feature', soldier: sold(2, 90), queued: false },
      { e: 'monster', world: 'feature', stage: 1, tier: 1, config: 0, hp: 80, pay: 700, protected: false },
      { e: 'boss', tier: 2, hp: 26_090, counter: 500 },
    ])
    expect(s.boss).toEqual({ hp: 26_090, maxHp: 26_090, counter: 500 })
    expect(s.monster).toBeNull()
    s = apply(s, { e: 'bossHit', dmg: 3_000, crit: true, bossHp: 23_090 })
    expect(s.boss).toEqual({ hp: 23_090, maxHp: 26_090, counter: 500 })
    s = apply(s, { e: 'bossCounter', dmg: 500, soldierHp: 40 })
    expect(s.soldier.hp).toBe(40)
    expect(s.boss.hp).toBe(23_090)
    s = apply(s, { e: 'horn' })
    expect(s.boss.hp).toBe(23_090)
  })
  it('revive puts the soldier back at the end of the queue, same id, with its new HP and attack', () => {
    let s = feat(base(), [
      { e: 'summon', world: 'feature', soldier: sold(2), queued: false },
      { e: 'summon', world: 'feature', soldier: sold(3), queued: true },
      { e: 'fall', soldier: 2 },
      { e: 'revive', soldier: rv(2, 70, 25) },
    ])
    expect(s.soldier).toBeNull()
    expect(s.queue.map((x: any) => x.id)).toEqual([3, 2])
    expect(s.queue[1]).toMatchObject({ id: 2, hp: 70, atk: 25, revived: true })
    s = apply(s, { e: 'takeover', soldier: 3 })
    expect(s.queue.map((x: any) => x.id)).toEqual([2])
  })
  it('a revived soldier keeps its kill streak through the takeover; a fresh one starts at 0', () => {
    let s = feat(base(), [
      { e: 'summon', world: 'feature', soldier: sold(2), queued: false },
      { e: 'summon', world: 'feature', soldier: sold(3), queued: true },
      { e: 'kill', pay: 100, total: 2_000, streak: 5, mult: 100 },
      { e: 'fall', soldier: 2 },
      { e: 'revive', soldier: rv(2, 70, 25) },
      { e: 'takeover', soldier: 3 },
    ])
    expect(s.streak).toBe(0)
    s = feat(s, [{ e: 'fall', soldier: 3 }, { e: 'takeover', soldier: 2 }])
    expect(s.streak).toBe(5)
    expect(s.soldier).toMatchObject({ id: 2, hp: 70, revived: true })
    expect('keptStreak' in s.soldier).toBe(false)
  })
  it('bossFall sets the total', () => {
    const s = feat(base(), [
      { e: 'boss', tier: 2, hp: 100, counter: 5 },
      { e: 'bossFall', prize: 110_100, treasure: 200, pay: 220_200, total: 230_000 },
    ])
    expect(s.total).toBe(230_000)
  })
  it('exitFeature clears the Lord, the legion and the coffins and restores the paused normal world', () => {
    const s = feat(base(), [
      { e: 'summon', world: 'feature', soldier: sold(2), queued: false },
      { e: 'boss', tier: 2, hp: 100, counter: 5 },
      { e: 'exitFeature', cleared: false, kills: 3, quota: 25, bossHp: 100, bossMaxHp: 100 },
    ])
    expect(s).toMatchObject({ boss: null, legion: null, coffins: 0, world: 'normal', streak: 4 })
    expect(s.soldier.id).toBe(1)
    const open = feat(initialState(), [{ e: 'enterFeature', tier: 1 }, { e: 'legion', tier: 1, count: 1, strength: 163 }, { e: 'exitFeature' }])
    expect(open).toMatchObject({ boss: null, legion: null, coffins: 0 })
  })
  it('the V6.1 fixture still folds: its end state has the stored total and no Lord', () => {
    const fx = JSON.parse(readFileSync(new URL('./fixtures/v61-feature-round.json', import.meta.url), 'utf8'))
    const s = stateAt(fx.events, fx.events.length - 1)
    expect(s.total).toBe(fx.total)
    expect(s.boss).toBeNull()
    expect(s.legion).toBeNull()
  })
  it('every new event has its beat length', () => {
    expect(BEAT_MS).toMatchObject({ legion: 1400, boss: 3100, horn: 1100, bossHit: 300, bossCounter: 300, revive: 1300, bossFall: 2600 })
    for (const e of ['legion', 'boss', 'horn', 'bossHit', 'bossCounter', 'revive', 'bossFall']) expect(beatMs({ e })).toBe(BEAT_MS[e])
  })
  it('an exitFeature lasts its Feature result once annotated (6200 failed, 8350 cleared, with no big win); un-annotated or V6.1, 1400', () => {
    const failed = { e: 'exitFeature', cleared: false, kills: 12, quota: 35, bossHp: null, bossMaxHp: null }
    expect(beatMs(failed)).toBe(1400) // no failure banner to hold any more: the result screen has its length
    expect(beatMs(annotate([failed])[0])).toBe(6200)
    expect(beatMs({ e: 'exitFeature', cleared: true, kills: 35, quota: 35, bossHp: 0, bossMaxHp: 26_090 })).toBe(1400)
    expect(beatMs(annotate([{ e: 'exitFeature', cleared: true, kills: 35, quota: 35, bossHp: 0, bossMaxHp: 26_090 }])[0])).toBe(8350)
    expect(beatMs({ e: 'exitFeature' })).toBe(1400)
    expect(BEAT_MS.exitFeature).toBe(1400)
  })
  it('real rounds with a Boss fight fold to their total', () => {
    let seen = 0
    for (let seed = 1; seed <= 3000; seed++) {
      const r = round(seed)
      const ev = r.events!
      if (!ev.some((x) => x.e === 'boss')) continue
      seen++
      const s = stateAt(ev, ev.length - 1)
      expect(s.total).toBe(r.total)
      if (ev.some((x) => x.e === 'exitFeature')) expect(s.boss).toBeNull()
    }
    expect(seen).toBeGreaterThan(0)
  })
})

describe('pace, look-ahead and the state that outlives a beat', () => {
  const summon = { e: 'summon', world: 'normal', soldier: sold(1), queued: false }
  const monster = (stage: number) => ({ e: 'monster', world: 'normal', stage, tier: 1, config: 0, hp: 50, pay: 1_000, protected: false })
  const hitKill = { e: 'hit', dmg: 50, crit: false, monsterHp: 0 }
  const kill = { e: 'kill', pay: 1_000, total: 1_000, streak: 1, mult: 100 }
  const heal = { e: 'heal', amount: 20, soldierHp: 120 }
  const gold = { e: 'gold', mult: 300, extra: 2_000, total: 3_000 }
  const featureChest = { e: 'featureChest', world: 'normal' }
  const enterFeature = { e: 'enterFeature', tier: 1 }

  it('beat lengths: the compressed table', () => {
    expect(BEAT_MS).toMatchObject({ monster: 550, hit: 300, counter: 300, kill: 1380, heal: 700, gold: 800, featureChest: 900,
      fall: 1100, bossHit: 300, bossCounter: 300 })
    expect(beatMs({ e: 'hit', dmg: 9, crit: false, monsterHp: 0 })).toBe(260)
    expect(beatMs({ e: 'hit', dmg: 9, crit: true, monsterHp: 0 })).toBe(280)
    expect(beatMs({ e: 'bossHit', dmg: 9, crit: true, bossHp: 5 })).toBe(320) // 300 + bossCritStop 60 − stop 40
    const kill = { e: 'kill', pay: 100, total: 100, streak: 1, mult: 100 }
    expect(beatMs({ ...kill, ahead: { chests: ['heal'], stage: null } })).toBe(930)
    expect(beatMs({ ...kill, ahead: { chests: [], stage: 4 } })).toBe(1900)
    expect(beatMs({ ...kill, ahead: { chests: ['gold'], stage: 4 } })).toBe(1900)
    expect(beatMs({ e: 'gold', mult: 300, extra: 1, total: 1, dropped: true })).toBe(1240) // its rate reaches the reward and holds
    expect(beatMs({ e: 'gold', mult: 300, extra: 1, total: 1, dropped: false })).toBe(1740)
  })
  it('un-annotated beats: a kill is 1380, a chest drops itself, a hit with no monsterHp is a plain hit', () => {
    expect(beatMs({ e: 'kill', pay: 100, total: 100, streak: 1, mult: 100 })).toBe(1380)
    expect(beatMs({ e: 'heal', amount: 1, soldierHp: 2 })).toBe(1200)
    expect(beatMs({ e: 'featureChest', world: 'normal' })).toBe(1400)
    expect(beatMs({ e: 'hit' })).toBe(BEAT_MS.hit)
  })
  it('pace: the 90th percentile of seeds 1–2000 at 1× is at most 21 s (real ms, the beats the player plays)', () => {
    const ms: number[] = []
    for (let seed = 1; seed <= 2000; seed++) {
      const ev = playRound(RULES, seededDraw(seed), { record: true, reelDraw: seededDraw(seed + 1000) }).events!
      const t = timeline(playbackBeats(ev), 1)
      ms.push(t.length ? t.at(-1)!.at + t.at(-1)!.ms : 0)
    }
    ms.sort((a, b) => a - b)
    expect(ms[Math.floor(0.9 * 1999)]).toBeLessThanOrEqual(21_000)
  }, 60_000)
  it('annotate: a kill knows its chests in order and a stage rise; the first chest is marked dropped; idempotent; no mutation', () => {
    const ev = deepFreeze([summon, monster(1), hitKill, kill, heal, gold, monster(2)])
    const a = annotate(ev)
    // gold: the chest's multiplier, for the popup's chip; stageInfo: what the stage banner says (Part 3 Task 6)
    expect(a[3].ahead).toEqual({ chests: ['heal', 'gold'], stage: 2, stageInfo: { stage: 2, tier: 2 }, gold: 300 })
    expect([a[4].dropped, a[5].dropped]).toEqual([true, false])
    expect(annotate(a)).toEqual(a)
    expect(a[0]).toBe(ev[0])
    expect(annotate([summon, monster(1), hitKill, kill, featureChest, enterFeature])[3].ahead).toEqual({ chests: ['feature'], stage: null })
    expect(annotate([summon, monster(2), hitKill, kill, monster(2)])[3].ahead).toEqual({ chests: [], stage: null })
  })
  it('annotate (R8): a kill straight before the Lord gets ahead.boss and lasts 1630 ms, so its pay is in before the held boss beat', () => {
    const boss = { e: 'boss', tier: 1, hp: 4_320, counter: 300 }
    const ev = deepFreeze([summon, monster(1), hitKill, kill, boss])
    const a = annotate(ev)
    expect(a[3].ahead).toEqual({ chests: [], stage: null, boss: true })
    expect(annotate(a)).toEqual(a)
    expect(beatMs(a[3])).toBe(1630)
    expect(stateAt(a, 3).payIn).toBeNull()
    // a chest between them: the kill is not the one before the Lord
    expect(annotate([summon, monster(1), hitKill, kill, heal, boss])[3].ahead).toEqual({ chests: ['heal'], stage: null })
  })
  it('annotate (Task 6): a stage kill\'s stageInfo: stages 2–5 name the tier they add, from stage 6 the rules\' multiplier', () => {
    const rise = (stage: number, rules?: any) => annotate([summon, monster(stage - 1), hitKill, kill, monster(stage)], rules)[3].ahead.stageInfo
    for (const stage of [2, 3, 4, 5]) expect(rise(stage)).toEqual({ stage, tier: stage })
    expect(rise(6)).toEqual({ stage: 6, mult: stageMult(RULES, 6) / 100 })
    expect(rise(7)).toEqual({ stage: 7, mult: 1.69 }) // growth 130: 1.3² = 1.69
    expect(rise(7, { ...RULES, growth: 120 })).toEqual({ stage: 7, mult: 1.44 })
    expect(rise(7, null)).toEqual({ stage: 7, mult: 1.69 }) // null: the default rules
    // no stage rise: no stageInfo
    expect(annotate([summon, monster(2), hitKill, kill, monster(2)])[3].ahead).not.toHaveProperty('stageInfo')
    // rules with no usable growth never throw: no multiplier to quote, no stageInfo
    expect(() => rise(7, { ...RULES, growth: undefined })).not.toThrow()
    expect(rise(7, { ...RULES, growth: undefined })).toBeUndefined()
    // growth 100: the monsters don't grow, so no banner says they do (stages 2–5 still name their tier)
    expect(rise(7, { ...RULES, growth: 100 })).toBeUndefined()
    expect(rise(3, { ...RULES, growth: 100 })).toEqual({ stage: 3, tier: 3 })
    // idempotent, and a stale stageInfo is replaced
    const a = annotate([summon, monster(6), hitKill, kill, monster(7)])
    expect(annotate(a)).toEqual(a)
    expect(annotate(a, { ...RULES, growth: 120 })[3].ahead.stageInfo).toEqual({ stage: 7, mult: 1.44 })
  })
  it('annotate (Task 6): the boss beat\'s banner quotes its tier\'s Clear Prize and the highest Treasure, from the round\'s rules', () => {
    const boss = (tier?: number) => ({ e: 'boss', ...(tier ? { tier } : {}), hp: 4_320, counter: 300 })
    const at = (ev: any[], rules?: any) => annotate(ev, rules).find((x: any) => x.e === 'boss')
    expect(at([summon, monster(1), hitKill, kill, boss(3)]).banner).toEqual({ reward: 1_101, treasureMax: 5 })
    expect(at([summon, monster(1), hitKill, kill, boss(1)]).banner).toEqual({ reward: RULES.boss.prize[0] / 100, treasureMax: 5 })
    // a boss beat with no tier takes the Feature Spin's
    expect(at([{ e: 'enterFeature', tier: 2 }, boss()])).toMatchObject({ tier: 2, banner: { reward: RULES.boss.prize[1] / 100, treasureMax: 5 } })
    // other rules: their prize and their Treasure (a value with no weight is never paid, so never quoted)
    const rules = { ...RULES, boss: { ...RULES.boss, prize: [10_000, 20_050, 30_000],
      treasure: [{ value: 100, weight: 500_000 }, { value: 250, weight: 500_000 }, { value: 800, weight: 0 }] } }
    expect(at([boss(2)], rules).banner).toEqual({ reward: 200.5, treasureMax: 2.5 })
    // idempotent; a stale banner is replaced; the input is not changed
    const ev = deepFreeze([summon, monster(1), hitKill, kill, boss(3)])
    const a = annotate(ev)
    expect(annotate(a)).toEqual(a)
    expect(at(a, rules).banner).toEqual({ reward: 300, treasureMax: 2.5 })
    expect(ev[4]).not.toHaveProperty('banner')
    // no tier to read, or no prize for it: no banner, and no throw
    expect(at([boss()])).not.toHaveProperty('banner')
    expect(at([boss(3)], { ...RULES, boss: { ...RULES.boss, prize: [] } })).not.toHaveProperty('banner')
  })
  it('the banners\' timing (Task 6): a stage\'s from 300 to its kill\'s end (1900), the boss\'s over 0–1900 of its 3100 ms; beats no longer', () => {
    expect(TL.kill.stage).toEqual([300, 1900])
    expect(TL.banner).toEqual({ sweep: 300, boss: [0, 1900], shake: 600 })
    expect(beatMs({ ...kill, ahead: { chests: [], stage: 4, stageInfo: { stage: 4, tier: 4 } } })).toBe(TL.kill.stage[1])
    expect(beatMs({ e: 'boss', tier: 3, hp: 1, counter: 1, banner: { reward: 1_101, treasureMax: 5 } })).toBe(3100)
  })
  it('annotate (R9): the chests between a stage kill and its monster carry the stage ahead; idempotent; no mutation', () => {
    const ev = deepFreeze([summon, monster(1), hitKill, kill, heal, gold, monster(2), hitKill, kill, heal, monster(2)])
    const a = annotate(ev)
    expect([a[4].stageAhead, a[5].stageAhead]).toEqual([2, 2])
    expect(a[9].stageAhead).toBeUndefined()
    expect(annotate(a)).toEqual(a)
    expect(ev[4]).not.toHaveProperty('stageAhead')
  })
  it('beatClock: a crit freezes 120–180; reduced motion runs straight through; contact is at 120 either way', () => {
    const crit = { e: 'hit', dmg: 50, crit: true, monsterHp: 0 }
    // ms / beatMs round trips are not exact in floating point: sample inside a segment, or use toBeCloseTo
    const c = beatClock(crit, 150 / 280, false)
    expect(c.ms).toBeCloseTo(150); expect(c.anim).toBe(120)
    expect(beatClock(crit, 240 / 280, false).anim).toBeCloseTo(180)
    expect(beatClock(crit, 150 / 280, true).anim).toBeCloseTo(150)
    for (const reduced of [false, true]) expect(beatClock(crit, 120 / 280, reduced).anim).toBeCloseTo(120)
    expect(beatClock({ e: 'fall', soldier: 1 }, 200 / 1100, false).anim).toBeCloseTo(100)
  })
  it('the Lord\'s trail: set at bossHit, aged by later beats, merged by a second hit, aged by a counter', () => {
    let s = { ...initialState(), soldier: sold(1), boss: { hp: 26_090, maxHp: 26_090, counter: 600 } }
    s = apply(s, { e: 'bossHit', dmg: 1_000, crit: false, bossHp: 25_090 })
    expect(s.bossTrail).toEqual({ from: 26_090, age: 180 })
    const top = giantTrail(26_090, 25_090, 180 + 120)
    expect(apply(s, { e: 'bossHit', dmg: 1_000, crit: false, bossHp: 24_090 }).bossTrail).toEqual({ from: top, age: 180 })
    expect(apply(s, { e: 'bossCounter', dmg: 600, soldierHp: 10 }).bossTrail).toEqual({ from: 26_090, age: 480 })
    for (const e of [{ e: 'boss', tier: 1, hp: 4_320, counter: 300 }, { e: 'exitFeature' }]) expect(apply(s, e).bossTrail).toBeNull()
  })
  it('the Armored Giant (Task 5): a 60 ms crit stop (320 ms beat), and its ghost holds 400 ms then drains over 500 ms with ease-in', () => {
    expect(TRAIL.boss).toEqual({ hold: 400, drain: 500 })
    expect(TL.hit.bossCritStop).toBe(60)
    expect(TL.hit.critStop).toBe(60)
    const crit = { e: 'bossHit', dmg: 360, crit: true, bossHp: 24_469 }
    expect(beatMs(crit)).toBe(320)
    expect(beatMs({ ...crit, crit: false })).toBe(300)
    expect(beatWarps(crit)).toEqual([{ at: 120, len: 60, rate: 0 }])
    expect(beatWarps({ e: 'hit', dmg: 50, crit: true, monsterHp: 0 })).toEqual([{ at: 120, len: 60, rate: 0 }])
    expect(beatClock(crit, 150 / 320, false).anim).toBe(120) // frozen at contact for 60 ms
    expect(beatClock(crit, 200 / 320, false).anim).toBeCloseTo(140)
    // the ghost: 1,000 HP lost
    expect(giantTrail(2_000, 1_000, 0)).toBe(2_000)
    expect(giantTrail(2_000, 1_000, 400)).toBe(2_000)
    expect(giantTrail(2_000, 1_000, 650)).toBeCloseTo(2_000 - 1_000 * 0.25) // ease-in: u² at u = 0.5
    expect(giantTrail(2_000, 1_000, 525)).toBeCloseTo(2_000 - 1_000 * 0.0625)
    expect(giantTrail(2_000, 1_000, 900)).toBe(1_000)
    // carried into the next beat while it drains: gone 900 ms after contact
    let s = { ...initialState(), soldier: sold(1), boss: { hp: 26_090, maxHp: 26_090, counter: 600 } }
    s = apply(s, crit)
    expect(s.bossTrail).toEqual({ from: 26_090, age: 200 })
    const counter = { e: 'bossCounter', dmg: 600, soldierHp: 10 }
    expect(apply(apply(s, counter), counter).bossTrail).toEqual({ from: 26_090, age: 800 })
    expect(apply(apply(apply(s, counter), counter), counter).bossTrail).toBeNull()
  })
  it('marks: a damage number outlives its short beat: 900 ms from contact (a crit 1100), replaced by the next, gone with the fighter it is over', () => {
    expect(TL.marks).toEqual({ dmg: 900, crit: 1100 })
    let s: any = { ...initialState(), soldier: { ...sold(1), maxHp: 100 }, monster: { tier: 1, config: 0, hp: 50, maxHp: 50, pay: 1 } }
    expect(s.marks).toEqual({ foe: null, sol: null })
    s = apply(s, { e: 'hit', dmg: 10, crit: false, monsterHp: 40 })
    expect(s.marks).toEqual({ foe: { dmg: 10, crit: false, age: 180 }, sol: null })
    s = apply(s, { e: 'counter', dmg: 40, soldierHp: 60 })
    expect(s.marks).toEqual({ foe: { dmg: 10, crit: false, age: 480 }, sol: { dmg: 40, crit: false, age: 180 } })
    const again = apply(s, { e: 'hit', dmg: 11, crit: false, monsterHp: 29 })
    expect(again.marks).toEqual({ foe: { dmg: 11, crit: false, age: 180 }, sol: { dmg: 40, crit: false, age: 480 } })
    expect(apply(s, { e: 'hit', dmg: 40, crit: true, monsterHp: 0 }).marks.foe).toBeNull() // the kill beat carries it (struck)
    expect(apply(s, { e: 'fall', soldier: 1 }).marks).toEqual({ foe: null, sol: null }) // 480 + 1100 > 900
    expect(apply(s, { e: 'takeover', soldier: 1 }).marks.foe).toBeNull()
    expect(apply(s, { e: 'end', total: 0 }).marks).toEqual({ foe: null, sol: null })
  })
  it('annotate (Task 5): the boss beat carries the Giant\'s tier for its bar\'s title, the Feature Spin\'s when the event has none', () => {
    const boss = { e: 'boss', tier: 2, hp: 9_890, counter: 450 }
    const ev = deepFreeze([{ e: 'enterFeature', tier: 2 }, boss])
    const banner = (tier: number) => ({ reward: RULES.boss.prize[tier - 1] / 100, treasureMax: 5 }) // Task 6: its banner
    expect(annotate(ev)[1]).toEqual({ ...boss, banner: banner(2) }) // it has one: kept
    const { tier: _, ...bare } = boss
    const a = annotate(deepFreeze([{ e: 'enterFeature', tier: 3 }, bare]))
    expect(a[1]).toEqual({ ...bare, tier: 3, banner: banner(3) })
    expect(annotate(a)).toEqual(a)
  })
  it('payIn: a landed reward ages with the next beats, gone once TOTAL\'s bump (300) is over', () => {
    let s = apply({ ...initialState(), total: 1_000 }, { e: 'kill', pay: 500, total: 1_500, streak: 1, mult: 100 })
    expect(s.payIn).toEqual({ from: 1_000, age: 0 })
    expect(s.total).toBe(1_500)
    expect(apply(s, monster(1)).payIn).toBeNull()
    // a stage rise's kill (1900) has it landed at 1380: the bump is over in its own beat
    s = apply({ ...initialState(), total: 1_000 }, { e: 'kill', pay: 500, total: 1_500, streak: 1, mult: 100, ahead: { chests: [], stage: 2 } })
    expect(s.payIn).toBeNull()
  })
  it('soldier.maxHp: its HP when it enters, raised by a heal past it, kept by a counter', () => {
    let s = apply(initialState(), { e: 'summon', world: 'normal', soldier: sold(1, 180), queued: false })
    expect(s.soldier.maxHp).toBe(180)
    s = apply(s, { e: 'counter', dmg: 50, soldierHp: 130 }); expect(s.soldier.maxHp).toBe(180)
    s = apply(s, { e: 'heal', amount: 400, soldierHp: 530 }); expect(s.soldier.maxHp).toBe(530)
    expect(s.soldier.initialHp).toBe(180)
  })
  it('monster keeps its config; a killing hit leaves { dmg, crit, from } on it for the kill beat', () => {
    let s = apply(initialState(), { e: 'monster', world: 'normal', stage: 1, tier: 2, config: 7, hp: 50, pay: 1_000, protected: false })
    expect(s.monster.config).toBe(7)
    expect(apply(s, { e: 'hit', dmg: 20, crit: false, monsterHp: 30 }).monster.struck).toBeUndefined()
    expect(apply(s, { e: 'hit', dmg: 50, crit: true, monsterHp: 0 }).monster.struck).toEqual({ dmg: 50, crit: true, from: 50 })
  })
})

describe('tools/force-round.mjs strings', () => {
  it('a recorded Boss round replays through the page forcedDraw, with its bossFall', async () => {
    // @ts-expect-error plain JS module without types
    const { recordRound, replay } = await import('../tools/force-round.mjs')
    const { events, force } = recordRound(16408)
    expect(events.some((e: RoundEvent) => e.e === 'bossFall')).toBe(true)
    expect(replay(force)).toEqual(events)
  })
})

describe('reading the board and the spin and summon beats', () => {
  it('readBoard: a soldier win counts its line first, then the other copies row-major', () => {
    const r = readBoard([0, 1, 0, 1, 0, 2, 0, 4, 5])
    expect(r).toMatchObject({ win: 0, level: 1, order: [2, 4, 6, 0], nudge: { dir: 'down', col: [2, 5, 4] } })
  })
  it('readBoard: a stored board with no line still counts every copy, with no nudge', () => {
    expect(readBoard([0, 0, 1, 1, 4, 0, 0, 2, 2])).toMatchObject({ win: 0, level: 1, order: [0, 1, 5, 6], nudge: null })
  })
  it('readBoard: a column line gives no nudge', () => {
    expect(readBoard([0, 1, 2, 0, 4, 5, 0, 1, 2]).nudge).toBeNull()
  })
  it('readBoard: the nudge column breaks every row and diagonal line', () => {
    expect(readBoard([1, 1, 1, 0, 4, 5, 2, 0, 4]).nudge).toEqual({ dir: 'down', col: [5, 4, 5] })
  })
  it('readBoard: the nudge slides up when sliding down would leave a line', () => {
    // [0,0,0, 1,2,0, 1,2,3]: row 0 is the line; no skulls, so x = 4. Down gives column [c5, c8, x] = [0, 3, 4]: row 0 is
    // still 0,0,0, so down is out. Up gives [x, c2, c5] = [4, 0, 0]: row 0 is 0,0,4, no row or diagonal line is left.
    expect(readBoard([0, 0, 0, 1, 2, 0, 1, 2, 3])).toMatchObject({ win: 0, level: 1, order: [0, 1, 2, 5], nudge: { dir: 'up', col: [4, 0, 0] } })
  })
  it('readBoard: two row lines leave no nudge, and a level 2 board is level 2', () => {
    // [0,0,0, 0,0,0, 1,2,3]: down column [0, 3, 4] keeps row 0; up column [4, 0, 0] keeps row 1. Six copies: level 2.
    expect(readBoard([0, 0, 0, 0, 0, 0, 1, 2, 3])).toMatchObject({ win: 0, level: 2, order: [0, 1, 2, 3, 4, 5], nudge: null })
  })
  it('readBoard: all nine is level 3, and 3 / 4 / 5 crystals are tier 1 / 2 / 3', () => {
    // Nine copies: down column [0, 0, 4] keeps row 0, up column [4, 0, 0] keeps row 1.
    expect(readBoard([0, 0, 0, 0, 0, 0, 0, 0, 0])).toMatchObject({ win: 0, level: 3, order: [0, 1, 2, 3, 4, 5, 6, 7, 8], nudge: null })
    expect(readBoard([3, 3, 3, 0, 1, 2, 4, 5, 0])).toMatchObject({ win: 3, level: 0, tier: 1, order: [0, 1, 2], nudge: null })
    expect(readBoard([3, 3, 3, 3, 1, 2, 4, 5, 0])).toMatchObject({ win: 3, tier: 2, order: [0, 1, 2, 3] })
    expect(readBoard([3, 3, 3, 3, 3, 0, 1, 2, 4])).toMatchObject({ win: 3, tier: 3, order: [0, 1, 2, 3, 4] })
  })
  it('readBoard: near miss only on a blank whose first two columns show two crystals on a row or a diagonal (column 3 could make their line)', () => {
    expect(readBoard([3, 3, 0, 1, 4, 5, 2, 0, 1]).nearMiss).toBe(true)
    expect(readBoard([3, 0, 1, 1, 3, 5, 2, 0, 4]).nearMiss).toBe(true) // a diagonal
    expect(readBoard([3, 0, 1, 1, 4, 5, 2, 3, 0]).nearMiss).toBe(false) // one each, but on no line
    expect(readBoard([1, 3, 0, 3, 4, 5, 2, 0, 1]).nearMiss).toBe(false)
    expect(readBoard([3, 0, 3, 1, 4, 5, 2, 0, 1]).nearMiss).toBe(false)
    expect(readBoard([3, 3, 3, 1, 4, 5, 2, 0, 1]).nearMiss).toBe(false)
  })
  it('readBoard: a soldier near miss is a losing board whose first two columns show one soldier on a row or diagonal', () => {
    expect(readBoard([0, 0, 4, 1, 2, 5, 1, 2, 4]).missLines).toEqual([[0, 1, 2]])
    expect(readBoard([4, 5, 2, 0, 1, 5, 1, 2, 4]).missLines).toEqual([[6, 4, 2]])
    expect(readBoard([0, 0, 4, 5, 2, 1, 2, 1, 4]).missLines).toEqual([[0, 1, 2], [6, 4, 2]]) // two lines, two soldiers
    expect(readBoard([0, 4, 1, 0, 2, 5, 1, 2, 4]).missLines).toEqual([])
    expect(readBoard([0, 0, 4, 1, 2, 5, 1, 2, 4]).soldierMiss).toBe(true) // row 0: Infantry, Infantry, then a blank
    expect(readBoard([2, 4, 1, 5, 2, 0, 1, 0, 4]).soldierMiss).toBe(true) // the diagonal 0, 4, 8: cells 0 and 4
    expect(readBoard([4, 5, 2, 0, 1, 5, 1, 2, 4]).soldierMiss).toBe(true) // the diagonal 6, 4, 2: cells 6 and 4
    expect(readBoard([0, 4, 1, 0, 2, 5, 1, 2, 4]).soldierMiss).toBe(false) // a pair down column 1 is no row or diagonal
    expect(readBoard([4, 4, 0, 1, 2, 5, 1, 0, 2]).soldierMiss).toBe(false) // two blanks are no soldier
    expect(readBoard([0, 0, 0, 1, 2, 4, 2, 1, 4]).soldierMiss).toBe(false) // a win is no near miss
    // a crystal near miss wins over a soldier pair: the board is a near miss, not a soldier near miss
    expect(readBoard([3, 3, 4, 0, 0, 5, 2, 1, 4])).toMatchObject({ nearMiss: true, soldierMiss: false })
  })
  it('spinStops: column 3 stops 1200 ms late in a near miss, crystal or soldier', () => {
    expect(spinStops(readBoard([0, 1, 2, 3, 4, 5, 2, 0, 1]))).toEqual([950, 1150, 1350])
    expect(spinStops(readBoard([0, 0, 4, 1, 2, 5, 1, 2, 4]))).toEqual([950, 1150, 2550])
    expect(spinStops(readBoard([3, 3, 0, 1, 4, 5, 2, 0, 1]))).toEqual([950, 1150, 2550])
  })
  it('readBoard: junk gives no win', () => {
    for (const v of [null, [1, 2], [0, 0, 0, 0, 0, 0, 0, 0, 9]])
      expect(readBoard(v as any)).toEqual({ win: null, level: 0, tier: 0, order: [], nudge: null, nearMiss: false, soldierMiss: false, missLines: [] })
  })
  it('reels beat lengths', () => {
    expect(beatMs({ e: 'reels', cells: [0, 1, 2, 3, 4, 5, 2, 0, 1] })).toBe(1750)
    expect(beatMs({ e: 'reels', cells: [3, 3, 0, 1, 4, 5, 2, 0, 1] })).toBe(3470)
    expect(beatMs({ e: 'reels', cells: [0, 0, 4, 1, 2, 5, 1, 2, 4] })).toBe(3470) // a soldier near miss: as a crystal one
    expect(beatMs({ e: 'reels', cells: [0, 1, 0, 1, 0, 2, 0, 4, 5] })).toBe(1770)
    expect(beatMs({ e: 'reels', cells: [0, 1, 2, 0, 4, 5, 0, 1, 2] })).toBe(1470)
    expect(beatMs({ e: 'reels', cells: [3, 1, 3, 0, 4, 3, 2, 0, 1] })).toBe(1470 + 240 + 700 + 900)
  })
  it('a normal summon gets its winning cells; a Feature Spin summon does not', () => {
    let found = false
    for (let seed = 1; seed <= 200 && !found; seed++) {
      const ev = round(seed).events!
      const reels = ev.find((e: any) => e.e === 'reels') as any
      const open = ev.find((e: any) => e.e === 'summon') as any
      if (!open || open.world !== 'normal') continue
      found = true
      const a = annotate(ev)
      expect((a.find((e: any) => e.e === 'summon') as any).from).toEqual(readBoard(reels.cells).order)
      expect(annotate(a)).toEqual(a)
      expect((ev.find((e: any) => e.e === 'summon') as any).from).toBeUndefined()
    }
    expect(found).toBe(true)
    const fs = annotate([{ e: 'summon', world: 'feature', soldier: sold(1), queued: false } as any])
    expect((fs[0] as any).from).toBeUndefined()
    expect(beatMs(fs[0])).toBe(700 + TL.walk.soldier) // it rises, then walks to the middle (Part 3 Task 9)
  })
  it('summon beat lengths and the level 3 slow motion', () => {
    const l1 = { e: 'summon', world: 'normal', queued: false, soldier: sold(1), from: [0, 1, 2] }
    expect(beatMs(l1)).toBe(940 + 300 + 450 + 220 + 300 + TL.walk.soldier)
    expect(beatWarps(l1)).toEqual([])
    const l3 = { e: 'summon', world: 'normal', queued: false, soldier: { ...sold(1), level: 3 }, from: [0, 1, 2, 3, 4, 5, 6, 7, 8] }
    expect(beatMs(l3)).toBe(4600 + TL.walk.soldier)
    expect(beatWarps(l3)).toEqual([{ at: 2280, len: 600, rate: 0.5 }])
  })
  it('summonMoments: one timeline for the beat, its slow motion, the scene and the sounds', () => {
    const l1 = { e: 'summon', world: 'normal', queued: false, soldier: sold(1), from: [0, 1, 2] }
    expect(summonMoments(l1)).toEqual({ level: 1, head: 940, merge: 1240, flight: 1240, drop: 1690, land: 1910, walk: 2210, end: 2710 })
    expect(summonMoments(l1).end).toBe(beatMs(l1))
    const l3 = { e: 'summon', world: 'normal', queued: false, soldier: { ...sold(1), level: 3 }, from: [0, 1, 2, 3, 4, 5, 6, 7, 8] }
    const m = summonMoments(l3)
    expect(m).toEqual({ level: 3, head: 1660, merge: 1960, flight: 2280, drop: 3280, land: 3500, walk: 4600, end: 5100 })
    expect(m.end).toBe(beatMs(l3))
    expect(beatWarps(l3)[0].at).toBe(m.flight)
    // the level 3 flight: 700 animation ms over 1000 real ms (its first 600 at half speed)
    expect(beatClock(l3, m.drop / m.end, false).anim - beatClock(l3, m.flight / m.end, false).anim).toBeCloseTo(700, 6)
    expect(summonMoments({ ...l1, soldier: { ...sold(1), level: 2 } })).toMatchObject({ level: 2, land: 1910 })
    for (const b of [null, undefined, 'summon', { e: 'summon' }, { e: 'summon', from: [] }, { e: 'reels', from: [0] }]) {
      expect(summonMoments(b)).toBeNull()
      expect(hasFrom(b) && (b as any).e === 'summon').toBe(false)
    }
    expect(hasFrom(l1)).toBe(true)
  })
  it('the walks in (Part 3 Task 9): which beats carry one, when, and how much longer they are', () => {
    expect(TL.walk).toEqual({ soldier: 500, monster: 500 })
    const monster = { e: 'monster', world: 'normal', stage: 1, tier: 1, config: 0, hp: 5, pay: 1, protected: false }
    expect(beatMs(monster)).toBe(BEAT_MS.monster + 500)
    expect(walkOf(monster)).toMatchObject({ from: 550, to: 1050 }) // once it has risen, to the beat's end
    const l1 = { e: 'summon', world: 'normal', queued: false, soldier: sold(1), from: [0, 1, 2] }
    expect(walkOf(l1)).toMatchObject({ from: 2210, to: 2710 })
    expect(walkOf({ e: 'summon', world: 'feature', queued: false, soldier: sold(1) })).toMatchObject({ from: 700, to: 1200 })
    expect(walkOf({ e: 'takeover', soldier: 2 })).toMatchObject({ from: 0, to: 800 }) // the whole way from the queue
    expect(beatMs({ e: 'takeover', soldier: 2 })).toBe(1000)
    // a power-up's march is its walk: the beat is no longer
    const power = { full: true, tier: 1, atk: 2, hp: 2, legion: null, table: {} }
    for (const b of [{ e: 'empower', world: 'feature', soldier: sold(1), power }, { e: 'takeover', soldier: 1, power: { ...power, full: false } }]) {
      const plan = powerPlan(b)!
      expect(walkOf(b)).toMatchObject({ from: plan.march[0], to: plan.march[1] })
      expect(beatMs(b)).toBe(plan.end)
    }
    // the first of an opening legion waits for the others: its summon walks nobody in
    expect(walkOf({ e: 'summon', world: 'feature', queued: false, waits: true, soldier: sold(1) })).toBeNull()
    // nobody walks in: a queued soldier or a Reinforcement (they walk to the queue), a Revival, the Giant, a fight's beats
    for (const b of [{ e: 'summon', world: 'feature', queued: true, soldier: sold(1) }, { e: 'revive', soldier: sold(1) }, { e: 'boss', tier: 1, hp: 1 },
      { e: 'hit', dmg: 1, monsterHp: 1 }, { e: 'kill' }, { e: 'summon' }, null, undefined]) expect(walkOf(b)).toBeNull()
    expect(beatMs({ e: 'summon', world: 'feature', queued: true, soldier: sold(1) })).toBe(BEAT_MS.summon)
    // its footfalls: evenly spaced, about 125 ms apart, inside the walk
    expect(walkOf(monster)!.steps).toEqual([612.5, 737.5, 862.5, 987.5])
    const march = walkOf({ e: 'empower', world: 'feature', soldier: sold(1), power })!
    expect(march.steps).toHaveLength(10) // 1200 ms at about 125 a step
    expect(march.steps[0]).toBeGreaterThan(march.from)
    expect(march.steps.at(-1)!).toBeLessThan(march.to)
  })
  it("featureBannerMs: a crystal win's banner, its last crystal framed and bumped twice", () => {
    expect(featureBannerMs(readBoard([3, 1, 3, 0, 4, 3, 2, 0, 1]))).toBe(1470 + 240 + 700)
    expect(beatMs({ e: 'reels', cells: [3, 1, 3, 0, 4, 3, 2, 0, 1] })).toBe(featureBannerMs(readBoard([3, 1, 3, 0, 4, 3, 2, 0, 1])) + 900)
  })
})

describe('the big win (decision 18)', () => {
  const spinOf = (total: number) => ({ bet: BET, payout: (total / PAY_UNIT) * BET, total, refunded: false })
  const end = { e: 'end', total: 381.62 * PAY_UNIT, normal: 0, feature: 0, capped: false, spent: PAY_UNIT }

  it('big win tiers: 10 / 50 / 200 / 1000', () => {
    expect([9.99, 10, 49.99, 50, 200, 999, 1000, 4000].map(bigWinTier)).toEqual([-1, 0, 0, 1, 2, 2, 3, 3])
    expect(BIG_TIERS.map((t: any) => t.title)).toEqual(['BIG WIN', 'MEGA WIN', 'EPIC WIN', 'LEGENDARY'])
  })
  it('bigWinPlan: 3 / 5 / 7 / 9 s by the tier it reaches, then 1.5 / 1.8 / 2 / 2.5 s on the number; the same plan at every speed (it always plays at 1×)', () => {
    expect([20, 60, 381.62, 1e6].map((x) => bigWinPlan(0, x))).toEqual([{ count: 3000, hold: 1500, len: 4500 }, { count: 5000, hold: 1800, len: 6800 },
      { count: 7000, hold: 2000, len: 9000 }, { count: 9000, hold: 2500, len: 11_500 }])
    for (const speed of [2, 4]) expect(bigWinPlan(0, 20, speed)).toEqual(bigWinPlan(0, 20, 1)) // no 4× short cut: the big win counts in full
    // counting on from an earlier big win: the difference of the two, at least 1.5 s
    expect(bigWinPlan(60, 250, 1).count).toBe(2000)
    expect(bigWinPlan(12, 4000, 1).count).toBe(6000)
    expect(bigWinPlan(12, 13, 1).count).toBe(1500)
  })
  it('bigWinValue eases out (1 − (1 − k)^2.2) from `from` to `to`', () => {
    const p = bigWinPlan(0, 100, 1)
    expect(bigWinValue(0, 100, 0, p)).toBe(0)
    expect(bigWinValue(0, 100, p.count, p)).toBe(100)
    expect(bigWinValue(0, 100, p.count + 500, p)).toBe(100)
    expect(bigWinValue(0, 100, p.count / 2, p)).toBeCloseTo(100 * (1 - 0.5 ** 2.2), 6)
    expect(bigWinValue(60, 250, 0, bigWinPlan(60, 250, 1))).toBe(60)
    expect(bigWinValue(0, 100, 0, bigWinPlan(0, 100, 4))).toBe(0) // 4× counts from the start too
  })
  it('bigWinUps: the ms each tier is crossed, by the same ease (the fanfare and the pop agree)', () => {
    const p = bigWinPlan(0, 1200, 1)
    const ups = bigWinUps({ from: 0, to: 1200 }, p)
    expect(ups.map((u: any) => u.tier)).toEqual([0, 1, 2, 3])
    for (const u of ups) {
      expect(bigWinTier(bigWinValue(0, 1200, u.ms + 0.5, p))).toBe(u.tier)
      expect(bigWinTier(bigWinValue(0, 1200, u.ms - 0.5, p))).toBe(u.tier - 1)
    }
    // counting on from MEGA: only EPIC is reached
    expect(bigWinUps({ from: 60, to: 250 }, bigWinPlan(60, 250, 1)).map((u: any) => u.tier)).toEqual([2])
    // 4×: the same tier-ups (the big win counts in full)
    expect(bigWinUps({ from: 0, to: 1200 }, bigWinPlan(0, 1200, 4))).toEqual(ups)
  })
  it('the end beat of a round winning 10× or more carries its big win and lasts its plan', () => {
    const [a] = annotate([end])
    expect(a.big).toEqual({ from: 0, to: 381.62 })
    expect(beatMs(a, 1)).toBe(bigWinPlan(0, 381.62, 1).len)
    expect(beatMs(a, 2)).toBe(bigWinPlan(0, 381.62, 1).len)
    expect(beatMs(a, 4)).toBe(bigWinPlan(0, 381.62, 1).len)
    expect(beatMs(end, 4)).toBe(BEAT_MS.end) // not annotated: the old end
    expect(annotate([{ ...end, total: 9.99 * PAY_UNIT }])[0].big).toBeUndefined()
    expect(annotate([{ ...end, capped: true }])[0].big).toBeUndefined() // MAX WIN instead (Task 2)
    expect(tapMarks(a, 1)).toEqual([bigWinPlan(0, 381.62, 1).count, bigWinPlan(0, 381.62, 1).len])
    expect(tapMarks(a, 4)).toEqual(tapMarks(a, 1)) // the big win counts in full at 4×
    expect(tapMarks({ e: 'hit', dmg: 1, crit: false, monsterHp: 3 }, 1)).toEqual([])
    // annotating twice changes nothing; a plain end stays the same object
    expect(annotate(annotate([end]))).toEqual(annotate([end]))
    const small = { ...end, total: 2 * PAY_UNIT }
    expect(annotate([small])[0]).toBe(small)
    // the end beat is not the battle's: at 4× its timeline is its 1× real time
    expect(timeline([a], 4)[0].ms).toBe(realMs(bigWinPlan(0, 381.62, 1).len, 1))
  })
  it('a buy that wins 10× or more but less than its price gets no big win (no overlay, no big line)', () => {
    const buy = { ...end, total: 200 * PAY_UNIT, spent: 513 * PAY_UNIT }
    expect(annotate([buy])[0].big).toBeUndefined()
    expect(beatMs(annotate([buy])[0], 1)).toBe(BEAT_MS.end)
    expect(annotate([{ ...buy, total: 513 * PAY_UNIT }])[0].big).toEqual({ from: 0, to: 513 }) // at its price: celebrated
    expect(resultLine({ bet: BET, cost: 51_300, payout: 20_000, total: 200 * PAY_UNIT, refunded: false })).toEqual({ text: 'Won back 200', kind: 'info' })
  })
  it('beatClock reads the beat in beat ms: a big-win end is its plan at every speed', () => {
    const [a] = annotate([end])
    const len = bigWinPlan(0, 381.62, 1).len
    expect(beatClock(a, 0.5, false).ms).toBe(len / 2) // 1× by default
    expect(beatClock(a, 0.5, false, 1).ms).toBe(len / 2)
    expect(beatClock(a, 0.5, false, 2).ms).toBe(len / 2)
    expect(beatClock(a, 0.5, false, 4).ms).toBe(len / 2)
    expect(beatClock(a, 1, true, 4)).toEqual({ ms: len, anim: len })
    // any other beat is the same at every speed
    const crit = { e: 'hit', dmg: 9, crit: true, monsterHp: 0 }
    expect(beatClock(crit, 0.5, false, 4)).toEqual(beatClock(crit, 0.5, false, 1))
  })
  it('annotate takes the rules (the default when none or null)', () => {
    expect(annotate([end], RULES)).toEqual(annotate([end]))
    expect(annotate([end], null)).toEqual(annotate([end]))
  })
  it('resultLine names the big win tier from 10×; the Auto stop stays at 100×', () => {
    expect(resultLine(spinOf(63.2 * PAY_UNIT)).text).toBe(S.bigWinLine('MEGA WIN', '63.20×'))
    expect(resultLine(spinOf(63.2 * PAY_UNIT)).kind).toBe('big')
    expect(resultLine(spinOf(10 * PAY_UNIT))).toEqual({ text: 'BIG WIN 10.00×!', kind: 'big' })
    expect(resultLine(spinOf(9.99 * PAY_UNIT)).kind).toBe('win')
  })
  it('resultLine of a capped round is MAX WIN with its multiplier, never a big win tier; still kind big (Auto stops)', () => {
    const capped = { ...spinOf(5000 * PAY_UNIT), capped: true }
    expect(resultLine(capped)).toEqual({ text: 'MAX WIN 5,000.00×!', kind: 'big' })
    expect(resultLine(capped).text).toBe(S.maxWinLine('5,000.00×'))
    expect(resultLine(capped).text).not.toContain('LEGENDARY')
    expect(resultLine({ ...spinOf(2300 * PAY_UNIT), capped: true }).text).toBe('MAX WIN 2,300.00×!')
    expect(resultLine(spinOf(5000 * PAY_UNIT)).text).toBe('LEGENDARY 5,000.00×!') // not capped: its tier
  })
})

it('plays one matching spin per legion soldier, then a blank, and one for a later reinforcement', () => {
  const soldiers = [0, 1, 2].map(type => ({
    e: 'summon', world: 'feature', queued: type > 0, soldier: { id: type + 1, type, level: type + 1 },
  }))
  const events = [{ e: 'enterFeature', tier: 2 }, { e: 'legion', count: 3, strength: 100 },
    ...soldiers, { e: 'horn' }, soldiers[2]]
  const beats = playbackBeats(events)
  expect(beats).toEqual(playbackBeats(events))
  expect(beats.map((b: any) => b.e)).toEqual(['enterFeature', 'legion', 'reels', 'summon',
    'reels', 'summon', 'reels', 'summon', 'reels', 'horn', 'reels', 'summon'])
  soldiers.forEach(({ soldier }, i) => {
    expect(readBoard(beats[2 + i * 2].cells)).toMatchObject({ win: soldier.type, level: soldier.level })
  })
  expect(readBoard(beats[8].cells).win).toBeNull()
  expect(stateAt(beats, 8).queue).toHaveLength(2)
})

describe('MAX WIN (a capped round)', () => {
  const capped = { e: 'end', total: 5000 * PAY_UNIT, normal: 0, feature: 0, capped: true, spent: PAY_UNIT }
  it('a capped end beat is MAX WIN: a 3.5 s opening and 10 s on it, its count racing to the cap in 1.6 s', () => {
    const [a] = annotate([{ e: 'end', total: 5000 * PAY_UNIT, normal: 0, feature: 0, capped: true, spent: PAY_UNIT }])
    expect(a.max).toEqual({ to: 5000 })
    expect(beatMs(a, 1)).toBe(13_500)
    expect(MAXWIN.count).toEqual([1900, 3500])
    expect(tapMarks(a, 1)).toEqual([3500, 13_500])
  })
  it('the same length and marks at every speed (no 4× short cut), and never a big win', () => {
    const [a] = annotate([capped])
    expect(a.big).toBeUndefined()
    for (const speed of [2, 4]) {
      expect(beatMs(a, speed)).toBe(13_500)
      expect(tapMarks(a, speed)).toEqual([3500, 13_500])
    }
    expect(timeline([a], 2)[0].ms).toBe(realMs(13_500, 1)) // MAX WIN always plays at 1×
    expect(beatClock(a, 0.5, false, 4).ms).toBe(6750)
    // the cap's multiplier, whatever it is (a round capped under other rules)
    expect(annotate([{ ...capped, total: 2300 * PAY_UNIT }])[0].max).toEqual({ to: 2300 })
  })
  it('only a capped end gets it; un-annotated it is the old end; annotating twice changes nothing', () => {
    expect(beatMs(capped, 1)).toBe(BEAT_MS.end)
    expect(tapMarks(capped, 1)).toEqual([])
    expect(annotate([{ ...capped, capped: false }])[0].max).toBeUndefined()
    expect(annotate([{ ...capped, capped: false, max: { to: 5000 } }])[0].max).toBeUndefined() // a stale one goes
    expect(annotate(annotate([capped]))).toEqual(annotate([capped]))
    expect(annotate([{ ...capped, total: 0 }])[0].max).toBeUndefined()
  })
  it('the count: round(to · (1 − (1 − k)³)) over 1900–3500 beat ms, then the cap', () => {
    expect(maxWinValue(5000, 0)).toBe(0)
    expect(maxWinValue(5000, 1900)).toBe(0)
    expect(maxWinValue(5000, 2700)).toBe(Math.round(5000 * (1 - 0.5 ** 3))) // 4375
    expect(maxWinValue(5000, 3500)).toBe(5000)
    expect(maxWinValue(5000, 9999)).toBe(5000)
    expect(maxWinValue(2500.5, 3500)).toBe(2500.5) // the cap itself at the end, never rounded off
  })
  it('the lightning: a 60 ms step has bolts about 18 % of the time, seeded by the beat (the same every call)', () => {
    const [a] = annotate([capped])
    const steps = Array.from({ length: 2000 }, (_, k) => maxWinBolts(a, k))
    const on = steps.filter(Boolean).length / steps.length
    expect(on).toBeGreaterThan(0.14)
    expect(on).toBeLessThan(0.22)
    expect(Array.from({ length: 2000 }, (_, k) => maxWinBolts(a, k))).toEqual(steps)
    expect(maxWinBolts({ e: 'hit' }, 5)).toBe(false)
  })
})

describe('the Feature result (Part 3 Task 3)', () => {
  const sum = (a: number[]) => a.reduce((x, y) => x + y, 0)
  /**
   * A Feature Spin from a chest, after a normal kill paying 0.5×: 35 kills (34 × 2× and one 2.4×) and a gold chest's
   * 3× extra, 73.40× in all, then the Giant falls (Clear Prize 1,101× × the Treasure ×2 = 2,202×) and the round ends.
   */
  function featureRound({ cleared = true, bossHp = 0 as number | null, kills = 35, spent = PAY_UNIT, tail = 0 } = {}) {
    let total = 5_000
    const ev: any[] = [
      { e: 'kill', pay: 5_000, total, streak: 1, mult: 100 },
      { e: 'featureChest', world: 'normal' },
      { e: 'enterFeature', tier: 3 },
      { e: 'legion', tier: 3, count: 1, strength: 163 },
    ]
    for (let k = 0; k < kills; k++) {
      const pay = k === kills - 1 ? 24_000 : 20_000
      total += pay
      ev.push({ e: 'kill', pay, total, streak: k + 1, mult: 100 })
      if (k === 0) { total += 30_000; ev.push({ e: 'gold', mult: 300, extra: 30_000, total }) }
    }
    if (cleared) {
      total += 22_020_000
      ev.push({ e: 'bossFall', prize: 11_010_000, treasure: 200, pay: 22_020_000, total })
    }
    ev.push({ e: 'exitFeature', cleared, kills, quota: 35, bossHp: cleared ? 0 : bossHp, bossMaxHp: bossHp == null ? null : 26_090 })
    total += tail
    ev.push({ e: 'end', total, normal: 5_000 + tail, feature: total - 5_000 - tail, capped: false, spent })
    return ev
  }
  const exitOf = (a: any[]) => a.find((e: any) => e.e === 'exitFeature')

  it('a cleared Feature Spin ends on its result: big win first when its win is 10× or more', () => {
    const script = featureRound()
    const a = annotate(deepFreeze(script))
    const r = exitOf(a).result
    expect(r).toMatchObject({ cleared: true, slain: { n: 35, x: 73.4 }, reward: 1101, treasure: 2, boss: 2202, win: 2275.4 })
    expect(r.big).toEqual({ from: 0, to: 2275.4 })
    expect(r.left).toBeUndefined()
    expect(a.at(-1).big).toBeUndefined() // the round total is in the same tier: no second big win
    expect(beatMs(exitOf(a), 1)).toBe(bigWinPlan(0, 2275.4, 1).len + RESULT.cleared.end)
    expect(beatMs(exitOf(a), 2)).toBe(bigWinPlan(0, 2275.4, 2).len + RESULT.cleared.end)
    expect(beatMs(exitOf(a), 4)).toBe(bigWinPlan(0, 2275.4, 1).len + RESULT.cleared.end) // the big win counts in full at 4×
    // annotating twice changes nothing
    expect(annotate(a)).toEqual(a)
  })
  it('the result timeline (beat ms from its start): rows 500 / 850 / 1200, the flip to 2600, BOSS TOTAL, TOTAL WIN, COLLECT, the end', () => {
    expect(RESULT.cleared).toEqual({ title: 500, rows: [500, 850, 1200], flip: [1200, 2600], boss: 3000, total: [3350, 5150], collect: 5350, end: 8350 })
    expect(RESULT.failed).toEqual({ title: 500, rows: [500, 850], total: [1200, 3000], collect: 3200, end: 6200 })
    // 14 flip steps, step i lasting 48 + 8·i ms, from 1200 to 2600
    const steps = treasureSteps()
    expect(steps.length).toBe(14)
    expect(steps[0]).toBe(1200)
    steps.forEach((at: number, i: number) => expect((steps[i + 1] ?? 2600) - at).toBe(48 + 8 * i))
    expect(sum(Array.from({ length: 14 }, (_, i) => 48 + 8 * i))).toBe(1400)
    // the flip cycles ×1, ×1.5, ×2, ×3, ×5 and settles on the real treasure
    expect(steps.map((ms: number) => treasureShown(200, ms + 1))).toEqual([100, 150, 200, 300, 500, 100, 150, 200, 300, 500, 100, 150, 200, 300])
    expect(treasureShown(200, 1199)).toBeNull()
    expect(treasureShown(200, 2600)).toBe(200)
    expect(treasureShown(150, 9000)).toBe(150)
    // TOTAL WIN counts 1800 ms, 1 − (1 − k)^2.5
    const r = { cleared: true, win: 2275.4 }
    expect(resultCount(r, 3349)).toBe(0)
    expect(resultCount(r, 3350 + 900)).toBeCloseTo(2275.4 * (1 - 0.5 ** 2.5), 6)
    expect(resultCount(r, 5150)).toBe(2275.4)
    expect(resultCount({ cleared: false, win: 12.3 }, 3000)).toBe(12.3)
    expect(resultCount({ cleared: false, win: 12.3 }, 2100)).toBeCloseTo(12.3 * (1 - 0.5 ** 2.5), 6)
  })
  it('tap marks: the big win\'s, then the result\'s TOTAL WIN end and its end', () => {
    const e = exitOf(annotate(featureRound()))
    const p = bigWinPlan(0, 2275.4, 1)
    expect(tapMarks(e, 1)).toEqual([p.count, p.len, p.len + 5150, p.len + 8350])
    expect(tapMarks(e, 4)).toEqual(tapMarks(e, 1)) // the result and its big win always play at 1×
    const failed = exitOf(annotate(featureRound({ cleared: false, bossHp: 3_210, kills: 3 })))
    expect(failed.result.big).toBeNull()
    expect(tapMarks(failed, 1)).toEqual([3000, 6200])
    expect(beatMs(failed, 1)).toBe(6200)
    expect(beatMs(failed, 4)).toBe(6200)
  })
  it('a failed Feature Spin: THE LEGION FALLS with the Giant left standing, or the kills short of the quota', () => {
    const giant = exitOf(annotate(featureRound({ cleared: false, bossHp: 3_210 }))).result
    expect(giant).toMatchObject({ cleared: false, slain: { n: 35, x: 73.4 }, reward: null, treasure: null, boss: null, win: 73.4, left: { hp: 3_210, max: 26_090 } })
    expect(giant.big).toEqual({ from: 0, to: 73.4 })
    const short = exitOf(annotate(featureRound({ cleared: false, bossHp: null, kills: 12 }))).result
    expect(short.left).toEqual({ kills: 12, quota: 35 })
    expect(short.slain.n).toBe(12)
    expect(short.slain.x).toBe(27.4) // 11 × 2×, 2.4× and the gold's 3×
  })
  it('a buy that pays less than its price: the result shows, with no big win before it and none carried to the end', () => {
    const a = annotate(featureRound({ cleared: false, bossHp: 3_210, spent: 513 * PAY_UNIT }))
    const r = exitOf(a).result
    expect(r.win).toBe(73.4)
    expect(r.big).toBeNull()
    expect(beatMs(exitOf(a), 1)).toBe(RESULT.failed.end)
    expect(a.at(-1).big).toBeUndefined()
  })
  it('the round\'s end counts on from the Feature result\'s big win, only when it reaches a higher tier', () => {
    // the normal world wins 1,000× more after the Feature Spin: LEGENDARY → still LEGENDARY, no second big win
    expect(annotate(featureRound({ tail: 1_000 * PAY_UNIT })).at(-1).big).toBeUndefined()
    // a failed Feature Spin's 73.40× (MEGA), then the round reaches 250× (EPIC): the end counts on from 73.4
    const a = annotate(featureRound({ cleared: false, bossHp: 3_210, tail: 176.1 * PAY_UNIT }))
    expect(a.at(-1).big).toEqual({ from: 73.4, to: 250 })
  })
  it('the treasure flip cycles the round\'s own Treasure values (the rules passed to annotate), ascending and distinct; the fixed list only without any', () => {
    expect(exitOf(annotate(featureRound())).result.flips).toEqual([100, 150, 200, 300, 500]) // the default rules
    const custom = { ...RULES, boss: { ...RULES.boss, treasure: [{ value: 400, weight: 500000 }, { value: 120, weight: 300000 }, { value: 200, weight: 100000 }, { value: 120, weight: 100000 }] } }
    const r = exitOf(annotate(featureRound(), custom)).result
    expect(r.flips).toEqual([120, 200, 400])
    expect(r.treasure).toBe(2) // the round's own Treasure, as it was paid
    const shown = treasureSteps().map((ms: number) => treasureShown(200, ms + 1, r.flips))
    expect(shown.every((h: number) => [120, 200, 400].includes(h))).toBe(true)
    expect(new Set(shown)).toEqual(new Set([120, 200, 400]))
    expect(treasureShown(200, 3132, r.flips)).toBe(200)
    // rules with no Treasure values: the fixed ×1, ×1.5, ×2, ×3, ×5
    const none = exitOf(annotate(featureRound(), { ...RULES, boss: { ...RULES.boss, treasure: [] } })).result
    expect(none.flips).toEqual(RESULT.flip.cycle)
    expect(annotate(annotate(featureRound(), custom), custom)).toEqual(annotate(featureRound(), custom))
  })
  it('a V6.1 exitFeature (no cleared) gets no result and keeps its old length; it stays the same object', () => {
    const v61 = { e: 'exitFeature' }
    const [x] = annotate([v61])
    expect(x).toBe(v61)
    expect(beatMs(x, 1)).toBe(BEAT_MS.exitFeature)
    expect(tapMarks(x, 1)).toEqual([])
  })
})

describe('the enhancement wheel and the power-up (Part 3 Task 8)', () => {
  // A Heavy Armour I with ATK ×8 and HP ×6 in a tier 3 Feature Spin of two soldiers (Legion Strength ×1.20): the demo's
  // 110 → 880 → 1,056 and 320 → 1,920 → 2,304.
  const hero = (id: number, extra: object = {}): SoldierView =>
    ({ id, type: 1, level: 1, hp: 2_304, atk: 1_056, hpMult: 600, atkMult: 800, strength: 120, revived: false, ...extra })
  const second = hero(2, { hp: 1_536, atk: 792, hpMult: 400, atkMult: 600 })
  const monster = { e: 'monster', world: 'feature', stage: 1, tier: 1, config: 0, hp: 5_000, pay: 100, protected: false }
  const opening = (count = 2, strength = 120): any[] => [
    { e: 'enterFeature', tier: 3 },
    { e: 'legion', tier: 3, count, strength },
    { e: 'summon', world: 'feature', soldier: hero(1, { strength }), queued: false },
    ...(count > 1 ? [{ e: 'summon', world: 'feature', soldier: { ...second, strength }, queued: true }] : []),
    monster,
  ]
  const events = (): any[] => [...opening(), { e: 'counter', dmg: 2_304, soldierHp: 0 }, { e: 'fall', soldier: 1 }, { e: 'takeover', soldier: 2 }]
  /** The `empower` beat playbackBeats makes of annotate's waiting first summon. */
  const emp = (b: any) => ({ e: 'empower', world: 'feature', soldier: b.soldier, power: b.power })
  const TIER3 = [[4, 110_000], [6, 350_000], [8, 300_000], [10, 150_000], [12, 90_000]]

  it('the first Feature Spin soldier gets the full wheel and power-up; later ones a short one', () => {
    const a = annotate(deepFreeze(events()))
    const full = a[2]
    const short = a[7]
    expect(full.power).toEqual({ full: true, tier: 3, atk: 8, hp: 6, legion: 1.2, table: TIER3 })
    expect(short.power).toEqual({ full: false, tier: 3, atk: 6, hp: 4, legion: 1.2, table: TIER3 })
    // full (the owner's timing document): wheel 0–6300 (outer 3600, inner 4800, result plate 5100), power-up 6300–14050
    expect(full.waits).toBe(true)
    expect(beatMs(full)).toBe(BEAT_MS.summon) // it rises with the others; its power-up is the empower beat's
    const p = powerPlan(emp(full))
    expect(p).toMatchObject({ full: true, rate: 1, pace: 1, enter: 275, fly: 275, wheel: { pop: 450, start: 0, outer: 3600, inner: 4800, plate: 5100, end: 6300, stud: 120 } })
    // each token 550 ms from its entry to its arrival (it drops in over 275 and flies over 275), its roll, a 450 ms wait
    expect(p.tokens).toEqual([
      { kind: 'atk', at: 6300, arrive: 6850, roll: [6850, 7650] },
      { kind: 'hp', at: 8100, arrive: 8650, roll: [8650, 9550] },
      { kind: 'legion', at: 10_000, arrive: 10_550, roll: [10_550, 11_250] },
    ])
    expect(p).toMatchObject({ ready: 11_250, march: [12_850, 14_050], end: 14_050 })
    expect(beatMs(emp(full))).toBe(14_050)
    expect(tapMarks(emp(full))).toEqual([5100, 6300, 11_250, 14_050])
    // an older round's short one: its wheel at double speed 0–3150, then three tokens together, rolls 600, march 600
    const q = powerPlan(short)
    expect(q).toMatchObject({ full: false, rate: 2, pace: 1, wheel: { pop: 225, start: 0, outer: 1800, inner: 2400, plate: 2550, end: 3150, stud: 60 } })
    expect(q.tokens.map((k: any) => k.kind)).toEqual(['atk', 'hp', 'legion'])
    for (const k of q.tokens) expect(k).toMatchObject({ at: 3150, arrive: 4250, roll: [4250, 4850] })
    expect(q).toMatchObject({ ready: null, march: [4850, 5450], end: 5450 })
    expect(beatMs(short)).toBe(5450)
    expect(tapMarks(short)).toEqual([3150, 5450])
    // the beats the player plays: the whole legion rises, the empty spin, then the wheel, then the fight
    const played = playbackBeats(events())
    expect(played.slice(0, 8).map((b: any) => b.e)).toEqual(['enterFeature', 'legion', 'reels', 'summon', 'reels', 'summon', 'reels', 'empower'])
    expect(played[3]).not.toHaveProperty('power')
    expect(played[7]).toEqual(emp(full))
    const states = played.map((_: any, i: number) => stateAt(played, i))
    expect(states.slice(3, 9).map((x: any) => x.waiting)).toEqual([true, true, true, true, false, false])
    // un-annotated, the beats keep their old lengths and have no marks
    expect(beatMs(events()[2])).toBe(BEAT_MS.summon + TL.walk.soldier)
    expect(beatMs(events()[7])).toBe(BEAT_MS.takeover + TL.walk.soldier)
    expect(tapMarks(events()[7])).toEqual([])
    expect(powerPlan(events()[2])).toBeNull()
  })

  it('later soldiers share the power-up the first one\'s wheel won: no wheel of their own, only its tokens (2300 ms); an older round\'s soldiers keep theirs', () => {
    const same = { ...second, hpMult: 600, atkMult: 800 }
    const ev = events().map((x) => (x.e === 'summon' && x.queued ? { ...x, soldier: { ...same, strength: 120 } } : x))
    const a = annotate(deepFreeze(ev))
    expect(a[2].power.shared).toBeUndefined()
    expect(a[7].power).toMatchObject({ full: false, shared: true, atk: 8, hp: 6, legion: 1.2 })
    const p = powerPlan(a[7])
    for (const k of p.tokens) expect(k).toMatchObject({ at: 0, arrive: 1100, roll: [1100, 1700] })
    expect(p).toMatchObject({ shared: true, march: [1700, 2300], end: 2300 })
    expect(p.wheel.end).toBe(0)
    expect(beatMs(a[7])).toBe(2300)
    expect(tapMarks(a[7])).toEqual([2300])
    expect(tapsBattle(a[7], 0)).toBe(true)
    expect(annotate(a)).toEqual(a)
    expect(stateAt(a, 3).boost).toEqual({ hpMult: 600, atkMult: 800 })
    expect(stateAt(a, 0).boost).toBeNull()
    expect(annotate(events())[7].power.shared).toBeUndefined() // its own ×6 / ×4: its own wheel
    // real rounds: one wheel per Feature Spin
    for (let seed = 1; seed <= 60; seed++) {
      const beats = playbackBeats(playRound(RULES, seededDraw(seed), { record: true, reelDraw: seededDraw(seed + 1000), buy: 2 }).events!)
      const powered = beats.filter((b: any) => b.power)
      expect(powered.filter((b: any) => !b.power.shared).map((b: any) => b.e)).toEqual(['empower'])
      expect(powered.slice(1).every((b: any) => b.power.shared === true)).toBe(true)
    }
  })

  it('without Legion Strength (×1, a Reinforcement or a strength of 100) there is no LEGION token and no legion step', () => {
    const a = annotate(opening(2, 100))
    expect(a[2].power.legion).toBeNull()
    const p = powerPlan(emp(a[2]))
    expect(p.tokens.map((k: any) => k.kind)).toEqual(['atk', 'hp'])
    expect(p).toMatchObject({ ready: 10_000, end: 12_800 })
    expect(tapMarks(emp(a[2]))).toEqual([5100, 6300, 10_000, 12_800])
    // a Reinforcement taking over (strength 100): the short one, two tokens, the same 5450 ms
    const reinforcement = { ...second, id: 3, strength: 100 }
    const ev = [...events(), { e: 'featureChest', world: 'feature' }, { e: 'summon', world: 'feature', soldier: reinforcement, queued: true },
      { e: 'counter', dmg: 2_000, soldierHp: 0 }, { e: 'fall', soldier: 2 }, { e: 'takeover', soldier: 3 }]
    const b = annotate(ev)
    expect(b[9].power).toBeUndefined() // its summon: no wheel (it is revealed as it takes over)
    expect(b[12].power).toMatchObject({ full: false, legion: null })
    expect(powerPlan(b[12]).tokens.map((k: any) => k.kind)).toEqual(['atk', 'hp'])
    expect(beatMs(b[12])).toBe(5450)
  })

  it('none for a queued opening soldier, a revived soldier, a V6.1 Feature Spin (no legion) or the normal world; on the real beats, never a recruit spin', () => {
    const a = annotate(events())
    expect(a.filter((x: any) => x.power).map((x: any) => x.e)).toEqual(['summon', 'takeover'])
    expect(a[3].power).toBeUndefined() // the second opening soldier waits in the queue
    // a revived soldier taking over keeps today's look: no wheel
    const revived = [...events().slice(0, 7), { e: 'revive', soldier: hero(1, { hp: 1_152, atk: 528, revived: true }) }, { e: 'takeover', soldier: 2 },
      { e: 'counter', dmg: 2_000, soldierHp: 0 }, { e: 'fall', soldier: 2 }, { e: 'takeover', soldier: 1 }]
    const r = annotate(revived)
    expect(r[8].power).toMatchObject({ full: false })
    expect(r[11].power).toBeUndefined()
    expect(beatMs(r[11])).toBe(BEAT_MS.takeover + TL.walk.soldier)
    // V6.1: no legion beat
    const v61 = annotate([{ e: 'enterFeature', tier: 2 }, { e: 'summon', world: 'feature', soldier: hero(1, { strength: undefined }), queued: false },
      { e: 'summon', world: 'feature', soldier: hero(2, { strength: undefined }), queued: true }, { e: 'fall', soldier: 1 }, { e: 'takeover', soldier: 2 }])
    expect(v61.some((x: any) => 'power' in x)).toBe(false)
    expect(annotate([{ e: 'summon', world: 'normal', soldier: sold(1), queued: false }])[0]).not.toHaveProperty('power')
    // playbackBeats: the recruit spins carry none; the wheel is the empower beat's
    const beats = playbackBeats(events())
    expect(beats.filter((b: any) => b.power).map((b: any) => b.e)).toEqual(['empower', 'takeover'])
    expect(beats.filter((b: any) => b.recruit).every((b: any) => !('power' in b))).toBe(true)
    // idempotent; a stale power is replaced or dropped; the input is not changed
    expect(annotate(a)).toEqual(a)
    expect(annotate(a.map((x: any) => (x.e === 'takeover' || x.e === 'summon' ? { ...x, power: { full: true, atk: 2, hp: 2 } } : x)))).toEqual(a)
  })

  it("the wheel's table: the rules' multValues with multWeights[tier − 1], no zero weights; a drawn value the rules lack still gets a wedge", () => {
    const tableOf = (tier: number, rules?: any, extra: object = {}) =>
      annotate([{ e: 'enterFeature', tier }, { e: 'legion', tier, count: 1, strength: 163 }, { e: 'summon', world: 'feature', soldier: hero(1, extra), queued: false }], rules)[2].power.table
    expect(tableOf(1, undefined, { atkMult: 800, hpMult: 200 })).toEqual([[2, 600_000], [4, 250_000], [6, 100_000], [8, 50_000]])
    expect(tableOf(2, undefined, { atkMult: 800, hpMult: 200 })).toEqual([[2, 260_000], [4, 400_000], [6, 220_000], [8, 90_000], [10, 30_000]])
    expect(tableOf(3)).toEqual(TIER3)
    const rules = { ...RULES, featureSoldiers: { ...RULES.featureSoldiers, multValues: [300, 500], multWeights: [[500_000, 500_000], [1_000_000, 0], [0, 1_000_000]] } }
    expect(tableOf(1, rules, { atkMult: 300, hpMult: 500 })).toEqual([[3, 500_000], [5, 500_000]])
    // a replay under other rules: the drawn ×8 and ×6 join the table with its smallest weight
    expect(tableOf(2, rules, { atkMult: 800, hpMult: 600 })).toEqual([[3, 1_000_000], [6, 1_000_000], [8, 1_000_000]])
  })

  it('after the wheel a tap on the battle window jumps: to READY (11250) and the end (14050), the short one to its end (5450)', () => {
    const a = annotate(events())
    const full = emp(a[2]), short = a[7]
    // the overlay takes the taps over the wheel; from its end the battle window does, to the beat's end
    for (const [b, wheel, end] of [[full, 6300, 14_050], [short, 3150, 5450]] as const) {
      expect(tapsBattle(b, wheel - 1), `${b.e}`).toBe(false)
      expect(tapsBattle(b, wheel), `${b.e}`).toBe(true)
      expect(tapsBattle(b, end - 1), `${b.e}`).toBe(true)
      expect(tapsBattle(b, end), `${b.e}`).toBe(false)
    }
    // the marks a battle tap can reach (player.jump: the next mark after now)
    const next = (b: any, ms: number) => tapMarks(b).find((m: number) => m > ms)
    expect([next(full, 6300), next(full, 9000), next(full, 11_250)]).toEqual([11_250, 11_250, 14_050])
    expect([next(short, 3150), next(short, 5000)]).toEqual([5450, 5450])
    expect(tapMarks(short, 4)).toEqual(tapMarks(short, 1))
    // any other beat: never
    for (const ev of [events()[2], events()[7], { e: 'hit', dmg: 1, crit: false, monsterHp: 2 }, null]) expect(tapsBattle(ev, 100)).toBe(false)
  })

  it('speed: the full power-up always plays at 1×; the short one plays at the takeover\'s (battle) speed', () => {
    const a = annotate(events())
    expect(beatSpeed(emp(a[2]), 4)).toBe(1)
    expect(beatSpeed(a[7], 4)).toBe(4)
    const t = timeline([emp(a[2]), a[7]], 4)
    expect(t[0].ms).toBe(14_050 * PACE)
    expect(t[1].ms).toBe((5450 * PACE) / 4)
    expect(tapMarks(a[7], 4)).toEqual([3150, 5450])
  })

  it('the numbers roll from the base to the boosted value, then by the legion, ending on the soldier\'s own ATK and HP', () => {
    const full = emp(annotate(events())[2])
    const stats = powerStats(full.power, full.soldier)
    expect(stats).toEqual({ atk: [110, 880, 1_056], hp: [320, 1_920, 2_304] })
    const p = powerPlan(full)
    const at = (ms: number) => powerShown(p, stats, ms)
    expect(at(0)).toMatchObject({ atk: 110, hp: 320, scale: 1, aura: null, arrived: 0 })
    expect(at(6850)).toMatchObject({ atk: 110, arrived: 1, aura: 'atk' })
    expect(at(6850 + 400).atk).toBeGreaterThan(110)
    expect(at(6850 + 400).atk).toBeLessThan(880)
    expect(at(7650)).toMatchObject({ atk: 880, hp: 320 })
    expect(at(8650 + 450).hp).toBeGreaterThan(320)
    expect(at(9550)).toMatchObject({ hp: 1_920, arrived: 2, aura: 'hp' })
    expect(at(11_249)).toMatchObject({ arrived: 3, aura: 'legion' })
    expect(at(11_250)).toMatchObject({ atk: 1_056, hp: 2_304 })
    expect(at(11_250)).toMatchObject({ aura: 'ready' })
    expect(at(11_250).scale).toBeCloseTo(1.2, 6)
    expect(at(12_850)).toMatchObject({ aura: null })
    expect(at(14_050)).toMatchObject({ atk: 1_056, hp: 2_304, scale: 1 })
    // scales 1.08, 1.14, 1.2 as each token arrives, grown over 350 ms; back to 1 over the march's first 300
    expect(at(6850 + 340).scale).toBeLessThan(1.08)
    expect(at(6850 + 350).scale).toBeCloseTo(1.08, 6)
    expect(at(8650 + 350).scale).toBeCloseTo(1.14, 6)
    expect(at(12_850 + 290).scale).toBeGreaterThan(1)
    expect(at(12_850 + 300).scale).toBeCloseTo(1, 6)
    // the short one: all at once, over 600 ms
    const short = annotate(events())[7]
    const s2 = powerStats(short.power, second)
    expect(s2).toEqual({ atk: [110, 660, 792], hp: [320, 1_280, 1_536] })
    const q = powerPlan(short)
    expect(powerShown(q, s2, 4250)).toMatchObject({ atk: 110, hp: 320, arrived: 3 })
    expect(powerShown(q, s2, 4850)).toMatchObject({ atk: 792, hp: 1_536 })
    expect(powerShown(q, s2, 4250 + 345).scale).toBeLessThan(1.2) // its own speed: grown over 350 ms, back over 300
    expect(powerShown(q, s2, 4250 + 350).scale).toBeCloseTo(1.2, 6)
    expect(powerShown(q, s2, 4850 + 295).scale).toBeGreaterThan(1)
  })

  it('a LEGION token below ×1 is plain: the numbers roll down, and it brings no aura or growth, full and short', () => {
    // ×0.87: 880 → 766 ATK, 1,920 → 1,670 HP
    const weak = { hp: 1_670, atk: 766, strength: 87 }
    const a = annotate([{ e: 'enterFeature', tier: 3 }, { e: 'legion', tier: 3, count: 2, strength: 87 },
      { e: 'summon', world: 'feature', soldier: hero(1, weak), queued: false }, { e: 'summon', world: 'feature', soldier: hero(2, weak), queued: true },
      { e: 'fall', soldier: 1 }, { e: 'takeover', soldier: 2 }])
    const { shared, ...older } = a[5].power // (as each soldier drew its own: with its own wheel)
    expect(shared).toBe(true)
    for (const b of [emp(a[2]), { ...a[5], power: older }]) {
      const p = powerPlan(b)
      expect(p.tokens.map((k: any) => [k.kind, k.plain === true]), b.e).toEqual([['atk', false], ['hp', false], ['legion', true]])
      expect(p.end, 'no longer and no shorter').toBe(b.e === 'empower' ? 14_050 : 5450)
      const stats = powerStats(b.power, hero(1, weak))
      expect(stats).toEqual({ atk: [110, 880, 766], hp: [320, 1_920, 1_670] })
      const legion = p.tokens[2]
      expect(powerShown(p, stats, legion.roll[1]), b.e).toMatchObject({ atk: 766, hp: 1_670, arrived: 3 })
      const done = powerShown(p, stats, legion.roll[1] - 1) // (the short one marches off as its rolls end)
      expect(done, b.e).toMatchObject({ arrived: 3, aura: 'hp' })
      expect(done.scale, b.e).toBeCloseTo(1.14, 6) // two tokens' growth
      if (b.e === 'empower') {
        const before = powerShown(p, stats, legion.arrive - 1), mid = powerShown(p, stats, legion.arrive + 100)
        expect(before).toMatchObject({ atk: 880, hp: 1_920, aura: 'hp' })
        expect(mid.atk).toBeLessThan(880)
        expect(mid.atk).toBeGreaterThan(766)
        expect(mid).toMatchObject({ aura: 'hp', scale: before.scale })
        expect(powerShown(p, stats, p.ready)).toMatchObject({ aura: 'ready' })
      }
    }
    // above ×1 nothing is plain
    for (const b of playbackBeats(events()).filter((x: any) => x.power)) expect(powerPlan(b).tokens.some((k: any) => k.plain)).toBe(false)
  })

  it('the rolls start from the rules\' own base stats for every soldier, multiplier and Legion Strength the default rules can draw', () => {
    // Infantry I, HP ×2, Legion Strength ×0.71 (tier 1, three soldiers): 180 → 360 → 256, never 181 → 361 → 256
    expect(powerStats({ atk: 2, hp: 2, legion: 0.71 }, { atk: 85, hp: 256 })).toEqual({ atk: [60, 120, 85], hp: [180, 360, 256] })
    const fs = RULES.featureSoldiers
    const half = (n: number, s: number) => Math.floor((n * s + 50) / 100) // the engine's roundHalfUp(n · s, 100)
    for (const strength of new Set([100, ...fs.strength.flat()])) {
      for (const [type, base] of RULES.soldiers.entries()) for (const level of [1, 2, 3]) for (const mv of fs.multValues) {
        const hp = base.hp * mv / 100
        const atk = Math.max(fs.minAtk, base.atk[level - 1] * mv / 100)
        const final = { hp: strength === 100 ? hp : half(hp, strength), atk: strength === 100 ? atk : half(atk, strength) }
        const got = powerStats({ atk: mv / 100, hp: mv / 100, legion: strength === 100 ? null : strength / 100 }, final)
        const tag = `type ${type} L${level} ×${mv / 100} strength ${strength}`
        expect(got.hp, tag).toEqual([base.hp, hp, final.hp])
        if (base.atk[level - 1] * mv / 100 >= fs.minAtk) expect(got.atk, tag).toEqual([base.atk[level - 1], atk, final.atk])
      }
    }
  })
})
