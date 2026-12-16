// The palette-indexed sprites: every grid is well formed, and the asset manifest names only sprites that exist.

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { SYMBOLS } from '../server/reels.ts'
// @ts-expect-error plain JS module without types
import { SPRITES, drawInBox, drawSprite, hasSprite, loadArt, spriteInfo } from '../src/sprites.js'
import { readManifest, stubImages } from './art-stub.ts'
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
    expect(all.length).toBe(3 * 3 + 5 * 5 + 3 + 1 + 6 + 3 + 1)
    for (const n of all) expect(hasSprite(n), n).toBe(true)
  })

  it('has one reel symbol per server symbol, in order', () => {
    expect(ASSETS.symbols.length).toBe(SYMBOLS.length)
  })

  it('fighters, chests and the soldier symbols are the owner\'s pictures (a soldier per type and level, a monster per tier and level), the other symbols occupy 16×16 scene units, the platform 32×8', () => {
    const manifest = readManifest()
    expect(ASSETS.soldiers.map((l: string[]) => l.length)).toEqual([3, 3, 3])
    expect(ASSETS.monsters.map((l: string[]) => l.length)).toEqual([5, 5, 5, 5, 5])
    for (const n of [...ASSETS.soldiers.flat(), ...ASSETS.monsters.flat()]) {
      expect(manifest, n).toHaveProperty(n)
      expect(SPRITES, n).not.toHaveProperty(n)
    }
    for (const n of [...ASSETS.symbols.slice(0, 3), ...Object.values(ASSETS.chests) as string[]]) {
      expect(manifest, n).toHaveProperty(n)
      expect(SPRITES, n).not.toHaveProperty(n)
    }
    expect(ASSETS.chests).toEqual({ heal: 'chest-heal', gold: 'chest-gold', feature: 'chest-feature' })
    for (const n of ASSETS.symbols.slice(3)) {
      const { w, h, res = 1 } = SPRITES[n]
      expect([w / res, h / res], n).toEqual([16, 16])
    }
    expect([SPRITES[ASSETS.platform].w, SPRITES[ASSETS.platform].h]).toEqual([32, 8])
  })

  it('keeps no sprite of the old roster, the old soldier and symbol names, or the palette fighters', () => {
    const old = ('slime wolf boar treant bear imp hellhound fiend wraith pitLord footman armoured symOrb symFootman symArmoured symDeathKnight ' +
      'infantry heavyArmour knight skeletonSoldier rottingCorpse ghoul deathKnight lichKing ' +
      'symInfantry symHeavyArmour symKnight symSkull symTombstone chestGreen chestGold chestPurple').split(' ')
    for (const n of old) expect(SPRITES, n).not.toHaveProperty(n)
  })

  it('the boss is three Armored Giants from the manifest, each taller than any monster picture, and has a coffin and its lid', () => {
    const manifest = readManifest()
    expect(ASSETS.boss).toEqual(['boss-1', 'boss-2', 'boss-3'])
    const tallest = Math.max(...ASSETS.monsters.flat().map((n: string) => manifest[n].h))
    for (const n of ASSETS.boss) {
      expect(manifest, n).toHaveProperty(n)
      expect(SPRITES, n).not.toHaveProperty(n)
      expect(manifest[n].h, n).toBeGreaterThan(tallest)
    }
    expect(SPRITES).not.toHaveProperty('undeadLord')
    expect(SPRITES).toHaveProperty(ASSETS.coffin)
    expect(SPRITES).toHaveProperty('coffinLid')
  })

  it('names the soldiers by type and level, the monsters by tier and level (Lv4–8), and the V7.2 symbols', () => {
    expect(ASSETS.soldiers).toEqual(['infantry', 'heavyArmour', 'knight'].map((t) => [1, 2, 3].map((l) => `soldier-${t}-${l}`)))
    expect(ASSETS.monsters).toEqual([1, 2, 3, 4, 5].map((t) => [4, 5, 6, 7, 8].map((lv) => `monster-${t}-${lv}`)))
    expect(ASSETS.symbols).toEqual(['sym-infantry', 'sym-heavyArmour', 'sym-knight', 'symCrystal', 'symBlank', 'symBlank'])
    expect(ASSETS.boss).toEqual(['boss-1', 'boss-2', 'boss-3'])
    expect(ASSETS.coffin).toBe('coffin')
  })

  it('drawSprite: a tinted flash draws a second image; each tint is painted once', () => {
    // Offscreen canvases come from document.createElement; each records the pixels put into it.
    const made: { pixels: Uint8ClampedArray | null }[] = []
    ;(globalThis as any).document = {
      createElement: () => {
        const c = {
          width: 0, height: 0, pixels: null as Uint8ClampedArray | null,
          getContext: () => ({
            createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
            putImageData: (img: { data: Uint8ClampedArray }) => { c.pixels = img.data },
          }),
        }
        made.push(c)
        return c
      },
    }
    const drawn: unknown[] = []
    const alphas: number[] = []
    const ctx = {
      globalAlpha: 1, imageSmoothingEnabled: false,
      save() {}, restore() {}, translate() {}, scale() {},
      drawImage(img: unknown) { drawn.push(img); alphas.push(this.globalAlpha) },
    }
    const name = 'coffin'
    drawSprite(ctx, name, 0, 0, 2, { flash: 0.5, tint: '#FFD34D' })
    expect(drawn).toHaveLength(2)
    expect(drawn[1]).not.toBe(drawn[0])
    expect(alphas[1]).toBe(0.5)
    // the silhouette is the tint wherever the sprite has a pixel
    const gold = drawn[1] as { pixels: Uint8ClampedArray }
    const sprite = SPRITES[name] as Sprite
    const at = sprite.rows[0].length * sprite.rows.findIndex((r) => /[^.]/.test(r)) + sprite.rows.find((r) => /[^.]/.test(r))!.search(/[^.]/)
    expect([...gold.pixels.slice(at * 4, at * 4 + 4)]).toEqual([0xff, 0xd3, 0x4d, 255])
    expect(gold.pixels[3]).toBe(0) // a transparent pixel stays transparent
    const n = made.length
    drawSprite(ctx, name, 0, 0, 2, { flash: 1, tint: '#ffd34d' }) // the same tint (in any case) is not painted again
    expect(made.length).toBe(n)
    expect(drawn[3]).toBe(drawn[1])
    drawSprite(ctx, name, 0, 0, 2, { flash: 1, tint: '#FF6060' })
    expect(made.length).toBe(n + 1)
    expect(drawn[5]).not.toBe(drawn[1])
    drawSprite(ctx, name, 0, 0, 2, { flash: 1 }) // white by default
    drawSprite(ctx, name, 0, 0, 2, { flash: 1, tint: '#FFFFFF' })
    expect(drawn[9]).toBe(drawn[7])
    drawSprite(ctx, name, 0, 0, 2) // no flash: the sprite alone
    expect(drawn).toHaveLength(11)
  })
})

describe('image sprites', () => {
  // A recording ctx: drawImage (with the transform's translates), property writes and the offscreen canvases.
  type Op = [string, ...unknown[]]
  let drawn: { img: any; args: unknown[] }[]
  let translates: number[][]
  let ctx: any
  let made: { ops: Op[] }[]
  const savedDocument = (globalThis as any).document

  beforeAll(async () => {
    ;(globalThis as any).document = {
      createElement: () => {
        const c: any = { width: 0, height: 0, ops: [] as Op[] }
        c.getContext = () => new Proxy({}, {
          get: (_t, k: string) => (...a: unknown[]) => {
            c.ops.push([k, ...a])
            if (k === 'createImageData') return { data: new Uint8ClampedArray((a[0] as number) * (a[1] as number) * 4) }
          },
          set: (_t, k: string, v) => { c.ops.push(['=' + k, v]); return true },
        })
        made.push(c)
        return c
      },
    }
    await loadArt({ image: stubImages() })
  })
  afterAll(() => { ;(globalThis as any).document = savedDocument })

  const fresh = () => {
    drawn = []; translates = []; made = []
    ctx = {
      globalAlpha: 1, imageSmoothingEnabled: true,
      save() {}, restore() {}, scale() {},
      translate(x: number, y: number) { translates.push([x, y]) },
      drawImage(img: unknown, ...args: unknown[]) { drawn.push({ img, args: [img, ...args] }) },
    }
  }

  it('loadArt loads every picture; one that fails is reported and draws nothing', async () => {
    fresh()
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    const r = await loadArt({ image: stubImages(['monster-3-6']) })
    expect(r.failed).toEqual(['monster-3-6'])
    expect(r.loaded).toHaveLength(Object.keys(readManifest()).length - 1)
    expect(err).toHaveBeenCalledTimes(1)
    err.mockRestore()
    drawSprite(ctx, 'monster-3-6', 0, 0, 2)
    expect(drawn).toHaveLength(0)
    await loadArt({ image: stubImages() })
  })

  it('an image sprite is drawn at the exact scale with smoothing off, also at a scale that is not whole', () => {
    fresh()
    const m = readManifest()['soldier-knight-3']
    drawSprite(ctx, 'soldier-knight-3', 10.4, 20.6, 2.5)
    expect(ctx.imageSmoothingEnabled).toBe(false)
    expect(translates[0]).toEqual([10, 21])
    expect(drawn[0].args.slice(1)).toEqual([0, 0, m.w * 2.5, m.h * 2.5])
    expect(drawn[0].img.src).toMatch(/\/soldier-knight-3\.png$/)
  })

  it('spriteInfo gives one frozen object per picture, a new one once loadArt swaps the manifest', async () => {
    const a = spriteInfo('monster-2-7')
    expect(spriteInfo('monster-2-7')).toBe(a)
    expect(Object.isFrozen(a)).toBe(true)
    const real = readManifest()
    await loadArt({ image: stubImages(), manifest: { ...real, 'monster-2-7': { ...real['monster-2-7'], w: 50 } } })
    expect(spriteInfo('monster-2-7')).not.toBe(a)
    expect(spriteInfo('monster-2-7').w).toBe(50)
    await loadArt({ image: stubImages() })
    expect(spriteInfo('monster-2-7').w).toBe(real['monster-2-7'].w)
  })

  it('loadArt counts a picture that neither loads nor fails within 8 s as failed (logged once), and leaves no timer', async () => {
    vi.useFakeTimers()
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      let stalled: any = null
      // Every picture loads on a microtask but monster-3-6, whose request never answers.
      const image = () => {
        let src = ''
        const img: any = {
          onload: null, onerror: null,
          get src() { return src },
          set src(v: string) { src = v; if (v.includes('monster-3-6')) stalled = img; else queueMicrotask(() => img.onload?.()) },
        }
        return img
      }
      let result: { loaded: string[]; failed: string[] } | null = null
      loadArt({ image }).then((r: { loaded: string[]; failed: string[] }) => { result = r })
      await vi.advanceTimersByTimeAsync(7999)
      expect(result).toBeNull()
      await vi.advanceTimersByTimeAsync(1)
      expect(result!.failed).toEqual(['monster-3-6'])
      expect(result!.loaded).toHaveLength(Object.keys(readManifest()).length - 1)
      expect(err).toHaveBeenCalledTimes(1)
      expect(vi.getTimerCount()).toBe(0)
      // an answer after the timeout changes nothing: it still draws nothing, and nothing more is logged
      stalled.onload?.()
      stalled.onerror?.(new Error('late'))
      fresh()
      drawSprite(ctx, 'monster-3-6', 0, 0, 2)
      expect(drawn).toHaveLength(0)
      expect(err).toHaveBeenCalledTimes(1)
    } finally {
      err.mockRestore()
      vi.useRealTimers()
    }
    await loadArt({ image: stubImages() })
  })

  it('spriteInfo reads a palette sprite and an image sprite alike; hasSprite knows both', () => {
    expect(spriteInfo('coffin')).toMatchObject({ w: 16, h: 24, res: 1, facing: 'right', image: false })
    const { w, h, cols, top, feet, facing } = readManifest()['boss-1']
    expect(spriteInfo('boss-1')).toEqual({ w, h, cols, top, feet, facing, res: 1, image: true })
    expect([hasSprite('boss-1'), hasSprite('toString'), spriteInfo('nope')]).toEqual([true, false, null])
  })

  it('a flash on a mirrored image sprite is its alpha silhouette in the tint, painted once per tint', () => {
    fresh()
    const m = readManifest()['monster-5-8']
    drawSprite(ctx, 'monster-5-8', 0, 0, 3, { flip: true, flash: 1, tint: '#FFD34D' })
    expect(drawn).toHaveLength(2)
    const sil = drawn[1].img as { ops: Op[] }
    expect(sil).not.toBe(drawn[0].img)
    expect(sil.ops).toEqual([
      ['drawImage', drawn[0].img, 0, 0],
      ['=globalCompositeOperation', 'source-in'],
      ['=fillStyle', '#ffd34d'],
      ['fillRect', 0, 0, m.w, m.h],
    ])
    const n = made.length
    drawSprite(ctx, 'monster-5-8', 0, 0, 3, { flip: true, flash: 1, tint: '#ffd34d' })
    expect(made.length).toBe(n)
    expect(drawn[3].img).toBe(sil)
    drawSprite(ctx, 'monster-5-8', 0, 0, 3, { flash: 1, tint: '#ff6060' })
    expect(made.length).toBe(n + 1)
  })

  it('drawSprite with size draws exactly that many device px', () => {
    fresh()
    drawSprite(ctx, 'boss-2', 0, 0, 1.37, { size: [101, 83] })
    expect(drawn[0].args.slice(3)).toEqual([101, 83])
  })

  it('every reel symbol fills its reel cell: drawn in a cell\'s square, its longer side is the square\'s', () => {
    for (const n of ASSETS.symbols) {
      fresh()
      drawInBox(ctx, n, 0, 0, 48)
      const [w, h] = drawn[0].args.slice(3) as number[]
      expect(Math.max(w, h), n).toBe(48)
      expect(Math.min(w, h), n).toBeGreaterThan(0)
    }
  })

  it('drawInBox fits a picture in its square, centred, in whole px; a 16×16 palette sprite draws as drawSprite at size / 16', () => {
    fresh()
    const m = readManifest()['sym-knight']
    const k = 48 / Math.max(m.w, m.h)
    const w = Math.round(m.w * k), h = Math.round(m.h * k)
    drawInBox(ctx, 'sym-knight', 100, 200, 48)
    expect(drawn[0].args.slice(3)).toEqual([w, h])
    expect(translates[0]).toEqual([Math.round(100 + (48 - w) / 2), Math.round(200 + (48 - h) / 2)])
    const a: unknown[][] = []
    fresh(); drawInBox(ctx, 'symCrystal', 5, 6, 40, { flash: 0.5 }); a.push(drawn.map(d => d.args), translates)
    fresh(); drawSprite(ctx, 'symCrystal', 5, 6, 40 / 16, { flash: 0.5 }); a.push(drawn.map(d => d.args), translates)
    expect(a[0]).toEqual(a[2])
    expect(a[1]).toEqual(a[3])
  })
})
