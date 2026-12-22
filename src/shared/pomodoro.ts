/** Pomodoro timer: shared types and duration parsing (pure, unit-tested). */

export type TimerKind = 'focus' | 'short' | 'long' | 'custom'

export interface TimerState {
  /** No timer set up at all (or it was deleted) */
  active: boolean
  running: boolean
  kind: TimerKind
  label: string
  durationMs: number
  /** While running: when it ends (epoch ms) */
  endsAt: number | null
  /** While paused: what's left */
  remainingMs: number
  /** It ran out and hasn't been reset or restarted */
  done: boolean
  /** Focus sessions finished today */
  completedToday: number
  floatVisible: boolean
}

export const IDLE: TimerState = {
  active: false,
  running: false,
  kind: 'focus',
  label: 'Focus',
  durationMs: 25 * 60_000,
  endsAt: null,
  remainingMs: 25 * 60_000,
  done: false,
  completedToday: 0,
  floatVisible: false
}

export const PRESETS: { kind: TimerKind; label: string; minutes: number; key: string }[] = [
  { kind: 'focus', label: 'Focus', minutes: 25, key: 'f' },
  { kind: 'short', label: 'Short break', minutes: 5, key: 's' },
  { kind: 'long', label: 'Long break', minutes: 15, key: 'l' }
]

const MAX_MS = 24 * 3600_000

/**
 * A duration typed by hand, in milliseconds (null if it can't be read):
 * "25" = 25 minutes, "2.5" = 2½ minutes, "25m", "90s", "1h", "1h30", "1h 30m", "1:30" (m:ss), "1:00:00" (h:mm:ss).
 */
export function parseDuration(text: string): number | null {
  const t = text.trim().toLowerCase().replace(/\s+/g, ' ')
  if (!t) return null
  let ms: number | null = null
  let m: RegExpExecArray | null
  if ((m = /^(\d+(?:\.\d+)?)$/.exec(t))) ms = parseFloat(m[1]) * 60_000
  else if ((m = /^(\d{1,3}):([0-5]\d)$/.exec(t))) ms = (+m[1] * 60 + +m[2]) * 1000
  else if ((m = /^(\d{1,2}):([0-5]\d):([0-5]\d)$/.exec(t))) ms = (+m[1] * 3600 + +m[2] * 60 + +m[3]) * 1000
  else if (/^(\d+(\.\d+)?\s*(h|hr|hrs|hour|hours|m|min|mins|minute|minutes|s|sec|secs|second|seconds)\s*)+$/.test(t.replace(/ /g, ''))) {
    ms = 0
    for (const part of t.replace(/ /g, '').matchAll(/(\d+(?:\.\d+)?)(h|hr|hrs|hour|hours|m|min|mins|minute|minutes|s|sec|secs|second|seconds)/g)) {
      const n = parseFloat(part[1])
      const unit = part[2][0]
      ms += unit === 'h' ? n * 3600_000 : unit === 'm' ? n * 60_000 : n * 1000
    }
  } else if ((m = /^(\d+)\s*h\s*(\d{1,2})$/.exec(t))) ms = +m[1] * 3600_000 + +m[2] * 60_000 // "1h30"
  if (ms === null || !Number.isFinite(ms) || ms < 1000 || ms > MAX_MS) return null
  return Math.round(ms / 1000) * 1000
}

/** 25:00, 1:05:09 */
export function formatClock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`
}

/** "25 min", "1 h 30 min", "45 s" */
export function describeDuration(ms: number): string {
  const total = Math.round(ms / 1000)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  return [h && `${h} h`, m && `${m} min`, s && `${s} s`].filter(Boolean).join(' ') || '0 s'
}

/** Time left now */
export function remaining(state: TimerState, now = Date.now()): number {
  if (!state.active) return state.durationMs
  if (state.running && state.endsAt) return Math.max(0, state.endsAt - now)
  return state.remainingMs
}

export const SOUNDS = [
  { id: 'chime', label: 'Chime' },
  { id: 'bell', label: 'Bell' },
  { id: 'marimba', label: 'Marimba' },
  { id: 'rise', label: 'Rising arpeggio' },
  { id: 'softbeep', label: 'Soft beeps' },
  { id: 'digital', label: 'Digital alarm' },
  { id: 'none', label: 'No sound' }
] as const
export type SoundId = (typeof SOUNDS)[number]['id']
