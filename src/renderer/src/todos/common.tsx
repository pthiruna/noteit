import { Flag, Folder, Inbox } from 'lucide-react'
import { categoryPath, INBOX_ID, PRIORITY_LABELS } from '@shared/todos'
import type { Category, Priority } from '@shared/types'
import type { MenuItem } from '../components/ui'

export function PriorityFlag({ priority, size = 14 }: { priority: Priority; size?: number }) {
  return <Flag size={size} className={`prio-icon p${priority}`} fill={priority > 0 ? 'currentColor' : 'none'} />
}

export const priorityMenuItems = (current: Priority): MenuItem[] =>
  ([4, 3, 2, 1, 0] as Priority[]).map((p) => ({
    id: String(p),
    label: PRIORITY_LABELS[p],
    icon: <PriorityFlag priority={p} />,
    hint: <kbd>{p}</kbd>,
    checked: p === current
  }))

/** Categories in tree order, each with its depth. */
export function flattenCategories(categories: Category[], respectCollapsed = false): { cat: Category; depth: number; hasChildren: boolean }[] {
  const ids = new Set(categories.map((c) => c.id))
  const children = new Map<string | undefined, Category[]>()
  for (const c of categories) {
    const parent = c.parentId && ids.has(c.parentId) ? c.parentId : undefined
    children.set(parent, [...(children.get(parent) ?? []), c])
  }
  const roots = children.get(undefined) ?? []
  roots.sort((a, b) => (a.id === INBOX_ID ? -1 : b.id === INBOX_ID ? 1 : 0))
  const out: { cat: Category; depth: number; hasChildren: boolean }[] = []
  const walk = (list: Category[], depth: number) => {
    for (const cat of list) {
      const kids = children.get(cat.id) ?? []
      out.push({ cat, depth, hasChildren: kids.length > 0 })
      if (!(respectCollapsed && cat.collapsed)) walk(kids, depth + 1)
    }
  }
  walk(roots, 0)
  return out
}

export const categoryMenuItems = (categories: Category[], current?: string): MenuItem[] =>
  flattenCategories(categories).map(({ cat, depth }) => ({
    id: cat.id,
    label: cat.name,
    icon: cat.id === INBOX_ID ? <Inbox size={14} /> : <Folder size={14} />,
    indent: depth,
    checked: cat.id === current
  }))

export { categoryPath }
