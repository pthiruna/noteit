import type { Category, SortSpec, Todo, TodoData } from './types'

export const INBOX_ID = 'inbox'
/** Default list for tasks handed to (or waiting on) a contact */
export const FOLLOWUP_ID = 'followup'

export const SMART_VIEWS = ['all', 'today', 'upcoming', 'overdue', 'completed'] as const
export type SmartView = (typeof SMART_VIEWS)[number]

/** A view key is either a smart view name or "cat:<categoryId>". */
export type ViewKey = SmartView | `cat:${string}`

export const PRIORITY_LABELS = ['None', 'Low', 'Medium', 'High', 'Urgent'] as const

export const SORT_LABELS: Record<SortSpec['key'], string> = {
  due: 'Due date',
  priority: 'Priority',
  created: 'Date created',
  title: 'Title',
  list: 'List',
  project: 'Project',
  assignee: 'Assigned to',
  completed: 'Date completed'
}

/** Order of the keys in menus and for `s` */
export const SORT_KEYS = Object.keys(SORT_LABELS) as SortSpec['key'][]

/** The direction a key reads best in: A→Z and soonest first, but newest and highest first */
export const NATURAL_DIR: Record<SortSpec['key'], 'asc' | 'desc'> = {
  due: 'asc',
  priority: 'desc',
  created: 'desc',
  title: 'asc',
  list: 'asc',
  project: 'asc',
  assignee: 'asc',
  completed: 'desc'
}

/** Keys that split the list into headed groups */
export const GROUPED_SORTS: SortSpec['key'][] = ['list', 'project', 'assignee', 'priority']

/** Names for sorting and grouping by list, project and assignee */
export interface SortNames {
  list?: (id: string) => string | undefined
  project?: (id: string) => string | undefined
  contact?: (id: string) => string | undefined
}

export const DEFAULT_SORT: SortSpec = { key: 'created', dir: 'desc' }

export function defaultTodoData(): TodoData {
  return {
    version: 1,
    categories: [
      { id: INBOX_ID, name: 'Inbox' },
      { id: FOLLOWUP_ID, name: 'Followup' },
      { id: 'personal', name: 'Personal' },
      { id: 'work', name: 'Work' }
    ],
    todos: [],
    seeded: [FOLLOWUP_ID]
  }
}

export function localDate(d: Date = new Date()): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function parseLocalDate(s: string): Date {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}

/** The category itself plus all nested sub-categories. */
export function descendantIds(categories: Category[], id: string): Set<string> {
  const ids = new Set([id])
  let grew = true
  while (grew) {
    grew = false
    for (const c of categories) {
      if (c.parentId && ids.has(c.parentId) && !ids.has(c.id)) {
        ids.add(c.id)
        grew = true
      }
    }
  }
  return ids
}

export function categoryPath(categories: Category[], id: string): string {
  const byId = new Map(categories.map((c) => [c.id, c]))
  const parts: string[] = []
  let cur = byId.get(id)
  let guard = 0
  while (cur && guard++ < 20) {
    parts.unshift(cur.name)
    cur = cur.parentId ? byId.get(cur.parentId) : undefined
  }
  return parts.join(' › ')
}

export function matchesView(
  todo: Todo,
  view: ViewKey,
  categories: Category[],
  today: string,
  showCompleted: boolean
): boolean {
  const done = todo.completedAt !== undefined
  if (view === 'completed') return done
  if (done && !showCompleted) return false
  switch (view) {
    case 'all':
      return true
    case 'today':
      return todo.due !== undefined && todo.due <= today && (todo.due === today || !done)
    case 'upcoming':
      return todo.due !== undefined && todo.due > today
    case 'overdue':
      return todo.due !== undefined && todo.due < today && !done
    default: {
      const catId = view.slice(4)
      return descendantIds(categories, catId).has(todo.categoryId)
    }
  }
}

export function filterTodos(
  data: TodoData,
  view: ViewKey,
  opts: { today: string; showCompleted: boolean; text?: string }
): Todo[] {
  const text = opts.text?.trim().toLowerCase()
  return data.todos.filter(
    (t) =>
      matchesView(t, view, data.categories, opts.today, opts.showCompleted) &&
      (!text || t.title.toLowerCase().includes(text) || (t.notes ?? '').toLowerCase().includes(text))
  )
}

/** The value a todo is sorted by; undefined/'' means "none" and always sorts last */
function sortValue(t: Todo, key: SortSpec['key'], names: SortNames): string | number | undefined {
  switch (key) {
    case 'created':
      return t.createdAt
    case 'priority':
      return t.priority
    case 'title':
      return t.title
    case 'due':
      return t.due
    case 'completed':
      return t.completedAt
    case 'list':
      return names.list?.(t.categoryId) ?? t.categoryId
    case 'project':
      return t.projectId ? names.project?.(t.projectId) : undefined
    case 'assignee':
      return t.contactId ? names.contact?.(t.contactId) : undefined
  }
}

function compareBy(a: Todo, b: Todo, key: SortSpec['key'], dir: 'asc' | 'desc', names: SortNames): number {
  const va = sortValue(a, key, names)
  const vb = sortValue(b, key, names)
  const noneA = va === undefined || va === ''
  const noneB = vb === undefined || vb === ''
  if (noneA || noneB) return noneA && noneB ? 0 : noneA ? 1 : -1
  const sign = dir === 'asc' ? 1 : -1
  return sign * (typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va).localeCompare(String(vb), undefined, { sensitivity: 'base', numeric: true }))
}

/**
 * Sort todos by a key, then the optional tie-breaker, then newest first.
 * Tasks with nothing to sort by (no due date, no project, nobody assigned…) always go last, whichever
 * direction is chosen. Without a tie-breaker, due dates break ties on priority.
 */
export function sortTodos(todos: Todo[], spec: SortSpec, names: SortNames = {}): Todo[] {
  const then = spec.then ?? (spec.key === 'due' ? 'priority' : spec.key === 'created' ? 'title' : undefined)
  return [...todos].sort(
    (a, b) =>
      compareBy(a, b, spec.key, spec.dir, names) ||
      (then && then !== spec.key ? compareBy(a, b, then, NATURAL_DIR[then], names) : 0) ||
      b.createdAt - a.createdAt
  )
}

/** Heading for a todo's group when sorting by list, project, assignee or priority */
export function sortGroup(t: Todo, key: SortSpec['key'], names: SortNames): string | null {
  if (!GROUPED_SORTS.includes(key)) return null
  if (key === 'priority') return t.priority ? `${PRIORITY_LABELS[t.priority]} priority` : 'No priority'
  const v = sortValue(t, key, names)
  if (v === undefined || v === '') return key === 'project' ? 'No project' : key === 'assignee' ? 'Not assigned' : 'No list'
  return String(v)
}

export function countFor(data: TodoData, view: ViewKey, today: string): number {
  return data.todos.filter((t) => matchesView(t, view, data.categories, today, false)).length
}

export function uid(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8)
}

export interface FolderTarget {
  /** New parent folder, or undefined for the top level */
  parentId?: string
  /** Place directly before this folder (a sibling under parentId) */
  beforeId?: string
  /** Place directly after this folder (a sibling under parentId) */
  afterId?: string
}

/** Whether `id` may be moved to `target` (not the Inbox, not into itself or its own sub-folders). */
export function canMoveCategory(categories: Category[], id: string, target: FolderTarget): boolean {
  if (id === INBOX_ID || !categories.some((c) => c.id === id)) return false
  const own = descendantIds(categories, id)
  if (target.parentId && own.has(target.parentId)) return false
  if (target.parentId && !categories.some((c) => c.id === target.parentId)) return false
  if (target.beforeId === id || target.afterId === id) return false
  return true
}

/**
 * Move a folder (with its sub-folders) under a new parent and/or next to a sibling.
 * Sibling order follows array order, so the folder is re-inserted at the right spot.
 * Returns null when the move is not allowed.
 */
export function moveCategory(categories: Category[], id: string, target: FolderTarget): Category[] | null {
  if (!canMoveCategory(categories, id, target)) return null
  const moving = categories.find((c) => c.id === id)!
  const rest = categories.filter((c) => c.id !== id)
  const moved: Category = { ...moving, parentId: target.parentId }
  if (!moved.parentId) delete moved.parentId
  let index = rest.length
  if (target.beforeId) {
    const i = rest.findIndex((c) => c.id === target.beforeId)
    if (i >= 0) index = i
  } else if (target.afterId) {
    const i = rest.findIndex((c) => c.id === target.afterId)
    if (i >= 0) index = i + 1
  }
  rest.splice(index, 0, moved)
  return rest
}
