// The full-screen overlay (src/overlay.js) under Node: the scene tests' fake canvas, whose 2D context records calls.
import { describe, expect, it } from 'vitest'
import { PAY_UNIT } from '../server/legion-rules.ts'
// @ts-expect-error plain JS module without types
import { annotate, beatMs, BIG_TIERS, bigWinPlan, bigWinUps, initialState } from '../src/playback.js'
// @ts-expect-error plain JS module without types
import { createOverlay, overlayAt } from '../src/overlay.js'

type Call = [string, unknown[]]

/** The font size (px) in a canvas font string such as "800 11px system-ui". */
const fontPx = (font: unknown) => Number(/(\d+(?:\.\d+)?)px/.exec(String(font))?.[1] ?? 10)

/**
 * A 2D context that records its method calls as [name, args] and its property writes as ['=' + name, [value]].
 * measureText gives 7 px a letter, or with `em` that many ems a letter at the current font's size. (Copied from
 * tests/scene.test.ts, with gradients.)
 */
function fakeContext(calls: Call[] = [], { em }: { em?: number } = {}) {
  const props: Record<string, unknown> = { globalAlpha: 1 }
  const saved: Record<string, unknown>[] = []
  const gradient = () => ({ addColorStop: () => {} })
  const methods: Record<string, (...a: any[]) => unknown> = {
    save: () => { saved.push({ ...props }) },
    restore: () => { const p = saved.pop(); if (p) { for (const k of Object.keys(props)) delete props[k]; Object.assign(props, p) } },
    measureText: (s: string) => ({ width: String(s).length * (em ? em * fontPx(props.font) : 7) }),
    createLinearGradient: gradient,
    createRadialGradient: gradient,
    drawImage: (img: unknown) => { if (img == null || typeof img !== 'object') throw new TypeError('drawImage: bad source') },
  }
  return new Proxy(props, {
    get(target, key: string) {
      if (key in target) return target[key]
      return (...args: unknown[]) => { calls.push([key, args]); return methods[key]?.(...args) }
    },
    set(target, key: string, value) { target[key] = value; calls.push(['=' + key, [value]]); return true },
  })
}

function fakeCanvas(w = 844, h = 300, calls: Call[] = [], opts: { em?: number } = {}) {
  const ctx = fakeContext(calls, opts)
  return { width: w, height: h, getContext: () => ctx, getBoundingClientRect: () => ({ width: w, height: h }) }
}

const END = { e: 'end', total: 63.2 * PAY_UNIT, normal: 0, feature: 0, capped: false, spent: PAY_UNIT }
const endOf = (x: number) => annotate([{ ...END, total: Math.round(x * PAY_UNIT) }])[0]
const big63 = endOf(63.2)
const st = initialState()

/** The calls of one overlay render of `beat` at `ms` beat ms into it (t = ms / beatMs at the speed). */
function callsAt(beat: any, ms: number, { w = 390, h = 844, speed = 1, reducedMotion = false, em = 0.6 } = {}) {
  const calls: Call[] = []
  const o = createOverlay(fakeCanvas(w, h, calls, { em }), { reducedMotion })
  o.render(st, beat, ms / beatMs(beat, speed), speed)
  return { calls, active: o.active }
}
const texts = (calls: Call[]) => calls.filter(([k]) => k === 'fillText').map(([, a]) => String(a[0]))
/** The last fillText of `str`: its x and y. */
const lastAt = (calls: Call[], str: string) => {
  const c = calls.filter(([k, a]) => k === 'fillText' && a[0] === str).at(-1)
  return c && { x: Number(c[1][1]), y: Number(c[1][2]) }
}

/** Every text box (by the font, alignment and baseline in effect) and every filled rect: [x0, y0, x1, y1]. */
function boxes(calls: Call[]): { what: string; box: number[] }[] {
  let font: unknown = '10px x', align: unknown = 'start', base: unknown = 'alphabetic'
  const out: { what: string; box: number[] }[] = []
  for (const [k, a] of calls) {
    if (k === '=font') font = a[0]
    else if (k === '=textAlign') align = a[0]
    else if (k === '=textBaseline') base = a[0]
    else if (k === 'fillText' || k === 'strokeText') {
      const size = fontPx(font)
      const w = String(a[0]).length * 0.6 * size
      const x = Number(a[1]), y = Number(a[2])
      const x0 = align === 'center' ? x - w / 2 : align === 'right' || align === 'end' ? x - w : x
      const y0 = base === 'middle' ? y - size / 2 : base === 'top' ? y : y - size
      out.push({ what: `text ${a[0]}`, box: [x0, y0, x0 + w, y0 + size] })
    } else if (k === 'fillRect' || k === 'strokeRect') {
      const [x, y, w, h] = a.map(Number)
      out.push({ what: k, box: [x, y, x + w, y + h] })
    }
  }
  return out
}

describe('overlayAt', () => {
  it('is null on non-overlay beats', () => {
    expect(overlayAt(st, null, 0, 1)).toBeNull()
    expect(overlayAt(st, { e: 'hit', dmg: 1, crit: false, monsterHp: 2 }, 0.5, 1)).toBeNull()
    expect(overlayAt(st, annotate([{ ...END, total: 2 * PAY_UNIT }])[0], 0.5, 1)).toBeNull()
    expect(overlayAt(st, { ...END }, 0.5, 1)).toBeNull() // not annotated: no big win
    expect(overlayAt(st, big63, 1, 1)).toBeNull() // the beat is over: the screen has gone
  })
  it('on a big-win end beat it is { screen: "bigWin", ms, value, tier }, the tier rising past 10, 50, 200 and 1000', () => {
    const b = endOf(1200)
    const len = beatMs(b, 1)
    const plan = bigWinPlan(0, 1200, 1)
    const at = (ms: number) => overlayAt(st, b, ms / len, 1)
    expect(at(0)).toMatchObject({ screen: 'bigWin', ms: 0, value: 0, tier: -1 })
    const ups = bigWinUps(b.big, plan)
    expect(ups.map((u: any) => u.tier)).toEqual([0, 1, 2, 3])
    for (const u of ups) {
      expect(at(u.ms - 1).tier).toBe(u.tier - 1)
      expect(at(u.ms + 1).tier).toBe(u.tier)
    }
    expect(at(plan.count).value).toBe(1200)
    expect(at(len - 1)).toMatchObject({ screen: 'bigWin', value: 1200, tier: 3 })
    expect(at(1000).ms).toBeCloseTo(1000, 6)
    // 4×: the final number and tier from the start, for 3600 beat ms
    expect(overlayAt(st, b, 0, 4)).toMatchObject({ screen: 'bigWin', ms: 0, value: 1200, tier: 3 })
    expect(overlayAt(st, b, 0.5, 4).ms).toBeCloseTo(1800, 6)
  })
})

describe('createOverlay: the big win', () => {
  const plan = bigWinPlan(0, 63.2, 1)
  const ups = bigWinUps(big63.big, plan)

  it('draws BIG WIN, then MEGA WIN as the count passes 50, and the amount 63.20× at the end', () => {
    expect(ups.map((u: any) => u.tier)).toEqual([0, 1])
    const early = texts(callsAt(big63, ups[0].ms + 50).calls)
    expect(early).toContain(BIG_TIERS[0].title)
    expect(early).not.toContain(BIG_TIERS[1].title)
    const mega = texts(callsAt(big63, ups[1].ms + 50).calls)
    expect(mega).toContain('MEGA WIN')
    expect(mega).not.toContain('BIG WIN')
    // before 10×: the count only, no title
    const first = texts(callsAt(big63, 0).calls)
    expect(first).toContain('0.00×')
    expect(first.some((s) => BIG_TIERS.some((t: any) => t.title === s))).toBe(false)
    // the end: the final amount, and in the hold too
    expect(texts(callsAt(big63, plan.count).calls)).toContain('63.20×')
    expect(texts(callsAt(big63, plan.len - 1).calls)).toContain('63.20×')
    // 4×: the final amount and its tier from the first frame
    const fast = texts(callsAt(big63, 0, { speed: 4 }).calls)
    expect(fast).toContain('63.20×')
    expect(fast).toContain('MEGA WIN')
  })
  it('the amount turns pale gold at the end', () => {
    const fills = (calls: Call[]) => {
      let fill: unknown = null
      const out: unknown[] = []
      for (const [k, a] of calls) { if (k === '=fillStyle') fill = a[0]; if (k === 'fillText' && a[0] === '63.20×') out.push(fill) }
      return out
    }
    expect(fills(callsAt(big63, plan.count + 200).calls).at(-1)).toBe('#fff3b0')
    expect(fills(callsAt(big63, plan.count - 1).calls)).not.toContain('#fff3b0')
  })
  it('draws the same frame for the same arguments (seeded, no clock)', () => {
    const a = callsAt(big63, ups[1].ms + 300).calls
    const b = callsAt(big63, ups[1].ms + 300).calls
    expect(JSON.stringify(b)).toBe(JSON.stringify(a))
  })
  it('draws nothing outside the canvas at 390×844, 844×390 and 320×568, with the longest title and amount', () => {
    for (const [w, h] of [[390, 844], [844, 390], [320, 568]]) {
      for (const x of [63.2, 2275.4, 4999.99]) {
        const b = endOf(x)
        const p = bigWinPlan(0, x, 1)
        for (const ms of [0, ...bigWinUps(b.big, p).map((u: any) => u.ms + 120), p.count, p.count + 150, p.len - 1]) {
          const { calls } = callsAt(b, ms, { w, h })
          const out = boxes(calls).filter(({ box: [x0, y0, x1, y1] }) => x0 < -0.5 || y0 < -0.5 || x1 > w + 0.5 || y1 > h + 0.5)
          expect(out, `${w}x${h} ${x}× at ${ms} ms`).toEqual([])
        }
      }
    }
  })
  it('the rays are pixel style: hard-edged blocks (no smooth polygons), turning with the beat ms', () => {
    const b = endOf(1200)
    const up = bigWinUps(b.big, bigWinPlan(0, 1200, 1))[0]
    const at = (ms: number) => callsAt(b, ms, { w: 390, h: 844 }).calls
    const calls = at(up.ms + 500)
    expect(calls.filter(([k]) => k === 'lineTo' || k === 'arc' || k === 'fill').length).toBe(0)
    // the blocks of the BIG WIN rays' colours, drawn at the rays' alpha
    let alpha = 1, fillStyle: unknown = null, blocks = 0
    const stack: number[] = []
    for (const [k, a] of calls) {
      if (k === 'save') stack.push(alpha)
      if (k === 'restore') alpha = stack.pop() ?? 1
      if (k === '=globalAlpha') alpha = Number(a[0])
      if (k === '=fillStyle') fillStyle = a[0]
      if (k === 'fillRect' && alpha === 0.2 && (fillStyle === '#ffd04a' || fillStyle === '#ff9a2a')) blocks++
    }
    expect(blocks).toBeGreaterThan(100)
    // they turn: a later frame lays its blocks out differently
    const rects = (c: Call[]) => JSON.stringify(c.filter(([k]) => k === 'fillRect').slice(0, 300))
    expect(rects(at(up.ms + 1500))).not.toBe(rects(calls)) // a third of a ray slot on
  })
  it('active is true only while a screen shows', () => {
    const calls: Call[] = []
    const o = createOverlay(fakeCanvas(390, 844, calls), { reducedMotion: false })
    expect(o.active).toBe(false)
    o.render(st, big63, 0.3, 1)
    expect(o.active).toBe(true)
    o.render(st, big63, 1, 1)
    expect(o.active).toBe(false)
    o.render(st, big63, 0.3, 1)
    o.render(st, { e: 'hit', dmg: 1, crit: false, monsterHp: 2 }, 0.5, 1)
    expect(o.active).toBe(false)
    o.render(st, big63, 0.3, 1)
    o.render(st, null, 0, 1)
    expect(o.active).toBe(false)
  })
  it('under reduced motion a tier-up draws no flash fill and no shake offset; the pop, the count and the rain still play', () => {
    const b = endOf(1200)
    const p = bigWinPlan(0, 1200, 1)
    const epic = bigWinUps(b.big, p).find((u: any) => u.tier === 2)
    /** Full-canvas fills in a flash colour (white or gold) after the veil. */
    const flashes = (calls: Call[], w: number, h: number) => {
      let fill: unknown = null
      const out: unknown[] = []
      for (const [k, a] of calls) {
        if (k === '=fillStyle') fill = a[0]
        if (k === 'fillRect' && Number(a[0]) <= 0 && Number(a[1]) <= 0 && Number(a[2]) >= w && Number(a[3]) >= h && /^#f/i.test(String(fill))) out.push(fill)
      }
      return out
    }
    const title = 'EPIC WIN'
    const centre = (calls: Call[]) => lastAt(calls, title)!.x
    // with motion: the white flash at the tier-up and a shake moving the title off its centre
    const moving = [40, 80, 120, 160, 200].map((d) => callsAt(b, epic.ms + d, { w: 390, h: 844 }).calls)
    expect(flashes(moving[0], 390, 844)).toContain('#ffffff')
    expect(moving.some((c) => centre(c) !== 195)).toBe(true)
    const goldEnd = callsAt(b, p.count + 40, { w: 390, h: 844 }).calls
    expect(flashes(goldEnd, 390, 844)).toContain('#ffd04a')
    // reduced: neither, at any of those frames, nor the end's gold flash
    const still = [40, 80, 120, 160, 200].map((d) => callsAt(b, epic.ms + d, { w: 390, h: 844, reducedMotion: true }).calls)
    for (const c of still) {
      expect(flashes(c, 390, 844)).toEqual([])
      expect(centre(c)).toBe(195)
    }
    expect(flashes(callsAt(b, p.count + 40, { w: 390, h: 844, reducedMotion: true }).calls, 390, 844)).toEqual([])
    // the rest plays: the title, the count and the rain's coins (rects) are there
    const r = callsAt(b, epic.ms + 120, { w: 390, h: 844, reducedMotion: true }).calls
    expect(texts(r)).toContain(title)
    expect(r.filter(([k]) => k === 'fillRect').length).toBeGreaterThan(50)
  })
})
