/** Reminders: types, typed-entry parsing and repeat maths (pure, unit-tested). */
import { format } from 'date-fns'
import { parseDateWord } from './quickParse'

export type Repeat = 'none' | 'daily' | 'weekdays' | 'weekly'

export interface Reminder {
  id: string
  title: string
  note?: string
  /** Next time it goes off (epoch ms) */
  at: number
  repeat: Repeat
  /** macOS system sound name (Glass, Hero…) or 'none'; undefined = the default from Settings */
  sound?: string
  status: 'pending' | 'done'
  createdAt: number
  /** Last time it went off */
  firedAt?: number
  /** Snoozed: goes off again at this time (the repeat schedule in `at` is kept) */
  snoozedUntil?: number
  /** Showing in the alert window right now */
  alerting?: boolean
  /** Handled by the stand-alone alert while noteit was closed */
  handledWhileClosed?: 'done' | 'snoozed'
}

/** When it next goes off: a snooze wins over the schedule */
export const dueAt = (r: Pick<Reminder, 'at' | 'snoozedUntil'>) => r.snoozedUntil ?? r.at

export const SYSTEM_SOUNDS = ['Glass', 'Hero', 'Ping', 'Submarine', 'Funk', 'Purr', 'Sosumi', 'Blow', 'Bottle', 'Frog', 'Morse', 'Pop', 'Tink', 'Basso'] as const

export const REPEAT_LABELS: Record<Repeat, string> = { none: 'Once', daily: 'Every day', weekdays: 'Every weekday', weekly: 'Every week' }

const WEEKDAY_WORDS: Record<string, number> = { sun: 0, mon: 1, tue: 2, tues: 2, wed: 3, thu: 4, thur: 4, thurs: 4, fri: 5, sat: 6 }

export interface ParsedReminder {
  at: number
  title: string
  repeat: Repeat
}

/**
 * A reminder typed in plain words:
 *   "in 20 min stretch", "20m stretch", "5pm call mom", "tomorrow 9am standup", "fri 14:30 review",
 *   "21dec 10am dentist", "every weekday 9:15 standup", "every mon 10am 1:1", "noon lunch".
 * Without a time a date means 9:00; a time that has already passed today means tomorrow.
 */
export function parseReminder(text: string, now: Date = new Date()): ParsedReminder | null {
  let rest = ` ${text.trim()} `
  let repeat: Repeat = 'none'
  let weekday: number | undefined

  // Repeats: every day / every weekday / every mon / every week
  const rep = /\s(?:every|each)\s+(day|daily|weekday|weekdays|week|sun\w*|mon\w*|tue\w*|wed\w*|thu\w*|fri\w*|sat\w*)\s/i.exec(rest)
  if (rep) {
    const w = rep[1].toLowerCase()
    if (w === 'day' || w === 'daily') repeat = 'daily'
    else if (w.startsWith('weekday')) repeat = 'weekdays'
    else if (w === 'week') repeat = 'weekly'
    else {
      repeat = 'weekly'
      weekday = WEEKDAY_WORDS[w.slice(0, 3)] ?? WEEKDAY_WORDS[w.slice(0, 4)]
    }
    rest = rest.replace(rep[0], ' ')
  }

  // Relative: "in 20 min", "in 2h", "20m", "1h30m"
  const rel = /\s(?:in\s+)?(\d+(?:\.\d+)?)\s*(m|min|mins|minute|minutes|h|hr|hrs|hour|hours|d|day|days)(?:\s*(\d+)\s*(?:m|min|mins))?\s/i.exec(rest)
  if (rel && repeat === 'none') {
    const n = parseFloat(rel[1])
    const unit = rel[2][0].toLowerCase()
    const extra = rel[3] ? +rel[3] * 60_000 : 0
    const ms = (unit === 'h' ? n * 3600_000 : unit === 'd' ? n * 86_400_000 : n * 60_000) + extra
    if (ms >= 60_000) {
      const title = clean(rest.replace(rel[0], ' '))
      return { at: Math.round((now.getTime() + ms) / 1000) * 1000, title, repeat }
    }
  }

  // Time of day: 5pm, 5:30pm, 17:30, 9.15am, noon, midnight (optionally after "at")
  let hour: number | undefined
  let minute = 0
  const t1 = /\s(?:at\s+)?(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)\s/i.exec(rest)
  const t2 = !t1 ? /\s(?:at\s+)?([01]?\d|2[0-3])[:.]([0-5]\d)\s/.exec(rest) : null
  const t3 = !t1 && !t2 ? /\s(?:at\s+)?(noon|midday|midnight)\s/i.exec(rest) : null
  if (t1) {
    hour = +t1[1] % 12
    minute = t1[2] ? +t1[2] : 0
    if (/^p/i.test(t1[3])) hour += 12
    if (+t1[1] > 12 || minute > 59) return null
    rest = rest.replace(t1[0], ' ')
  } else if (t2) {
    hour = +t2[1]
    minute = +t2[2]
    rest = rest.replace(t2[0], ' ')
  } else if (t3) {
    hour = /midnight/i.test(t3[1]) ? 0 : 12
    rest = rest.replace(t3[0], ' ')
  }

  // Date: any quick-add date word (today, tomorrow, fri, 21dec, nextweek…), but not bare numbers
  let date: string | undefined
  for (const word of rest.trim().split(/\s+/)) {
    if (!word || /^\d+$/.test(word)) continue
    const d = parseDateWord(word.replace(/^@/, '').toLowerCase(), now)
    if (d) {
      date = d
      rest = rest.replace(new RegExp(`\\s${escapeRe(word)}\\s`), ' ')
      break
    }
  }

  if (hour === undefined && !date && repeat === 'none') return null
  const at = new Date(now)
  if (date) {
    const [y, m, d] = date.split('-').map(Number)
    at.setFullYear(y, m - 1, d)
  }
  at.setHours(hour ?? 9, hour === undefined ? 0 : minute, 0, 0)
  let when = at.getTime()

  if (repeat !== 'none') {
    when = nextOccurrence({ at: when, repeat, weekday }, now.getTime() - 1)
  } else if (!date && when <= now.getTime()) {
    // "5pm" after 5pm means tomorrow
    at.setDate(at.getDate() + 1)
    when = at.getTime()
  }
  if (when <= now.getTime() - 60_000) return null
  return { at: when, title: clean(rest), repeat }
}

function clean(s: string): string {
  const t = s.replace(/\s+/g, ' ').replace(/^\s*(?:to|that|about|-|:)\s+/i, '').trim()
  return t ? t[0].toUpperCase() + t.slice(1) : 'Reminder'
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * The next time a repeating reminder goes off after `after` (epoch ms), keeping its time of day.
 * `weekday` (0 = Sunday) pins weekly ones to a day; otherwise weekly keeps the day of `at`.
 */
export function nextOccurrence(r: { at: number; repeat: Repeat; weekday?: number }, after: number): number {
  if (r.repeat === 'none') return r.at
  const base = new Date(r.at)
  const d = new Date(after)
  d.setHours(base.getHours(), base.getMinutes(), 0, 0)
  const targetDay = r.repeat === 'weekly' ? (r.weekday ?? base.getDay()) : undefined
  for (let i = 0; i < 14; i++) {
    const ok =
      d.getTime() > after &&
      (r.repeat === 'daily' || (r.repeat === 'weekdays' && d.getDay() >= 1 && d.getDay() <= 5) || (r.repeat === 'weekly' && d.getDay() === targetDay))
    if (ok) return d.getTime()
    d.setDate(d.getDate() + 1)
  }
  return d.getTime()
}

/** launchd StartCalendarInterval entries for a reminder (local time) */
export function calendarIntervals(r: Pick<Reminder, 'at' | 'repeat'>): Record<string, number>[] {
  const d = new Date(r.at)
  const hm = { Hour: d.getHours(), Minute: d.getMinutes() }
  if (r.repeat === 'daily') return [hm]
  if (r.repeat === 'weekdays') return [1, 2, 3, 4, 5].map((Weekday) => ({ Weekday, ...hm }))
  if (r.repeat === 'weekly') return [{ Weekday: d.getDay(), ...hm }]
  return [{ Month: d.getMonth() + 1, Day: d.getDate(), ...hm }]
}

const xml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;')

/** A launchd agent plist. Arguments are passed as separate strings (no shell), so titles can't inject anything. */
export function agentPlist(label: string, programArguments: string[], intervals: Record<string, number>[]): string {
  const dict = (o: Record<string, number>) => `<dict>${Object.entries(o).map(([k, v]) => `<key>${k}</key><integer>${v}</integer>`).join('')}</dict>`
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${xml(label)}</string>
  <key>ProgramArguments</key>
  <array>${programArguments.map((a) => `<string>${xml(a)}</string>`).join('')}</array>
  <key>StartCalendarInterval</key>
  <array>${intervals.map(dict).join('')}</array>
  <key>ProcessType</key><string>Interactive</string>
</dict>
</plist>
`
}

/** "in 2 h 10 min", "in 45 s", "3 min ago" */
export function countdown(ms: number): string {
  const abs = Math.abs(ms)
  const s = Math.round(abs / 1000)
  const d = Math.floor(s / 86400)
  const h = Math.floor((s % 86400) / 3600)
  const m = Math.floor((s % 3600) / 60)
  const text = d ? `${d} d ${h} h` : h ? `${h} h ${m} min` : m ? `${m} min` : `${s} s`
  return ms >= 0 ? `in ${text}` : `${text} ago`
}

/** Text that parses back into the same reminder ("24dec 5:00pm Title", "every weekday 9:15am Standup") */
export function editText(r: Reminder): string {
  const d = new Date(r.repeat === 'none' ? dueAt(r) : r.at)
  const time = format(d, 'h:mma').toLowerCase()
  if (r.repeat === 'daily') return `every day ${time} ${r.title}`
  if (r.repeat === 'weekdays') return `every weekday ${time} ${r.title}`
  if (r.repeat === 'weekly') return `every ${format(d, 'EEE').toLowerCase()} ${time} ${r.title}`
  return `${format(d, 'dMMM').toLowerCase()} ${time} ${r.title}`
}

