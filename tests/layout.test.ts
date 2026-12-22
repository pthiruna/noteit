import { describe, expect, it } from 'vitest'
import { clampSplit } from '../src/shared/layout'

describe('clampSplit', () => {
  it('keeps the divider between 20% and 80%', () => {
    expect(clampSplit(0.65)).toBe(0.65)
    expect(clampSplit(0.05)).toBe(0.2)
    expect(clampSplit(0.97)).toBe(0.8)
    expect(clampSplit(undefined)).toBe(0.5)
    expect(clampSplit(NaN)).toBe(0.5)
    expect(clampSplit(0.33333)).toBe(0.333)
  })
})
