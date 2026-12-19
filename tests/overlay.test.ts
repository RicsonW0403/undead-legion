// The full-screen overlay (src/overlay.js) under Node: the scene tests' fake canvas, whose 2D context records calls.
import { describe, expect, it } from 'vitest'
import { PAY_UNIT, RULES } from '../server/legion-rules.ts'
// @ts-expect-error plain JS module without types
import { annotate, beatMs, BIG_TIERS, bigWinPlan, bigWinUps, initialState, maxWinBolts, RESULT, treasureSteps } from '../src/playback.js'
// @ts-expect-error plain JS module without types
import { S } from '../src/strings.js'
// @ts-expect-error plain JS module without types
import { mult } from '../src/format.js'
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
  // a gradient keeps its colour stops, so a check can read a title's colours
  const gradient = () => { const g = { stops: [] as unknown[][], addColorStop: (at: number, c: string) => { g.stops.push([at, c]) } }; return g }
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
    // 4×: no short cut (Task 4b): the big win counts in full, the same screen at every speed
    expect(overlayAt(st, b, 0, 4)).toMatchObject({ screen: 'bigWin', ms: 0, value: 0, tier: -1 })
    expect(overlayAt(st, b, 0.5, 4)).toEqual(overlayAt(st, b, 0.5, 1))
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
    // 4×: the same count as 1× (Task 4b: the big win always counts in full)
    const fast = texts(callsAt(big63, 0, { speed: 4 }).calls)
    expect(fast).toContain('0.00×')
    expect(fast).not.toContain('63.20×')
    expect(JSON.stringify(callsAt(big63, ups[1].ms + 50, { speed: 4 }).calls)).toBe(JSON.stringify(callsAt(big63, ups[1].ms + 50).calls))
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

describe('MAX WIN (a capped round)', () => {
  const CAP = { e: 'end', total: 5000 * PAY_UNIT, normal: 0, feature: 5000 * PAY_UNIT, capped: true, spent: PAY_UNIT }
  const max = annotate([CAP])[0]
  const max2300 = annotate([{ ...CAP, total: 2300 * PAY_UNIT }])[0]
  const TITLES = [S.maxWinTitle, S.maxWinRibbon, S.maxWinReached]
  /** Full-canvas fills in a flash colour (white or gold). */
  const flashes = (calls: Call[], w: number, h: number) => {
    let fill: unknown = null
    const out: unknown[] = []
    for (const [k, a] of calls) {
      if (k === '=fillStyle') fill = a[0]
      if (k === 'fillRect' && Number(a[0]) <= 0 && Number(a[1]) <= 0 && Number(a[2]) >= w && Number(a[3]) >= h && /^#f/i.test(String(fill))) out.push(fill)
    }
    return out
  }
  /** The rects filled in `color`. */
  const rectsOf = (calls: Call[], color: string) => {
    let fill: unknown = null
    const out: number[][] = []
    for (const [k, a] of calls) {
      if (k === '=fillStyle') fill = a[0]
      if (k === 'fillRect' && fill === color) out.push(a.map(Number))
    }
    return out
  }

  it('overlayAt: a capped end beat is { screen: "maxWin", ms, value, to }, its count racing to the cap', () => {
    const len = beatMs(max, 1)
    expect(len).toBe(13_500)
    expect(overlayAt(st, max, 0, 1)).toMatchObject({ screen: 'maxWin', ms: 0, value: 0, to: 5000 })
    expect(overlayAt(st, max, 2700 / len, 1)).toMatchObject({ screen: 'maxWin', value: 4375 })
    expect(overlayAt(st, max, 3500 / len, 1)).toMatchObject({ screen: 'maxWin', value: 5000 })
    expect(overlayAt(st, max, 0.5, 4).ms).toBeCloseTo(6750, 6)
    expect(overlayAt(st, max, 1, 1)).toBeNull()
    expect(overlayAt(st, CAP, 0.5, 1)).toBeNull() // not annotated
    expect(overlayAt(st, max, 0.5, 1).screen).not.toBe('bigWin')
  })
  it('the count reads round(to · (1 − (1 − k)³)) with en-US grouping and "×", and "5,000×" from 3500 ms', () => {
    expect(texts(callsAt(max, 1900).calls)).toContain('0×')
    expect(texts(callsAt(max, 2700).calls)).toContain('4,375×')
    for (const ms of [3500, 3520, 6000, 13_499]) expect(texts(callsAt(max, ms).calls), `${ms}`).toContain('5,000×')
    expect(texts(callsAt(max, 3320).calls)).toContain('4,993×') // still counting
    expect(texts(callsAt(max, 3320).calls)).not.toContain('5,000×')
    expect(texts(callsAt(max2300, 3500).calls)).toContain('2,300×')
    expect(texts(callsAt(max, 1590).calls).some((s) => s.endsWith('×'))).toBe(false) // no plaque before 1600
  })
  it('"MAX WIN" is drawn from 750 ms, "THE LEGION CONQUERS" from 1300 and "MAXIMUM WIN REACHED" from 1600', () => {
    const shown = (ms: number) => TITLES.filter((s: string) => texts(callsAt(max, ms).calls).includes(s))
    expect(shown(0)).toEqual([])
    expect(shown(740)).toEqual([])
    expect(shown(750)).toEqual([S.maxWinTitle])
    expect(shown(1290)).toEqual([S.maxWinTitle])
    expect(shown(1300)).toEqual([S.maxWinTitle, S.maxWinRibbon])
    expect(shown(1590)).toEqual([S.maxWinTitle, S.maxWinRibbon])
    expect(shown(1600)).toEqual(TITLES)
    expect(shown(13_499)).toEqual(TITLES)
    expect(TITLES).toEqual(['MAX WIN', 'THE LEGION CONQUERS', 'MAXIMUM WIN REACHED'])
  })
  it('flashes white at 750, gold at 1080 and white at 3500, and shakes; under reduced motion no flash fill and no shake offset', () => {
    const W = 390, H = 844
    expect(flashes(callsAt(max, 770, { w: W, h: H }).calls, W, H)).toContain('#ffffff')
    expect(flashes(callsAt(max, 1100, { w: W, h: H }).calls, W, H)).toContain('#ffd04a')
    expect(flashes(callsAt(max, 3520, { w: W, h: H }).calls, W, H)).toContain('#ffffff')
    const centre = (calls: Call[], s: string) => lastAt(calls, s)!.x
    const moving = [1350, 1400, 3570, 3620, 3720].map((ms) => callsAt(max, ms, { w: W, h: H }).calls)
    expect(moving.some((c) => centre(c, S.maxWinTitle) !== W / 2)).toBe(true)
    for (const ms of [770, 850, 950, 1100, 1150, 1250, 1350, 1400, 3520, 3570, 3620, 3720, 3820]) {
      const c = callsAt(max, ms, { w: W, h: H, reducedMotion: true }).calls
      expect(flashes(c, W, H), `${ms}`).toEqual([])
      expect(centre(c, S.maxWinTitle), `${ms}`).toBe(W / 2)
    }
    // the rest plays: the slam, the count, the rays and the rain
    const r = callsAt(max, 3820, { w: W, h: H, reducedMotion: true }).calls
    expect(texts(r)).toEqual(expect.arrayContaining([...TITLES, '5,000×']))
    expect(texts(callsAt(max, 850, { reducedMotion: true }).calls)).toContain(S.maxWinTitle)
    expect(r.filter(([k]) => k === 'fillRect').length).toBeGreaterThan(300)
  })
  it('lightning: a 60 ms step with bolts draws them (under reduced motion too: a bolt is not a full-screen flash)', () => {
    const on = Array.from({ length: 40 }, (_, k) => k).filter((k) => k * 60 >= 200 && k * 60 < 720 && maxWinBolts(max, k))
    const off = Array.from({ length: 40 }, (_, k) => k).filter((k) => k * 60 >= 200 && k * 60 < 720 && !maxWinBolts(max, k))
    expect(on.length).toBeGreaterThan(0)
    expect(off.length).toBeGreaterThan(0)
    const pale = (k: number, reducedMotion: boolean) => rectsOf(callsAt(max, k * 60 + 10, { reducedMotion }).calls, '#fff6c8').length
    for (const rm of [false, true]) expect(pale(on[0], rm) - pale(off[0], rm)).toBeGreaterThan(40)
  })
  it('draws the same frame for the same arguments (seeded, no clock)', () => {
    for (const ms of [300, 900, 2500, 4000]) expect(JSON.stringify(callsAt(max, ms).calls)).toBe(JSON.stringify(callsAt(max, ms).calls))
  })
  it('once the slam has landed, nothing drawn leaves the canvas at 390×844, 844×390 and 320×568; the count stays in its plaque, the ribbon\'s words in the ribbon', () => {
    for (const [w, h] of [[390, 844], [844, 390], [320, 568]]) {
      for (const b of [max, max2300]) {
        for (const ms of [1300, 1350, 1450, 1550, 1650, 1800, 2020, 2700, 3500, 3520, 3570, 3620, 3640, 3820, 6000, 13_499]) {
          const { calls } = callsAt(b, ms, { w, h })
          const all = boxes(calls)
          const out = all.filter(({ box: [x0, y0, x1, y1] }) => x0 < -0.5 || y0 < -0.5 || x1 > w + 0.5 || y1 > h + 0.5)
          expect(out, `${w}x${h} ${b.max.to}× at ${ms} ms`).toEqual([])
          if (ms < 2010) continue // the pops have settled
          const inside = ([x0, y0, x1, y1]: number[], [a0, b0, a1, b1]: number[]) => x0 >= a0 - 0.5 && y0 >= b0 - 0.5 && x1 <= a1 + 0.5 && y1 <= b1 + 0.5
          const [top] = rectsOf(calls, '#3a0606'), [bottom] = rectsOf(calls, '#1a0202')
          const panel = [top[0], top[1], top[0] + top[2], bottom[1] + bottom[3]]
          const count = all.filter((x) => x.what.startsWith('text ') && x.what.endsWith('×'))
          expect(count.length).toBeGreaterThan(0)
          for (const c of count) expect(inside(c.box, panel), `${w}x${h} ${c.what} in ${panel} at ${ms}`).toBe(true)
          const ribs = rectsOf(calls, '#a00a0a').map((r) => [r[0], r[1], r[0] + r[2], r[1] + r[3]])
          const words = all.filter((x) => x.what === `text ${S.maxWinRibbon}`)
          expect(words.length).toBeGreaterThan(0)
          for (const c of words) expect(ribs.some((r) => inside(c.box, r)), `${w}x${h} ribbon at ${ms}`).toBe(true)
        }
      }
    }
  })
  it('the gold glows lie behind the crown, the ribbon and the title, each as large as its gradient (no cut edge)', () => {
    for (const [w, h] of [[1170, 2532], [2532, 1170], [960, 1704]]) {
      const { calls } = callsAt(max, 5000, { w, h })
      // each gold glow: its gradient's circle, and the rect filled with it
      const glows: { x: number; y: number; r: number; rect: number[]; at: number }[] = []
      let g: any = null
      calls.forEach(([k, a], i) => {
        if (k === 'createRadialGradient') g = { x: Number(a[0]), y: Number(a[1]), r: Number(a[5]) }
        else if (k === 'fillRect' && g) {
          let j = i
          while (calls[j][0] !== '=fillStyle') j--
          const stops = (calls[j][1][0] as any)?.stops
          if (stops && String(stops[0][1]).startsWith('rgba(255, 208, 74')) glows.push({ ...g, rect: a.map(Number), at: i })
          g = null
        }
      })
      const tag = `${w}x${h}`
      expect(glows, tag).toHaveLength(3) // the title's, the plaque's, the crown's
      for (const { x, y, r, rect: [rx, ry, rw, rh] } of glows) {
        expect(rx, tag).toBeLessThanOrEqual(Math.max(0, Math.ceil(x - r)))
        expect(ry, tag).toBeLessThanOrEqual(Math.max(0, Math.ceil(y - r)))
        expect(rx + rw, tag).toBeGreaterThanOrEqual(Math.min(w, Math.floor(x + r)))
        expect(ry + rh, tag).toBeGreaterThanOrEqual(Math.min(h, Math.floor(y + r)))
      }
      const crown = calls.findIndex(([k, a]) => k === '=fillStyle' && a[0] === '#2a1400')
      const ribbon = calls.findIndex(([k, a]) => k === 'fillText' && a[0] === S.maxWinRibbon)
      const title = calls.findIndex(([k, a]) => k === 'fillText' && a[0] === S.maxWinTitle)
      for (const at of [crown, ribbon, title]) expect(Math.max(...glows.map((x) => x.at)), tag).toBeLessThan(at)
    }
  })
  it("the fire's columns meet: no gap and no overlap between two, at a phone's pixel ratio", () => {
    for (const [w, h] of [[1170, 2532], [2532, 1170], [960, 1704], [390, 844]]) {
      const cols = rectsOf(callsAt(max, 5000, { w, h }).calls, '#ff6a1a').sort((a, b) => a[0] - b[0])
      expect(cols.length, `${w}x${h}`).toBeGreaterThan(50)
      expect(cols[0][0]).toBe(0)
      expect(cols.at(-1)![0] + cols.at(-1)![2]).toBe(w)
      cols.slice(1).forEach((c, i) => expect(c[0], `${w}x${h} column ${i + 1}`).toBe(cols[i][0] + cols[i][2]))
    }
  })
  it('active while it shows; gone when the beat ends', () => {
    const o = createOverlay(fakeCanvas(390, 844, []), { reducedMotion: false })
    o.render(st, max, 0.5, 2)
    expect(o.active).toBe(true)
    o.render(st, max, 1, 2)
    expect(o.active).toBe(false)
  })
})

describe('the Feature result (Part 3 Task 3)', () => {
  /** An annotated exitFeature: a Feature Spin from 0 winning `slain` pay units from kills, then the Giant's pay. */
  function exitBeat({ cleared = true, slain = 734_000, kills = 35, bossHp = 0 as number | null, max = 26_090, quota = 35, spent = PAY_UNIT } = {}) {
    const ev: any[] = [{ e: 'enterFeature', tier: 3 }, { e: 'kill', pay: slain, total: slain, streak: 1, mult: 100 }]
    let total = slain
    if (cleared) { total += 22_020_000; ev.push({ e: 'bossFall', prize: 11_010_000, treasure: 200, pay: 22_020_000, total }) }
    ev.push({ e: 'exitFeature', cleared, kills, quota, bossHp: cleared ? 0 : bossHp, bossMaxHp: bossHp == null ? null : max })
    ev.push({ e: 'end', total, normal: 0, feature: total, capped: false, spent })
    return annotate(ev).find((e: any) => e.e === 'exitFeature')
  }
  const cleared = exitBeat()
  const failed = exitBeat({ cleared: false, bossHp: 3_210 })
  const short = exitBeat({ cleared: false, bossHp: null, kills: 12, slain: 45_000 })
  const bigLen = (b: any, speed = 1) => (b.result.big ? bigWinPlan(b.result.big.from, b.result.big.to, speed).len : 0)
  /** The calls of one render `ms` beat ms into the result (after its big win, if any). */
  const resultCalls = (b: any, ms: number, opts: any = {}) => callsAt(b, bigLen(b, opts.speed) + ms, opts)
  const shown = (b: any, ms: number, opts: any = {}) => texts(resultCalls(b, ms, opts).calls)
  /** The fillStyle in effect at the last fillText of `str`. */
  const styleOf = (calls: Call[], str: string) => {
    let fill: unknown = null, out: unknown = undefined
    for (const [k, a] of calls) { if (k === '=fillStyle') fill = a[0]; if (k === 'fillText' && a[0] === str) out = fill }
    return out as any
  }
  /** The fillStyle at each fillText of `str`, in order, but the #07040a outline's. */
  const stylesOf = (calls: Call[], str: string) => {
    let fill: unknown = null
    const out: unknown[] = []
    for (const [k, a] of calls) { if (k === '=fillStyle') fill = a[0]; if (k === 'fillText' && a[0] === str && fill !== '#07040a') out.push(fill) }
    return out
  }
  /** Full-canvas fills in a plain colour (the veil is a gradient): the flashes. */
  const flashFills = (calls: Call[], w: number, h: number) => {
    let fill: unknown = null
    const out: unknown[] = []
    for (const [k, a] of calls) {
      if (k === '=fillStyle') fill = a[0]
      if (k === 'fillRect' && typeof fill === 'string' && Number(a[0]) <= 0 && Number(a[1]) <= 0 && Number(a[2]) >= w && Number(a[3]) >= h) out.push(fill)
    }
    return out
  }

  it('overlayAt: the big win first (10× or more), then the result from its own 0; none on a V6.1 exitFeature or once the beat is over', () => {
    expect(cleared.result.big).toEqual({ from: 0, to: 2275.4 })
    const len = beatMs(cleared, 1)
    const b = bigLen(cleared)
    expect(overlayAt(st, cleared, 100 / len, 1)).toMatchObject({ screen: 'bigWin', big: { from: 0, to: 2275.4 } })
    expect(overlayAt(st, cleared, (b - 1) / len, 1)).toMatchObject({ screen: 'bigWin', value: 2275.4, tier: 3 })
    const r = overlayAt(st, cleared, (b + 600) / len, 1)
    expect(r.screen).toBe('result')
    expect(r.ms).toBeCloseTo(600, 6)
    expect(overlayAt(st, cleared, 1, 1)).toBeNull()
    // no big win under 10×: the result from the beat's start
    expect(short.result.big).toBeNull()
    expect(overlayAt(st, short, 0, 1)).toMatchObject({ screen: 'result', ms: 0 })
    expect(overlayAt(st, short, 0.5, 4).ms).toBeCloseTo(RESULT.failed.end / 2, 6)
    expect(overlayAt(st, { e: 'exitFeature' }, 0.5, 1)).toBeNull()
    expect(overlayAt(st, { e: 'exitFeature', cleared: true, kills: 1, quota: 1, bossHp: 0, bossMaxHp: 1 }, 0.5, 1)).toBeNull() // not annotated
  })
  it('cleared: BOSS DEFEATED, the rows in turn, the treasure flipping then ×2, BOSS TOTAL, TOTAL WIN counting to 2,275.40×, then COLLECT', () => {
    expect(shown(cleared, 300)).toContain('BOSS DEFEATED')
    expect(shown(cleared, 499)).not.toContain('MONSTERS SLAIN · 35')
    expect(shown(cleared, 600)).toEqual(expect.arrayContaining(['BOSS DEFEATED', 'MONSTERS SLAIN · 35', '73.40×']))
    expect(shown(cleared, 600)).not.toContain('BOSS REWARD')
    expect(shown(cleared, 900)).toEqual(expect.arrayContaining(['BOSS REWARD', '1,101×']))
    expect(shown(cleared, 900)).not.toContain("GIANT'S TREASURE")
    // the flip: ×1, ×1.5, ×2, ×3, ×5 in turn, then the real ×2
    const steps = treasureSteps()
    const flips = steps.map((at: number) => shown(cleared, at + 5).find((x) => /^×/.test(x)))
    expect(flips).toEqual(['×1', '×1.5', '×2', '×3', '×5', '×1', '×1.5', '×2', '×3', '×5', '×1', '×1.5', '×2', '×3'])
    expect(shown(cleared, 1300)).toContain("GIANT'S TREASURE")
    expect([...new Set(shown(cleared, 2610).filter((x) => /^×/.test(x)))]).toEqual(['×2'])
    expect(styleOf(resultCalls(cleared, 2610).calls, '×2')).toBe('#b46aff')
    expect(shown(cleared, 2999)).not.toContain('BOSS TOTAL')
    expect(shown(cleared, 3070)).toEqual(expect.arrayContaining(['BOSS TOTAL', '2,202×']))
    expect(shown(cleared, 3349)).not.toContain('TOTAL WIN')
    const counting = shown(cleared, 4000)
    expect(counting).toContain('TOTAL WIN')
    expect(counting).not.toContain('2,275.40×')
    expect(shown(cleared, 5150)).toContain('2,275.40×')
    expect(shown(cleared, 5349)).not.toContain('COLLECT')
    for (const ms of [5350, 7000, 8349]) expect(shown(cleared, ms), `${ms}`).toEqual(expect.arrayContaining(['COLLECT', '2,275.40×', 'BOSS DEFEATED', '2,202×']))
    // the rows' labels are muted, their numbers gold
    const c = resultCalls(cleared, 7000).calls
    expect(styleOf(c, 'MONSTERS SLAIN · 35')).toBe('#a89fb8')
    expect(styleOf(c, '73.40×')).toBe('#ffd04a')
    // the title's gradient is gold
    expect(styleOf(c, 'BOSS DEFEATED').stops.map((x: any) => x[1])).toContain('#ffd04a')
  })
  it('under rules with other Treasure values the flip shows only those, then the real one', () => {
    const custom = { ...RULES, boss: { ...RULES.boss, treasure: [{ value: 400, weight: 500000 }, { value: 120, weight: 400000 }, { value: 200, weight: 100000 }] } }
    const ev: any[] = [{ e: 'enterFeature', tier: 3 }, { e: 'kill', pay: 734_000, total: 734_000, streak: 1, mult: 100 },
      { e: 'bossFall', prize: 11_010_000, treasure: 200, pay: 22_020_000, total: 22_754_000 },
      { e: 'exitFeature', cleared: true, kills: 35, quota: 35, bossHp: 0, bossMaxHp: 26_090 },
      { e: 'end', total: 22_754_000, normal: 0, feature: 22_754_000, capped: false, spent: PAY_UNIT }]
    const b = annotate(ev, custom).find((e: any) => e.e === 'exitFeature')
    const flips = treasureSteps().map((at: number) => shown(b, at + 5).find((x) => /^×/.test(x)))
    expect(flips.every((x: string) => ['×1.2', '×2', '×4'].includes(x)), flips.join(' ')).toBe(true)
    expect(new Set(flips)).toEqual(new Set(['×1.2', '×2', '×4']))
    expect([...new Set(shown(b, RESULT.cleared.flip[1] + 10).filter((x) => /^×/.test(x)))]).toEqual(['×2'])
  })
  it('failed: THE LEGION FALLS in grey-red, MONSTERS SLAIN, the dimmed BOSS or KILLS row, TOTAL WIN, then COLLECT', () => {
    expect(failed.result.big).toEqual({ from: 0, to: 73.4 })
    const c = resultCalls(failed, 3500).calls
    const t = texts(c)
    expect(t).toEqual(expect.arrayContaining(['THE LEGION FALLS', 'MONSTERS SLAIN · 35', '73.40×', 'BOSS · 3,210 / 26,090 HP LEFT', 'TOTAL WIN', '73.40×', 'COLLECT']))
    expect(t).not.toContain('BOSS DEFEATED')
    expect(t.some((x) => /REWARD|TREASURE|BOSS TOTAL/.test(x))).toBe(false)
    const stops = styleOf(c, 'THE LEGION FALLS').stops.map((x: any) => x[1])
    expect(stops[0]).toBe('#d8d0d8')
    expect(stops.at(-1)).toBe('#a0302a')
    expect(styleOf(c, 'BOSS · 3,210 / 26,090 HP LEFT')).toBe('#a89fb8')
    expect(styleOf(c, 'MONSTERS SLAIN · 35')).toBe('#a89fb8')
    expect(stylesOf(c, '73.40×')[0]).toBe('#a89fb8') // the rows are muted (the first 73.40× is the row's, the last TOTAL WIN's)
    // by ms
    expect(shown(failed, 849)).not.toContain('BOSS · 3,210 / 26,090 HP LEFT')
    expect(shown(failed, 1199)).not.toContain('TOTAL WIN')
    expect(shown(failed, 3000)).toContain('73.40×')
    expect(shown(failed, 3199)).not.toContain('COLLECT')
    expect(shown(failed, 3200)).toContain('COLLECT')
    // the kills short of the quota
    expect(shown(short, 2000)).toEqual(expect.arrayContaining(['THE LEGION FALLS', 'MONSTERS SLAIN · 12', 'KILLS 12 / 35']))
    expect(texts(callsAt(short, 0).calls)).toContain('THE LEGION FALLS') // no big win before it: the result from 0
  })
  it('the panel and every number in it fit at 390×844, 844×390 and 320×568: nothing leaves the canvas, each row stays in its panel, label and number apart', () => {
    const huge = exitBeat({ cleared: false, bossHp: 26_090, max: 26_090, slain: 12_345_600, kills: 1_234 })
    const rich = exitBeat({ slain: 49_999_900, kills: 35 }) // 4,999.99× of kills, 7,201.99× in all
    for (const [w, h] of [[390, 844], [844, 390], [320, 568]]) {
      for (const b of [cleared, failed, short, huge, rich]) {
        const T = RESULT[b.result.cleared ? 'cleared' : 'failed']
        for (const ms of [0, 250, 520, 900, 1300, 2000, 3140, 3300, 3700, 4200, T.total[1], T.total[1] + 100, T.collect + 50, T.end - 1]) {
          if (ms >= T.end) continue
          const { calls } = resultCalls(b, ms, { w, h })
          const all = boxes(calls)
          const out = all.filter(({ box: [x0, y0, x1, y1] }) => x0 < -0.5 || y0 < -0.5 || x1 > w + 0.5 || y1 > h + 0.5)
          expect(out, `${w}x${h} ${b.result.win}× at ${ms} ms`).toEqual([])
        }
        // settled (no pop, no bump): every row's label and number inside the panel's inside, the number right of the label
        const ms = T.end - 1
        const { calls } = resultCalls(b, ms, { w, h })
        const all = boxes(calls)
        let fill: unknown = null
        const panels: number[][] = []
        for (const [k, a] of calls) {
          if (k === '=fillStyle') fill = a[0]
          if (k === 'fillRect' && fill === '#1a0f2a') panels.push([Number(a[0]), Number(a[1]), Number(a[0]) + Number(a[2]), Number(a[1]) + Number(a[3])])
        }
        const panel = panels.sort((p, q) => (q[2] - q[0]) * (q[3] - q[1]) - (p[2] - p[0]) * (p[3] - p[1]))[0]
        expect(panel, `${w}x${h} a panel`).toBeTruthy()
        const inside = ([x0, y0, x1, y1]: number[]) => x0 >= panel[0] - 0.5 && y0 >= panel[1] - 0.5 && x1 <= panel[2] + 0.5 && y1 <= panel[3] + 0.5
        const r = b.result
        const labels = [S.resultSlain(r.slain.n), ...(r.cleared ? [S.resultReward, S.resultTreasure, S.resultBossTotal]
          : [r.left.hp != null ? S.resultBossLeft(r.left.hp, r.left.max) : S.resultKills(r.left.kills, r.left.quota)]), S.resultTotal]
        const nums = all.filter((x) => x.what.startsWith('text ') && /[×]$|^text ×/.test(x.what) && inside(x.box))
        for (const l of labels) {
          const lb = all.filter((x) => x.what === `text ${l}`).at(-1)
          expect(lb && inside(lb.box), `${w}x${h} ${l} in the panel`).toBe(true)
          // the number on its row (overlapping it vertically) starts right of the label's end
          const row = nums.filter((n) => n.box[1] < lb!.box[3] && n.box[3] > lb!.box[1])
          for (const n of row) expect(n.box[0] >= lb!.box[2] - 0.5, `${w}x${h} ${l} | ${n.what}`).toBe(true)
        }
        const total = all.filter((x) => x.what === `text ${mult(Math.round(r.win * PAY_UNIT))}`).at(-1)
        expect(total && inside(total.box), `${w}x${h} ${r.win}× TOTAL WIN in the panel`).toBe(true)
      }
    }
  })
  it('reduced motion: no flash fill and no shake; the rows, the flips and the count still play', () => {
    const W = 390, H = 844
    const settle = RESULT.cleared.flip[1]
    // with motion: the treasure's purple flash as it settles
    expect(flashFills(resultCalls(cleared, settle + 40, { w: W, h: H }).calls, W, H).length).toBeGreaterThan(0)
    for (const ms of [0, 100, 300, 520, settle + 10, settle + 40, settle + 120, RESULT.cleared.total[1] + 20, RESULT.cleared.total[1] + 100]) {
      const c = resultCalls(cleared, ms, { w: W, h: H, reducedMotion: true }).calls
      expect(flashFills(c, W, H), `${ms}`).toEqual([])
      expect(lastAt(c, 'BOSS DEFEATED')!.x, `${ms}`).toBe(W / 2)
    }
    const flipping = shown(cleared, treasureSteps()[3] + 5, { reducedMotion: true })
    expect(flipping).toContain('×3')
    expect(shown(cleared, 4500, { reducedMotion: true })).toContain('TOTAL WIN')
    expect(shown(cleared, 600, { reducedMotion: true })).toContain('MONSTERS SLAIN · 35')
  })
  it('draws the same frame for the same arguments; active while it shows, gone when the beat ends', () => {
    for (const ms of [300, 1500, 3200, 5700]) expect(JSON.stringify(resultCalls(cleared, ms).calls)).toBe(JSON.stringify(resultCalls(cleared, ms).calls))
    const o = createOverlay(fakeCanvas(390, 844, []), { reducedMotion: false })
    o.render(st, short, 0.5, 1)
    expect(o.active).toBe(true)
    o.render(st, short, 1, 1)
    expect(o.active).toBe(false)
  })
  it('after a big win the result\'s veil is fully on from its first frame (the scene never shows through)', () => {
    const W = 390, H = 844
    const c = resultCalls(cleared, 0, { w: W, h: H }).calls
    // the veil: a full-canvas fill at globalAlpha 1 before anything else
    let alpha = 1
    const stack: number[] = []
    let veil = false
    for (const [k, a] of c) {
      if (k === 'save') stack.push(alpha)
      if (k === 'restore') alpha = stack.pop() ?? 1
      if (k === '=globalAlpha') alpha = Number(a[0])
      if (k === 'fillRect') { veil = Number(a[0]) <= 0 && Number(a[1]) <= 0 && Number(a[2]) >= W && Number(a[3]) >= H && alpha === 1; break }
    }
    expect(veil).toBe(true)
  })
})

describe('the enhancement wheel (Part 3 Task 8)', () => {
  const TAU = Math.PI * 2
  const deg = (r: number) => (r * 180) / Math.PI
  const hero = (id: number, extra: object = {}) =>
    ({ id, type: 1, level: 1, hp: 2_304, atk: 1_056, hpMult: 600, atkMult: 800, strength: 120, revived: false, ...extra })
  /** A later soldier's beat as in a round older than the shared power-up (2026-12-19), when each drew its own: with its own wheel. */
  const own = (b: any) => { if (!b.power?.shared) return b; const { shared: _, ...power } = b.power; return { ...b, power } }
  /** A Feature Spin of `tier` opening with soldier 1 (`extra`), then soldier 2 taking over: [full summon, short takeover]. */
  const wheels = (tier: number, extra: object = {}, rules?: any) => {
    const a = annotate([{ e: 'enterFeature', tier }, { e: 'legion', tier, count: 2, strength: 120 },
      { e: 'summon', world: 'feature', soldier: hero(1, extra), queued: false }, { e: 'summon', world: 'feature', soldier: hero(2, extra), queued: true },
      { e: 'fall', soldier: 1 }, { e: 'takeover', soldier: 2 }], rules)
    return [{ e: 'empower', world: 'feature', soldier: a[2].soldier, power: a[2].power }, own(a[5])]
  }
  const [full, short] = wheels(3)
  const at = (beat: any, ms: number, speed = 1) => overlayAt(st, beat, ms / beatMs(beat, speed), speed)
  /** The wedge under the pointer (at the bottom, +90°) of a ring { wedges, rot }. */
  const pointerOf = (ring: any) => {
    const a = (((Math.PI / 2 - ring.rot) % TAU) + TAU) % TAU
    return ring.wedges.findIndex((w: any) => w.a0 <= a && a < w.a1)
  }

  it("two rings whose wedges sum to the table's odds per value (±0.5°): tier 1 is 60 / 25 / 10 / 5 % for ×2 / ×4 / ×6 / ×8", () => {
    const [t1] = wheels(1, { atkMult: 200, hpMult: 400 })
    expect(t1.power.table).toEqual([[2, 600_000], [4, 250_000], [6, 100_000], [8, 50_000]])
    for (const tier of [1, 2, 3]) {
      const [b] = wheels(tier, { atkMult: 400, hpMult: 400 })
      const o = at(b, 500)
      expect(o).toMatchObject({ screen: 'wheel', tier })
      const total = b.power.table.reduce((n: number, [, w]: number[]) => n + w, 0)
      for (const ring of [o.outer, o.inner]) {
        expect(deg(ring.wedges.at(-1).a1 - ring.wedges[0].a0)).toBeCloseTo(360, 6)
        for (const [v, w] of b.power.table) {
          const sum = ring.wedges.filter((x: any) => x.v === v).reduce((n: number, x: any) => n + deg(x.a1 - x.a0), 0)
          expect(Math.abs(sum - (360 * w) / total), `tier ${tier} ×${v}`).toBeLessThanOrEqual(0.5)
        }
      }
    }
    // tier 1: 216°, 90°, 36°, 18°
    const o = at(t1, 500)
    const of = (v: number) => o.outer.wedges.filter((x: any) => x.v === v).reduce((n: number, x: any) => n + deg(x.a1 - x.a0), 0)
    expect([of(2), of(4), of(6), of(8)].map((d) => Math.round(d))).toEqual([216, 90, 36, 18])
  })

  it("the demo's SPLIT, ORDER_O and ORDER_I for the default tables; any other table one wedge per value, in value order", () => {
    const order = (tier: number, ring: 'outer' | 'inner', rules?: any, extra: object = { atkMult: 400, hpMult: 400 }) =>
      at(wheels(tier, extra, rules)[0], 500)[ring].wedges.map((w: any) => w.v)
    expect(order(1, 'outer')).toEqual([2, 4, 2, 6, 2, 4, 2, 8])
    expect(order(1, 'inner')).toEqual([2, 6, 4, 2, 8, 2, 4, 2])
    expect(order(2, 'outer')).toEqual([4, 2, 6, 4, 8, 4, 2, 6, 10])
    expect(order(2, 'inner')).toEqual([2, 4, 10, 6, 4, 8, 2, 6, 4])
    expect(order(3, 'outer')).toEqual([6, 8, 4, 10, 6, 8, 12, 6, 10, 8])
    expect(order(3, 'inner')).toEqual([8, 6, 10, 6, 12, 8, 4, 6, 10, 8])
    const rules = { ...RULES, featureSoldiers: { ...RULES.featureSoldiers, multValues: [300, 500, 700], multWeights: [[200_000, 300_000, 500_000], [1_000_000, 0, 0], [0, 0, 1_000_000]] } }
    expect(order(1, 'outer', rules, { atkMult: 300, hpMult: 500 })).toEqual([3, 5, 7])
    expect(order(1, 'inner', rules, { atkMult: 300, hpMult: 500 })).toEqual([3, 5, 7])
    // a replay under other rules: the drawn value joins in its place
    expect(order(1, 'outer', rules, { atkMult: 800, hpMult: 300 })).toEqual([3, 5, 7, 8])
  })

  it('at 3600 the outer ring stops on an ATK wedge, at 4800 the inner on an HP wedge, inside the middle 70 %; 6 turns clockwise and 7 back', () => {
    for (const tier of [1, 2, 3]) {
      for (const [atkMult, hpMult] of [[200, 200], [800, 200], [400, 600], [800, 800]]) {
        for (const id of [1, 2, 7]) {
          if (tier === 3 && (atkMult === 200 || hpMult === 200)) continue // tier 3 never draws ×2
          const [b, s] = wheels(tier, { atkMult, hpMult }, undefined).map((x: any) => ({ ...x, soldier: x.e === 'empower' ? { ...x.soldier, id } : x.soldier }))
          for (const [beat, outer, inner] of [[b, 3600, 4800], [s, 1800, 2400]] as const) {
            const o = at(beat, outer)
            const k = pointerOf(o.outer)
            expect(o.outer.wedges[k].v, `tier ${tier} ×${atkMult / 100} outer`).toBe(atkMult / 100)
            expect(k).toBe(o.outer.landed)
            const w = o.outer.wedges[k]
            const a = (((Math.PI / 2 - o.outer.rot) % TAU) + TAU) % TAU
            expect(Math.abs(a - (w.a0 + w.a1) / 2)).toBeLessThanOrEqual(0.35 * (w.a1 - w.a0) + 1e-9)
            const i = at(beat, inner)
            expect(i.inner.wedges[pointerOf(i.inner)].v, `tier ${tier} ×${hpMult / 100} inner`).toBe(hpMult / 100)
            expect(pointerOf(i.inner)).toBe(i.inner.landed)
            // it stays there to the wheel's end
            expect(at(beat, inner + 600).outer.rot).toBeCloseTo(o.outer.rot, 9)
          }
        }
      }
    }
    const turns = (ring: 'outer' | 'inner', stop: number) => (at(full, stop)[ring].rot - at(full, 0)[ring].rot) / TAU
    expect(turns('outer', 3600)).toBeGreaterThanOrEqual(6)
    expect(turns('outer', 3600)).toBeLessThan(7)
    expect(turns('inner', 4800)).toBeLessThanOrEqual(-7)
    expect(turns('inner', 4800)).toBeGreaterThan(-8)
    // turning from the first frame, eased out (1 − (1 − k)^4), until each stop; the short one turns twice as fast
    expect(at(full, 50).outer.rot).not.toBe(at(full, 0).outer.rot)
    expect(at(full, 1250).outer.rot).not.toBe(at(full, 1200).outer.rot)
    expect(at(full, 4000).outer.stopped).toBe(true)
    expect(at(full, 4000).inner.stopped).toBe(false)
    const done = (beat: any, ms: number, stop: number) => (at(beat, ms).outer.rot - at(beat, 0).outer.rot) / (at(beat, stop).outer.rot - at(beat, 0).outer.rot)
    expect(done(short, 625, 1800)).toBeCloseTo(done(full, 1250, 3600), 9)
    expect(done(full, 1250, 3600)).toBeCloseTo(1 - (1 - 1250 / 3600) ** 4, 9)
    // the same for the same beat (a replay), whatever the speed
    expect(at(short, 1000, 4)).toEqual(at(short, 1000, 1))
  })

  it('the plate reads "ATK ×8   HP ×6" from 5100; the title, tags and tier before it', () => {
    expect(S.wheelPlate(8, 6)).toBe('ATK ×8   HP ×6')
    const before = texts(callsAt(full, 5050).calls)
    expect(before).toEqual(expect.arrayContaining([S.wheelTitle, S.wheelTag.atk, S.wheelTag.hp, S.wheelTier(3), '×12', '×4']))
    expect(before).not.toContain('ATK ×8')
    const after = texts(callsAt(full, 5200).calls)
    expect(after).toEqual(expect.arrayContaining(['ATK ×8', 'HP ×6']))
    expect(after).not.toContain(S.wheelTitle)
    expect(S.wheelTitle).toBe('SOLDIER ENHANCEMENT')
    expect([1, 2, 3].map((n) => S.wheelTier(n))).toEqual(['TIER 1', 'TIER 2', 'TIER 3']) // tiers are in Arabic numerals everywhere
    expect(texts(callsAt(short, 2550 + 10).calls)).toEqual(expect.arrayContaining(['ATK ×8', 'HP ×6']))
  })

  it("the numbers read upright at the bottom, where the pointer is: each ring's landed value stands straight, full and short", () => {
    const at0 = (r: number) => Math.abs((((r + Math.PI) % TAU) + TAU) % TAU - Math.PI) // the angle from upright
    for (const tier of [1, 2, 3]) for (const beat of wheels(tier, { atkMult: 400, hpMult: 600 })) {
      const still = beat.e === 'empower' ? 5000 : 2500 // both rings stopped
      const o = at(beat, still)
      const { calls } = callsAt(beat, still)
      // each value's turn, in drawing order: the outer ring's wedges, then the inner's
      const turns: { v: string; r: number }[] = []
      let r = 0
      for (const [k, a] of calls) {
        if (k === 'rotate') r = Number(a[0])
        else if (k === 'fillText' && /^×\d+$/.test(String(a[0])) && turns.at(-1)?.r !== r) turns.push({ v: String(a[0]), r })
      }
      const wedges = [...o.outer.wedges.map((w: any) => ({ ...w, rot: o.outer.rot })), ...o.inner.wedges.map((w: any) => ({ ...w, rot: o.inner.rot }))]
      expect(turns.map((t) => t.v)).toEqual(wedges.map((w: any) => `×${w.v}`))
      const tag = `tier ${tier} ${beat.e}`
      for (const [i, v] of [[o.outer.landed, 4], [o.outer.wedges.length + o.inner.landed, 6]]) {
        expect(turns[i].v, tag).toBe(`×${v}`)
        // it stops within the middle 70 % of its wedge of the pointer, so its turn is at most that off upright
        expect(at0(turns[i].r), tag).toBeLessThanOrEqual(0.35 * (wedges[i].a1 - wedges[i].a0) + 1e-9)
      }
      // (a number's foot points out of the wheel: its turn is its wedge's middle less a quarter)
      turns.forEach((t, i) => expect(at0(t.r - ((wedges[i].a0 + wedges[i].a1) / 2 + wedges[i].rot - Math.PI / 2)), tag).toBeLessThan(1e-9))
    }
  })

  it('lets go when the wheel ends (6300; an older round\'s short one 3150): no screen and inactive through the power-up, so the controls take their taps', () => {
    expect(at(full, 6299)).toMatchObject({ screen: 'wheel' })
    expect(at(short, 3149)).toMatchObject({ screen: 'wheel' })
    expect(at(short, 3149, 4)).toMatchObject({ screen: 'wheel' })
    for (const ms of [6300, 8000, 11_250, 14_049]) {
      expect(at(full, ms), `${ms}`).toBeNull()
      const { calls, active } = callsAt(full, ms)
      expect(active, `${ms}`).toBe(false)
      expect(calls.filter(([k]) => k === 'fillText' || k === 'fillRect' || k === 'fill'), `${ms}`).toEqual([])
    }
    for (const speed of [1, 4]) for (const ms of [3150, 5000, 5449]) {
      expect(at(short, ms, speed), `${ms} at ${speed}×`).toBeNull()
      expect(callsAt(short, ms, { speed }).active, `${ms} at ${speed}×`).toBe(false)
    }
    // a later soldier with the first one's power-up: no wheel at all
    const shared = { ...short, power: { ...short.power, shared: true } }
    for (const ms of [0, 500, 2000]) expect(callsAt(shared, ms).active, `${ms}`).toBe(false)
    expect(overlayAt(st, full, 1, 1)).toBeNull()
    // the overlay that showed the wheel clears and hides as the wheel ends
    const calls: Call[] = []
    const o = createOverlay(fakeCanvas(390, 844, calls), { reducedMotion: false })
    o.render(st, full, 3000 / beatMs(full), 1)
    expect(o.active).toBe(true)
    o.render(st, full, 6300 / beatMs(full), 1)
    expect(o.active).toBe(false)
    expect(calls.at(-1)?.[0]).toBe('clearRect')
    // un-annotated, a summon or takeover has no screen
    expect(overlayAt(st, { e: 'takeover', soldier: 2 }, 0.5, 1)).toBeNull()
    expect(overlayAt(st, { ...full, power: undefined }, 0.1, 1)).toBeNull()
  })

  it('the stop flashes stay inside the wheel, so they play under reduced motion too, with the spin and the pops', () => {
    const W = 390, H = 844
    const orange = (calls: Call[]) => {
      let fill: unknown = null
      let n = 0
      for (const [k, a] of calls) { if (k === '=fillStyle') fill = a[0]; if (k === 'fill' && String(fill).startsWith('rgba(255, 138, 42')) n++ }
      return n
    }
    for (const reducedMotion of [false, true]) {
      const c = callsAt(full, 3600 + 25, { w: W, h: H, reducedMotion }).calls
      expect(orange(c), `reduced ${reducedMotion}`).toBe(1)
      expect(flashFillsOf(c, W, H)).toEqual([])
      expect(orange(callsAt(full, 3600 + 310, { w: W, h: H, reducedMotion }).calls)).toBe(0)
    }
    expect(JSON.stringify(callsAt(full, 1000, { reducedMotion: true }).calls)).not.toBe(JSON.stringify(callsAt(full, 1050, { reducedMotion: true }).calls))
    expect(JSON.stringify(callsAt(full, 1000, { reducedMotion: true }).calls)).toBe(JSON.stringify(callsAt(full, 1000, { reducedMotion: false }).calls))
  })

  it('draws nothing outside the canvas at 390×844, 844×390 and 320×568: the rings, the plate and the title', () => {
    const [big] = wheels(3, { atkMult: 1200, hpMult: 1200 })
    for (const [w, h] of [[390, 844], [844, 390], [320, 568]]) {
      for (const beat of [full, big]) {
        for (const ms of [0, 100, 270, 450, 1000, 3650, 4900, 5100 + 100, 5100 + 240, 6250]) {
          const { calls } = callsAt(beat, ms, { w, h })
          // (a wedge's value is drawn turned with its ring, inside it: the arcs below)
          const out = boxes(calls).filter(({ what, box: [x0, y0, x1, y1] }) => !/^text ×\d+$/.test(what) && (x0 < -0.5 || y0 < -0.5 || x1 > w + 0.5 || y1 > h + 0.5))
          expect(out, `${w}x${h} at ${ms}`).toEqual([])
          // every circle (the rims and the rings) inside the canvas
          for (const [k, a] of calls) {
            if (k !== 'arc') continue
            const [x, y, r] = a.map(Number)
            expect(x - r >= -0.5 && y - r >= -0.5 && x + r <= w + 0.5 && y + r <= h + 0.5, `${w}x${h} at ${ms}: arc ${x},${y} r ${r}`).toBe(true)
          }
        }
      }
    }
  })
})

/** The full-canvas fills (a flash or a veil) and their colours. */
function flashFillsOf(calls: Call[], w: number, h: number) {
  let fill: unknown = null
  const out: unknown[] = []
  for (const [k, a] of calls) {
    if (k === '=fillStyle') fill = a[0]
    if (k === 'fillRect' && typeof fill === 'string' && fill.startsWith('rgba(255, 138') && Number(a[0]) <= 0 && Number(a[1]) <= 0 && Number(a[2]) >= w && Number(a[3]) >= h) out.push(fill)
  }
  return out
}
