import { expect, it } from 'vitest'
// @ts-expect-error plain JS module without types
import { mult } from '../src/format.js'

it('mult shows pay units as a multiplier floored to hundredths', () => {
  expect(mult(10_700)).toBe('1.07×'); expect(mult(10_799)).toBe('1.07×'); expect(mult(100_000_000)).toBe('10,000.00×')
  expect(mult(0)).toBe('0.00×'); expect(mult(99)).toBe('0.00×')
})
