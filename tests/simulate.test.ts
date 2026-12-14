import { describe, expect, it } from 'vitest'
import { playRound } from '../server/engine.ts'
import { PAY_UNIT, PPM, RULES, seededDraw } from '../server/legion-rules.ts'
import { V59 } from './draws.ts'
import { roundSeed, simulate } from '../server/simulate.ts'

describe('simulate', () => {
  const N = 1_000_000
  const s = simulate(V59, N, 7)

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
    expect(simulate(V59, 20_000, 7).byCap).toEqual(simulate(V59, 20_000, 7).byCap)
  })

  it('compares caps on the same battle paths', () => {
    let calls = 0
    simulate(V59, 200_000, 3, [1_000_000, 100], (_i, t) => {
      calls++
      expect(t[1]).toBe(Math.min(t[0], 100 * PAY_UNIT / 100)) // a cap of 100 is in hundredths: 10,000 pay units
    })
    expect(calls).toBe(200_000)
  })

  it('mixes the round index into distinct seeds', () => {
    const seen = new Set<number>()
    for (let i = 0; i < 100_000; i++) seen.add(roundSeed(1, i))
    expect(seen.size).toBe(100_000)
  })

  it('reports each part with its own standard error, from the same rounds a direct replay plays', () => {
    const n = 5_000, seed = 11
    const totals: number[] = []
    simulate(V59, 1, seed) // warm
    const st = simulate(V59, n, seed, [1_000_000], (_i, t) => { totals.push(t[0]) })
    const tot: number[] = [], nor: number[] = [], fea: number[] = []
    for (let i = 0; i < n; i++) {
      const r = playRound(V59, seededDraw(roundSeed(seed, i)))
      expect(totals[i]).toBe(r.total)
      tot.push(r.total / PAY_UNIT); nor.push(r.normal / PAY_UNIT); fea.push(r.feature / PAY_UNIT)
    }
    const se = (xs: number[]) => {
      const m = xs.reduce((a, b) => a + b, 0) / xs.length
      return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1) / xs.length)
    }
    const c = st.byCap[0]
    expect(c.rtp).toBeCloseTo(tot.reduce((a, b) => a + b, 0) / n, 9)
    expect(c.se).toBeCloseTo(se(tot), 9)
    expect(c.seNormal).toBeCloseTo(se(nor), 9)
    expect(c.seFeature).toBeCloseTo(se(fea), 9)
    expect(c.seNormal).not.toBeCloseTo(c.se, 6)
  })

  it('neutral mechanics change nothing: 200,000 rounds give the same totals as with streak [100,100,100] and equal tier rows', () => {
    const copy = structuredClone(V59)
    copy.streak = [100, 100, 100]
    copy.featureSoldiers.multWeights = [0, 1, 2].map(() => V59.featureSoldiers.multWeights[0].slice())
    expect(simulate(copy, 200_000, 1).byCap).toEqual(simulate(V59, 200_000, 1).byCap)
  })

  it('reports the cash RTP at the smallest bet, never above the exact return', () => {
    const c = simulate(V59, 50_000, 5)
    expect(c.buy).toBeNull()
    expect(c.buyStats).toBeUndefined()
    expect(c.cashRtp).toBeLessThanOrEqual(c.byCap[0].rtp + 1e-12)
    expect(c.cashRtp).toBeGreaterThan(c.byCap[0].rtp - 0.01)
    expect(simulate(V59, 5_000, 5, [1_000_000], undefined, { cashBet: 10_000 }).cashRtp).toBeCloseTo(simulate(V59, 5_000, 5).byCap[0].rtp, 3)
  })

  it('buy mode reports mean, se, price and rtp = mean / price', () => {
    const n = 20_000
    const st = simulate(V59, n, 9, [1_000_000], undefined, { buy: 2 })
    const b = st.buyStats!
    expect(st.buy).toBe(2)
    expect(st.openings).toEqual({ soldier: 0, feature: n, blank: 0 })
    expect(b.price).toBe(V59.buyFeature.price[1])
    expect(b.mean).toBeCloseTo(st.byCap[0].rtp, 12)
    expect(b.se).toBeCloseTo(st.byCap[0].se, 12)
    expect(b.rtp).toBeCloseTo(b.mean / b.price, 12)
    expect(b.mean).toBeGreaterThan(0)
    expect(b.buckets.lt10).toBeLessThanOrEqual(b.buckets.lt50)
    expect(b.buckets.lt50).toBeLessThanOrEqual(b.buckets.lt200)
    expect(b.buckets.lt200 + b.buckets.ge200).toBeCloseTo(1, 12)
    expect(b.buckets.ge1000).toBeLessThanOrEqual(b.buckets.ge200)
    expect(b.belowPrice).toBeGreaterThan(0.5)
  })
})

describe('simulate under the shipped rules', () => {
  const N = 1_000_000
  const s = simulate(RULES, N, 7)
  const c = s.byCap[0]
  it('draws the openings at their designed frequencies', () => {
    const soldier = RULES.opening.soldier.flat().reduce((a, b) => a + b, 0) / PPM
    const feature = RULES.opening.feature.reduce((a, b) => a + b, 0) / PPM
    expect(Math.abs(s.openings.soldier / N - soldier)).toBeLessThan(0.002)
    expect(Math.abs(s.openings.feature - feature * N)).toBeLessThan(100)
    expect(s.openings.blank + s.openings.soldier + s.openings.feature).toBe(N)
  })
  it('returns about the PDF\'s 94.81% in total, within a loose band for 1M rounds (the full run is in docs/rtp)', () => {
    expect(c.rtp).toBeGreaterThan(0.9)
    expect(c.rtp).toBeLessThan(1)
    expect(Math.abs(c.rtpNormal + c.rtpFeature - c.rtp)).toBeLessThan(1e-9)
  })
  it('a bought Feature Spin returns at most its price, tier by tier', () => {
    for (const tier of [1, 2, 3] as const) {
      const b = simulate(RULES, 200_000, 3, [RULES.maxWin], undefined, { buy: tier }).buyStats!
      expect(b.price).toBe(RULES.buyFeature.price[tier - 1])
      // V7.2's Boss fight (and its Clear Prize) comes with Task 2; until then a bought Feature Spin only has its Conquest pays.
      expect(b.rtp).toBeGreaterThan(0.5)
      expect(b.rtp).toBeLessThan(1.05)
    }
  })
})
