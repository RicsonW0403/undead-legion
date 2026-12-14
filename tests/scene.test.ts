// The scene under Node: a fake canvas whose 2D context records calls, so render() runs without a browser. The fake
// drawImage throws on a source that is not an object, as a real canvas does.
import { beforeAll, describe, expect, it } from 'vitest'
import { PAY_UNIT, PPM, RULES, seededDraw } from '../server/legion-rules.ts'
import { playRound, type RoundEvent } from '../server/engine.ts'
// @ts-expect-error plain JS module without types
import { apply, initialState } from '../src/playback.js'
// @ts-expect-error plain JS module without types
import { bannerBand, beatFx, computeLayout, createScene, leverFx, leverHit } from '../src/scene.js'
// @ts-expect-error plain JS module without types
import { drawSprite } from '../src/sprites.js'
// @ts-expect-error plain JS module without types
import { S } from '../src/strings.js'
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

describe('V7.2 copy', () => {
  it('gives the spec copy for its example values', () => {
    expect(S.loneSoldier(163)).toBe('Lone Soldier ×1.63')
    expect(S.legionStrength(87)).toBe('Legion Strength ×0.87')
    expect(S.notReached(12, 35)).toBe('The Lord was not reached · 12 / 35 kills')
    expect(S.lordSurvives(3_210, 26_090)).toBe('Undead Lord survives · 3,210 / 26,090 HP')
    expect(S.lordFalls).toBe('Undead Lord falls!')
    expect(S.clearPrize(1_101 * PAY_UNIT, 200)).toBe("Clear Prize 1,101× · Lord's Treasure ×2")
    expect(S.clearPrize(217 * PAY_UNIT, 150)).toBe("Clear Prize 217× · Lord's Treasure ×1.5")
    expect(S.revival).toBe('👻 Revival')
    expect(S.warHorn).toBe('📯 War Horn')
    expect(S.reinforcement).toBe('Reinforcement!')
    expect(S.lordHp(24_829, 26_090)).toBe('24,829 / 26,090')
    expect(S.critTimes(3)).toBe('CRIT ×3')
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
  })

  it('a revived soldier taking over has no entry reveal: no boosts, no Legion Strength', () => {
    const [, state, beat] = cases[6] as [string, any, any]
    const revived = { ...state, queue: state.queue.map((q: any) => (q.id === beat.soldier ? { ...q, revived: true } : q)) }
    expect(everywhere(state, beat, 0.8, 'HP ×4')).toBe(true) // (the same takeover, not revived, reveals it)
    expect(nowhere(revived, beat, 0.8, 'HP ×4')).toBe(true)
    expect(nowhere(revived, beat, 0.8, 'Legion Strength ×0.87')).toBe(true)
  })

  it('a V6.1 Feature Spin (no legion) shows its boosts at the summon and no "?"', () => {
    const old = { ...feature, soldier: sol(1, { strength: undefined }), queue: [sol(2)] }
    expect(everywhere(old, { e: 'summon', world: 'feature', soldier: sol(3), queued: true }, 0.9, 'HP ×4')).toBe(true)
    expect(nowhere(old, null, 0, '?')).toBe(true)
    expect(nowhere(old, { e: 'takeover', soldier: 2 }, 0.8, 'HP ×4')).toBe(true)
  })

  it('the Undead Lord: its name and HP as numbers, never a percentage; lunges, CRIT ×3', () => {
    expect(everywhere(lord, null, 0, 'Undead Lord')).toBe(true)
    expect(everywhere(lord, null, 0, '24,829 / 26,090')).toBe(true)
    expect(drawn(lord, null, 0).every((x) => !x.some((s) => s.includes('%')))).toBe(true)
    expect(everywhere(cases[7][1], cases[7][2], 1, '26,090 / 26,090')).toBe(true)
    expect(everywhere(lord, cases[9][2], 0.5, 'CRIT ×3')).toBe(true)
    expect(everywhere(lord, cases[9][2], 0.5, '−360')).toBe(true)
    expect(everywhere(lord, cases[9][2], 0.5, '24,469 / 26,090')).toBe(true)
    expect(nowhere(lord, cases[8][2], 0.5, 'CRIT ×3')).toBe(true)
    // the felling blow's damage is shown as is, the HP at 0
    expect(everywhere(cases[10][1], cases[10][2], 0.5, '−360')).toBe(true)
    expect(everywhere(cases[10][1], cases[10][2], 0.5, '0 / 26,090')).toBe(true)
    expect(everywhere(lord, cases[11][2], 0.5, '−600')).toBe(true)
  })

  it('the banners: War Horn, Revival, the Lord falling, the Clear Prize, and the failures before exitFeature', () => {
    expect(everywhere(lord, cases[12][2], 0.5, '📯 War Horn')).toBe(true)
    expect(everywhere(cases[13][1], cases[13][2], 0.5, '👻 Revival')).toBe(true)
    expect(everywhere(cases[14][1], cases[14][2], 0.2, 'Undead Lord falls!')).toBe(true)
    expect(everywhere(cases[14][1], cases[14][2], 0.7, "Clear Prize 1,101× · Lord's Treasure ×2")).toBe(true)
    expect(everywhere(cases[15][1], cases[15][2], 0.3, 'Undead Lord survives · 3,210 / 26,090 HP')).toBe(true)
    expect(everywhere(cases[16][1], cases[16][2], 0.3, 'The Lord was not reached · 12 / 35 kills')).toBe(true)
    // a V6.1 exitFeature has no `cleared`: no failure banner
    const v61 = { e: 'exitFeature' }
    expect(drawn(fighting, v61, 0.3).every((x) => !x.some((s) => s.startsWith('The Lord') || s.startsWith('Undead Lord survives')))).toBe(true)
  })

  it('the failure banner stays up through its whole beat, and the Legion Strength banner through most of the legion beat', () => {
    for (const t of [0.1, 0.5, 0.9]) {
      expect(everywhere(cases[15][1], cases[15][2], t, 'Undead Lord survives · 3,210 / 26,090 HP'), `survives at ${t}`).toBe(true)
      expect(everywhere(cases[16][1], cases[16][2], t, 'The Lord was not reached · 12 / 35 kills'), `not reached at ${t}`).toBe(true)
    }
    for (const t of [0.3, 0.9]) expect(everywhere(feature, cases[0][2], t, 'Legion Strength ×0.87'), `legion at ${t}`).toBe(true)
  })

  it('a round capped at bossFall ends with the Lord fallen, not standing', () => {
    const end = apply(cases[14][1], cases[14][2])
    expect(end.boss).not.toBe(null)
    const beat = { e: 'end', total: 2_300 * PAY_UNIT, normal: 0, feature: 2_300 * PAY_UNIT, capped: true, spent: PAY_UNIT }
    expect(nowhere(end, beat, 1, 'Undead Lord')).toBe(true)
    expect(everywhere(end, beat, 1, 'MAX WIN 2,300.00×')).toBe(true)
  })

  it('beatFx: hits on the Lord flash it, its counter flashes the soldier, a crit shakes; reduced motion none', () => {
    const peak = (b: any, k: 'shake' | 'flashSoldier' | 'flashMonster', reduced = false) =>
      Math.max(...Array.from({ length: 41 }, (_, i) => beatFx(b, i / 40, reduced)[k]))
    expect(peak(cases[8][2], 'flashMonster')).toBeGreaterThan(0)
    expect(peak(cases[9][2], 'shake')).toBeGreaterThan(0)
    expect(peak(cases[8][2], 'shake')).toBe(0)
    expect(peak(cases[11][2], 'flashSoldier')).toBeGreaterThan(0)
    for (const [, , b] of cases) for (const k of ['shake', 'flashSoldier', 'flashMonster'] as const) expect(peak(b, k, true)).toBe(0)
  })
})

describe('the cabinet and the battle window', () => {
  // The phone sizes' scenes (CSS px at dpr 1: the page minus its bars), and the reel and lane scales they had before
  // the cabinet: its symbols are never smaller.
  const SIZES = [
    { name: '320x568', w: 320, h: 397, s: 2, rs: 3 },
    { name: '390x844', w: 390, h: 673, s: 2, rs: 5 },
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
    expect(computeLayout(390, 673, 1, 40).crestS).toBe(5) // room enough: the full crest
    expect(computeLayout(844, 293, 1, 40).crestS).toBe(4)
  })

  it('320x568: where Skip would stand in the corner the Lord stands; the wall right of the cabinet holds a 44 px Skip, off the lever and the symbols', () => {
    const sc = createScene(fakeCanvas(320, 397), { reducedMotion: false, lineRoom: 40 })
    sc.render(initialState())
    const lay = sc.layout()
    const corner = { x: 320 - 10 - 76, y: 397 - 10 - 40, w: 76, h: 40 } // style.css .skip-btn
    expect(overlap(corner, lay.lord)).toBe(true)
    expect(lay.side.w).toBeGreaterThanOrEqual(44 + 6)
    expect(lay.side.h).toBeGreaterThanOrEqual(44 + 4)
    for (const k of ['lever', 'symbols', 'window', 'lord'] as const) expect(overlap(lay.side, lay[k]), k).toBe(false)
    expect(lay.side.x + lay.side.w).toBeLessThanOrEqual(320)
    // at 390x844 and 844x390 the corner is clear of the Lord
    for (const [w, h] of [[390, 673], [844, 293]]) {
      const sc2 = createScene(fakeCanvas(w, h), { reducedMotion: false, lineRoom: 40 })
      sc2.render(initialState())
      const l2 = sc2.layout()
      expect(overlap({ x: w - 10 - 76, y: h - 10 - 40, w: 76, h: 40 }, l2.lord), `${w}x${h}`).toBe(false)
    }
  })

  it('390x844: the Total banner sits in the sky, clear of the fighters\' HP labels', () => {
    const calls: Call[] = []
    const sc = createScene(fakeCanvas(390, 673, calls), { reducedMotion: false, lineRoom: 40 })
    const st = { ...initialState(), soldier: { id: 1, type: 0, level: 1, hp: 180, atk: 60, hpMult: 100, atkMult: 100 },
      monster: { tier: 2, hp: 530, maxHp: 530, pay: 101 }, total: 4600 }
    sc.render(st, { e: 'end', total: 4600, spent: 10_000 }, 0.5)
    const L = computeLayout(390, 673, 1, 40)
    const { cy, h } = bannerBand(L, 1.8)
    const texts = calls.filter(([k]) => k === 'fillText').map(([, a]) => ({ str: String(a[0]), y: Number(a[2]) }))
    const banner = texts.find((x) => x.str.startsWith('Total'))
    expect(banner?.y).toBe(cy + 1)
    const lineH = Math.round(L.font * 1.35)
    const pip = Math.max(4, Math.round(L.font * 0.5)) + Math.max(2, Math.round(L.font * 0.15)) + 1 // the soldier's level pips over its labels
    for (const [str, above] of [['530', 0], ['180', pip]] as const) {
      const label = texts.find((x) => x.str === str)
      expect(label, str).toBeTruthy()
      const labelTop = label!.y - 1 - lineH / 2 - above
      expect(cy + h / 2, str).toBeLessThanOrEqual(labelTop - 4)
    }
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
    const swing = ts.map((t) => leverFx(reels, t, false).swing)
    expect(swing[0]).toBe(0)
    expect(Math.max(...swing)).toBe(1)
    expect(swing.findIndex((v) => v === 1)).toBeLessThan(20)
    expect(swing.slice(35).every((v) => v === 0)).toBe(true)
    for (const b of [null, { e: 'hit' }, { e: 'summon' }, { e: 'end' }, 'reels']) for (const t of ts) expect(leverFx(b, t, false)).toEqual({ swing: 0, flash: 0 })
    for (const t of ts) expect(leverFx(reels, t, true).swing).toBe(0)
    expect(Math.max(...ts.map((t) => leverFx(reels, t, true).flash))).toBeGreaterThan(0)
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

  it('the stats bar holds Stage, Streak, Feature Spin and the total on one line, at every size', () => {
    const st = { ...initialState(), world: 'feature', featureTier: 3, stage: 3, streak: 15, total: 652_100, soldier: { id: 1, type: 1, level: 2, hp: 100, atk: 10, hpMult: 100, atkMult: 100 } }
    for (const z of SIZES) {
      const calls: Call[] = []
      scene({}, z.w, z.h, calls).render(st)
      const L = computeLayout(z.w, z.h, 1) // the test scenes keep no line room
      const bar = calls.filter(([k, a]) => k === 'fillText' && Math.abs(Number(a[2]) - (L.laneTop + Math.round(L.hudH / 2) + 1)) < 1).map(([, a]) => String(a[0]))
      expect(bar, z.name).toEqual(['Stage 3', 'Streak 15', 'Feature Spin', '65.21×'])
    }
  })
})
