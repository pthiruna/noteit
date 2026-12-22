import { describe, expect, it } from 'vitest'
import { agentPlist, calendarIntervals, countdown, nextOccurrence, parseReminder } from '../src/shared/reminders'

// Mon Dec 21 2026, 14:00 local
const now = new Date(2026, 11, 21, 14, 0, 0)
const at = (y: number, mo: number, d: number, h: number, mi = 0) => new Date(y, mo - 1, d, h, mi).getTime()
const p = (s: string) => parseReminder(s, now)

describe('parseReminder', () => {
  it('reads relative times', () => {
    expect(p('in 20 min stretch')).toEqual({ at: now.getTime() + 20 * 60_000, title: 'Stretch', repeat: 'none' })
    expect(p('20m stretch')?.at).toBe(now.getTime() + 20 * 60_000)
    expect(p('in 2h call back')).toMatchObject({ at: now.getTime() + 2 * 3600_000, title: 'Call back' })
    expect(p('in 1h 30 min deploy')?.at).toBe(now.getTime() + 90 * 60_000)
  })
  it('reads clock times, rolling to tomorrow when passed', () => {
    expect(p('5pm call mom')).toEqual({ at: at(2026, 12, 21, 17), title: 'Call mom', repeat: 'none' })
    expect(p('call mom at 5:30pm')?.at).toBe(at(2026, 12, 21, 17, 30))
    expect(p('17:45 wrap up')?.at).toBe(at(2026, 12, 21, 17, 45))
    expect(p('9am standup')?.at).toBe(at(2026, 12, 22, 9))
    expect(p('noon lunch')?.at).toBe(at(2026, 12, 22, 12))
  })
  it('reads dates with and without times', () => {
    expect(p('tomorrow 9am standup')).toEqual({ at: at(2026, 12, 22, 9), title: 'Standup', repeat: 'none' })
    expect(p('fri 14:30 review deck')).toEqual({ at: at(2026, 12, 25, 14, 30), title: 'Review deck', repeat: 'none' })
    expect(p('24dec 10am dentist')?.at).toBe(at(2026, 12, 24, 10))
    expect(p('today 10am already passed')).toBeNull()
    expect(p('dentist tomorrow')?.at).toBe(at(2026, 12, 22, 9))
  })
  it('reads repeats', () => {
    expect(p('every weekday 9:15 standup')).toEqual({ at: at(2026, 12, 22, 9, 15), title: 'Standup', repeat: 'weekdays' })
    expect(p('every day 6pm water plants')).toEqual({ at: at(2026, 12, 21, 18), title: 'Water plants', repeat: 'daily' })
    expect(p('every fri 4pm weekly review')).toEqual({ at: at(2026, 12, 25, 16), title: 'Weekly review', repeat: 'weekly' })
  })
  it('rejects text without a time or date', () => {
    expect(p('call mom')).toBeNull()
    expect(p('')).toBeNull()
    expect(p('13pm thing')).toBeNull()
  })
})

describe('repeats and launchd', () => {
  it('finds the next occurrence', () => {
    const fri = at(2026, 12, 25, 9)
    expect(nextOccurrence({ at: fri, repeat: 'weekdays' }, fri)).toBe(at(2026, 12, 28, 9)) // skips the weekend
    expect(nextOccurrence({ at: fri, repeat: 'daily' }, fri)).toBe(at(2026, 12, 26, 9))
    expect(nextOccurrence({ at: fri, repeat: 'weekly' }, fri)).toBe(at(2027, 1, 1, 9))
  })
  it('builds calendar intervals and a safe plist', () => {
    expect(calendarIntervals({ at: at(2026, 12, 25, 9, 5), repeat: 'none' })).toEqual([{ Month: 12, Day: 25, Hour: 9, Minute: 5 }])
    expect(calendarIntervals({ at: at(2026, 12, 25, 9, 5), repeat: 'weekdays' })).toHaveLength(5)
    const plist = agentPlist('dev.noteit.reminder.x', ['/usr/bin/osascript', 'a"b<c>&\'d'], [{ Hour: 9, Minute: 0 }])
    expect(plist).toContain('<string>a&quot;b&lt;c&gt;&amp;&apos;d</string>')
    expect(plist).toContain('<key>Hour</key><integer>9</integer>')
  })
  it('describes countdowns', () => {
    expect(countdown(2 * 3600_000 + 10 * 60_000)).toBe('in 2 h 10 min')
    expect(countdown(-3 * 60_000)).toBe('3 min ago')
    expect(countdown(45_000)).toBe('in 45 s')
  })
})

describe('edit round-trip', () => {
  it('turns a reminder back into text that parses to the same time', async () => {
    const { editText } = await import('../src/shared/reminders')
    const base = { id: 'x', title: 'Dentist', status: 'pending' as const, createdAt: 0 }
    const once = { ...base, at: at(2026, 12, 24, 17, 30), repeat: 'none' as const }
    expect(parseReminder(editText(once), now)).toMatchObject({ at: once.at, title: 'Dentist', repeat: 'none' })
    const wk = { ...base, at: at(2026, 12, 22, 9, 15), repeat: 'weekdays' as const }
    expect(parseReminder(editText(wk), now)).toMatchObject({ at: wk.at, repeat: 'weekdays' })
  })
})
