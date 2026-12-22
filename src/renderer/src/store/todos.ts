import { create } from 'zustand'
import { categoryPath, descendantIds, INBOX_ID, localDate, moveCategory, uid, type FolderTarget, type ViewKey } from '@shared/todos'
import type { Category, Priority, Todo, TodoData } from '@shared/types'
import { confirmAction, promptText, toast, useApp } from './app'

/** Who the date picker is for: the quick-add draft, or one or more tasks. */
export type DatePickerTarget = { target: 'quickadd' | string[]; anchor: DOMRect } | null

/** Fields parsed from quick-add text; undefined means "not given", due null means "no date". */
export interface NewTodo {
  title: string
  due?: string | null
  priority?: Priority
  categoryId?: string
  projectId?: string
  initiativeId?: string
  contactId?: string
}

interface TodosState {
  data: TodoData
  loaded: boolean
  view: ViewKey
  /** The cursor row (keyboard focus) */
  selectedId: string | null
  /** Multi-selection. Empty means "just the cursor row". */
  marked: string[]
  /** Where a shift-range starts */
  anchorId: string | null
  detailId: string | null
  filter: string
  datePicker: DatePickerTarget
  /** Tasks being moved with the list picker */
  moveTodoIds: string[] | null
  /** Folder being moved with the list picker */
  moveFolderId: string | null
  /** Draft for the quick-add bar */
  draft: { priority: Priority; due?: string; categoryId?: string; projectId?: string; initiativeId?: string; contactId?: string }

  load(): Promise<void>
  commit(mutate: (d: TodoData) => TodoData): void
  setView(view: ViewKey): void
  select(id: string | null): void
  toggleMark(id: string): void
  selectRange(toId: string, order: string[]): void
  clearMarks(): void
  targets(): string[]
  add(input: NewTodo): Todo | null
  update(id: string, patch: Partial<Todo>): void
  updateMany(ids: string[], patch: Partial<Todo>): void
  toggle(id: string): void
  remove(id: string): void
  removeMany(ids: string[]): Promise<void>
  moveTodos(ids: string[], categoryId: string): void
  moveFolder(id: string, target: FolderTarget): boolean
  addCategory(parentId?: string): Promise<void>
  renameCategory(id: string): Promise<void>
  deleteCategory(id: string): Promise<void>
  toggleCollapsed(id: string, collapsed?: boolean): void
}

let saveTimer: ReturnType<typeof setTimeout> | undefined
const plural = (n: number, word = 'task') => `${n} ${word}${n === 1 ? '' : 's'}`

export const useTodos = create<TodosState>((set, get) => ({
  data: { version: 1, categories: [], todos: [] },
  loaded: false,
  view: 'all',
  selectedId: null,
  marked: [],
  anchorId: null,
  detailId: null,
  filter: '',
  datePicker: null,
  moveTodoIds: null,
  moveFolderId: null,
  draft: { priority: 0 },

  load: async () => {
    const data = await window.api.loadTodos()
    const last = useApp.getState().settings?.lastTodoView as ViewKey | undefined
    const validLast = last && (!last.startsWith('cat:') || data.categories.some((c) => `cat:${c.id}` === last))
    set({ data, loaded: true, view: validLast ? last! : 'all' })
  },

  commit: (mutate) => {
    const data = mutate(get().data)
    set({ data })
    clearTimeout(saveTimer)
    saveTimer = setTimeout(() => window.api.saveTodos(get().data), 150)
  },

  setView: (view) => {
    set((s) => ({ view, selectedId: null, marked: [], anchorId: null, detailId: null, draft: { ...s.draft, categoryId: undefined } }))
    useApp.getState().updateSettings({ lastTodoView: view })
  },

  // ── Selection ──────────────────────────────────────────
  select: (id) => set((s) => ({ selectedId: id, marked: [], anchorId: id, detailId: s.detailId && id ? id : s.detailId })),

  toggleMark: (id) =>
    set((s) => {
      const base = s.marked.length ? s.marked : s.selectedId ? [s.selectedId] : []
      const marked = base.includes(id) ? base.filter((m) => m !== id) : [...base, id]
      return { marked, selectedId: id, anchorId: id }
    }),

  selectRange: (toId, order) =>
    set((s) => {
      const anchor = s.anchorId && order.includes(s.anchorId) ? s.anchorId : s.selectedId ?? toId
      const [a, b] = [order.indexOf(anchor), order.indexOf(toId)].sort((x, y) => x - y)
      return { marked: order.slice(a, b + 1), selectedId: toId, anchorId: anchor }
    }),

  clearMarks: () => set({ marked: [] }),

  targets: () => {
    const { marked, selectedId } = get()
    return marked.length ? marked : selectedId ? [selectedId] : []
  },

  // ── Tasks ──────────────────────────────────────────────
  add: (input) => {
    const title = input.title.trim()
    if (!title) return null
    const { view, draft, data } = get()
    const viewCat = view.startsWith('cat:') ? view.slice(4) : undefined
    const categoryId = input.categoryId ?? draft.categoryId ?? viewCat ?? INBOX_ID
    const due = input.due === null ? undefined : input.due ?? draft.due ?? (view === 'today' ? localDate() : undefined)
    const todo: Todo = {
      id: uid(),
      title,
      categoryId: data.categories.some((c) => c.id === categoryId) ? categoryId : INBOX_ID,
      priority: input.priority ?? draft.priority,
      due,
      createdAt: Date.now(),
      ...(input.projectId && { projectId: input.projectId, initiativeId: input.initiativeId }),
      ...(input.contactId && { contactId: input.contactId })
    }
    get().commit((d) => ({ ...d, todos: [todo, ...d.todos] }))
    // List and project stay chosen for the next task; priority and date reset
    set({ selectedId: todo.id, marked: [], draft: { priority: 0, categoryId: draft.categoryId, projectId: draft.projectId, initiativeId: draft.initiativeId } })
    return todo
  },

  update: (id, patch) => get().updateMany([id], patch),

  updateMany: (ids, patch) => {
    const set_ = new Set(ids)
    get().commit((d) => ({ ...d, todos: d.todos.map((t) => (set_.has(t.id) ? { ...t, ...patch } : t)) }))
  },

  toggle: (id) => {
    const todo = get().data.todos.find((t) => t.id === id)
    if (!todo) return
    get().update(id, { completedAt: todo.completedAt ? undefined : Date.now() })
  },

  remove: (id) => {
    get().removeMany([id])
  },

  removeMany: async (ids) => {
    const { data } = get()
    const doomed = new Set(ids)
    const removed = data.todos.map((t, index) => ({ t, index })).filter(({ t }) => doomed.has(t.id))
    if (removed.length === 0) return
    if (removed.length > 1) {
      const ok = await confirmAction({
        title: `Delete ${plural(removed.length)}?`,
        message: 'You can undo this right after.',
        confirmLabel: 'Delete',
        danger: true
      })
      if (!ok) return
    }
    get().commit((d) => ({ ...d, todos: d.todos.filter((t) => !doomed.has(t.id)) }))
    set((s) => ({ marked: [], detailId: s.detailId && doomed.has(s.detailId) ? null : s.detailId }))
    toast(removed.length === 1 ? `Deleted “${removed[0].t.title}”` : `Deleted ${plural(removed.length)}`, {
      label: 'Undo',
      run: () => {
        get().commit((d) => {
          const todos = [...d.todos]
          for (const { t, index } of removed) todos.splice(Math.min(index, todos.length), 0, t)
          return { ...d, todos }
        })
        set({ selectedId: removed[0].t.id, marked: removed.length > 1 ? removed.map((r) => r.t.id) : [] })
      }
    })
  },

  moveTodos: (ids, categoryId) => {
    const before = new Map(get().data.todos.filter((t) => ids.includes(t.id)).map((t) => [t.id, t.categoryId]))
    const changed = [...before].filter(([, c]) => c !== categoryId).map(([id]) => id)
    if (changed.length === 0) return
    get().updateMany(changed, { categoryId })
    toast(`Moved ${changed.length === 1 ? 'task' : plural(changed.length)} to ${categoryPath(get().data.categories, categoryId)}`, {
      label: 'Undo',
      run: () => get().commit((d) => ({ ...d, todos: d.todos.map((t) => (before.has(t.id) ? { ...t, categoryId: before.get(t.id)! } : t)) }))
    })
  },

  // ── Folders ────────────────────────────────────────────
  moveFolder: (id, target) => {
    const next = moveCategory(get().data.categories, id, target)
    if (!next) {
      toast(id === INBOX_ID ? 'The Inbox stays where it is' : 'A folder can’t go inside itself')
      return false
    }
    const expanded = target.parentId ? next.map((c) => (c.id === target.parentId ? { ...c, collapsed: false } : c)) : next
    get().commit((d) => ({ ...d, categories: expanded }))
    return true
  },

  addCategory: async (parentId) => {
    const parent = get().data.categories.find((c) => c.id === parentId)
    const name = await promptText({
      title: parent ? `New sub-list in ${parent.name}` : 'New list',
      placeholder: 'List name',
      confirmLabel: 'Create'
    })
    if (!name?.trim()) return
    const cat: Category = { id: uid(), name: name.trim(), parentId }
    get().commit((d) => ({
      ...d,
      categories: [...d.categories.map((c) => (c.id === parentId ? { ...c, collapsed: false } : c)), cat]
    }))
    get().setView(`cat:${cat.id}`)
  },

  renameCategory: async (id) => {
    const cat = get().data.categories.find((c) => c.id === id)
    if (!cat) return
    const name = await promptText({ title: 'Rename list', initial: cat.name, confirmLabel: 'Rename' })
    if (!name?.trim()) return
    get().commit((d) => ({ ...d, categories: d.categories.map((c) => (c.id === id ? { ...c, name: name.trim() } : c)) }))
  },

  deleteCategory: async (id) => {
    if (id === INBOX_ID) {
      toast('The Inbox can’t be deleted')
      return
    }
    const { data } = get()
    const cat = data.categories.find((c) => c.id === id)
    if (!cat) return
    const ids = descendantIds(data.categories, id)
    const affected = data.todos.filter((t) => ids.has(t.categoryId)).length
    const ok = await confirmAction({
      title: `Delete “${cat.name}”${ids.size > 1 ? ' and its sub-lists' : ''}?`,
      message: affected ? `${plural(affected)} will move to the Inbox.` : undefined,
      confirmLabel: 'Delete',
      danger: true
    })
    if (!ok) return
    get().commit((d) => ({
      ...d,
      categories: d.categories.filter((c) => !ids.has(c.id)),
      todos: d.todos.map((t) => (ids.has(t.categoryId) ? { ...t, categoryId: INBOX_ID } : t))
    }))
    if (get().view.startsWith('cat:') && ids.has(get().view.slice(4))) get().setView('all')
  },

  toggleCollapsed: (id, collapsed) =>
    get().commit((d) => ({
      ...d,
      categories: d.categories.map((c) => (c.id === id ? { ...c, collapsed: collapsed ?? !c.collapsed } : c))
    }))
}))
