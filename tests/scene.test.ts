// The scene under Node: a fake canvas whose 2D context records calls, so render() runs without a browser. The fake
// drawImage throws on a source that is not an object, as a real canvas does.
import { beforeAll, describe, expect, it } from 'vitest'
import { PPM, RULES, seededDraw } from '../server/legion-rules.ts'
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
    expect([...seen].sort()).toEqual(['counter', 'end', 'enterFeature', 'exitFeature', 'fall', 'featureChest', 'gold',
      'heal', 'hit', 'kill', 'monster', 'reels', 'summon', 'takeover'])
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
