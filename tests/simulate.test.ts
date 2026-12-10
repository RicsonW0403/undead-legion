import { describe, expect, it } from 'vitest'
import { RULES } from '../server/legion-rules.ts'
import { roundSeed, simulate } from '../server/simulate.ts'

describe('simulate', () => {
  const N = 1_000_000
  const s = simulate(RULES, N, 7)

  it('draws the openings at their designed frequencies', () => {
    expect(Math.abs(s.openings.blank / N - 0.6971)).toBeLessThan(0.002)
    expect(Math.abs(s.openings.soldier / N - 0.3)).toBeLessThan(0.002)
    expect(Math.abs(s.openings.feature - 2900)).toBeLessThan(170)
    expect(s.openings.blank + s.openings.soldier + s.openings.feature).toBe(N)
  })

  it('pays at least once for every soldier opening (the first kill always lands)', () => {
    expect(s.hitRate).toBeGreaterThanOrEqual(s.openings.soldier / N - 0.001)
  })

  it('splits the return into normal and Feature Spin', () => {
    const c = s.byCap[0]
    expect(Math.abs(c.rtpNormal + c.rtpFeature - c.rtp)).toBeLessThan(1e-9)
    expect(s.byCap).toHaveLength(3)
  })

  it('is reproducible from the seed', () => {
    expect(simulate(RULES, 20_000, 7).byCap).toEqual(simulate(RULES, 20_000, 7).byCap)
  })

  it('compares caps on the same battle paths', () => {
    let calls = 0
    simulate(RULES, 200_000, 3, [1_000_000, 100], (_i, t) => {
      calls++
      expect(t[1]).toBe(Math.min(t[0], 100))
    })
    expect(calls).toBe(200_000)
  })

  it('mixes the round index into distinct seeds', () => {
    const seen = new Set<number>()
    for (let i = 0; i < 100_000; i++) seen.add(roundSeed(1, i))
    expect(seen.size).toBe(100_000)
  })
})
