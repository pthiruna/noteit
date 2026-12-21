import { AlarmClock, CalendarDays, CalendarRange, CheckCircle2, ChevronRight, Folder, FolderInput, FolderPlus, Inbox, Layers, Pencil, Plus, Trash2 } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { canMoveCategory, countFor, INBOX_ID, SMART_VIEWS, type FolderTarget, type SmartView, type ViewKey } from '@shared/todos'
import type { Category } from '@shared/types'
import { useApp } from '../store/app'
import { today } from '../lib/dates'
import { focusById } from '../lib/editorBridge'
import { useTodos } from '../store/todos'
import { flattenCategories } from './common'
import { TODO_DRAG_TYPE } from './TodoItem'

const FOLDER_DRAG_TYPE = 'application/x-noteit-folder'
type Zone = 'before' | 'into' | 'after'

export const SMART_META: Record<SmartView, { label: string; icon: typeof Inbox }> = {
  all: { label: 'All tasks', icon: Layers },
  today: { label: 'Today', icon: CalendarDays },
  upcoming: { label: 'Upcoming', icon: CalendarRange },
  overdue: { label: 'Overdue', icon: AlarmClock },
  completed: { label: 'Completed', icon: CheckCircle2 }
}

export function CategorySidebar() {
  const data = useTodos((s) => s.data)
  const view = useTodos((s) => s.view)
  const { setView, addCategory, renameCategory, deleteCategory, toggleCollapsed } = useTodos.getState()
  const day = today()

  const rows = useMemo(() => flattenCategories(data.categories, true), [data.categories])
  const counts = useMemo(() => {
    const m = new Map<ViewKey, number>()
    for (const v of SMART_VIEWS) m.set(v, v === 'completed' ? data.todos.filter((t) => t.completedAt).length : countFor(data, v, day))
    for (const c of data.categories) m.set(`cat:${c.id}`, countFor(data, `cat:${c.id}`, day))
    return m
  }, [data, day])

  const order: ViewKey[] = [...SMART_VIEWS, ...rows.map((r) => `cat:${r.cat.id}` as ViewKey)]

  // ── Drag and drop ──────────────────────────────────────
  const [dragFolder, setDragFolder] = useState<string | null>(null)
  const [drop, setDrop] = useState<{ id: string; zone: Zone } | null>(null)
  const expandTimer = useRef<{ id: string; timer: ReturnType<typeof setTimeout> } | null>(null)

  const targetFor = (cat: Category, zone: Zone): FolderTarget =>
    zone === 'into' ? { parentId: cat.id } : zone === 'before' ? { parentId: cat.parentId, beforeId: cat.id } : { parentId: cat.parentId, afterId: cat.id }

  const clearDrag = () => {
    setDragFolder(null)
    setDrop(null)
    if (expandTimer.current) clearTimeout(expandTimer.current.timer)
    expandTimer.current = null
  }

  const onRowDragOver = (e: React.DragEvent, cat: Category) => {
    const types = e.dataTransfer.types
    let zone: Zone
    if (types.includes(TODO_DRAG_TYPE)) zone = 'into'
    else if (dragFolder && types.includes(FOLDER_DRAG_TYPE)) {
      const r = e.currentTarget.getBoundingClientRect()
      const y = (e.clientY - r.top) / r.height
      zone = y < 0.28 ? 'before' : y > 0.72 ? 'after' : 'into'
      // The Inbox is always listed first, so "above Inbox" means "below it"
      if (cat.id === INBOX_ID && zone === 'before') zone = 'after'
      if (!canMoveCategory(data.categories, dragFolder, targetFor(cat, zone))) {
        setDrop(null)
        return // no preventDefault → "not allowed" cursor
      }
    } else return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    if (drop?.id !== cat.id || drop.zone !== zone) setDrop({ id: cat.id, zone })
    // Hovering over a collapsed folder opens it after a moment
    if (zone === 'into' && cat.collapsed && expandTimer.current?.id !== cat.id) {
      if (expandTimer.current) clearTimeout(expandTimer.current.timer)
      expandTimer.current = { id: cat.id, timer: setTimeout(() => toggleCollapsed(cat.id, false), 600) }
    }
  }

  const onRowDrop = (e: React.DragEvent, cat: Category) => {
    e.preventDefault()
    const todos = e.dataTransfer.getData(TODO_DRAG_TYPE)
    if (todos) useTodos.getState().moveTodos(JSON.parse(todos) as string[], cat.id)
    else if (dragFolder && drop) useTodos.getState().moveFolder(dragFolder, targetFor(cat, drop.zone))
    clearDrag()
  }

  const startFolderMove = (id: string) => {
    useTodos.setState({ moveFolderId: id, moveTodoIds: null })
    useApp.getState().setOverlay('move-category')
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return
    const i = order.indexOf(view)
    const catId = view.startsWith('cat:') ? view.slice(4) : undefined
    switch (e.key) {
      case 'j':
      case 'ArrowDown':
        setView(order[Math.min(order.length - 1, i + 1)])
        break
      case 'k':
      case 'ArrowUp':
        setView(order[Math.max(0, i - 1)])
        break
      case 'Enter':
      case 'l':
      case 'ArrowRight':
        focusById('todo-list')
        break
      case ' ':
        if (catId) toggleCollapsed(catId)
        break
      case 'a':
        addCategory()
        break
      case 'A':
        addCategory(catId)
        break
      case 'F2':
        if (catId) renameCategory(catId)
        break
      case 'm':
        if (catId && catId !== INBOX_ID) startFolderMove(catId)
        break
      case 'Backspace':
      case 'Delete':
        if (catId) deleteCategory(catId)
        break
      default:
        return
    }
    e.preventDefault()
  }

  return (
    <aside className="sidebar">
      <div className="sidebar-header">
        <h2>Todos</h2>
        <span className="grow" />
        <button className="icon-btn" title="New list (a)" onClick={() => addCategory()}>
          <FolderPlus size={15} />
        </button>
      </div>
      <div id="todo-sidebar" className="cat-nav" tabIndex={0} onKeyDown={onKeyDown}>
        {SMART_VIEWS.map((v) => {
          const { label, icon: Icon } = SMART_META[v]
          const count = counts.get(v) ?? 0
          return (
            <button key={v} tabIndex={-1} className={`nav-item smart-${v} ${view === v ? 'active' : ''}`} onClick={() => setView(v)}>
              <Icon size={15} className="nav-icon" />
              <span className="nav-label">{label}</span>
              {count > 0 && <span className={`nav-count ${v === 'overdue' ? 'alert' : ''}`}>{count}</span>}
            </button>
          )
        })}

        <div
          className={`nav-section ${drop?.id === '__root' ? 'drop-root' : ''}`}
          onDragOver={(e) => {
            if (!dragFolder || !canMoveCategory(data.categories, dragFolder, {})) return
            e.preventDefault()
            setDrop({ id: '__root', zone: 'into' })
          }}
          onDragLeave={() => drop?.id === '__root' && setDrop(null)}
          onDrop={(e) => {
            e.preventDefault()
            if (dragFolder) useTodos.getState().moveFolder(dragFolder, {})
            clearDrag()
          }}
        >
          <span>Lists</span>
          <button className="icon-btn tiny" title="New list (a)" onClick={() => addCategory()}>
            <Plus size={13} />
          </button>
        </div>

        {rows.map(({ cat, depth, hasChildren }) => {
          const key: ViewKey = `cat:${cat.id}`
          const count = counts.get(key) ?? 0
          return (
            <div
              key={cat.id}
              role="button"
              tabIndex={-1}
              className={`nav-item cat ${view === key ? 'active' : ''} ${drop?.id === cat.id ? `drop-${drop.zone}` : ''} ${dragFolder === cat.id ? 'dragging' : ''}`}
              style={{ paddingLeft: 10 + depth * 16 }}
              draggable={cat.id !== INBOX_ID}
              onDragStart={(e) => {
                e.stopPropagation()
                e.dataTransfer.setData(FOLDER_DRAG_TYPE, cat.id)
                e.dataTransfer.effectAllowed = 'move'
                setDragFolder(cat.id)
              }}
              onDragEnd={clearDrag}
              onDragOver={(e) => onRowDragOver(e, cat)}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node) && drop?.id === cat.id) setDrop(null)
              }}
              onDrop={(e) => onRowDrop(e, cat)}
              onClick={() => setView(key)}
              onDoubleClick={() => renameCategory(cat.id)}
            >
              {hasChildren ? (
                <span
                  className={`chevron ${cat.collapsed ? '' : 'open'}`}
                  onClick={(e) => {
                    e.stopPropagation()
                    toggleCollapsed(cat.id)
                  }}
                >
                  <ChevronRight size={12} />
                </span>
              ) : (
                <span className="chevron-spacer" />
              )}
              {cat.id === INBOX_ID ? <Inbox size={15} className="nav-icon" /> : <Folder size={15} className="nav-icon" />}
              <span className="nav-label">{cat.name}</span>
              <span className="nav-actions">
                <button className="icon-btn tiny" title="New sub-list (⇧A)" onClick={(e) => (e.stopPropagation(), addCategory(cat.id))}>
                  <Plus size={12} />
                </button>
                <button className="icon-btn tiny" title="Rename (F2)" onClick={(e) => (e.stopPropagation(), renameCategory(cat.id))}>
                  <Pencil size={11} />
                </button>
                {cat.id !== INBOX_ID && (
                  <button className="icon-btn tiny" title="Move folder (m) — or drag it" onClick={(e) => (e.stopPropagation(), startFolderMove(cat.id))}>
                    <FolderInput size={11} />
                  </button>
                )}
                {cat.id !== INBOX_ID && (
                  <button className="icon-btn tiny danger-hover" title="Delete (⌫)" onClick={(e) => (e.stopPropagation(), deleteCategory(cat.id))}>
                    <Trash2 size={11} />
                  </button>
                )}
              </span>
              {count > 0 && <span className="nav-count">{count}</span>}
            </div>
          )
        })}
      </div>
    </aside>
  )
}
