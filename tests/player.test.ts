import { describe, expect, it, vi } from 'vitest'
import { PAY_UNIT, RULES, seededDraw } from '../server/legion-rules.ts'
import { playRound, type RoundEvent } from '../server/engine.ts'
// @ts-expect-error plain JS module without types
import { createPlayer } from '../src/player.js'
// @ts-expect-error plain JS module without types
import { overlayAt } from '../src/overlay.js'
// @ts-expect-error plain JS module without types
import { annotate, playbackBeats, apply, BEAT_MS, beatMs, beatSpeed, initialState, PACE, realMs, stateAt, tapMarks } from '../src/playback.js'
import { forced, openingDraw } from './draws.ts'

// playbackBeats, spied on (it still expands the beats), so a test can see the rules play() passes it
vi.mock('../src/playback.js', async (orig) => {
  const m: any = await orig()
  return { ...m, playbackBeats: vi.fn(m.playbackBeats) }
})

const round = (seed: number) => playRound(RULES, seededDraw(seed), { record: true, reelDraw: seededDraw(seed + 1000) }).events!
/** The n-th seeded round (from seed 1) that opens on a soldier and has at least 8 beats. */
const fight = (n: number) => {
  for (let seed = 1; ; seed++) {
    const ev = round(seed)
    if (ev[1]?.e === 'summon' && ev[2]?.e === 'monster' && ev.length >= 8 && --n === 0) return ev
  }
}
// A Feature Spin round from the opening: tier 3, three soldiers.
const featureRound = () => playRound(RULES, forced({ opening: [openingDraw(RULES, { kind: 'feature', tier: 3 })] }, seededDraw(3)), { record: true, reelDraw: seededDraw(4) }).events!

/** A player on a fake clock, a manual requestAnimationFrame and a scene that records every render. */
function rig(opts: { holdBefore?: (i: number, ev: any) => boolean; whileHeld?: () => boolean; scene?: any } = {}) {
  let clock = 0
  let queue: Array<(ts: number) => void> = []
  const renders: Array<{ state: any; beat: any; t: number }> = []
  const events: Array<[number, any, boolean]> = []
  const overs: number[] = []
  const done: any[] = []
  const scene = { render: (state: any, beat: any = null, t = 0) => { renders.push({ state, beat, t }) } }
  const player = createPlayer({
    scene,
    now: () => clock,
    raf: (cb: (ts: number) => void) => { queue.push(cb) },
    onEvent: (i: number, ev: any, late: boolean, over: number) => { events.push([i, ev, late]); overs.push(over) },
    onDone: (s: any) => { done.push(s) },
    ...opts,
  })
  /** Advances the clock by `ms` and runs the frames that were requested. */
  const frame = (ms = 16) => {
    clock += ms
    const q = queue
    queue = []
    for (const cb of q) cb(clock)
  }
  /** Frames of `step` ms until done (or `limit` ms pass). Returns the time it took. */
  const runOut = (step = 1, limit = 10_000_000) => {
    const start = clock
    while (done.length === 0 && clock - start < limit) frame(step)
    return clock - start
  }
  return { player, renders, events, overs, done, frame, runOut, pending: () => queue.length, now: () => clock }
}

/** A beat's real length in the player at `speed` (src/playback.js realMs: beat ms × PACE / its beatSpeed). */
const real = (ev: any, speed = 1) => realMs(beatMs(ev), beatSpeed(ev, speed))

describe('createPlayer', () => {
  it('plays each beat PACE times as long in real time: a horn beat (1100 beat ms) ends after 1650 ms at 1×, 412.5 at 4×', () => {
    const ev = [{ e: 'horn' }, { e: 'end', total: 0, normal: 0, feature: 0, capped: false }] as unknown as RoundEvent[]
    expect(beatMs(ev[0])).toBe(1100)
    for (const [speed, ms] of [[1, 1650], [2, 825], [4, 412.5]]) {
      const r = rig()
      r.player.play(ev, speed)
      r.frame(ms - 0.5)
      expect(r.done).toHaveLength(0)
      expect(r.renders.at(-1)!.t).toBeCloseTo((ms - 0.5) / ms, 9)
      r.frame(0.5)
      expect(r.done).toHaveLength(1)
    }
  })

  it('a round starts from the board on screen before it (play\'s third argument): its reels beat draws it until the columns start', () => {
    const ev = fight(1)
    const before = [1, 4, 1, 1, 0, 1, 5, 1, 1]
    const r = rig()
    r.player.play(ev, 1, before)
    expect(r.renders[0].beat.e).toBe('reels')
    expect(r.renders[0].state).toEqual({ ...initialState(), reels: before })
    r.runOut(16)
    expect(r.done[0]).toEqual(stateAt(annotate(ev), ev.length - 1)) // the round's own reels replace it
    // a script that does not open on its reels beat starts from the initial state: no stale board for the whole round
    const noReels = ev.slice(1)
    const q = rig()
    q.player.play(noReels, 1, before)
    expect(q.renders[0].state).toEqual(initialState())
    q.runOut(16)
    expect(q.done[0]).toEqual(stateAt(annotate(noReels), noReels.length - 1))
    // with no board (or not a list), the round starts from the initial state as before
    for (const bad of [undefined, null, 'x', [1, 2]]) {
      const q = rig()
      q.player.play(ev, 1, bad)
      expect(q.renders[0].state).toEqual(initialState())
    }
  })

  it('onEvent gets how many ms late its beat started: 0 on time, the overshoot after a late frame', () => {
    const ev = fight(1)
    const a = annotate(ev)
    const r = rig()
    r.player.play(ev, 1)
    expect(r.overs[0]).toBe(0)
    r.frame(real(a[0]) + 40) // the frame comes 40 ms after the first beat ended
    expect(r.events[1].slice(0, 1)).toEqual([1])
    expect(r.events[1][2]).toBe(false)
    expect(r.overs[1]).toBe(40)
    // a frame that passes over a whole beat: that beat is late, with its own overshoot; the next carries the rest
    r.frame(real(a[1]) + real(a[2]) + 25)
    expect(r.events[2][2]).toBe(true)
    expect(r.overs[2]).toBe(real(a[2]) + 25 + 40) // the 40 ms of beat 1 carried on
    expect(r.events[3][2]).toBe(false)
    expect(r.overs[3]).toBe(25 + 40)
  })

  it('hands the scene and onEvent the annotated beats', () => {
    const ev = playRound(RULES, forced({ opening: [0], heal: [0] }, seededDraw(6)), { record: true, reelDraw: seededDraw(7) }).events!
    const a = annotate(ev)
    const k = a.findIndex((x: any) => x.e === 'kill')
    expect(a[k].ahead.chests.length).toBeGreaterThan(0) // the kill drops a chest: its beat differs from the raw one
    expect(beatMs(a[k])).not.toBe(beatMs(ev[k]))
    // Halfway through each beat, then the round to its end: the scene draws the annotated beat over the annotated fold.
    const r = rig()
    r.player.play(ev, 1)
    for (let i = 0; i < a.length - 1; i++) {
      r.frame(real(a[i]) / 2)
      expect(r.renders.at(-1)).toEqual({ state: stateAt(a, i - 1), beat: a[i], t: 0.5 })
      r.frame(real(a[i]) / 2)
    }
    expect(r.done).toHaveLength(0)
    const took = r.runOut(1) + a.slice(0, -1).reduce((n: number, x: any) => n + real(x), 0)
    expect(r.events).toHaveLength(ev.length)
    r.events.forEach(([i, e]) => expect(e).toEqual(a[i]))
    expect(took).toBe(a.reduce((n: number, x: any) => n + real(x), 0))
  })

  it('fires onEvent once per playback beat, in order, and onDone once with stateAt(last)', () => {
    for (const ev of [fight(3), fight(4), featureRound()]) {
      const a = playbackBeats(ev) // the player plays the beats with their look-ahead
      const r = rig()
      r.player.play(ev, 1)
      expect(r.player.playing).toBe(true)
      r.runOut(16)
      expect(r.events.map(([i]) => i)).toEqual(a.map((_: unknown, i: number) => i))
      r.events.forEach(([i, e]) => expect(e).toEqual(a[i]))
      expect(r.done).toHaveLength(1)
      expect(r.done[0]).toEqual(stateAt(a, a.length - 1))
      expect(r.player.playing).toBe(false)
      for (let k = 0; k < 20; k++) r.frame(1000)
      expect(r.done).toHaveLength(1)
      expect(r.events).toHaveLength(a.length)
    }
  })

  it('fires onEvent(0) as play starts and draws the first beat at t = 0', () => {
    const ev = fight(3)
    const r = rig()
    r.player.play(ev, 1)
    expect(r.events).toEqual([[0, ev[0], false]])
    expect(r.renders[0]).toEqual({ state: initialState(), beat: ev[0], t: 0 })
  })

  it('renders the state before each beat, that beat and its progress', () => {
    const ev = playbackBeats(featureRound()) // as the player plays it
    const r = rig()
    r.player.play(featureRound(), 1)
    // Halfway through each beat in turn.
    let before = initialState()
    for (let i = 0; i < ev.length; i++) {
      const ms = real(ev[i])
      r.frame(ms / 2)
      const last = r.renders.at(-1)!
      expect(last.beat).toEqual(ev[i])
      expect(last.t).toBeCloseTo(0.5, 6)
      expect(last.state).toEqual(before)
      r.frame(ms / 2) // the beat's end: the event is applied and the next beat starts at t = 0
      before = apply(before, ev[i])
      if (i + 1 < ev.length) expect(r.renders.at(-1)).toEqual({ state: before, beat: ev[i + 1], t: 0 })
    }
    expect(r.done).toHaveLength(1)
  })

  it('ends on the last beat held at t = 1 over the end state, so the end banner stays up', () => {
    const ev = fight(5)
    const r = rig()
    r.player.play(ev, 4)
    r.runOut(16)
    const last = r.renders.at(-1)!
    expect(last.state).toEqual(stateAt(ev, ev.length - 1))
    expect(last.beat).toEqual(annotate(ev).at(-1)) // annotated: a round of 10× or more carries its big win
    expect(last.beat.e).toBe('end')
    expect(last.t).toBe(1)
  })

  it('a round that won nothing is done as soon as its reels stop: its end beat takes no time', () => {
    const ev = [{ e: 'reels', cells: [] }, { e: 'end', total: 0, normal: 0, feature: 0, capped: false, spent: 10_000 }]
    const r = rig()
    r.player.play(ev, 1)
    r.frame(real(ev[0]) - 1)
    expect(r.done).toHaveLength(0)
    r.frame(1)
    expect(r.done).toHaveLength(1)
    expect(r.events.map(([i]) => i)).toEqual([0, 1])
    expect(r.renders.at(-1)).toMatchObject({ beat: ev[1], t: 1 })
  })

  it('a late frame fires every beat it passed over, in order', () => {
    const ev = fight(1)
    const a = annotate(ev)
    const r = rig()
    r.player.play(ev, 1)
    r.frame(real(a[0]) + real(a[1]) + real(a[2]) + 10)
    expect(r.events.map(([i]) => i)).toEqual([0, 1, 2, 3])
    expect(r.renders.at(-1)!.beat).toBe(ev[3])
    expect(r.renders.at(-1)!.state).toEqual(stateAt(ev, 2))
  })

  it('skip() during beat 3 calls onDone once with the end state, and no further onEvent', () => {
    const ev = fight(2)
    const a = annotate(ev)
    const r = rig()
    r.player.play(ev, 1)
    r.frame(real(a[0]) + real(a[1]) + real(a[2]) + 5)
    expect(r.events.at(-1)![0]).toBe(3)
    const fired = r.events.length
    r.player.skip()
    expect(r.player.playing).toBe(false)
    expect(r.done).toHaveLength(1)
    expect(r.done[0]).toEqual(stateAt(ev, ev.length - 1))
    const last = r.renders.at(-1)!
    expect(last).toEqual({ state: stateAt(ev, ev.length - 1), beat: ev.at(-1), t: 1 })
    const renders = r.renders.length
    for (let k = 0; k < 50; k++) r.frame(500)
    expect(r.events).toHaveLength(fired)
    expect(r.done).toHaveLength(1)
    expect(r.renders).toHaveLength(renders)
  })

  it('skip() after done, or before any play, does nothing', () => {
    const ev = fight(3)
    const r = rig()
    r.player.skip()
    expect(r.done).toHaveLength(0)
    expect(r.renders).toHaveLength(0)
    r.player.play(ev, 4)
    r.runOut(16)
    const renders = r.renders.length
    r.player.skip()
    r.player.skip()
    expect(r.done).toHaveLength(1)
    expect(r.renders).toHaveLength(renders)
  })

  it('setSpeed(4) halves the remaining beats relative to 2×, from the next beat on', () => {
    const ev = featureRound()
    const at2 = rig()
    const at4 = rig()
    at2.player.play(ev, 2)
    at4.player.play(ev, 2)
    // Into beat 1, then switch one of them to 4×.
    const into = real(ev[0], 2) + 100
    at2.frame(into)
    at4.frame(into)
    at4.player.setSpeed(4)
    const rest2 = at2.runOut(1)
    const rest4 = at4.runOut(1)
    // The beat already running keeps its length; every later battle beat is half as long, every other beat (the
    // recruit spins, the summons, the Feature result and its big win) the same: they always play at 1×.
    const a = playbackBeats(ev)
    const current = real(a[0], 2) + real(a[1], 2) - into
    const later = (s: number) => a.slice(2).reduce((n: number, x: any) => n + real(x, s), 0)
    expect(a.some((x: any) => x.big || x.result?.big)).toBe(true)
    expect(rest2 - current).toBeCloseTo(later(2), -1)
    expect(rest4 - current).toBeCloseTo(later(4), -1)
    expect(later(4)).toBeLessThan(later(2))
    expect(at4.done[0]).toEqual(at2.done[0])
  })

  it('play([]) (a refunded spin) calls onDone at once with initialState()', () => {
    const r = rig()
    r.player.play([], 1)
    expect(r.done).toEqual([initialState()])
    expect(r.events).toEqual([])
    expect(r.player.playing).toBe(false)
    r.frame(1000)
    expect(r.done).toHaveLength(1)
  })

  it('play() during a round abandons it: the old round fires nothing more', () => {
    const a = fight(3)
    const b = fight(6)
    const r = rig()
    r.player.play(a, 1)
    r.frame(100)
    r.player.play(b, 4)
    r.runOut(16)
    expect(r.done).toHaveLength(1)
    expect(r.done[0]).toEqual(stateAt(b, b.length - 1))
    expect(r.events.filter(([, e]) => a.includes(e) && !b.includes(e))).toEqual([[0, a[0], false]])
    expect(r.events.slice(1).map(([i]) => i)).toEqual(b.map((_: unknown, i: number) => i))
  })

  it('onDone may start the next round (playing is false by then)', () => {
    const a = fight(3)
    const b = fight(6)
    const seen: boolean[] = []
    let clock = 0
    let queue: Array<() => void> = []
    let rounds = 0
    const player = createPlayer({
      scene: { render() {} },
      now: () => clock,
      raf: (cb: () => void) => { queue.push(cb) },
      onEvent() {},
      onDone() { seen.push(player.playing); if (++rounds === 1) player.play(b, 4) },
    })
    player.play(a, 4)
    for (let k = 0; k < 10_000 && rounds < 2; k++) { clock += 16; const q = queue; queue = []; q.forEach((cb) => cb()) }
    expect(rounds).toBe(2)
    expect(seen).toEqual([false, false])
  })

  it('gives an unknown event a default length instead of stalling', () => {
    const ev = [{ e: 'reels', world: 'normal', cells: [0, 0, 0, 1, 1, 1, 2, 2, 2] }, { e: 'mystery' }, { e: 'end', total: 0, normal: 0, feature: 0, capped: false }] as unknown as RoundEvent[]
    const r = rig()
    r.player.play(ev, 1)
    const took = r.runOut(16, 60_000)
    expect(r.done).toHaveLength(1)
    expect(took).toBeLessThan(10_000)
  })
  it('a late frame marks every beat it passed over as late, so only the last one started plays its sound', () => {
    const ev = fight(1)
    const r = rig()
    const a = annotate(ev)
    r.player.play(ev, 1)
    expect(r.events[0][2]).toBe(false)
    r.frame(real(a[0]) + real(a[1]) + real(a[2]) + 10)
    // beats 1 and 2 were started and passed in the same frame; beat 3 is the one on screen
    expect(r.events.map(([i, , late]) => [i, late])).toEqual([[0, false], [1, true], [2, true], [3, false]])
    // an ordinary frame: one beat, not late
    r.frame(real(ev[3]))
    const [i, , late] = r.events.at(-1)!
    expect([i, late]).toEqual([4, false])
  })

  it('a frame that passes the rest of the round marks only the last beat as not late', () => {
    const ev = fight(2)
    const r = rig()
    r.player.play(ev, 1)
    r.frame(10_000_000)
    expect(r.done).toHaveLength(1)
    const late = r.events.slice(1).map(([, , l]) => l)
    expect(late.at(-1)).toBe(false)
    expect(late.slice(0, -1).every(Boolean)).toBe(true)
  })

  it('skip() leaves the player at the end, with the same beat index and state as a natural finish', () => {
    const ev = fight(2)
    const natural = rig()
    natural.player.play(ev, 4)
    natural.runOut(16)
    const r = rig()
    r.player.play(ev, 1)
    r.frame(real(ev[0]) + 5)
    r.player.skip()
    expect(r.player.beat).toBe(ev.length)
    expect(r.player.beat).toBe(natural.player.beat)
    expect(r.player.state).toEqual(stateAt(ev, ev.length - 1))
    expect(r.player.state).toEqual(natural.player.state)
  })

  it('looks beat lengths up as own keys only: inherited names get the default, not NaN', () => {
    for (const name of ['toString', 'constructor', '__proto__', 'hasOwnProperty']) {
      const ev = [{ e: 'reels', world: 'normal', cells: [0, 0, 0, 1, 1, 1, 2, 2, 2] }, { e: name }, { e: 'end', total: 0, normal: 0, feature: 0, capped: false }] as unknown as RoundEvent[]
      const r = rig()
      r.player.play(ev, 1)
      const took = r.runOut(16, 60_000)
      expect(r.done).toHaveLength(1)
      expect(took).toBeLessThan(10_000)
      for (const x of r.renders) expect(Number.isFinite(x.t)).toBe(true)
    }
  })

  it('holds before a beat holdBefore names: no onEvent, renders t = 0, a late frame does not pass it; release() starts it at now', () => {
    const ev = fight(2)
    const asked: number[] = []
    const r = rig({ holdBefore: (i: number) => (asked.push(i), i === 3) })
    r.player.play(ev, 4)
    expect(r.player.held).toBe(false)
    // a late frame runs up to beat 3 and stops there, whatever it overshoots
    r.frame(10_000_000)
    expect(r.player.held).toBe(true)
    expect(r.player.playing).toBe(true)
    expect(r.player.beat).toBe(3)
    expect(r.events.map(([i]) => i)).toEqual([0, 1, 2])
    expect(r.renders.at(-1)).toEqual({ state: stateAt(ev, 2), beat: ev[3], t: 0 })
    for (let k = 0; k < 20; k++) r.frame(5000)
    expect(r.events.map(([i]) => i)).toEqual([0, 1, 2])
    expect(r.renders.at(-1)).toEqual({ state: stateAt(ev, 2), beat: ev[3], t: 0 })
    expect(r.done).toHaveLength(0)
    expect(r.pending()).toBe(1) // one chain of frames while held
    expect(asked.filter((i) => i === 3)).toHaveLength(1) // asked once per beat
    r.player.release()
    expect(r.player.held).toBe(false)
    expect(r.events.at(-1)).toEqual([3, ev[3], false])
    expect(r.pending()).toBe(1)
    // the beat starts at the release: half of it later it is halfway through
    r.frame(real(ev[3], 4) / 2)
    expect(r.renders.at(-1)!.beat).toBe(ev[3])
    expect(r.renders.at(-1)!.t).toBeCloseTo(0.5, 6)
    r.player.release() // not held: nothing
    expect(r.events).toHaveLength(4)
    r.runOut(16)
    expect(r.done).toHaveLength(1)
    expect(r.done[0]).toEqual(stateAt(ev, ev.length - 1))
    expect(r.events.map(([i]) => i)).toEqual(ev.map((_: unknown, i: number) => i))
  })

  it('skip() while held finishes the round and calls onDone once', () => {
    const ev = fight(2)
    let held = 0
    let holding = true
    const r = rig({ holdBefore: (i: number) => holding && i === 2, whileHeld: () => (held++, false) })
    r.player.play(ev, 1)
    r.frame(10_000_000)
    r.frame(16)
    expect(r.player.held).toBe(true)
    expect(held).toBeGreaterThan(0)
    r.player.skip()
    expect(r.player.held).toBe(false)
    expect(r.player.playing).toBe(false)
    expect(r.done).toEqual([stateAt(ev, ev.length - 1)])
    expect(r.renders.at(-1)).toEqual({ state: stateAt(ev, ev.length - 1), beat: ev.at(-1), t: 1 })
    const calls = held
    for (let k = 0; k < 20; k++) r.frame(1000)
    expect(held).toBe(calls)
    expect(r.done).toHaveLength(1)
    expect(r.events.map(([i]) => i)).toEqual([0, 1])
    // the next round plays normally
    holding = false
    r.player.play(fight(3), 4)
    for (let k = 0; k < 10_000 && r.done.length < 2; k++) r.frame(16)
    expect(r.done).toHaveLength(2)
  })

  it('whileHeld returning true releases on that frame', () => {
    const ev = fight(2)
    let go = false
    const r = rig({ holdBefore: (i: number) => i === 1, whileHeld: () => go })
    r.player.play(ev, 1)
    r.frame(real(ev[0]) + 50)
    expect(r.player.held).toBe(true)
    r.frame(1000)
    expect(r.player.held).toBe(true)
    go = true
    r.frame(1000)
    expect(r.player.held).toBe(false)
    expect(r.events.at(-1)).toEqual([1, annotate(ev)[1], false])
    expect(r.renders.at(-1)).toEqual({ state: stateAt(ev, 0), beat: annotate(ev)[1], t: 0 })
    r.runOut(16)
    expect(r.done).toHaveLength(1)
  })
})

describe('jump: a tap on an overlay moves the beat to its next tap mark', () => {
  const end = { e: 'end', total: 381.62 * PAY_UNIT, normal: 0, feature: 0, capped: false, spent: PAY_UNIT }
  const summon = { e: 'summon', world: 'normal', soldier: { id: 1, type: 0, level: 1, hp: 100, atk: 10, hpMult: 100, atkMult: 100 }, queued: false }
  const big = annotate([end])[0]
  const len = beatMs(big, 1)
  const [count] = tapMarks(big, 1)

  it('moves the current beat\'s clock to its next tap mark: render is called with t = mark / len', () => {
    const r = rig()
    r.player.play([summon, end], 1)
    r.frame(realMs(beatMs(summon)) + 100) // 100 real ms into the big win
    expect(r.player.beat).toBe(1)
    expect(r.player.jump()).toBeCloseTo(realMs(count), 6) // real ms into the beat
    expect(r.renders.at(-1)!.t).toBeCloseTo(count / len, 9)
    r.frame(0)
    expect(r.renders.at(-1)!.t).toBeCloseTo(count / len, 6)
    expect(r.player.beat).toBe(1)
    // the state fold is unchanged: still the state before the end beat
    expect(r.player.state).toEqual(stateAt([summon], 0))
  })
  it('after the last mark, jump() ends the beat: the next beat starts and onEvent fires for it; at the round\'s end onDone', () => {
    const r = rig()
    r.player.play([end, summon], 1)
    r.frame(50)
    r.player.jump() // to the count's end
    expect(r.events.map(([i]) => i)).toEqual([0])
    r.player.jump() // to the end of the hold: the beat ends
    expect(r.events.map(([i, , late]) => [i, late])).toEqual([[0, false], [1, false]])
    expect(r.player.beat).toBe(1)
    expect(r.player.state).toEqual(stateAt(annotate([end]), 0))
    expect(r.renders.at(-1)!.beat.e).toBe('summon')
    r.runOut(16)
    expect(r.done).toHaveLength(1)
    // a big win as the last beat: the second tap finishes the round, onDone once
    const q = rig()
    q.player.play([summon, end], 2)
    q.frame(realMs(beatMs(summon)) + 10)
    expect(q.player.jump()).toBeCloseTo(realMs(count), 6) // 2×: the summon and the big win play at 1×, the same marks
    q.player.jump()
    expect(q.done).toHaveLength(1)
    expect(q.player.playing).toBe(false)
    expect(q.player.jump()).toBeNull() // nothing playing: nothing to do
    q.frame(16)
    expect(q.done).toHaveLength(1)
  })
  it('jump() on a beat with no marks does nothing', () => {
    const r = rig()
    r.player.play([summon, end], 1)
    r.frame(100)
    const before = r.renders.length
    expect(r.player.jump()).toBeNull()
    expect(r.renders.length).toBe(before)
    r.frame(0)
    expect(r.renders.at(-1)!.t).toBeCloseTo(100 / realMs(beatMs(summon)), 9)
  })
  it('each beat is drawn at its beatSpeed; a speed change applies from the next beat', () => {
    const renders: any[] = []
    const r = rig({ scene: { render: (...a: any[]) => { renders.push(a) } } })
    const horn = { e: 'horn' }
    r.player.play([end, horn, summon], 4)
    r.frame(100)
    expect(renders.at(-1)[3]).toBe(1) // the big win always plays at 1×
    expect(renders.at(-1)[2]).toBeCloseTo(100 / realMs(len), 9)
    expect(r.player.jump()).toBeCloseTo(realMs(count), 6) // the 1× plan's mark
    r.player.jump()
    expect(renders.at(-1)[1].e).toBe('horn')
    expect(renders.at(-1)[3]).toBe(4) // a battle beat: the button's speed
    r.frame(100)
    r.player.setSpeed(1)
    r.frame(100)
    expect(renders.at(-1)[1].e).toBe('horn')
    expect(renders.at(-1)[3]).toBe(4) // the horn started at 4×: it keeps it
    expect(renders.at(-1)[2]).toBeCloseTo(200 / realMs(BEAT_MS.horn, 4), 9)
    r.player.setSpeed(4)
    r.frame(realMs(BEAT_MS.horn, 4))
    expect(renders.at(-1)[1].e).toBe('summon')
    expect(renders.at(-1)[3]).toBe(1) // an opening summon: 1×
  })
  it('at 4× a reels beat lasts beatMs × PACE (1×) and a hit beatMs × PACE / 4', () => {
    const reels = { e: 'reels', world: 'normal', cells: [4, 5, 4, 5, 4, 5, 0, 1, 2] }
    const hit = { e: 'hit', dmg: 3, crit: false, monsterHp: 5 }
    const tail = { e: 'end', total: 0, normal: 0, feature: 0, capped: false }
    const r = rig()
    r.player.play([reels, hit, tail], 4)
    const reelsMs = beatMs(reels) * PACE
    const hitMs = (beatMs(hit) * PACE) / 4
    expect(beatMs(hit)).toBe(BEAT_MS.hit)
    r.frame(reelsMs - 0.5)
    expect(r.player.beat).toBe(0)
    r.frame(0.5)
    expect(r.player.beat).toBe(1)
    r.frame(hitMs - 0.5)
    expect(r.player.beat).toBe(1)
    r.frame(0.5)
    expect(r.done).toHaveLength(1) // the no-win end lasts 0 ms
  })
  it('play(list, speed, board, rules) passes the rules to playbackBeats', () => {
    const rules = { ...RULES, boss: { ...RULES.boss } }
    const list = [summon, end]
    const r = rig()
    r.player.play(list, 1, null, rules)
    expect(playbackBeats).toHaveBeenLastCalledWith(list, rules)
    // and playbackBeats hands them to annotate (its look-ahead is one-to-one with the events)
    expect(playbackBeats(list, rules)).toEqual(annotate(list, rules))
  })
})

describe('Skip or STOP in the middle of an overlay (Review Focus 3)', () => {
  const summon = { e: 'summon', world: 'normal', soldier: { id: 1, type: 0, level: 1, hp: 100, atk: 10, hpMult: 100, atkMult: 100 }, queued: false }
  const bigEnd = { e: 'end', total: 381.62 * PAY_UNIT, normal: 381.62 * PAY_UNIT, feature: 0, capped: false, spent: PAY_UNIT }
  const capEnd = { e: 'end', total: 5000 * PAY_UNIT, normal: 5000 * PAY_UNIT, feature: 0, capped: true, spent: PAY_UNIT }
  for (const [name, end] of [['the big win', bigEnd], ['MAX WIN', capEnd]] as const) {
    it(`${name} mid-count at 2×: skip lands on the end state with the final number, onDone once, the overlay gone; the next round starts with none`, () => {
      const renders: any[] = []
      const r = rig({ scene: { render: (...a: any[]) => { renders.push(a) } } })
      r.player.play([summon, end], 2)
      const ev = playbackBeats([summon, end])[1]
      const [count] = tapMarks(ev, 2)
      expect(count).toBeGreaterThan(0)
      // half-way through the count, the button at 2× (the summon and the end's screen play at 1×)
      r.frame(realMs(beatMs(summon)) + realMs(count / 2))
      expect(r.player.beat).toBe(1)
      const [state, beat, t, speed] = renders.at(-1)
      expect(beat.e).toBe('end')
      expect(speed).toBe(1)
      const shown = overlayAt(state, beat, t, speed)
      expect(shown?.screen).toBe(end.capped ? 'maxWin' : 'bigWin')
      expect(shown.value).toBeGreaterThan(0)
      expect(shown.value).toBeLessThan(end.total / PAY_UNIT)
      r.player.skip()
      expect(r.done).toHaveLength(1)
      expect(r.done[0].total).toBe(end.total)
      expect(r.player.playing).toBe(false)
      // the round's end is drawn at t = 1: no overlay
      const last = renders.at(-1)
      expect(last[1].e).toBe('end')
      expect(last[2]).toBe(1)
      expect(overlayAt(last[0], last[1], last[2], last[3])).toBeNull()
      // nothing more fires: no second onDone, no frames
      r.player.skip()
      r.frame(20_000)
      expect(r.done).toHaveLength(1)
      // the next round (Auto, say) starts on its first beat: no overlay
      r.player.play([summon, bigEnd], 2)
      const next = renders.at(-1)
      expect(next[1].e).toBe('summon')
      expect(overlayAt(next[0], next[1], next[2], next[3])).toBeNull()
      for (let n = 0; n < 5000 && r.done.length < 2; n++) r.frame(16)
      expect(r.done).toHaveLength(2)
      expect(overlayAt(...(renders.at(-1) as [any, any, number, number]))).toBeNull()
    })
  }

  const hero = { id: 1, type: 1, level: 1, hp: 2_304, atk: 1_056, hpMult: 600, atkMult: 800, strength: 120, revived: false }
  const feature = [{ e: 'enterFeature', tier: 3 }, { e: 'legion', tier: 3, count: 1, strength: 120 }, { e: 'summon', world: 'feature', soldier: hero, queued: false }]
  const won = [...feature, { e: 'kill', pay: 734_000, total: 734_000, streak: 1, mult: 100 },
    { e: 'bossFall', prize: 11_010_000, treasure: 200, pay: 22_020_000, total: 22_754_000 },
    { e: 'exitFeature', cleared: true, kills: 35, quota: 35, bossHp: 0, bossMaxHp: 26_090 },
    { e: 'end', total: 22_754_000, normal: 0, feature: 22_754_000, capped: false, spent: PAY_UNIT }]
  /** [what, the beat's event, the screen, ms into the beat (from its tap marks)]. */
  const screens: [string, string, string, (marks: number[]) => number][] = [
    ['the full wheel', 'summon', 'wheel', ([plate]) => plate / 2],
    ["the wheel's result plate", 'summon', 'wheel', ([plate, wheelEnd]) => (plate + wheelEnd) / 2],
    ["the Feature result's big win", 'exitFeature', 'bigWin', ([count]) => count / 2],
    ["the Feature result's TOTAL WIN", 'exitFeature', 'result', ([, , total]) => total - 200],
  ]
  for (const [name, e, screen, at] of screens) for (const speed of [1, 4]) {
    it(`${name} at ${speed}×: skip lands on the end state with the final number, onDone once, the overlay gone`, () => {
      const renders: any[] = []
      const r = rig({ scene: { render: (...a: any[]) => { renders.push(a) } } })
      const beats = playbackBeats(won)
      const n = beats.findIndex((b: any) => b.e === e)
      r.player.play(won, speed)
      // a frame every 400 ms up to the beat, then one at the moment in it
      const before = beats.slice(0, n).reduce((ms: number, b: any) => ms + realMs(beatMs(b), beatSpeed(b, speed)), 0)
      const target = before + realMs(at(tapMarks(beats[n])))
      for (let t = 0; t + 400 < target; t += 400) r.frame(400)
      r.frame(target % 400 || 400)
      const [state, beat, t, s] = renders.at(-1)
      expect([r.player.beat, beat.e, s]).toEqual([n, e, 1])
      expect(overlayAt(state, beat, t, s)?.screen).toBe(screen)
      r.player.skip()
      expect(r.done).toHaveLength(1)
      expect(r.done[0].total).toBe(22_754_000)
      expect(r.player.playing).toBe(false)
      const last = renders.at(-1)
      expect([last[1].e, last[2]]).toEqual(['end', 1])
      expect(overlayAt(...(last as [any, any, number, number]))).toBeNull()
      // a late tap or skip, and the frames still asked for, do nothing more
      const drawn = renders.length
      r.player.skip()
      expect(r.player.jump()).toBeNull()
      r.frame(20_000)
      expect(r.done).toHaveLength(1)
      expect(renders).toHaveLength(drawn)
    })
  }
})
