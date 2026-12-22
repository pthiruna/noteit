import { describe, expect, it } from 'vitest'
import { describeDuration, formatClock, IDLE, parseDuration, remaining } from '../src/shared/pomodoro'

const min = (n: number) => n * 60_000

describe('parseDuration', () => {
  it('reads minutes, hours and seconds in many forms', () => {
    expect(parseDuration('25')).toBe(min(25))
    expect(parseDuration('2.5')).toBe(min(2.5))
    expect(parseDuration('25m')).toBe(min(25))
    expect(parseDuration('25 min')).toBe(min(25))
    expect(parseDuration('90s')).toBe(90_000)
    expect(parseDuration('1h')).toBe(min(60))
    expect(parseDuration('1h30')).toBe(min(90))
    expect(parseDuration('1h 30m')).toBe(min(90))
    expect(parseDuration('1 hour 15 minutes')).toBe(min(75))
    expect(parseDuration('1:30')).toBe(90_000)
    expect(parseDuration('1:00:00')).toBe(min(60))
  })
  it('rejects nonsense and out-of-range values', () => {
    expect(parseDuration('')).toBeNull()
    expect(parseDuration('soon')).toBeNull()
    expect(parseDuration('0')).toBeNull()
    expect(parseDuration('25x')).toBeNull()
    expect(parseDuration('48h')).toBeNull()
    expect(parseDuration('1:75')).toBeNull()
  })
})

describe('display', () => {
  it('formats the clock and descriptions', () => {
    expect(formatClock(min(25))).toBe('25:00')
    expect(formatClock(61_500)).toBe('01:02')
    expect(formatClock(min(65) + 9000)).toBe('1:05:09')
    expect(formatClock(-5)).toBe('00:00')
    expect(describeDuration(min(90))).toBe('1 h 30 min')
    expect(describeDuration(45_000)).toBe('45 s')
  })
  it('computes time left for running, paused and idle timers', () => {
    expect(remaining(IDLE)).toBe(min(25))
    expect(remaining({ ...IDLE, active: true, running: true, endsAt: 10_000 }, 4000)).toBe(6000)
    expect(remaining({ ...IDLE, active: true, running: true, endsAt: 10_000 }, 20_000)).toBe(0)
    expect(remaining({ ...IDLE, active: true, running: false, remainingMs: 1234 })).toBe(1234)
  })
})
