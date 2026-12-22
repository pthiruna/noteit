/** Calendar (Tools tab): events from todos and project plans, month grids and agenda days. */
import { addDays, startOfMonth, startOfWeek } from 'date-fns'
import { categoryPath } from './todos'
import { localDate, parseLocalDate } from './todos'
import type { Reminder } from './reminders'
import type { Category, Domain, InitiativeColor, MilestoneColor, Project, Todo } from './types'

export type EventKind = 'todo' | 'milestone' | 'release' | 'reminder'

export interface CalendarEvent {
  id: string
  date: string
  kind: EventKind
  title: string
  /** Short context line: "Atlas · Launch › Ship", or the todo's list */
  sub?: string
  /** Structured context for tooltips and colour dots */
  project?: string
  initiative?: string
  initiativeColor?: InitiativeColor
  task?: string
  domain?: string
  list?: string
  /** Milestone colour token */
  color?: MilestoneColor
  done?: boolean
  priority?: number
  /** What to open when clicked */
  ref: { type: 'todo'; id: string } | { type: 'project'; id: string; section: 'summary' | 'planning' } | { type: 'reminder'; id: string }
}

export interface Sources {
  todos: boolean
  milestones: boolean
  releases: boolean
  reminders?: boolean
}

export function collectEvents(
  data: { todos: Todo[]; categories: Category[]; projects: Project[]; domains?: Domain[]; reminders?: Reminder[] },
  sources: Sources,
  showDone = false
): CalendarEvent[] {
  const out: CalendarEvent[] = []
  const projects = new Map(data.projects.map((p) => [p.id, p]))
  const domainOf = (p?: Project) => (p?.domainId ? data.domains?.find((d) => d.id === p.domainId)?.name : undefined)
  if (sources.todos) {
    for (const t of data.todos) {
      if (!t.due || (t.completedAt && !showDone)) continue
      const p = t.projectId ? projects.get(t.projectId) : undefined
      const init = p && t.initiativeId ? p.plan?.initiatives.find((i) => i.id === t.initiativeId) : undefined
      const list = categoryPath(data.categories, t.categoryId)
      out.push({
        id: `todo:${t.id}`,
        date: t.due,
        kind: 'todo',
        title: t.title,
        sub: p ? [p.name, init?.name].filter(Boolean).join(' › ') : list,
        project: p?.name,
        initiative: init?.name,
        initiativeColor: init?.color,
        domain: domainOf(p),
        list,
        done: !!t.completedAt,
        priority: t.priority,
        ref: { type: 'todo', id: t.id }
      })
    }
  }
  for (const p of data.projects) {
    if (sources.milestones && p.plan) {
      const tasks = new Map(p.plan.tasks.map((t) => [t.id, t]))
      const inits = new Map(p.plan.initiatives.map((i) => [i.id, i]))
      for (const m of p.plan.milestones) {
        const task = tasks.get(m.taskId)
        const init = task && inits.get(task.initiativeId)
        out.push({
          id: `ms:${p.id}:${m.id}`,
          date: m.date,
          kind: 'milestone',
          title: m.name,
          sub: `${p.name}${init ? ` · ${init.name}${task ? ` › ${task.name}` : ''}` : ''}`,
          project: p.name,
          initiative: init?.name,
          initiativeColor: init?.color,
          task: task?.name,
          domain: domainOf(p),
          color: m.color ?? 'amber',
          ref: { type: 'project', id: p.id, section: 'planning' }
        })
      }
    }
    if (sources.releases && p.releaseDate) {
      out.push({
        id: `rel:${p.id}`,
        date: p.releaseDate,
        kind: 'release',
        title: `${p.name} release`,
        sub: domainOf(p) ? `${domainOf(p)} domain` : p.name,
        project: p.name,
        domain: domainOf(p),
        ref: { type: 'project', id: p.id, section: 'summary' }
      })
    }
  }
  if (sources.reminders !== false) {
    for (const r of data.reminders ?? []) {
      if (r.status !== 'pending') continue
      const due = new Date(r.snoozedUntil ?? r.at)
      out.push({
        id: `rem:${r.id}`,
        date: localDate(due),
        kind: 'reminder',
        title: r.title,
        sub: `${String(due.getHours() % 12 || 12)}:${String(due.getMinutes()).padStart(2, '0')} ${due.getHours() < 12 ? 'AM' : 'PM'}${r.repeat !== 'none' ? ' · repeats' : ''}`,
        ref: { type: 'reminder', id: r.id }
      })
    }
  }
  const rank: Record<EventKind, number> = { release: 0, milestone: 1, reminder: 2, todo: 3 }
  return out.sort((a, b) => a.date.localeCompare(b.date) || rank[a.kind] - rank[b.kind] || a.title.localeCompare(b.title))
}

/** The 42 days (6 weeks) shown for a month, starting on Monday */
export function monthGrid(year: number, month: number): string[] {
  const first = startOfWeek(startOfMonth(new Date(year, month, 1)), { weekStartsOn: 1 })
  return Array.from({ length: 42 }, (_, i) => localDate(addDays(first, i)))
}

/** Events grouped by day */
export function byDay(events: CalendarEvent[]): Map<string, CalendarEvent[]> {
  const m = new Map<string, CalendarEvent[]>()
  for (const e of events) m.set(e.date, [...(m.get(e.date) ?? []), e])
  return m
}

/** Days with events from `from` for `count` days, in order; plus open todos that are already overdue */
export function agenda(events: CalendarEvent[], from: string, count: number, today: string): { overdue: CalendarEvent[]; days: { date: string; events: CalendarEvent[] }[] } {
  const to = localDate(addDays(parseLocalDate(from), count - 1))
  const overdue = events.filter((e) => e.kind === 'todo' && !e.done && e.date < today && e.date < from)
  const grouped = byDay(events.filter((e) => e.date >= from && e.date <= to))
  return { overdue, days: [...grouped.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, evs]) => ({ date, events: evs })) }
}

const PRIORITY_NAMES = ['', 'Low', 'Medium', 'High', 'Urgent']

/** Multi-line description for a tooltip */
export function describeEvent(e: CalendarEvent, dateLabel: string): string {
  const kind = e.kind === 'todo' ? 'Todo' : e.kind === 'milestone' ? 'Milestone' : e.kind === 'reminder' ? 'Reminder' : 'Release'
  const lines = [`${kind}: ${e.title}`, dateLabel]
  if (e.project) lines.push(`Project: ${e.project}${e.domain ? ` (${e.domain})` : ''}`)
  if (e.initiative) lines.push(`Initiative: ${e.initiative}`)
  if (e.task) lines.push(`Task: ${e.task}`)
  if (e.kind === 'todo') {
    if (e.list) lines.push(`List: ${e.list}`)
    if (e.priority) lines.push(`Priority: ${PRIORITY_NAMES[e.priority]}`)
    if (e.done) lines.push('Done')
  }
  return lines.join('\n')
}
