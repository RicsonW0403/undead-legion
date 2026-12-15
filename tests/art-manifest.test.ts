// The committed art: exactly the 43 sprites, each a small RGBA PNG matching its manifest entry.

import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

type Entry = { w: number; h: number; cols: [number, number]; top: number; feet: number; facing: string; block: number; src: string }
const manifest: Record<string, Entry> = JSON.parse(readFileSync(new URL('../src/art/manifest.json', import.meta.url), 'utf8'))

const NAMES = [
  ...['infantry', 'heavyArmour', 'knight'].flatMap(t => [1, 2, 3].map(L => `soldier-${t}-${L}`)),
  ...[1, 2, 3, 4, 5].flatMap(T => [4, 5, 6, 7, 8].map(lv => `monster-${T}-${lv}`)),
  'boss-1', 'boss-2', 'boss-3',
  'chest-heal', 'chest-gold', 'chest-feature',
  'sym-infantry', 'sym-heavyArmour', 'sym-knight',
]

describe('art manifest', () => {
  it('has exactly the 43 sprites, each a small RGBA PNG of its manifest size', () => {
    expect(NAMES).toHaveLength(43)
    expect(Object.keys(manifest).sort()).toEqual([...NAMES].sort())
    for (const [name, m] of Object.entries(manifest)) {
      const png = readFileSync(new URL(`../src/art/${name}.png`, import.meta.url))
      expect([png.readUInt32BE(16), png.readUInt32BE(20), png[25]], name).toEqual([m.w, m.h, 6])
      expect(['right', 'left', 'front'], name).toContain(m.facing)
      expect([m.cols, m.top, m.feet], name).toEqual([[0, m.w - 1], 0, m.h - 1])
      expect(m.h, name).toBeGreaterThanOrEqual(12); expect(m.h, name).toBeLessThanOrEqual(160)
      expect(png.length, name).toBeLessThanOrEqual(24 * 1024)
    }
  })

  it('lists its keys sorted, as the import tool writes them', () => {
    expect(Object.keys(manifest)).toEqual(Object.keys(manifest).sort())
  })
})
