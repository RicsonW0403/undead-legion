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
    expect(all.length).toBe(3 + 5 + 1 + 1 + 6 + 3 + 1)
    for (const n of all) expect(SPRITES, n).toHaveProperty(n)
  })

  it('has one reel symbol per server symbol, in order', () => {
    expect(ASSETS.symbols.length).toBe(SYMBOLS.length)
  })

  it('fighters fill a 24×24 box (soldiers as 48×48 at res 2), symbols and chests are 16×16, the platform 32×8', () => {
    for (const n of ASSETS.soldiers) expect([SPRITES[n].w, SPRITES[n].h, SPRITES[n].res], n).toEqual([48, 48, 2])
    for (const n of ASSETS.monsters) expect([SPRITES[n].w, SPRITES[n].h, SPRITES[n].res ?? 1], n).toEqual([24, 24, 1])
    for (const n of [...ASSETS.symbols, ...Object.values(ASSETS.chests) as string[]]) expect([SPRITES[n].w, SPRITES[n].h], n).toEqual([16, 16])
    expect([SPRITES[ASSETS.platform].w, SPRITES[ASSETS.platform].h]).toEqual([32, 8])
  })

  it('keeps no sprite of the old roster or the old soldier and symbol names', () => {
    const old = 'slime wolf boar treant bear imp hellhound fiend wraith pitLord footman armoured symOrb symFootman symArmoured symDeathKnight'.split(' ')
    for (const n of old) expect(SPRITES, n).not.toHaveProperty(n)
  })

  it('draws the Undead Lord at least twice a monster\'s height, and has a coffin and its lid', () => {
    const lord = SPRITES[ASSETS.boss]
    expect(lord.h / (lord.res ?? 1)).toBeGreaterThanOrEqual(2 * 24)
    expect(SPRITES).toHaveProperty(ASSETS.coffin)
    expect(SPRITES).toHaveProperty('coffinLid')
  })

  it('names the V7.2 soldiers, monsters and symbols', () => {
    expect(ASSETS.soldiers).toEqual(['infantry', 'heavyArmour', 'knight'])
    expect(ASSETS.monsters).toEqual(['skeletonSoldier', 'rottingCorpse', 'ghoul', 'deathKnight', 'lichKing'])
    expect(ASSETS.symbols).toEqual(['symInfantry', 'symHeavyArmour', 'symKnight', 'symCrystal', 'symSkull', 'symTombstone'])
    expect(ASSETS.boss).toBe('undeadLord')
    expect(ASSETS.coffin).toBe('coffin')
  })
})
