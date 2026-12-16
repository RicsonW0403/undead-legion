import { describe, expect, it } from 'vitest'
// @ts-expect-error plain JS module without types
import { pressCounts, ROLE_GUARD_MS, ROLL_MS, rollsWin, rollWin, SPIN_PALETTES, spinFace, spinPixel } from '../src/ui.js'
// @ts-expect-error plain JS module without types
import { coins } from '../src/format.js'
// @ts-expect-error plain JS module without types
import { S } from '../src/strings.js'

describe('the Spin button', () => {
  it('while a round plays the spin button is STOP and skips', () => {
    const idle = spinFace({ playing: false, canSpin: true, bet: 100, battle: { phase: 'none', mode: null, leftMs: 0 } })
    expect(idle).toEqual({ state: 'spin', name: S.spin, price: S.spinCost(coins(100)), disabled: false, press: 'spin' })
    // a round playing: no spin can start (canSpin false), yet the button is enabled as STOP and its press skips
    const playing = spinFace({ playing: true, canSpin: false, bet: 100, battle: { phase: 'none', mode: null, leftMs: 0 } })
    expect(playing).toEqual({ state: 'stop', name: S.stopMark, price: S.stop, disabled: false, press: 'skip' })
    expect(S.stop).toBe('STOP')
    // the Auto / Manual choice open, and an Auto Battle fight: still STOP
    expect(spinFace({ playing: true, canSpin: false, bet: 100, battle: { phase: 'choosing', mode: null, leftMs: 9000 } }).state).toBe('stop')
    expect(spinFace({ playing: true, canSpin: false, bet: 100, battle: { phase: 'none', mode: 'auto', leftMs: 0 } }).state).toBe('stop')
    // between rounds (an Auto run, a seen still pending): Spin, disabled
    expect(spinFace({ playing: false, canSpin: false, bet: 100 })).toMatchObject({ state: 'spin', disabled: true, press: 'spin' })
  })

  it('in a Manual fight the button is Strike, not STOP', () => {
    const pending = spinFace({ playing: true, canSpin: true, bet: 100, battle: { phase: 'strike', mode: 'manual', leftMs: 7200 } })
    expect(pending).toEqual({ state: 'strike', name: S.strike, price: S.strikeLeft(8), disabled: false, press: 'spin' })
    // between two Strikes: Strike, disabled and bare (never STOP)
    const between = spinFace({ playing: true, canSpin: false, bet: 100, battle: { phase: 'none', mode: 'manual', leftMs: 0 } })
    expect(between).toEqual({ state: 'strike', name: S.strike, price: '', disabled: true, press: 'spin' })
  })
})

describe('the Spin button guard', () => {
  it('ignores presses for 400 ms after the button changes role, so a tap never changes meaning under the finger', () => {
    expect(ROLE_GUARD_MS).toBe(400)
    expect(pressCounts(null, 5)).toBe(true) // no change yet (the page just loaded)
    expect(pressCounts(1000, 1000)).toBe(false)
    expect(pressCounts(1000, 1399)).toBe(false) // a double tap on SPIN lands on STOP: ignored
    expect(pressCounts(1000, 1400)).toBe(true)
    expect(pressCounts(1000, 9000)).toBe(true)
  })
})

describe('the Spin button look (the demo\'s btnCanvas)', () => {
  const [gold, grey] = [SPIN_PALETTES.gold, SPIN_PALETTES.grey]
  it('uses the demo\'s gold and grey palettes', () => {
    expect(gold).toEqual(['#ffd04a', '#ff9a2a', '#d8601a', '#fff3b0'])
    expect(grey).toEqual(['#a89fb8', '#6a5a80', '#3a2e52', '#d8d0e8'])
  })
  it('a round pixel button: a dark outline, two-step shading, the light on its upper rim, a stepped glow outside', () => {
    const W = 80, H = 28, cx = 40
    const at = (x: number, y: number, c = gold, down = false) => spinPixel(x, y, W, H, c, down)
    // down the middle column: glow, outline, rim light, top band, middle band, bottom band, outline, glow
    const column = Array.from({ length: H }, (_, y) => at(cx, y))
    expect(column[0]).toEqual({ glow: 0.35 })
    expect(column[1]).toEqual({ glow: 0.7 })
    expect(column.slice(2, 4).every((p) => p?.color === '#07040a')).toBe(true)
    expect(column[4]).toEqual({ color: gold[3] }) // the rim's light
    expect(column[9]).toEqual({ color: gold[0] })
    expect(column[16]).toEqual({ color: gold[1] })
    expect(column[22]).toEqual({ color: gold[2] })
    expect(column.slice(24, 26).every((p) => p?.color === '#07040a')).toBe(true)
    expect(column[27]).toEqual({ glow: 0.35 })
    // the round ends: the corners are empty, pixel-stepped (no partial alpha on the face)
    expect(at(0, 0)).toBe(null)
    expect(at(W - 1, H - 1)).toBe(null)
    expect(at(2, 14)?.color).toBe('#07040a') // the left end's outline at mid-height
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const p = at(x, y)
      if (p && 'color' in p) expect([...gold, '#07040a']).toContain(p.color)
    }
    // pressed: two steps of the darker colours, no rim light; STOP in grey
    expect(at(cx, 9, gold, true)).toEqual({ color: gold[1] })
    expect(at(cx, 4, gold, true)).toEqual({ color: gold[1] })
    expect(at(cx, 18, gold, true)).toEqual({ color: gold[2] })
    expect(at(cx, 9, grey)).toEqual({ color: grey[0] })
  })
})

describe('the WIN box', () => {
  it('the WIN box rolls from 0 to the win over 700 ms, and shows it at once under reduced motion', () => {
    expect(ROLL_MS).toBe(700)
    // two decimals all the way when the win has cents, whole coins when it has none
    expect(rollWin('4.52', 0)).toBe('0.00')
    expect(rollWin('4.52', 350)).toBe('2.26')
    expect(rollWin('4.52', 699)).toBe('4.51')
    expect(rollWin('4.52', 700)).toBe('4.52')
    expect(rollWin('4.52', 5000)).toBe('4.52')
    expect(rollWin('1,200', 0)).toBe('0')
    expect(rollWin('1,200', 100)).toBe('171')
    expect(rollWin('2,400.50', 350)).toBe('1,200.25')
    expect(rollWin(coins(123_456_789), 700)).toBe(coins(123_456_789))
    // never goes down, and lands on the win exactly
    let last = -1
    for (let ms = 0; ms <= 700; ms += 7) {
      const n = Number(rollWin('987.65', ms).replaceAll(',', ''))
      expect(n).toBeGreaterThanOrEqual(last)
      last = n
    }
    expect(last).toBe(987.65)
    // reduced motion: the win at once
    expect(rollWin('4.52', 0, true)).toBe('4.52')
    expect(rollWin('1,200', 350, true)).toBe('1,200')
    // the placeholder and anything else that isn't an amount is shown as it is
    expect(rollWin(S.placeholder, 100)).toBe(S.placeholder)
  })

  it('rolls only when a played round shows a win above 0', () => {
    expect(rollsWin({ from: S.placeholder, to: '4.52', played: true })).toBe(true)
    expect(rollsWin({ from: S.placeholder, to: coins(0), played: true })).toBe(false) // nothing won
    expect(rollsWin({ from: S.placeholder, to: '4.52', played: false })).toBe(false) // the page loaded on the last round's win
    expect(rollsWin({ from: '4.52', to: '4.52', played: true })).toBe(false) // unchanged
    expect(rollsWin({ from: '1', to: S.placeholder, played: true })).toBe(false) // the next round started
  })
})
