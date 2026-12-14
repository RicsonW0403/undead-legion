// The Boss fight's pacing (src/battle.js) on a fake clock and a fake page visibility: the Auto / Manual Battle choice,
// the Strike, their deadlines (visible time only), and the rounds that never ask.

import { describe, expect, it } from 'vitest'
// @ts-expect-error plain JS module without types
import { CHOICE_MS, createBattle, STRIKE_MS } from '../src/battle.js'

const BOSS = { e: 'boss', tier: 1, hp: 26_090, counter: 300 }
const HIT = { e: 'bossHit', soldier: 1, dmg: 120, bossHp: 25_970 }

function rig() {
  let clock = 0
  let hidden = false
  const battle = createBattle({ now: () => clock, hidden: () => hidden })
  return {
    battle,
    /** Advances the clock by `ms` (no tick). */
    wait(ms: number) { clock += ms },
    /** Advances the clock by `ms` in frames of 16 ms, ticking each; true once a tick says a deadline passed. */
    run(ms: number) {
      let passed = false
      for (let left = ms; left > 0; left -= 16) {
        clock += Math.min(16, left)
        if (battle.tick()) passed = true
      }
      return passed
    },
    hide(h: boolean) { hidden = h },
  }
}

describe('createBattle', () => {
  it('a spin round holds before the boss event (the Lord not yet shown) with the choice open for 15 s', () => {
    const r = rig()
    r.battle.begin('spin', false)
    expect(r.battle.view).toEqual({ phase: 'none', mode: null, leftMs: 0 })
    expect(r.battle.holdBefore({ e: 'legion', count: 3, strength: 87 })).toBe(false)
    expect(r.battle.holdBefore(BOSS)).toBe(true)
    expect(r.battle.view).toEqual({ phase: 'choosing', mode: null, leftMs: CHOICE_MS })
    expect(CHOICE_MS).toBe(15_000)
    expect(r.run(5000)).toBe(false)
    expect(r.battle.view.phase).toBe('choosing')
    expect(r.battle.view.leftMs).toBe(10_000)
  })

  it('choosing Manual Battle holds every bossHit until strike(), or 8 s', () => {
    const r = rig()
    r.battle.begin('spin', false)
    r.battle.holdBefore(BOSS)
    r.run(3000)
    // Manual releases the boss beat at once (the Lord appears); no Strike is pending until the first bossHit
    expect(r.battle.choose('manual')).toBe(true)
    expect(r.battle.view).toEqual({ phase: 'none', mode: 'manual', leftMs: 0 })
    expect(r.battle.strike()).toBe(false) // nothing pending: a Strike never only raises the Lord
    expect(r.battle.holdBefore({ e: 'summon', soldier: { id: 4 }, queued: true })).toBe(false)
    // beats play between holds: a new hold starts its own 8 s from when it opens
    r.wait(5000)
    expect(r.battle.holdBefore(HIT)).toBe(true)
    expect(r.battle.view).toEqual({ phase: 'strike', mode: 'manual', leftMs: STRIKE_MS })
    expect(STRIKE_MS).toBe(8000)
    expect(r.battle.strike()).toBe(true) // the first Strike lands the first hit
    expect(r.battle.view).toEqual({ phase: 'none', mode: 'manual', leftMs: 0 })
    expect(r.battle.strike()).toBe(false)
    expect(r.battle.holdBefore(HIT)).toBe(true)
    expect(r.battle.view).toEqual({ phase: 'strike', mode: 'manual', leftMs: STRIKE_MS })
    expect(r.battle.strike()).toBe(true)
    expect(r.battle.holdBefore({ e: 'bossCounter', soldier: 1, dmg: 300, hp: 0 })).toBe(false)
    // no Strike: released after 8 s
    expect(r.battle.holdBefore(HIT)).toBe(true)
    expect(r.run(STRIKE_MS - 16)).toBe(false)
    expect(r.battle.view.phase).toBe('strike')
    expect(r.run(16)).toBe(true)
    expect(r.battle.view).toEqual({ phase: 'none', mode: 'manual', leftMs: 0 })
    expect(r.battle.holdBefore(HIT)).toBe(true)
  })

  it('choosing Auto Battle releases and holds no bossHit for the rest of that fight', () => {
    const r = rig()
    r.battle.begin('spin', false)
    r.battle.holdBefore(BOSS)
    expect(r.battle.choose('auto')).toBe(true)
    expect(r.battle.view).toEqual({ phase: 'none', mode: 'auto', leftMs: 0 })
    for (let k = 0; k < 5; k++) expect(r.battle.holdBefore(HIT)).toBe(false)
    expect(r.battle.strike()).toBe(false)
    expect(r.battle.choose('manual')).toBe(false) // no choice open: nothing changes
    expect(r.battle.view.mode).toBe('auto')
    expect(r.battle.holdBefore(HIT)).toBe(false)
  })

  it('a second Boss fight in the same round (a later Feature Spin) asks again', () => {
    const r = rig()
    r.battle.begin('spin', false)
    r.battle.holdBefore(BOSS)
    r.battle.choose('auto')
    expect(r.battle.holdBefore(HIT)).toBe(false)
    expect(r.battle.holdBefore(BOSS)).toBe(true)
    expect(r.battle.view).toEqual({ phase: 'choosing', mode: null, leftMs: CHOICE_MS })
    expect(r.battle.choose('manual')).toBe(true)
    expect(r.battle.holdBefore(HIT)).toBe(true)
    r.battle.strike()
    // and a third after a Manual one: never remembered
    expect(r.battle.holdBefore(BOSS)).toBe(true)
    expect(r.battle.view.mode).toBeNull()
  })

  it('15 s with no choice is Auto Battle', () => {
    const r = rig()
    r.battle.begin('replay', false)
    r.battle.holdBefore(BOSS)
    expect(r.run(CHOICE_MS - 16)).toBe(false)
    expect(r.battle.view.phase).toBe('choosing')
    expect(r.run(16)).toBe(true)
    expect(r.battle.view).toEqual({ phase: 'none', mode: 'auto', leftMs: 0 })
    expect(r.battle.holdBefore(HIT)).toBe(false)
    expect(r.battle.tick()).toBe(false)
  })

  it('a watch round, or one started by Auto, is Auto Battle from the start: no hold', () => {
    for (const [kind, auto] of [['watch', false], ['spin', true], ['watch', true]] as const) {
      const r = rig()
      r.battle.begin(kind, auto)
      expect(r.battle.holdBefore(BOSS)).toBe(false)
      expect(r.battle.view).toEqual({ phase: 'none', mode: 'auto', leftMs: 0 })
      expect(r.battle.holdBefore(HIT)).toBe(false)
      expect(r.battle.holdBefore(BOSS)).toBe(false) // a second fight too
      expect(r.run(20_000)).toBe(false)
    }
  })

  it('a replay round (reload) asks again', () => {
    const r = rig()
    r.battle.begin('replay', false)
    expect(r.battle.holdBefore(BOSS)).toBe(true)
    expect(r.battle.view.phase).toBe('choosing')
  })

  it('time while hidden does not count: 10 s hidden then 5 s shown leaves 10 s of the choice', () => {
    const r = rig()
    r.battle.begin('spin', false)
    r.battle.holdBefore(BOSS)
    // The browser stops frames while the tab is hidden: the only ticks are the page's at the hide and the show.
    r.hide(true)
    expect(r.battle.tick()).toBe(false)
    r.wait(10_000)
    r.hide(false)
    expect(r.battle.tick()).toBe(false)
    expect(r.battle.view.leftMs).toBe(CHOICE_MS)
    r.run(5000)
    expect(r.battle.view.leftMs).toBe(10_000)
    // a frame that comes while hidden (the frames go on) counts nothing either
    r.hide(true)
    expect(r.run(30_000)).toBe(false)
    r.hide(false)
    r.battle.tick()
    expect(r.battle.view.leftMs).toBe(10_000)
    // and the same for a Strike
    expect(r.battle.choose('manual')).toBe(true)
    expect(r.battle.holdBefore(HIT)).toBe(true)
    r.run(3000)
    r.hide(true)
    r.battle.tick()
    r.wait(60_000)
    r.hide(false)
    expect(r.battle.tick()).toBe(false)
    expect(r.battle.view).toMatchObject({ phase: 'strike', leftMs: STRIKE_MS - 3000 })
    expect(r.run(STRIKE_MS - 3000)).toBe(true)
  })

  it('end() clears the choice and any pending Strike; a late tick returns false', () => {
    const r = rig()
    r.battle.begin('spin', false)
    r.battle.holdBefore(BOSS)
    r.battle.end()
    expect(r.battle.view).toEqual({ phase: 'none', mode: null, leftMs: 0 })
    expect(r.run(20_000)).toBe(false)
    expect(r.battle.choose('auto')).toBe(false)
    r.battle.begin('spin', false)
    r.battle.holdBefore(BOSS)
    r.battle.choose('manual')
    r.battle.holdBefore(HIT)
    expect(r.battle.view.phase).toBe('strike')
    r.battle.end()
    expect(r.battle.view).toEqual({ phase: 'none', mode: null, leftMs: 0 })
    expect(r.battle.strike()).toBe(false)
    expect(r.run(20_000)).toBe(false)
    // nothing holds after end() until the next round begins
    expect(r.battle.holdBefore(BOSS)).toBe(false)
    expect(r.battle.holdBefore(HIT)).toBe(false)
  })

  it('the mode stays manual between holds, and clears at bossFall or exitFeature (the fight is over)', () => {
    const r = rig()
    r.battle.begin('spin', false)
    r.battle.holdBefore(BOSS)
    r.battle.choose('manual')
    r.battle.holdBefore(HIT)
    r.battle.strike()
    for (const e of ['bossCounter', 'fall', 'revive', 'takeover', 'horn']) {
      expect(r.battle.holdBefore({ e })).toBe(false)
      expect(r.battle.view).toEqual({ phase: 'none', mode: 'manual', leftMs: 0 })
    }
    expect(r.battle.holdBefore({ e: 'bossFall' })).toBe(false)
    expect(r.battle.view.mode).toBeNull()
    expect(r.battle.usedManual).toBe(true) // for the guard after the round
    // a fight the soldiers lose has no bossFall: its exitFeature ends the mode
    r.battle.end()
    r.battle.begin('spin', false)
    expect(r.battle.usedManual).toBe(false)
    r.battle.holdBefore(BOSS)
    r.battle.choose('manual')
    expect(r.battle.holdBefore({ e: 'exitFeature', cleared: false })).toBe(false)
    expect(r.battle.view.mode).toBeNull()
  })

  it('time while a modal is open does not count (paused), as when hidden', () => {
    let clock = 0
    let modal = false
    const battle = createBattle({ now: () => clock, hidden: () => false, paused: () => modal })
    battle.begin('spin', false)
    battle.holdBefore(BOSS)
    const run = (ms: number) => { for (let i = 0; i < ms; i += 16) { clock += 16; battle.tick() } }
    run(5000)
    modal = true
    battle.tick()
    run(60_000)
    modal = false
    expect(battle.tick()).toBe(false)
    expect(battle.view.phase).toBe('choosing')
    expect(battle.view.leftMs).toBeGreaterThan(CHOICE_MS - 5200)
    expect(battle.view.leftMs).toBeLessThan(CHOICE_MS - 4900)
    battle.choose('manual')
    battle.holdBefore(HIT)
    modal = true
    battle.tick()
    clock += STRIKE_MS * 2
    expect(battle.tick()).toBe(false)
    expect(battle.view.leftMs).toBe(STRIKE_MS)
  })

  it('never holds anything but boss and bossHit', () => {
    const r = rig()
    r.battle.begin('spin', false)
    const others = ['reels', 'summon', 'monster', 'hit', 'counter', 'kill', 'heal', 'gold', 'featureChest', 'enterFeature', 'legion',
      'fall', 'takeover', 'bossCounter', 'horn', 'revive', 'bossFall', 'exitFeature', 'end']
    r.battle.holdBefore(BOSS)
    r.battle.choose('manual')
    r.battle.strike()
    for (const e of others) expect(r.battle.holdBefore({ e })).toBe(false)
    expect(r.battle.holdBefore(null)).toBe(false)
    expect(r.battle.view.phase).toBe('none')
  })
})
