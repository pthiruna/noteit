/**
 * Import projects, initiatives, tasks and milestones from a CSV file:
 *   Project, Initiative, Task, Start Date, End Date, Milestones, Initiative link, Task link
 * Milestones cell: [{"Beta":"2027-02-15"},{"GA":"2027-04-30"}]. Pure and unit-tested.
 */
import { fitRange, nextInitiativeColor, normalizeUrl, parseTypedDate } from './gantt'
import { uid } from './todos'
import type { Plan, Resolution } from './types'

/** RFC 4180 CSV: quoted fields with commas, newlines and "" escapes; a BOM and \r\n are fine */
export function parseCsv(text: string): string[][] {
  const s = text.replace(/^﻿/, '')
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]
    if (quoted) {
      if (ch === '"') {
        if (s[i + 1] === '"') {
          field += '"'
          i++
        } else quoted = false
      } else field += ch
    } else if (ch === '"' && field === '') quoted = true
    else if (ch === ',') {
      row.push(field)
      field = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i++
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else field += ch
  }
  if (field !== '' || row.length) {
    row.push(field)
    rows.push(row)
  }
  // Drop blank lines
  return rows.filter((r) => r.some((c) => c.trim() !== ''))
}

type Column = 'project' | 'initiative' | 'task' | 'start' | 'end' | 'milestones' | 'initiativeLink' | 'taskLink'

/** Which column is which, by header name (case, spaces and small typos don't matter) */
export function mapHeader(header: string[]): Partial<Record<Column, number>> {
  const map: Partial<Record<Column, number>> = {}
  header.forEach((h, i) => {
    const k = h.toLowerCase().replace(/[^a-z]/g, '')
    const isInit = /^ini?ti?a?i?ti?ve?/.test(k) || k.startsWith('init')
    let col: Column | undefined
    if (k.includes('link') || k.includes('url')) col = isInit ? 'initiativeLink' : k.startsWith('task') ? 'taskLink' : undefined
    else if (k === 'project' || k === 'projectname' || k === 'projects') col = 'project'
    else if (isInit) col = 'initiative'
    else if (k === 'task' || k === 'taskname' || k === 'tasks') col = 'task'
    else if (k.startsWith('start')) col = 'start'
    else if (k.startsWith('end') || k === 'finish' || k.startsWith('due')) col = 'end'
    else if (k.startsWith('milestone')) col = 'milestones'
    if (col && map[col] === undefined) map[col] = i
  })
  return map
}

export interface ImportMilestone {
  name: string
  date: string
}
export interface ImportTask {
  name: string
  start: string
  end: string
  url?: string
  milestones: ImportMilestone[]
  row: number
}
export interface ImportInitiative {
  name: string
  url?: string
  tasks: ImportTask[]
  /** Milestones on a row without a task: they go on the initiative's last task */
  milestones: ImportMilestone[]
}
export interface ImportProject {
  name: string
  initiatives: ImportInitiative[]
}
export interface ImportNote {
  row: number
  message: string
}
export interface ParsedImport {
  projects: ImportProject[]
  notes: ImportNote[]
  /** Data rows read (not counting the header) */
  rows: number
  /** Required columns that are missing */
  missing: string[]
}

/** A date written in a common way: 2027-03-01, 3/1/2027, 2027/03/01, Mar 1 2027, 1 March 2027… */
export function parseImportDate(text: string, today: string): string | null {
  const t = text.trim()
  if (!t) return null
  const ymd = /^(\d{4})[/.](\d{1,2})[/.](\d{1,2})$/.exec(t)
  if (ymd) return parseTypedDate(`${ymd[1]}-${ymd[2]}-${ymd[3]}`, today)
  // Spreadsheets sometimes add a time: 2027-03-01 00:00:00 / 2027-03-01T00:00
  const iso = /^(\d{4}-\d{1,2}-\d{1,2})[T ]/.exec(t)
  if (iso) return parseTypedDate(iso[1], today)
  return parseTypedDate(t, today)
}

/**
 * The Milestones cell: [{"Beta":"2027-02-15"},{"GA":"2027-04-30"}] — also a single object,
 * several names in one object, or single/curly quotes as spreadsheets like to write them.
 */
export function parseMilestones(cell: string, today: string): { milestones: ImportMilestone[]; errors: string[] } {
  const t = cell.trim()
  if (!t || t === '[]') return { milestones: [], errors: [] }
  const tryJson = (s: string): unknown => {
    try {
      return JSON.parse(s)
    } catch {
      return undefined
    }
  }
  let data = tryJson(t) ?? tryJson(t.replace(/[“”]/g, '"').replace(/[‘’]/g, "'")) ?? tryJson(t.replace(/[“”‘’']/g, '"'))
  if (data === undefined) return { milestones: [], errors: [`Milestones aren't in the [{"Name":"date"}] format: ${t.slice(0, 60)}`] }
  if (!Array.isArray(data)) data = [data]
  const milestones: ImportMilestone[] = []
  const errors: string[] = []
  for (const item of data as unknown[]) {
    if (!item || typeof item !== 'object') {
      errors.push(`Ignored a milestone that isn't {"Name":"date"}: ${JSON.stringify(item)}`)
      continue
    }
    for (const [name, value] of Object.entries(item as Record<string, unknown>)) {
      const date = typeof value === 'string' ? parseImportDate(value, today) : null
      if (!name.trim()) errors.push('Ignored a milestone without a name')
      else if (!date) errors.push(`Milestone “${name}”: can't read the date “${String(value)}”`)
      else milestones.push({ name: name.trim(), date })
    }
  }
  return { milestones, errors }
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/**
 * Read the CSV into projects → initiatives → tasks. A blank Project or Initiative cell means
 * "same as the row above" (handy for spreadsheets with merged cells). Problems become notes
 * (with the spreadsheet row number) instead of stopping the import.
 */
export function readImport(text: string, today: string): ParsedImport {
  const table = parseCsv(text)
  const notes: ImportNote[] = []
  if (!table.length) return { projects: [], notes, rows: 0, missing: ['Project', 'Initiative'] }
  const col = mapHeader(table[0])
  const missing = (['project', 'initiative'] as Column[]).filter((c) => col[c] === undefined).map((c) => (c === 'project' ? 'Project' : 'Initiative'))
  if (missing.length) return { projects: [], notes, rows: table.length - 1, missing }

  const projects: ImportProject[] = []
  let lastProject = ''
  let lastInitiative = ''
  table.slice(1).forEach((cells, i) => {
    const row = i + 2 // spreadsheet row number (1 is the header)
    // A leading ' was added on export so spreadsheets don't run cells starting with = + - @ as formulas
    const get = (c: Column) => (col[c] !== undefined ? (cells[col[c]!] ?? '').trim().replace(/^'(?=[=+\-@])/, '') : '')
    const projectName = get('project') || lastProject
    if (get('project') && !same(get('project'), lastProject)) lastInitiative = ''
    const initName = get('initiative') || lastInitiative
    if (!projectName) return notes.push({ row, message: 'No project name: row skipped' })
    if (!initName) return notes.push({ row, message: `No initiative for project “${projectName}”: row skipped` })
    lastProject = projectName
    lastInitiative = initName

    let project = projects.find((p) => same(p.name, projectName))
    if (!project) projects.push((project = { name: projectName, initiatives: [] }))
    let init = project.initiatives.find((x) => same(x.name, initName))
    if (!init) project.initiatives.push((init = { name: initName, tasks: [], milestones: [] }))

    const initLink = get('initiativeLink')
    if (initLink) {
      const u = normalizeUrl(initLink)
      if (u) init.url = u
      else notes.push({ row, message: `Initiative link isn't a web link: ${initLink}` })
    }

    const ms = parseMilestones(get('milestones'), today)
    for (const e of ms.errors) notes.push({ row, message: e })

    const taskName = get('task')
    if (!taskName) {
      init.milestones.push(...ms.milestones)
      return
    }
    let start = parseImportDate(get('start'), today)
    let end = parseImportDate(get('end'), today)
    if (get('start') && !start) notes.push({ row, message: `Task “${taskName}”: can't read the start date “${get('start')}”` })
    if (get('end') && !end) notes.push({ row, message: `Task “${taskName}”: can't read the end date “${get('end')}”` })
    if (!start && !end) return notes.push({ row, message: `Task “${taskName}” has no dates: skipped` })
    start = start ?? end!
    end = end ?? start
    if (end < start) {
      notes.push({ row, message: `Task “${taskName}” ends before it starts: end set to the start date` })
      end = start
    }
    let url: string | undefined
    const taskLink = get('taskLink')
    if (taskLink) {
      url = normalizeUrl(taskLink) ?? undefined
      if (!url) notes.push({ row, message: `Task link isn't a web link: ${taskLink}` })
    }
    const existing = init.tasks.find((t) => same(t.name, taskName))
    if (existing) {
      notes.push({ row, message: `Task “${taskName}” appears again in ${initName}: the later row wins` })
      Object.assign(existing, { start, end, url: url ?? existing.url, row })
      existing.milestones.push(...ms.milestones)
    } else init.tasks.push({ name: taskName, start, end, url, milestones: ms.milestones, row })
  })
  return { projects, notes, rows: table.length - 1, missing: [] }
}

export interface MergeCounts {
  initiatives: number
  tasks: number
  updatedTasks: number
  milestones: number
}

/**
 * Add an imported project's initiatives, tasks and milestones to a plan (or a new plan). Matching is by
 * name (ignoring case): existing tasks get the CSV's dates and links; nothing is deleted.
 */
export function mergeIntoPlan(plan: Plan | undefined, project: ImportProject, opts: { today: string; resolution: Resolution }): { plan: Plan; counts: MergeCounts; notes: string[] } {
  const counts: MergeCounts = { initiatives: 0, tasks: 0, updatedTasks: 0, milestones: 0 }
  const notes: string[] = []
  let p: Plan = plan
    ? { ...plan, initiatives: [...plan.initiatives], tasks: [...plan.tasks], milestones: [...plan.milestones] }
    : { start: opts.today, end: opts.today, resolution: opts.resolution, initiatives: [], tasks: [], milestones: [] }

  const addMilestone = (taskId: string, m: ImportMilestone) => {
    const i = p.milestones.findIndex((x) => x.taskId === taskId && same(x.name, m.name))
    if (i >= 0) p.milestones[i] = { ...p.milestones[i], date: m.date }
    else {
      p.milestones.push({ id: uid(), name: m.name, date: m.date, taskId, color: 'amber' })
      counts.milestones++
    }
  }

  for (const ii of project.initiatives) {
    let init = p.initiatives.find((x) => same(x.name, ii.name))
    if (!init) {
      init = { id: uid(), name: ii.name, color: nextInitiativeColor(p) }
      p.initiatives.push(init)
      counts.initiatives++
    }
    if (ii.url && init.url !== ii.url) {
      init = { ...init, url: ii.url }
      const id = init.id
      p.initiatives = p.initiatives.map((x) => (x.id === id ? init! : x))
    }
    for (const it of ii.tasks) {
      const idx = p.tasks.findIndex((t) => t.initiativeId === init!.id && same(t.name, it.name))
      let taskId: string
      if (idx >= 0) {
        const t = p.tasks[idx]
        taskId = t.id
        if (t.start !== it.start || t.end !== it.end || (it.url && t.url !== it.url)) {
          p.tasks[idx] = { ...t, start: it.start, end: it.end, url: it.url ?? t.url }
          counts.updatedTasks++
        }
      } else {
        taskId = uid()
        p.tasks.push({ id: taskId, name: it.name, start: it.start, end: it.end, initiativeId: init.id, ...(it.url && { url: it.url }) })
        counts.tasks++
      }
      for (const m of it.milestones) addMilestone(taskId, m)
    }
    if (ii.milestones.length) {
      // Milestones on an initiative-only row sit on the initiative's last-ending task
      const last = p.tasks.filter((t) => t.initiativeId === init!.id).sort((a, b) => b.end.localeCompare(a.end))[0]
      if (last) for (const m of ii.milestones) addMilestone(last.id, m)
      else notes.push(`${ii.name}: milestones need a task to sit on (${ii.milestones.map((m) => m.name).join(', ')} skipped)`)
    }
  }

  // A brand-new plan spans its work; an existing one grows to fit
  if (!plan && p.tasks.length) {
    const dates = [...p.tasks.flatMap((t) => [t.start, t.end]), ...p.milestones.map((m) => m.date)].sort()
    p = { ...p, start: dates[0], end: dates[dates.length - 1] }
  }
  return { plan: fitRange(p), counts, notes }
}

/** An example file, shown in the import dialog */
export const CSV_EXAMPLE = `Project,Initiative,Task,Start Date,End Date,Milestones,Initiative link,Task link
Atlas,Discovery,User interviews,2027-01-04,2027-01-29,"[{""Research done"":""2027-01-29""}]",https://wiki.example.com/atlas,
Atlas,Build,API,2027-02-01,2027-03-31,"[{""Beta"":""2027-03-15""},{""API freeze"":""2027-03-31""}]",,https://jira.example.com/ATL-12`

// ── Export ──

export const CSV_HEADER = ['Project', 'Initiative', 'Task', 'Start Date', 'End Date', 'Milestones', 'Initiative link', 'Task link']

/** One CSV cell: quoted when needed; cells a spreadsheet would treat as a formula get a leading ' */
export function csvCell(value: string | undefined): string {
  let v = value ?? ''
  if (/^[=+\-@]/.test(v)) v = `'${v}`
  return /[",\r\n]|^\s|\s$/.test(v) ? `"${v.replace(/"/g, '""')}"` : v
}

/**
 * Projects' plans as CSV in the import format: one row per task (initiatives without tasks get a row
 * of their own), milestones on their task's row, each initiative's link on its first row.
 * Projects without a plan are left out. Lines end with \r\n, as spreadsheets expect.
 */
export function exportCsv(projects: { name: string; plan?: Plan }[]): { csv: string; projects: number; tasks: number; skipped: string[] } {
  const lines = [CSV_HEADER.map(csvCell).join(',')]
  let count = 0
  let tasks = 0
  const skipped: string[] = []
  for (const p of projects) {
    const plan = p.plan
    if (!plan || !plan.initiatives.length) {
      skipped.push(p.name)
      continue
    }
    count++
    for (const init of plan.initiatives) {
      const its = plan.tasks.filter((t) => t.initiativeId === init.id)
      if (!its.length) {
        lines.push([p.name, init.name, '', '', '', '', init.url ?? '', ''].map(csvCell).join(','))
        continue
      }
      its.forEach((t, i) => {
        const ms = plan.milestones
          .filter((m) => m.taskId === t.id)
          .sort((a, b) => a.date.localeCompare(b.date))
          .map((m) => ({ [m.name]: m.date }))
        lines.push([p.name, init.name, t.name, t.start, t.end, ms.length ? JSON.stringify(ms) : '', i === 0 ? init.url ?? '' : '', t.url ?? ''].map(csvCell).join(','))
        tasks++
      })
    }
  }
  return { csv: lines.join('\r\n') + '\r\n', projects: count, tasks, skipped }
}
