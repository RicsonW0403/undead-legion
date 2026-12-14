// The scene under Node: a fake canvas whose 2D context records calls, so render() runs without a browser. The fake
// drawImage throws on a source that is not an object, as a real canvas does.
import { beforeAll, describe, expect, it } from 'vitest'
import { PAY_UNIT, PPM, RULES, seededDraw } from '../server/legion-rules.ts'
import { playRound, type RoundEvent } from '../server/engine.ts'
// @ts-expect-error plain JS module without types
import { apply, initialState } from '../src/playback.js'
// @ts-expect-error plain JS module without types
import { beatFx, createScene } from '../src/scene.js'
// @ts-expect-error plain JS module without types
import { drawSprite } from '../src/sprites.js'
import { forced, openingDraw } from './draws.ts'

type Call = [string, unknown[]]

function fakeContext(calls: Call[] = []) {
  const props: Record<string, unknown> = { globalAlpha: 1 }
  const methods: Record<string, (...a: any[]) => unknown> = {
    measureText: (s: string) => ({ width: String(s).length * 7 }),
    createImageData: (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
    drawImage: (img: unknown) => { if (img == null || typeof img !== 'object') throw new TypeError('drawImage: bad source') },
  }
  return new Proxy(props, {
    get(target, key: string) {
      if (key in target) return target[key]
      return (...args: unknown[]) => { calls.push([key, args]); return methods[key]?.(...args) }
    },
    set(target, key: string, value) { target[key] = value; return true },
  })
}

function fakeCanvas(w = 844, h = 300, calls: Call[] = []) {
  const ctx = fakeContext(calls)
  return { width: w, height: h, getContext: () => ctx, getBoundingClientRect: () => ({ width: w, height: h }) }
}

beforeAll(() => {
  // Offscreen canvases (backdrops, sprite caches) come from document.createElement.
  ;(globalThis as any).document = { createElement: () => fakeCanvas(1, 1) }
})

const scene = (opts: object = {}, w = 844, h = 300, calls: Call[] = []) =>
  createScene(fakeCanvas(w, h, calls), { reducedMotion: false, ...opts })
const roundOf = (draw: ReturnType<typeof seededDraw>, seed: number) =>
  playRound(RULES, draw, { record: true, reelDraw: seededDraw(seed + 1000) }).events!

/** Scripts covering every event type: plain fights, a Feature Spin opening, and a chest into Feature Spin and back. */
function scripts(): RoundEvent[][] {
  const out: RoundEvent[][] = []
  for (let seed = 1; seed <= 30; seed++) out.push(roundOf(seededDraw(seed), seed))
  out.push(roundOf(forced({ opening: [openingDraw(RULES, { kind: 'feature', tier: 3 })], featureChest: [0] }, seededDraw(3)), 3))
  out.push(roundOf(forced({ opening: [0], featureChest: [0], featureTier: [PPM - 1] }, seededDraw(5)), 5))
  out.push(roundOf(forced({ opening: [0], heal: [0], gold: [0], crit: [0, 0] }, seededDraw(6)), 6))
  return out
}

describe('scene hardening', () => {
  it('renders {} and a state with missing fields without throwing', () => {
    const sc = scene()
    expect(() => sc.render({})).not.toThrow()
    expect(() => sc.render({ world: 'feature' })).not.toThrow()
    expect(() => sc.render({ soldier: { type: 0, level: 1 }, monster: { tier: 1 } })).not.toThrow()
    expect(() => sc.render(null)).not.toThrow()
  })

  it('draws nothing for a symbol, soldier type or monster tier out of range, and never throws', () => {
    const sc = scene()
    const bad = [
      { reels: [7, -1, 'x', NaN, 2.5, null, 0, 1, 2] },
      { reels: [1, 2, 3] },
      { reels: 'nope' },
      { soldier: { id: 1, type: 3, level: 1, hp: 10, atk: 5 } },
      { soldier: { id: 1, type: -1, level: 9, hp: 10, atk: 5 } },
      { soldier: { id: 1, type: 'toString', level: 1, hp: 10, atk: 5 } },
      { queue: [null, { type: 9 }, { type: 0 }, { type: 1 }] },
      { queue: 'x' },
      { monster: { tier: 0, hp: 5, maxHp: 10, pay: 3 } },
      { monster: { tier: 6, hp: 5, maxHp: 10, pay: 3 }, world: 'feature' },
      { monster: { tier: undefined } },
      { world: 'mars', featureTier: 9, stage: -3, total: 'lots', banner: 5 },
      { world: 'feature', featureTier: -1, featureReels: [9, 9] },
    ]
    for (const s of bad) {
      expect(() => sc.render(s)).not.toThrow()
      expect(() => sc.render(s, { e: 'hit' }, 0.5)).not.toThrow()
    }
  })

  it('drawSprite with an unknown name draws nothing', () => {
    const calls: Call[] = []
    const ctx = fakeContext(calls)
    for (const name of ['nope', 'toString', 'constructor', undefined, null, 3]) {
      expect(() => drawSprite(ctx, name, 0, 0, 2)).not.toThrow()
    }
    expect(calls).toEqual([])
  })

  it('a bad beat draws the state and never throws', () => {
    const sc = scene()
    const state = { ...initialState(), soldier: { id: 1, type: 0, level: 1, hp: 10, atk: 5, hpMult: 100, atkMult: 100 } }
    const beats = [
      { e: 'hit' }, { e: 'counter' }, { e: 'reels', cells: null }, { e: 'reels', cells: [99, -4] }, { e: 'summon' },
      { e: 'summon', soldier: { type: 7 }, queued: true }, { e: 'takeover', soldier: 99 }, { e: 'mystery' },
      { e: 'monster', tier: 9, hp: 'x' }, { e: 'kill' }, { e: 'gold' }, { e: 'heal' }, { e: 'enterFeature', tier: 8 },
      { e: 'exitFeature' }, { e: 'end' }, { e: 'fall' }, { e: 'featureChest' }, null, 'reels', 42,
    ]
    for (const b of beats) for (const t of [0, 0.5, 1, -1, 2, NaN]) expect(() => sc.render(state, b, t)).not.toThrow()
  })
})

describe('scene beats', () => {
  it('renders every beat of real scripts at t = 0, 0.5 and 1, folding as the player does', () => {
    const seen = new Set<string>()
    for (const reducedMotion of [false, true]) {
      for (const [w, h] of [[844, 300], [390, 640], [320, 420]]) {
        const sc = scene({ reducedMotion }, w, h)
        for (const ev of scripts()) {
          let state = initialState()
          for (const e of ev) {
            seen.add(e.e)
            for (const t of [0, 0.5, 1]) sc.render(state, e, t)
            state = apply(state, e)
          }
          sc.render(state, ev.at(-1), 1)
        }
      }
    }
    expect([...seen].sort()).toEqual(['boss', 'bossCounter', 'bossHit', 'counter', 'end', 'enterFeature', 'exitFeature', 'fall', 'featureChest', 'gold',
      'heal', 'hit', 'kill', 'legion', 'monster', 'reels', 'revive', 'summon', 'takeover'])
  })
})

describe('beatFx', () => {
  const beats: any[] = [
    { e: 'hit', dmg: 50, crit: true, monsterHp: 0 }, { e: 'hit', dmg: 50, crit: false, monsterHp: 10 },
    { e: 'counter', dmg: 20, soldierHp: 3 }, { e: 'enterFeature', tier: 3 }, { e: 'fall', soldier: 1 },
    { e: 'kill', pay: 1_000, total: 1_000 }, { e: 'featureChest', world: 'normal' },
  ]
  const ts = Array.from({ length: 41 }, (_, k) => k / 40)

  it('reduced motion: no screen shake and no flashes, on any beat', () => {
    for (const b of beats) for (const t of ts) {
      const fx = beatFx(b, t, true)
      expect([fx.shake, fx.flashSoldier, fx.flashMonster]).toEqual([0, 0, 0])
    }
  })

  it('otherwise a crit and the Feature Spin entry shake, and hits flash their target', () => {
    const peak = (b: any, k: 'shake' | 'flashSoldier' | 'flashMonster') => Math.max(...ts.map((t) => beatFx(b, t, false)[k]))
    expect(peak(beats[0], 'shake')).toBeGreaterThan(0)
    expect(peak(beats[3], 'shake')).toBeGreaterThan(0)
    expect(peak(beats[1], 'shake')).toBe(0)
    expect(peak(beats[1], 'flashMonster')).toBeGreaterThan(0)
    expect(peak(beats[1], 'flashSoldier')).toBe(0)
    expect(peak(beats[2], 'flashSoldier')).toBeGreaterThan(0)
    expect(beatFx(null, 0.5, false)).toEqual({ shake: 0, flashSoldier: 0, flashMonster: 0 })
  })
})

describe('game feel beats', () => {
  const texts = (calls: Call[]) => calls.filter(([k]) => k === 'fillText').map(([, a]) => String(a[0]))
  const sol = (id: number, extra: object = {}) => ({ id, type: 0, level: 1, hp: 100, atk: 10, hpMult: 100, atkMult: 100, ...extra })

  it('renders kill beats with a streak, summons with ×12 boosts and a hellfire burst, and an end below its spent without throwing', () => {
    const calls: Call[] = []
    const sc = scene({}, 844, 300, calls)
    const base = { ...initialState(), soldier: sol(1), streak: 3, monster: { tier: 1, hp: 0, maxHp: 10, pay: 1_000 } }
    sc.render(base, { e: 'kill', pay: 1_000, total: 1_250, streak: 3, mult: 125 }, 0.6)
    expect(texts(calls)).toContain('×1.25')
    expect(texts(calls)).toContain('Streak 3')
    for (const [mult, str] of [[110, '×1.10'], [150, '×1.50'], [200, '×2.00']] as const) {
      calls.length = 0
      sc.render(base, { e: 'kill', pay: 1_000, total: 1_250, streak: 3, mult }, 0.6)
      expect(texts(calls)).toContain(str)
    }
    calls.length = 0
    calls.length = 0
    sc.render({ ...base, mult: 0 }, { e: 'kill', pay: 1_000, total: 1_000, streak: 1, mult: 100 }, 0.6)
    expect(texts(calls).some((t) => t.startsWith('×1.'))).toBe(false)
    calls.length = 0
    const boosted = sol(2, { hpMult: 1200, atkMult: 1000 })
    sc.render({ ...initialState() }, { e: 'summon', world: 'normal', soldier: boosted, queued: false }, 0.9)
    expect(texts(calls)).toEqual(expect.arrayContaining(['HP ×12', 'ATK ×10']))
    expect(calls.some(([k]) => k === 'strokeText')).toBe(true)
    // the feature world: every summon, queued too, rises from hellfire at any t
    const feature = { ...initialState(), world: 'feature', featureTier: 3, soldier: sol(3), queue: [sol(4)] }
    for (const queued of [false, true]) for (const t of [0, 0.3, 0.6, 1]) {
      expect(() => sc.render(feature, { e: 'summon', world: 'feature', soldier: sol(5, { hpMult: 400 }), queued }, t)).not.toThrow()
    }
    const fire = (world: string) => {
      const c: Call[] = []
      const s2 = scene({}, 844, 300, c)
      s2.render({ ...initialState(), world, featureTier: world === 'feature' ? 3 : 0 }, { e: 'summon', world, soldier: sol(6), queued: false }, 0.3)
      return c.filter(([k]) => k === 'fillRect').length
    }
    expect(fire('feature')).toBeGreaterThan(fire('normal'))
    // the end: a celebration only when total >= spent
    const end = (total: number, spent: number) => {
      const c: Call[] = []
      const s3 = scene({}, 844, 300, c)
      s3.render({ ...initialState(), total }, { e: 'end', total, normal: total, feature: 0, capped: false, spent }, 0.5)
      return c.filter(([k]) => k === 'fillRect').length
    }
    expect(end(PAY_UNIT * 5, PAY_UNIT)).toBeGreaterThan(end(PAY_UNIT / 2, PAY_UNIT))
    expect(end(PAY_UNIT, PAY_UNIT)).toBeGreaterThan(end(PAY_UNIT - 1, PAY_UNIT))
    expect(() => sc.render({ ...initialState(), total: 10 }, { e: 'end', total: 10, normal: 10, feature: 0, capped: false }, 0.5)).not.toThrow()
  })
})
