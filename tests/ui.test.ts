import { describe, expect, it } from 'vitest'
// @ts-expect-error plain JS module without types
import { ROLL_MS, rollsWin, rollWin, spinFace } from '../src/ui.js'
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
