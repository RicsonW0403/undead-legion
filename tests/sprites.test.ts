// The palette-indexed sprites: every grid is well formed, and the asset manifest names only sprites that exist.

import { describe, expect, it } from 'vitest'
import { SYMBOLS } from '../server/reels.ts'
// @ts-expect-error plain JS module without types
import { SPRITES } from '../src/sprites.js'
// @ts-expect-error plain JS module without types
import { ASSETS } from '../src/assets.js'

type Sprite = { w: number; h: number; palette: string[]; rows: string[]; res?: number }
const sprites = Object.entries(SPRITES as Record<string, Sprite>)

function names(x: unknown): string[] {
  if (typeof x === 'string') return [x]
  if (Array.isArray(x)) return x.flatMap(names)
  if (x && typeof x === 'object') return Object.values(x).flatMap(names)
  return []
}

describe('sprites', () => {
  it('has sprites', () => {
    expect(sprites.length).toBeGreaterThan(0)
  })

  it('every sprite has h rows of w characters', () => {
    for (const [name, s] of sprites) {
      expect(s.rows.length, name).toBe(s.h)
      for (const [i, row] of s.rows.entries()) expect(row.length, `${name} row ${i}`).toBe(s.w)
    }
  })

  it('every pixel is transparent or indexes into the palette', () => {
    for (const [name, s] of sprites) {
      expect(s.palette.length, name).toBeLessThanOrEqual(16)
      for (const row of s.rows) {
        for (const ch of row) {
          if (ch === '.') continue
          expect('0123456789abcdef'.includes(ch), `${name}: '${ch}'`).toBe(true)
          expect(parseInt(ch, 16), `${name}: '${ch}'`).toBeLessThan(s.palette.length)
        }
      }
    }
  })

  it('every palette entry is #rrggbb', () => {
    for (const [name, s] of sprites) for (const c of s.palette) expect(c, name).toMatch(/^#[0-9a-f]{6}$/i)
  })

  it('every name in the asset manifest is a sprite', () => {
    const all = names(ASSETS)
    expect(all.length).toBe(3 + 5 + 5 + 6 + 3 + 1)
    for (const n of all) expect(SPRITES, n).toHaveProperty(n)
  })

  it('has one reel symbol per server symbol, in order', () => {
    expect(ASSETS.symbols.length).toBe(SYMBOLS.length)
  })

  it('fighters fill a 24×24 box (soldiers as 48×48 at res 2), symbols and chests are 16×16, the platform 32×8', () => {
    for (const n of ASSETS.soldiers) expect([SPRITES[n].w, SPRITES[n].h, SPRITES[n].res], n).toEqual([48, 48, 2])
    for (const n of [...ASSETS.beasts, ...ASSETS.demons]) expect([SPRITES[n].w, SPRITES[n].h, SPRITES[n].res ?? 1], n).toEqual([24, 24, 1])
    for (const n of [...ASSETS.symbols, ...Object.values(ASSETS.chests) as string[]]) expect([SPRITES[n].w, SPRITES[n].h], n).toEqual([16, 16])
    expect([SPRITES[ASSETS.platform].w, SPRITES[ASSETS.platform].h]).toEqual([32, 8])
  })
})
