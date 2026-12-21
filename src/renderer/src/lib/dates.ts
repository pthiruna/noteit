import { addDays, differenceInCalendarDays, format, isSameYear, nextMonday } from 'date-fns'
import { localDate, parseLocalDate } from '@shared/todos'

export const today = () => localDate()
export const tomorrow = () => localDate(addDays(new Date(), 1))
export const nextWeek = () => localDate(nextMonday(new Date()))

export type DueTone = 'overdue' | 'today' | 'soon' | 'later'

export function dueInfo(due: string): { label: string; tone: DueTone } {
  const date = parseLocalDate(due)
  const diff = differenceInCalendarDays(date, new Date())
  if (diff === 0) return { label: 'Today', tone: 'today' }
  if (diff === 1) return { label: 'Tomorrow', tone: 'soon' }
  if (diff === -1) return { label: 'Yesterday', tone: 'overdue' }
  if (diff < 0) return { label: format(date, isSameYear(date, new Date()) ? 'MMM d' : 'MMM d, yyyy'), tone: 'overdue' }
  if (diff < 7) return { label: format(date, 'EEEE'), tone: 'soon' }
  return { label: format(date, isSameYear(date, new Date()) ? 'MMM d' : 'MMM d, yyyy'), tone: 'later' }
}

/** Compact timestamp for lists: time today, "Yesterday", weekday this week, else date. */
export function relativeTime(ms: number): string {
  const d = new Date(ms)
  const diff = differenceInCalendarDays(new Date(), d)
  if (diff === 0) return format(d, 'h:mm a')
  if (diff === 1) return 'Yesterday'
  if (diff < 7) return format(d, 'EEEE')
  return format(d, isSameYear(d, new Date()) ? 'MMM d' : 'MMM d, yyyy')
}

export const longDate = (ms: number) => format(new Date(ms), "MMM d, yyyy 'at' h:mm a")
