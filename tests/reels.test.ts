import { describe, expect, it } from 'vitest'
import { seededDraw } from '../server/legion-rules.ts'
import { layoutReels, readReels, type ReelResult } from '../server/reels.ts'

const results: ReelResult[] = []
for (const type of [0, 1, 2] as const) for (const level of [1, 2, 3] as const) results.push({ kind: 'soldier', type, level })
for (const tier of [1, 2, 3] as const) results.push({ kind: 'feature', tier })
results.push({ kind: 'blank' })

const counts = (cells: number[]) => {
  const c = [0, 0, 0, 0, 0, 0]
  for (const x of cells) c[x]++
  return c
}

describe('reels', () => {
  it('round-trips every result for seeds 1-2000 and shows every other symbol at most twice', () => {
    for (const r of results) {
      for (let s = 1; s <= 2000; s++) {
        const cells = layoutReels(r, seededDraw(s))
        expect(cells).toHaveLength(9)
        expect(readReels(cells)).toEqual(r)
        const c = counts(cells)
        const main = r.kind === 'soldier' ? r.type : r.kind === 'feature' ? 3 : -1
        c.forEach((n, i) => { if (i !== main) expect(n).toBeLessThanOrEqual(2) })
      }
    }
  })

  it('shows an L1 soldier 3, 4 and 5 times, each at least 800 times over seeds 1-3000', () => {
    const seen = [0, 0, 0, 0, 0, 0]
    for (let s = 1; s <= 3000; s++) seen[counts(layoutReels({ kind: 'soldier', type: 1, level: 1 }, seededDraw(s)))[1]]++
    expect(seen[3]).toBeGreaterThanOrEqual(800)
    expect(seen[4]).toBeGreaterThanOrEqual(800)
    expect(seen[5]).toBeGreaterThanOrEqual(800)
    expect(seen[3] + seen[4] + seen[5]).toBe(3000)
  })

  it('shows crystals T + 2 times for Feature Spin tier T', () => {
    for (const tier of [1, 2, 3] as const) expect(counts(layoutReels({ kind: 'feature', tier }, seededDraw(7)))[3]).toBe(tier + 2)
  })

  it('throws on invalid reels', () => {
    expect(() => readReels([0, 0, 0, 1, 1, 1, 2, 2])).toThrow('invalid reels')
    expect(() => readReels([0, 0, 0, 1, 1, 1, 2, 2, 4])).toThrow('invalid reels')
    expect(() => readReels([3, 3, 3, 3, 3, 3, 0, 1, 2])).toThrow('invalid reels')
    expect(() => readReels([4, 4, 4, 0, 0, 1, 1, 2, 2])).toThrow('invalid reels')
    expect(() => readReels([0, 0, 0, 1, 1, 1, 2, 2, 6])).toThrow('invalid reels')
  })

  it('is deterministic per seed', () => {
    const r: ReelResult = { kind: 'soldier', type: 2, level: 2 }
    expect(layoutReels(r, seededDraw(42))).toEqual(layoutReels(r, seededDraw(42)))
  })
})
