/** Gantt chart maths: time units, positions, snapping, ranges and milestones. Pure and unit-tested. */
import {
  addDays,
  addMonths,
  addWeeks,
  differenceInCalendarDays,
  endOfMonth,
  endOfQuarter,
  endOfISOWeek,
  format,
  getISOWeek,
  getQuarter,
  startOfISOWeek,
  startOfMonth,
  startOfQuarter
} from 'date-fns'
import { parseDateWord } from './quickParse'
import { localDate, parseLocalDate, uid } from './todos'
import type { InitiativeColor, Milestone, MilestoneColor, Plan, PlanInitiative, PlanTask, Resolution, Tag, TagColor } from './types'

// ── Colours ──
// Initiatives use cool/neutral hues; milestones use warm ones, so a diamond never blends into a bar.

export const INITIATIVE_COLORS: Record<InitiativeColor, { hue: number; label: string }> = {
  indigo: { hue: 239, label: 'Indigo' },
  blue: { hue: 212, label: 'Blue' },
  teal: { hue: 173, label: 'Teal' },
  green: { hue: 142, label: 'Green' },
  violet: { hue: 268, label: 'Violet' },
  cyan: { hue: 190, label: 'Cyan' },
  slate: { hue: 222, label: 'Slate' },
  lime: { hue: 95, label: 'Lime' }
}
export const INITIATIVE_ORDER = Object.keys(INITIATIVE_COLORS) as InitiativeColor[]

export const MILESTONE_COLORS: Record<MilestoneColor, { hue: number; label: string }> = {
  amber: { hue: 38, label: 'Amber' },
  red: { hue: 0, label: 'Red' },
  orange: { hue: 22, label: 'Orange' },
  pink: { hue: 330, label: 'Pink' },
  gold: { hue: 50, label: 'Gold' }
}
export const MILESTONE_ORDER = Object.keys(MILESTONE_COLORS) as MilestoneColor[]

/** The next initiative colour not yet used in the plan (cycling when all are taken) */
export function nextInitiativeColor(plan: Pick<Plan, 'initiatives'>): InitiativeColor {
  const used = new Set(plan.initiatives.map((i) => i.color))
  return INITIATIVE_ORDER.find((c) => !used.has(c)) ?? INITIATIVE_ORDER[plan.initiatives.length % INITIATIVE_ORDER.length]
}

export const RESOLUTIONS: Resolution[] = ['weeks', 'months', 'quarters']
export const RESOLUTION_LABELS: Record<Resolution, string> = { weeks: 'Weeks', months: 'Months', quarters: 'Quarters' }

export interface Unit {
  /** First day of the unit, YYYY-MM-DD */
  start: string
  /** Days in the unit */
  days: number
  /** Day offset from the chart start */
  offset: number
  /** Column label: "W51", "Dec", "Q4" */
  label: string
  /** Second line for weeks ("Dec 14"); empty otherwise */
  sub: string
  /** Header group the unit belongs to: "Dec 2026" for weeks, "2026" for months and quarters */
  group: string
}

const unitStart = (d: Date, r: Resolution) => (r === 'weeks' ? startOfISOWeek(d) : r === 'months' ? startOfMonth(d) : startOfQuarter(d))
const unitEnd = (d: Date, r: Resolution) => (r === 'weeks' ? endOfISOWeek(d) : r === 'months' ? endOfMonth(d) : endOfQuarter(d))
const nextUnit = (d: Date, r: Resolution) => (r === 'weeks' ? addWeeks(d, 1) : r === 'months' ? addMonths(d, 1) : addMonths(d, 3))

export const days = (from: string, to: string) => differenceInCalendarDays(parseLocalDate(to), parseLocalDate(from))
export const shift = (date: string, n: number) => localDate(addDays(parseLocalDate(date), n))

/** The range widened to whole units (a Months chart always starts on the 1st). */
export function alignRange(start: string, end: string, r: Resolution): { start: string; end: string } {
  const s = parseLocalDate(start)
  const e = parseLocalDate(end < start ? start : end)
  return { start: localDate(unitStart(s, r)), end: localDate(unitEnd(e, r)) }
}

/** Columns for the chart. The range is aligned to whole units first. */
export function units(start: string, end: string, r: Resolution): Unit[] {
  const range = alignRange(start, end, r)
  const last = parseLocalDate(range.end)
  const out: Unit[] = []
  for (let d = parseLocalDate(range.start); d <= last; d = nextUnit(d, r)) {
    const startStr = localDate(d)
    const n = differenceInCalendarDays(unitEnd(d, r), d) + 1
    out.push({
      start: startStr,
      days: n,
      offset: days(range.start, startStr),
      label: r === 'weeks' ? `W${getISOWeek(d)}` : r === 'months' ? format(d, 'MMM') : `Q${getQuarter(d)}`,
      sub: r === 'weeks' ? format(d, 'MMM d') : '',
      group: r === 'weeks' ? format(d, 'MMM yyyy') : format(d, 'yyyy')
    })
  }
  return out
}

/** Consecutive units sharing a group label, for the top header row */
export function unitGroups(list: Unit[]): { label: string; offset: number; days: number }[] {
  const groups: { label: string; offset: number; days: number }[] = []
  for (const u of list) {
    const g = groups[groups.length - 1]
    if (g && g.label === u.group) g.days += u.days
    else groups.push({ label: u.group, offset: u.offset, days: u.days })
  }
  return groups
}

/** Pixels per day so each unit has a readable width */
export const DAY_PX: Record<Resolution, number> = { weeks: 14, months: 4, quarters: 1.4 }

/** Drags snap to days on Weeks/Months and to weeks (Mondays) on Quarters */
export function snap(date: string, r: Resolution): string {
  if (r !== 'quarters') return date
  const d = parseLocalDate(date)
  const monday = startOfISOWeek(d)
  const next = addWeeks(monday, 1)
  return localDate(differenceInCalendarDays(d, monday) < differenceInCalendarDays(next, d) ? monday : next)
}

export function snapDays(r: Resolution): number {
  return r === 'quarters' ? 7 : 1
}

/** Move a task by n days, keeping its length */
export function moveTask(t: PlanTask, n: number): PlanTask {
  return { ...t, start: shift(t.start, n), end: shift(t.end, n) }
}

/** Drag one end of a task; the task is always at least one day long */
export function resizeTask(t: PlanTask, edge: 'start' | 'end', n: number): PlanTask {
  if (edge === 'start') {
    const start = shift(t.start, n)
    return { ...t, start: start > t.end ? t.end : start }
  }
  const end = shift(t.end, n)
  return { ...t, end: end < t.start ? t.start : end }
}

/** The plan's range, widened to include every task and milestone */
export function fitRange(plan: Plan): Plan {
  let { start, end } = plan
  for (const t of plan.tasks) {
    if (t.start < start) start = t.start
    if (t.end > end) end = t.end
  }
  for (const m of plan.milestones) {
    if (m.date < start) start = m.date
    if (m.date > end) end = m.date
  }
  return start === plan.start && end === plan.end ? plan : { ...plan, start, end }
}

/** A new plan: today until one year from today, with a first initiative ready to rename */
export function newPlan(today: string, resolution: Resolution = 'months'): Plan {
  const end = localDate(addDays(addMonths(parseLocalDate(today), 12), -1))
  return { start: today, end, resolution, initiatives: [newInitiative('Initiative 1', 'indigo')], tasks: [], milestones: [] }
}

export function newInitiative(name: string, color: InitiativeColor): PlanInitiative {
  return { id: uid(), name, color }
}

/** A new task in an initiative, starting at `from` and lasting about one unit */
export function newTask(from: string, r: Resolution, initiativeId: string, name = 'New task'): PlanTask {
  const len = r === 'weeks' ? 5 : r === 'months' ? 14 : 30
  return { id: uid(), name, start: from, end: shift(from, len - 1), initiativeId }
}

export function newMilestone(date: string, taskId: string, name = 'Milestone', color: MilestoneColor = 'amber'): Milestone {
  return { id: uid(), name, date, taskId, color }
}

/**
 * A saved plan in the current shape, or undefined for plans made before initiatives existed
 * (tasks without an initiative): those are discarded.
 */
export function normalizePlan(plan: unknown): Plan | undefined {
  const p = plan as Partial<Plan> | undefined
  if (!p || !Array.isArray(p.initiatives) || !Array.isArray(p.tasks) || !Array.isArray(p.milestones)) return undefined
  if (p.tasks.some((t) => !t.initiativeId)) return undefined
  return cleanPlan(p as Plan)
}

/** Drop tasks whose initiative is gone and milestones whose task is gone */
export function cleanPlan(plan: Plan): Plan {
  const inits = new Set(plan.initiatives.map((i) => i.id))
  const tasks = plan.tasks.filter((t) => inits.has(t.initiativeId))
  const ids = new Set(tasks.map((t) => t.id))
  const milestones = plan.milestones.filter((m) => m.taskId && ids.has(m.taskId))
  return tasks.length === plan.tasks.length && milestones.length === plan.milestones.length ? plan : { ...plan, tasks, milestones }
}

/** Tasks in display order: grouped by initiative (in initiative order), keeping their order inside each group */
export function tasksByInitiative(plan: Plan): { initiative: PlanInitiative; tasks: PlanTask[] }[] {
  return plan.initiatives.map((initiative) => ({ initiative, tasks: plan.tasks.filter((t) => t.initiativeId === initiative.id) }))
}

export interface InitiativeStats {
  start?: string
  end?: string
  total: number
  done: number
}

/** Date span and progress of an initiative's tasks */
export function initiativeStats(plan: Plan, initiativeId: string, today: string): InitiativeStats {
  const tasks = plan.tasks.filter((t) => t.initiativeId === initiativeId)
  if (!tasks.length) return { total: 0, done: 0 }
  return {
    start: tasks.reduce((m, t) => (t.start < m ? t.start : m), tasks[0].start),
    end: tasks.reduce((m, t) => (t.end > m ? t.end : m), tasks[0].end),
    total: tasks.length,
    done: tasks.filter((t) => t.end < today).length
  }
}

/** Milestone id → the task row it sits on (null when its task no longer exists) */
export function milestoneRows(plan: Pick<Plan, 'tasks' | 'milestones'>): Map<string, string | null> {
  const ids = new Set(plan.tasks.map((t) => t.id))
  return new Map(plan.milestones.map((m) => [m.id, m.taskId && ids.has(m.taskId) ? m.taskId : null]))
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

function validDate(y: number, m: number, d: number): string | null {
  const date = new Date(y, m - 1, d)
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d ? localDate(date) : null
}

/**
 * A date typed by hand: 2027-03-01, 3/1/2027, Mar 1 2027, 1 March 2027, March 1, 2027 — or any quick-add word
 * (21dec, fri, +30, eom, nextweek…). Returns YYYY-MM-DD, or null when it can't be read.
 */
export function parseTypedDate(text: string, today: string): string | null {
  const t = text.trim().toLowerCase().replace(/^@/, '').replace(/,/g, ' ').replace(/\s+/g, ' ')
  if (!t) return null
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t)
  if (m) return validDate(+m[1], +m[2], +m[3])
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(t)
  if (m) {
    const y = m[3].length === 2 ? 2000 + +m[3] : +m[3]
    // Month first unless the first number can't be a month
    return +m[1] > 12 ? validDate(y, +m[2], +m[1]) : validDate(y, +m[1], +m[2])
  }
  const monthOf = (w: string) => MONTHS.findIndex((mo) => w.startsWith(mo) && mo.length >= 3) + 1
  m = /^([a-z]+) (\d{1,2}) (\d{4})$/.exec(t) // Mar 1 2027
  if (m && monthOf(m[1])) return validDate(+m[3], monthOf(m[1]), +m[2])
  m = /^(\d{1,2}) ([a-z]+) (\d{4})$/.exec(t) // 1 Mar 2027
  if (m && monthOf(m[2])) return validDate(+m[3], monthOf(m[2]), +m[1])
  const word = parseDateWord(t.replace(/ /g, ''), parseLocalDate(today))
  return word ?? null
}

export interface KeyMilestone extends Milestone {
  /** Days from today: negative when it has passed */
  daysAway: number
  past: boolean
}

/** Milestones for the summary: upcoming ones (soonest first), then past ones (most recent first) */
export function keyMilestones(plan: Plan | undefined, today: string): KeyMilestone[] {
  if (!plan) return []
  const list = plan.milestones.map((m) => ({ ...m, daysAway: days(today, m.date), past: m.date < today }))
  const upcoming = list.filter((m) => !m.past).sort((a, b) => a.date.localeCompare(b.date))
  const past = list.filter((m) => m.past).sort((a, b) => b.date.localeCompare(a.date))
  return [...upcoming, ...past]
}

/** "today", "in 3 days", "2 weeks ago" */
export function relativeDays(n: number): string {
  if (n === 0) return 'today'
  const abs = Math.abs(n)
  const text = abs < 14 ? `${abs} day${abs === 1 ? '' : 's'}` : abs < 70 ? `${Math.round(abs / 7)} weeks` : `${Math.round(abs / 30)} months`
  return n > 0 ? `in ${text}` : `${text} ago`
}

/** Overall span of a plan's work: first task start → last task end (or the plan range when empty) */
export function planSpan(plan: Plan): { start: string; end: string } {
  const dates = [...plan.tasks.flatMap((t) => [t.start, t.end]), ...plan.milestones.map((m) => m.date)].sort()
  return dates.length ? { start: dates[0], end: dates[dates.length - 1] } : { start: plan.start, end: plan.end }
}

export interface UpcomingItem {
  id: string
  date: string
  kind: 'milestone' | 'start' | 'end' | 'release'
  title: string
  initiative?: PlanInitiative
  task?: PlanTask
  color?: MilestoneColor
}

/**
 * The next dated things in a project, soonest first: milestones, task ends, task starts within two weeks,
 * and the release date.
 */
export function upcomingDates(plan: Plan | undefined, releaseDate: string | undefined, today: string, limit = 8): UpcomingItem[] {
  const out: UpcomingItem[] = []
  if (plan) {
    const inits = new Map(plan.initiatives.map((i) => [i.id, i]))
    const tasks = new Map(plan.tasks.map((t) => [t.id, t]))
    for (const m of plan.milestones) {
      if (m.date < today) continue
      const task = tasks.get(m.taskId)
      out.push({ id: m.id, date: m.date, kind: 'milestone', title: m.name, task, initiative: task && inits.get(task.initiativeId), color: m.color ?? 'amber' })
    }
    const soon = shift(today, 14)
    for (const t of plan.tasks) {
      const initiative = inits.get(t.initiativeId)
      if (t.start >= today && t.start <= soon) out.push({ id: `${t.id}-s`, date: t.start, kind: 'start', title: t.name, task: t, initiative })
      if (t.end >= today) out.push({ id: `${t.id}-e`, date: t.end, kind: 'end', title: t.name, task: t, initiative })
    }
  }
  if (releaseDate && releaseDate >= today) out.push({ id: 'release', date: releaseDate, kind: 'release', title: 'Release' })
  const rank = { milestone: 0, release: 1, end: 2, start: 3 }
  return out.sort((a, b) => a.date.localeCompare(b.date) || rank[a.kind] - rank[b.kind]).slice(0, limit)
}

// ── Domain roll-up: every project's initiatives on one chart ──

/** The resolution that shows a whole span at a readable size */
export function autoResolution(start: string, end: string): Resolution {
  const n = days(start, end)
  return n <= 70 ? 'weeks' : n <= 460 ? 'months' : 'quarters'
}

export type InitiativeStatus = 'not-started' | 'in-progress' | 'finished' | 'at-risk' | 'empty'

export const INITIATIVE_STATUS_LABELS: Record<InitiativeStatus, string> = {
  'not-started': 'Not started',
  'in-progress': 'In progress',
  finished: 'Finished',
  'at-risk': 'At risk',
  empty: 'No tasks'
}

export interface RollupInitiative {
  projectId: string
  projectName: string
  releaseDate?: string
  initiative: PlanInitiative
  start?: string
  end?: string
  total: number
  done: number
  milestones: Milestone[]
  nextMilestone?: Milestone
  status: InitiativeStatus
}

export interface RollupProject {
  id: string
  name: string
  releaseDate?: string
  span?: { start: string; end: string }
  total: number
  done: number
  initiatives: RollupInitiative[]
}

export interface DomainRollup {
  /** Covers every task, milestone and release date (undefined when there's nothing dated) */
  range?: { start: string; end: string }
  projects: RollupProject[]
  /** All initiatives across the projects, by end date */
  initiatives: RollupInitiative[]
  total: number
  done: number
  nextMilestone?: Milestone & { projectId: string; projectName: string }
}

/** Status of an initiative on a given day; late against the project's release date means at risk */
export function initiativeStatus(st: { start?: string; end?: string; total: number; done: number }, today: string, releaseDate?: string): InitiativeStatus {
  if (!st.total || !st.start || !st.end) return 'empty'
  if (st.done === st.total) return 'finished'
  if (releaseDate && (st.end > releaseDate || today > releaseDate)) return 'at-risk'
  return st.start > today ? 'not-started' : 'in-progress'
}

export function domainRollup(projects: { id: string; name: string; releaseDate?: string; plan?: Plan }[], today: string): DomainRollup {
  const dates: string[] = []
  let nextMilestone: DomainRollup['nextMilestone']
  const out: RollupProject[] = projects.map((p) => {
    if (p.releaseDate) dates.push(p.releaseDate)
    const plan = p.plan
    if (!plan || (!plan.tasks.length && !plan.milestones.length)) {
      return { id: p.id, name: p.name, releaseDate: p.releaseDate, total: 0, done: 0, initiatives: [] }
    }
    const span = planSpan(plan)
    dates.push(span.start, span.end)
    for (const m of plan.milestones) {
      if (m.date >= today && (!nextMilestone || m.date < nextMilestone.date)) nextMilestone = { ...m, projectId: p.id, projectName: p.name }
    }
    const initiatives = plan.initiatives.map((initiative) => {
      const st = initiativeStats(plan, initiative.id, today)
      const taskIds = new Set(plan.tasks.filter((t) => t.initiativeId === initiative.id).map((t) => t.id))
      const milestones = plan.milestones.filter((m) => taskIds.has(m.taskId)).sort((a, b) => a.date.localeCompare(b.date))
      return {
        projectId: p.id,
        projectName: p.name,
        releaseDate: p.releaseDate,
        initiative,
        ...st,
        milestones,
        nextMilestone: milestones.find((m) => m.date >= today),
        status: initiativeStatus(st, today, p.releaseDate)
      }
    })
    return {
      id: p.id,
      name: p.name,
      releaseDate: p.releaseDate,
      span,
      total: plan.tasks.length,
      done: plan.tasks.filter((t) => t.end < today).length,
      initiatives
    }
  })
  dates.sort()
  const all = out.flatMap((p) => p.initiatives)
  return {
    range: dates.length ? { start: dates[0], end: dates[dates.length - 1] } : undefined,
    projects: out,
    initiatives: [...all].sort((a, b) => (a.end ?? '9999').localeCompare(b.end ?? '9999') || a.initiative.name.localeCompare(b.initiative.name)),
    total: out.reduce((s, p) => s + p.total, 0),
    done: out.reduce((s, p) => s + p.done, 0),
    nextMilestone
  }
}

// ── Tags & links on initiatives and tasks ──

export const TAG_COLORS: Record<TagColor, { hue: number; sat: number; label: string }> = {
  blue: { hue: 212, sat: 75, label: 'Blue' },
  green: { hue: 142, sat: 55, label: 'Green' },
  orange: { hue: 24, sat: 85, label: 'Orange' },
  purple: { hue: 268, sat: 60, label: 'Purple' },
  red: { hue: 0, sat: 72, label: 'Red' },
  teal: { hue: 173, sat: 65, label: 'Teal' },
  pink: { hue: 330, sat: 70, label: 'Pink' },
  yellow: { hue: 45, sat: 85, label: 'Yellow' },
  gray: { hue: 220, sat: 10, label: 'Gray' }
}
export const TAG_COLOR_ORDER = Object.keys(TAG_COLORS) as TagColor[]

/** The colour used least so far (first in palette order on a tie) */
export function nextTagColor(tags: Pick<Tag, 'color'>[]): TagColor {
  const count = (c: TagColor) => tags.filter((t) => t.color === c).length
  return TAG_COLOR_ORDER.reduce((best, c) => (count(c) < count(best) ? c : best), TAG_COLOR_ORDER[0])
}

/** A task's tags: its own first, then its initiative's (marked inherited), no duplicates */
export function taskTags(plan: Pick<Plan, 'initiatives'>, task: Pick<PlanTask, 'tagIds' | 'initiativeId'>): { id: string; inherited: boolean }[] {
  const own = [...new Set(task.tagIds ?? [])]
  const fromInit = plan.initiatives.find((i) => i.id === task.initiativeId)?.tagIds ?? []
  return [...own.map((id) => ({ id, inherited: false })), ...fromInit.filter((id) => !own.includes(id)).map((id) => ({ id, inherited: true }))]
}

/** Any of the filter tags present? (An empty filter matches everything) */
export function matchesTags(ids: string[], filter: string[]): boolean {
  return !filter.length || filter.some((f) => ids.includes(f))
}

/** An initiative stays lit when it, or any of its tasks, has a filter tag */
export function initiativeMatches(plan: Plan, init: PlanInitiative, filter: string[]): boolean {
  if (matchesTags(init.tagIds ?? [], filter)) return true
  return plan.tasks.some((t) => t.initiativeId === init.id && matchesTags(t.tagIds ?? [], filter))
}

/** Every tag used in a plan (initiatives and tasks) */
export function planTagIds(plan: Plan | undefined): string[] {
  if (!plan) return []
  return [...new Set([...plan.initiatives.flatMap((i) => i.tagIds ?? []), ...plan.tasks.flatMap((t) => t.tagIds ?? [])])]
}

/** Remove a tag from every initiative and task of a plan (returns the same plan when it wasn't used) */
export function stripTag(plan: Plan, tagId: string): Plan {
  if (!planTagIds(plan).includes(tagId)) return plan
  const strip = <T extends { tagIds?: string[] }>(x: T): T => (x.tagIds?.includes(tagId) ? { ...x, tagIds: x.tagIds.filter((t) => t !== tagId) } : x)
  return { ...plan, initiatives: plan.initiatives.map(strip), tasks: plan.tasks.map(strip) }
}

/**
 * A link typed by hand: "jira.example.com/ABC-1" → "https://jira.example.com/ABC-1".
 * Only web and mail links; anything else (javascript:, file:, junk) is null.
 */
export function normalizeUrl(text: string): string | null {
  const t = text.trim()
  if (!t || /\s/.test(t)) return null
  if (/^mailto:[^@\s]+@[^@\s]+\.[^@\s]+$/i.test(t)) return t
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(t) ? t : `https://${t}`
  try {
    const u = new URL(withScheme)
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null
    if (!u.hostname.includes('.') && u.hostname !== 'localhost') return null
    return u.toString()
  } catch {
    return null
  }
}

// ── Initiative reference docs ──

export const INITIATIVES_FOLDER = 'Initiatives'
export const INITIATIVE_SUFFIX = '_initiative'

/** Letters, digits and single spaces only ("Q1: Build / ship!" → "Q1 Build ship") */
export function cleanFileName(name: string): string {
  return name
    .replace(/[^\p{L}\p{N} ]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** "<Clean name>_initiative"; `project` is added when the plain name is already taken */
export function initiativeNoteTitle(name: string, project?: string): string {
  const base = cleanFileName(project ? `${name} ${project}` : name) || 'Initiative'
  return `${base}${INITIATIVE_SUFFIX}`
}

/** The reference doc's starting content */
export function initiativeTemplate(init: Pick<PlanInitiative, 'name' | 'url'>, project: { name: string; noteTitle?: string }, tasks: Pick<PlanTask, 'name' | 'start' | 'end'>[]): string {
  const projectLink = project.noteTitle ? `[[${project.noteTitle}|${project.name}]]` : project.name
  const taskLines = tasks.length ? tasks.map((t) => `- ${t.name} (${t.start} → ${t.end})`).join('\n') : '- '
  return `# ${init.name}

Initiative in ${projectLink}${init.url ? ` · [Link](${init.url})` : ''}

## Goal

## Tasks

${taskLines}

## Decisions

## Notes
`
}
