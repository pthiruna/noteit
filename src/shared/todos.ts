import type { Category, SortSpec, Todo, TodoData } from './types'

export const INBOX_ID = 'inbox'

export const SMART_VIEWS = ['all', 'today', 'upcoming', 'overdue', 'completed'] as const
export type SmartView = (typeof SMART_VIEWS)[number]

/** A view key is either a smart view name or "cat:<categoryId>". */
export type ViewKey = SmartView | `cat:${string}`

export const PRIORITY_LABELS = ['None', 'Low', 'Medium', 'High', 'Urgent'] as const

export const SORT_LABELS: Record<SortSpec['key'], string> = {
  created: 'Date created',
  due: 'Due date',
  priority: 'Priority',
  title: 'Title'
}

export const DEFAULT_SORT: SortSpec = { key: 'created', dir: 'desc' }

export function defaultTodoData(): TodoData {
  return {
    version: 1,
    categories: [
      { id: INBOX_ID, name: 'Inbox' },
      { id: 'personal', name: 'Personal' },
      { id: 'work', name: 'Work' }
    ],
    todos: []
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

/**
 * Sort todos. Todos without a due date always sort after dated ones,
 * whichever direction is chosen. Ties break on newest first.
 */
export function sortTodos(todos: Todo[], spec: SortSpec): Todo[] {
  const sign = spec.dir === 'asc' ? 1 : -1
  const tie = (a: Todo, b: Todo) => b.createdAt - a.createdAt
  return [...todos].sort((a, b) => {
    switch (spec.key) {
      case 'created':
        return sign * (a.createdAt - b.createdAt) || a.title.localeCompare(b.title)
      case 'priority':
        return sign * (a.priority - b.priority) || tie(a, b)
      case 'title':
        return sign * a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }) || tie(a, b)
      case 'due': {
        if (!a.due && !b.due) return tie(a, b)
        if (!a.due) return 1
        if (!b.due) return -1
        return sign * a.due.localeCompare(b.due) || b.priority - a.priority || tie(a, b)
      }
    }
  })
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
