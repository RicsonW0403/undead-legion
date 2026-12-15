// The seeded effects helper (src/fx.js): pure maths for hit feel, bursts, trails and time warps.

import { describe, expect, it, vi } from 'vitest'
// @ts-expect-error plain JS module without types
import { burst, hash, knock, land, rand, SHAKE, shakeAmp, sparks, trailValue, warp } from '../src/fx.js'

describe('effects helper', () => {
  it('hash is a stable 0..1 value and rand mixes seed and index', () => {
    expect(hash(5)).toBe(hash(5))
    expect(rand(3, 4)).toBe(hash(3 * 7919 + 4))
  })
  it('warp freezes for a hit-stop and halves for slow motion; no segments is the identity', () => {
    const stop = [{ at: 300, len: 80, rate: 0 }]
    expect([0, 300, 340, 380, 530].map((m) => warp(m, stop))).toEqual([0, 300, 300, 300, 450])
    const slow = [{ at: 0, len: 400, rate: 0.5 }]
    expect([0, 200, 400, 1400].map((m) => warp(m, slow))).toEqual([0, 100, 200, 1200])
    expect(warp(123, [])).toBe(123)
  })
  it('shakeAmp: S1 2 px for 80 ms, S2 5 px and 0.3° for 150 ms, decaying, zero outside', () => {
    expect(shakeAmp(SHAKE.S1, 0)).toEqual({ px: 2, deg: 0 })
    expect(shakeAmp(SHAKE.S1, 40).px).toBeCloseTo(0.5)
    expect(shakeAmp(SHAKE.S1, 80)).toEqual({ px: 0, deg: 0 })
    expect(shakeAmp(SHAKE.S2, 0)).toEqual({ px: 5, deg: 0.3 })
    expect(shakeAmp(SHAKE.S2, -1)).toEqual({ px: 0, deg: 0 })
  })
  it('burst is deterministic, seeded, n long, and stops on its floor', () => {
    const o = { angle: [-160, -20], speed: [200, 400], gravity: 1200, floor: 30, life: [5000, 5000], size: [3, 6], spin: 360 }
    expect(burst(7, 14, 300, o)).toEqual(burst(7, 14, 300, o))
    expect(burst(8, 14, 300, o)).not.toEqual(burst(7, 14, 300, o))
    expect(burst(7, 14, 300, o)).toHaveLength(14)
    expect(burst(7, 14, 4000, o).every((p: any) => p.y === 30)).toBe(true)
    expect(burst(7, 14, 4000, o)).toEqual(burst(7, 14, 4900, o)) // settled: nothing moves
    // before any reaches the floor (all thrown upwards: the first lands after 2·|vy|/g ≥ 110 ms) the floor changes nothing
    expect(burst(7, 14, 100, o)).toEqual(burst(7, 14, 100, { ...o, floor: Infinity }))
    expect(Math.max(...burst(7, 14, 100, o).map((p: any) => Math.abs(p.x)))).toBeGreaterThan(5)
  })
  it('sparks: one per 20 ms of flight, each fading over 300 ms', () => {
    const path = (ms: number) => ({ x: ms, y: 0 })
    const s = sparks(path, 400, { every: 20, life: 300 })
    expect(s.length).toBe(15)
    expect(Math.min(...s.map((p: any) => p.k))).toBeGreaterThan(0)
    expect(s.find((p: any) => p.x === 200)!.k).toBeCloseTo(1 - 200 / 300)
  })
  it('trailValue holds, then drains to the new value', () => {
    const T = { hold: 120, drain: 240 }
    expect([0, 120, 360, 900].map((m) => trailValue(100, 40, m, T))).toEqual([100, 100, 40, 40])
    const mid = trailValue(100, 40, 240, T)
    expect(mid).toBeGreaterThan(40); expect(mid).toBeLessThan(100)
  })
  it('knock and land: squash at the peak, rest after', () => {
    expect(knock(0)).toEqual({ push: 0, sx: 1, sy: 1 })
    expect(knock(54)).toEqual({ push: 1, sx: 0.88, sy: 1.08 })
    expect(knock(180)).toEqual({ push: 0, sx: 1, sy: 1 })
    expect(land(0)).toEqual({ sx: 1.12, sy: 0.88 })
    expect(land(120)).toEqual({ sx: 1, sy: 1 })
  })
  it('never calls Math.random', () => {
    const spy = vi.spyOn(Math, 'random').mockImplementation(() => { throw new Error('Math.random') })
    burst(1, 30, 500, { angle: [0, 360], speed: [10, 20], life: [900, 900], size: [1, 2] })
    sparks((m: number) => ({ x: m, y: 0 }), 500, { jitter: 4, seed: 3 })
    spy.mockRestore()
  })
})
