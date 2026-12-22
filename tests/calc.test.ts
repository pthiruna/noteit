import { describe, expect, it } from 'vitest'
import { evaluate, formatNumber, withAns } from '../src/shared/calc'

const v = (s: string, ans = 0) => {
  const r = evaluate(s, ans)
  return r.ok ? r.value : `ERR ${r.error}`
}

describe('calculator', () => {
  it('does arithmetic with precedence and parentheses', () => {
    expect(v('1 + 2 * 3')).toBe(7)
    expect(v('(1 + 2) * 3')).toBe(9)
    expect(v('10 / 4')).toBe(2.5)
    expect(v('2 ^ 3 ^ 2')).toBe(512)
    expect(v('2**10')).toBe(1024)
    expect(v('-3 + 5')).toBe(2)
    expect(v('-(2+3)*2')).toBe(-10)
    expect(v('0.1 + 0.2')).toBe(0.3)
    expect(v('3x4')).toBe(12)
    expect(v('6 × 7 ÷ 2')).toBe(21)
    expect(v('2(3+4)')).toBe(14)
  })
  it('handles percent, separators, constants, functions and ans', () => {
    expect(v('50%')).toBe(0.5)
    expect(v('200 * 15%')).toBe(30)
    expect(v('200 + 10%')).toBe(220)
    expect(v('200 - 25%')).toBe(150)
    expect(v('1_000_000 / 4')).toBe(250000)
    expect(v('1 000 + 1')).toBe(1001)
    expect(v('sqrt(16) + abs(-2)')).toBe(6)
    expect(v('round(2.345, 2)')).toBe(2.35)
    expect(v('max(3, 9, 4)')).toBe(9)
    expect(v('2pi')).toBeCloseTo(6.283185307, 6)
    expect(v('ans * 2', 21)).toBe(42)
    expect(v(withAns('*2'), 21)).toBe(42)
    expect(v(withAns('- 1'), 21)).toBe(20)
    expect(withAns('-1')).toBe('-1')
  })
  it('reports mistakes instead of throwing', () => {
    expect(v('')).toBe('ERR Empty')
    expect(v('1 +')).toBe('ERR Incomplete expression')
    expect(v('(1 + 2')).toBe('ERR Missing “)”')
    expect(v('1 / 0')).toBe('ERR Division by zero')
    expect(v('foo(2)')).toBe('ERR Unknown “foo”')
    expect(v('2 $ 3')).toBe('ERR Unexpected “$”')
    expect(v('alert(1)')).toBe('ERR Unknown “alert”')
  })
  it('formats results', () => {
    expect(formatNumber(1234567.891)).toBe('1,234,567.891')
    expect(formatNumber(-0.5)).toBe('-0.5')
    expect(formatNumber(1e20)).toBe('1e+20')
  })
})
