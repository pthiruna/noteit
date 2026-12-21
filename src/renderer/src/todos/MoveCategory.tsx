import Fuse from 'fuse.js'
import { ArrowUpToLine, Folder, Inbox } from 'lucide-react'
import { useMemo, useState } from 'react'
import { categoryPath, descendantIds, INBOX_ID } from '@shared/todos'
import { Picker } from '../components/Picker'
import { focusById } from '../lib/editorBridge'
import { useApp } from '../store/app'
import { useTodos } from '../store/todos'
import { flattenCategories } from './common'

const TOP_LEVEL = '__top'

/** Picker for moving tasks to a list, or a folder under another folder (or to the top level). */
export function MoveCategory() {
  const categories = useTodos((s) => s.data.categories)
  const todoIds = useTodos((s) => s.moveTodoIds)
  const folderId = useTodos((s) => s.moveFolderId)
  const todos = useTodos((s) => s.data.todos)
  const [query, setQuery] = useState('')

  const folder = categories.find((c) => c.id === folderId)
  const movingTodos = todoIds ? todos.filter((t) => todoIds.includes(t.id)) : []

  const options = useMemo(() => {
    const excluded = folderId ? descendantIds(categories, folderId) : new Set<string>()
    const list = flattenCategories(categories)
      .filter(({ cat }) => !excluded.has(cat.id))
      .map(({ cat }) => ({ id: cat.id, path: categoryPath(categories, cat.id) }))
    return folderId ? [{ id: TOP_LEVEL, path: 'Top level' }, ...list] : list
  }, [categories, folderId])
  const fuse = useMemo(() => new Fuse(options, { keys: ['path'], threshold: 0.4 }), [options])
  const results = query.trim() ? fuse.search(query).map((r) => r.item) : options

  const close = () => {
    useApp.getState().setOverlay(null)
    useTodos.setState({ moveTodoIds: null, moveFolderId: null })
    requestAnimationFrame(() => focusById(folderId ? 'todo-sidebar' : 'todo-list'))
  }

  const current = folder ? folder.parentId ?? TOP_LEVEL : movingTodos.length === 1 ? movingTodos[0].categoryId : undefined
  const placeholder = folder
    ? `Move folder “${folder.name}” into…`
    : movingTodos.length === 1
      ? `Move “${movingTodos[0].title}” to…`
      : `Move ${movingTodos.length} tasks to…`

  return (
    <Picker
      placeholder={placeholder}
      query={query}
      onQuery={setQuery}
      onClose={close}
      items={results.map((o) => ({
        id: o.id,
        icon: o.id === TOP_LEVEL ? <ArrowUpToLine size={15} /> : o.id === INBOX_ID ? <Inbox size={15} /> : <Folder size={15} />,
        label: o.path,
        right: o.id === current ? 'current' : undefined
      }))}
      onSelect={(item) => {
        const s = useTodos.getState()
        if (folderId) s.moveFolder(folderId, { parentId: item.id === TOP_LEVEL ? undefined : item.id })
        else if (todoIds) {
          s.moveTodos(todoIds, item.id)
          s.clearMarks()
        }
        close()
      }}
    />
  )
}
