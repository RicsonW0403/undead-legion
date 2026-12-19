// The sound cues of each beat (src/cues.js): which sfx plays at which ms, with a seeded ±10 % pitch. Pure: no audio.
import { describe, expect, it } from 'vitest'
import { PAY_UNIT, RULES, seededDraw } from '../server/legion-rules.ts'
import { playRound } from '../server/engine.ts'
// @ts-expect-error plain JS module without types
import { beatCues, cuesFrom, lagCues, lateCues } from '../src/cues.js'
// @ts-expect-error plain JS module without types
import * as sfxModule from '../src/sfx.js'
// @ts-expect-error plain JS module without types
import { playbackBeats, annotate, apply, BIG_BOOST, bigWinPlan, bigWinUps, initialState, MAXWIN, maxWinBolts, PACE, realMs, RESULT, stateAt, summonMoments, TL, tapMarks, treasureSteps, walkOf } from '../src/playback.js'

const st = initialState()
const hitEv = { e: 'hit', dmg: 9, crit: true, monsterHp: 5 }
const at = (cs: any[], name: string) => cs.find((c) => c.sfx === name)?.args[0].at
const names = (cs: any[]) => cs.map((c) => c.sfx)
/** A cue's time in seconds for `ms` beat ms into its beat at `speed`: real time (realMs, PACE). */
const sec = (ms: number, speed = 1) => realMs(ms, speed) / 1000
/** The beat ms of each `name` cue (its real seconds back through PACE). */
const beatAt = (cs: any[], name: string) => cs.filter((c) => c.sfx === name).map((c) => Math.round(c.args[0].at * 1000 / PACE))

describe('beat cues', () => {
  it('play at their beat ms at 1×: a kill\'s coin at 1.38 s, at 0.345 s at 4×', () => {
    const kill = { e: 'kill', pay: 100, total: 100, streak: 1, mult: 100, ahead: { chests: [], stage: null } }
    expect(at(beatCues(kill, st, { i: 3, speed: 1 }), 'coinIn')).toBeCloseTo(1.38, 9)
    expect(at(beatCues(kill, st, { i: 3, speed: 4 }), 'coinIn')).toBeCloseTo(0.345, 9)
    // a summon framed from six cells ticks every 120 beat ms: its sixth tick, at beat ms 600
    const ticks = beatCues({ e: 'summon', from: [0, 1, 2, 3, 4, 5], soldier: { level: 2, hpMult: 1 } }, st, { i: 2, speed: 1 })
      .filter((c: any) => c.sfx === 'countTick')
    expect(ticks[5].args[0].k).toBe(5)
    expect(ticks[5].args[0].at).toBe(0.6)
    // the rumble lasts the whole entry beat: 2 s at tier 1
    expect(beatCues({ e: 'enterFeature', tier: 1 }, st, { i: 0, speed: 1 })).toEqual([{ sfx: 'rumble', args: [2] }])
    // a chest's own `at` (its second argument) too: the drop ends at 500 ms
    expect(beatCues({ e: 'gold', mult: 300, extra: 1, total: 1, dropped: false }, st, { i: 4, speed: 1 }).find((c: any) => c.sfx === 'chest').args[1].at).toBe(0.5)
  })
  it('a sound that follows a motion lasts its real length (sec) at every speed: orbFly, chestDrop, nearMissRiser', () => {
    const cue = (cs: any[], name: string) => cs.find((c) => c.sfx === name)?.args[0]
    // the summon and the spin always play at 1× (Task 4b): orbFly and the riser keep their 1× length at 4×
    const lit = { 1: { l1: 0.45, l3: 1, chest: 0.36, kill: 0.3, riser: 1.4 }, 4: { l1: 0.45, l3: 1, chest: 0.09, kill: 0.075, riser: 1.4 } }
    for (const speed of [1, 4] as const) {
      // orbFly: the merged orb's flight, from its leaving (flight) to the stand (drop); L1 450 beat ms, L3 1000
      for (const [level, from, want] of [[1, [0, 1, 2], lit[speed].l1], [3, [0, 1, 2, 3, 4, 5, 6, 7, 8], lit[speed].l3]] as const) {
        const ev = { e: 'summon', from, soldier: { level, hpMult: 1 } }
        const m = summonMoments(ev)
        const fly = cue(beatCues(ev, st, { i: 2, speed }), 'orbFly')
        expect(fly.sec).toBe(sec(m.drop - m.flight))
        expect(fly.sec).toBe(want)
        expect(fly.at + fly.sec).toBeCloseTo(sec(m.drop), 9)
      }
      // chestDrop: the chest falls until it lands, in its own beat (0 → TL.drop.land) and in the kill's (burst → land)
      const own = beatCues({ e: 'gold', mult: 300, extra: 1, total: 1, dropped: false }, st, { i: 4, speed })
      expect(cue(own, 'chestDrop').sec).toBe(sec(TL.drop.land, speed))
      expect(cue(own, 'chestDrop').sec).toBe(lit[speed].chest)
      expect(cue(own, 'chestDrop').at + cue(own, 'chestDrop').sec).toBeCloseTo(cue(own, 'chestLand').at, 9)
      const kill = beatCues({ e: 'kill', pay: 1, total: 1, streak: 1, mult: 100, ahead: { chests: ['gold'], stage: null } }, st, { i: 3, speed })
      expect(cue(kill, 'chestDrop').sec).toBe(sec(TL.reward.chest.land - TL.reward.chest.burst, speed))
      expect(cue(kill, 'chestDrop').sec).toBe(lit[speed].kill)
      expect(cue(kill, 'chestDrop').at + cue(kill, 'chestDrop').sec).toBeCloseTo(cue(kill, 'chestLand').at, 9)
      // nearMissRiser: column 3's slow stop, from the second stop to the third (1400 beat ms), crystal or soldier
      for (const cells of [[3, 3, 0, 1, 2, 4, 2, 0, 4], [0, 0, 4, 1, 2, 5, 1, 2, 4]]) {
        const miss = beatCues({ e: 'reels', cells }, st, { i: 3, speed })
        expect(cue(miss, 'nearMissRiser').sec).toBe(sec(TL.spin.nearMiss.stop3 - TL.spin.stops[1]))
        expect(cue(miss, 'nearMissRiser').sec).toBe(lit[speed].riser)
        expect(cue(miss, 'nearMissRiser').at + cue(miss, 'nearMissRiser').sec).toBeCloseTo(cue(miss, 'nearMissFail').at, 9)
      }
    }
    // short hit and impact sounds keep their own lengths: no sec
    for (const c of beatCues({ e: 'hit', dmg: 9, crit: true, monsterHp: 5 }, st, { i: 7, speed: 1 })) expect(c.args[0].sec).toBeUndefined()
  })
  it('only Death Knight levels 5–7 roar, and giants crash at contact', () => {
    const counter = (tier: number, config: number) =>
      beatCues({ e: 'counter' }, { monster: { tier, config } }, { i: 1, speed: 1 })
    for (const config of [1, 2, 3, 6, 7, 8]) {
      expect(at(counter(5, config), 'horseRoar')).toBe(sec(TL.counter.windup))
      expect(names(counter(5, config))).not.toContain('monsterAttack')
    }
    for (const cues of [counter(5, 0), counter(5, 4), counter(4, 2)]) {
      expect(names(cues)).toEqual(['monsterAttack', 'hurt'])
    }
    expect(at(beatCues({ e: 'bossCounter' }, st, { i: 1, speed: 2 }), 'hammerCrash')).toBe(sec(120, 2))
  })
  it('a hit: swing at contact, impact and thump 30 ms later, a ring on a crit; scaled by speed', () => {
    const hit = beatCues({ e: 'hit', dmg: 9, crit: false, monsterHp: 5 }, st, { i: 7, speed: 1 })
    expect([at(hit, 'swing'), at(hit, 'impact'), at(hit, 'thump')]).toEqual([sec(120), sec(150), sec(150)])
    expect(at(beatCues({ e: 'hit', dmg: 9, crit: true, monsterHp: 0 }, st, { i: 7, speed: 2 }), 'critRing')).toBe(sec(120, 2))
    expect(hit.some((c: any) => c.sfx === 'critRing')).toBe(false)
  })
  it('pitches are within ±10 %, differ by layer and beat, and are the same on a replay', () => {
    const a = beatCues(hitEv, st, { i: 7, speed: 1 }), b = beatCues(hitEv, st, { i: 7, speed: 4 })
    for (const c of a) { expect(c.args[0].pitch).toBeGreaterThanOrEqual(0.9); expect(c.args[0].pitch).toBeLessThanOrEqual(1.1) }
    expect(a.map((c: any) => c.args[0].pitch)).toEqual(b.map((c: any) => c.args[0].pitch))
    expect(beatCues(hitEv, st, { i: 8, speed: 1 })[0].args[0].pitch).not.toBe(a[0].args[0].pitch)
    expect(a[0].args[0].pitch).not.toBe(a[1].args[0].pitch)
  })
  it('the monster rises at 0; Heavy Armour deadens the impact', () => {
    expect(names(beatCues({ e: 'monster' }, st, { i: 1, speed: 1 }))).toEqual(['rise', 'footstep', 'footstep', 'footstep', 'footstep'])
    const heavy = { ...st, soldier: { type: 1 } }
    expect(beatCues({ e: 'hit', dmg: 1, monsterHp: 5 }, heavy, { i: 1, speed: 1 }).find((c: any) => c.sfx === 'impact').args[0].heavy).toBe(true)
    expect(beatCues({ e: 'hit', dmg: 1, monsterHp: 5 }, st, { i: 1, speed: 1 }).find((c: any) => c.sfx === 'impact').args[0].heavy).toBeFalsy()
  })
  it("the kill looks ahead: stage fanfare at 300, the first chest's drop and landing at 530 / 830 (its reward waits: no coin yet); its own beat opens it and pays", () => {
    const kill = { e: 'kill', pay: 100, total: 100, streak: 1, mult: 100, ahead: { chests: ['gold', 'heal'], stage: 3 } }
    const k = beatCues(kill, st, { i: 3, speed: 1 })
    expect(at(k, 'stageUp')).toBe(sec(300)); expect(at(k, 'chestDrop')).toBe(sec(530)); expect(at(k, 'chestLand')).toBe(sec(830))
    expect(at(k, 'killChime')).toBe(0)
    expect(k.some((c: any) => c.sfx === 'coinIn')).toBe(false)
    expect(k.some((c: any) => c.sfx === 'streakUp')).toBe(false)
    expect(k.find((c: any) => c.sfx === 'chestDrop').args[0].kind).toBe('gold')
    expect(k.find((c: any) => c.sfx === 'chestLand').args[0].kind).toBe('gold')
    const hot = beatCues({ ...kill, streak: 4, mult: 300, ahead: { chests: [], stage: null } }, st, { i: 3, speed: 2 })
    // the streak's arpeggio as its rate multiplies the reward, the coin as the reward lands on TOTAL
    expect([at(hot, 'streakUp'), at(hot, 'coinIn')]).toEqual([sec(880, 2), sec(1810, 2)])
    expect(hot.find((c: any) => c.sfx === 'streakUp').args[0].n).toBe(3)
    expect(['stageUp', 'chestDrop', 'chestLand'].some((n) => hot.some((c: any) => c.sfx === n))).toBe(false)
    expect(beatCues({ e: 'gold', mult: 300, extra: 1, total: 1, dropped: true }, st, { i: 4, speed: 1 }).map((c: any) => c.sfx)).toEqual(['streakUp', 'chest'])
    const last = beatCues({ e: 'gold', mult: 300, extra: 1, total: 1, dropped: true, pays: true }, st, { i: 4, speed: 1 })
    expect([at(last, 'streakUp'), at(last, 'coinIn')]).toEqual([sec(860), sec(1690)])
    const heal = beatCues({ e: 'heal', amount: 60, soldierHp: 9, dropped: false }, st, { i: 5, speed: 2 })
    expect(names(heal)).toEqual(['chestDrop', 'chestLand', 'chest'])
    expect([at(heal, 'chestDrop'), at(heal, 'chestLand'), heal[2].args[1].at]).toEqual([0, sec(360, 2), sec(500, 2)])
    expect(heal[2].args[0]).toBe('heal')
  })
  it('a soft footstep on each footfall of a walk in, in real time at the beat\'s speed (Part 3 Task 9)', () => {
    const monster = { e: 'monster', tier: 1, config: 0, hp: 5 }
    const steps = (ev: any, speed = 1) => beatCues(ev, st, { i: 4, speed }).filter((c: any) => c.sfx === 'footstep').map((c: any) => c.args[0].at)
    for (const speed of [1, 2, 4]) expect(steps(monster, speed)).toEqual(walkOf(monster)!.steps.map((ms: number) => sec(ms, speed)))
    // the opening summon plays, and walks, at 1×
    const summon = { e: 'summon', from: [0, 1, 2], soldier: { level: 1, hpMult: 1 }, queued: false }
    expect(steps(summon, 4)).toEqual(walkOf(summon)!.steps.map((ms: number) => sec(ms)))
    expect(steps({ e: 'takeover', soldier: 2 })).toHaveLength(walkOf({ e: 'takeover' })!.steps.length)
    expect(steps({ e: 'hit', dmg: 1, monsterHp: 5 })).toEqual([])
    expect(typeof (sfxModule as any).footstep).toBe('function')
    // a late frame drops the footsteps it passed (never several at once); the rest of the beat's sounds move earlier
    const late = lateCues(monster, beatCues(monster, st, { i: 4, speed: 1 }), realMs(800), 1)
    expect(names(late)).toEqual(['rise', 'footstep', 'footstep'])
    expect(late.filter((c: any) => c.sfx === 'footstep').every((c: any) => c.args[0].at > 0)).toBe(true)
  })
  it("the counter and the fall have their L-xx cues at the cue table's times", () => {
    const c = beatCues({ e: 'counter', dmg: 3, soldierHp: 5 }, st, { i: 2, speed: 1 })
    expect([at(c, 'monsterAttack'), at(c, 'hurt')]).toEqual([0, sec(120)])
    expect(at(beatCues({ e: 'bossCounter', dmg: 3, soldierHp: 5 }, st, { i: 2, speed: 2 }), 'hurt')).toBe(sec(120, 2))
    expect(at(beatCues({ e: 'fall' }, st, { i: 2, speed: 1 }), 'soldierFall')).toBe(0)
  })
  it('old sounds keep their arguments', () => {
    expect(beatCues({ e: 'enterFeature', tier: 1 }, st, { i: 0, speed: 1 })).toEqual([{ sfx: 'rumble', args: [sec(2000)] }])
    expect(beatCues({ e: 'bossFall' }, st, { i: 0, speed: 1 })).toEqual([{ sfx: 'bossFall', args: [sec(2600)] }])
    expect(beatCues({ e: 'summon', soldier: { hpMult: BIG_BOOST } }, st, { i: 0, speed: 1 })).toEqual([{ sfx: 'boostBig', args: [] }])
    expect(beatCues({ e: 'summon', soldier: { hpMult: 1 } }, st, { i: 0, speed: 1 })).toEqual([{ sfx: 'summon', args: [] }])
    expect(beatCues({ e: 'end', total: 1 }, st, { i: 0, speed: 1 })).toEqual([])
  })
  it('every event that made a sound before still does, and only those', () => {
    const OLD = new Set('reels summon monster hit counter kill heal gold featureChest enterFeature fall legion boss bossHit bossCounter horn revive bossFall'.split(' '))
    const seen = new Set<string>()
    for (let seed = 1; seed <= 300; seed++) {
      const ev = annotate(playRound(RULES, seededDraw(seed), { record: true, reelDraw: seededDraw(seed + 1000) }).events!)
      let s = initialState()
      ev.forEach((e: any, i: number) => {
        const cues = beatCues(e, s, { i, speed: 1 })
        if (e.e === 'end') expect(cues.length > 0, 'end').toBe(!!e.big) // the big win's ticks and fanfares
        else if (e.e === 'exitFeature') expect(cues.length > 0, 'exitFeature').toBe(!!e.result) // the Feature result's
        else if (e.e !== 'takeover' && e.e !== 'summon') expect(cues.length > 0, e.e).toBe(OLD.has(e.e))
        if (e.e === 'summon') expect(cues.length > 0).toBe(true)
        for (const c of cues) expect(typeof c.sfx).toBe('string')
        seen.add(e.e)
        s = apply(s, e)
      })
    }
    expect(seen.has('kill') && seen.has('hit') && seen.has('counter')).toBe(true)
  })
  it('a reels beat: lever, drone, three stops in rising pitch, then the verdict sound', () => {
    const ms = beatAt
    const run = (cells: number[], extra = {}, speed = 1) => beatCues({ e: 'reels', cells, ...extra }, st, { i: 3, speed })
    const empty = run([0, 1, 2, 1, 2, 4, 5, 0, 4])
    expect(names(empty)).toEqual(['leverPull', 'reelDrone', 'reelStop', 'reelStop', 'reelStop', 'emptySpin'])
    expect(empty.map((c: any) => Math.round(c.args[0].at * 1000 / PACE))).toEqual([0, 150, 950, 1150, 1350, 1470])
    expect(empty.filter((c: any) => c.sfx === 'reelStop').map((c: any) => c.args[0].col)).toEqual([0, 1, 2])
    expect(empty[1].args[0].sec).toBeCloseTo(sec(1320), 6)
    // musical notes keep pitch 1 so the stops rise (C3 < E3 < G3)
    const stopsArgs = empty.filter((c: any) => c.sfx === 'reelStop').map((c: any) => c.args[0])
    expect(stopsArgs.map((a: any) => a.pitch)).toEqual([1, 1, 1])
    const notes = [130.81, 164.81, 196]
    const freqs = stopsArgs.map((a: any) => notes[a.col] * a.pitch)
    expect(freqs[0]).toBeLessThan(freqs[1]); expect(freqs[1]).toBeLessThan(freqs[2])
    const miss = run([3, 3, 0, 1, 2, 4, 2, 0, 4])
    expect(ms(miss, 'nearMissRiser')).toEqual([1150])
    expect(ms(miss, 'nearMissFail')).toEqual([2550])
    expect(miss.find((c: any) => c.sfx === 'nearMissFail').args[0].pitch).toBe(1)
    expect(ms(miss, 'reelStop')).toEqual([950, 1150, 2550])
    expect(names(miss)).not.toContain('emptySpin')
    // a soldier near miss sounds as a crystal one
    const soldierMiss = run([0, 0, 4, 1, 2, 5, 1, 2, 4])
    expect(ms(soldierMiss, 'reelStop')).toEqual([950, 1150, 2550])
    expect(ms(soldierMiss, 'nearMissRiser')).toEqual([1150])
    expect(ms(soldierMiss, 'nearMissFail')).toEqual([2550])
    expect(names(soldierMiss)).not.toContain('emptySpin')
    expect(ms(run([0, 0, 4, 1, 2, 5, 1, 2, 4], { world: 'feature' }), 'reelStop')).toEqual([950, 1150, 1350])
    expect(names(run([0, 1, 2, 0, 4, 4, 0, 2, 1]))).not.toContain('emptySpin')
    const nudge = run([0, 0, 0, 1, 2, 4, 2, 1, 4]) // a nudge win
    expect(names(nudge)).not.toContain('emptySpin')
    // the nudge's slide lands on a fourth stop note: column 3's, at TL.spin.nudge[1]
    expect(ms(nudge, 'reelStop')).toEqual([950, 1150, 1350, 1650])
    expect(nudge.filter((c: any) => c.sfx === 'reelStop').map((c: any) => [c.args[0].col, c.args[0].pitch])).toEqual([[0, 1], [1, 1], [2, 1], [2, 1]])
    expect(ms(run([0, 1, 2, 0, 4, 5, 0, 1, 2]), 'reelStop')).toEqual([950, 1150, 1350]) // a column line: no nudge
    const crystals = run([3, 0, 3, 1, 3, 4, 2, 4, 1])
    expect(ms(crystals, 'countTick')).toEqual([1470, 1590, 1710])
    expect(crystals.filter((c: any) => c.sfx === 'countTick').map((c: any) => c.args[0].k)).toEqual([0, 1, 2])
    expect(crystals.filter((c: any) => c.sfx === 'countTick').every((c: any) => c.args[0].pitch === 1)).toBe(true)
    expect(ms(crystals, 'crystalFeature')).toEqual([1470 + 240 + 700])
    expect(names(crystals)).not.toContain('emptySpin')
    // a feature-world reels beat: no near miss, no crystals
    const fm = run([3, 3, 0, 1, 2, 4, 2, 0, 4], { world: 'feature' })
    expect(names(fm)).toEqual(['leverPull', 'reelDrone', 'reelStop', 'reelStop', 'reelStop', 'emptySpin'])
    expect(names(run([3, 0, 3, 1, 3, 4, 2, 4, 1], { world: 'feature' }))).not.toContain('countTick')
    expect(names(beatCues({ e: 'reels' }, st, { i: 0, speed: 1 }))).not.toContain('reels')
  })
  it('a normal summon: a tick per framed cell, whoosh, flight, landing; level 3 adds levelThree', () => {
    const ms = beatAt
    const sum = (level: number, from: number[], speed = 1) => beatCues({ e: 'summon', from, soldier: { level, hpMult: 1 } }, st, { i: 2, speed })
    const a = sum(1, [0, 1, 2])
    expect(names(a)).toEqual(['countTick', 'countTick', 'countTick', 'orbWhoosh', 'orbFly', 'summonLand', 'footstep', 'footstep', 'footstep', 'footstep'])
    expect(a.filter((c: any) => c.sfx === 'countTick').map((c: any) => c.args[0].k)).toEqual([0, 1, 2])
    expect(ms(a, 'countTick')).toEqual([0, 120, 240])
    expect(a.filter((c: any) => c.sfx === 'countTick').every((c: any) => c.args[0].pitch === 1)).toBe(true)
    expect(['summonLand', 'levelThree'].every((n) => a.concat(sum(3, [0, 1, 2])).filter((c: any) => c.sfx === n).every((c: any) => c.args[0].pitch === 1))).toBe(true)
    expect(ms(a, 'orbWhoosh')).toEqual([940])
    expect(ms(a, 'orbFly')).toEqual([1240])
    // at the landing (the drop's end: the scene's shake, flash, ring and banner), not the drop's start
    expect(ms(a, 'summonLand')).toEqual([1910])
    expect(ms(a, 'summonLand')).toEqual([summonMoments({ e: 'summon', from: [0, 1, 2], soldier: { level: 1 } }).land])
    expect(a.find((c: any) => c.sfx === 'summonLand').args[0].level).toBe(1)
    const l3 = sum(3, [0, 1, 2, 3, 4, 5, 6, 7, 8])
    expect(ms(l3, 'orbWhoosh')).toEqual([960 + 700])
    expect(ms(l3, 'orbFly')).toEqual([960 + 700 + 300 + 320])
    expect(ms(l3, 'summonLand')).toEqual([960 + 700 + 300 + 320 + 1000 + 220])
    expect(ms(l3, 'levelThree')).toEqual([960 + 700 + 300 + 320 + 1000 + 220])
    expect(ms(l3, 'levelThree')).toEqual([summonMoments({ e: 'summon', from: [0, 1, 2, 3, 4, 5, 6, 7, 8], soldier: { level: 3 } }).land])
    expect(names(a)).not.toContain('summon')
    expect(names(a)).not.toContain('levelThree')
  })
  it('a Feature Spin summon keeps its old sounds', () => {
    const feat = { ...st, legion: true, world: 'feature', coffins: 0 }
    expect(beatCues({ e: 'summon', soldier: { hpMult: 1 }, queued: false }, feat, { i: 0, speed: 1 }).filter((c: any) => c.sfx !== 'footstep')).toEqual([{ sfx: 'summon', args: [] }])
    expect(names(beatCues({ e: 'summon', soldier: { hpMult: 1 }, queued: true }, feat, { i: 0, speed: 1 }))).toEqual(['summon'])
  })
  it('speed divides every at of a battle beat; a spin\'s and a summon\'s are their 1× times at every speed (Task 4b)', () => {
    const reels = { e: 'reels', cells: [3, 0, 3, 1, 3, 4, 2, 4, 1] }
    const one = beatCues(reels, st, { i: 3, speed: 1 })
    expect(one.length).toBeGreaterThan(3)
    for (const speed of [2, 4]) expect(beatCues(reels, st, { i: 3, speed })).toEqual(one)
    const summon = { e: 'summon', from: [0, 1, 2], soldier: { level: 2, hpMult: 1 } }
    const s1 = beatCues(summon, st, { i: 2, speed: 1 })
    expect(beatCues(summon, st, { i: 2, speed: 4 })).toEqual(s1)
    const hit = { e: 'hit', dmg: 9, crit: true, monsterHp: 5 }
    const h1 = beatCues(hit, st, { i: 7, speed: 1 })
    const h4 = beatCues(hit, st, { i: 7, speed: 4 })
    expect(h4.map((c: any) => c.sfx)).toEqual(h1.map((c: any) => c.sfx))
    h1.forEach((c: any, k: number) => expect(h4[k].args[0].at).toBeCloseTo(c.args[0].at / 4, 9))
    // a Reinforcement's summon is the battle's: the same sounds at every speed, its timed ones (it has a walk's
    // footsteps once it is the front soldier) at a quarter of the 1× times; an opening summon's keep their 1× times
    const front = { e: 'summon', world: 'feature', queued: false, soldier: { id: 4, type: 0, level: 1, hp: 100, atk: 10, hpMult: 200, atkMult: 200 } }
    const steps = (ev: any, speed: number) => beatCues(ev, st, { i: 5, speed }).filter((c: any) => c.sfx === 'footstep').map((c: any) => c.args[0].at)
    expect(steps(front, 1).length).toBeGreaterThan(0)
    expect(steps(front, 4)).toEqual(steps(front, 1))
    steps({ ...front, reinforcement: true }, 4).forEach((at: number, k: number) => expect(at).toBeCloseTo(steps(front, 1)[k] / 4, 9))
    expect(steps({ ...front, reinforcement: true }, 4)).toHaveLength(steps(front, 1).length)
    expect(names(beatCues({ ...front, queued: true, reinforcement: true }, st, { i: 5, speed: 4 }))).toEqual(['summon'])
    // the rumble of a Feature entry (an untimed length) is not the battle's
    const kill = { e: 'kill', pay: 100, total: 100, streak: 1, mult: 100, ahead: { chests: ['gold'], stage: null } }
    const k1 = beatCues(kill, st, { i: 3, speed: 1 })
    beatCues(kill, st, { i: 3, speed: 2 }).forEach((c: any, k: number) => expect(c.args[0].at).toBeCloseTo(k1[k].args[0].at / 2, 9))
    expect(beatCues({ e: 'enterFeature', tier: 1 }, st, { i: 0, speed: 4 })).toEqual([{ sfx: 'rumble', args: [2] }])
    expect(beatCues({ e: 'bossFall' }, st, { i: 0, speed: 4 })).toEqual([{ sfx: 'bossFall', args: [sec(2600, 4)] }])
  })
  it('every sfx a cue names is an export of src/sfx.js', () => {
    const used = new Set<string>()
    for (let seed = 1; seed <= 300; seed++) {
      const ev = annotate(playRound(RULES, seededDraw(seed), { record: true, reelDraw: seededDraw(seed + 1000) }).events!)
      let s = initialState()
      ev.forEach((e: any, i: number) => {
        for (const c of beatCues(e, s, { i, speed: 1 })) used.add(c.sfx)
        s = apply(s, e)
      })
    }
    expect(used.size).toBeGreaterThan(10)
    for (const n of used) expect(typeof (sfxModule as any)[n], n).toBe('function')
  })
  it('lagCues: a frame that came d ms late moves every cue d ms earlier, never before 0', () => {
    const kill = beatCues({ e: 'kill', pay: 1, total: 1, streak: 1, mult: 100, ahead: { chests: ['gold'], stage: null } }, st, { i: 3, speed: 1 })
    // d is real ms (the player's clock), as the cues' `at` are real seconds: no PACE on it
    const late = lagCues(kill, 300)
    expect(late.map((c: any) => c.sfx)).toEqual(kill.map((c: any) => c.sfx))
    expect(at(late, 'killChime')).toBe(0)
    expect(at(late, 'chestDrop')).toBeCloseTo(sec(530) - 0.3, 6)
    expect(at(late, 'chestLand')).toBeCloseTo(sec(830) - 0.3, 6)
    expect(at(kill, 'chestLand')).toBe(sec(830)) // the input is untouched
    expect(at(lagCues(kill, 900), 'chestDrop')).toBe(0) // clamped
    // a chest's own `at` is its second argument
    const heal = lagCues(beatCues({ e: 'heal', amount: 1, soldierHp: 1, dropped: false }, st, { i: 5, speed: 1 }), 100)
    expect(heal[2].args[1].at).toBeCloseTo(sec(500) - 0.1, 6)
    // no lag, or old sounds without a time: as they were
    expect(lagCues(kill, 0)).toEqual(kill)
    expect(lagCues([{ sfx: 'reels', args: [1.4] }], 50)).toEqual([{ sfx: 'reels', args: [1.4] }])
  })
})

describe('the big win\'s sounds', () => {
  const end = annotate([{ e: 'end', total: 381.62 * PAY_UNIT, normal: 0, feature: 0, capped: false, spent: PAY_UNIT }])[0]
  const plan = bigWinPlan(0, 381.62, 1)
  it('a tick about every 90 beat ms of the count, and a fanfare per tier at the ms its value crosses it (real time: realMs)', () => {
    const cues = beatCues(end, st, { i: 9, speed: 1 })
    const ticks = cues.filter((c: any) => c.sfx === 'bigWinTick')
    expect(Math.abs(ticks.length - plan.count / 90)).toBeLessThanOrEqual(1)
    expect(ticks.every((c: any) => c.args[0].at * 1000 < realMs(plan.count) + 1e-6)).toBe(true)
    expect(ticks[1].args[0].at).toBeCloseTo(realMs(90) / 1000, 9)
    const tiers = cues.filter((c: any) => c.sfx === 'bigWinTier')
    const ups = bigWinUps(end.big, plan)
    expect(tiers.map((c: any) => c.args[0].tier)).toEqual([0, 1, 2])
    tiers.forEach((c: any, k: number) => expect(c.args[0].at).toBeCloseTo(realMs(ups[k].ms) / 1000, 6))
    // 2× and 4×: the big win always plays at 1× (Task 4b): the same ticks and fanfares, at the same times
    expect(beatCues(end, st, { i: 9, speed: 2 })).toEqual(cues)
    expect(beatCues(end, st, { i: 9, speed: 4 })).toEqual(cues)
    // a plain end: none of it
    expect(beatCues({ e: 'end', total: 2 * PAY_UNIT, normal: 0, feature: 0, capped: false, spent: PAY_UNIT }, st, { i: 9, speed: 1 })).toEqual([])
  })
  it('lateCues: a big win that started late drops the sounds it missed (no burst of ticks); other beats move theirs earlier', () => {
    const cues = beatCues(end, st, { i: 9, speed: 1 })
    const over = 2000 // real ms: the frame came 2 s after the beat's start (a hidden tab)
    const late = lateCues(end, cues, over, 1)
    expect(late).toEqual(cuesFrom(cues, over))
    expect(late.filter((c: any) => c.args[0].at === 0).length).toBeLessThanOrEqual(1) // never ~20 ticks at once
    expect(late.length).toBeLessThan(cues.length)
    // a kill keeps lagCues: every cue, moved earlier, none before 0
    const kill = { e: 'kill', pay: 1, total: 1, streak: 1, mult: 100, ahead: { chests: ['gold'], stage: null } }
    const kc = beatCues(kill, st, { i: 3, speed: 1 })
    expect(lateCues(kill, kc, 200, 1)).toEqual(lagCues(kc, 200))
    expect(lateCues(end, cues, 0, 1)).toEqual(cues)
  })
  it("lateCues: an overlay beat that starts a few ms into a frame (they always do) keeps the sounds it opens with", () => {
    const hero = { id: 1, type: 1, level: 1, hp: 2_304, atk: 1_056, hpMult: 600, atkMult: 800, strength: 120, revived: false }
    const wheel = playbackBeats([{ e: 'enterFeature', tier: 3 }, { e: 'legion', tier: 3, count: 1, strength: 120 }, { e: 'summon', world: 'feature', soldier: hero, queued: false }]).at(-1)
    const wc = beatCues(wheel, st, { i: 2, speed: 1 })
    expect(wheel.e).toBe('empower')
    expect(wc[0]).toMatchObject({ sfx: 'wheelTick', args: [{ at: 0 }] }) // the rings turn from its first frame
    const cues = beatCues(end, st, { i: 9, speed: 1 })
    expect(cues[0]).toMatchObject({ sfx: 'bigWinTick', args: [{ at: 0 }] })
    for (const ms of [3, 14, 60]) {
      const late = lateCues(wheel, wc, ms, 1)
      expect(late[0], `${ms} ms`).toEqual(wc[0])
      expect(late.slice(1), `${ms} ms`).toEqual(cuesFrom(wc.slice(1), ms))
      const big = lateCues(end, cues, ms, 1)
      expect(big[0], `${ms} ms`).toEqual(cues[0])
      expect(big.slice(1), `${ms} ms`).toEqual(cuesFrom(cues.slice(1), ms)) // the rest on its time: no two ticks at once
    }
    // a frame really late (a hidden tab) has missed them
    expect(lateCues(wheel, wc, 100, 1)).toEqual(cuesFrom(wc, 100))
  })
  it('cuesFrom: after a tap jumps `ms` real ms into the beat, only the cues from there on play, moved that much earlier', () => {
    const cues = beatCues(end, st, { i: 9, speed: 1 })
    const rest = cuesFrom(cues, realMs(plan.count))
    expect(rest).toEqual([])
    const mid = cuesFrom(cues, 1000)
    expect(mid.length).toBeGreaterThan(0)
    expect(mid.every((c: any) => c.args[0].at >= 0)).toBe(true)
    expect(mid.length).toBe(cues.filter((c: any) => c.args[0].at >= 1).length)
    expect(cuesFrom(cues, 0)).toEqual(cues)
  })
})

describe('MAX WIN\'s sounds', () => {
  const max = annotate([{ e: 'end', total: 5000 * PAY_UNIT, normal: 0, feature: 0, capped: true, spent: PAY_UNIT }])[0]
  const ms = (cs: any[], name: string, speed = 1) => cs.filter((c) => c.sfx === name).map((c) => Math.round(c.args[0].at * 1000 * speed / PACE))
  it('the slam at 750 ms, a tick every 90 ms of the count (1900–3500), the fanfare at 3500, thunder on each step with bolts', () => {
    const cues = beatCues(max, st, { i: 40, speed: 1 })
    expect(ms(cues, 'maxWinSlam')).toEqual([750])
    const ticks = ms(cues, 'maxWinCount')
    expect(ticks[0]).toBe(MAXWIN.count[0])
    expect(ticks.every((t: number) => t >= 1900 && t < 3500)).toBe(true)
    expect(Math.abs(ticks.length - 1600 / 90)).toBeLessThanOrEqual(1)
    expect(ms(cues, 'maxWinDone')).toEqual([3500])
    const storm = Array.from({ length: 225 }, (_, k) => k).filter((k) => k * 60 < 13_500 && maxWinBolts(max, k)).map((k) => k * 60)
    expect(storm.length).toBeGreaterThan(15)
    expect(ms(cues, 'thunder')).toEqual(storm)
    // 2× and 4×: MAX WIN always plays at 1× (Task 4b)
    for (const speed of [2, 4]) expect(beatCues(max, st, { i: 40, speed })).toEqual(cues)
    for (const n of new Set(names(cues))) expect(typeof (sfxModule as any)[n], n).toBe('function')
    // a big win or a plain end: none of it
    const big = annotate([{ e: 'end', total: 381.62 * PAY_UNIT, normal: 0, feature: 0, capped: false, spent: PAY_UNIT }])[0]
    expect(names(beatCues(big, st, { i: 9, speed: 1 })).some((n: string) => /^maxWin|^thunder/.test(n))).toBe(false)
  })
  it('a tap to the count\'s end keeps the fanfare and what follows; a late start drops what it missed', () => {
    const cues = beatCues(max, st, { i: 40, speed: 2 })
    const rest = cuesFrom(cues, realMs(3500)) // at 1×, whatever the button says
    expect(names(rest)).toContain('maxWinDone')
    expect(names(rest)).not.toContain('maxWinCount')
    expect(names(rest)).not.toContain('maxWinSlam')
    expect(rest.find((c: any) => c.sfx === 'maxWinDone').args[0].at).toBeCloseTo(0, 9)
    expect(lateCues(max, cues, 3600, 2)).toEqual(cuesFrom(cues, 3600))
  })
})

describe('the Feature result\'s sounds', () => {
  const feature = (cleared: boolean, win: number, spent = PAY_UNIT) => {
    const fall = cleared ? [{ e: 'bossFall', prize: 11_010_000, treasure: 200, pay: 22_020_000, total: 22_020_000 + win * PAY_UNIT }] : []
    const total = (cleared ? 22_020_000 : 0) + win * PAY_UNIT
    return annotate([
      { e: 'enterFeature', tier: 3 },
      { e: 'kill', pay: win * PAY_UNIT, total: win * PAY_UNIT, streak: 1, mult: 100 },
      ...fall,
      { e: 'exitFeature', cleared, kills: 1, quota: 35, bossHp: cleared ? 0 : 3_210, bossMaxHp: 26_090 },
      { e: 'end', total, normal: 0, feature: total, capped: false, spent },
    ]).find((e: any) => e.e === 'exitFeature')
  }
  it('cleared: the big win first, then a pop per row, a tick per flip step, the settle chime, the count\'s ticks and the COLLECT bell', () => {
    const ex = feature(true, 73.4)
    const plan = bigWinPlan(0, 2275.4, 1)
    const cues = beatCues(ex, st, { i: 40, speed: 1 })
    const base = plan.len
    const ticks = beatAt(cues, 'bigWinTick')
    // the big win's ticks over its count, then TOTAL WIN's over 3350–5150 after it
    expect(ticks.filter((ms: number) => ms < plan.count).length).toBeGreaterThan(10)
    const countTicks = ticks.filter((ms: number) => ms >= base)
    expect(countTicks[0]).toBe(base + 3350)
    expect(countTicks.every((ms: number) => ms < base + 5150)).toBe(true)
    expect(Math.abs(countTicks.length - 1800 / 90)).toBeLessThanOrEqual(1)
    expect(beatAt(cues, 'bigWinTier').length).toBe(4)
    expect(beatAt(cues, 'resultRow')).toEqual([500, 850, 1200, 3000, 3350].map((ms) => base + ms))
    expect(beatAt(cues, 'treasureFlip')).toEqual(treasureSteps().map((ms: number) => base + ms))
    expect(beatAt(cues, 'treasureSettle')).toEqual([base + 2600])
    expect(beatAt(cues, 'collect')).toEqual([base + RESULT.cleared.collect])
    // 4×: the big win counts in full and the result plays at 1× (Task 4b)
    const four = beatCues(ex, st, { i: 40, speed: 4 })
    expect(four).toEqual(cues)
    expect(at(four, 'collect')).toBeCloseTo(realMs(plan.len + 5350) / 1000, 9)
  })
  it('failed, under 10×: no big win; rows at 500 and 850, TOTAL WIN from 1200, COLLECT at 3200', () => {
    const ex = feature(false, 4.5)
    expect(ex.result.big).toBeNull()
    const cues = beatCues(ex, st, { i: 40, speed: 1 })
    expect(beatAt(cues, 'resultRow')).toEqual([500, 850, 1200])
    expect(beatAt(cues, 'treasureFlip')).toEqual([])
    expect(beatAt(cues, 'treasureSettle')).toEqual([])
    expect(beatAt(cues, 'bigWinTier')).toEqual([])
    expect(beatAt(cues, 'bigWinTick')[0]).toBe(1200)
    expect(beatAt(cues, 'bigWinTick').every((ms: number) => ms < 3000)).toBe(true)
    expect(beatAt(cues, 'collect')).toEqual([3200])
    // a late start drops what it missed (an overlay beat), and a V6.1 exitFeature has no sound
    expect(lateCues(ex, cues, realMs(2000), 1)).toEqual(cuesFrom(cues, realMs(2000)))
    expect(beatCues({ e: 'exitFeature' }, st, { i: 4, speed: 1 })).toEqual([])
  })
})

describe('the enhancement wheel and the power-up (Part 3 Task 8)', () => {
  /** A later soldier's beat as in a round older than the shared power-up (2026-12-19), when each drew its own: with its own wheel. */
  const own = (b: any) => { if (!b.power?.shared) return b; const { shared: _, ...power } = b.power; return { ...b, power } }
  /** The `empower` beat playbackBeats makes of annotate's waiting first summon (its state: whatever stood before). */
  const emp = (b: any) => (b.waits ? { e: 'empower', world: 'feature', soldier: b.soldier, power: b.power } : b)
  const hero = (id: number, extra: object = {}) =>
    ({ id, type: 1, level: 1, hp: 2_304, atk: 1_056, hpMult: 1_200, atkMult: 800, strength: 120, revived: false, ...extra })
  const a = annotate([{ e: 'enterFeature', tier: 3 }, { e: 'legion', tier: 3, count: 2, strength: 120 },
    { e: 'summon', world: 'feature', soldier: hero(1), queued: false }, { e: 'summon', world: 'feature', soldier: hero(2), queued: true },
    { e: 'fall', soldier: 1 }, { e: 'takeover', soldier: 2 }]).map(own).map(emp)
  const full = a[2]
  const cuesOf = (i: number, speed = 1) => beatCues(a[i], stateAt(a, i - 1), { i, speed })
  /** The real-time `at`s of each `name` cue, in beat ms at `speed`. */
  const beatMsOf = (cs: any[], name: string, speed = 1) => cs.filter((c) => c.sfx === name).map((c) => Math.round((c.args[0].at * 1000 * speed) / PACE))

  it('the full one: a tick on each stud step while a ring turns, a thunk per ring, a whoosh per token, a rising chime as each arrives, the fanfare at READY', () => {
    const c = cuesOf(2)
    const ticks = beatMsOf(c, 'wheelTick')
    expect(ticks).toHaveLength(40)
    expect(ticks[0]).toBe(0)
    expect(ticks.every((ms, k) => ms === 120 * k)).toBe(true)
    expect(ticks.at(-1)).toBeLessThan(4800)
    expect(beatMsOf(c, 'wheelStop')).toEqual([3600, 4800])
    expect(beatMsOf(c, 'tokenIn')).toEqual([6300, 8100, 10_000])
    expect(beatMsOf(c, 'powerUp')).toEqual([6850, 8650, 10_550])
    expect(c.filter((x: any) => x.sfx === 'powerUp').map((x: any) => x.args[0].k)).toEqual([0, 1, 2]) // pitched up per token
    expect(beatMsOf(c, 'readyFanfare')).toEqual([11_250])
    // a token's whoosh lasts its drop in real time: 275 beat ms, TL.power.enter (the short one's is 550)
    expect(c.find((x: any) => x.sfx === 'tokenIn').args[0].sec).toBeCloseTo(sec(275), 9)
    expect(cuesOf(5).find((x: any) => x.sfx === 'tokenIn').args[0].sec).toBeCloseTo(sec(TL.power.short.enter), 9)
    // no big-boost bells (the tokens show the boost)
    expect(names(c)).not.toContain('boostBig')
    // the opening summon always plays at 1× (Task 4b)
    expect(cuesOf(2, 4)).toEqual(c)
  })

  it('the short one: the wheel at double speed, the three tokens together, no fanfare, at the takeover\'s (battle) speed', () => {
    for (const speed of [1, 2, 4]) {
      const c = cuesOf(5, speed)
      const ticks = beatMsOf(c, 'wheelTick', speed)
      expect(ticks).toHaveLength(40)
      expect(ticks.every((ms, k) => Math.abs(ms - 60 * k) <= 1), `${speed}×`).toBe(true)
      expect(beatMsOf(c, 'wheelStop', speed)).toEqual([1800, 2400])
      expect(beatMsOf(c, 'tokenIn', speed)).toEqual([3150, 3150, 3150])
      expect(beatMsOf(c, 'powerUp', speed)).toEqual([4250, 4250, 4250])
      expect(names(c)).not.toContain('readyFanfare')
      expect(names(c)).not.toContain('boostBig')
    }
    // at 4×: a quarter of the 1× times
    cuesOf(5, 4).forEach((x: any, k: number) => expect(x.args[0].at).toBeCloseTo(cuesOf(5, 1)[k].args[0].at / 4, 9))
  })

  it('a later soldier with the first one\'s power-up: no wheel sounds, its tokens at once', () => {
    const b = annotate([{ e: 'enterFeature', tier: 3 }, { e: 'legion', tier: 3, count: 2, strength: 120 },
      { e: 'summon', world: 'feature', soldier: hero(1), queued: false }, { e: 'summon', world: 'feature', soldier: hero(2), queued: true },
      { e: 'fall', soldier: 1 }, { e: 'takeover', soldier: 2 }])
    const c = beatCues(b[5], stateAt(b, 4), { i: 5, speed: 1 })
    expect(names(c).filter((n: string) => n.startsWith('wheel'))).toEqual([])
    expect(beatMsOf(c, 'tokenIn')).toEqual([0, 0, 0])
    expect(beatMsOf(c, 'powerUp')).toEqual([1100, 1100, 1100])
  })

  it('a LEGION token below ×1 whooshes in but has no chime, full and short', () => {
    const b = annotate([{ e: 'enterFeature', tier: 3 }, { e: 'legion', tier: 3, count: 2, strength: 87 },
      { e: 'summon', world: 'feature', soldier: hero(1, { strength: 87 }), queued: false }, { e: 'summon', world: 'feature', soldier: hero(2, { strength: 87 }), queued: true },
      { e: 'fall', soldier: 1 }, { e: 'takeover', soldier: 2 }]).map(own).map(emp)
    const of = (i: number) => beatCues(b[i], stateAt(b, i - 1), { i, speed: 1 })
    expect(beatMsOf(of(2), 'tokenIn')).toEqual([6300, 8100, 10_000])
    expect(beatMsOf(of(2), 'powerUp')).toEqual([6850, 8650])
    expect(beatMsOf(of(2), 'readyFanfare')).toEqual([11_250])
    expect(beatMsOf(of(5), 'tokenIn')).toEqual([3150, 3150, 3150])
    expect(beatMsOf(of(5), 'powerUp')).toEqual([4250, 4250])
  })

  it('a late start or a tap drops the sounds it passed (the beat has tap marks), never a burst of ticks', () => {
    expect(tapMarks(full)).toEqual([5100, 6300, 11_250, 14_050])
    const c = cuesOf(2)
    const late = lateCues(full, c, realMs(5000), 1)
    expect(late.filter((x: any) => x.sfx === 'wheelTick')).toEqual([])
    expect(late.filter((x: any) => x.sfx === 'powerUp')).toHaveLength(3)
    expect(cuesFrom(c, realMs(11_250)).map((x: any) => x.sfx)).toEqual(['readyFanfare', ...Array(10).fill('footstep')]) // (about 125 ms a step)
  })

  it('every sound is an export of src/sfx.js', () => {
    for (const n of ['wheelTick', 'wheelStop', 'tokenIn', 'powerUp', 'readyFanfare']) expect(typeof (sfxModule as any)[n], n).toBe('function')
  })
})
