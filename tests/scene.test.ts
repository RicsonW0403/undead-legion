// The scene under Node: a fake canvas whose 2D context records calls, so render() runs without a browser. The fake
// drawImage throws on a source that is not an object, as a real canvas does.
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { PAY_UNIT, PPM, RULES, seededDraw } from '../server/legion-rules.ts'
import { playRound, type RoundEvent } from '../server/engine.ts'
// @ts-expect-error plain JS module without types
import { ASSETS } from '../src/assets.js'
// @ts-expect-error plain JS module without types
import { mult } from '../src/format.js'
// @ts-expect-error plain JS module without types
import { trailValue } from '../src/fx.js'
// @ts-expect-error plain JS module without types
import { BEAT_MS, TL, TRAIL, annotate, apply, beatMs, initialState, playbackBeats, powerPlan, readBoard, resultBigLen, rewardPlan, stateAt, walkOf } from '../src/playback.js'
// @ts-expect-error plain JS module without types
import { bannerBand, beatFx, computeLayout, createScene, leverFx, leverHit, orbPath, spinFx, strikeMotion, summonTimes } from '../src/scene.js'
// @ts-expect-error plain JS module without types
import { drawSprite, loadArt } from '../src/sprites.js'
// @ts-expect-error plain JS module without types
import { S } from '../src/strings.js'
import { forced, openingDraw } from './draws.ts'
import { readManifest, sheetName, sheetSizes, stubImages } from './art-stub.ts'

type Call = [string, unknown[]]

/** The font size (px) in a canvas font string such as "800 11px system-ui". */
const fontPx = (font: unknown) => Number(/(\d+(?:\.\d+)?)px/.exec(String(font))?.[1] ?? 10)

/**
 * A 2D context that records its method calls as [name, args] and its property writes as ['=' + name, [value]].
 * measureText gives 7 px a letter, or with `em` that many ems a letter at the current font's size.
 */
function fakeContext(calls: Call[] = [], { em }: { em?: number } = {}) {
  const props: Record<string, unknown> = { globalAlpha: 1 }
  const saved: Record<string, unknown>[] = []
  const methods: Record<string, (...a: any[]) => unknown> = {
    // save / restore keep the properties as a canvas does (restoring them is not recorded as a write)
    save: () => { saved.push({ ...props }) },
    restore: () => { const p = saved.pop(); if (p) { for (const k of Object.keys(props)) delete props[k]; Object.assign(props, p) } },
    measureText: (s: string) => ({ width: String(s).length * (em ? em * fontPx(props.font) : 7) }),
    createImageData: (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
    drawImage: (img: unknown) => { if (img == null || typeof img !== 'object') throw new TypeError('drawImage: bad source') },
  }
  return new Proxy(props, {
    get(target, key: string) {
      if (key in target) return target[key]
      return (...args: unknown[]) => { calls.push([key, args]); return methods[key]?.(...args) }
    },
    set(target, key: string, value) { target[key] = value; calls.push(['=' + key, [value]]); return true },
  })
}

function fakeCanvas(w = 844, h = 300, calls: Call[] = [], opts: { em?: number } = {}) {
  const ctx = fakeContext(calls, opts)
  return { width: w, height: h, getContext: () => ctx, getBoundingClientRect: () => ({ width: w, height: h }) }
}

/** Where `str` was drawn (its first fillText), or undefined. */
function textAt(calls: Call[], str: string): { x: number; y: number } | undefined {
  const c = calls.find(([k, a]) => k === 'fillText' && a[0] === str)
  return c && { x: Number(c[1][1]), y: Number(c[1][2]) }
}

/** The calls of one render of (state, beat) at `ms` into the beat (t = ms / beatMs), 390×673 with the line's room by default. */
function callsAt(state: object, beat: any, ms: number, opts: object = {}, w = 390, h = 673): Call[] {
  const calls: Call[] = []
  createScene(fakeCanvas(w, h, calls), { reducedMotion: false, lineRoom: 40, ...opts }).render(state, beat, beat ? ms / beatMs(beat) : 0)
  return calls
}
const textsAt = (...a: Parameters<typeof callsAt>): string[] =>
  callsAt(...a).filter(([k]) => k === 'fillText').map(([, x]) => String(x[0]))

/**
 * [left, right] of the first line drawn that is `str` (or passes `str` as a test), by the font and alignment in effect
 * when it was drawn, for a context made with `em` 0.6.
 */
function lineExtent(calls: Call[], str: string | ((s: string) => boolean)): number[] {
  const hit = typeof str === 'string' ? (x: string) => x === str : str
  let font: unknown, align: unknown = 'start'
  for (const [k, a] of calls) {
    if (k === '=font') font = a[0]
    else if (k === '=textAlign') align = a[0]
    else if (k === 'fillText' && hit(String(a[0]))) {
      const w = String(a[0]).length * 0.6 * fontPx(font)
      const x = Number(a[1])
      return align === 'center' ? [x - w / 2, x + w / 2] : align === 'right' ? [x - w, x] : [x, x + w]
    }
  }
  throw new Error(`${String(str)} not drawn`)
}

/** The layout callsAt draws at by default. */
const L390 = computeLayout(390, 673, 1, 40)
/** The rects (x, y, w, h) filled in `color` (save / restore keep the fill style as a canvas does). */
function rectsIn(calls: Call[], color: string): number[][] {
  const out: number[][] = []
  const stack: unknown[] = []
  let fill: unknown
  for (const [k, a] of calls) {
    if (k === '=fillStyle') fill = a[0]
    else if (k === 'save') stack.push(fill)
    else if (k === 'restore') fill = stack.pop()
    else if (k === 'fillRect' && fill === color) out.push(a.map(Number))
  }
  return out
}
/**
 * The rects filled in `color` on a health bar's row: the y and height of a bar's empty part (a fighter's `#2a1830`,
 * the Armored Giant's track `#2a0608`), so an effect's rect in a bar colour elsewhere is not counted.
 */
const barRects = (calls: Call[], color: string): number[][] => {
  const rows = [...rectsIn(calls, '#2a1830'), ...rectsIn(calls, '#2a0608')]
  return rectsIn(calls, color).filter(([, y, , h]) => rows.some(([, ey, , eh]) => y === ey && h === eh))
}
/** The widths of the health-bar rects drawn in `color`. */
const bars = (calls: Call[], color: string): number[] => barRects(calls, color).map((r) => r[2])
/** A fighter's bar fill (device px) at `hp` of `max`. */
const barW = (hp: number, max: number, L: any): number => Math.round((Math.round(120 * L.sp) * Math.min(Math.max(hp, 0), max)) / max)

/**
 * The drawImage calls of the stub image of sprite `name` (its src ends in `/${name}.png`), placed by the translate (and
 * scale(-1, 1)) drawSprite makes before it: its drawn box in device px, and whether it is mirrored. For a frame at
 * rest (no shake, no pose).
 */
function artDraws(calls: Call[], name: string): { x: number; y: number; w: number; h: number; flip: boolean }[] {
  const out: { x: number; y: number; w: number; h: number; flip: boolean }[] = []
  calls.forEach(([k, a], i) => {
    if (k !== 'drawImage' || !String((a[0] as any)?.src).endsWith(`/${name}.png`)) return
    let j = i - 1
    while (j >= 0 && calls[j][0] !== 'translate') j--
    const flip = calls.slice(j + 1, i).some(([n, b]) => n === 'scale' && b[0] === -1 && b[1] === 1)
    const [tx, ty] = calls[j][1].map(Number)
    const w = Number(a[3]), h = Number(a[4])
    out.push({ x: flip ? tx - w : tx, y: ty, w, h, flip })
  })
  return out
}
/** The bottom (device px) of the first line drawn that passes `hit`: its y (middle baseline) plus half its font's size. */
function lineBottom(calls: Call[], hit: (s: string) => boolean): number {
  let font: unknown
  for (const [k, a] of calls) {
    if (k === '=font') font = a[0]
    else if (k === 'fillText' && hit(String(a[0]))) return Number(a[2]) + fontPx(font) / 2
  }
  throw new Error('not drawn')
}

beforeAll(async () => {
  // Offscreen canvases (backdrops, sprite caches) come from document.createElement.
  ;(globalThis as any).document = { createElement: () => fakeCanvas(1, 1) }
  await loadArt({ image: stubImages() })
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
      // opening summons with `from`: junk cells, no soldier, an unknown type or level, and over a state with no reels
      { e: 'summon', world: 'normal', from: [99, -1, 'x', 4.5] }, { e: 'summon', world: 'normal', soldier: { type: 7, level: 9 }, from: [0, 1, 2] },
      { e: 'summon', world: 'normal', soldier: { type: 2, level: 3 }, from: Array.from({ length: 9 }, (_, i) => i) },
    ]
    for (const b of beats) for (const t of [0, 0.5, 1, -1, 2, NaN]) expect(() => sc.render(state, b, t)).not.toThrow()
    for (const t of [0, 0.3, 0.6, 0.9]) expect(() => sc.render({ ...initialState(), reels: null }, beats.at(-1), t)).not.toThrow()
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
          for (const e of annotate(ev)) {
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
      expect([fx.shake, fx.rot, fx.flashSoldier, fx.flashMonster]).toEqual([0, 0, 0, 0])
    }
  })

  it('otherwise a crit and the Feature Spin entry shake, and hits flash their target', () => {
    const peak = (b: any, k: 'shake' | 'flashSoldier' | 'flashMonster') => Math.max(...ts.map((t) => beatFx(b, t, false)[k]))
    expect(peak(beats[0], 'shake')).toBeGreaterThan(0)
    expect(peak(beats[3], 'shake')).toBeGreaterThan(0)
    expect(peak(beats[1], 'shake')).toBeCloseTo(2)
    expect(peak(beats[1], 'flashMonster')).toBeGreaterThan(0)
    expect(peak(beats[1], 'flashSoldier')).toBe(0)
    expect(peak(beats[2], 'flashSoldier')).toBeGreaterThan(0)
    expect(beatFx(null, 0.5, false)).toEqual({ shake: 0, rot: 0, flashSoldier: 0, flashMonster: 0, tintSoldier: '#FFFFFF',
      tintMonster: '#FFFFFF', vignette: 0, gray: 0 })
  })

  it('beatFx: S1 on a hit and a counter, S2 with 0.3° on a crit, from contact; tints by who is struck', () => {
    const at = (b: any, ms: number) => beatFx(b, ms / beatMs(b), false)
    const hit = { e: 'hit', dmg: 40, crit: false, monsterHp: 60 }, crit = { e: 'hit', dmg: 50, crit: true, monsterHp: 0 }
    // sampled 1 ms inside each segment (ms / beatMs is not exact in floating point)
    expect(at(hit, 119).shake).toBe(0)
    expect(at(hit, 161).shake).toBeGreaterThan(1.9) // S1 (2 px) decays in animation time from contact (held through the freeze)
    expect(at(hit, 161).rot).toBe(0)
    expect(at(crit, 179)).toMatchObject({ shake: 5, rot: 0.3, tintMonster: '#FFD34D', flashMonster: 1 }) // frozen at contact
    expect(at(hit, 121)).toMatchObject({ tintMonster: '#FFFFFF', flashMonster: 1, flashSoldier: 0 })
    expect(at(hit, 179).flashMonster).toBe(1) // lit for 60 ms from contact (the owner's timing document)
    expect(at(hit, 181).flashMonster).toBe(0)
    const counter = { e: 'counter', dmg: 20, soldierHp: 5 }
    expect(at(counter, 150)).toMatchObject({ tintSoldier: '#FF6060', flashSoldier: 1, flashMonster: 0 })
    expect(at(counter, 150).shake).toBeCloseTo(2)
    expect(at(counter, 150).vignette).toBeGreaterThan(0)
    expect(at(counter, 119).vignette).toBe(0)
    expect(at(counter, 299).vignette).toBeLessThan(0.3)
    // the vignette is no flash: it stays under reduced motion
    expect(beatFx(counter, 150 / beatMs(counter), true).vignette).toBeGreaterThan(0)
    // the beats Part 1 does not restyle keep today's shake, in spec px
    expect(Math.max(...Array.from({ length: 41 }, (_, i) => beatFx({ e: 'enterFeature', tier: 1 }, i / 40, false).shake))).toBe(2.5)
    expect(Math.max(...Array.from({ length: 41 }, (_, i) => beatFx({ e: 'boss', hp: 10 }, i / 40, false).shake))).toBe(2.5)
    expect(beatFx({ e: 'bossFall' }, 0.1, false).shake).toBe(0) // in slow motion first
    expect(beatFx({ e: 'bossFall' }, 600 / 2600, false)).toMatchObject({ shake: 5, flashMonster: 1 })
  })

  // The normal world's opening summon (annotate's `from`): n winning cells; the landing is the drop's end, the beat's
  // tail (300 ms, level 3 1100 ms) before its end.
  const summonOf = (type: number, level: number, n: number) =>
    ({ e: 'summon', world: 'normal', queued: false, soldier: { type, level, hp: 100, atk: 10 }, from: Array.from({ length: n }, (_, i) => i) })
  const landOf = (b: any) => beatMs(b) - TL.walk.soldier - (b.soldier.level === 3 ? 1100 : 300)
  const summonAt = (b: any, ms: number, reduced = false) => beatFx(b, ms / beatMs(b), reduced)

  it('beatFx: a summon lands with S1/S2/S3 by level', () => {
    const cases: [any, number][] = [[summonOf(0, 1, 3), 2], [summonOf(1, 2, 6), 5], [summonOf(2, 3, 9), 10]]
    for (const [b, peak] of cases) {
      const land = landOf(b)
      expect(summonAt(b, land - 5).shake).toBe(0)
      expect(summonAt(b, land - 5).flashSoldier).toBe(0)
      expect(summonAt(b, land + 1).shake).toBeGreaterThan(0.9 * peak)
      expect(summonAt(b, land + 1).shake).toBeLessThanOrEqual(peak)
      // the soldier flashes its type's colour at the landing (FX-09's 150 ms fade)
      expect(summonAt(b, land + 1)).toMatchObject({ tintSoldier: ['#f0dca0', '#86b8ff', '#5cf2ff'][b.soldier.type] })
      expect(summonAt(b, land + 1).flashSoldier).toBeGreaterThan(0.9)
      expect(summonAt(b, land + 200).flashSoldier).toBe(0)
      expect(summonAt(b, land + 1, true).shake).toBe(0)
      expect(summonAt(b, land + 1, true).flashSoldier).toBe(0)
    }
    // S3 turns the window too
    expect(summonAt(cases[2][0], landOf(cases[2][0]) + 1).rot).toBeGreaterThan(1)
    // levels 1 and 2 never dim, letterbox or flash white
    for (const [b] of cases.slice(0, 2)) for (let ms = 0; ms <= beatMs(b); ms += 50) {
      expect(summonAt(b, ms)).toMatchObject({ dim: 0, letterbox: 0, flashWhite: 0 })
    }
  })

  it('beatFx: a level 3 summon dims, letterboxes and flashes white; reduced motion keeps the dim and the letterbox only', () => {
    const b = summonOf(2, 3, 9)
    const land = landOf(b)
    const merge = 8 * 120 + 700 + 300
    // in over the 320 ms after the merge, held through the flight and the landing, clearing 900 ms after the landing
    expect(summonAt(b, merge - 5)).toMatchObject({ dim: 0, letterbox: 0 })
    expect(summonAt(b, merge + 320 + 5)).toMatchObject({ dim: 0.55, letterbox: 44 })
    expect(summonAt(b, land + 5)).toMatchObject({ dim: 0.55, letterbox: 44 })
    expect(summonAt(b, land + 890)).toMatchObject({ dim: 0.55, letterbox: 44 })
    expect(summonAt(b, land + 1060)).toMatchObject({ dim: 0, letterbox: 0 })
    const mid = summonAt(b, merge + 160)
    expect(mid.dim).toBeGreaterThan(0)
    expect(mid.dim).toBeLessThan(0.55)
    // a 25 % white flash at the landing
    expect(summonAt(b, land - 5).flashWhite).toBe(0)
    expect(summonAt(b, land + 1).flashWhite).toBeGreaterThan(0.2)
    expect(summonAt(b, land + 1).flashWhite).toBeLessThanOrEqual(0.25)
    expect(summonAt(b, land + 300).flashWhite).toBe(0)
    // reduced motion: no shake, no flashes; the dim and the letterbox stay (no slow motion: the landing is at the same real ms)
    for (const ms of [land + 1, land + 50, land + 500]) {
      const fx = summonAt(b, ms, true)
      expect([fx.shake, fx.rot, fx.flashSoldier, fx.flashMonster, fx.flashWhite]).toEqual([0, 0, 0, 0, 0])
      expect(fx).toMatchObject({ dim: 0.55, letterbox: 44 })
    }
  })

  it('beatFx: a Feature Spin summon (no from) is unchanged', () => {
    const today = { shake: 0, rot: 0, flashSoldier: 0, flashMonster: 0, tintSoldier: '#FFFFFF', tintMonster: '#FFFFFF', vignette: 0, gray: 0 }
    const beats = [
      { e: 'summon', world: 'feature', queued: false, soldier: { type: 2, level: 3, hp: 100, atk: 10 } },
      { e: 'summon', world: 'feature', queued: true, soldier: { type: 1, level: 2, hp: 100, atk: 10 } },
      { e: 'summon', world: 'normal', queued: false, soldier: { type: 0, level: 1, hp: 100, atk: 10 } }, // not annotated
      { e: 'summon', world: 'normal', queued: false, soldier: { type: 0, level: 3, hp: 100, atk: 10 }, from: [] },
    ]
    for (const b of beats) for (const t of ts) for (const reduced of [false, true]) expect(beatFx(b, t, reduced)).toEqual(today)
  })
})

describe('the opening summon (R6)', () => {
  const summonOf = (level: number, n: number) =>
    ({ e: 'summon', world: 'normal', queued: false, soldier: { type: 1, level, hp: 100, atk: 10 }, from: Array.from({ length: n }, (_, i) => i) })

  it('summonTimes: its moments agree with beatMs, levels 1 to 3; any other beat has none', () => {
    for (const [level, n] of [[1, 3], [1, 5], [2, 6], [3, 9]]) {
      const b = summonOf(level, n)
      const T = summonTimes(b)
      const head = (n - 1) * 120 + 700
      expect(T).toEqual({ level, head, merge: head + 300, flight: head + 300 + (level === 3 ? 320 : 0),
        drop: T.land - 220, land: T.walk - (level === 3 ? 1100 : 300), walk: beatMs(b) - TL.walk.soldier, end: beatMs(b) })
      // the flight: 450 ms, or 1000 real ms at level 3 (700 animation ms with its first 600 at half speed)
      expect(T.drop - T.flight).toBe(level === 3 ? 1000 : 450)
    }
    for (const b of [null, { e: 'summon' }, { e: 'summon', from: [] }, { e: 'reels', from: [0] }, { e: 'summon', world: 'feature', soldier: { type: 0, level: 1 } }]) {
      expect(summonTimes(b)).toBeNull()
    }
  })

  it('orbPath: from its start to its end on an arc lifted over the straight line, never above its top', () => {
    const a = { x: 100, y: 300 }, z = { x: 500, y: 400 }
    expect(orbPath(a, z, 0, { lift: 160 })).toEqual(a)
    expect(orbPath(a, z, 1, { lift: 160 })).toEqual(z)
    const mid = orbPath(a, z, 0.5, { lift: 160 })
    expect(mid.x).toBeCloseTo(300)
    expect(mid.y).toBeCloseTo(350 - 160) // the arc's middle stands `lift` over the line's
    expect(orbPath(a, z, 0.5, { lift: 0 }).y).toBeCloseTo(350)
    // clamped: no point of it above `top`, and it still bows up as far as that allows
    const ys = Array.from({ length: 101 }, (_, i) => orbPath(a, z, i / 100, { lift: 600, top: 120 }).y)
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(120 - 0.01)
    expect(Math.min(...ys)).toBeLessThan(121)
    // out-of-range u stays on the ends
    expect(orbPath(a, z, -1, { lift: 160 })).toEqual(a)
    expect(orbPath(a, z, 2, { lift: 160 })).toEqual(z)
  })
})

describe('spinFx', () => {
  const EMPTY = [4, 5, 0, 1, 4, 2, 5, 0, 1] // two of each at most, no crystal
  const NEAR = [3, 4, 0, 1, 3, 2, 5, 0, 1] // a crystal in each of the first two columns
  const CRYSTALS = [3, 4, 3, 1, 3, 2, 5, 0, 1] // three crystals with no line (cells 0, 2, 4), as a round from before 2026-12-19 can show: still tier 1
  const WIN = [0, 1, 2, 0, 4, 5, 0, 2, 1] // a column of Infantry: no nudge
  const SOLDIER_MISS = [0, 0, 4, 1, 2, 5, 1, 2, 4] // row 0: two Infantry in the first two columns, then a blank
  const reels = (cells: number[]) => ({ e: 'reels', world: 'normal', cells })
  const at = (cells: number[], ms: number, reduced = false) => { const b = reels(cells); return spinFx(b, ms / beatMs(b), reduced) }

  it('the boards read as meant', () => {
    expect(readBoard(EMPTY)).toMatchObject({ win: null, nearMiss: false })
    expect(readBoard(NEAR)).toMatchObject({ win: null, nearMiss: true })
    expect(readBoard(CRYSTALS)).toMatchObject({ win: 3, tier: 1, order: [0, 2, 4] })
    expect(readBoard(WIN)).toMatchObject({ win: 0, level: 1, nudge: null })
  })

  it('spinFx: the lever and each stop shake the cabinet; reduced motion does not', () => {
    for (const cells of [EMPTY, WIN, NEAR]) {
      expect(at(cells, 150).shake, 'lever').toBeGreaterThan(1.5) // S1 at its peak
      expect(at(cells, 100).shake).toBe(0)
      expect(at(cells, 951).shake, 'stop 1').toBeGreaterThan(0.75) // S1 × 0.5
      expect(at(cells, 1151).shake, 'stop 2').toBeGreaterThan(0.75)
      expect(at(cells, 1100).shake).toBe(0)
      for (const ms of [150, 951, 1151, 1351, 2551]) expect(at(cells, ms, true).shake).toBe(0)
    }
    expect(at(EMPTY, 1351).shake).toBeGreaterThan(0.75)
    // a near miss's third column stops late: its shake comes at 2550, not 1350
    expect(at(NEAR, 1351).shake).toBe(0)
    expect(at(NEAR, 2551).shake).toBeGreaterThan(0.75)
    expect(spinFx(null, 0.5, false)).toEqual({ shake: 0, dim: 0, vignette: 0, colFrame: 0, colGold: false, slowCol3: false, pulse: 1, gray: 0 })
    expect(spinFx({ e: 'hit' }, 0.5, false)).toEqual(spinFx(null, 0.5, false))
    for (const b of [{ e: 'reels', cells: null }, { e: 'reels', cells: [99, -4] }, { e: 'reels' }]) {
      for (const t of [0, 0.1, 0.5, 1]) expect(() => spinFx(b, t, false)).not.toThrow()
    }
  })

  it('spinFx: a soldier near miss plays as a crystal one, its frame gold', () => {
    expect(readBoard(SOLDIER_MISS)).toMatchObject({ win: null, nearMiss: false, soldierMiss: true, missLines: [[0, 1, 2]] })
    expect(at(SOLDIER_MISS, 1140)).toMatchObject({ colFrame: 0, slowCol3: false })
    for (let ms = 1160; ms < 2540; ms += 20) {
      const fx = at(SOLDIER_MISS, ms)
      const near = at(NEAR, ms)
      expect(fx, `${ms}`).toMatchObject({ colFrame: near.colFrame, vignette: near.vignette, slowCol3: true, pulse: near.pulse, gray: 0, colGold: true })
    }
    expect(at(SOLDIER_MISS, 1351).shake).toBe(0)
    expect(at(SOLDIER_MISS, 2551).shake).toBeGreaterThan(0.75)
    // column 3 stops: the soldiers go grey, the frame and the vignette clear
    for (const ms of [2800, 3200, 3470]) expect(at(SOLDIER_MISS, ms)).toMatchObject({ colFrame: 0, vignette: 0, slowCol3: false, pulse: 1, gray: 1 })
    for (const ms of [1600, 2200, 3200]) expect(at(SOLDIER_MISS, ms).dim).toBe(0)
    // a crystal near miss stays purple
    expect(at(NEAR, 1400).colGold).toBe(false)
    // a feature-world reels beat has no soldier near miss
    const fw = { e: 'reels', world: 'feature', cells: SOLDIER_MISS }
    expect(spinFx(fw, 1400 / beatMs(fw), false)).toMatchObject({ colFrame: 0, slowCol3: false })
  })

  it('spinFx: an empty spin dims between 1470 and 1720 ms', () => {
    expect(at(EMPTY, 1460).dim).toBe(0)
    expect(at(EMPTY, 1500).dim).toBeGreaterThan(0)
    expect(at(EMPTY, 1600).dim).toBeGreaterThan(0)
    expect(at(EMPTY, 1721).dim).toBe(0)
    expect(at(EMPTY, 1750).dim).toBe(0)
    expect(at(EMPTY, 1600, true).dim).toBeGreaterThan(0) // the dim plays under reduced motion
    for (const cells of [NEAR, WIN, CRYSTALS]) expect(at(cells, 1600).dim).toBe(0)
    for (const ms of [500, 1200, 1600]) expect(at(EMPTY, ms)).toMatchObject({ vignette: 0, colFrame: 0, slowCol3: false, pulse: 1, gray: 0 })
  })

  it('spinFx: a near miss frames column 3 and vignettes from 1150 ms, then greys its crystals from 2550 ms', () => {
    expect(at(NEAR, 1140)).toMatchObject({ vignette: 0, colFrame: 0, slowCol3: false, pulse: 1, gray: 0 })
    for (let ms = 1160; ms < 2540; ms += 20) {
      const fx = at(NEAR, ms)
      expect(fx.colFrame, `${ms}`).toBeGreaterThan(0)
      expect(fx.vignette, `${ms}`).toBeGreaterThan(0)
      expect(fx.slowCol3, `${ms}`).toBe(true)
      expect(Math.abs(fx.pulse - 1), `${ms}`).toBeLessThanOrEqual(0.07 + 1e-9)
      expect(fx.gray).toBe(0)
    }
    // the crystals pulse ±7 % (a 500 ms period) and the frame pulses (400 ms)
    const pulses = Array.from({ length: 50 }, (_, i) => at(NEAR, 1200 + 10 * i).pulse)
    expect(Math.max(...pulses)).toBeCloseTo(1.07, 2)
    expect(Math.min(...pulses)).toBeCloseTo(0.93, 2)
    const frames = Array.from({ length: 40 }, (_, i) => at(NEAR, 1200 + 10 * i).colFrame)
    expect(Math.max(...frames) - Math.min(...frames)).toBeGreaterThan(0.3)
    expect(at(NEAR, 1400).vignette).toBe(1)
    // column 3 stops: the crystals go grey, the frame and the vignette clear
    for (const ms of [2800, 3200, 3470]) expect(at(NEAR, ms)).toMatchObject({ colFrame: 0, vignette: 0, slowCol3: false, pulse: 1, gray: 1 })
    expect(at(NEAR, 2600).gray).toBeGreaterThan(0)
    expect(at(NEAR, 1700, true)).toMatchObject({ slowCol3: true, shake: 0 })
    expect(at(NEAR, 1700, true).vignette).toBe(1)
  })

  it('spinFx: a crystal win shakes S2 at its banner', () => {
    const b = reels(CRYSTALS)
    expect(beatMs(b)).toBe(1470 + 2 * 120 + 700 + 900)
    const banner = 1470 + 2 * 120 + 700
    expect(at(CRYSTALS, banner - 10).shake).toBe(0)
    expect(at(CRYSTALS, banner + 1).shake).toBeGreaterThan(4.5) // S2 (5 px) at its peak
    expect(at(CRYSTALS, banner + 1, true).shake).toBe(0)
    // the crystals keep pulsing from the banner
    const pulses = Array.from({ length: 50 }, (_, i) => at(CRYSTALS, banner + 10 * i).pulse)
    expect(Math.max(...pulses)).toBeGreaterThan(1.05)
    expect(at(CRYSTALS, 1600)).toMatchObject({ dim: 0, vignette: 0, colFrame: 0, gray: 0 })
  })

  it('spinFx: a Feature Spin reels beat (an old V6.1 round) spins and stops, with no near miss and no crystal count', () => {
    const feat = (cells: number[], ms: number) => { const b = { e: 'reels', world: 'feature', cells }; return spinFx(b, ms / beatMs(b), false) }
    for (const ms of [960, 1500, 2000, 2340, 2600, 3000]) {
      expect(feat(NEAR, ms), `${ms}`).toMatchObject({ vignette: 0, colFrame: 0, slowCol3: false, pulse: 1, gray: 0 })
    }
    expect(feat(NEAR, 1150).shake).toBeGreaterThan(0.75) // its column 3 stops on time
    expect(feat(NEAR, 2350).shake).toBe(0)
    const banner = 1270 + 2 * 120 + 700
    for (const ms of [banner + 1, banner + 60, banner + 200]) expect(feat(CRYSTALS, ms)).toMatchObject({ shake: 0, pulse: 1 })
  })
})

describe('game feel beats', () => {
  const texts = (calls: Call[]) => calls.filter(([k]) => k === 'fillText').map(([, a]) => String(a[0]))
  const sol = (id: number, extra: object = {}) => ({ id, type: 0, level: 1, hp: 100, atk: 10, hpMult: 100, atkMult: 100, ...extra })

  it('renders kill beats with a streak, summons with ×12 boosts and a hellfire burst, and an end below its spent without throwing', () => {
    const calls: Call[] = []
    const sc = scene({}, 844, 300, calls)
    const base = { ...initialState(), soldier: sol(1), streak: 3, monster: { tier: 1, hp: 0, maxHp: 10, pay: 1_000 } }
    // sampled at 250 ms: the stats bar's plaque already counts this kill
    const at250 = 250 / beatMs({ e: 'kill' })
    sc.render(base, { e: 'kill', pay: 1_000, total: 1_250, streak: 3, mult: 125 }, at250)
    expect(texts(calls)).toContain('STREAK 3 ×1.25')
    for (const [mult, str] of [[110, 'STREAK 3 ×1.1'], [150, 'STREAK 3 ×1.5'], [200, 'STREAK 3 ×2']] as const) {
      calls.length = 0
      sc.render(base, { e: 'kill', pay: 1_000, total: 1_250, streak: 3, mult }, at250)
      expect(texts(calls)).toContain(str)
    }
    calls.length = 0
    calls.length = 0
    sc.render({ ...base, mult: 0 }, { e: 'kill', pay: 1_000, total: 1_000, streak: 1, mult: 100 }, at250)
    expect(texts(calls)).toContain(S.reward(mult(1_000))) // its reward is up
    expect(texts(calls)).toContain('STREAK 1 ×1')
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
    // Part 3 Task 8: a V7.2 first opening soldier with ×12 boosts: its wheel and power-up, at any t
    const v72 = annotate([{ e: 'enterFeature', tier: 3 }, { e: 'legion', tier: 3, count: 1, strength: 163 },
      { e: 'summon', world: 'feature', soldier: { ...boosted, strength: 163, revived: false }, queued: false }])
    const st72 = apply(apply(initialState(), v72[0]), v72[1])
    for (const t of [0, 0.3, 0.45, 0.6, 0.8, 1]) expect(() => sc.render(st72, v72[2], t)).not.toThrow()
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

describe('V7.2 copy', () => {
  it('gives the spec copy for its example values', () => {
    expect(S.loneSoldier(163)).toBe('Lone Soldier ×1.63')
    expect(S.legionStrength(87)).toBe('Legion Strength ×0.87')
    expect(S.revival).toBe('👻 Revival')
    expect(S.warHorn).toBe('📯 War Horn')
    expect(S.reinforcement).toBe('Reinforcement!')
    expect(S.lordHp(24_829, 26_090)).toBe('24,829 / 26,090')
    expect(S.giantBar(1)).toBe('ARMORED GIANT · TIER 1')
    expect(S).not.toHaveProperty('critTimes') // Task 5: the Giant's crit says "CRIT!"
  })

  it('gives the hit-feel copy', () => {
    expect(S.critShout).toBe('CRIT!')
    expect(S).not.toHaveProperty('critDamage') // Task 5: a crit's number is the white "−360" under "CRIT!"
    expect(S.lordDamage(24_829)).toBe('−24,829')
    expect(S.lordDamage(600)).toBe('−600')
    // R10: no caption under a counter's red number (the rule goes in the rulebook)
    expect(S).not.toHaveProperty('counterNote')
    expect(S).not.toHaveProperty('bossCounterNote')
  })

  it('gives the kill and stage copy', () => {
    // the stats bar's TOTAL and streak plaque, and the rate that flies to a kill's reward (a streak's, a gold chest's)
    expect(S.total).toBe('TOTAL')
    expect(S.streakChip(4, 1.25)).toBe('STREAK 4 ×1.25')
    expect(S.streakChip(11, 2)).toBe('STREAK 11 ×2')
    expect([S.rate(10), S.rate(1.25)]).toEqual(['×10', '×1.25'])
    for (const gone of ['streakLine', 'streak', 'goldChip']) expect(S).not.toHaveProperty(gone)
    // Part 3 Task 6: the stage banners and the boss banner (the demo's words); the old one-line banner is gone
    expect(S).not.toHaveProperty('stageBanner')
    expect([S.stageWord(2), S.newStage, S.moreTier(2)]).toEqual(['STAGE 2', 'NEW STAGE', 'MORE TIER-2 MONSTERS'])
    expect([S.stageWord(7), S.growStronger, S.stageMults(1.69)]).toEqual(['STAGE 7', 'MONSTERS GROW STRONGER', 'REWARD ×1.69 · HP ×1.69'])
    expect([S.stageMults(1.3), S.stageMults(1_234.5)]).toEqual(['REWARD ×1.3 · HP ×1.3', 'REWARD ×1,234.5 · HP ×1,234.5'])
    expect([S.bossWord, S.giantAwakens, S.bossOdds(1_101, 5)]).toEqual(['BOSS', 'THE ARMORED GIANT AWAKENS', 'REWARD 1,101× · TREASURE UP TO ×5'])
    // the reward as the Feature result writes it (S.resultWhole): "325.50×", "217×"
    expect([S.bossOdds(325.5, 1.5), S.bossOdds(217, 2)]).toEqual(['REWARD 325.50× · TREASURE UP TO ×1.5', 'REWARD 217× · TREASURE UP TO ×2'])
  })
})

describe('V7.2 beats', () => {
  const texts = (calls: Call[]) => calls.filter(([k]) => k === 'fillText').map(([, a]) => String(a[0]))
  const sol = (id: number, extra: object = {}) =>
    ({ id, type: 1, level: 2, hp: 300, atk: 120, hpMult: 400, atkMult: 200, strength: 87, revived: false, ...extra })
  const feature = { ...initialState(), world: 'feature', featureTier: 3 }
  const legion = { ...feature, legion: { count: 4, strength: 87 }, coffins: 4 }
  const fighting = { ...legion, coffins: 0, soldier: sol(1), queue: [sol(2), sol(3)] }
  const lord = { ...fighting, boss: { hp: 24_829, maxHp: 26_090, counter: 600 } }
  const LAYOUTS = [[844, 300], [390, 640], [320, 397], [844, 293]]
  /** The texts drawn by one render at each layout (all of them must hold the same texts). */
  function drawn(state: object, beat: object | null, t: number) {
    const out: string[][] = []
    for (const [w, h] of LAYOUTS) {
      const calls: Call[] = []
      scene({}, w, h, calls).render(state, beat, t)
      out.push(texts(calls))
    }
    return out
  }
  const everywhere = (state: object, beat: object | null, t: number, str: string) => drawn(state, beat, t).every((x) => x.includes(str))
  const nowhere = (state: object, beat: object | null, t: number, str: string) => drawn(state, beat, t).every((x) => !x.includes(str))

  const cases: [string, object, object][] = [
    ['legion', feature, { e: 'legion', tier: 3, count: 4, strength: 87 }],
    ['legion (one)', feature, { e: 'legion', tier: 1, count: 1, strength: 163 }],
    ['opening summon', legion, { e: 'summon', world: 'feature', soldier: sol(1), queued: false }],
    ['queued opening summon', { ...legion, coffins: 3, soldier: sol(1) }, { e: 'summon', world: 'feature', soldier: sol(2), queued: true }],
    ['fourth coffin', { ...legion, coffins: 1, soldier: sol(1), queue: [sol(2), sol(3)] }, { e: 'summon', world: 'feature', soldier: sol(4), queued: true }],
    ['reinforcement', fighting, { e: 'summon', world: 'feature', soldier: sol(4, { strength: 100 }), queued: true }],
    ['takeover', { ...fighting, soldier: null }, { e: 'takeover', soldier: 2 }],
    ['boss', { ...fighting, monster: null }, { e: 'boss', tier: 3, hp: 26_090, counter: 600 }],
    ['bossHit', lord, { e: 'bossHit', dmg: 120, crit: false, bossHp: 24_709 }],
    ['bossHit crit', lord, { e: 'bossHit', dmg: 360, crit: true, bossHp: 24_469 }],
    ['bossHit felling', { ...lord, boss: { hp: 50, maxHp: 26_090, counter: 600 } }, { e: 'bossHit', dmg: 360, crit: true, bossHp: 0 }],
    ['bossCounter', lord, { e: 'bossCounter', dmg: 600, soldierHp: 0 }],
    ['horn', lord, { e: 'horn' }],
    ['revive', { ...lord, soldier: null }, { e: 'revive', soldier: sol(1, { hp: 150, atk: 60, revived: true }) }],
    ['bossFall', { ...lord, boss: { hp: 0, maxHp: 26_090, counter: 600 } }, { e: 'bossFall', prize: 1_101 * PAY_UNIT, treasure: 200, pay: 2_202 * PAY_UNIT, total: 2_300 * PAY_UNIT }],
    ['exitFeature (Lord survives)', lord, { e: 'exitFeature', cleared: false, kills: 35, quota: 35, bossHp: 3_210, bossMaxHp: 26_090 }],
    ['exitFeature (not reached)', fighting, { e: 'exitFeature', cleared: false, kills: 12, quota: 35, bossHp: null, bossMaxHp: null }],
  ]

  it('renders each new beat at t = 0, 0.5 and 1, portrait and landscape, without throwing', () => {
    for (const reducedMotion of [false, true]) {
      for (const [w, h] of LAYOUTS) {
        const sc = scene({ reducedMotion }, w, h)
        for (const [name, state, beat] of cases) {
          for (const t of [0, 0.5, 1]) expect(() => sc.render(state, beat, t), `${name} at ${t}, ${w}×${h}`).not.toThrow()
          expect(() => sc.render(apply(state, beat)), `${name} after`).not.toThrow()
        }
      }
    }
  })

  it('the coffins: Legion Strength or Lone Soldier at the end of the legion beat; boosts hidden until a soldier enters', () => {
    expect(everywhere(feature, cases[0][2], 1, 'Legion Strength ×0.87')).toBe(true)
    expect(everywhere(feature, cases[1][2], 1, 'Lone Soldier ×1.63')).toBe(true)
    expect(nowhere(feature, cases[0][2], 0, 'Legion Strength ×0.87')).toBe(true)
    for (const t of [0.3, 0.9]) expect(everywhere(feature, cases[0][2], t, 'Legion Strength ×0.87'), `it stays up at ${t}`).toBe(true)
    // the first opening summon enters the fight: its boosts and Legion Strength are revealed
    expect(everywhere(legion, cases[2][2], 0.9, 'HP ×4')).toBe(true)
    expect(everywhere(legion, cases[2][2], 0.9, 'Legion Strength ×0.87')).toBe(true)
    // a queued one keeps them hidden, and the queue shows "?"
    for (const t of [0, 0.5, 0.9, 1]) expect(nowhere(cases[3][1], cases[3][2], t, 'HP ×4')).toBe(true)
    expect(everywhere(fighting, null, 0, '?')).toBe(true)
    // a takeover is an entry: the reveal plays
    expect(everywhere(cases[6][1], cases[6][2], 0.8, 'HP ×4')).toBe(true)
    // a Reinforcement: the banner, no Legion Strength
    expect(everywhere(fighting, cases[5][2], 0.5, 'Reinforcement!')).toBe(true)
    // Part 3 Task 8: as the player plays them (annotated), the first opening soldier and a takeover reveal their boosts
    // with the power-up's tokens instead: HP ×4, ATK ×2, LEGION ×0.87, and no popups beside the soldier
    const a = annotate([{ e: 'enterFeature', tier: 3 }, cases[0][2], cases[2][2], ...[2, 3, 4].map((id) => ({ e: 'summon', world: 'feature', soldier: sol(id), queued: true })),
      { e: 'fall', soldier: 1 }, { e: 'takeover', soldier: 2 }])
    const played = playbackBeats(a)
    const empower = played.findIndex((x: any) => x.e === 'empower')
    for (const [beats, i, short] of [[played, empower, false], [a, 7, true]] as const) {
      const b = beats[i]
      expect(b.power, `${b.e}`).toMatchObject({ full: !short, atk: 2, hp: 4, legion: 0.87 })
      const st = stateAt(beats, i - 1)
      const p = powerPlan(b)
      const tokenAt = (kind: string) => p.tokens.find((k: any) => k.kind === kind).at + 250
      expect(everywhere(st, b, tokenAt('hp') / beatMs(b), 'HP ×4'), `${b.e} HP`).toBe(true)
      expect(everywhere(st, b, tokenAt('atk') / beatMs(b), 'ATK ×2'), `${b.e} ATK`).toBe(true)
      expect(everywhere(st, b, tokenAt('legion') / beatMs(b), 'LEGION ×0.87'), `${b.e} LEGION`).toBe(true)
      for (const t of [0.1, 0.5, 0.9, 1]) expect(nowhere(st, b, t, 'Legion Strength ×0.87'), `${b.e} at ${t}`).toBe(true)
    }
  })

  it('a revived soldier taking over has no entry reveal: no boosts, no Legion Strength', () => {
    const [, state, beat] = cases[6] as [string, any, any]
    const revived = { ...state, queue: state.queue.map((q: any) => (q.id === beat.soldier ? { ...q, revived: true } : q)) }
    expect(everywhere(state, beat, 0.8, 'HP ×4')).toBe(true) // (the same takeover, not revived, reveals it)
    expect(nowhere(revived, beat, 0.8, 'HP ×4')).toBe(true)
    expect(nowhere(revived, beat, 0.8, 'Legion Strength ×0.87')).toBe(true)
    // Part 3 Task 8: annotated, it gets no wheel and no power-up either (its boosts were shown at its summon)
    const a = annotate([{ e: 'enterFeature', tier: 3 }, { e: 'legion', tier: 3, count: 2, strength: 87 },
      { e: 'summon', world: 'feature', soldier: sol(1), queued: false }, { e: 'summon', world: 'feature', soldier: sol(2), queued: true },
      { e: 'fall', soldier: 1 }, { e: 'revive', soldier: sol(1, { hp: 150, atk: 60, revived: true }) }, { e: 'takeover', soldier: 2 },
      { e: 'fall', soldier: 2 }, { e: 'takeover', soldier: 1 }])
    expect(a[6].power).toMatchObject({ full: false })
    expect(a[8]).not.toHaveProperty('power')
    expect(beatMs(a[8])).toBe(beatMs({ e: 'takeover', soldier: 1 }))
    for (const t of [0, 0.5, 0.8, 1]) expect(nowhere(stateAt(a, 7), a[8], t, 'HP ×4'), `${t}`).toBe(true)
  })

  it('a V6.1 Feature Spin (no legion) shows its boosts at the summon and no "?"', () => {
    const old = { ...feature, soldier: sol(1, { strength: undefined }), queue: [sol(2)] }
    expect(everywhere(old, { e: 'summon', world: 'feature', soldier: sol(3), queued: true }, 0.9, 'HP ×4')).toBe(true)
    expect(nowhere(old, null, 0, '?')).toBe(true)
    expect(nowhere(old, { e: 'takeover', soldier: 2 }, 0.8, 'HP ×4')).toBe(true)
  })

  it('the Undead Lord: its name and HP as numbers, never a percentage; lunges, CRIT!', () => {
    expect(everywhere(lord, null, 0, 'ARMORED GIANT · TIER 3')).toBe(true)
    expect(everywhere(lord, null, 0, '24,829 / 26,090')).toBe(true)
    expect(drawn(lord, null, 0).every((x) => !x.some((s) => s.includes('%')))).toBe(true)
    expect(everywhere(cases[7][1], cases[7][2], 1, '26,090 / 26,090')).toBe(true)
    expect(everywhere(lord, cases[9][2], 0.7, 'CRIT!')).toBe(true)
    expect(everywhere(lord, cases[9][2], 0.7, '−360')).toBe(true)
    expect(everywhere(lord, cases[9][2], 0.7, '24,469 / 26,090')).toBe(true)
    expect(nowhere(lord, cases[8][2], 0.7, 'CRIT!')).toBe(true)
    // the felling blow's damage is shown as is, the HP at 0
    expect(everywhere(cases[10][1], cases[10][2], 0.7, '−360')).toBe(true)
    expect(everywhere(cases[10][1], cases[10][2], 0.7, '0 / 26,090')).toBe(true)
    expect(everywhere(lord, cases[11][2], 0.7, '−600')).toBe(true)
  })

  it('the banners: War Horn and Revival', () => {
    expect(everywhere(lord, cases[12][2], 0.5, '📯 War Horn')).toBe(true)
    expect(everywhere(cases[13][1], cases[13][2], 0.5, '👻 Revival')).toBe(true)
  })

  it('the old banners are gone: no "Armored Giant falls!", no Clear Prize line, no failure banner in the window (the Feature result says it)', () => {
    const giantLine = (s: string) => /falls!|Clear Prize|Giant's Treasure|survives|not reached|^\+/.test(s)
    for (const t of [0.05, 0.2, 0.5, 0.7, 0.9]) {
      expect(drawn(cases[14][1], cases[14][2], t).every((x) => !x.some(giantLine)), `bossFall at ${t}`).toBe(true)
      for (const k of [15, 16]) expect(drawn(cases[k][1], cases[k][2], t).every((x) => !x.some(giantLine)), `${cases[k][0]} at ${t}`).toBe(true)
    }
    // the Giant still sinks in its bossFall, and the HUD total still rolls to the round's
    const T = (t: number) => drawn(cases[14][1], cases[14][2], t)[0]
    expect(T(1)).toContain(mult(2_300 * PAY_UNIT))
    expect(T(0.2)).not.toContain(mult(2_300 * PAY_UNIT))
  })

  it('a round capped at bossFall ends with the Lord fallen, not standing', () => {
    const end = apply(cases[14][1], cases[14][2])
    expect(end.boss).not.toBe(null)
    const beat = { e: 'end', total: 2_300 * PAY_UNIT, normal: 0, feature: 2_300 * PAY_UNIT, capped: true, spent: PAY_UNIT }
    expect(nowhere(end, beat, 1, 'Armored Giant')).toBe(true)
  })

  it('a capped round draws no "MAX WIN" (nor "Total") banner in the window: MAX WIN is the overlay\'s (src/overlay.js)', () => {
    const end = apply(cases[14][1], cases[14][2])
    const beat = { e: 'end', total: 2_300 * PAY_UNIT, normal: 0, feature: 2_300 * PAY_UNIT, capped: true, spent: PAY_UNIT }
    /** No text drawn at any layout contains `str`. */
    const none = (b: object, t: number, str: string) => drawn(end, b, t).every((x) => x.every((s) => !s.includes(str)))
    for (const b of [beat, annotate([beat])[0]]) {
      for (const t of [0, 0.1, 0.5, 1]) {
        expect(none(b, t, 'MAX WIN'), `t ${t}`).toBe(true)
        expect(none(b, t, 'Total'), `t ${t}`).toBe(true)
      }
    }
    // an uncapped win keeps its Total banner
    expect(everywhere(end, { ...beat, capped: false, total: 3 * PAY_UNIT }, 0.5, 'Total 3.00×')).toBe(true)
  })

  it('beatFx: hits on the Lord flash it, its counter flashes the soldier, a crit shakes; reduced motion none', () => {
    const peak = (b: any, k: 'shake' | 'rot' | 'flashSoldier' | 'flashMonster', reduced = false) =>
      Math.max(...Array.from({ length: 41 }, (_, i) => beatFx(b, i / 40, reduced)[k]))
    expect(peak(cases[8][2], 'flashMonster')).toBeGreaterThan(0)
    expect(peak(cases[9][2], 'shake')).toBeGreaterThan(0)
    expect(peak(cases[8][2], 'shake')).toBeCloseTo(2)
    expect(peak(cases[11][2], 'flashSoldier')).toBeGreaterThan(0)
    for (const [, , b] of cases) for (const k of ['shake', 'rot', 'flashSoldier', 'flashMonster'] as const) expect(peak(b, k, true)).toBe(0)
  })
})

describe('the cabinet and the battle window', () => {
  it("centres the portrait reel body with room for the lever", () => {
    for (const [w, h, dpr] of [[390, 673, 1], [390, 673, 3], [604, 1070, 1.333], [1082, 1950, 2.625]]) {
      const L = computeLayout(w, h, dpr, 40)
      expect(Math.abs(2 * L.cabX + 70 * L.rs - w)).toBeLessThanOrEqual(1)
      expect(L.cabX + 75 * L.rs).toBeLessThanOrEqual(w - Math.round(6 * dpr))
    }
  })

  // The phone sizes' scenes (CSS px at dpr 1: the page minus its bars), and the reel and lane scales they had before
  // the cabinet: its symbols are never smaller.
  const SIZES = [
    { name: '320x568', w: 320, h: 397, s: 2, rs: 3 },
    { name: '390x844', w: 390, h: 673, s: 2, rs: 4 },
    { name: '844x390', w: 844, h: 293, s: 3, rs: 4 },
  ]
  type Box = { x: number; y: number; w: number; h: number }
  const inside = (a: Box, b: Box) => a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h
  const overlap = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

  for (const z of SIZES) {
    it(`${z.name}: the symbols keep their size, and the lane its scale`, () => {
      const L = computeLayout(z.w, z.h, 1, 40)
      expect([L.s, L.rs]).toEqual([z.s, z.rs])
    })

    it(`${z.name}: the cabinet, the lever and the window are inside the scene, apart; the lane is inside the window`, () => {
      const L = computeLayout(z.w, z.h, 1, 40)
      const sc = scene({}, z.w, z.h)
      sc.render(initialState())
      const lay = sc.layout()
      const canvas = { x: 0, y: 0, w: z.w, h: z.h }
      for (const k of ['reels', 'window', 'lever'] as const) expect(inside(lay[k], canvas), k).toBe(true)
      expect(overlap(lay.reels, lay.window)).toBe(false)
      expect(overlap(lay.lever, lay.window)).toBe(false)
      // a 44×44 tap target at every size; in landscape with wall between it and the window
      expect(lay.lever.w).toBeGreaterThanOrEqual(44)
      expect(lay.lever.h).toBeGreaterThanOrEqual(44)
      if (lay.landscape) {
        expect(lay.window.x - (lay.lever.x + lay.lever.w)).toBeGreaterThanOrEqual(6)
        expect(lay.window.x - (lay.reels.x + lay.reels.w)).toBeGreaterThanOrEqual(16) // the knob's not against the frame
      }
      // the platforms, the fighters on them and the Undead Lord stand inside the window's inside, under its stats bar
      const top = L.laneTop + L.hudH
      expect(L.platforms[0]).toBeGreaterThanOrEqual(L.laneX)
      expect(L.platforms[4] + 32 * L.s).toBeLessThanOrEqual(L.laneX + L.laneW)
      expect(L.py + 10 * L.s).toBeLessThanOrEqual(L.laneBottom)
      expect(L.py + 2 * L.s - 48 * L.s).toBeGreaterThanOrEqual(top)
      expect(lay.lane.top).toBe(lay.window.y)
      expect(lay.lane.bottom).toBeLessThanOrEqual(lay.window.y + lay.window.h)
    })

    it(`${z.name}: a tap on the knob or the lever's plate pulls it; on the reels, the crest or the lane it does not`, () => {
      const sc = scene({}, z.w, z.h)
      sc.render(initialState())
      const lay = sc.layout()
      const { x: ax, y: ay, r } = lay.art // art px (x, y) is at (ax + x·r, ay + y·r)
      expect(lay.reels.w).toBe(75 * r) // the cabinet is 75 art px wide
      const knob = { x: ax + 71 * r, y: ay + 17 * r } // the knob's centre at rest
      const plate = { x: ax + 71 * r, y: ay + 45 * r }
      expect(leverHit(lay, knob.x, knob.y)).toBe(true)
      expect(leverHit(lay, plate.x, plate.y)).toBe(true)
      expect(leverHit(lay, ax + 35 * r, ay + 39 * r)).toBe(false) // the middle reel
      expect(leverHit(lay, ax + 60 * r, ay + 30 * r)).toBe(false) // the right reel
      expect(leverHit(lay, ax + 35 * r, lay.reels.y + 3)).toBe(false) // the crest
      expect(leverHit(lay, lay.lane.x + lay.lane.w / 2, lay.lane.ground - 10)).toBe(false)
      expect(leverHit(null, knob.x, knob.y)).toBe(false)
    })
  }

  it('portrait: the line has its band between the cabinet and the window (320: the crest one scale smaller; 390: three rows)', () => {
    const band = (w: number, h: number) => {
      const sc = createScene(fakeCanvas(w, h), { reducedMotion: false, lineRoom: 40 })
      sc.render(initialState())
      const lay = sc.layout()
      return lay.window.y - (lay.reels.y + lay.reels.h)
    }
    // a one-row line is 24 px at 320 (13 px text, 3 px padding), 28 px at 390; three rows (a refund and its note) 62
    expect(band(320, 397)).toBeGreaterThanOrEqual(24 + 4)
    expect(band(390, 673)).toBeGreaterThanOrEqual(62 + 4)
    // the same in CSS px at dpr 2 and 3 (the crest is one CSS px per art px smaller)
    for (const dpr of [1, 2, 3]) {
      const L = computeLayout(320 * dpr, 397 * dpr, dpr, 40)
      expect((L.win.y - (L.cabY + 72 * L.rs)) / dpr, `320x397@${dpr}`).toBeGreaterThanOrEqual(24 + 4)
      expect(L.crestS, `320x397@${dpr}`).toBe(L.rs - dpr)
      const P = computeLayout(390 * dpr, 673 * dpr, dpr, 40)
      expect((P.win.y - (P.cabY + 72 * P.rs)) / dpr, `390x673@${dpr}`).toBeGreaterThanOrEqual(62 + 4)
    }
    expect(computeLayout(320, 397, 1, 40).crestS).toBe(2)
    expect(computeLayout(390, 673, 1, 40).crestS).toBe(4) // room enough: the full crest
    expect(computeLayout(844, 293, 1, 40).crestS).toBe(4)
  })

  it('a big win\'s end beat draws no Total banner and no celebration in the window: the overlay shows it', () => {
    const total = 63.2 * PAY_UNIT
    const plain = { e: 'end', total, normal: total, feature: 0, capped: false, spent: PAY_UNIT }
    const [big] = annotate([plain])
    expect(big.big).toBeDefined()
    const st = { ...initialState(), total }
    expect(textsAt(st, plain, 400)).toContain(S.totalBanner(mult(total)))
    expect(textsAt(st, big, 400)).not.toContain(S.totalBanner(mult(total)))
    const rects = (b: any) => callsAt(st, b, 400).filter(([k]) => k === 'fillRect').length
    expect(rects(big)).toBeLessThan(rects(plain))
  })
  it('the stats bar hides TOTAL and its number while the big win, MAX WIN or the Feature result counts, so it does not give the win away; both are back when the screen ends', () => {
    const total = 63.2 * PAY_UNIT
    const st = { ...initialState(), total, stage: 3 }
    const plain = { e: 'end', total, normal: total, feature: 0, capped: false, spent: PAY_UNIT }
    const feature = annotate([{ e: 'enterFeature', tier: 3 }, { e: 'kill', pay: total, total, streak: 1, mult: 100 },
      { e: 'exitFeature', cleared: false, kills: 35, quota: 35, bossHp: 10, bossMaxHp: 26_090 }, plain])[2]
    const bar = (b: any, ms: number) => textsAt(st, b, ms).filter((x) => x === S.total || x === mult(total))
    const pre = resultBigLen(feature.result)
    expect(pre).toBeGreaterThan(0)
    for (const [name, b] of [['big win', annotate([plain])[0]], ['MAX WIN', annotate([{ ...plain, capped: true }])[0]], ["a Feature Spin's big win and its result", feature]] as const) {
      const len = beatMs(b)
      for (const ms of [0, 100, len / 2, len - 20, ...(b === feature ? [pre - 20, pre + 20, pre + 1500] : [])]) {
        expect(bar(b, ms), `${name} at ${ms}`).toEqual([])
        expect(textsAt(st, b, ms), `${name} at ${ms}: the rest of the bar stays`).toContain(S.stage(3))
      }
      expect(bar(b, len), `${name}, over`).toEqual([S.total, mult(total)])
    }
    // a V6.1 Feature Spin's end (no result screen) and a round with neither keep it (its Total banner says the same number)
    for (const b of [{ e: 'exitFeature' }, plain]) expect(bar(b, 400)).toEqual(expect.arrayContaining([S.total, mult(total)]))
  })
  it('390x844: the Total banner sits in the sky, clear of the fighters\' labels over their heads', () => {
    const calls: Call[] = []
    const sc = createScene(fakeCanvas(390, 673, calls), { reducedMotion: false, lineRoom: 40 })
    const st = { ...initialState(), soldier: { id: 1, type: 0, level: 1, hp: 180, atk: 60, hpMult: 100, atkMult: 100 },
      monster: { tier: 2, hp: 530, maxHp: 530, pay: 101 }, total: 4600 }
    sc.render(st, { e: 'end', total: 4600, spent: 10_000 }, 0.5)
    const L = computeLayout(390, 673, 1, 40)
    const { cy, h } = bannerBand(L, 1.8)
    const banner = textAt(calls, S.totalBanner('0.46×'))
    expect(banner?.y).toBe(cy + 1)
    // the labels' top row is the type line (its text centred in its line)
    const typeH = Math.round(Math.round(L.font * 0.8) * 1.35)
    for (const str of [S.monsterLine(2, undefined, 101), S.soldierLine(0, 1, 60)]) {
      const label = textAt(calls, str)
      expect(label, str).toBeTruthy()
      const labelTop = label!.y - 1 - typeH / 2
      expect(cy + h / 2, str).toBeLessThanOrEqual(labelTop - 4)
    }
    expect(textAt(calls, '530 / 530')).toBeTruthy()
    expect(textAt(calls, '180 / 180')).toBeTruthy()
  })

  it('at dpr 2 and 3, and on a desktop, the reel scale is never below what the reels had before the cabinet', () => {
    // [CSS width, height, dpr, the reel scale before]
    const before = [[320, 397, 2, 6], [390, 673, 2, 7], [844, 293, 2, 8], [320, 397, 3, 9], [390, 673, 3, 10], [844, 293, 3, 12],
      [1280, 689, 1, 7], [1920, 950, 1, 9], [1024, 640, 1, 5]]
    for (const [w, h, dpr, rs] of before) expect(computeLayout(w * dpr, h * dpr, dpr, 40).rs, `${w}x${h}@${dpr}`).toBeGreaterThanOrEqual(rs)
  })

  it('the 320x568 Strike tap at (40, 40) stays off the lever', () => {
    const sc = scene({}, 320, 397)
    sc.render(initialState())
    expect(leverHit(sc.layout(), 40, 40)).toBe(false)
  })

  it('leverFx: a reels beat pulls the lever down and lets it back up; no other beat moves it; reduced motion lights the knob instead', () => {
    const ts = Array.from({ length: 101 }, (_, k) => k / 100)
    const reels = { e: 'reels', world: 'normal', cells: [0, 1, 2, 3, 4, 5, 0, 1, 2] }
    const ms = beatMs(reels)
    const swingAt = (at: number) => leverFx(reels, at / ms, false).swing
    // TL.spin: down 0–150 ms (ease-in), back 150–350 ms on a back curve (~10 % past the top, then settled)
    expect(swingAt(0)).toBe(0)
    expect(swingAt(75)).toBeGreaterThan(0)
    expect(swingAt(75)).toBeLessThan(0.5)
    expect(swingAt(150)).toBeCloseTo(1, 6)
    expect(Math.min(...Array.from({ length: 200 }, (_, i) => swingAt(150 + i)))).toBeLessThan(-0.05)
    expect(Math.min(...Array.from({ length: 200 }, (_, i) => swingAt(150 + i)))).toBeGreaterThanOrEqual(-0.11)
    expect(ts.filter((t) => t * ms >= 351).every((t) => leverFx(reels, t, false).swing === 0)).toBe(true)
    for (const b of [null, { e: 'hit' }, { e: 'summon' }, { e: 'end' }, 'reels']) for (const t of ts) expect(leverFx(b, t, false)).toEqual({ swing: 0, flash: 0 })
    for (const t of ts) expect(leverFx(reels, t, true).swing).toBe(0)
    expect(Math.max(...ts.map((t) => leverFx(reels, t, true).flash))).toBeGreaterThan(0)
  })

  it('four visible blanks stay unlit while a matching soldier trio lights up', () => {
    const lit = (reels: number[]) => rectsIn(callsAt({ ...initialState(), reels }, null, 0), '#a8782a') // the gold fill's top half (CELL_LIGHT.gold)
    expect(lit([4, 5, 4, 0, 5, 1, 2, 3, 0])).toHaveLength(0)
    expect(lit([4, 5, 4, 0, 5, 1, 0, 3, 0])).toHaveLength(3)
  })

  it('the reels show the owner\'s Infantry, Heavy Armour and Knight fitted to a cell; the feature orb; both blanks as one X', () => {
    const L = L390
    const r = L.rs
    const manifest = readManifest()
    // a cell's 16 px square (at the reel scale): column windows at 3, 25, 47, their rows from 11 + 2, 18 px apart
    const cell = (col: number, row: number) => ({ x: L.cabX + ([3, 25, 47][col] + 2) * r, y: L.cabY + (13 + row * 18) * r })
    /** The drawImage calls of 5 args at the translate drawSprite makes before each: [source, x, y, w, h]. */
    const draws = (calls: Call[]) => calls.flatMap(([k, a], i) => {
      if (k !== 'drawImage' || a.length !== 5) return []
      let j = i - 1
      while (j >= 0 && calls[j][0] !== 'translate') j--
      return [[a[0], Number(calls[j][1][0]) + Number(a[1]), Number(calls[j][1][1]) + Number(a[2]), Number(a[3]), Number(a[4])] as [any, number, number, number, number]]
    })
    const calls = callsAt({ ...initialState(), reels: [0, 1, 2, 3, 4, 5, 0, 1, 2] }, null, 0)
    const all = draws(calls)
    for (const [k, name] of ['sym-infantry', 'sym-heavyArmour', 'sym-knight'].entries()) {
      const got = all.filter(([img]) => String(img?.src).endsWith(`/${name}.png`))
      const { w, h } = manifest[name]
      const f = (16 * r) / Math.max(w, h)
      const dw = Math.round(w * f), dh = Math.round(h * f)
      expect(Math.max(dw, dh), name).toBe(16 * r)
      expect(got.map(([, x, y, gw, gh]) => [x, y, gw, gh]), name).toEqual([0, 2].map((row) => {
        const c = cell(k, row)
        return [Math.round(c.x + (16 * r - dw) / 2), Math.round(c.y + (16 * r - dh) / 2), dw, dh]
      }))
    }
    // the palette symbols: a 16·r square canvas in each of the middle row's cells
    const palette = all.filter(([img, , , w, h]) => img?.src === undefined && w === 16 * r && h === 16 * r)
    for (const col of [0, 1, 2]) {
      const c = cell(col, 1)
      expect(palette.filter(([, x, y]) => x === c.x && y === c.y), `col ${col}`).toHaveLength(1)
    }
    // a skull cell (4) and a tombstone cell (5) draw the same sprite, symBlank; the feature orb (3) its own
    const source = (col: number) => palette.find(([, x, y]) => x === cell(col, 1).x && y === cell(col, 1).y)![0]
    expect(ASSETS.symbols[4]).toBe('symBlank')
    expect(ASSETS.symbols[5]).toBe('symBlank')
    expect(source(1)).toBe(source(2))
    expect(source(0)).not.toBe(source(1))
    const own: Call[] = []
    drawSprite(fakeContext(own), 'symBlank', 0, 0, 1)
    expect(own.find(([k]) => k === 'drawImage')![1][0]).toBe(source(1))
    // spinning, the strip draws the pictures fitted to a cell too
    const spin = draws(callsAt(initialState(), { e: 'reels', world: 'normal', cells: [0, 1, 2, 3, 4, 5, 0, 1, 2] }, 0.2 * beatMs({ e: 'reels', world: 'normal' })))
      .filter(([img]) => /\/sym-[a-zA-Z]+\.png$/.test(String(img?.src)))
    expect(spin.length).toBeGreaterThan(0)
    for (const [img, , , w, h] of spin) expect(Math.max(w, h), String(img.src)).toBe(16 * r)
  })

  it('a reels beat shows the board that was on screen until its columns start (150 ms), then the spinning strip', () => {
    const r = L390.rs
    /** The symbols drawn (sprite pictures, and the 16·r palette canvases), each [source, x, y, w, h] at its translate. */
    const symbols = (calls: Call[]) => calls.flatMap(([k, a], i) => {
      if (k !== 'drawImage' || a.length !== 5) return []
      const src = String((a[0] as any)?.src)
      if (!/\/sym-[a-zA-Z]+\.png$/.test(src) && !((a[0] as any)?.src === undefined && Number(a[3]) === 16 * r && Number(a[4]) === 16 * r)) return []
      let j = i - 1
      while (j >= 0 && calls[j][0] !== 'translate') j--
      return [[a[0], Number(calls[j][1][0]) + Number(a[1]), Number(calls[j][1][1]) + Number(a[2]), Number(a[3]), Number(a[4])]]
    })
    const prev = [4, 5, 0, 1, 4, 2, 5, 0, 1] // the last round's board (no win, so nothing lit)
    const beat = { e: 'reels', world: 'normal', cells: [0, 0, 0, 1, 2, 4, 5, 1, 2] }
    const calls: Call[] = []
    const sc = createScene(fakeCanvas(390, 673, calls), { reducedMotion: false, lineRoom: 40 })
    sc.render({ ...initialState(), reels: prev })
    const still = symbols(calls.splice(0))
    expect(still).toHaveLength(9)
    for (const ms of [0, 100, 149]) {
      sc.render({ ...initialState(), reels: prev }, beat, ms / beatMs(beat))
      expect(symbols(calls.splice(0)), `${ms} ms`).toEqual(still)
    }
    // from 150 ms the columns run: the strip, stretched (not the old board)
    sc.render({ ...initialState(), reels: prev }, beat, 200 / beatMs(beat))
    expect(symbols(calls.splice(0))).not.toEqual(still)
    // no board before (the first spin, no welcome picture): the empty drum until the columns start
    sc.render(initialState(), beat, 100 / beatMs(beat))
    expect(symbols(calls.splice(0))).toHaveLength(0)
  })

  it("setLever says when the lever's look changed (the page draws again then), and every beat renders with it on or off", () => {
    const sc = scene()
    expect(sc.setLever(false)).toBe(false)
    expect(sc.setLever(true)).toBe(true)
    expect(sc.setLever(true)).toBe(false)
    for (const on of [true, false]) {
      sc.setLever(on)
      for (const t of [0, 0.1, 0.2, 0.5, 1]) expect(() => sc.render(initialState(), { e: 'reels', world: 'normal', cells: [0, 0, 0, 1, 2, 3, 4, 5, 0] }, t)).not.toThrow()
    }
  })

  /** The font size (px) of the last line drawn as `str`. */
  const lookSize = (calls: Call[], str: string) => {
    let font = '', px = 0
    for (const [k, a] of calls) {
      if (k === '=font') font = String(a[0])
      else if (k === 'fillText' && a[0] === str) px = Number(/([\d.]+)px/.exec(font)![1])
    }
    return px
  }
  it('the stats bar holds the Streak with its rate first, then Stage, Feature Spin and the total on one line, at every size', () => {
    const st = { ...initialState(), world: 'feature', featureTier: 3, stage: 3, streak: 15, streakMult: 200, total: 652_100, soldier: { id: 1, type: 1, level: 2, hp: 100, atk: 10, hpMult: 100, atkMult: 100 } }
    for (const z of SIZES) {
      const calls: Call[] = []
      createScene(fakeCanvas(z.w, z.h, calls, { em: 0.6 }), { reducedMotion: false }).render(st)
      const L = computeLayout(z.w, z.h, 1) // the test scenes keep no line room
      const bar = calls.filter(([k, a]) => k === 'fillText' && Math.abs(Number(a[2]) - (L.laneTop + Math.round(L.hudH / 2) + 1)) < 1).map(([, a]) => String(a[0]))
      // on the smallest phone, in this fake face (wider than the real one), the tier's pips alone say Feature Spin: the total keeps its size
      expect(bar, z.name).toEqual(['STREAK 15 ×2', 'Stage 3', ...(z.w > 340 ? ['Feature Spin'] : []), 'TOTAL', '65.21×'])
      expect(lookSize(calls, '65.21×'), z.name).toBeGreaterThanOrEqual(11)
      expect(rectsIn(calls, '#e070ff'), z.name).toHaveLength(3)
    }
  })
})

describe('health bars and labels', () => {
  const sol = (extra: object = {}) => ({ id: 1, type: 0, level: 1, hp: 100, atk: 40, maxHp: 100, ...extra })
  const mon = (extra: object = {}) => ({ tier: 1, config: 0, hp: 100, maxHp: 100, pay: 10_000, ...extra })
  const fighting = (s: object = {}, m: object = {}) => ({ ...initialState(), soldier: sol(s), monster: mon(m) })
  const L = L390

  it('the type lines: the soldier\'s type and ATK, the monster\'s name-n and pay', () => {
    expect(S.soldierLine(0, 1, 60)).toBe('Infantry Ⅰ · ATK 60')
    expect(S.soldierLine(0, 2)).toBe('Infantry Ⅱ')
    expect(S.soldierLine(1, 1, 12_960)).toBe('Heavy Armour Ⅰ · ATK 12960')
    expect(S.monsterLine(2, 5, 10_100)).toBe('Skeleton Lv4 · 1.01×')
    expect(S.monsterLine(1, 4, 123_400)).toBe('Slime Lv8 · 12.34×')
    expect(S.monsterLine(2, undefined, 10_100)).toBe('Skeleton · 1.01×')
    expect(S.monsterLine(2, 1.5, 10_100)).toBe('Skeleton · 1.01×')
  })

  it('L.sp is device px per spec px (the spec\'s battlefield is 800 px wide)', () => {
    for (const dpr of [1, 2, 3]) {
      for (const [w, h] of [[390, 673], [320, 397], [844, 293]] as const) {
        const lay = computeLayout(w * dpr, h * dpr, dpr, 40)
        expect(lay.sp, `${w}x${h}@${dpr}`).toBe(lay.laneW / 800)
      }
    }
  })

  it('labels: the type line, the HP number and the bar over the head, in the room the layout keeps, at every size', () => {
    const st = { ...initialState(), soldier: { id: 1, type: 0, level: 1, hp: 180, atk: 60, maxHp: 180 },
      monster: { tier: 2, config: 5, hp: 530, maxHp: 530, pay: 10_100 } }
    for (const [w, h] of [[390, 673], [320, 397], [844, 293]] as const) {
      const calls: Call[] = []
      createScene(fakeCanvas(w, h, calls), { reducedMotion: false, lineRoom: 40 }).render(st)
      const lay = computeLayout(w, h, 1, 40)
      const at = (str: string) => textAt(calls, str)
      for (const str of ['Infantry Ⅰ · ATK 60', 'Skeleton Lv4 · 1.01×', '180 / 180', '530 / 530']) expect(at(str), `${w}: ${str}`).toBeTruthy()
      const standTop = lay.py + 2 * lay.s - 24 * lay.s // a fighter's 24 px box on its platform
      const typeH = Math.round(Math.round(lay.font * 0.8) * 1.35)
      for (const [type, hp] of [['Infantry Ⅰ · ATK 60', '180 / 180'], ['Skeleton Lv4 · 1.01×', '530 / 530']]) {
        // the type line on top, then the number, then the bar, all over the head
        expect(at(type)!.y, `${w}: ${type}`).toBeLessThan(at(hp)!.y)
        expect(at(hp)!.y, `${w}: ${hp}`).toBeLessThan(standTop + 24 * lay.s)
        // the block's top is inside the room the layout keeps for labels (under the stats bar)
        const labelTop = at(type)!.y - 1 - typeH / 2
        expect(labelTop, `${w}: ${type}`).toBeGreaterThanOrEqual(standTop - lay.labelsH)
        expect(labelTop, `${w}: ${type}`).toBeGreaterThanOrEqual(lay.laneTop + lay.hudH)
      }
      const fills = [...barRects(calls, '#4CFF7A'), ...barRects(calls, '#C07BFF')]
      expect(fills.map((r) => r[2]), `${w}`).toEqual([Math.round(120 * lay.sp), Math.round(120 * lay.sp)])
      for (const [, y] of fills) {
        expect(y, `${w}`).toBeGreaterThan(at('180 / 180')!.y)
        expect(y, `${w}`).toBeLessThan(standTop + 24 * lay.s)
      }
      // no level pips are drawn (they were squares, gold for each level and dark for the rest)
      const pip = Math.max(4, Math.round(lay.font * 0.5))
      for (const c of ['#ffd04a', '#3a3444']) expect(rectsIn(calls, c).filter(([, , pw, ph]) => pw === pip && ph === pip), c).toEqual([])
    }
  })

  it('320x568: the longest soldier and monster lines stay apart and inside the window', () => {
    const calls: Call[] = []
    const st = { ...initialState(), soldier: { id: 1, type: 1, level: 3, hp: 900, atk: 12_960, maxHp: 900 },
      monster: { tier: 1, config: 4, hp: 50, maxHp: 50, pay: 123_400 } }
    createScene(fakeCanvas(320, 397, calls, { em: 0.6 }), { reducedMotion: false, lineRoom: 40 }).render(st)
    const lay = computeLayout(320, 397, 1, 40)
    const extent = (str: string) => lineExtent(calls, str)
    const s = extent('Heavy Armour Ⅲ · ATK 12960')
    const m = extent('Slime Lv8 · 12.34×')
    expect(s[1]).toBeLessThan(m[0])
    expect(s[0]).toBeGreaterThanOrEqual(lay.laneX)
    expect(m[1]).toBeLessThanOrEqual(lay.laneX + lay.laneW)
  })

  it('a hit drops the monster bar at contact and leaves a white trail that is gone 140 ms later', () => {
    const st = fighting()
    const hit = { e: 'hit', dmg: 40, crit: false, monsterHp: 60 }
    expect(bars(callsAt(st, hit, 100), '#C07BFF')).toContain(barW(100, 100, L)) // before contact
    expect(bars(callsAt(st, hit, 100), '#FFFFFF')).toHaveLength(0)
    expect(textsAt(st, hit, 100)).toContain('100 / 100')
    // sampled at 220: the trail is draining (held to 180)
    expect(bars(callsAt(st, hit, 220), '#C07BFF')).toContain(barW(60, 100, L))
    expect(bars(callsAt(st, hit, 220), '#FFFFFF')).toContain(barW(trailValue(100, 60, 100, TRAIL.fighter), 100, L) - barW(60, 100, L))
    expect(textsAt(st, hit, 220)).toContain('60 / 100')
    expect(bars(callsAt(st, hit, 299), '#FFFFFF')).toHaveLength(0)
  })

  it('a counter drops the soldier bar at contact (120) with its trail', () => {
    const st = fighting()
    const counter = { e: 'counter', dmg: 60, soldierHp: 40 }
    expect(bars(callsAt(st, counter, 110), '#4CFF7A')).toContain(barW(100, 100, L))
    expect(bars(callsAt(st, counter, 150), '#4CFF7A')).toContain(barW(40, 100, L))
    expect(bars(callsAt(st, counter, 150), '#FFFFFF')).toEqual([barW(100, 100, L) - barW(40, 100, L)])
    expect(bars(callsAt(st, counter, 299), '#FFFFFF')).toHaveLength(0)
  })

  it('a killing blow\'s trail goes on in the kill beat, from the HP before the hit', () => {
    // the killing hit lasted beatMs(hit) = 260 ms from its start, its contact at 120: the trail is 140 ms old when the kill begins
    const st = fighting({}, { hp: 0, struck: { dmg: 40, crit: false, from: 40 } })
    const kill = { e: 'kill', pay: 10_000, total: 10_000, streak: 1, mult: 100, ahead: { chests: [], stage: null } }
    expect(TRAIL.fighter.hold + TRAIL.fighter.drain).toBe(140) // so it is gone as the kill begins
    expect(bars(callsAt(st, kill, 1), '#FFFFFF').filter((w) => w > 0)).toEqual([])
    expect(bars(callsAt(st, kill, 50), '#C07BFF').filter((w) => w > 0)).toEqual([])
    expect(bars(callsAt(st, kill, 250), '#FFFFFF')).toHaveLength(0)
  })

  it('a heal shows the gain in pale green first, then the bar fills to it', () => {
    const st = fighting({ hp: 100, maxHp: 180 })
    const heal = { e: 'heal', amount: 60, soldierHp: 160, dropped: true }
    expect(bars(callsAt(st, heal, 300), '#B8FFC8')).toHaveLength(0)
    expect(bars(callsAt(st, heal, 340), '#B8FFC8')).toEqual([barW(160, 180, L) - barW(100, 180, L)])
    expect(bars(callsAt(st, heal, 340), '#4CFF7A')).toContain(barW(100, 180, L))
    expect(textsAt(st, heal, 340)).toContain('160 / 180')
    expect(bars(callsAt(st, heal, 700), '#4CFF7A')).toContain(barW(160, 180, L))
    expect(bars(callsAt(st, heal, 700), '#B8FFC8')).toHaveLength(0)
    // a chest its kill did not drop drops first (500 ms): the gain comes 500 ms later
    const later = { ...heal, dropped: false }
    expect(bars(callsAt(st, later, 340), '#B8FFC8')).toHaveLength(0)
    expect(bars(callsAt(st, later, 840), '#B8FFC8')).toHaveLength(1)
  })

  it('a heal past the max never shrinks the fill: the gain runs to the bar\'s end, the fill grows into it, and the next beat starts where it ends', () => {
    const st = fighting({ hp: 150, maxHp: 180 })
    const heal = { e: 'heal', amount: 330, soldierHp: 480, dropped: true }
    const full = Math.round(120 * L.sp)
    const fill = (calls: Call[]) => bars(calls, '#4CFF7A').reduce((a, b) => Math.max(a, b), 0)
    let last = 0
    for (let ms = 0; ms <= 700; ms += 5) {
      const w = fill(callsAt(st, heal, ms))
      expect(w, `${ms} ms`).toBeGreaterThanOrEqual(last)
      last = w
    }
    // the gain shows from the fill to the bar's end
    expect(bars(callsAt(st, heal, 340), '#B8FFC8')).toEqual([full - barW(150, 180, L)])
    // the beat's last frame and the next beat's first (the state applied) draw the same full bar
    expect(fill(callsAt(st, heal, 700))).toBe(full)
    expect(fill(callsAt(apply(st, heal), null, 0))).toBe(full)
    const boosted = apply(st, heal)
    expect(textsAt(boosted, null, 0)).toContain('480 / 180')
    const damaged = apply(boosted, { e: 'counter', dmg: 390, soldierHp: 90 })
    expect(textsAt(damaged, null, 0)).toContain('90 / 180')
    expect(fill(callsAt(damaged, null, 0))).toBe(barW(90, 180, L))
  })

  it('bars at their edges: a heal past the starting HP, a negative HP and an overkill stay inside the bar', () => {
    const full = Math.round(120 * L.sp)
    /** Every fill, trail and gain rect lies inside an empty bar's span. */
    const inside = (calls: Call[]) => {
      const empty = barRects(calls, '#2a1830')
      for (const c of ['#4CFF7A', '#C07BFF', '#FFFFFF', '#B8FFC8']) {
        for (const [x, , w] of barRects(calls, c)) {
          expect(w).toBeGreaterThanOrEqual(0)
          expect(empty.some(([ex, , ew]) => ex <= x && x + w <= ex + ew), `${c} ${x} ${w}`).toBe(true)
        }
      }
    }
    // a heal past the starting HP: the bar ends full
    const healed = fighting({ hp: 150, maxHp: 180 })
    const bigHeal = { e: 'heal', amount: 330, soldierHp: 480, dropped: true }
    for (const ms of [0, 340, 450, 700]) inside(callsAt(healed, bigHeal, ms))
    expect(bars(callsAt(healed, bigHeal, 700), '#4CFF7A')).toContain(full)
    // a counter that leaves the soldier below 0: no fill, the number 0, the trail inside the bar
    const counter = { e: 'counter', dmg: 135, soldierHp: -35 }
    for (const ms of [0, 150, 220, 299]) inside(callsAt(fighting(), counter, ms))
    expect(bars(callsAt(fighting(), counter, 150), '#4CFF7A').filter((w) => w > 0)).toEqual([])
    expect(bars(callsAt(fighting(), counter, 150), '#FFFFFF')).toEqual([full])
    expect(textsAt(fighting(), counter, 150)).toContain('0 / 100')
    expect(textsAt(fighting(), counter, 150)).not.toContain('-35')
    // an overkill: no fill, the trail from the HP before the hit
    const st = fighting({}, { hp: 40 })
    const hit = { e: 'hit', dmg: 90, crit: false, monsterHp: 0 }
    for (const ms of [0, 170, 259]) inside(callsAt(st, hit, ms))
    expect(bars(callsAt(st, hit, 170), '#C07BFF').filter((w) => w > 0)).toEqual([])
    expect(bars(callsAt(st, hit, 170), '#FFFFFF')).toEqual([barW(40, 100, L)])
  })

  it('keeps soldier stats below the boss meter on small screens', () => {
    for (const [w, h] of [[320, 397], [390, 673], [844, 293]]) {
      const calls: Call[] = []
      const st = { ...initialState(), world: 'feature', featureTier: 3,
        soldier: sol({ type: 1, hp: 700, atk: 12960, maxHp: 700 }), boss: { hp: 26090, maxHp: 26090, counter: 600 } }
      createScene(fakeCanvas(w, h, calls, { em: 0.6 }), { reducedMotion: false, lineRoom: 40 }).render(st)
      const [, y, , height] = rectsIn(calls, '#8a2020')[0] // the Giant's bar, its ring outermost
      const label = calls.find(([k, a]) => k === 'fillText' && String(a[0]).startsWith('Heavy Armour Ⅰ'))
      expect(Number(label?.[1][2])).toBeGreaterThan(y + height)
      expect(textAt(calls, '700 / 700')!.y).toBeGreaterThan(y + height)
    }
  })

  it('320x568 and 390x844: the queued soldiers\' "?" sits over its own soldier, never on the front soldier\'s HP or bar', () => {
    const sol = (id: number, type: number, level: number, hp: number, atk: number) => ({ id, type, level, hp, maxHp: hp, initialHp: hp, atk })
    const legion = { ...initialState(), world: 'feature', featureTier: 3, legion: { count: 3, strength: 100 }, coffins: 0,
      soldier: sol(1, 2, 3, 4_081, 1_411), queue: [sol(2, 1, 2, 1_781, 600), sol(3, 0, 1, 900, 300)] }
    const states = [
      { ...legion, boss: { hp: 24_829, maxHp: 26_090, counter: 600 } },
      { ...legion, monster: { tier: 5, config: 24, hp: 615, maxHp: 615, pay: 67_800 } },
    ]
    for (const [w, h] of [[320, 397], [390, 673]]) {
      for (const st of states) {
        const calls: Call[] = []
        createScene(fakeCanvas(w, h, calls), { reducedMotion: false, lineRoom: 40 }).render(st)
        // each "?" as the box its glyph covers (centred, middle baseline), and the font it was drawn in
        const marks: number[][] = []
        let font: unknown
        for (const [k, a] of calls) {
          if (k === '=font') font = a[0]
          else if (k === 'fillText' && a[0] === S.boostHidden) {
            const px = fontPx(font), x = Number(a[1]), y = Number(a[2])
            marks.push([x - 0.4 * px, y - 0.6 * px, x + 0.4 * px, y + 0.6 * px])
          }
        }
        const at = `${w}x${h} ${st.boss ? 'boss' : 'monster'}`
        expect(marks, at).toHaveLength(2)
        // the front soldier's HP number (whole or closed up) and its bar
        const hp = calls.find(([k, a]) => k === 'fillText' && /^4,?081 ?\/ ?4,?081$/.test(String(a[0])))
        expect(hp, at).toBeTruthy()
        const [x0, x1] = lineExtent(calls, String(hp![1][0]))
        let numPx = 0
        for (const [k, a] of calls) { if (k === '=font') font = a[0]; if (k === 'fillText' && a === hp![1]) numPx = fontPx(font) }
        const hpY = Number(hp![1][2])
        const boxes = [[x0, hpY - 0.6 * numPx, x1, hpY + 0.6 * numPx], ...rectsIn(calls, '#4CFF7A').map(([x, y, rw, rh]) => [x, y, x + rw, y + rh])]
        for (const m of marks) {
          for (const b of boxes) expect(m[0] < b[2] && b[0] < m[2] && m[1] < b[3] && b[1] < m[3], `${at}: "?" ${m.map(Math.round)} on ${b.map(Math.round)}`).toBe(false)
        }
        // over its own queued soldier: inside the lane's left half
        const lay = computeLayout(w, h, 1, 40)
        for (const m of marks) expect(m[0], at).toBeGreaterThanOrEqual(lay.laneX)
      }
    }
  })

  describe('the Undead Lord', () => {
    const lordState = { ...initialState(), world: 'feature', featureTier: 3, legion: { count: 1, strength: 100 },
      soldier: sol({ type: 1, level: 2, hp: 700, atk: 1_000, maxHp: 700 }), boss: { hp: 26_090, maxHp: 26_090, counter: 600 } }
    /** The Giant's bar fill at `hp`, from its empty track's width. */
    const lordBarW = (calls: Call[], hp: number) => Math.round((bars(calls, '#2a0608')[0] * hp) / 26_090)

    it('a Strike-held bossHit (t = 0) once the ghost has drained draws the Lord\'s bar with no trail', () => {
      const s = [{ e: 'bossHit', dmg: 1_000, crit: false, bossHp: 25_090 }, ...Array(3).fill({ e: 'bossCounter', dmg: 600, soldierHp: 10 })]
        .reduce(apply, lordState)
      const calls: Call[] = []
      createScene(fakeCanvas(390, 673, calls), { reducedMotion: false, lineRoom: 40 })
        .render(s, { e: 'bossHit', dmg: 1_000, crit: false, bossHp: 24_090 }, 0)
      expect(bars(calls, '#fff3b0')).toHaveLength(0)
      expect(bars(calls, '#ff3a2a')).toContain(lordBarW(calls, 25_090))
    })

    it('a bossHit drops its bar by contact + 120 ms with a ghost that goes on into the next beat', () => {
      const hit = { e: 'bossHit', dmg: 1_000, crit: false, bossHp: 25_090 }
      const at400 = callsAt(lordState, hit, 400)
      expect(bars(at400, '#ff3a2a')).toContain(lordBarW(at400, 25_090))
      expect(bars(at400, '#fff3b0')).toHaveLength(1)
      const next = callsAt(apply(lordState, hit), { e: 'bossCounter', dmg: 600, soldierHp: 100 }, 100)
      expect(bars(next, '#fff3b0')).toHaveLength(1)
      expect(bars(next, '#ff3a2a')).toContain(lordBarW(next, 25_090))
    })
  })

  it('the queue\'s "+n" stays under the platforms, clear of the labels over the heads', () => {
    const st = { ...fighting(), queue: [2, 3, 4, 5].map((id) => sol({ id })) }
    for (const [w, h] of [[390, 673], [320, 397]] as const) {
      const lay = computeLayout(w, h, 1, 40)
      const plus = textAt(callsAt(st, null, 0, {}, w, h), '+2')
      expect(plus, `${w}`).toBeTruthy()
      expect(plus!.y, `${w}`).toBeGreaterThan(lay.py)
    }
  })

  it('a soldier out of its coffin shows its type line only: no ATK, no bar', () => {
    const legion = { ...initialState(), world: 'feature', featureTier: 3, legion: { count: 2, strength: 100 }, coffins: 1, soldier: sol() }
    const summon = { e: 'summon', world: 'feature', soldier: sol({ id: 2, type: 2 }), queued: true }
    const calls = callsAt(legion, summon, 0.4 * beatMs(summon))
    expect(textAt(calls, 'Knight Ⅰ')).toBeTruthy()
    expect(textAt(calls, 'Knight Ⅰ · ATK 40')).toBeUndefined()
    expect(bars(calls, '#4CFF7A')).toHaveLength(1) // the soldier in the fight only
  })
})

describe('hit feel', () => {
  const sol = (extra: object = {}) => ({ id: 1, type: 0, level: 1, hp: 100, atk: 50, maxHp: 100, ...extra })
  const mon = { ...initialState(), soldier: sol(), monster: { tier: 1, config: 0, hp: 50, maxHp: 100, pay: 10_000 } }
  const lord = { ...initialState(), world: 'feature', featureTier: 3, legion: { count: 1, strength: 100 },
    soldier: sol({ type: 1, hp: 700, atk: 120, maxHp: 700 }), boss: { hp: 24_829, maxHp: 26_090, counter: 600 } }
  const hit = { e: 'hit', dmg: 40, crit: false, monsterHp: 10 }
  const crit = { e: 'hit', dmg: 50, crit: true, monsterHp: 0 }
  const counter = { e: 'counter', dmg: 20, soldierHp: 80 }
  /** The values written to `key` (e.g. 'strokeStyle') in one render. */
  const writes = (calls: Call[], key: string) => calls.filter(([k]) => k === '=' + key).map(([, a]) => a[0])

  it('the texts of a crit kill, a counter and the Lord\'s crit and counter', () => {
    expect(textsAt(mon, crit, 200)).toEqual(expect.arrayContaining(['CRIT!', '−50']))
    expect(textsAt(mon, counter, 200)).toContain('−20')
    expect(textsAt(lord, { e: 'bossHit', dmg: 360, crit: true, bossHp: 24_469 }, 200)).toEqual(expect.arrayContaining(['−360', 'CRIT!']))
    expect(textsAt(lord, { e: 'bossHit', dmg: 1_200, crit: false, bossHp: 23_629 }, 200)).toContain('−1,200')
    expect(textsAt(lord, { e: 'bossCounter', dmg: 600, soldierHp: 10 }, 200)).toContain('−600')
    // R10: only the red number, no grey caption under it
    for (const texts of [textsAt(mon, counter, 200), textsAt(lord, { e: 'bossCounter', dmg: 600, soldierHp: 10 }, 200)]) {
      expect(texts).not.toContain("Counter = the monster's HP left")
      expect(texts).not.toContain("The Lord's fixed counter")
      expect(texts.filter((x) => x.startsWith('−'))).toHaveLength(1)
    }
  })

  it('the numbers come at contact, on the clock the bars drop by, with or without reduced motion', () => {
    for (const reducedMotion of [false, true]) {
      expect(textsAt(mon, hit, 119, { reducedMotion })).not.toContain('−40')
      expect(textsAt(mon, hit, 121, { reducedMotion })).toContain('−40')
      expect(textsAt(mon, hit, 121, { reducedMotion })).not.toContain(S.critShout)
      expect(textsAt(mon, counter, 119, { reducedMotion })).not.toContain('−20')
      expect(textsAt(mon, counter, 121, { reducedMotion })).toContain('−20')
    }
  })

  it('the slash is white, gold on a crit; the claws soul-green, purple for the Death Knight and the Lord; reduced motion keeps them', () => {
    for (const reducedMotion of [false, true]) {
      const o = { reducedMotion }
      expect(writes(callsAt(mon, hit, 160), 'strokeStyle'), 'hit').toContain('#FFFFFF')
      expect(writes(callsAt(mon, crit, 220), 'strokeStyle'), 'crit').toContain('#FFD34D')
      expect(writes(callsAt(mon, crit, 220, o), 'fillStyle'), 'crit star and gold shards').toContain('#FFD34D')
      expect(writes(callsAt(mon, hit, 200, o), 'fillStyle'), 'bone shards').toContain('#E8E2CF')
      expect(writes(callsAt(mon, counter, 180, o), 'strokeStyle'), 'claws').toContain('#8AFFC8')
      const lich = { ...mon, world: 'feature', featureTier: 1, monster: { ...mon.monster, tier: 5 } }
      expect(writes(callsAt(lich, counter, 180, o), 'strokeStyle'), 'Death Knight').toContain('#C07BFF')
      expect(writes(callsAt(lich, counter, 180, o), 'strokeStyle'), 'Death Knight').not.toContain('#8AFFC8')
      expect(writes(callsAt(lord, { e: 'bossCounter', dmg: 600, soldierHp: 10 }, 180, o), 'strokeStyle'), 'the Lord').toContain('#C07BFF')
      // the Giant's crit: its white and gold pixel slash (Task 5), no arc
      expect(writes(callsAt(lord, { e: 'bossHit', dmg: 360, crit: true, bossHp: 24_469 }, 230, o), 'fillStyle'), 'the Lord crit').toContain('#ffd04a')
      // the red vignette on the window's edges (no flash: it stays)
      expect(writes(callsAt(mon, counter, 150, o), 'fillStyle'), 'vignette').toContain('#FF3030')
    }
    // before contact, nothing of it
    expect(writes(callsAt(mon, hit, 100), 'strokeStyle')).not.toContain('#FFFFFF')
    expect(writes(callsAt(mon, hit, 100), 'fillStyle')).not.toContain('#E8E2CF')
  })

  it('a number floats 900 ms from contact, on through the next beats, and fades out; a killing blow\'s goes on in the kill beat', () => {
    const alphaOf = (calls: Call[], str: string) => {
      let a = 1
      const stack: number[] = []
      for (const [k, x] of calls) {
        if (k === 'save') stack.push(a)
        else if (k === 'restore') a = stack.pop() ?? 1
        else if (k === '=globalAlpha') a = Number(x[0])
        else if (k === 'fillText' && x[0] === str) return a
      }
      return 0
    }
    for (const [state, b, str] of [[mon, hit, '−40'], [mon, counter, '−20'],
      [lord, { e: 'bossHit', dmg: 1_200, crit: false, bossHp: 23_629 }, '−1,200'], [lord, { e: 'bossCounter', dmg: 600, soldierHp: 10 }, '−600']] as const) {
      // still whole at its short beat's end and in the next one, at the same place; then gone
      const after: any = apply(state, b)
      const idle = (b as any).e.startsWith('boss') ? { e: 'horn' } : { e: 'heal', amount: 1, soldierHp: 100, dropped: true }
      expect(alphaOf(callsAt(state, b, beatMs(b) - 1), str), `${str} at its beat's end`).toBe(1)
      expect(alphaOf(callsAt(after, idle, 100), str), `${str} in the next`).toBe(1)
      expect(textAt(callsAt(after, idle, 0), str)!.y, str).toBeCloseTo(textAt(callsAt(state, b, beatMs(b)), str)!.y, 0)
      expect(alphaOf(callsAt(after, idle, 650), str), `${str} fading`).toBeLessThan(0.5)
      expect(alphaOf(callsAt(after, idle, 695), str), `${str} at the end`).toBeLessThan(0.15)
      expect(alphaOf(callsAt(after, { e: 'horn' }, 725), str), `${str} gone`).toBe(0)
    }
    // the killing blow's number is still up at its beat's end (Task 5 carries it on)
    const kill = { e: 'hit', dmg: 50, crit: false, monsterHp: 0 }
    expect(alphaOf(callsAt(mon, kill, beatMs(kill) - 1), '−50')).toBe(1)
  })

  it('the numbers rise from contact, also where they stand under the heads (320×568) and on the Lord\'s robe', () => {
    const yAt = (state: object, b: any, contact: number, age: number, str: string, w: number, h: number) =>
      textAt(callsAt(state, b, contact + age, {}, w, h), str)!.y
    const cases: [object, any, number, string, number, number][] = [
      [mon, hit, 120, '−40', 320, 397],
      [mon, crit, 120, 'CRIT!', 320, 397],
      [mon, counter, 120, '−20', 320, 397],
      [lord, { e: 'bossCounter', dmg: 600, soldierHp: 10 }, 120, '−600', 320, 397],
      [lord, { e: 'bossHit', dmg: 360, crit: true, bossHp: 24_469 }, 180, '−360', 390, 673], // on the robe, from the stop's end
      [lord, { e: 'bossHit', dmg: 360, crit: true, bossHp: 24_469 }, 180, 'CRIT!', 320, 397],
      [mon, crit, 120, 'CRIT!', 844, 293],
      // the tallest pictures in the shortest window: over a Lv7 and a Lv8 monster, and a counter over a Knight L3
      [{ ...mon, monster: { ...mon.monster, config: 3 } }, hit, 120, '−40', 844, 293],
      [{ ...mon, monster: { ...mon.monster, config: 4 } }, hit, 120, '−40', 844, 293],
      [{ ...mon, monster: { ...mon.monster, tier: 5, config: 4 } }, hit, 120, '−40', 844, 293],
      [{ ...mon, soldier: sol({ type: 2, level: 3 }) }, counter, 120, '−20', 844, 293],
      [{ ...mon, soldier: sol({ type: 2, level: 3 }), monster: { ...mon.monster, config: 4 } }, counter, 120, '−20', 844, 293],
    ]
    for (const [state, b, contact, str, w, h] of cases) for (const dpr of w === 844 ? [1, 3] : [1]) {
      ;(globalThis as any).devicePixelRatio = dpr
      let ys: number[]
      try { ys = [5, 60, 130].map((age) => yAt(state, b, contact, age, str, w, h)) } finally { delete (globalThis as any).devicePixelRatio }
      expect(ys[1], `${str} @${w}x${dpr}`).toBeLessThan(ys[0])
      expect(ys[2], `${str} @${w}x${dpr}`).toBeLessThan(ys[1])
    }
  })

  it('a Strike-held bossHit (t = 0) draws nothing of the hit: no slash, shards, star, glow, number or shake', () => {
    const calls: Call[] = []
    createScene(fakeCanvas(390, 673, calls), { reducedMotion: false, lineRoom: 40 })
      .render(lord, { e: 'bossHit', dmg: 360, crit: true, bossHp: 24_469 }, 0)
    expect(writes(calls, 'strokeStyle')).not.toContain('#FFFFFF')
    expect(writes(calls, 'strokeStyle')).not.toContain('#FFD34D')
    expect(writes(calls, 'fillStyle')).not.toContain('#FFD34D')
    expect(writes(calls, 'fillStyle')).not.toContain('#E8E2CF')
    expect(calls.filter(([k]) => k === 'arc')).toEqual([])
    expect(calls.filter(([k]) => k === 'fillText').map(([, a]) => a[0])).not.toContain('−360!')
    expect(writes(calls, 'fillStyle')).not.toContain('#000')
  })

  it('the coloured flash draws the struck body\'s tinted silhouette over it, and not under reduced motion', () => {
    const images = (o: object, b: object, ms: number) => callsAt(mon, b, ms, o).filter(([k]) => k === 'drawImage').length
    expect(images({}, hit, 161)).toBe(images({ reducedMotion: true }, hit, 161) + 1)
    expect(images({}, counter, 150)).toBe(images({ reducedMotion: true }, counter, 150) + 1)
    expect(images({}, hit, 100)).toBe(images({ reducedMotion: true }, hit, 100))
  })

  it('the shake moves the battle window only (inside its clip, rotated about its centre); reduced motion none', () => {
    const L = L390
    for (const reducedMotion of [false, true]) {
      const calls = callsAt(mon, crit, 130, { reducedMotion })
      const black = calls.findIndex(([k], i) => k === 'fillRect' && i > 0 && calls[i - 1][0] === '=fillStyle' && calls[i - 1][1][0] === '#000')
      if (reducedMotion) { expect(black).toBe(-1); continue }
      expect(black).toBeGreaterThan(calls.findIndex(([k]) => k === 'clip'))
      const next = calls.slice(black + 1, black + 5)
      const rot = next.find(([k]) => k === 'rotate')
      expect(rot).toBeTruthy()
      expect(Math.abs(Number(rot![1][0]))).toBeLessThanOrEqual((0.3 * Math.PI) / 180)
      // about the window's centre
      const inside = { x: L.laneX, y: L.laneTop + L.hudH, w: L.laneW, h: L.laneBottom - L.laneTop - L.hudH }
      expect(next[0]).toEqual(['translate', [inside.x + inside.w / 2, inside.y + inside.h / 2]])
      // S2 at contact: at most round(5 · 0.4 · s) device px each way
      const t2 = next.filter(([k]) => k === 'translate')[1][1].map(Number)
      const amp = Math.round(5 * 0.4 * L.s)
      expect(Math.abs(t2[0] + inside.x + inside.w / 2)).toBeLessThanOrEqual(amp)
      expect(Math.abs(t2[1] + inside.y + inside.h / 2)).toBeLessThanOrEqual(amp)
    }
  })

  it('the numbers and words stay clear of every label at 390×844, 320×568 and 844×390 (over the labels, or under the heads)', () => {
    /** The box of the first line drawn that is `str` (or `str · …`): its extent, and its font's height round its middle. */
    const box = (calls: Call[], str: string) => {
      const is = (x: string) => x === str || x.startsWith(`${str} · `) || x.startsWith(`${str} ATK `)
      const [x0, x1] = lineExtent(calls, is)
      let font: unknown
      for (const [k, a] of calls) {
        if (k === '=font') font = a[0]
        else if (k === 'fillText' && is(String(a[0]))) { const y = Number(a[2]), h = fontPx(font) * 0.6; return { x0, x1, y0: y - h, y1: y + h } }
      }
      throw new Error(str)
    }
    const apart = (a: any, b: any) => a.x1 <= b.x0 || b.x1 <= a.x0 || a.y1 <= b.y0 || b.y1 <= a.y0
    const st = { ...mon, soldier: sol({ hp: 180, maxHp: 180 }), monster: { ...mon.monster, hp: 65, maxHp: 130 } }
    const strong = { ...lord, soldier: sol({ type: 1, hp: 700, atk: 12_960, maxHp: 700 }), boss: { hp: 26_090, maxHp: 26_090, counter: 600 } }
    const shots: [object, object, number, string[], string[]][] = [
      [st, crit, 320, ['CRIT!', '−50'], ['Infantry Ⅰ · ATK 50', '180 / 180', 'Slime Lv4 · 1.00×', '0 / 130']],
      [st, { e: 'hit', dmg: 40, crit: false, monsterHp: 25 }, 300, ['−40'], ['Infantry Ⅰ · ATK 50', '180 / 180', 'Slime Lv4 · 1.00×', '25 / 130']],
      [st, { e: 'counter', dmg: 65, soldierHp: 115 }, 380, ['−65'], ['Infantry Ⅰ · ATK 50', '115 / 180', 'Slime Lv4 · 1.00×', '65 / 130']],
      [lord, { e: 'bossCounter', dmg: 600, soldierHp: 100 }, 380, ['−600'], ['Heavy Armour Ⅰ', '100 / 700', 'ARMORED GIANT · TIER 3', '24,829 / 26,090']],
      [lord, { e: 'bossHit', dmg: 360, crit: true, bossHp: 24_469 }, 350, ['CRIT!', '−360'], ['Heavy Armour Ⅰ', '700 / 700', 'ARMORED GIANT · TIER 3', '24,469 / 26,090']],
      // long numbers on the Lord (too wide beside its labels: on its robe under them), mid-pop and after
      [strong, { e: 'bossHit', dmg: 38_880, crit: true, bossHp: 0 }, 290, ['CRIT!', '−38,880'], ['Heavy Armour Ⅰ', '700 / 700', 'ARMORED GIANT · TIER 3', '0 / 26,090']],
      [strong, { e: 'bossHit', dmg: 38_880, crit: true, bossHp: 0 }, 350, ['CRIT!', '−38,880'], ['Heavy Armour Ⅰ', '700 / 700', 'ARMORED GIANT · TIER 3', '0 / 26,090']],
      [strong, { e: 'bossHit', dmg: 24_829, crit: false, bossHp: 1_261 }, 280, ['−24,829'], ['Heavy Armour Ⅰ', '700 / 700', 'ARMORED GIANT · TIER 3', '1,261 / 26,090']],
    ]
    for (const [w, h] of [[390, 673], [320, 397], [844, 293]] as const) {
      for (const [state, beat, ms, words, labels] of shots) {
        const calls: Call[] = []
        createScene(fakeCanvas(w, h, calls, { em: 0.6 }), { reducedMotion: false, lineRoom: 40 }).render(state, beat, ms / beatMs(beat))
        const L = computeLayout(w, h, 1, 40)
        for (const word of words) {
          const a = box(calls, word)
          expect(a.y0, `${word} @${w}`).toBeGreaterThanOrEqual(L.laneTop + L.hudH)
          expect(a.x0, `${word} @${w}`).toBeGreaterThanOrEqual(L.laneX)
          expect(a.x1, `${word} @${w}`).toBeLessThanOrEqual(L.laneX + L.laneW)
          for (const label of labels) expect(apart(a, box(calls, label)), `${word} / ${label} @${w}`).toBe(true)
          // nor over a health bar's row
          for (const [x, y, bw, bh] of [...rectsIn(calls, '#2a1830'), ...rectsIn(calls, '#8a2020')]) {
            expect(apart(a, { x0: x, x1: x + bw, y0: y, y1: y + bh }), `${word} / bar @${w}`).toBe(true)
          }
        }
      }
    }
  })

  it('replay: two fresh scenes draw every beat of real scripts identically, and never call Math.random', () => {
    const spy = vi.spyOn(Math, 'random').mockImplementation(() => { throw new Error('Math.random while rendering') })
    try {
      for (const reducedMotion of [false, true]) {
        const callsA: Call[] = []
        const callsB: Call[] = []
        const a = createScene(fakeCanvas(390, 673, callsA), { reducedMotion, lineRoom: 40, now: () => 0 })
        const b = createScene(fakeCanvas(390, 673, callsB), { reducedMotion, lineRoom: 40, now: () => 0 })
        for (const ev of scripts()) {
          let state = initialState()
          for (const e of annotate(ev)) {
            for (const t of [0, 0.13, 0.37, 0.5, 0.71, 1]) {
              a.render(state, e, t)
              b.render(state, e, t)
              expect(JSON.stringify(callsA), `${e.e} at ${t}`).toBe(JSON.stringify(callsB))
              callsA.length = callsB.length = 0
            }
            state = apply(state, e)
          }
        }
      }
    } finally {
      spy.mockRestore()
    }
  }, 60_000)
})

describe('kill, rise and fall', () => {
  const sol = (extra: object = {}) => ({ id: 1, type: 0, level: 1, hp: 100, atk: 10, maxHp: 100, hpMult: 100, atkMult: 100, ...extra })
  const base = { ...initialState(), soldier: sol(), streak: 2, kills: 4, total: 1_000,
    monster: { tier: 1, config: 0, hp: 0, maxHp: 10, pay: 1_000, struck: { dmg: 10, crit: true, from: 10 } } }
  const kill = { e: 'kill', pay: 1_000, total: 2_000, streak: 3, mult: 125, ahead: { chests: [], stage: null } }
  const up = { ...kill, ahead: { chests: [], stage: 4 } }
  const next = { e: 'monster', world: 'normal', stage: 1, tier: 1, config: 0, hp: 10, pay: 1_000, protected: false }
  const fall = { e: 'fall', soldier: 1 }
  /** The values written to `key` in one render. */
  const writes = (calls: Call[], key: string) => calls.filter(([k]) => k === '=' + key).map(([, a]) => a[0])
  /** The stats bar's total: the last line drawn right-aligned (the stats bar comes last). */
  const hudTotal = (state: object, beat: any, ms: number, opts: object = {}): string => {
    let align: unknown = 'start'
    let out = ''
    for (const [k, a] of callsAt(state, beat, ms, opts)) {
      if (k === '=textAlign') align = a[0]
      else if (k === 'fillText' && align === 'right') out = String(a[0])
    }
    return out
  }
  /** The globalCompositeOperation values written in one render. */
  const compositeOps = (state: object, beat: any, ms: number, opts: object = {}): string[] =>
    writes(callsAt(state, beat, ms, opts), 'globalCompositeOperation').map(String)
  /** The fill colour and alpha `str` was drawn in (save / restore keep both, as a canvas does). */
  const lookOf = (calls: Call[], str: string) => {
    let fill: unknown, alpha = 1, size = 0
    const stack: [unknown, number][] = []
    for (const [k, a] of calls) {
      if (k === 'save') stack.push([fill, alpha])
      else if (k === 'restore') [fill, alpha] = stack.pop() ?? [undefined, 1]
      else if (k === '=fillStyle') fill = a[0]
      else if (k === '=globalAlpha') alpha = Number(a[0])
      else if (k === '=font') size = fontPx(a[0])
      else if (k === 'fillText' && a[0] === str) return { fill, alpha, size, x: Number(a[1]), y: Number(a[2]) }
    }
    return undefined
  }
  /** The crit star (its pale core): where it is turned about and its alpha, or undefined. */
  const starOf = (calls: Call[]) => {
    const i = calls.findIndex(([k, a]) => k === '=fillStyle' && a[0] === '#FFF6D0')
    if (i < 0) return undefined
    const before = calls.slice(0, i)
    const tr = before.filter(([k]) => k === 'translate').at(-1)!
    const al = before.filter(([k]) => k === '=globalAlpha').at(-1)!
    const rot = before.filter(([k]) => k === 'rotate').at(-5)! // its own turn, then one per gold arm
    return { x: Number(tr[1][0]), y: Number(tr[1][1]), alpha: Number(al[1][0]), rot: Number(rot[1][0]) }
  }
  /** Where the soldier (an Infantry L1, sol()) is drawn: its picture's x. */
  const soldierX = (calls: Call[]) => artDraws(calls, 'soldier-infantry-1')[0]?.x

  it('clears both crit lines before the larger reward appears', () => {
    expect(textsAt(base, kill, 50)).toEqual(expect.arrayContaining(['CRIT!', '−10']))
    for (const ms of [200, 250, 350, 500]) {
      const lines = textsAt(base, kill, ms)
      expect(lines).toEqual(expect.arrayContaining([S.reward(mult(1_000))]))
      expect(lines).not.toContain(S.critShout)
      expect(lines).not.toContain('−10')
    }
    expect(textsAt(base, kill, 170)).not.toContain(S.reward(mult(1_000)))
    // gone once it has flown in (the kill's end)
    expect(textsAt(base, kill, 1810)).not.toContain(S.reward(mult(1_000)))
  })

  it("clears ordinary damage before the reward appears", () => {
    const plain = { ...base, monster: { ...base.monster, struck: { dmg: 10, crit: false } } }
    expect(textsAt(plain, kill, 60)).toContain("−10")
    for (const ms of [200, 230, 400]) {
      const lines = textsAt(plain, kill, ms)
      expect(lines).toContain(S.reward(mult(1_000)))
      expect(lines).not.toContain("−10")
    }
  })

  it('the kill: bone shards at once, then souls rising white to soul-green, and the monster fades over 60–330', () => {
    const plain = { ...base, monster: { ...base.monster, struck: undefined } }
    expect(writes(callsAt(plain, kill, 1), 'fillStyle')).toContain('#E8E2CF')
    expect(writes(callsAt(plain, kill, 90), 'fillStyle')).not.toContain('#8AFFC8')
    expect(writes(callsAt(plain, kill, 500), 'fillStyle')).toContain('#8AFFC8')
    expect(writes(callsAt(plain, kill, 200), 'fillStyle')).toContain('#FFFFFF')
    // the shards lie on the ground and fade over the beat's last 200 ms (this streak kill's beat: 1810)
    expect(writes(callsAt(plain, kill, 1800), 'fillStyle')).toContain('#E8E2CF')
    expect(writes(callsAt(plain, kill, 1810), 'fillStyle')).not.toContain('#E8E2CF')
  })

  it('the kill walks the soldier back from its lunge to its place in the middle over 30–210', () => {
    const home = soldierX(callsAt({ ...base, monster: null }, null, 0))!
    const hit = { e: 'hit', dmg: 10, crit: true, monsterHp: 0 }
    const before = { ...base, monster: { tier: 1, config: 0, hp: 10, maxHp: 10, pay: 1_000 } }
    const reach = soldierX(callsAt(before, hit, beatMs(hit)))!
    expect(reach).toBeGreaterThan(home) // (the killing hit ends on its way back from the 8 art px gap)
    expect(soldierX(callsAt(base, kill, 0))).toBe(reach)
    expect(soldierX(callsAt(base, kill, 25))).toBe(reach)
    const mid = soldierX(callsAt(base, kill, 120))!
    expect(mid).toBeLessThan(reach)
    expect(mid).toBeGreaterThan(home)
    expect(soldierX(callsAt(base, kill, 211))).toBe(home)
  })

  it('the seam: the killing hit\'s last frame and its kill\'s first draw its number (and a crit\'s words and star) alike', () => {
    for (const crit of [false, true]) for (const reducedMotion of [false, true]) for (const [w, h] of [[390, 673], [320, 397], [844, 293]]) {
      const hit = { e: 'hit', dmg: 10, crit, monsterHp: 0 }
      const before = { ...base, monster: { tier: 1, config: 0, hp: 10, maxHp: 10, pay: 1_000 } }
      const after = apply(before, hit)
      const o = { reducedMotion }
      const last = callsAt(before, hit, beatMs(hit), o, w, h)
      const first = callsAt(after, kill, 0, o, w, h)
      const tag = `crit ${crit} reduced ${reducedMotion} @${w}`
      for (const str of crit ? ['−10', 'CRIT!'] : ['−10']) {
        const a = lookOf(last, str)!, b = lookOf(first, str)!
        expect(a, `${str} ${tag}`).toBeTruthy()
        expect(b, `${str} ${tag}`).toBeTruthy()
        expect(Math.abs(a.x - b.x), `${str} x ${tag}`).toBeLessThanOrEqual(1)
        expect(Math.abs(a.y - b.y), `${str} y ${tag}`).toBeLessThanOrEqual(1)
        expect(Math.abs(a.alpha - b.alpha), `${str} alpha ${tag}`).toBeLessThan(0.02)
      }
      if (crit) {
        const a = starOf(last)!, b = starOf(first)!
        expect(a, `star ${tag}`).toBeTruthy()
        expect(b, `star ${tag}`).toBeTruthy()
        expect(Math.abs(a.x - b.x), `star x ${tag}`).toBeLessThanOrEqual(1)
        expect(Math.abs(a.y - b.y), `star y ${tag}`).toBeLessThanOrEqual(1)
        expect(Math.abs(a.alpha - b.alpha), `star alpha ${tag}`).toBeLessThan(0.02)
        expect(Math.abs(a.rot - b.rot), `star turn ${tag}`).toBeLessThan(0.05)
      }
      // the soldier stands where the hit left it
      expect(soldierX(first), `soldier ${tag}`).toBeDefined()
      expect(soldierX(first), `soldier ${tag}`).toBe(soldierX(last))
    }
  })

  /** The monster's picture at rest (its first drawImage of a monster sheet): its drawn box. */
  const monsterDraw = (calls: Call[]) => {
    const c = calls.find(([k, a]) => k === 'drawImage' && /\/monster-\d-\d\.png$/.test(String((a[0] as any)?.src)))!
    return artDraws(calls, /\/(monster-\d-\d)\.png$/.exec(String((c[1][0] as any).src))![1])[0]
  }
  /** The stats bar's total as drawn: the last right-aligned line, with its look. */
  const hudLook = (calls: Call[]) => {
    let align: unknown = 'start'
    let last: Call | undefined
    for (const c of calls) {
      if (c[0] === '=textAlign') align = c[1][0]
      else if (c[0] === 'fillText' && align === 'right') last = c
    }
    return lookOf(calls, String(last![1][0]))!
  }
  const COIN = '#f5b82e' // a burst coin's face
  const plainKill = { ...kill, streak: 1, mult: 100 }
  const goldKill = { ...kill, streak: 1, mult: 100, ahead: { chests: ['gold'], stage: null, gold: 1_000 } }

  it('the popup: at 300 "+x×" is drawn over the monster, in gold with a black outline; it holds from 530 to 930', () => {
    const mon = monsterDraw(callsAt(base, null, 0))
    const calls = callsAt(base, plainKill, 300)
    const v = lookOf(calls, S.reward(mult(1_000)))!
    expect(v).toBeTruthy()
    expect(v.fill).toBe('#ffd04a')
    expect(v.x).toBeGreaterThanOrEqual(mon.x)
    expect(v.x).toBeLessThanOrEqual(mon.x + mon.w)
    expect(v.y).toBeLessThan(mon.y + mon.h / 2)
    // popping: smaller at 200 than at its peak; the same place and size through the hold
    const size = (ms: number) => lookOf(callsAt(base, plainKill, ms), S.reward(mult(1_000)))!.size
    expect(size(200)).toBeLessThan(size(390))
    const held = [600, 800, 920].map((ms) => lookOf(callsAt(base, plainKill, ms), S.reward(mult(1_000)))!)
    for (const h of held) expect([h.x, h.y, h.size, h.alpha]).toEqual([held[0].x, held[0].y, held[0].size, 1])
  })

  it('the streak plaque: always the stats bar\'s first words, with its rate: pale at ×1, gold from ×1.1, red from streak 6; lit as a kill counts up', () => {
    const plaque = (st: object, b: any = null, ms = 0, o: object = {}) => {
      const calls = callsAt(st, b, ms, o)
      const str = calls.filter(([k, a]) => k === 'fillText' && /^STREAK/.test(String(a[0]))).map(([, a]) => String(a[0]))
      expect(str).toHaveLength(1)
      return { str: str[0], ...lookOf(calls, str[0])!, calls }
    }
    const left = (p: any) => lineExtent(p.calls, p.str)[0]
    // before any soldier, on a fight's first kills, and in the Feature Spin world
    expect(plaque(initialState()).str).toBe('STREAK 0 ×1')
    expect(plaque({ ...base, streak: 1 }).fill).toBe('#efe6d2')
    expect(plaque({ ...base, world: 'feature', featureTier: 1, streak: 4, streakMult: 125 })).toMatchObject({ str: 'STREAK 4 ×1.25', fill: '#ffd04a' })
    expect(plaque({ ...base, streak: 11, streakMult: 200 })).toMatchObject({ str: 'STREAK 11 ×2', fill: '#ff6a4a' })
    expect(left(plaque(base))).toBeLessThan(L390.laneX + 2 * L390.font)
    // a kill counts at once and lights it for 250 ms (not under reduced motion)
    expect(plaque(base, kill, 10)).toMatchObject({ str: 'STREAK 3 ×1.25', fill: '#fff3b0' })
    expect(plaque(base, kill, 260).fill).toBe('#ffd04a')
    expect(plaque(base, kill, 10, { reducedMotion: true }).fill).toBe('#ffd04a')
    // a new soldier starts over; the normal world's soldier gets its own streak back
    expect(plaque({ ...base, streak: 4, streakMult: 125 }, { e: 'summon', world: 'normal', soldier: sol({ id: 2 }), queued: false }, 300).str).toBe('STREAK 0 ×1')
  })

  it('the streak\'s rate flies from its plaque to the monster\'s own pay over 530–880, and the reward becomes the product', () => {
    const st = { ...base, monster: { ...base.monster, pay: 800 } } // × 1.25 = 1,000
    const own = S.reward(mult(800)), paid = S.reward(mult(1_000))
    for (const ms of [300, 540, 870]) {
      expect(textsAt(st, kill, ms), `${ms}`).toContain(own)
      expect(textsAt(st, kill, ms), `${ms}`).not.toContain(paid)
    }
    expect(textsAt(st, kill, 520)).not.toContain('×1.25')
    const fly = [531, 620, 700, 790, 870].map((ms) => lookOf(callsAt(st, kill, ms), '×1.25')!)
    for (let i = 1; i < fly.length; i++) {
      expect(fly[i].x).toBeGreaterThan(fly[i - 1].x) // across, under the stats bar, then down
      expect(fly[i].y).toBeGreaterThanOrEqual(fly[i - 1].y)
    }
    expect(fly[0].y).toBeLessThan(L390.laneTop + L390.hudH)
    const at = lookOf(callsAt(st, kill, 870), own)!
    expect(Math.abs(fly[4].x - at.x)).toBeLessThan(at.size)
    for (const ms of [881, 1000, 1300]) {
      expect(textsAt(st, kill, ms), `${ms}`).toContain(paid)
      expect(textsAt(st, kill, ms), `${ms}`).not.toContain(own)
      expect(textsAt(st, kill, ms), `${ms}`).not.toContain('×1.25')
    }
    // it grows as it is multiplied: × 1.2 below streak 6, × 1.4 from 6, and stays where it stood
    const look = (b: any, ms: number, str = paid) => lookOf(callsAt(st, b, ms), str)!
    const hot = { ...kill, streak: 6 }
    expect(look(kill, 1200).size / look(kill, 520, own).size).toBeCloseTo(1.2, 1)
    expect(look(hot, 1200).size / look(hot, 520, own).size).toBeCloseTo(1.4, 1)
    expect([look(kill, 1200).x, look(kill, 1200).y]).toEqual([look(kill, 520, own).x, look(kill, 520, own).y])
    // TOTAL waits for it
    expect(hudTotal(st, kill, 1800)).toBe(mult(1_000))
    expect(hudTotal(apply(st, kill), next, 0)).toBe(mult(2_000))
    // no rate at ×1; a kill cut by the round's cap never shows more than it paid
    expect(textsAt(base, plainKill, 700).filter((t) => t.startsWith('×'))).toEqual([])
    const capped = { ...kill, pay: 300, total: 1_300 }
    for (const ms of [400, 1200]) expect(textsAt(st, capped, ms)).toContain(S.reward(mult(300)))
  })

  it('a chest\'s kill keeps its reward over the chest; a gold chest\'s rate flies into it, and only then it goes to TOTAL', () => {
    const st = { ...base, monster: { ...base.monster, pay: 800 } }
    const script = annotate([kill, { e: 'heal', amount: 20, soldierHp: 120 }, { e: 'gold', mult: 1_000, extra: 9_000, total: 11_000 }, next])
    const [k, heal, gold] = script
    const healing = apply(st, k), opening = apply(healing, heal), paid = apply(opening, gold)
    const one = S.reward(mult(1_000)), ten = S.reward(mult(10_000))
    const spot = lookOf(callsAt(st, k, 1270), one)!
    for (const [state, b, times] of [[healing, heal, [0, 350, 690]], [opening, gold, [0, 600, 1000, 1350]]] as const) for (const ms of times) {
      const v = lookOf(callsAt(state, b, ms), one)
      expect(v, `${b.e} ${ms}`).toMatchObject({ x: spot.x, y: spot.y, size: spot.size, alpha: 1 })
      expect(hudTotal(state, b, ms), `${b.e} ${ms}`).toBe(mult(1_000)) // the round's total before the kill
    }
    // the gold drops itself first (500 ms): its rate pops at 800, flies 1060–1360
    expect(textsAt(opening, gold, 790)).not.toContain('×10')
    const rate = (ms: number) => lookOf(callsAt(opening, gold, ms), '×10')!
    expect(rate(1050).y).toBeGreaterThan(spot.y)
    expect(rate(1300).y).toBeLessThan(rate(1050).y)
    expect(textsAt(opening, gold, 1361)).toContain(ten)
    expect(textsAt(opening, gold, 1361)).not.toContain('×10')
    expect(lookOf(callsAt(opening, gold, 1600), ten)!.size / spot.size).toBeCloseTo(1.6 / 1.2, 1)
    expect(hudTotal(opening, gold, beatMs(gold) - 5)).toBe(mult(1_000))
    expect(hudTotal(paid, script[3], 0)).toBe(mult(11_000))
    // no reveal at the kill: the chest's multiplier is first seen as it opens
    for (const ms of [300, 700, 1270]) expect(textsAt(st, k, ms)).not.toContain('×10')
  })

  it('18 coins burst at the kill and 60 out of a gold chest as it opens, and stay in the lane', () => {
    const coinsAt = (st: object, b: object, ms: number, o: object = {}) => rectsIn(callsAt(st, b, ms, o), COIN).length
    expect(coinsAt(base, plainKill, 170)).toBe(0)
    expect(coinsAt(base, plainKill, 300)).toBe(18)
    expect(coinsAt(base, goldKill, 300)).toBe(18)
    expect(coinsAt(base, plainKill, 300, { reducedMotion: true })).toBe(18)
    const gold = { e: 'gold', mult: 1_000, extra: 9_000, total: 11_000, dropped: true, pays: true }
    const opened = apply(base, goldKill)
    expect(coinsAt(opened, gold, 290)).toBe(0)
    expect(coinsAt(opened, gold, 450)).toBe(60)
    // they do not fly to the total: none above the window's top
    for (const [st, b] of [[base, goldKill], [opened, gold]] as const) for (const ms of [300, 600, 900]) {
      for (const r of rectsIn(callsAt(st, b, ms), COIN)) expect(r[1]).toBeGreaterThanOrEqual(L390.laneTop + L390.hudH)
    }
  })

  it('the popup flies 930–1380 to the stats bar\'s TOTAL, shrinking and fading; TOTAL counts at 1380', () => {
    const held = lookOf(callsAt(base, plainKill, 900), S.reward(mult(1_000)))!
    const calls = callsAt(base, plainKill, 1150)
    const fly = lookOf(calls, S.reward(mult(1_000)))!
    const hud = hudLook(calls)
    expect(fly.y).toBeLessThan(held.y)
    expect(fly.y).toBeGreaterThan(hud.y)
    expect(fly.size).toBeLessThan(held.size)
    expect(fly.alpha).toBeLessThan(1)
    expect(fly.alpha).toBeGreaterThan(0.2)
    // the total: the old one until the popup lands, the new one from 1380
    expect(hudTotal(base, plainKill, 1370)).toBe(mult(1_000))
    expect(hudTotal(base, plainKill, 1380)).toBe(mult(2_000))
  })

  it('TOTAL bumps to 1.12× over the 300 ms after the landing, in the next beat, flashing #fff3b0 for 250 ms (no flash with reduced motion)', () => {
    const after = apply(base, plainKill)
    expect(after.payIn).toEqual({ from: 1_000, age: 0 })
    const rest = hudLook(callsAt(after, next, 400)) // the bump is over
    expect(hudTotal(after, next, 0)).toBe(mult(2_000))
    const peak = hudLook(callsAt(after, next, 105))
    expect(peak.size).toBeGreaterThan(rest.size)
    expect(peak.size).toBeLessThanOrEqual(Math.ceil(rest.size * 1.12))
    expect(hudLook(callsAt(after, next, 300)).size).toBe(rest.size)
    // the flash: a #fff3b0 fill behind TOTAL and its number in #fff3b0, for 250 ms
    expect(rectsIn(callsAt(after, next, 100), '#fff3b0').length).toBeGreaterThan(0)
    expect(hudLook(callsAt(after, next, 100)).fill).toBe('#fff3b0')
    expect(rectsIn(callsAt(after, next, 260), '#fff3b0')).toHaveLength(0)
    expect(rest.fill).toBe('#ffd04a')
    // reduced motion: the bump plays, the flash does not (no #fff3b0 at all: the number stays gold)
    const o = { reducedMotion: true }
    expect(rectsIn(callsAt(after, next, 100, o), '#fff3b0')).toHaveLength(0)
    expect(writes(callsAt(after, next, 100, o), 'fillStyle')).not.toContain('#fff3b0')
    expect(hudLook(callsAt(after, next, 100, o)).fill).toBe('#ffd04a')
    expect(hudLook(callsAt(after, next, 105, o)).size).toBeGreaterThan(rest.size)
    // a stage rise's kill (1900) and a kill straight before the Giant: the bump plays in its own beat
    for (const ahead of [{ chests: [], stage: 4 }, { chests: [], stage: null, boss: true }]) {
      const own = { ...plainKill, ahead }
      expect(hudLook(callsAt(base, own, 1485)).size).toBeGreaterThan(hudLook(callsAt(base, own, 1300)).size)
    }
  })

  it('no FX-12 coins fly to the stats bar; the stats bar reads TOTAL before its multiplier', () => {
    const after = apply(base, plainKill)
    for (const ms of [0, 100, 200]) expect(rectsIn(callsAt(after, next, ms), '#FFD34D')).toHaveLength(0)
    expect(rectsIn(callsAt({ ...base, monster: { ...base.monster, struck: undefined } }, plainKill, 600), '#FFD34D')).toHaveLength(0)
    const calls = callsAt(base, null, 0)
    const label = lookOf(calls, S.total)!
    const total = hudLook(calls)
    expect(label).toBeTruthy()
    expect(label.fill).toBe('#a89fb8')
    expect(Math.abs(label.y - total.y)).toBeLessThanOrEqual(1)
    const order = calls.filter(([k]) => k === 'fillText').map(([, a]) => String(a[0]))
    expect(order.indexOf(S.total)).toBeLessThan(order.indexOf(mult(1_000)))
    const em: Call[] = []
    createScene(fakeCanvas(390, 673, em, { em: 0.6 }), { reducedMotion: false, lineRoom: 40 }).render(base)
    expect(lineExtent(em, S.total)[1]).toBeLessThan(lineExtent(em, mult(1_000))[0])
  })

  it('TOTAL and its number are in Jersey with #07040a outlines', () => {
    const calls = callsAt(base, null, 0)
    for (const str of [S.total, mult(1_000)]) {
      let font = '', stroke: unknown
      for (const [k, a] of calls) {
        if (k === '=font') font = String(a[0])
        else if (k === '=strokeStyle') stroke = a[0]
        else if (k === 'fillText' && a[0] === str) break
      }
      expect(font, str).toContain('Jersey')
      expect(stroke, str).toBe('#07040a')
    }
  })

  it('TOTAL\'s 1.12× bump never reaches Feature Spin\'s tier pips (Feature tier 3, streak 15, "2,275.40×") at 320×568, 390×844 and 844×390', () => {
    const st = { ...base, monster: null, world: 'feature', featureTier: 3, stage: 3, streak: 15, total: 22_754_000,
      streakMult: 200, payIn: { from: 0, age: 0 } }
    expect(mult(22_754_000)).toBe('2,275.40×')
    for (const [w, h] of [[320, 397], [390, 673], [844, 293]]) for (const dpr of [1, 3]) {
      const tag = `${w}×${h}@${dpr}`
      const at = (ms: number) => {
        const calls: Call[] = []
        ;(globalThis as any).devicePixelRatio = dpr
        try {
          createScene(fakeCanvas(w, h, calls, { em: 0.6 }), { reducedMotion: false, lineRoom: 40 }).render(st, next, ms / beatMs(next))
        } finally { delete (globalThis as any).devicePixelRatio }
        return calls
      }
      const peak = at(105) // the bump's 1.12× peak
      const rest = at(400) // over
      expect(lookOf(peak, mult(22_754_000))!.size, `bumped ${tag}`).toBeGreaterThan(lookOf(rest, mult(22_754_000))!.size)
      const pips = rectsIn(peak, '#e070ff')
      expect(pips, `pips ${tag}`).toHaveLength(3)
      const L = computeLayout(w * dpr, h * dpr, dpr, 40)
      const pipsRight = Math.max(...pips.map(r => r[0] + r[2]))
      for (const calls of [rest, peak]) {
        const [x, , width] = rectsIn(calls, '#1a0e27').at(-1)!
        expect(x, tag).toBeGreaterThan(pipsRight)
        expect(x + width, tag).toBeLessThanOrEqual(L.laneX + L.laneW)
        expect(x + width, tag).toBeGreaterThan(L.laneX + L.laneW * 0.9)
        expect(lookOf(calls, mult(22_754_000))!.size).toBeGreaterThan(lookOf(calls, S.total)!.size)
      }
    }
  })

  it('the reward, the rates and TOTAL stay inside the battle window at 320×568, 390×844 and 844×390, the largest sizes too', () => {
    const big = { tier: 5, config: 24, hp: 0, maxHp: 99_999, pay: 123_400, struck: { dmg: 99_999, crit: false, from: 99_999 } }
    const st = { ...base, monster: big, total: 1_000_000_000 }
    const hot = { ...kill, pay: 246_800, total: 1_000_246_800, streak: 11, mult: 200, ahead: { chests: ['gold'], stage: null, gold: 5_000 } }
    const opened = apply(st, hot)
    const gold = { e: 'gold', mult: 5_000, extra: 12_093_200, total: 1_012_340_000, dropped: true, pays: true }
    const cases: [any, any, string[]][] = [
      [st, { ...hot, ahead: { chests: [], stage: null } }, [S.reward(mult(123_400)), S.reward(mult(246_800)), '×2']],
      [opened, gold, [S.reward(mult(246_800)), S.reward(mult(12_340_000)), '×50']],
      [{ ...st, monster: { ...big, pay: 11_377_000 } }, { ...hot, pay: 22_754_000, ahead: { chests: [], stage: null } }, [S.reward(mult(11_377_000)), S.reward(mult(22_754_000)), '×2']],
    ]
    for (const [w, h] of [[320, 397], [390, 673], [844, 293]]) for (const dpr of [1, 3]) {
      const L = computeLayout(w * dpr, h * dpr, dpr, 40)
      for (const [state, b, strs] of cases) {
        const plan = rewardPlan(b)
        const seen = new Set<string>()
        for (let ms = 200; ms < plan.toTotal[1]; ms += 45) {
          const calls: Call[] = []
          ;(globalThis as any).devicePixelRatio = dpr
          try {
            createScene(fakeCanvas(w, h, calls, { em: 0.6 }), { reducedMotion: false, lineRoom: 40 }).render(state, b, ms / beatMs(b))
          } finally { delete (globalThis as any).devicePixelRatio }
          const tag = `${w}×${h}@${dpr} ${b.e} ${ms}`
          for (const str of strs) {
            const look = lookOf(calls, str)
            if (!look) continue
            seen.add(str)
            const [l, r] = lineExtent(calls, str)
            expect(l, `${str} left ${tag}`).toBeGreaterThanOrEqual(L.laneX)
            expect(r, `${str} right ${tag}`).toBeLessThanOrEqual(L.laneX + L.laneW)
            const over = str.startsWith('×') || ms >= plan.toTotal[0] // the rate and the flight cross the stats bar
            expect(look.y - look.size / 2, `${str} top ${tag}`).toBeGreaterThanOrEqual(over ? L.laneTop : L.laneTop + L.hudH)
            expect(look.y + look.size / 2, `${str} bottom ${tag}`).toBeLessThanOrEqual(L.laneBottom)
          }
        }
        expect([...seen].sort(), `${w}×${h}@${dpr} ${b.e}`).toEqual([...strs].sort())
      }
      // TOTAL at its bump's peak, the largest total
      const after = apply(opened, gold)
      const calls: Call[] = []
      ;(globalThis as any).devicePixelRatio = dpr
      try {
        createScene(fakeCanvas(w, h, calls, { em: 0.6 }), { reducedMotion: false, lineRoom: 40 }).render(after, next, 105 / beatMs(next))
      } finally { delete (globalThis as any).devicePixelRatio }
      const [l] = lineExtent(calls, S.total)
      const [, r] = lineExtent(calls, mult(1_012_340_000))
      expect(l, `TOTAL ${w}×${h}@${dpr}`).toBeGreaterThanOrEqual(L.laneX)
      expect(r, `total ${w}×${h}@${dpr}`).toBeLessThanOrEqual(L.laneX + L.laneW)
    }
  })

  it('a kill with a stage rise ahead shows its stage banner with the kill; the monster beat shows none', () => {
    const [upAt] = annotate([up, { ...next, stage: 4 }])
    expect(textsAt(base, upAt, 1000)).toContain('STAGE 4')
    expect(textsAt(base, upAt, 250)).not.toContain('STAGE 4')
    expect(textsAt(base, kill, 1000)).not.toContain('STAGE 4')
    expect(textsAt({ ...initialState(), stage: 3 }, { ...next, stage: 4 }, 300)).not.toContain('STAGE 4')
    expect(lookOf(callsAt(base, upAt, 1000), 'STAGE 4')?.fill).toBe('#ffd04a')
  })

  it('R7: with a stage rise ahead the stats bar shows the new stage from 300 ms (as the banner comes in), and the next monster beat keeps it', () => {
    const st = { ...base, stage: 3 }
    const rise = { ...kill, ahead: { chests: [], stage: 4 } }
    expect(textsAt(st, rise, 250)).toContain('Stage 3')
    expect(textsAt(st, rise, 250)).not.toContain('Stage 4')
    expect(textsAt(st, rise, 600)).toContain('Stage 4')
    expect(textsAt(st, rise, 600)).not.toContain('Stage 3')
    expect(textsAt(apply(st, rise), { ...next, stage: 4 }, 0)).toContain('Stage 4')
    // no stage rise ahead: the stage stays
    expect(textsAt(st, kill, 600)).toContain('Stage 3')
    // R9: with a chest between the kill and its monster, the chest beat keeps the new stage too
    const script = annotate([rise, { e: 'heal', amount: 20, soldierHp: 120 }, { ...next, stage: 4 }])
    const after = apply(st, script[0])
    for (const ms of [0, 300, beatMs(script[1])]) {
      expect(textsAt(after, script[1], ms), `heal @${ms}`).toContain('Stage 4')
      expect(textsAt(after, script[1], ms), `heal @${ms}`).not.toContain('Stage 3')
    }
    expect(textsAt(apply(after, script[1]), script[2], 0)).toContain('Stage 4')
  })

  it('R8: the Lord held at its first frame after a kill shows the new total, with no coin frozen mid-flight', () => {
    const boss = { e: 'boss', tier: 1, hp: 4_320, counter: 300 }
    const [k] = annotate([{ e: 'kill', pay: 1_000, total: 2_000, streak: 1, mult: 100 }, boss])
    const st = { ...base, world: 'feature', featureTier: 1 }
    const after = apply(st, k)
    expect(hudTotal(after, boss, 0)).toBe(mult(2_000))
    expect(rectsIn(callsAt(after, boss, 0), '#FFD34D')).toEqual([])
  })

  it('the monster rises out of the ground: clods, a soul-green ripple (purple for the Death Knight), S1, its labels from 320', () => {
    const st = { ...initialState(), soldier: sol() }
    const line = S.monsterLine(1, 0, 1_000)
    expect(textsAt(st, next, 300)).not.toContain(line)
    expect(textsAt(st, next, 460)).toContain(line)
    expect(writes(callsAt(st, next, 150), 'strokeStyle')).toContain('#8AFFC8')
    expect(writes(callsAt(st, next, 150), 'fillStyle')).toContain('#4a3826')
    const lich = { ...next, world: 'feature', tier: 5 }
    expect(writes(callsAt({ ...st, world: 'feature', featureTier: 1 }, lich, 150), 'strokeStyle')).toContain('#C07BFF')
    expect(writes(callsAt(st, next, 500), 'strokeStyle')).not.toContain('#8AFFC8')
    expect(beatFx(next, 10 / beatMs(next), false).shake).toBeGreaterThan(1.5)
    expect(beatFx(next, 10 / beatMs(next), true).shake).toBe(0)
    expect(beatFx(next, 100 / beatMs(next), false).shake).toBe(0)
  })

  it('the fall: tips back to −80°, its labels gone by 150, grey dust, fading out by the end', () => {
    const st = { ...initialState(), soldier: sol({ hp: 0 }) }
    const turns = (ms: number, o = {}) => callsAt(st, fall, ms, o).filter(([k]) => k === 'rotate').map(([, a]) => Number(a[0]))
    for (const reducedMotion of [false, true]) {
      expect(turns(800, { reducedMotion }).some((r) => Math.abs(r + (80 * Math.PI) / 180) < 1e-6)).toBe(true)
    }
    expect(textsAt(st, fall, 160)).not.toContain('Infantry Ⅰ · ATK 10')
    expect(writes(callsAt(st, fall, 300), 'fillStyle')).toContain('#8a8478')
    // nothing of it is left at the end: as many images as with no soldier
    const images = (state: object, ms: number) => callsAt(state, fall, ms).filter(([k]) => k === 'drawImage').length
    expect(images(st, 1100)).toBe(images({ ...st, soldier: null }, 1100))
    expect(images(st, 1000)).toBeGreaterThan(images({ ...st, soldier: null }, 1000))
    // slow motion halves the first 300 ms: at 200 real ms it has tipped less than with reduced motion
    const at200 = (o: object) => Math.min(...turns(200, o), 0)
    expect(at200({})).toBeGreaterThan(at200({ reducedMotion: true }))
  })

  it('the fall desaturates the window, also under reduced motion, and gives it back by the end', () => {
    const st = { ...initialState(), soldier: sol({ hp: 0 }) }
    for (const reducedMotion of [false, true]) {
      expect(compositeOps(st, fall, 300, { reducedMotion })).toContain('saturation')
      expect(compositeOps(st, fall, 1100, { reducedMotion })).not.toContain('saturation')
      expect(beatFx(fall, 300 / 1100, reducedMotion).gray).toBeCloseTo(0.65)
      expect(beatFx(fall, 900 / 1100, reducedMotion).gray).toBeCloseTo(0.325)
    }
    expect(compositeOps(st, { e: 'counter', dmg: 1, soldierHp: 0 }, 300)).not.toContain('saturation')
  })
})

describe('the chest drop', () => {
  const L = L390
  const sol = (extra: object = {}) => ({ id: 1, type: 0, level: 1, hp: 100, atk: 10, maxHp: 180, hpMult: 100, atkMult: 100, ...extra })
  const st = { ...initialState(), soldier: sol(), kills: 4, total: 1_000,
    monster: { tier: 1, config: 0, hp: 0, maxHp: 10, pay: 1_000, struck: { dmg: 10, crit: false, from: 10 } } }
  const kill = { e: 'kill', pay: 1_000, total: 2_000, streak: 1, mult: 100, ahead: { chests: ['heal', 'gold'], stage: null } }
  const after = apply(st, kill)
  const heal = { e: 'heal', amount: 60, soldierHp: 160, dropped: true }
  /** A chest picture's drawn size (device px): 16 art px wide, its height in proportion. */
  const chestH = (kind: string) => { const m = readManifest()[`chest-${kind}`]; return Math.round(m.h * 16 * L.s / m.w) }
  const landedX = L.platforms[2] + (16 + 4 + (24 - 16) / 2) * L.s
  /** Where a landed chest of `kind` is drawn: centred where the monster stood (its 24 art px box, 4 from the lane's centre), clear of the soldier. */
  const landed = (kind: string) => ({ x: landedX, y: L.py + 2 * L.s - chestH(kind), w: 16 * L.s, h: chestH(kind) })
  const landedY = landed('heal').y
  /**
   * The device box (the top-left corner through the transforms in effect, and the drawn size) of each chest picture
   * (its src is /chest-….png) drawn inside the lane.
   */
  const chestDraws = (state: object, beat: any, ms: number, opts: object = {}): { x: number; y: number; w: number; h: number }[] => {
    let m = [1, 0, 0, 1, 0, 0]
    const stack: number[][] = []
    const out: { x: number; y: number; w: number; h: number }[] = []
    for (const [k, a] of callsAt(state, beat, ms, opts)) {
      const [p, q, r, s, e, f] = m
      if (k === 'save') stack.push(m)
      else if (k === 'restore') m = stack.pop() ?? [1, 0, 0, 1, 0, 0]
      else if (k === 'translate') { const [x, y] = a.map(Number); m = [p, q, r, s, e + p * x + r * y, f + q * x + s * y] }
      else if (k === 'scale') { const [x, y] = a.map(Number); m = [p * x, q * x, r * y, s * y, e, f] }
      else if (k === 'rotate') {
        const c = Math.cos(Number(a[0])), n = Math.sin(Number(a[0]))
        m = [p * c + r * n, q * c + s * n, -p * n + r * c, -q * n + s * c, e, f]
      } else if (k === 'drawImage' && a.length === 5 && /\/chest-[a-z]+\.png$/.test(String((a[0] as any)?.src))) {
        const dx = Number(a[1]), dy = Number(a[2])
        const x = p * dx + r * dy + e, y = q * dx + s * dy + f
        const w = Number(a[3]) * Math.hypot(p, q), h = Number(a[4]) * Math.hypot(r, s)
        if (x >= L.laneX && x < L.laneX + L.laneW && y >= L.laneTop && y < L.laneBottom) out.push({ x, y, w, h })
      }
    }
    return out
  }
  /** The fill styles written in one render. */
  const fillStyles = (state: object, beat: any, ms: number, opts: object = {}): string[] =>
    callsAt(state, beat, ms, opts).filter(([k]) => k === '=fillStyle').map(([, a]) => String(a[0]))

  it('R12: the burst\'s glow (discs) is a flash: drawn as it bursts (530 ms), but not under reduced motion (the trail, sparks and ring stay)', () => {
    const gold = { ...kill, ahead: { chests: ['gold'], stage: null } }
    const discs = (opts: object) => {
      let fill: unknown
      const stack: unknown[] = []
      let n = 0
      for (const [k, a] of callsAt(st, gold, 530, opts)) {
        if (k === '=fillStyle') fill = a[0]
        else if (k === 'save') stack.push(fill)
        else if (k === 'restore') fill = stack.pop()
        else if (k === 'arc' && fill === '#FFCF4A') n++
      }
      return n
    }
    expect(discs({})).toBeGreaterThan(0)
    expect(discs({ reducedMotion: true })).toBe(0)
    expect(chestDraws(st, gold, 680, { reducedMotion: true })).toHaveLength(1) // the chest itself still flies
  })

  it('the first chest bursts out where the monster broke once the reward is up (530 ms), flies alone and lands where it stood', () => {
    for (const ms of [100, 300, 460]) expect(chestDraws(st, kill, ms)).toHaveLength(0)
    const mid = chestDraws(st, kill, 680)
    expect(mid).toHaveLength(1)
    expect(mid[0].x).toBeGreaterThan(L.platforms[2])
    expect(mid[0].x).toBeLessThan(L.platforms[4] + 16 * L.s)
    // it rises over its start before it falls to the lane (the apex a fighter's height over the monster's body)
    expect(mid[0].y).toBeLessThan(landedY - 16 * L.s)
    // landed by 830 and settled by 930, the kill beat's end
    expect(chestDraws(st, kill, 930)).toEqual([landed('heal')])
    // no chest ahead: none drawn
    expect(chestDraws(st, { ...kill, ahead: { chests: [], stage: null } }, 680)).toHaveLength(0)
    expect(chestDraws(st, { ...kill, ahead: { chests: [], stage: null } }, 900)).toHaveLength(0)
    // with a stage rise ahead (1900 ms) it sits there to the end too
    expect(chestDraws(st, { ...kill, ahead: { chests: ['gold'], stage: 4 } }, 1099)).toEqual([landed('gold')])
  })

  it('the landing: a squash, a ring of the chest\'s colour at its feet, and the window shakes (SHAKE.land, not under reduced motion)', () => {
    const at = (ms: number, reduced = false) => beatFx(kill, ms / beatMs(kill), reduced)
    expect(at(829).shake).toBe(0)
    expect(at(840).shake).toBeGreaterThan(3)
    expect(at(840, true).shake).toBe(0)
    expect(beatFx({ ...kill, ahead: { chests: [], stage: null } }, 840 / 1380, false).shake).toBe(0)
    // squashed (wider) just after landing, not before 830
    expect(chestDraws(st, kill, 840, { reducedMotion: true })[0].x).toBeLessThan(landedX) // (no shake to move it)
    // the ring: an ellipse stroked in the chest's colour, from 830, while the beat lasts
    const ring = (ms: number) => {
      let stroke: unknown
      const stack: unknown[] = []
      let n = 0
      for (const [k, a] of callsAt(st, kill, ms)) {
        if (k === '=strokeStyle') stroke = a[0]
        else if (k === 'save') stack.push(stroke)
        else if (k === 'restore') stroke = stack.pop()
        else if (k === 'ellipse' && stroke === '#4CFF7A') n++
      }
      return n
    }
    expect(ring(820)).toBe(0)
    expect(ring(880)).toBe(1)
  })

  it('a dropped chest starts landed; a further chest drops at the head of its own beat; one chest at a time', () => {
    expect(chestDraws(after, heal, 0)).toEqual([landed('heal')])
    const gold = { e: 'gold', mult: 300, extra: 2_000, total: 5_000, dropped: false }
    const healed = apply(after, heal)
    expect(chestDraws(healed, gold, 30)).toHaveLength(0) // bursting out where the monster stood
    const flying = chestDraws(healed, gold, 200)
    expect(flying).toHaveLength(1)
    expect(flying[0].x).toBeGreaterThan(L.platforms[2])
    expect(chestDraws(healed, gold, 500)).toEqual([landed('gold')])
    expect(beatFx(gold, 370 / beatMs(gold), false).shake).toBeGreaterThan(3)
    expect(beatFx(gold, 370 / beatMs(gold), true).shake).toBe(0)
    expect(beatFx(heal, 50 / beatMs(heal), false).shake).toBe(0)
    // the bone shards and the gold burst where the monster stood
    expect(fillStyles(healed, gold, 30)).toContain('#E8E2CF')
    expect(fillStyles(healed, gold, 30)).toContain('#FFCF4A')
    // the popups keep their fractions of the opening (after the drop)
    expect(textsAt(after, heal, 200)).not.toContain('+60') // not yet opened
    expect(textsAt(after, heal, 400)).toContain('+60')
    const later = { ...heal, dropped: false }
    expect(textsAt(after, later, 500 + 200)).not.toContain('+60')
    expect(textsAt(after, later, 500 + 400)).toContain('+60')
  })

  it('a landed chest is its picture, 16 art px wide, resting where the monster stood, clear of the soldier', () => {
    const m = readManifest()['chest-heal']
    const w = 16 * L.s, h = Math.round(m.h * w / m.w)
    expect(chestDraws(after, heal, 0)).toEqual([{ x: landedX, y: L.py + 2 * L.s - h, w, h }])
    // each kind its own picture, in its own proportion, on the same spot
    const gold = { e: 'gold', mult: 300, extra: 2_000, total: 5_000, dropped: true }
    const feature = { e: 'featureChest', dropped: true }
    expect(chestDraws(after, gold, 0)).toEqual([landed('gold')])
    expect(chestDraws(after, feature, 0)).toEqual([landed('feature')])
    for (const k of ['heal', 'gold', 'feature']) expect(chestH(k), k).toBeLessThan(16 * L.s)
  })

  it('the opening keeps the landed box (the owner\'s frames play inside it): nothing scales or lifts it, no beam or halo; it fades out over .86–1; the popups keep their timing', () => {
    const feature = { e: 'featureChest', dropped: true }
    const gold = { e: 'gold', mult: 300, extra: 2_000, total: 5_000, dropped: true }
    for (const [kind, beat] of [['heal', heal], ['gold', gold], ['feature', feature]] as const) {
      const color = { heal: '#4CFF7A', gold: '#FFCF4A', feature: '#C07BFF' }[kind]
      for (const t of [0, 0.05, 0.15, 0.3, 0.33, 0.5, 0.8, 0.9]) {
        const ms = t * BEAT_MS[beat.e]
        expect(chestDraws(after, beat, ms), `${kind} ${t}`).toEqual([landed(kind)])
        // no beam: no tall rect in its colour over the chest
        const tall = rectsIn(callsAt(after, beat, ms), color).filter(([x, , w, h]) => h > 16 * L.s && x >= landedX && x + w <= landedX + 16 * L.s)
        expect(tall, `${kind} ${t}`).toHaveLength(0)
      }
      expect(chestDraws(after, beat, beatMs(beat)), kind).toHaveLength(0) // faded out
    }
    // it fades: drawn at α < 1 near the end
    const alphaAt = (t: number) => {
      const calls = callsAt(after, heal, t * beatMs(heal))
      let a = 1
      const stack: number[] = []
      for (const [k, x] of calls) {
        if (k === 'save') stack.push(a)
        else if (k === 'restore') a = stack.pop() ?? 1
        else if (k === '=globalAlpha') a = Number(x[0])
        else if (k === 'drawImage' && String((x[0] as any)?.src).endsWith('/chest-heal.png')) return a
      }
      return NaN
    }
    expect(alphaAt(0.5)).toBe(1)
    expect(alphaAt(0.93)).toBeLessThan(0.6)
    // no halo of discs in its colour (the heal's own glow on the soldier comes from .35)
    const discs = (t: number) => {
      let fill: unknown
      const stack: unknown[] = []
      let n = 0
      for (const [k, a] of callsAt(after, heal, t * beatMs(heal))) {
        if (k === '=fillStyle') fill = a[0]
        else if (k === 'save') stack.push(fill)
        else if (k === 'restore') fill = stack.pop()
        else if (k === 'arc' && fill === '#4CFF7A') n++
      }
      return n
    }
    for (const t of [0.05, 0.15, 0.3]) expect(discs(t), String(t)).toBe(0)
    // the popups at their fractions of the opening: the heal's +n from .4, the feature chest's line from .38
    expect(textsAt(after, heal, 0.39 * beatMs(heal))).not.toContain('+60')
    expect(textsAt(after, heal, 0.45 * beatMs(heal))).toContain('+60')
    expect(textsAt(after, feature, 0.37 * beatMs(feature))).not.toContain(S.featureChest)
    expect(textsAt(after, feature, 0.4 * beatMs(feature))).toContain(S.featureChest)
  })

  it('the drop is drawn in the chest\'s colour', () => {
    const k = (kind: string) => ({ ...kill, ahead: { chests: [kind], stage: null } })
    expect(fillStyles(st, k('gold'), 680)).toContain('#FFCF4A')
    expect(fillStyles(st, k('heal'), 680)).toContain('#4CFF7A')
    expect(fillStyles(st, k('feature'), 680)).toContain('#C07BFF')
    // (the soldier's health bar is #4CFF7A too: count against the same kill with no chest ahead)
    const count = (kind: string | null, c: string) =>
      fillStyles(st, kind ? k(kind) : { ...kill, ahead: { chests: [], stage: null } }, 680).filter((x) => x === c).length
    expect(count('heal', '#4CFF7A')).toBeGreaterThan(count(null, '#4CFF7A'))
    expect(count('gold', '#4CFF7A')).toBe(count(null, '#4CFF7A'))
    for (const c of ['#FFCF4A', '#C07BFF']) expect(count(null, c)).toBe(0)
  })

  it('R11: the flying chest passes in front of the kill\'s reward', () => {
    const k = { ...kill, streak: 3, mult: 110 }
    const calls = callsAt(st, k, 1030) // (the streak's rate has landed: the chest bursts out at 880)
    const chest = calls.findIndex(([n, a]) => n === 'drawImage' && String((a[0] as any)?.src).endsWith('/chest-heal.png'))
    const reward = calls.findIndex(([n, a]) => n === 'fillText' && a[0] === S.reward(mult(1_000)))
    expect(chestDraws(st, k, 1030)).toHaveLength(1)
    expect(chestDraws(st, k, 780)).toHaveLength(0)
    expect(reward).toBeGreaterThanOrEqual(0)
    expect(chest).toBeGreaterThan(reward)
  })

  it('a heal flashes the soldier green as the gain shows; reduced motion does not', () => {
    const heal = { e: 'heal', amount: 60, soldierHp: 160, dropped: true }
    expect(beatFx(heal, 330 / 700, false)).toMatchObject({ tintSoldier: '#4CFF7A' })
    expect(beatFx(heal, 330 / 700, false).flashSoldier).toBeGreaterThan(0)
    expect(beatFx(heal, 300 / 700, false).flashSoldier).toBe(0)
    expect(beatFx(heal, 330 / 700, true).flashSoldier).toBe(0)
    const later = { ...heal, dropped: false }
    expect(beatFx(later, 330 / 1200, false).flashSoldier).toBe(0)
    expect(beatFx(later, 830 / 1200, false).flashSoldier).toBeGreaterThan(0)
  })
})

describe('the owner\'s art: soldiers by level, monsters by tier and config', () => {
  const TYPES = ['infantry', 'heavyArmour', 'knight']
  const st5x24 = { ...initialState(), monster: { tier: 5, config: 24, hp: 9, maxHp: 9, pay: 100 } }

  it('each soldier level is its own picture, 1.0 / 1.1 / 1.2 fighter heights, feet on its platform, facing right', () => {
    for (const type of [0, 1, 2]) for (const level of [1, 2, 3]) {
      const name = `soldier-${TYPES[type]}-${level}`
      const [d] = artDraws(callsAt({ ...initialState(), soldier: { id: 1, type, level, hp: 100, atk: 60, hpMult: 100, atkMult: 100 } }, null, 0), name)
      expect(d.h, name).toBe(Math.round([1, 1.1, 1.2][level - 1] * 24 * L390.s))
      expect(d.y + d.h, name).toBe(L390.py + 2 * L390.s)
      expect(d.flip, name).toBe(readManifest()[name].facing === 'left')
    }
  })

  it('a monster is its tier\'s family at Lv4 + config % 5, 1.00 → 1.32 fighter heights, a front picture never mirrored', () => {
    for (const [tier, config, lv, f] of [[3, 12, 6, 1.16], [5, 24, 8, 1.32], [1, 0, 4, 1], [2, 8, 7, 1.24], [4, 6, 5, 1.08]]) {
      const name = `monster-${tier}-${lv}`
      const [d] = artDraws(callsAt({ ...initialState(), monster: { tier, config, hp: 9, maxHp: 9, pay: 100 } }, null, 0), name)
      expect(d.h, name).toBe(Math.round(f * 24 * L390.s))
      expect(d.y + d.h, name).toBe(L390.py + 2 * L390.s)
      expect(d.flip, name).toBe(readManifest()[name].facing === 'right')
    }
  })

  it('fallbacks: no level is L1, no integer config is Lv4, a bad tier or type draws no fighter and does not throw', () => {
    const sol = { id: 1, type: 1, hp: 100, atk: 60, hpMult: 100, atkMult: 100 }
    expect(artDraws(callsAt({ ...initialState(), soldier: sol }, null, 0), 'soldier-heavyArmour-1')).toHaveLength(1)
    expect(artDraws(callsAt({ ...initialState(), soldier: { ...sol, level: 4 } }, null, 0), 'soldier-heavyArmour-1')).toHaveLength(1)
    for (const config of [undefined, 1.5]) expect(artDraws(callsAt({ ...initialState(), monster: { tier: 4, config, hp: 9, maxHp: 9, pay: 100 } }, null, 0), 'monster-4-4')).toHaveLength(1)
    expect(artDraws(callsAt({ ...initialState(), monster: { tier: 2, config: -1, hp: 9, maxHp: 9, pay: 100 } }, null, 0), 'monster-2-8')).toHaveLength(1)
    const bad = { ...initialState(), soldier: { ...sol, type: 7 }, monster: { tier: 9, config: 0, hp: 9, maxHp: 9, pay: 100 } }
    expect(() => callsAt(bad, null, 0)).not.toThrow()
    expect(callsAt(bad, null, 0).filter(([k, a]) => k === 'drawImage' && /\/(soldier|monster)-/.test(String((a[0] as any)?.src)))).toHaveLength(0)
    for (const e of ['hit', 'counter', 'kill']) {
      expect(() => callsAt(bad, { e, dmg: 5, crit: false, monsterHp: 4, soldierHp: 90, pay: 100 }, 300)).not.toThrow()
    }
  })

  it('a monster wider than the lane right of where it fights is scaled to that and kept inside the lane', async () => {
    const real = readManifest()
    const room = L390.laneX + L390.laneW - (L390.platforms[2] + 16 * L390.s + 4 * L390.s)
    await loadArt({ image: stubImages(), manifest: { ...real, 'monster-5-8': { ...real['monster-5-8'], w: 400, cols: [0, 399] } } })
    try {
      const [d] = artDraws(callsAt(st5x24, null, 0), 'monster-5-8')
      expect(d.w).toBe(room)
      expect(d.h).toBe(Math.round((64 * room) / 400))
      expect(d.y + d.h).toBe(L390.py + 2 * L390.s)
      expect(d.x + d.w).toBeLessThanOrEqual(L390.laneX + L390.laneW)
    } finally {
      await loadArt({ image: stubImages() })
    }
  })

  it('Knight L3 against each tier\'s Lv8 at every size: no label row enters the stats bar, each block over its own fighter\'s art', () => {
    for (const [w, h] of [[320, 397], [390, 673], [844, 293]]) for (const dpr of [1, 2, 3]) for (const tier of [1, 2, 3, 4, 5]) {
      const at = `${w}x${h}@${dpr} tier ${tier}`
      const calls: Call[] = []
      const st = { ...initialState(), soldier: { id: 1, type: 2, level: 3, hp: 900, atk: 12_960, maxHp: 900 },
        monster: { tier, config: 24, hp: 99_999, maxHp: 99_999, pay: 123_400 } }
      ;(globalThis as any).devicePixelRatio = dpr
      try { createScene(fakeCanvas(w, h, calls, { em: 0.6 }), { reducedMotion: false, lineRoom: 40 }).render(st) } finally { delete (globalThis as any).devicePixelRatio }
      const L = computeLayout(w * dpr, h * dpr, dpr, 40)
      const barBottom = L.laneTop + L.hudH
      const [sol] = artDraws(calls, 'soldier-knight-3')
      const [mon] = artDraws(calls, `monster-${tier}-8`)
      expect(sol.h, at).toBe(Math.round(1.2 * 24 * L.s)) // the art keeps its size
      expect(mon.h, at).toBe(Math.round(1.32 * 24 * L.s))
      const lines = [[(x: string) => x.startsWith(S.soldierLine(2, 3)), sol], [(x: string) => x === S.monsterLine(tier, 24, 123_400), mon]] as const
      for (const [[line, d], color] of lines.map((l, i) => [l, ['#4CFF7A', '#C07BFF'][i]] as const)) {
        // the type line's row (the top row): its top from its centre (text() draws at the row's top + typeH / 2 + 1)
        let font: unknown
        const c = calls.find(([k, a]) => (k === '=font' && (font = a[0]), k === 'fillText' && line(String(a[0]))))!
        const typeH = Math.round(fontPx(font) * 1.35)
        expect(Number(c[1][2]) - 1 - typeH / 2, `${at} type row`).toBeGreaterThanOrEqual(barBottom - 0.5)
        // its bar is the block's lowest row: above the art's top, and across it
        const [bar] = barRects(calls, color)
        expect(bar[1] + bar[3], `${at} bar`).toBeLessThan(d.y)
        expect(bar[0] < d.x + d.w && bar[0] + bar[2] > d.x, `${at} bar over the art`).toBe(true)
        const [l0, l1] = lineExtent(calls, line)
        expect(l0 < d.x + d.w && l1 > d.x, `${at} type line over the art`).toBe(true)
      }
    }
  })

  it('the head room changes no scale: s, rs and crestS are today\'s at every test size', () => {
    const today = { '320x397': [[2, 3, 2], [4, 6, 4], [6, 9, 6]], '390x673': [[2, 4, 4], [4, 9, 9], [7, 14, 14]], '844x293': [[3, 4, 4], [6, 8, 8], [9, 12, 12]] }
    for (const [size, rows] of Object.entries(today)) {
      const [w, h] = size.split('x').map(Number)
      rows.forEach((want, i) => { const L = computeLayout(w * (i + 1), h * (i + 1), i + 1, 40); expect([L.s, L.rs, L.crestS], `${size}@${i + 1}`).toEqual(want) })
    }
  })

  it('320×568: Knight L3 against Death Knight Lv8, inside the lane, apart at rest, labels over their art either side of where they meet', () => {
    for (const dpr of [1, 2, 3]) {
      const calls: Call[] = []
      const st = { ...initialState(), soldier: { id: 1, type: 2, level: 3, hp: 900, atk: 12_960, maxHp: 900 },
        monster: { tier: 5, config: 24, hp: 99_999, maxHp: 99_999, pay: 123_400 } }
      ;(globalThis as any).devicePixelRatio = dpr
      try { createScene(fakeCanvas(320, 397, calls, { em: 0.6 }), { reducedMotion: false, lineRoom: 40 }).render(st) } finally { delete (globalThis as any).devicePixelRatio }
      const L = computeLayout(320 * dpr, 397 * dpr, dpr, 40)
      const at = `@${dpr}`
      const [sol] = artDraws(calls, 'soldier-knight-3')
      const [mon] = artDraws(calls, 'monster-5-8')
      expect(sol.x, at).toBeGreaterThanOrEqual(L.laneX)
      expect(sol.x + sol.w, at).toBeLessThan(mon.x)
      expect(mon.x + mon.w, at).toBeLessThanOrEqual(L.laneX + L.laneW)
      expect(Math.min(sol.y, mon.y), at).toBeGreaterThanOrEqual(L.laneTop + L.hudH)
      const solLine = (x: string) => x.startsWith(S.soldierLine(2, 3))
      const monLine = (x: string) => x === S.monsterLine(5, 24, 123_400)
      expect(lineBottom(calls, solLine), at).toBeLessThanOrEqual(sol.y)
      expect(lineBottom(calls, monLine), at).toBeLessThanOrEqual(mon.y)
      for (const [color, d] of [['#4CFF7A', sol], ['#C07BFF', mon]] as const) {
        const [bar] = barRects(calls, color)
        expect(bar[1] + bar[3], `${color} ${at}`).toBeLessThan(d.y)
      }
      const middle = L.platforms[2] + 16 * L.s // the middle platform's centre
      const [s0, s1] = lineExtent(calls, solLine)
      const [m0, m1] = lineExtent(calls, monLine)
      expect(s0, at).toBeGreaterThanOrEqual(L.laneX)
      expect(s1, at).toBeLessThanOrEqual(middle)
      expect(m0, at).toBeGreaterThanOrEqual(middle)
      expect(m1, at).toBeLessThanOrEqual(L.laneX + L.laneW)
    }
  })
})

describe('the three Armored Giants', () => {
  /** A Boss fight of `tier`: the feature world, its giant at full HP, and a soldier (a Knight L3 by default). */
  const bossState = (tier: number, soldier: object = { id: 1, type: 2, level: 3, hp: 900, atk: 1_000, maxHp: 900 }) => {
    const hp = RULES.boss.hp[tier - 1]
    return { ...initialState(), world: 'feature', featureTier: tier, legion: { count: 1, strength: 100 }, soldier,
      boss: { hp, maxHp: hp, counter: RULES.boss.counter[tier - 1] } }
  }
  /** The calls of one render of (state, beat) at t, on a w×h CSS px canvas at `dpr` (em 0.6 text). */
  const renderAt = (state: object, beat: any, t: number, w: number, h: number, dpr: number): Call[] => {
    const calls: Call[] = []
    ;(globalThis as any).devicePixelRatio = dpr
    try { createScene(fakeCanvas(w, h, calls, { em: 0.6 }), { reducedMotion: false, lineRoom: 40 }).render(state, beat, t) } finally { delete (globalThis as any).devicePixelRatio }
    return calls
  }
  const SIZES = [[320, 397], [390, 673], [844, 293]] as const

  it('each boss tier is its own Armored Giant; a front picture is never mirrored; no featureTier is giant 1', () => {
    for (const tier of [1, 2, 3]) {
      const d = artDraws(callsAt(bossState(tier), null, 0), `boss-${tier}`)
      expect(d, `tier ${tier}`).toHaveLength(1)
      expect(d[0].flip, `tier ${tier}`).toBe(false)
      for (const other of [1, 2, 3].filter((x) => x !== tier)) expect(artDraws(callsAt(bossState(tier), null, 0), `boss-${other}`)).toHaveLength(0)
    }
    expect(artDraws(callsAt({ ...bossState(2), featureTier: 0 }, null, 0), 'boss-1')).toHaveLength(1)
    expect(artDraws(callsAt({ ...bossState(2), featureTier: 7 }, null, 0), 'boss-1')).toHaveLength(1)
    const boss = { e: 'boss', tier: 3, hp: 26_090, counter: 500 }
    expect(artDraws(callsAt({ ...bossState(1), boss: null }, boss, 0.6 * beatMs(boss)), 'boss-3')).toHaveLength(1)
    // a failed Feature Spin fades the giant of its tier out
    const exit = { e: 'exitFeature', cleared: false, kills: 35, quota: 35, bossHp: 3_210, bossMaxHp: 26_090 }
    const fading = callsAt({ ...bossState(3), boss: { hp: 3_210, maxHp: 26_090, counter: 600 } }, exit, 0.1 * beatMs(exit))
    expect(artDraws(fading, 'boss-3')).toHaveLength(1)
    expect(artDraws(fading, 'boss-1')).toHaveLength(0)
  })

  it('a giant is 2.6 fighter heights where nothing caps it, the floor 2.0 wins over the width and label caps, and every real giant is within', async () => {
    const real = readManifest()
    const fake = (w: number, h: number) => ({ ...real['boss-1'], w, h, cols: [0, w - 1] as [number, number], feet: h - 1 })
    try {
      await loadArt({ image: stubImages(), manifest: { ...real, 'boss-1': fake(40, 100) } })
      expect(artDraws(callsAt(bossState(1), null, 0), 'boss-1')[0].h).toBe(Math.round(2.6 * 24 * L390.s))
      await loadArt({ image: stubImages(), manifest: { ...real, 'boss-1': fake(400, 100) } })
      expect(artDraws(callsAt(bossState(1), null, 0), 'boss-1')[0].h).toBe(Math.round(2.0 * 24 * L390.s))
    } finally {
      await loadArt({ image: stubImages() })
    }
    for (const [w, h] of SIZES) for (const dpr of [1, 2, 3]) for (const tier of [1, 2, 3]) {
      const at = `${w}x${h}@${dpr} tier ${tier}`
      const L = computeLayout(w * dpr, h * dpr, dpr, 40)
      const [d] = artDraws(renderAt(bossState(tier), null, 0, w, h, dpr), `boss-${tier}`)
      expect(d.h, at).toBeGreaterThanOrEqual(Math.round(1.35 * 24 * L.s))
      expect(d.h, at).toBeLessThanOrEqual(Math.round(2.6 * 24 * L.s))
      expect(d.w, at).toBe(Math.round((real[`boss-${tier}`].w * d.h) / real[`boss-${tier}`].h))
      expect(d.y + d.h, at).toBe(L.py + 2 * L.s) // feet on its platform
      expect(d.y, at).toBeGreaterThanOrEqual(L.laneTop + L.hudH)
      expect(d.x + d.w, at).toBeLessThanOrEqual(L.laneX + L.laneW)
    }
  })

  it('the Giant\'s bar stays put across the window\'s top at every size and tier, above the giant, as HP falls', () => {
    for (const [w, h] of SIZES) for (const dpr of [1, 2, 3]) for (const tier of [1, 2, 3]) {
      const L = computeLayout(w * dpr, h * dpr, dpr, 40)
      const max = RULES.boss.hp[tier - 1]
      const full = renderAt(bossState(tier), null, 0, w, h, dpr)
      for (const hp of [max, 7]) {
        const calls = renderAt({ ...bossState(tier), boss: { hp, maxHp: max, counter: 1 } }, null, 0, w, h, dpr)
        const [x, y, width, height] = rectsIn(calls, '#8a2020')[0]
        expect(x).toBeGreaterThan(L.laneX)
        expect(y).toBeGreaterThan(L.laneTop + L.hudH)
        expect(y + height).toBeLessThan(artDraws(calls, 'boss-' + tier)[0].y)
        expect(rectsIn(calls, '#2a0608')).toEqual(rectsIn(full, '#2a0608'))
        const [left, right] = lineExtent(calls, S.giantBar(tier))
        const [hpLeft, hpRight] = lineExtent(calls, S.lordHp(hp, max))
        expect(left).toBeGreaterThanOrEqual(x)
        expect(right).toBeLessThan(hpLeft)
        expect(hpRight).toBeLessThanOrEqual(x + width)
      }
    }
  })

  it('layout().lord covers every tier\'s giant', () => {
    for (const [w, h] of SIZES) {
      const sc = createScene(fakeCanvas(w, h, [], { em: 0.6 }), { reducedMotion: false, lineRoom: 40 })
      sc.render(initialState())
      const lay = sc.layout()
      for (const tier of [1, 2, 3]) {
        const [d] = artDraws(callsAt(bossState(tier), null, 0, {}, w, h), `boss-${tier}`)
        const at = `${w}x${h} tier ${tier}`
        expect(d.x, at).toBeGreaterThanOrEqual(lay.lord.x)
        expect(d.y, at).toBeGreaterThanOrEqual(lay.lord.y)
        expect(d.x + d.w, at).toBeLessThanOrEqual(lay.lord.x + lay.lord.w)
        expect(d.y + d.h, at).toBeLessThanOrEqual(lay.lord.y + lay.lord.h)
      }
    }
  })

  it('a giant whose picture fails to load draws nothing of itself, and its beats still draw their labels and effects', async () => {
    try {
      await loadArt({ image: stubImages(['boss-']) })
      const st = bossState(2)
      const beats: [object, any, number][] = [
        [{ ...st, boss: null }, { e: 'boss', tier: 2, hp: 9_890, counter: 450 }, 0.95],
        [st, { e: 'bossHit', dmg: 1_000, crit: true, bossHp: 8_890 }, 0.8],
        [st, { e: 'bossCounter', dmg: 450, soldierHp: 450 }, 0.5],
        [{ ...st, boss: { hp: 0, maxHp: 9_890, counter: 450 } }, { e: 'bossFall', prize: 1, treasure: 100, pay: 1, total: 1 }, 0.02],
      ]
      for (const [state, b, t] of beats) {
        let calls: Call[] = []
        expect(() => { calls = callsAt(state, b, t * beatMs(b)) }, b.e).not.toThrow()
        expect(calls.filter(([k, a]) => k === 'drawImage' && /\/boss-/.test(String((a[0] as any)?.src))), b.e).toHaveLength(0)
        expect(calls.some(([k, a]) => k === 'fillText' && a[0] === S.giantBar(2)), b.e).toBe(true)
      }
    } finally {
      await loadArt({ image: stubImages() })
    }
  })
})

describe('the final review\'s fixes', () => {
  const sol = (id: number, extra: object = {}) =>
    ({ id, type: 1, level: 2, hp: 300, atk: 120, hpMult: 400, atkMult: 200, strength: 87, revived: false, ...extra })

  it('a background that arrives after boot is painted at the next frame: a backdrop painted without it is not kept', () => {
    const off: Call[] = []
    const saved = (globalThis as any).document
    ;(globalThis as any).document = { createElement: () => fakeCanvas(1, 1, off) }
    try {
      const art: any = { naturalWidth: 0, naturalHeight: 0 } // still loading (or timed out at boot)
      const sc = createScene(fakeCanvas(390, 673), { reducedMotion: false, lineRoom: 40, kingdom: art })
      const paints = () => off.filter(([k, a]) => k === 'drawImage' && a[0] === art).length
      sc.render(initialState())
      expect(paints()).toBe(0)
      Object.assign(art, { naturalWidth: 640, naturalHeight: 320 }) // it has arrived
      sc.render(initialState())
      expect(paints()).toBe(2) // the sky and the paving
      sc.render(initialState())
      expect(paints()).toBe(2) // painted once, then kept
    } finally {
      ;(globalThis as any).document = saved
    }
  })

  it('the idle frame follows the clock and where the fighter rests, not how far it has moved: a walk does not flicker it', async () => {
    const pad = 10
    try {
      await loadArt({ image: stubImages([], { size: sheetSizes([pad, 5]) }) })
      await new Promise((r) => setTimeout(r, 0)) // the sheets answer
      const fighting = { ...initialState(), world: 'feature', featureTier: 3, legion: { count: 4, strength: 87 }, coffins: 0,
        soldier: null, queue: [sol(2, { type: 2 }), sol(3)] }
      const beat = { e: 'takeover', soldier: 2 }
      const fw = readManifest()['soldier-knight-2'].w + 2 * pad
      const frames: number[] = []
      const xs: number[] = []
      for (const t of [0.2, 0.3, 0.4, 0.5, 0.6]) {
        const calls: Call[] = []
        createScene(fakeCanvas(390, 673, calls), { reducedMotion: false, lineRoom: 40, now: () => 1_000 }).render(fighting, beat, t)
        const d = calls.filter(([k, a]) => k === 'drawImage' && sheetName(String((a[0] as any)?.src)) === 'soldier-knight-2')
        expect(d, `t ${t}`).toHaveLength(1)
        frames.push(Number(d[0][1][1]) / fw)
        const tr = calls.slice(0, calls.indexOf(d[0])).filter(([k]) => k === 'translate').at(-1)!
        xs.push(Number(tr[1][0]))
      }
      expect(new Set(xs).size).toBeGreaterThan(1) // it walks
      expect(new Set(frames).size).toBe(1)
    } finally {
      await loadArt({ image: stubImages() })
    }
  })

  it('a lane too narrow for the boss meter draws no meter (no rect of negative size), and the frame still draws', () => {
    const lord = { ...initialState(), world: 'feature', featureTier: 3, legion: { count: 4, strength: 87 }, coffins: 0,
      soldier: sol(1), queue: [sol(2)], boss: { hp: 24_829, maxHp: 26_090, counter: 600 } }
    for (const [w, h] of [[120, 300], [150, 300], [100, 200]]) {
      const calls: Call[] = []
      expect(() => createScene(fakeCanvas(w, h, calls), { reducedMotion: false, lineRoom: 40 }).render(lord), `${w}x${h}`).not.toThrow()
      expect(calls.filter(([k, a]) => k === 'fillRect' && (Number(a[2]) < 0 || Number(a[3]) < 0)), `${w}x${h}`).toEqual([])
      // the Giant's bar spans the window less the button's room (Task 5): it needs a track of 4 fonts, which 150 px has
      if (w < 150) expect(rectsIn(calls, '#2a0608'), `${w}x${h}`).toEqual([])
      expect(artDraws(calls, 'boss-3'), `${w}x${h}`).toHaveLength(1)
    }
    // where it fits, it is drawn
    expect(rectsIn(callsAt(lord, null, 0), '#2a0608')).toHaveLength(1)
  })
})

describe('the speed button on small phones', () => {
  /**
   * A page round a w×h CSS px scene at `dpr`: the play area, #main holding the canvas and the speed button (in the
   * window's style `inWindow` [w, h] CSS px, in the top bar's [42, 34]), and the top bar's mute button.
   */
  function page(w: number, h: number, dpr: number, calls: Call[], inWindow: [number, number]) {
    const canvas: any = fakeCanvas(w, h, calls, { em: 0.6 })
    const topbar: any = { id: 'topbar' }
    const main: any = { id: 'main', append(e: any) { e.parentElement = main } }
    const mute: any = { id: 'mute-btn', parentElement: topbar, before(e: any) { e.parentElement = topbar } }
    const speed: any = {
      id: 'speed-btn', parentElement: main,
      get offsetWidth() { return speed.parentElement === main ? inWindow[0] : 42 },
      get offsetHeight() { return speed.parentElement === main ? inWindow[1] : 34 },
    }
    const props: Record<string, string> = {}
    const area: any = { style: { setProperty: (k: string, v: string) => { props[k] = v } }, querySelector: (s: string) => (s === '#speed-btn' ? speed : null) }
    canvas.parentElement = main
    canvas.closest = (s: string) => (s === '.play-area' ? area : null)
    canvas.ownerDocument = { getElementById: (id: string) => ({ 'speed-btn': speed, 'mute-btn': mute, topbar, main } as Record<string, unknown>)[id] ?? null }
    ;(globalThis as any).devicePixelRatio = dpr
    try {
      return { sc: createScene(canvas, { reducedMotion: false, lineRoom: 40 }), speed, topbar, main, props }
    } finally { delete (globalThis as any).devicePixelRatio }
  }
  /** A normal-world fight: a soldier of `type` at `level` against the monster of `config`, as the art shots draw it. */
  const fight = (type: number, level: number, config: number) => {
    const m = (RULES.monsters as any).normal[config]
    return {
      ...initialState(),
      soldier: { id: 1, type, level, hp: RULES.soldiers[type].hp, atk: RULES.soldiers[type].atk[level - 1], maxHp: RULES.soldiers[type].hp, initialHp: RULES.soldiers[type].hp },
      monster: { tier: m.tier, config, hp: m.hp, maxHp: m.hp, pay: m.pay * 100, protected: false },
    }
  }
  /** The [left, top, right, bottom] of the first line drawn that is `str` (em 0.6), or of the first rect in `color`. */
  const lineBox = (calls: Call[], str: string): number[] => {
    const [l, r] = lineExtent(calls, str)
    let font: unknown
    for (const [k, a] of calls) {
      if (k === '=font') font = a[0]
      else if (k === 'fillText' && a[0] === str) { const y = Number(a[2]); return [l, y - fontPx(font) / 2, r, y + fontPx(font) / 2] }
    }
    throw new Error(`${str} not drawn`)
  }
  const meets = (a: number[], b: number[]) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]
  const SHOTS = [[1, 1, 20], [1, 3, 24]] // tier 5 (Death Knight) Lv4 and Lv8 against Heavy Armour I and III

  it('at 320×397 it goes to the top bar, before mute: the monster\'s type line, HP and bar keep clear of the soldier\'s type line', () => {
    for (const [type, level, config] of SHOTS) {
      const calls: Call[] = []
      const { sc, speed, topbar, props } = page(320, 397, 3, calls, [56, 30])
      const st = fight(type, level, config)
      ;(globalThis as any).devicePixelRatio = 3
      try { sc.render(st) } finally { delete (globalThis as any).devicePixelRatio }
      const at = `config ${config}`
      expect(speed.parentElement, at).toBe(topbar)
      expect(sc.layout().speed, at).toBeNull()
      expect(props['--speed-top'], at).toBeUndefined()
      const m = st.monster
      const soldierType = lineBox(calls, S.soldierLine(type, level, st.soldier.atk))
      const monsterRows = [lineBox(calls, S.monsterLine(m.tier, m.config, m.pay)), lineBox(calls, S.lordHp(m.hp, m.maxHp)),
        ...rectsIn(calls, '#C07BFF').map(([x, y, w, h]) => [x, y, x + w, y + h])]
      for (const r of monsterRows) expect(meets(r, soldierType), `${at}: ${r}`).toBe(false)
    }
  })

  it('at 390×673 it stays in the window\'s corner, where the owner put it, and the monster\'s labels keep clear of it', () => {
    for (const [type, level, config] of SHOTS) {
      const calls: Call[] = []
      const { sc, speed, main, props } = page(390, 673, 3, calls, [56, 40])
      const st = fight(type, level, config)
      ;(globalThis as any).devicePixelRatio = 3
      try { sc.render(st) } finally { delete (globalThis as any).devicePixelRatio }
      const at = `config ${config}`
      expect(speed.parentElement, at).toBe(main)
      const lay = sc.layout()
      expect(lay.speed, at).not.toBeNull()
      expect(props['--speed-top'], at).toBe(`${lay.lane.top + lay.bar.h}px`)
      const b = [lay.speed.x, lay.speed.y, lay.speed.x + lay.speed.w, lay.speed.y + lay.speed.h].map((v: number) => v * 3)
      const m = st.monster
      const monsterRows = [lineBox(calls, S.monsterLine(m.tier, m.config, m.pay)), lineBox(calls, S.lordHp(m.hp, m.maxHp)),
        ...rectsIn(calls, '#C07BFF').map(([x, y, w, h]) => [x, y, x + w, y + h])]
      for (const r of monsterRows) expect(meets(r, b), `${at}: ${r} under the button ${b}`).toBe(false)
    }
  })
  it('at 390×673 and 844×293 the monster\'s type line clears both the button and the soldier\'s type line (Part 3 Task 9: they stand side by side)', () => {
    for (const [w, h, inWindow] of [[390, 673, [56, 40]], [844, 293, [56, 30]]] as const) for (const dpr of [1, 3]) for (const [tier, config] of [[5, 4], [5, 3], [2, 4], [4, 3]]) {
      const calls: Call[] = []
      const { sc } = page(w, h, dpr, calls, inWindow as [number, number])
      const st = { ...fight(1, 3, 24), monster: { tier, config, hp: 9_999, maxHp: 9_999, pay: 123_400 } }
      ;(globalThis as any).devicePixelRatio = dpr
      try { sc.render(st) } finally { delete (globalThis as any).devicePixelRatio }
      const at = `${w}x${h}@${dpr} ${tier}-${config + 4}`
      const line = lineBox(calls, S.monsterLine(tier, config, 123_400))
      expect(lineBox(calls, calls.map(([k, a]) => (k === 'fillText' ? String(a[0]) : '')).find((x) => x.startsWith(S.soldierLine(1, 3)))!)[2], at).toBeLessThanOrEqual(line[0])
      const b = sc.layout().speed
      if (b) expect(meets(line, [b.x, b.y, b.x + b.w, b.y + b.h].map((v: number) => v * dpr)), at).toBe(false)
    }
  })
  it('a kill\'s popup never passes under the button on its way to TOTAL (390×673, 844×293): it rises into the stats bar first, then goes across', () => {
    for (const [w, h, inWindow] of [[390, 673, [56, 40]], [844, 293, [56, 30]]] as const) for (const dpr of [1, 3]) for (const config of [0, 20, 24]) {
      const st = { ...fight(2, 2, config), streak: 29, total: 2_000_000 }
      const b = { e: 'kill', pay: 44_800, total: 2_044_800, streak: 30, mult: 200, ahead: { chests: [], stage: null } }
      const value = S.reward(mult(44_800))
      let last = Infinity
      for (let ms = 1350; ms < 1810; ms += 10) {
        const calls: Call[] = []
        const { sc } = page(w, h, dpr, calls, inWindow as [number, number])
        ;(globalThis as any).devicePixelRatio = dpr
        try { sc.render(st, b, ms / beatMs(b)) } finally { delete (globalThis as any).devicePixelRatio }
        const at = `${w}x${h}@${dpr} config ${config} ${ms} ms`
        const sp = sc.layout().speed
        expect(sp, at).not.toBeNull()
        const button = [sp.x, sp.y, sp.x + sp.w, sp.y + sp.h].map((v: number) => v * dpr)
        const v = lineBox(calls, value)
        expect(meets(v, button), `${at}: ${v} under the button ${button}`).toBe(false)
        const y = (v[1] + v[3]) / 2
        expect(y, at).toBeLessThanOrEqual(last + 1) // always rising
        last = y
      }
    }
  })
  it('the Armored Giant\'s bar clears the button in the window\'s corner (390×673), and spans the window once it is in the top bar (320×397)', () => {
    const max = RULES.boss.hp[2]
    const giant = { ...initialState(), world: 'feature', featureTier: 3, legion: { count: 1, strength: 100 },
      soldier: { id: 1, type: 2, level: 3, hp: 900, atk: 120, maxHp: 900 }, boss: { hp: max, maxHp: max, counter: RULES.boss.counter[2] } }
    for (const [w, h, inWindow] of [[390, 673, [56, 40]], [844, 293, [56, 30]], [320, 397, [56, 30]]] as const) {
      const calls: Call[] = []
      const { sc, speed, main } = page(w, h, 3, calls, inWindow as [number, number])
      ;(globalThis as any).devicePixelRatio = 3
      try { sc.render(giant) } finally { delete (globalThis as any).devicePixelRatio }
      const lay = sc.layout()
      const [rx, ry, rw, rh] = rectsIn(calls, '#8a2020')[0]
      const meter = [rx, ry, rx + rw, ry + rh]
      const rows = [meter, lineBox(calls, S.giantBar(3)), lineBox(calls, S.lordHp(max, max))]
      if (w === 320) {
        expect(speed.parentElement).not.toBe(main)
        // a margin each side, no room kept for the button
        expect(lay.lane.x * 3 + lay.lane.w * 3 - (rx + rw)).toBeCloseTo(rx - lay.lane.x * 3, 0)
      } else {
        expect(speed.parentElement, `${w}`).toBe(main)
        const b = [lay.speed.x, lay.speed.y, lay.speed.x + lay.speed.w, lay.speed.y + lay.speed.h].map((v: number) => v * 3)
        for (const r of rows) expect(meets(r, b), `${w}: ${r} under the button ${b}`).toBe(false)
      }
      expect(lay.meter.y * 3 + lay.meter.h * 3).toBeGreaterThanOrEqual(ry + rh)
    }
  })
})

it('lights the whole cabinet and lever only during recruitment in both orientations', () => {
  const state = { ...initialState(), world: 'feature' }
  const spin = { e: 'reels', world: 'feature', cells: [0, 0, 0, 1, 2, 4, 5, 1, 2] }
  for (const [w, h] of [[390, 673], [844, 390]]) {
    const frame = (recruit: boolean) => callsAt(state, { ...spin, recruit }, 500, {}, w, h)
    const images = (calls: Call[]) => calls.filter(([k]) => k === 'drawImage').length
    const lit = frame(true)
    expect(images(lit)).toBe(images(frame(false)) + 1)
    expect(lit).toContainEqual(['=shadowColor', ['#d577ff']])
  }
})

describe('the Armored Giant\'s bar and its hits (Part 3 Task 5)', () => {
  const knight = { id: 1, type: 2, level: 3, hp: 900, atk: 120, maxHp: 900 }
  /** A Boss fight of `tier` with the giant at `hp` (its full HP by default) and a Knight L3, 120 ATK. */
  const giantState = (tier = 3, hp?: number) => {
    const max = RULES.boss.hp[tier - 1]
    return { ...initialState(), world: 'feature', featureTier: tier, legion: { count: 1, strength: 100 }, soldier: knight,
      boss: { hp: hp ?? max, maxHp: max, counter: RULES.boss.counter[tier - 1] } }
  }
  const st = giantState(3, 24_829)
  const hit = { e: 'bossHit', dmg: 1_200, crit: false, bossHp: 23_629 }
  const crit = { e: 'bossHit', dmg: 360, crit: true, bossHp: 24_469 }
  const RING = '#8a2020', TRACK = '#2a0608', FILL = '#ff3a2a', GHOST = '#fff3b0'
  /** The style a line was drawn in (its first fillText): fill, font, stroke, and whether a −8° turn was in effect. */
  function styleOf(calls: Call[], str: string) {
    let fill: unknown, font = '', stroke: unknown, tilt = false
    const stack: [unknown, string, unknown, boolean][] = []
    for (const [k, a] of calls) {
      if (k === '=fillStyle') fill = a[0]
      else if (k === '=font') font = String(a[0])
      else if (k === '=strokeStyle') stroke = a[0]
      else if (k === 'save') stack.push([fill, font, stroke, tilt])
      else if (k === 'restore') [fill, font, stroke, tilt] = stack.pop() ?? [fill, font, stroke, false]
      else if (k === 'rotate' && Math.abs(Number(a[0]) + (8 * Math.PI) / 180) < 1e-9) tilt = true
      else if (k === 'fillText' && a[0] === str) return { fill, font, stroke, tilt }
    }
    return undefined
  }
  /** The rects in `color` on the giant's track row (its inside's y and height), so other rects in that colour don't count. */
  const onTrack = (calls: Call[], color: string) => {
    const [, ty, , th] = rectsIn(calls, TRACK)[0]
    return rectsIn(calls, color).filter(([, y, , h]) => y === ty && h === th)
  }
  const trackW = (calls: Call[]) => rectsIn(calls, TRACK)[0][2]
  const widthAt = (calls: Call[], hp: number) => Math.round((trackW(calls) * hp) / 26_090)

  it('spans the window\'s top under the stats bar, a margin in from the left and clear of the speed button\'s room on the right', () => {
    for (const [w, h] of [[320, 397], [390, 673], [844, 293]]) for (const dpr of [1, 3]) for (const tier of [1, 2, 3]) {
      const at = `${w}x${h}@${dpr} tier ${tier}`
      const L = computeLayout(w * dpr, h * dpr, dpr, 40)
      const calls: Call[] = []
      ;(globalThis as any).devicePixelRatio = dpr
      try { createScene(fakeCanvas(w, h, calls, { em: 0.6 }), { reducedMotion: false, lineRoom: 40 }).render(giantState(tier)) } finally { delete (globalThis as any).devicePixelRatio }
      const [rx, ry, rw, rh] = rectsIn(calls, RING)[0]
      expect(rx, at).toBeGreaterThan(L.laneX)
      expect(rx - L.laneX, at).toBeLessThanOrEqual(L.font)
      // no button in a unit test: its room is the 64 px fallback
      expect(rx + rw, at).toBeLessThanOrEqual(L.laneX + L.laneW - 64 * dpr)
      expect(rx + rw, at).toBeGreaterThanOrEqual(L.laneX + L.laneW - 64 * dpr - L.font)
      expect(ry, at).toBeGreaterThan(L.laneTop + L.hudH)
      const [art] = artDraws(calls, `boss-${tier}`)
      expect(ry + rh, at).toBeLessThanOrEqual(art.y)
      // the track (#2a0608) inside the #07040a border inside the #8a2020 ring
      const [tx, ty, tw, th] = rectsIn(calls, TRACK)[0]
      const border = rectsIn(calls, '#07040a').find(([x, y, bw, bh]) => x < tx && y < ty && x + bw > tx + tw && y + bh > ty + th && x > rx && y > ry)
      expect(border, at).toBeTruthy()
      // the title on the left in red, "hp / max" on the right, over the track, both in Jersey with #07040a outlines
      const max = RULES.boss.hp[tier - 1]
      const title = S.giantBar(tier)
      const [l, r] = lineExtent(calls, title)
      const [hl, hr] = lineExtent(calls, S.lordHp(max, max))
      expect(l, at).toBeGreaterThanOrEqual(rx)
      expect(r, at).toBeLessThan(hl)
      expect(hr, at).toBeLessThanOrEqual(rx + rw)
      expect(textAt(calls, title)!.y, at).toBeLessThan(ty)
      expect(textAt(calls, title)!.y, at).toBe(textAt(calls, S.lordHp(max, max))!.y)
      expect(styleOf(calls, title), at).toMatchObject({ fill: '#ff3a2a', stroke: '#07040a' })
      expect(styleOf(calls, title)!.font, at).toContain('Jersey')
      expect(styleOf(calls, S.lordHp(max, max))!.font, at).toContain('Jersey')
    }
    expect(S.giantBar(3)).toBe('ARMORED GIANT · TIER 3')
  })

  it('the fill is #ff3a2a with #c8201a stripes (28/4) and its light and dark rows; the old gold frame, ticks and finials are gone', () => {
    const calls = callsAt(st, null, 0)
    const [tx, ty, , th] = rectsIn(calls, TRACK)[0]
    expect(onTrack(calls, FILL)).toEqual([[tx, ty, widthAt(calls, 24_829), th]])
    const stripes = onTrack(calls, '#c8201a')
    expect(stripes.length).toBeGreaterThan(3)
    const period = stripes[1][0] - stripes[0][0]
    expect(stripes[0][2] * 8).toBe(period) // 4 of 32
    expect(stripes[0][0] - tx).toBe(period - stripes[0][2]) // 28 red first
    expect(stripes.every(([x, , w]) => x + w <= tx + widthAt(calls, 24_829))).toBe(true)
    expect(rectsIn(calls, '#ff8a6a').some(([x, y]) => x === tx && y === ty)).toBe(true) // light along its top
    expect(rectsIn(calls, '#8a1010').some(([x, y, , h]) => x === tx && y + h === ty + th)).toBe(true) // dark along its bottom
    for (const old of ['#b37536', '#ffdf8a', '#441327', '#ce1839', '#3a1418', '#ffe091']) expect(rectsIn(calls, old), old).toEqual([])
  })

  it('a hit: the red drops by contact + 120 ms; the pale ghost holds 400 ms from contact, then drains over 500 ms with ease-in', () => {
    for (const reducedMotion of [false, true]) {
      const o = { reducedMotion }
      const before = callsAt(st, hit, 119, o)
      expect(onTrack(before, FILL)[0][2]).toBe(widthAt(before, 24_829))
      expect(onTrack(before, GHOST)).toEqual([])
      const mid = callsAt(st, hit, 180, o)
      expect(onTrack(mid, FILL)[0][2]).toBeLessThan(widthAt(mid, 24_829))
      expect(onTrack(mid, FILL)[0][2]).toBeGreaterThan(widthAt(mid, 23_629))
      const dropped = callsAt(st, hit, 241, o)
      expect(onTrack(dropped, FILL)[0][2]).toBe(widthAt(dropped, 23_629))
      // the ghost from the fill's end up to the old HP, held until contact + 400
      for (const c of [dropped, callsAt(st, hit, 299, o)]) {
        const [[gx, , gw]] = onTrack(c, GHOST)
        expect(gx).toBe(rectsIn(c, TRACK)[0][0] + widthAt(c, 23_629))
        expect(gw).toBe(widthAt(c, 24_829) - widthAt(c, 23_629))
      }
      const later = apply(apply(st, hit), { e: 'bossCounter', dmg: 600, soldierHp: 300 }) // (180 + 300 after contact)
      // into the next beats: contact + 650 is half the drain, a quarter of the way down (ease-in)
      const next = callsAt(later, { e: 'horn' }, 170, o)
      const ghost = 24_829 - 1_200 * 0.25
      expect(onTrack(next, GHOST)[0][2]).toBe(widthAt(next, ghost) - widthAt(next, 23_629))
      expect(onTrack(callsAt(later, { e: 'horn' }, 421, o), GHOST)).toEqual([])
    }
  })

  it('a crit: "CRIT!" in #ff2a1a level over the white number, the slash for 220 ms, S2, a 260 ms red flash and a 60 ms stop', () => {
    // the stop: the beat is 320 ms; CRIT!, the number and the flash come as it ends (contact + 60)
    expect(beatMs(crit)).toBe(320)
    for (const reducedMotion of [false, true]) {
      const o = { reducedMotion }
      const at = (ms: number) => callsAt(st, crit, ms, o)
      expect(textsAt(st, crit, 179, o)).not.toContain(S.critShout)
      const c = at(200)
      expect(styleOf(c, S.critShout)).toMatchObject({ fill: '#ff2a1a', stroke: '#07040a', tilt: false })
      expect(styleOf(c, S.critShout)!.font).toContain('Jersey')
      expect(styleOf(c, S.lordDamage(360))).toMatchObject({ fill: '#ffffff', stroke: '#07040a', tilt: false })
      expect(textAt(c, S.critShout)!.y).toBeLessThan(textAt(c, S.lordDamage(360))!.y)
      // the slash: a white and gold pixel diagonal from contact, for 220 ms (it plays under reduced motion too)
      for (const ms of [121, 319]) {
        expect(rectsIn(at(ms), '#ffd04a').length, `${ms}`).toBeGreaterThan(20)
        expect(rectsIn(at(ms), '#ffffff').length, `${ms}`).toBeGreaterThan(20)
      }
      expect(rectsIn(at(119), '#ffd04a')).toEqual([])
    }
    // S2 from contact, the red flash from the stop's end for 260 ms; neither with reduced motion
    const fx = (ms: number, reduced = false) => beatFx(crit, ms / 320, reduced)
    expect(fx(150).shake).toBe(5)
    expect(fx(179).flashRed).toBe(0)
    expect(fx(185).flashRed).toBeGreaterThan(0.8)
    expect(fx(290).flashRed).toBeGreaterThan(0)
    expect(fx(290).flashRed).toBeLessThan(fx(200).flashRed)
    for (const ms of [150, 185, 290]) expect([fx(ms, true).shake, fx(ms, true).flashRed]).toEqual([0, 0])
    const red = (calls: Call[]) => calls.findIndex(([k, a]) => k === '=fillStyle' && String(a[0]).startsWith('rgba(255, 58, 42,'))
    const flashed = callsAt(st, crit, 200)
    expect(red(flashed)).toBeGreaterThan(-1)
    // over the window, the Giant and its bar, but under CRIT! and its number (they read from their first frame)
    const at = (str: string) => flashed.findIndex(([k, a]) => k === 'fillText' && a[0] === str)
    expect(red(flashed)).toBeGreaterThan(at(S.giantBar(3)))
    expect(red(flashed)).toBeLessThan(at(S.critShout))
    expect(red(flashed)).toBeLessThan(at(S.lordDamage(360)))
    expect(red(callsAt(st, crit, 200, { reducedMotion: true }))).toBe(-1)
  })

  it('a normal hit: the white number in Jersey and an S1 shake; no CRIT!, no slash of the crit\'s, no red flash', () => {
    const c = callsAt(st, hit, 200)
    expect(styleOf(c, S.lordDamage(1_200))).toMatchObject({ fill: '#ffffff', stroke: '#07040a', tilt: false })
    expect(styleOf(c, S.lordDamage(1_200))!.font).toContain('Jersey')
    expect(textsAt(st, hit, 200)).not.toContain(S.critShout)
    expect(rectsIn(c, '#ffd04a')).toEqual([])
    const fx = beatFx(hit, 130 / 300, false)
    expect(fx.shake).toBeGreaterThan(1.5)
    expect(fx.shake).toBeLessThanOrEqual(2)
    expect(fx.flashRed ?? 0).toBe(0)
  })

  it('CRIT! and its number stay in the window, under the bar, at 320×568, 390×844 and 844×390', () => {
    const big = { e: 'bossHit', dmg: 38_880, crit: true, bossHp: 0 }
    for (const [w, h] of [[320, 397], [390, 673], [844, 293]]) for (const dpr of [1, 3]) {
      const L = computeLayout(w * dpr, h * dpr, dpr, 40)
      const calls: Call[] = []
      ;(globalThis as any).devicePixelRatio = dpr
      try { createScene(fakeCanvas(w, h, calls, { em: 0.6 }), { reducedMotion: true, lineRoom: 40 }).render(st, big, 200 / 320) } finally { delete (globalThis as any).devicePixelRatio }
      const [, ry, , rh] = rectsIn(calls, RING)[0]
      for (const str of [S.critShout, S.lordDamage(38_880)]) {
        const [l, r] = lineExtent(calls, str)
        const { y } = textAt(calls, str)!
        let font: unknown
        for (const [k, a] of calls) { if (k === '=font') font = a[0]; else if (k === 'fillText' && a[0] === str) break }
        const half = fontPx(font) / 2
        expect(l, `${str} ${w}@${dpr}`).toBeGreaterThanOrEqual(L.laneX)
        expect(r, `${str} ${w}@${dpr}`).toBeLessThanOrEqual(L.laneX + L.laneW)
        expect(y - half, `${str} ${w}@${dpr}`).toBeGreaterThanOrEqual(ry + rh - 1)
      }
    }
  })

  it('the fighters\' labels stay under the bar (fitLabels uses its bottom) at every size', () => {
    for (const [w, h] of [[320, 397], [390, 673], [844, 293]]) for (const dpr of [1, 3]) {
      const calls: Call[] = []
      ;(globalThis as any).devicePixelRatio = dpr
      try { createScene(fakeCanvas(w, h, calls, { em: 0.6 }), { reducedMotion: false, lineRoom: 40 }).render(st) } finally { delete (globalThis as any).devicePixelRatio }
      const [, ry, , rh] = rectsIn(calls, RING)[0]
      const line = S.soldierLine(knight.type, knight.level, knight.atk)
      let font: unknown
      for (const [k, a] of calls) { if (k === '=font') font = a[0]; else if (k === 'fillText' && a[0] === line) break }
      expect(textAt(calls, line)!.y - fontPx(font) / 2, `${w}@${dpr}`).toBeGreaterThanOrEqual(ry + rh)
    }
  })
})

describe('the stage banners and the boss banner (Part 3 Task 6)', () => {
  const sol = { id: 1, type: 1, level: 2, hp: 300, atk: 120, maxHp: 300 }
  const mon = (stage: number) => ({ e: 'monster', world: 'normal', stage, tier: 1, config: 0, hp: 10, pay: 1_000, protected: false })
  const killEv = { e: 'kill', pay: 1_000, total: 2_000, streak: 1, mult: 100 }
  /** A stage kill into `stage`, annotated with `rules`; the state before it (the stage before, its monster slain). */
  const stageKill = (stage: number, rules?: any) => {
    const [k] = annotate([killEv, mon(stage)], rules)
    const st = { ...initialState(), stage: stage - 1, kills: 4, total: 1_000, soldier: sol,
      monster: { tier: 1, config: 0, hp: 0, maxHp: 10, pay: 1_000 } }
    return { st, k }
  }
  const knight = { id: 1, type: 2, level: 3, hp: 900, atk: 120, maxHp: 900 }
  const giantSt = { ...initialState(), world: 'feature', featureTier: 3, legion: { count: 1, strength: 100 }, soldier: knight }
  const [bossEv] = annotate([{ e: 'boss', tier: 3, hp: RULES.boss.hp[2], counter: RULES.boss.counter[2] }])
  const BOSS_TEXTS = ['BOSS', 'THE ARMORED GIANT AWAKENS', 'REWARD 1,101× · TREASURE UP TO ×5']
  const STAGE7 = ['STAGE 7', 'MONSTERS GROW STRONGER', 'REWARD ×1.69 · HP ×1.69']

  /** One render at `ms` into the beat, `w`×`h` CSS px at `dpr` (measured at 0.6 em a letter); its calls and layout. */
  function frame(st: object, b: any, ms: number, { w = 390, h = 673, dpr = 1, reduced = false } = {}) {
    const calls: Call[] = []
    ;(globalThis as any).devicePixelRatio = dpr
    try {
      const scene = createScene(fakeCanvas(w, h, calls, { em: 0.6 }), { reducedMotion: reduced, lineRoom: 40 })
      scene.render(st, b, ms / beatMs(b))
      return { calls, layout: scene.layout(), L: computeLayout(w * dpr, h * dpr, dpr, 40) }
    } finally { delete (globalThis as any).devicePixelRatio }
  }
  const texts = (calls: Call[]) => calls.filter(([k]) => k === 'fillText').map(([, a]) => String(a[0]))
  /** The fill, font and stroke a line was drawn in (its first fillText). */
  function styleOf(calls: Call[], str: string) {
    let fill: unknown, font = '', stroke: unknown
    const stack: [unknown, string, unknown][] = []
    for (const [k, a] of calls) {
      if (k === '=fillStyle') fill = a[0]
      else if (k === '=font') font = String(a[0])
      else if (k === '=strokeStyle') stroke = a[0]
      else if (k === 'save') stack.push([fill, font, stroke])
      else if (k === 'restore') [fill, font, stroke] = stack.pop() ?? [fill, font, stroke]
      else if (k === 'fillText' && a[0] === str) return { fill, font, stroke, size: fontPx(font) }
    }
    return undefined
  }
  /** The band's two borders: the full-width rects in `color` (top first). */
  const borders = (calls: Call[], color: string, L: any) =>
    rectsIn(calls, color).filter(([, , rw]) => rw === L.laneW).sort((a, b) => a[1] - b[1])

  it('stages 2–5: "STAGE n", "NEW STAGE", "MORE TIER-n MONSTERS" in #ffd04a, the big word with two lines on its right', () => {
    for (const stage of [2, 3, 4, 5]) {
      const { st, k } = stageKill(stage)
      const { calls, L } = frame(st, k, 1000)
      const [word, a, z] = [`STAGE ${stage}`, 'NEW STAGE', `MORE TIER-${stage} MONSTERS`]
      expect(texts(calls), `stage ${stage}`).toEqual(expect.arrayContaining([word, a, z]))
      expect(styleOf(calls, word)).toMatchObject({ fill: '#ffd04a', stroke: '#07040a' })
      expect(styleOf(calls, word)!.font).toContain('Jersey')
      expect(styleOf(calls, a)).toMatchObject({ fill: '#efe6d2', stroke: '#07040a' })
      expect(styleOf(calls, z)).toMatchObject({ fill: '#ffd04a', stroke: '#07040a' })
      // the word, then the two lines on its right, one over the other
      expect(lineExtent(calls, word)[1]).toBeLessThan(lineExtent(calls, a)[0])
      expect(lineExtent(calls, a)[0]).toBe(lineExtent(calls, z)[0])
      expect(textAt(calls, a)!.y).toBeLessThan(textAt(calls, z)!.y)
      expect(styleOf(calls, word)!.size).toBeGreaterThan(styleOf(calls, z)!.size)
      // 6-unit borders in the variant colour across the window
      const [top, bottom] = borders(calls, '#ffd04a', L)
      expect(top[0]).toBe(L.laneX)
      expect(bottom[1]).toBeGreaterThan(top[1])
    }
  })

  it('stage 7 (growth 130): "STAGE 7", "MONSTERS GROW STRONGER", "REWARD ×1.69 · HP ×1.69" in #ff3a2a; growth 120 says ×1.44', () => {
    const { st, k } = stageKill(7)
    const { calls } = frame(st, k, 1000)
    expect(texts(calls)).toEqual(expect.arrayContaining(STAGE7))
    expect(styleOf(calls, 'STAGE 7')!.fill).toBe('#ff3a2a')
    expect(styleOf(calls, 'MONSTERS GROW STRONGER')!.fill).toBe('#efe6d2')
    expect(styleOf(calls, 'REWARD ×1.69 · HP ×1.69')!.fill).toBe('#ff3a2a')
    const other = stageKill(7, { ...RULES, growth: 120 })
    expect(texts(frame(other.st, other.k, 1000).calls)).toContain('REWARD ×1.44 · HP ×1.44')
    // a kill without its look-ahead's stageInfo (not annotated) draws no banner
    expect(texts(frame(st, { ...killEv, ahead: { chests: [], stage: 7 } }, 1000).calls)).not.toContain('STAGE 7')
  })

  it('the boss beat: "BOSS", "THE ARMORED GIANT AWAKENS", "REWARD 1,101× · TREASURE UP TO ×5" in #b46aff over 0–1900, with S2 at 600 ms', () => {
    const { calls } = frame(giantSt, bossEv, 800)
    expect(texts(calls)).toEqual(expect.arrayContaining(BOSS_TEXTS))
    expect(styleOf(calls, 'BOSS')!.fill).toBe('#b46aff')
    expect(styleOf(calls, BOSS_TEXTS[1])!.fill).toBe('#efe6d2')
    expect(styleOf(calls, BOSS_TEXTS[2])!.fill).toBe('#b46aff')
    // none at the beat's first frame (held there under the Boss Warning), nor after 1900
    for (const reduced of [false, true]) {
      expect(texts(frame(giantSt, bossEv, 0, { reduced }).calls), `t 0 reduced ${reduced}`).not.toContain('BOSS')
      expect(texts(frame(giantSt, bossEv, 2000, { reduced }).calls), `2000 reduced ${reduced}`).not.toContain('BOSS')
    }
    // S2 at 600 ms (over the giant's rise rumble), none with reduced motion
    const fx = (ms: number, reduced = false) => beatFx(bossEv, ms / 3100, reduced)
    expect(fx(550).shake).toBe(2.5)
    expect(fx(601).shake).toBeGreaterThan(4.5)
    expect(fx(601).rot).toBeGreaterThan(0)
    expect(fx(900).shake).toBe(2.5) // the rumble again as S2 dies away
    expect(fx(601, true)).toMatchObject({ shake: 0, rot: 0 })
    // the window darkens first, the Giant rises over 1300–2500 and its bar fills over 2500–3100
    expect(fx(250).dim).toBeCloseTo(0.25)
    expect(fx(1000).dim).toBe(0.5)
    expect(fx(3100).dim).toBe(0)
    // a boss beat with no banner (not annotated) draws none
    const { banner: _, ...bare } = bossEv
    expect(texts(frame(giantSt, bare, 800).calls)).not.toContain('BOSS')
  })

  it('sweeps in from the left over 300 ms (ease-out), holds 1000 (the boss\'s 1300), sweeps out right over 300 (ease-in): kill 300–1900, boss 0–1900', () => {
    const { st, k } = stageKill(7)
    const x = (b: any, s: object, ms: number, reduced = false) => textAt(frame(s, b, ms, { reduced }).calls, String(b.e === 'boss' ? 'BOSS' : 'STAGE 7'))?.x
    for (const [b, s, a, z] of [[k, st, 300, 1900], [bossEv, giantSt, 0, 1900]] as const) {
      const hold = x(b, s, a + 300)!
      expect(hold, b.e).toBeDefined()
      expect(x(b, s, a + 800), b.e).toBe(hold)
      expect(x(b, s, z - 300), b.e).toBe(hold)
      // in: from the left, ease-out (more than half way at half time); out: to the right, ease-in (less than half way)
      const W = L390.laneW * 1.1
      const half = x(b, s, a + 150)!
      expect(half, b.e).toBeLessThan(hold)
      expect(hold - half, b.e).toBeLessThan(W / 2)
      const out = x(b, s, z - 150)!
      expect(out, b.e).toBeGreaterThan(hold)
      expect(out - hold, b.e).toBeLessThan(W / 2)
      if (b.e === 'kill') expect(x(b, s, 290), b.e).toBeUndefined()
      // reduced motion: the sweep still plays, frame for frame (only the shake goes: global constraints)
      for (const at of [a + 150, a + 300, z - 301, z - 150]) expect(x(b, s, at, true), `${b.e} reduced ${at}`).toBe(x(b, s, at))
      if (b.e === 'boss') for (const ms of [500, 601, 650, 700]) expect(beatFx(b, ms / 3100, true), `reduced shake ${ms}`).toMatchObject({ shake: 0, rot: 0 })
    }
    // the kill's banner runs to its beat's end: the beat is no longer
    expect(beatMs(k)).toBe(1900)
    expect(beatMs(bossEv)).toBe(3100)
  })

  it('sits at the bottom of the battle window at 320×568, 390×844 and 844×390, its height ∝ the window (shorter at 320×568, its lines as small as they go)', () => {
    const { st, k } = stageKill(7)
    const cases: [object, any, number, string[], string][] = [[st, k, 1000, STAGE7, '#ff3a2a'], [giantSt, bossEv, 800, BOSS_TEXTS, '#b46aff']]
    for (const [w, h] of [[320, 397], [390, 673], [844, 293]]) for (const dpr of [1, 2, 3]) for (const [s, b, ms, strs, color] of cases) {
      const tag = `${w}×${h}@${dpr} ${b.e}`
      const { calls, layout, L } = frame(s, b, ms, { w, h, dpr })
      const [top, bottom] = borders(calls, color, L)
      expect(top, tag).toBeTruthy()
      expect(top[0], tag).toBe(L.laneX)
      const bandTop = top[1], bandBottom = bottom[1] + bottom[3]
      const inside = { y: L.laneTop + L.hudH, h: L.laneBottom - L.laneTop - L.hudH }
      // its foot on the window's inside bottom, under the Giant's bar (glow and gap included)
      expect(bandBottom, tag).toBe(L.laneBottom)
      expect(bandTop, tag).toBeGreaterThanOrEqual((layout.meter.y + layout.meter.h) * dpr)
      // no part of a fighter is covered: all of the band is under the line their feet stand on
      const feet = L.py + 2 * L.s
      expect(bandTop, `${tag} under the feet`).toBeGreaterThanOrEqual(feet)
      // the demo's 200 of 1080; at 320×568, where that would put its small lines under 9 CSS px, as short as they fit in
      if (w !== 320) {
        expect(Math.abs(bandBottom - bandTop - (200 * inside.h) / 1080), `${tag} unchanged`).toBeLessThanOrEqual(Math.max(2, dpr)) // a taller stats bar can leave the ground a CSS px short of it
        expect(bandTop, `${tag} under the platforms' stone`).toBeGreaterThanOrEqual(L.py + 8 * L.s)
      } else {
        expect(bandBottom - bandTop, tag).toBeGreaterThanOrEqual(2 * 0.9 * 9 * dpr)
        expect(bandBottom - bandTop, tag).toBeLessThanOrEqual(21.5 * dpr)
      }
      for (const str of strs) {
        const [l, r] = lineExtent(calls, str)
        const { y } = textAt(calls, str)!
        const { size } = styleOf(calls, str)!
        expect(l, `${str} ${tag}`).toBeGreaterThanOrEqual(L.laneX + L.pad)
        expect(r, `${str} ${tag}`).toBeLessThanOrEqual(L.laneX + L.laneW - L.pad)
        expect(y - size / 2, `${str} ${tag}`).toBeGreaterThanOrEqual(bandTop)
        expect(y + size / 2, `${str} ${tag}`).toBeLessThanOrEqual(bandBottom)
      }
    }
  })

  it('covers no fighter\'s body, name or HP over its whole run, from 280×300 to a desktop window: where the ground is too short it may reach the feet, never the labels', () => {
    const { st, k } = stageKill(7)
    const queue = [2, 3].map((id) => ({ ...knight, id, hpMult: 400, atkMult: 200 }))
    const SIZES = [[280, 300], [320, 340], [320, 397], [360, 560], [390, 673], [430, 760], [667, 300], [844, 293], [932, 360], [1280, 700]]
    for (const [s, b, a, color, name] of [[{ ...st, world: 'feature', featureTier: 1, soldier: knight, queue }, k, 300, '#ff3a2a', 'kill'], [{ ...giantSt, queue }, bossEv, 0, '#b46aff', 'boss']] as const) {
      for (const [w, h] of SIZES) for (const dpr of [1, 2, 3]) for (const ms of [a + 150, a + 800, a + 1450]) {
        const tag = `${name} ${w}×${h}@${dpr} ${ms}`
        const { calls, L } = frame(s, b, ms, { w, h, dpr, reduced: true })
        const [top] = borders(calls, color, L)
        if (!top) continue // swept out of the window
        const art = artDraws(calls, 'soldier-knight-3')
        expect(art.length, tag).toBe(3) // the front soldier and the two in the queue
        const bar = barRects(calls, '#4CFF7A')[0]
        expect(top[1], `${tag} under the HP bar`).toBeGreaterThan(bar[1] + bar[3])
        for (const line of ['Knight', '900 /']) expect(top[1], `${tag} under "${line}"`).toBeGreaterThan(lineBottom(calls, (x) => x.startsWith(line)))
        const room = L.laneBottom - (L.py + 2 * L.s)
        if (room >= 21.5 * dpr) for (const p of art) expect(top[1], `${tag} under the feet`).toBeGreaterThanOrEqual(p.y + p.h)
        else for (const p of art) expect(p.y + p.h - top[1], `${tag} the feet at most`).toBeLessThanOrEqual(5 * dpr)
      }
    }
  })

  it('says while it is on the ground, so the page can keep its line of text off it in landscape', () => {
    const { st, k } = stageKill(7)
    const sc = createScene(fakeCanvas(844, 293, [], { em: 0.6 }), { reducedMotion: false, lineRoom: 40 })
    const on = (s: object, b: any, ms: number) => { sc.render(s, b, b ? ms / beatMs(b) : 0); return sc.sweeping }
    expect([on(st, k, 200), on(st, k, 400), on(st, k, 1000), on(st, k, 1700)]).toEqual([false, true, true, true])
    expect(on(giantSt, bossEv, 800)).toBe(true)
    expect([on(giantSt, bossEv, 2000), on(st, null, 0)]).toEqual([false, false])
  })

  it('at 320×568 the two small lines never draw under 9 CSS px, and the band, sweep included, stays inside the battle window', () => {
    const cases: [string, object, any, string[], string, number][] = [
      ['stage 2', stageKill(2).st, stageKill(2).k, ['NEW STAGE', 'MORE TIER-2 MONSTERS'], '#ffd04a', 300],
      ['stage 7', stageKill(7).st, stageKill(7).k, STAGE7.slice(1), '#ff3a2a', 300],
      ['boss', giantSt, bossEv, BOSS_TEXTS.slice(1), '#b46aff', 0],
    ]
    for (const dpr of [1, 3]) for (const [name, s, b, lines, color, a] of cases) {
      const L = computeLayout(320 * dpr, 397 * dpr, dpr, 40)
      const inside = { x: L.laneX, y: L.laneTop + L.hudH, w: L.laneW, h: L.laneBottom - L.laneTop - L.hudH }
      for (const ms of [a + 60, a + 150, a + 299, a + 300, a + 800, a + 1300, a + 1450, a + 1550]) {
        const tag = `${name} @${dpr} ${ms} ms`
        const { calls } = frame(s, b, ms, { w: 320, h: 397, dpr })
        const bandAt = calls.findIndex(([k, x]) => k === 'fillRect' && x[2] === L.laneW && rectsIn(calls, color).some((r) => r[1] === x[1] && r[3] === x[3]))
        expect(bandAt, tag).toBeGreaterThan(0)
        // clipped to the window's inside before the band is drawn: the sweep never shows outside it
        const clip = calls.slice(0, bandAt).map(([k, x], i) => [k, x, i] as const).filter(([k]) => k === 'rect').at(-1)!
        expect(clip[1].map(Number), tag).toEqual([inside.x, inside.y, inside.w, inside.h])
        expect(calls.slice(clip[2], bandAt).some(([k]) => k === 'clip'), tag).toBe(true)
        const [top, bottom] = borders(calls, color, L)
        expect(top[1], tag).toBeGreaterThanOrEqual(inside.y)
        expect(bottom[1] + bottom[3], tag).toBeLessThanOrEqual(inside.y + inside.h)
        for (const str of lines) {
          if (!textAt(calls, str)) continue // swept wholly out of the window
          expect(styleOf(calls, str)!.size / dpr, `${str} ${tag}`).toBeGreaterThanOrEqual(9)
          const { y } = textAt(calls, str)!
          expect(y - styleOf(calls, str)!.size / 2, `${str} ${tag}`).toBeGreaterThanOrEqual(top[1])
          expect(y + styleOf(calls, str)!.size / 2, `${str} ${tag}`).toBeLessThanOrEqual(bottom[1] + bottom[3])
        }
        if (ms === a + 800) {
          // at the hold, beside the big word and inside the window's padding
          for (const str of lines) {
            const [l, r] = lineExtent(calls, str)
            expect(l, `${str} ${tag}`).toBeGreaterThan(lineExtent(calls, name === 'boss' ? 'BOSS' : `STAGE ${name.slice(6)}`)[1])
            expect(r, `${str} ${tag}`).toBeLessThanOrEqual(L.laneX + L.laneW - L.pad)
          }
        }
      }
    }
  })
})

describe('the soldier power-up (Part 3 Task 8, the demo\'s soldier)', () => {
  // A Heavy Armour I, ATK ×8 and HP ×6, in a tier 3 Feature Spin of two (Legion Strength ×1.20): 110 → 880 → 1,056 ATK,
  // 320 → 1,920 → 2,304 HP; the second soldier (×6, ×4) takes over when the first falls.
  const hero = (id: number, extra: object = {}) =>
    ({ id, type: 1, level: 1, hp: 2_304, atk: 1_056, hpMult: 600, atkMult: 800, strength: 120, revived: false, ...extra })
  const events = (strength = 120) => [
    { e: 'enterFeature', tier: 3 }, { e: 'legion', tier: 3, count: 2, strength },
    { e: 'summon', world: 'feature', soldier: hero(1, { strength, ...(strength === 100 ? { hp: 1_920, atk: 880 } : {}) }), queued: false },
    { e: 'summon', world: 'feature', soldier: hero(2, { hp: 1_536, atk: 792, hpMult: 400, atkMult: 600, strength }), queued: true },
    { e: 'monster', world: 'feature', stage: 1, tier: 1, config: 0, hp: 5_000, pay: 100, protected: false },
    { e: 'counter', dmg: 2_304, soldierHp: 0 }, { e: 'fall', soldier: 1 }, { e: 'takeover', soldier: 2 },
  ]
  const a = annotate(events())
  const played = playbackBeats(events())
  const EMP = played.findIndex((x: any) => x.e === 'empower')
  const full = played[EMP], short = a[7]
  const before = (beats: any[], i: number) => stateAt(beats, i - 1)
  const FULL_ST = before(played, EMP), SHORT_ST = before(a, 7)
  const texts = (calls: Call[]) => calls.filter(([k]) => k === 'fillText').map(([, x]) => String(x[0]))
  /** One render `ms` into beat `b` from state `st` at `w`×`h` CSS px and `dpr` (0.6 em a letter): its calls and layout. */
  function frame(st: object, b: any, ms: number, { w = 390, h = 673, dpr = 1, reduced = false } = {}) {
    const calls: Call[] = []
    ;(globalThis as any).devicePixelRatio = dpr
    try {
      const sc = createScene(fakeCanvas(w, h, calls, { em: 0.6 }), { reducedMotion: reduced, lineRoom: 40 })
      sc.render(st, b, ms / beatMs(b))
      return { calls, layout: sc.layout(), L: computeLayout(w * dpr, h * dpr, dpr, 40) }
    } finally { delete (globalThis as any).devicePixelRatio }
  }
  const drawn = (st: object, b: any, ms: number, o = {}) => texts(frame(st, b, ms, o).calls)
  const P = powerPlan(full)
  it('the full one draws every step at the timing document\'s length: the pops, the sparks, the flash; the soldier waits under the wheel', () => {
    const sparks = (ms: number) => rectsIn(frame(FULL_ST, full, ms).calls, '#ff8a2a').length
    const { arrive } = P.tokens[0]
    expect(sparks(arrive + 590)).toBeGreaterThanOrEqual(40)
    expect(sparks(arrive + 610)).toBeLessThan(40)
    const flash = (ms: number) => frame(FULL_ST, full, ms).calls.some(([k, x]) => k === '=fillStyle' && String(x[0]).startsWith('rgba(255, 138, 42'))
    expect([flash(arrive + 340), flash(arrive + 360)]).toEqual([true, false])
    // it stands at the queue's head through the wheel, with no labels (they would give the boost away), and stays there until the march
    const x = (ms: number) => artDraws(frame(FULL_ST, full, ms).calls, 'soldier-heavyArmour-1').map((d) => d.x)
    expect(x(100)).toEqual(x(6000))
    expect(drawn(FULL_ST, full, 3000).some((t) => /^ATK \d|\d \/ \d/.test(t))).toBe(false)
    // a token drops in at its full size as its 275 ms drop ends; READY's pop takes 450
    const size = (str: string, ms: number) => { let font = ''; for (const [k, v] of frame(FULL_ST, full, ms).calls) { if (k === '=font') font = String(v[0]); if (k === 'fillText' && v[0] === str) return fontPx(font) } return 0 }
    expect(size('ATK ×8', P.tokens[0].at + 60)).not.toBe(size('ATK ×8', P.tokens[0].at + 272))
    expect(size(S.readyForBattle, P.ready + 450)).toBe(size(S.readyForBattle, P.ready + 1400))
    expect(size(S.readyForBattle, P.ready + 120)).not.toBe(size(S.readyForBattle, P.ready + 450))
  })
  it('the opening legion: each rises from hellfire and waits on the left, the first at the head; the first marches off from the empower beat, the queue closing up', () => {
    const summons = played.flatMap((x: any, i: number) => (x.e === 'summon' ? [i] : []))
    expect(summons).toHaveLength(2)
    for (const i of summons) {
      const st = stateAt(played, i - 1), b = played[i]
      const fire = rectsIn(frame(st, b, 250).calls, '#ff7a1a')
      expect(fire.length, `summon ${i}`).toBeGreaterThanOrEqual(3)
      expect(drawn(st, b, 650).some((t) => /HP ×|ATK ×|\?/.test(t)), `summon ${i}`).toBe(false)
    }
    const at = (st: object, b: any, ms: number) => artDraws(frame(st, b, ms).calls, 'soldier-heavyArmour-1').map((d) => d.x).sort((p, q) => p - q)
    const waiting = at(FULL_ST, null, 0)
    expect(waiting).toHaveLength(2)
    expect(Math.max(...waiting)).toBeLessThan(L390.platforms[0] + 16)
    expect(at(FULL_ST, full, 100)).toEqual(waiting)
    const off = at(stateAt(played, EMP), null, 0)
    expect(off[1]).toBeGreaterThan(waiting[1]) // it is in the middle
    expect(off[0]).toBe(waiting[1]) // the next has moved up to the head of the queue
  })
  const TOKENS = ['ATK ×8', 'HP ×6', 'LEGION ×1.20']

  it('centres the enlarged boost in a spacious battle window', () => {
    const { calls, L } = frame(FULL_ST, full, P.tokens[1].at + 260, { w: 1530, h: 2400 })
    const token = textAt(calls, 'HP ×6')!
    expect(Math.abs(token.x - (L.laneX + L.laneW / 2))).toBeLessThan(L.laneW * 0.06)
    expect(token.y).toBeGreaterThan(L.laneTop + L.hudH + L.font * 2)
    const [x, y, width, height] = rectsIn(calls, '#08040d').at(-1)!
    expect(Math.abs(x + width / 2 - (L.laneX + L.laneW / 2))).toBeLessThan(1)
    expect(width).toBeLessThanOrEqual(L.laneW * 0.44)
    expect(Math.abs(y + height / 2 - (L.laneTop + L.hudH + L.laneBottom) / 2)).toBeLessThan(1)
    const ready = frame(FULL_ST, full, P.ready + 300, { w: 1530, h: 2400 })
    const banner = textAt(ready.calls, S.readyForBattle)!
    expect(Math.abs(banner.x - (L.laneX + L.laneW / 2))).toBeLessThan(1)
    expect(banner.y).toBeLessThan(L.laneTop + L.hudH + L.laneW * 0.1)
  })

  it('shows each multiplier on impact and keeps the final power totals through READY', () => {
    for (const [w, h] of [[320, 397], [390, 673], [844, 293]]) {
      const panel = (ms: number) => drawn(FULL_ST, full, ms, { w, h })
      expect(panel(P.tokens[0].at)).toContain('SOLDIER POWER-UP')
      expect(panel(P.tokens[0].at)).not.toContain('110 ×8')
      expect(panel(P.tokens[0].roll[1])).toEqual(expect.arrayContaining(['110 ×8', '880', '320']))
      expect(panel(P.tokens[1].roll[1])).toEqual(expect.arrayContaining(['320 ×6', '1,920']))
      expect(panel(P.ready + 500)).toEqual(expect.arrayContaining(['Both stats ×1.20', '1,056', '2,304']))
    }
  })

  it('the tokens "ATK ×8", "HP ×6" and "LEGION ×1.20" arrive in order, each flying into the soldier where it is drawn', () => {
    expect(P.tokens.map((k: any) => k.kind)).toEqual(['atk', 'hp', 'legion'])
    expect([S.atkMult(8), S.hpMult(6), S.legionToken(1.2)]).toEqual(TOKENS)
    // none during the wheel, nor before the first token
    for (const ms of [50, 1500, 5200, 6299]) expect(drawn(FULL_ST, full, ms).filter((x) => TOKENS.includes(x)), `${ms}`).toEqual([])
    P.tokens.forEach((tk: any, i: number) => {
      for (const ms of [tk.at + 20, tk.at + 150, tk.at + 350, tk.arrive - 15]) {
        const t = drawn(FULL_ST, full, ms)
        expect(t, `${TOKENS[i]} at ${ms}`).toContain(TOKENS[i])
        expect(t.filter((x) => TOKENS.includes(x) && x !== TOKENS[i]), `${ms}`).toEqual([])
      }
      expect(drawn(FULL_ST, full, tk.arrive + 5), `${TOKENS[i]} in`).not.toContain(TOKENS[i])
      // as it arrives it is over the soldier's body, where the soldier is drawn
      const { calls } = frame(FULL_ST, full, tk.arrive - 7)
      const body = artDraws(calls, 'soldier-heavyArmour-1').at(-1)!
      const at = textAt(calls, TOKENS[i])!
      expect(at.x, TOKENS[i]).toBeGreaterThan(body.x)
      expect(at.x, TOKENS[i]).toBeLessThan(body.x + body.w)
      expect(at.y, TOKENS[i]).toBeGreaterThan(body.y)
      expect(at.y, TOKENS[i]).toBeLessThan(body.y + body.h)
    })
  })

  it('the ATK number rolls from the base to the boosted value; the HP bar stays fixed', () => {
    const line = (atk: number) => `ATK ${atk}`
    const [atk, hp] = [P.tokens[0], P.tokens[1]]
    expect(drawn(FULL_ST, full, atk.arrive - 50)).toContain(line(110))
    expect(drawn(FULL_ST, full, atk.arrive - 50)).toContain(S.lordHp(320, 320))
    const mid = drawn(FULL_ST, full, atk.arrive + 300).find((x) => x.startsWith('ATK '))!
    const n = Number(mid.split('ATK ')[1])
    expect(n).toBeGreaterThan(110)
    expect(n).toBeLessThan(880)
    expect(drawn(FULL_ST, full, atk.roll[1] + 10)).toContain(line(880))
    expect(drawn(FULL_ST, full, hp.roll[1] + 10)).toContain(S.lordHp(1_920, 1_920))
    expect(drawn(FULL_ST, full, P.tokens[2].roll[1] + 10)).toEqual(expect.arrayContaining([line(1_056), S.lordHp(2_304, 2_304)]))
    const fill = (ms: number) => Math.max(...bars(frame(FULL_ST, full, ms).calls, '#4CFF7A'))
    const plain = fill(atk.roll[1] + 10)
    expect(plain).toBe(barW(1, 1, L390))
    expect(fill(hp.roll[1] + 10)).toBe(plain)
    expect(fill(P.tokens[2].roll[1] + 10)).toBe(plain)
  })

  it('"READY FOR BATTLE" shows, then the soldier walks to its place', () => {
    expect(S.readyForBattle).toBe('READY FOR BATTLE')
    expect(drawn(FULL_ST, full, P.ready - 20)).not.toContain(S.readyForBattle)
    for (const ms of [P.ready + 50, P.ready + 500, P.march[0] + 300, P.end - 5]) expect(drawn(FULL_ST, full, ms), `${ms}`).toContain(S.readyForBattle)
    const x = (ms: number) => artDraws(frame(FULL_ST, full, ms).calls, 'soldier-heavyArmour-1').at(-1)!.x
    const rest = artDraws(frame(apply(FULL_ST, full), null, 0).calls, 'soldier-heavyArmour-1').at(-1)!.x
    expect(x(P.march[0] - 10)).toBeLessThan(rest)
    expect(x(P.march[0] + 300)).toBeGreaterThan(x(P.march[0] - 10))
    expect(x(P.march[0] + 300)).toBeLessThan(rest)
    expect(x(P.end - 1)).toBe(rest)
  })

  it('with legion null there is no LEGION token, and the plain entry reveal is gone', () => {
    const b = playbackBeats(events(100))
    const f = b[EMP]
    expect(f.power.legion).toBeNull()
    const st = before(b, EMP)
    const p = powerPlan(f)
    for (let ms = 0; ms < p.end; ms += 125) {
      const t = drawn(st, f, ms)
      expect(t.some((x) => x.startsWith('LEGION')), `${ms}`).toBe(false)
      expect(t.some((x) => x.startsWith('Legion Strength') || x.startsWith('Lone Soldier')), `${ms}`).toBe(false)
    }
    expect(drawn(st, f, p.tokens[1].at + 200)).toContain('HP ×6')
    // with a legion: its token, never the old "Legion Strength ×1.20" popup beside the soldier
    for (let ms = 0; ms < P.end; ms += 125) expect(drawn(FULL_ST, full, ms).some((x) => x.startsWith('Legion Strength')), `${ms}`).toBe(false)
  })

  it('a takeover\'s short power-up: the three tokens together, a 600 ms roll and a 600 ms march from the queue, no READY', () => {
    const q = powerPlan(short)
    const t = drawn(SHORT_ST, short, q.tokens[0].at + 300)
    expect(t).toEqual(expect.arrayContaining(['ATK ×6', 'HP ×4', 'LEGION ×1.20']))
    for (let ms = 0; ms < q.end; ms += 100) {
      const all = drawn(SHORT_ST, short, ms)
      expect(all, `${ms}`).not.toContain(S.readyForBattle)
      expect(all.some((x) => x.startsWith('Legion Strength')), `${ms}`).toBe(false)
    }
    expect(drawn(SHORT_ST, short, q.roll?.[1] ?? q.tokens[0].roll[1] + 10)).toContain(S.soldierLine(1, 1, '792'))
    const x = (ms: number) => artDraws(frame(SHORT_ST, short, ms).calls, 'soldier-heavyArmour-1').at(-1)!.x
    const rest = artDraws(frame(apply(SHORT_ST, short), null, 0).calls, 'soldier-heavyArmour-1')[0].x
    expect(x(q.march[0] - 10)).toBeLessThan(rest)
    expect(x(q.end - 1)).toBe(rest)
    // un-annotated (or a revived soldier): today's walk and reveal
    expect(drawn(SHORT_ST, events()[7], 0.8 * beatMs(events()[7]))).toContain('Legion Strength ×1.20')
  })

  it('reduced motion: no flash over the window; the tokens, rolls, aura, sparks and march still play', () => {
    const W = '#ff8a2a'
    const flashes = (calls: Call[], L: any) => {
      let fill: unknown = null
      let n = 0
      for (const [k, x] of calls) {
        if (k === '=fillStyle') fill = x[0]
        if (k === 'fillRect' && String(fill).startsWith('rgba(255, 138, 42') && Number(x[2]) >= L.laneW && Number(x[3]) >= L.laneBottom - L.laneTop - L.hudH) n++
      }
      return n
    }
    const at = P.tokens[0].arrive + 30
    const lively = frame(FULL_ST, full, at)
    expect(flashes(lively.calls, lively.L)).toBeGreaterThan(0)
    const still = frame(FULL_ST, full, at, { reduced: true })
    expect(flashes(still.calls, still.L)).toBe(0)
    // the sparks (in the token's colour) and the rest still draw
    expect(rectsIn(still.calls, W).length).toBeGreaterThan(20)
    expect(texts(frame(FULL_ST, full, P.tokens[0].at + 150, { reduced: true }).calls)).toContain('ATK ×8')
    expect(texts(frame(FULL_ST, full, P.ready + 50, { reduced: true }).calls)).toContain(S.readyForBattle)
  })

  it('a LEGION token below ×1 is plain grey: it flies in and the numbers roll down, with no flash, sparks or aura of its own, full and short', () => {
    const GREY = '#a89fb8', PURPLE = '#b46aff'
    const weak = { strength: 87, hp: 1_670, atk: 766 }
    const list = (extra: object) => annotate([{ e: 'enterFeature', tier: 3 }, { e: 'legion', tier: 3, count: 2, strength: 87 },
      { e: 'summon', world: 'feature', soldier: hero(1, extra), queued: false }, { e: 'summon', world: 'feature', soldier: hero(2, extra), queued: true },
      { e: 'fall', soldier: 1 }, { e: 'takeover', soldier: 2 }])
    // [the full power-up, the short one]: its beats, and where it is in them
    const runs = (extra: object) => { const all = list(extra), p = playbackBeats(all); return [[p, p.findIndex((x: any) => x.e === 'empower')], [all, 5]] as [any[], number][] }
    const W = runs(weak), STRONG = runs({})
    const flashes = (calls: Call[]) => calls.filter(([k, x]) => k === '=fillStyle' && /^rgba\((255, 138, 42|95, 209, 106|180, 106, 255|255, 208, 74)/.test(String(x[0]))).map(([, x]) => String(x[0]).slice(5, 18))
    for (const i of [0, 1]) {
      const w = W[i], strong = STRONG[i]
      const plan = powerPlan(w[0][w[1]])
      const legion = plan.tokens[2], still = plan.enter - 5
      const at = ([beats, k]: [any[], number], ms: number) => frame(stateAt(beats, k - 1), beats[k], ms).calls
      // at rest in the sky: its word on a grey chip, dark ink, where the purple one stands
      const rest = at(w, legion.at + still)
      expect(texts(rest), `${i}`).toContain('LEGION ×0.87')
      expect(rectsIn(rest, GREY).length, `${i}`).toBe(1)
      expect(rectsIn(rest, PURPLE), `${i}`).toEqual([])
      expect(rectsIn(at(strong, legion.at + still), PURPLE).length, `${i}`).toBe(1)
      const chip = rectsIn(rest, GREY)[0]
      const word = textAt(rest, 'LEGION ×0.87')!
      expect(word.x > chip[0] && word.x < chip[0] + chip[2] && word.y > chip[1] && word.y < chip[1] + chip[3]).toBe(true)
      // as it lands: no flash in its colour, no sparks in its colour, no purple aura
      const land = at(w, legion.arrive + 100)
      expect(rectsIn(land, GREY), `${i}`).toEqual([])
      expect(rectsIn(land, PURPLE), `${i}`).toEqual([])
      expect(flashes(land), `${i}`).toEqual(i === 0 ? [] : flashes(land).filter((x) => x.startsWith('95, 209'))) // (the short one's HP lands with it)
      expect(rectsIn(at(strong, legion.arrive + 100), PURPLE).length, `${i}`).toBeGreaterThan(40)
      expect(flashes(at(strong, legion.arrive + 100)), `${i}`).toEqual(['180, 106, 255'])
      // its numbers end lower (the full one shows its ATK alone, beside the summary panel)
      const end = at(w, legion.roll[1] + 5)
      expect(texts(end), `${i}`).toEqual(expect.arrayContaining([i === 0 ? 'ATK 766' : S.soldierLine(1, 1, '766'), S.lordHp(1_670, 1_670)]))
      // the panel's line is grey too, where a boost's is light purple
      const line = (calls: Call[], str: string) => { let fill: unknown; for (const [k, x] of calls) { if (k === '=fillStyle') fill = x[0]; if (k === 'fillText' && x[0] === str) return fill } }
      if (i === 0) {
        expect(line(end, 'Both stats ×0.87')).toBe(GREY)
        expect(line(at(w, legion.at + still), 'STEP 3 · LEGION')).toBe(GREY)
        expect(line(at(strong, legion.roll[1] + 5), 'Both stats ×1.20')).toBe('#d5adff')
      }
    }
  })

  it('a resting token stands clear of the soldier\'s labels (right of them) at 320×568, 390×844 and 844×390', () => {
    for (const [w, h] of [[320, 397], [390, 673], [844, 293]]) for (const dpr of [1, 3]) for (const i of [0, 1, 2]) {
      const tag = `${w}×${h}@${dpr} ${TOKENS[i]}`
      const { calls } = frame(FULL_ST, full, P.tokens[i].at + 270, { w, h, dpr })
      const [l] = lineExtent(calls, TOKENS[i])
      const label = texts(calls).find((x) => /^ATK [0-9]/.test(x))!
      expect(l, tag).toBeGreaterThan(lineExtent(calls, label)[1])
    }
  })

  it('the tokens and READY stay inside the battle window at 320×568, 390×844 and 844×390: under the stats bar and the Giant\'s bar, never under 9 CSS px', () => {
    const giant = { ...SHORT_ST, boss: { hp: 26_090, maxHp: 26_090, counter: 600 } }
    const style = (calls: Call[], str: string) => {
      let font = ''
      for (const [k, x] of calls) { if (k === '=font') font = String(x[0]); if (k === 'fillText' && x[0] === str) return fontPx(font) }
      return 0
    }
    for (const [w, h] of [[320, 397], [390, 673], [844, 293]]) for (const dpr of [1, 3]) {
      const cases: [string, object, any, number, string[]][] = [
        ['full ATK', FULL_ST, full, P.tokens[0].at + 270, ['ATK ×8']],
        ['full LEGION', FULL_ST, full, P.tokens[2].at + 270, ['LEGION ×1.20']],
        ['READY', FULL_ST, full, P.ready + 500, [S.readyForBattle]],
        ['short', SHORT_ST, short, powerPlan(short).tokens[0].at + 545, ['ATK ×6', 'HP ×4', 'LEGION ×1.20']],
        ['short in the Boss fight', giant, short, powerPlan(short).tokens[0].at + 545, ['ATK ×6', 'HP ×4', 'LEGION ×1.20']],
      ]
      for (const [name, st, b, ms, strs] of cases) {
        const tag = `${w}×${h}@${dpr} ${name}`
        const { calls, layout, L } = frame(st, b, ms, { w, h, dpr })
        const top = (st as any).boss ? (layout.meter.y + layout.meter.h) * dpr : L.laneTop + L.hudH
        for (const str of strs) {
          const size = style(calls, str)
          expect(size / dpr, `${str} ${tag}`).toBeGreaterThanOrEqual(9)
          const [l, r] = lineExtent(calls, str)
          const { y } = textAt(calls, str)!
          expect(l, `${str} ${tag}`).toBeGreaterThanOrEqual(L.laneX)
          expect(r, `${str} ${tag}`).toBeLessThanOrEqual(L.laneX + L.laneW)
          expect(y - size / 2, `${str} ${tag}`).toBeGreaterThanOrEqual(top)
          expect(y + size / 2, `${str} ${tag}`).toBeLessThanOrEqual(L.laneBottom)
          // clear of the speed button in the window's corner
          if (layout.speed) {
            const sp = { x0: layout.speed.x * dpr, y1: (layout.speed.y + layout.speed.h) * dpr }
            expect(r <= sp.x0 || y - size / 2 >= sp.y1, `${str} ${tag} clear of the speed button`).toBe(true)
          }
        }
      }
    }
  })
})

describe('the fighters walk in and meet in the middle (Part 3 Task 9)', () => {
  const SIZES = [[320, 397], [390, 673], [844, 293]] as const
  const TYPES = ['infantry', 'heavyArmour', 'knight']
  const sol = (extra: object = {}) => ({ id: 1, type: 0, level: 1, hp: 300, atk: 60, maxHp: 300, initialHp: 300, hpMult: 100, atkMult: 100, ...extra })
  const mon = (extra: object = {}) => ({ tier: 1, config: 0, hp: 130, maxHp: 130, pay: 10_000, ...extra })
  const normal = (extra: object = {}) => ({ ...initialState(), soldier: sol(), ...extra })
  const feature = (extra: object = {}) => ({ ...initialState(), world: 'feature', featureTier: 3, legion: { count: 2, strength: 100 }, coffins: 0, soldier: sol(), ...extra })
  /** One render `ms` into beat `b` from state `st`: its calls, and the layout with the lane's centre (the middle platform's). */
  function frame(st: object, b: any, ms: number, [w, h]: readonly [number, number] = [390, 673], dpr = 1, reducedMotion = false) {
    const calls: Call[] = []
    ;(globalThis as any).devicePixelRatio = dpr
    try { createScene(fakeCanvas(w, h, calls, { em: 0.6 }), { reducedMotion, lineRoom: 40, now: () => 0 }).render(st, b, b ? ms / beatMs(b) : 0) } finally { delete (globalThis as any).devicePixelRatio }
    const L = computeLayout(w * dpr, h * dpr, dpr, 40)
    return { calls, L, centre: L.platforms[2] + 16 * L.s }
  }
  /** The last drawn box of a picture whose name starts with `kind`- (every picture is cropped to its art). */
  const art = (calls: Call[], kind: string) => {
    const names = Object.keys(readManifest()).filter((n) => n.startsWith(`${kind}-`))
    return names.flatMap((n) => artDraws(calls, n)).at(-1)
  }
  const each = (run: (size: readonly [number, number], dpr: number, tag: string) => void) => {
    for (const size of SIZES) for (const dpr of [1, 2, 3]) run(size, dpr, `${size.join('x')}@${dpr}`)
  }

  it('in a fight every soldier and monster stands 4 art px from the lane\'s centre, 8 apart, inside the lane, at every size', () => {
    const hit = { e: 'hit', dmg: 1, crit: false, monsterHp: 129 }
    each((size, dpr, tag) => {
      for (const type of [0, 1, 2]) for (const level of [1, 2, 3]) {
        const { calls, L, centre } = frame(normal({ soldier: sol({ type, level }), monster: mon() }), hit, 0, size, dpr)
        const s = artDraws(calls, `soldier-${TYPES[type]}-${level}`)[0], m = art(calls, 'monster')!
        expect(Math.abs(centre - 4 * L.s - (s.x + s.w)), `${tag} soldier ${type}-${level}`).toBeLessThanOrEqual(1)
        expect(Math.abs(m.x - (s.x + s.w) - 8 * L.s), `${tag} the gap`).toBeLessThanOrEqual(1)
      }
      for (const tier of [1, 2, 3, 4, 5]) for (const config of [0, 1, 2, 3, 4]) {
        const { calls, L, centre } = frame(normal({ monster: mon({ tier, config }) }), hit, 0, size, dpr)
        const m = artDraws(calls, `monster-${tier}-${config + 4}`)[0]
        expect(Math.abs(m.x - centre - 4 * L.s), `${tag} monster ${tier}-${config + 4}`).toBeLessThanOrEqual(1)
        expect(m.x + m.w, `${tag} monster ${tier}-${config + 4}`).toBeLessThanOrEqual(L.laneX + L.laneW)
      }
    })
  })

  it('the Armored Giant\'s front edge keeps the same gap, so it fills the right half', () => {
    each((size, dpr, tag) => {
      for (const tier of [1, 2, 3]) {
        const { calls, L, centre } = frame(feature({ featureTier: tier, boss: { hp: 900, maxHp: 900, counter: 5 } }), null, 0, size, dpr)
        const g = art(calls, 'boss')!, s = art(calls, 'soldier')!
        expect(Math.abs(g.x - centre - 4 * L.s), `${tag} tier ${tier}`).toBeLessThanOrEqual(1)
        expect(Math.abs(g.x - (s.x + s.w) - 8 * L.s), `${tag} tier ${tier}`).toBeLessThanOrEqual(1)
        expect(g.x + g.w, `${tag} tier ${tier}`).toBeLessThanOrEqual(L.laneX + L.laneW)
        // At least 1.8 fighter heights tall. 320×568 is exempt and pinned to its own band, 1.40–1.49 (as tools/legion-test.mjs
        // has it): at DPR 3 1.8 needs about 259 device px and there are only 208 between its bar and the ground.
        const [least, most] = size[0] === 320 ? [1.4, 1.49] : [1.8, 2.61]
        expect(g.h / (24 * L.s), `${tag} tier ${tier}`).toBeGreaterThanOrEqual(least)
        expect(g.h / (24 * L.s), `${tag} tier ${tier}`).toBeLessThanOrEqual(most)
      }
    })
  })

  it('a monster rises on the rightmost platform, then walks to the middle with its labels', () => {
    const b = { e: 'monster', world: 'normal', stage: 1, tier: 1, config: 0, hp: 130, pay: 10_000, protected: false }
    const w = walkOf(b)!
    const line = S.monsterLine(1, 0, 10_000)
    for (const reduced of [false, true]) each((size, dpr, tag) => {
      const at = (ms: number) => frame(normal(), b, ms, size, dpr, reduced)
      const x = (ms: number) => { const m = art(at(ms).calls, 'monster')!; return m.x + m.w / 2 }
      const { L } = at(0)
      const rest = art(frame(apply(normal(), b), null, 0, size, dpr).calls, 'monster')!
      const start = Math.min(L.platforms[4] + 16 * L.s, L.laneX + L.laneW - rest.w / 2) // (kept inside the lane)
      for (const ms of [330, w.from]) expect(Math.abs(x(ms) - start), `${tag} ${ms}`).toBeLessThanOrEqual(1)
      expect(x(w.to), tag).toBe(rest.x + rest.w / 2)
      // on its way, steadily
      const way = [0.25, 0.5, 0.75].map((k) => x(w.from + k * (w.to - w.from)))
      expect(way[0], tag).toBeLessThan(start)
      expect(way[1], tag).toBeLessThan(way[0])
      expect(way[2], tag).toBeLessThan(way[1])
      expect(way[2], tag).toBeGreaterThan(rest.x + rest.w / 2)
      // the HP bar over its head all the way
      for (const k of [0, 0.25, 0.5, 0.75, 1]) {
        const { calls } = at(w.from + k * (w.to - w.from))
        const m = art(calls, 'monster')!, [bx, , bw] = barRects(calls, '#C07BFF')[0]
        expect(texts(calls), tag).toContain(line)
        expect(Math.abs(bx + bw / 2 - (m.x + m.w / 2)), `${tag} ${k}`).toBeLessThanOrEqual(8 * L.s)
      }
    })
  })
  const texts = (calls: Call[]) => calls.filter(([k]) => k === 'fillText').map(([, a]) => String(a[0]))

  it('the opening soldier lands on the leftmost platform, then walks to the middle with its labels', () => {
    const b = { e: 'summon', world: 'normal', queued: false, soldier: sol({ level: 1 }), from: [0, 1, 2] }
    const T = summonTimes(b)!, w = walkOf(b)!
    each((size, dpr, tag) => {
      const x = (ms: number) => { const s = art(frame(initialState(), b, ms, size, dpr, true).calls, 'soldier')!; return s.x + s.w / 2 }
      const { L, centre } = frame(initialState(), b, 0, size, dpr)
      const start = L.platforms[0] + 16 * L.s
      for (const ms of [T.land, w.from]) expect(Math.abs(x(ms) - start), `${tag} ${ms}`).toBeLessThanOrEqual(1)
      expect(x((w.from + w.to) / 2), tag).toBeGreaterThan(start + 8 * L.s)
      const end = art(frame(initialState(), b, w.to, size, dpr, true).calls, 'soldier')!
      expect(Math.abs(end.x + end.w - centre + 4 * L.s), tag).toBeLessThanOrEqual(1)
      const { calls } = frame(initialState(), b, (w.from + w.to) / 2, size, dpr, true)
      const s = art(calls, 'soldier')!, [bx, , bw] = barRects(calls, '#4CFF7A')[0]
      expect(Math.abs(bx + bw / 2 - (s.x + s.w / 2)), tag).toBeLessThanOrEqual(L.s)
    })
  })

  it('no jump from any beat that brings a fighter to the front to the next: its last frame is where it then stands', () => {
    const queue = [sol({ id: 2, type: 2, level: 3, revived: true }), sol({ id: 3 })]
    const events = annotate([{ e: 'enterFeature', tier: 3 }, { e: 'legion', tier: 3, count: 2, strength: 120 },
      { e: 'summon', world: 'feature', soldier: sol({ strength: 120, hpMult: 600, atkMult: 800, revived: false }), queued: false },
      { e: 'summon', world: 'feature', soldier: sol({ id: 2, strength: 120, hpMult: 600, atkMult: 800, revived: false }), queued: true },
      { e: 'fall', soldier: 1 }, { e: 'takeover', soldier: 2 }])
    const played = playbackBeats(events), emp = played.findIndex((x: any) => x.e === 'empower')
    const cases: [string, object, any, string][] = [
      ['the opening summon', initialState(), { e: 'summon', world: 'normal', queued: false, soldier: sol({ type: 1, level: 3 }), from: [0, 1, 2, 3, 4, 5, 6, 7, 8] }, 'soldier'],
      ['a V6.1 feature summon', { ...initialState(), world: 'feature', featureTier: 1 }, { e: 'summon', world: 'feature', queued: false, soldier: sol({ type: 2 }) }, 'soldier'],
      ['an un-annotated legion summon', feature({ soldier: null, coffins: 2 }), { e: 'summon', world: 'feature', queued: false, soldier: sol({ type: 2 }) }, 'soldier'],
      ['the full power-up', stateAt(played, emp - 1), played[emp], 'soldier'],
      ['the short power-up', stateAt(events, 4), events[5], 'soldier'],
      ['a plain takeover', feature({ soldier: null, queue, monster: mon() }), { e: 'takeover', soldier: 2 }, 'soldier'],
      ['the monster', normal(), { e: 'monster', world: 'normal', stage: 1, tier: 4, config: 3, hp: 5, pay: 100, protected: false }, 'monster'],
      ['the Giant', feature(), { e: 'boss', tier: 3, hp: 900, counter: 5 }, 'boss'],
      ['a hit', normal({ monster: mon() }), { e: 'hit', dmg: 1, crit: false, monsterHp: 129 }, 'soldier'],
      ['a counter', normal({ monster: mon() }), { e: 'counter', dmg: 1, soldierHp: 299 }, 'monster'],
      ['a kill', normal({ monster: mon({ hp: 0, struck: { dmg: 9, crit: false, from: 9 } }) }), { e: 'kill', pay: 1, total: 1, streak: 1, mult: 100 }, 'soldier'],
    ]
    for (const [name, st, b, kind] of cases) for (const size of SIZES) {
      const last = art(frame(st, b, beatMs(b), size, 1, true).calls, kind)!
      const next = frame(apply(st, b), null, 0, size)
      // (a takeover's queue has closed up behind it: the front soldier is drawn after the queue)
      expect([last.x, last.y, last.w], `${name} ${size}`).toEqual([art(next.calls, kind)!.x, art(next.calls, kind)!.y, art(next.calls, kind)!.w])
    }
  })

  it('a takeover walks from the queue to the middle; a Revival rises in the middle; the queue stays on the left', () => {
    const st = feature({ soldier: null, queue: [sol({ id: 2, revived: true })], monster: mon() })
    const b = { e: 'takeover', soldier: 2 }
    const x = (ms: number) => { const s = art(frame(st, b, ms).calls, 'soldier')!; return s.x + s.w }
    const { L, centre } = frame(st, b, 0)
    expect(x(0)).toBeLessThan(L.platforms[0] + 24 * L.s)
    expect(x(400)).toBeGreaterThan(x(0))
    expect(x(walkOf(b)!.to)).toBe(centre - 4 * L.s)
    const revive = { e: 'revive', soldier: sol({ id: 1, revived: true }) }
    const up = art(frame(feature({ soldier: null }), revive, 0.5 * beatMs(revive)).calls, 'soldier')!
    expect(up.x + up.w).toBe(centre - 4 * L.s)
    const waiting = frame(feature({ queue: [sol({ id: 2, type: 2 })] }), null, 0)
    expect(artDraws(waiting.calls, 'soldier-knight-1')[0].x).toBeLessThan(L.platforms[0])
  })

  it('a strike and a counter lunge only over the gap between the two: 8 art px at contact', () => {
    for (const type of [0, 1, 2]) for (const reach of [16, 72]) expect(strikeMotion(120, type, reach, 1)).toEqual({ dx: reach, rot: 0 })
    each((size, dpr, tag) => {
      const st = normal({ monster: mon() }), boss = feature({ boss: { hp: 900, maxHp: 900, counter: 5 } })
      const lunge = (s0: object, b: any, ms: number, kind: string) => {
        const { calls, L } = frame(s0, b, ms, size, dpr, true)
        return (art(calls, kind)!.x - art(frame(s0, null, 0, size, dpr, true).calls, kind)!.x) / L.s
      }
      expect(lunge(st, { e: 'hit', dmg: 1, crit: false, monsterHp: 129 }, 120, 'soldier'), tag).toBeCloseTo(8, 0)
      expect(lunge(st, { e: 'counter', dmg: 1, soldierHp: 299 }, 120, 'monster'), tag).toBeCloseTo(-8, 0)
      expect(lunge(boss, { e: 'bossHit', dmg: 1, crit: false, bossHp: 899 }, 120, 'soldier'), tag).toBeCloseTo(8, 0)
      expect(lunge(boss, { e: 'bossCounter', dmg: 1, soldierHp: 299 }, 120, 'boss'), tag).toBeCloseTo(-8, 0)
    })
  })

  it('the walk bobs with its footfalls, the same on a replay, under reduced motion too', () => {
    const b = { e: 'monster', world: 'normal', stage: 1, tier: 1, config: 0, hp: 130, pay: 10_000, protected: false }
    const w = walkOf(b)!
    for (const reduced of [false, true]) {
      const y = (ms: number) => art(frame(normal(), b, ms, [390, 673], 1, reduced).calls, 'monster')!.y
      const ground = y(w.to)
      for (const ms of w.steps) {
        expect(y(ms + 20), `${ms}`).toBe(ground) // the foot is down
        expect(y(ms - 30), `${ms}`).toBeLessThan(ground)
        expect(ground - y(ms - 30), `${ms}`).toBeLessThanOrEqual(2 * L390.s)
        expect(y(ms - 30), `${ms}`).toBe(y(ms - 30))
      }
    }
  })

  it('the fighters\' labels never overlap each other, enter the stats bar or leave the window, at rest, in a lunge and on every walk', () => {
    const big = sol({ type: 1, level: 3, atk: 12_960, hp: 12_345, maxHp: 12_345, initialHp: 12_345 })
    const beast = { tier: 5, config: 3, hp: 99_999, maxHp: 99_999, pay: 123_400 }
    const st = normal({ soldier: big, monster: beast })
    const rise = { e: 'monster', world: 'normal', stage: 1, ...beast, protected: false }
    const take = { e: 'takeover', soldier: 1 }
    const cases: [string, any, any, number[]][] = [
      ['rest', st, null, [0]],
      ['hit', st, { e: 'hit', dmg: 1, crit: false, monsterHp: 99_998 }, [30, 120, 200]],
      ['counter', st, { e: 'counter', dmg: 1, soldierHp: 12_344 }, [40, 120, 200]],
      ['monster', normal({ soldier: big }), rise, [450, 550, 675, 800, 925, 1050]],
      ['takeover', feature({ soldier: null, monster: beast, queue: [{ ...big, revived: true }] }), take, [850, 1000]],
    ]
    // the walks with a timeline of their own: the opening summon's, and a power-up's march, full and short
    const open = { e: 'summon', world: 'normal', soldier: big, queued: false, from: [0, 1, 2] }
    const boosted = (id: number) => ({ ...big, id, hpMult: 600, atkMult: 800, strength: 120, revived: false })
    const run = annotate([{ e: 'enterFeature', tier: 3 }, { e: 'legion', tier: 3, count: 2, strength: 120 },
      { e: 'summon', world: 'feature', soldier: boosted(1), queued: false }, { e: 'summon', world: 'feature', soldier: boosted(2), queued: true },
      { ...rise, world: 'feature' }, { e: 'fall', soldier: 1 }, { e: 'takeover', soldier: 2 }])
    const ran = playbackBeats(run), emp = ran.findIndex((x: any) => x.e === 'empower')
    for (const [name, state, b] of [['opening summon', normal({ soldier: null }), open], ['full march', stateAt(ran, emp - 1), ran[emp]], ['short march', stateAt(run, 5), run[6]]] as const) {
      const w = walkOf(b)!
      cases.push([name, state, b, [w.from + 1, (w.from + w.to) / 2, w.to - 1]])
    }
    expect(powerPlan(ran[emp])!.full && !powerPlan(run[6])!.full).toBe(true)
    each((size, dpr, tag) => {
      for (const [name, state, b, times] of cases) for (const ms of times) {
        const at = `${tag} ${name} ${ms}`
        const { calls, L } = frame(state, b, ms, size, dpr, true)
        // each side's rows: the type line, the number and the bar's track
        const side = (line: string, number: (x: string) => boolean, color: string) => {
          const [bx, by, , bh] = barRects(calls, color)[0]
          const [tx, , tw] = rectsIn(calls, '#2a1830').find(([x, y]) => x === bx && y === by)!
          return { rows: [lineExtent(calls, (x) => x.startsWith(line)), lineExtent(calls, number), [tx, tx + tw]], bottom: by + bh,
            top: Math.min(...calls.filter(([k, a]) => k === 'fillText' && String(a[0]).startsWith(line)).map(([, a]) => Number(a[2]))) }
        }
        const s = side('Heavy Armour', (x) => /^12,?34\d ?\//.test(x), '#4CFF7A')
        const m = state.monster || b?.e === 'monster' ? side('Death Knight', (x) => /^99,?99\d ?\//.test(x), '#C07BFF') : null // (none at an opening)
        if (m) expect(Math.max(...s.rows.map((r) => r[1])), at).toBeLessThanOrEqual(Math.min(...m.rows.map((r) => r[0])))
        for (const [l, r] of [...s.rows, ...(m?.rows ?? [])]) {
          expect(l, at).toBeGreaterThanOrEqual(L.laneX)
          expect(r, at).toBeLessThanOrEqual(L.laneX + L.laneW)
        }
        for (const one of m ? [s, m] : [s]) expect(one.top, at).toBeGreaterThan(L.laneTop + L.hudH)
        // and the type lines never draw under 9 CSS px
        for (const line of ['Heavy Armour', ...(m ? ['Death Knight'] : [])]) expect(typePx(calls, line) / dpr, `${at} ${line}`).toBeGreaterThanOrEqual(9)
      }
      const giant = frame(feature({ soldier: big, boss: { hp: 900, maxHp: 900, counter: 5 } }), null, 0, size, dpr, true)
      expect(typePx(giant.calls, 'Heavy Armour') / dpr, `${tag} beside the Giant`).toBeGreaterThanOrEqual(9)
    })
  })
  /** The font size (device px) of the first line drawn that starts with `line`. */
  const typePx = (calls: Call[], line: string) => {
    let font: unknown
    for (const [k, a] of calls) {
      if (k === '=font') font = a[0]
      else if (k === 'fillText' && String(a[0]).startsWith(line)) return fontPx(font)
    }
    throw new Error(`${line} not drawn`)
  }

  it('a chest beat keeps off the soldier: the chest, and its popups clear of the soldier\'s labels', () => {
    const beats: [any, string[]][] = [
      [{ e: 'heal', amount: 12_000, soldierHp: 300, dropped: true }, ['+12000']],
      [{ e: 'gold', mult: 1_000, extra: 1_234_000, total: 2_000_000, dropped: true }, []],
      [{ e: 'featureChest', world: 'normal', dropped: true }, [S.featureChest]],
    ]
    each((size, dpr, tag) => {
      for (const [b, strs] of beats) for (const t of [0.55, 0.75]) {
        const { calls, L, centre } = frame(normal(), b, t * BEAT_MS[b.e], size, dpr, true)
        const s = art(calls, 'soldier')!
        expect(art(calls, 'chest')!.x, `${tag} ${b.e}`).toBeGreaterThanOrEqual(s.x + s.w)
        for (const str of strs) {
          const [l, right] = lineExtent(calls, str)
          if (right - l < L.laneX + L.laneW - centre - 2 * L.pad) expect(l, `${tag} ${str}`).toBeGreaterThanOrEqual(centre)
          expect(right, `${tag} ${str}`).toBeLessThanOrEqual(L.laneX + L.laneW)
        }
      }
    })
  })

  it('a takeover\'s power-up in an older round (each soldier its own boost): the "?" of the soldier next in the queue stays off its HP number and bar', () => {
    const hero = (id: number, hpMult = id === 1 ? 600 : 400) => sol({ id, type: 2, level: 2, hp: 2_304, atk: 1_056, hpMult, atkMult: 800, strength: 120, revived: false })
    const a = annotate([{ e: 'enterFeature', tier: 3 }, { e: 'legion', tier: 3, count: 3, strength: 120 },
      ...[1, 2, 3].map((id) => ({ e: 'summon', world: 'feature', soldier: hero(id), queued: id > 1 })), { e: 'fall', soldier: 1 }, { e: 'takeover', soldier: 2 }])
    const plan = powerPlan(a[6])
    each((size, dpr, tag) => {
      for (const ms of [plan.tokens[0].at + 300, plan.march[0] - 10, plan.march[0] + 200]) {
        const { calls } = frame(stateAt(a, 5), a[6], ms, size, dpr, true)
        let font: unknown
        const boxes = (hit: (x: string) => boolean) => calls.flatMap(([k, x]) => {
          if (k === '=font') font = x[0]
          if (k !== 'fillText' || !hit(String(x[0]))) return []
          const px = fontPx(font), hw = String(x[0]).length * 0.3 * px
          return [[Number(x[1]) - hw, Number(x[2]) - px / 2, Number(x[1]) + hw, Number(x[2]) + px / 2]]
        })
        const marks = boxes((x) => x === S.boostHidden)
        expect(marks.length, tag).toBeGreaterThan(0)
        // with the shared power-up there is nothing to hide: no "?"
        if (size === SIZES[0] && dpr === 1) {
          const all = annotate(a.map((x: any) => (x.e === 'summon' ? { ...x, soldier: hero(x.soldier.id, 600) } : x)))
          const now = frame(stateAt(all, 5), all[6], ms, size, dpr, true).calls
          expect(now.some(([k, x]) => k === 'fillText' && x[0] === S.boostHidden), `${ms}`).toBe(false)
        }
        for (const m of marks) for (const b of [...boxes((x) => /^[\d,]+ ?\//.test(x)), ...barRects(calls, '#4CFF7A').map(([x, y, w, h]) => [x, y, x + w, y + h])]) {
          expect(m[0] < b[2] && b[0] < m[2] && m[1] < b[3] && b[1] < m[3], `${tag} ${ms}: ${m} on ${b}`).toBe(false)
        }
      }
    })
  })

  it('a kill\'s popup stands over the monster in the middle, clear of the soldier\'s labels, and the next monster rises on the right', () => {
    const st = normal({ monster: mon({ hp: 0, struck: { dmg: 9, crit: false, from: 9 } }) })
    const kill = { e: 'kill', pay: 1_000, total: 1_000, streak: 1, mult: 100, ahead: { chests: [], stage: null } }
    for (const size of SIZES) {
      const { calls, L, centre } = frame(st, kill, 700, size)
      const v = textAt(calls, S.reward(mult(1_000)))!
      const m = art(frame(st, kill, 0, size, 1, true).calls, 'monster')!
      expect(Math.abs(v.x - (m.x + m.w / 2)), `${size}`).toBeLessThanOrEqual(12 * L.s) // (as it was struck: knocked back; right enough to clear the labels)
      expect(lineExtent(calls, S.reward(mult(1_000)))[0], `${size}`).toBeGreaterThanOrEqual(centre)
      expect(v.x, `${size}`).toBeLessThan(L.platforms[4])
    }
  })
})
