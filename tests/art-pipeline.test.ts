// The art import's pure steps on small synthetic pictures: backdrop cut, fragment cleanup, grid, downscale and trim.

import { describe, expect, it } from 'vitest'
// @ts-expect-error plain JS module without types
import { alphaMask, blockSize, cutBackdrop, downscale, keepMain, trim } from '../tools/art-pipeline.mjs'

type Img = { w: number; h: number; data: Uint8ClampedArray }
type Rgba = number[]

const BACK = [26, 20, 32, 255], INK = [5, 3, 8, 255], RED = [200, 40, 50, 255], SHADE = [14, 10, 18, 255]

function image(w: number, h: number, fill: Rgba): Img {
  const data = new Uint8ClampedArray(w * h * 4)
  for (let i = 0; i < w * h; i++) data.set(fill, i * 4)
  return { w, h, data }
}
function rect(img: Img, x0: number, y0: number, x1: number, y1: number, c: Rgba) {
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) img.data.set(c, (y * img.w + x) * 4)
}
function bodyOnBack(): Img {
  const m = image(40, 40, BACK)
  rect(m, 10, 10, 29, 29, INK)
  rect(m, 11, 11, 28, 28, RED)
  rect(m, 20, 20, 20, 20, BACK)
  return m
}

describe('cutBackdrop', () => {
  it('cutBackdrop clears the backdrop from the border in, never the dark outline or a backdrop-coloured hole inside', () => {
    const m = bodyOnBack()
    const mask = cutBackdrop(m, { tol: 28 })
    expect([mask[0], mask[5 * 40 + 5]]).toEqual([0, 0])
    expect(mask[10 * 40 + 10]).toBe(1) // the outline
    expect(mask[20 * 40 + 20]).toBe(1) // the enclosed hole stays
    expect(mask[15 * 40 + 15]).toBe(1) // the body
  })

  it('cutBackdrop with shadow floods the floor shadow but stops at the near-black outline', () => {
    const m = bodyOnBack()
    rect(m, 8, 30, 32, 33, SHADE)
    const mask = cutBackdrop(m, { tol: 12, shadow: { minLum: 9 } })
    expect(mask[31 * 40 + 20]).toBe(0)
    expect(mask[29 * 40 + 20]).toBe(1) // INK, luminance 4.2
    expect(cutBackdrop(m, { tol: 12 })[31 * 40 + 20]).toBe(1) // without shadow the shade stays
  })

  it('cutBackdrop ignores a colour seen on under 2 % of the border: a sword crossing the edge stays', () => {
    const m = bodyOnBack()
    rect(m, 20, 0, 21, 11, RED) // through the outline into the body; 2 of the 163 border samples
    const mask = cutBackdrop(m, { tol: 28, step: 1 })
    expect([mask[20], mask[5 * 40 + 21], mask[15 * 40 + 15], mask[5 * 40 + 5]]).toEqual([1, 1, 1, 0])
    expect(cutBackdrop(m, { tol: 28, step: 1, minShare: 0 })[15 * 40 + 15]).toBe(0) // every border colour counted: the body goes
  })

  it('cutBackdrop with shadow takes no sample darker than minLum: an outline running out through the edge stays', () => {
    const m = bodyOnBack()
    rect(m, 15, 0, 24, 10, INK) // the outline reaches the top edge: 10 of the 163 border samples
    const mask = cutBackdrop(m, { tol: 28, step: 1, shadow: { minLum: 9 } })
    expect([mask[10 * 40 + 10], mask[29 * 40 + 20], mask[15], mask[5 * 40 + 5]]).toEqual([1, 1, 1, 0])
  })

  it('cutBackdrop with shadow.maxLum floods a dim low-chroma glow brighter than the backdrop, not the body', () => {
    const m = bodyOnBack()
    rect(m, 6, 6, 9, 33, [50, 58, 54, 255]) // a greenish glow beside the body: luminance 55, chroma 8, 33 from BACK
    expect(cutBackdrop(m, { tol: 12, shadow: { minLum: 9 } })[20 * 40 + 7]).toBe(1)
    const mask = cutBackdrop(m, { tol: 12, shadow: { minLum: 9, maxLum: 70 } })
    expect([mask[20 * 40 + 7], mask[10 * 40 + 10], mask[15 * 40 + 15]]).toEqual([0, 1, 1])
  })
})

describe('keepMain', () => {
  it('keepMain drops a fragment touching the border, keeps the body and a detached flame', () => {
    const w = 30, h = 20, mask = new Uint8Array(w * h)
    const fill = (x0: number, y0: number, x1: number, y1: number) => {
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) mask[y * w + x] = 1
    }
    fill(10, 5, 19, 17); fill(0, 3, 2, 7); fill(22, 2, 23, 3)
    const out = keepMain(mask, w, h)
    expect([out[5 * 30 + 1], out[10 * 30 + 15], out[3 * 30 + 22]]).toEqual([0, 1, 1])
  })
})

describe('blockSize, downscale and trim', () => {
  it('blockSize finds the grid of an upscaled, slightly blurred picture; downscale and trim give the picture back', () => {
    const colours = [[200, 40, 50, 255], [40, 180, 60, 255], [60, 70, 220, 255], [230, 220, 110, 255]]
    let seed = 12345
    const rand = () => { seed = (seed * 1103515245 + 12345) >>> 0; return seed >>> 16 }
    const small = image(12, 10, [0, 0, 0, 0])
    for (let i = 0; i < 12 * 10; i++) small.data.set(colours[rand() % 4], i * 4)

    const W = 3 + 96 + 6, H = 5 + 80 + 4
    const big = image(W, H, BACK)
    for (let y = 0; y < 80; y++) for (let x = 0; x < 96; x++) {
      const s = ((y >> 3) * 12 + (x >> 3)) * 4
      big.data.set(small.data.subarray(s, s + 4), ((y + 5) * W + x + 3) * 4)
    }
    const soft = image(W, H, BACK)
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let c = 0; c < 3; c++) {
      let sum = 0, n = 0
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const X = x + dx, Y = y + dy
        if (X >= 0 && Y >= 0 && X < W && Y < H) { sum += big.data[(Y * W + X) * 4 + c]; n++ }
      }
      soft.data[(y * W + x) * 4 + c] = Math.round(sum / n)
    }
    const inside = new Uint8Array(W * H)
    for (let y = 5; y < 85; y++) for (let x = 3; x < 99; x++) inside[y * W + x] = 1

    expect(blockSize(soft, inside)).toMatchObject({ size: 8, x0: 3, y0: 5 })
    const t = trim(downscale(soft, inside, { size: 8, x0: 3, y0: 5 }))
    expect([t.img.w, t.img.h, t.top, t.feet, t.cols]).toEqual([12, 10, 0, 9, [0, 11]])
    expect([...t.img.data]).toEqual([...small.data])
  })

  it('downscale: a block under half opaque is transparent; alphaMask thresholds at 128', () => {
    const img = image(16, 8, RED), mask = new Uint8Array(16 * 8)
    for (let i = 0; i < 27; i++) mask[(i >> 3) * 16 + (i & 7)] = 1
    for (let i = 0; i < 32; i++) mask[(i >> 3) * 16 + 8 + (i & 7)] = 1
    const out = downscale(img, mask, { size: 8, x0: 0, y0: 0 })
    expect([out.w, out.h, out.data[3], out.data[7]]).toEqual([2, 1, 0, 255])
    expect([...out.data.subarray(4, 8)]).toEqual(RED)
    expect([...alphaMask({ w: 2, h: 1, data: new Uint8ClampedArray([0, 0, 0, 127, 0, 0, 0, 128]) })]).toEqual([0, 1])
  })

  it('trim moves the opaque bounds to the edges, feet on the bottom row', () => {
    const img = image(6, 5, [0, 0, 0, 0])
    rect(img, 2, 1, 3, 3, RED)
    const t = trim(img)
    expect([t.img.w, t.img.h, t.cols, t.top, t.feet]).toEqual([2, 3, [0, 1], 0, 2])
  })
})
