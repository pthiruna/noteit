import { Plus, Search, X } from 'lucide-react'
import { useEffect, useRef, type HTMLAttributes, type ReactNode } from 'react'
import { KIND_LABELS } from '@shared/directory'
import { focusById } from '../lib/editorBridge'
import { useDirectory, type TabKind } from '../store/directory'

export interface Row {
  /** Unique key; for plain rows also the record id */
  id: string
  title: ReactNode
  sub?: ReactNode
  right?: ReactNode
  avatar?: ReactNode
  /** Heading row (e.g. a domain) rather than a record */
  header?: boolean
  indent?: number
  className?: string
  /** Extra attributes (drag and drop handlers) */
  attrs?: HTMLAttributes<HTMLElement> & { draggable?: boolean }
}

interface Props {
  kind: TabKind
  rows: Row[]
  total: number
  /** Main pane: detail view or edit form */
  children: ReactNode
  emptyHint: string
  /** Key of the highlighted row (default: the selected record) */
  activeId?: string | null
  onSelectRow?: (row: Row) => void
  onEditRow?: (row: Row) => void
  onDeleteRow?: (row: Row) => void
  onNew?: (anchor?: DOMRect) => void
  /** Keys the list should handle before the defaults (return true when handled) */
  onExtraKey?: (e: React.KeyboardEvent, row: Row | undefined) => boolean
  newTitle?: string
  listAttrs?: HTMLAttributes<HTMLDivElement>
  /** Shown above the list (e.g. a hint) */
  listHeader?: ReactNode
}

/** Two-pane layout shared by Projects, Applications and Contacts: searchable list + detail. */
export function RecordLayout({ kind, rows, total, children, emptyHint, activeId, onSelectRow, onEditRow, onDeleteRow, onNew, onExtraKey, newTitle, listAttrs, listHeader }: Props) {
  const selected = useDirectory((s) => s.selected[kind])
  const query = useDirectory((s) => s.query[kind])
  const editing = useDirectory((s) => s.editing)
  const { select, setQuery, startCreate, startEdit, remove } = useDirectory.getState()
  const listRef = useRef<HTMLDivElement>(null)
  const label = KIND_LABELS[kind]
  const active = activeId !== undefined ? activeId : selected

  const choose = (r: Row) => (onSelectRow ? onSelectRow(r) : select(kind, r.id))
  const newRecord = (anchor?: DOMRect) => (onNew ? onNew(anchor) : startCreate(kind))

  // Keep a visible row selected when the filter changes
  useEffect(() => {
    if (editing) return
    const records = rows.filter((r) => !r.header)
    if (records.length && !rows.some((r) => r.id === active)) choose(records[0])
  }, [rows, active, editing])

  useEffect(() => {
    listRef.current?.querySelector('.record-item.active')?.scrollIntoView({ block: 'nearest' })
  }, [active])

  const move = (delta: number) => {
    if (!rows.length) return
    const i = rows.findIndex((r) => r.id === active)
    choose(rows[Math.max(0, Math.min(rows.length - 1, (i < 0 ? 0 : i) + delta))])
  }

  const onListKey = (e: React.KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return
    const cur = rows.find((r) => r.id === active)
    if (onExtraKey?.(e, cur)) {
      e.preventDefault()
      return
    }
    switch (e.key) {
      case 'j':
      case 'ArrowDown':
        move(1)
        break
      case 'k':
      case 'ArrowUp':
        move(-1)
        break
      case 'g':
        if (rows[0]) choose(rows[0])
        break
      case 'G':
        if (rows.length) choose(rows[rows.length - 1])
        break
      case 'Enter':
      case 'e':
        if (cur) onEditRow ? onEditRow(cur) : startEdit(kind, cur.id)
        break
      case 'n':
        newRecord(listRef.current?.getBoundingClientRect())
        break
      case '/':
        focusById(`${kind}-search`)
        break
      case 'Backspace':
      case 'Delete':
        if (cur) onDeleteRow ? onDeleteRow(cur) : void remove(kind, cur.id)
        break
      default:
        return
    }
    e.preventDefault()
  }

  return (
    <div className="view">
      <aside className="sidebar">
        <div className="sidebar-header">
          <h2>{label.many}</h2>
          <span className="count">{total}</span>
          <span className="grow" />
          <button className="icon-btn" id={`${kind}-new`} title={newTitle ?? `New ${label.one} (n or ⌘N)`} onClick={(e) => newRecord(e.currentTarget.getBoundingClientRect())}>
            <Plus size={16} />
          </button>
        </div>
        <label className="record-search">
          <Search size={14} />
          <input
            id={`${kind}-search`}
            value={query}
            placeholder={`Search ${label.many.toLowerCase()}…`}
            spellCheck={false}
            onChange={(e) => setQuery(kind, e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown' || e.key === 'Enter') {
                e.preventDefault()
                focusById(`${kind}-list`)
              } else if (e.key === 'Escape') {
                e.preventDefault()
                if (query) setQuery(kind, '')
                else focusById(`${kind}-list`)
              }
            }}
          />
          {query && (
            <button className="icon-btn tiny" title="Clear" onClick={() => setQuery(kind, '')}>
              <X size={12} />
            </button>
          )}
        </label>
        {listHeader}
        <div id={`${kind}-list`} className="record-list" ref={listRef} tabIndex={0} onKeyDown={onListKey} {...listAttrs}>
          {rows.length === 0 && (
            <div className="list-empty">{total === 0 ? emptyHint : `No ${label.many.toLowerCase()} match “${query}”.`}</div>
          )}
          {rows.map((r) => (
            <button
              key={r.id}
              tabIndex={-1}
              className={`record-item ${r.header ? 'header' : ''} ${r.id === active ? 'active' : ''} ${r.className ?? ''}`}
              style={r.indent ? { paddingLeft: 10 + r.indent * 14 } : undefined}
              onClick={() => {
                choose(r)
                focusById(`${kind}-list`)
              }}
              onDoubleClick={() => (onEditRow ? onEditRow(r) : startEdit(kind, r.id))}
              {...r.attrs}
            >
              {r.avatar}
              <span className="record-item-text">
                <span className="record-item-title">{r.title}</span>
                {r.sub && <span className="record-item-sub">{r.sub}</span>}
              </span>
              {r.right && <span className="record-item-right">{r.right}</span>}
            </button>
          ))}
        </div>
      </aside>
      <main className="main record-main">{children}</main>
    </div>
  )
}

export function EmptyDetail({ icon, title, hint, action }: { icon: ReactNode; title: string; hint: string; action: ReactNode }) {
  return (
    <div className="empty-state">
      {icon}
      <h3>{title}</h3>
      <p>{hint}</p>
      <div className="empty-actions">{action}</div>
    </div>
  )
}

/** Labelled form row */
export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <label className="form-field">
      <span className="form-label">{label}</span>
      {children}
      {hint && <span className="form-hint">{hint}</span>}
    </label>
  )
}

/** ⌘↩ / ⌘S / Enter-in-a-field saves, Esc cancels */
export function useFormKeys(onSave: () => void, onCancel: () => void) {
  return (e: React.KeyboardEvent) => {
    if ((e.metaKey && (e.key === 'Enter' || e.key === 's')) || (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT')) {
      e.preventDefault()
      e.stopPropagation()
      onSave()
    } else if (e.key === 'Escape' && !e.defaultPrevented) {
      e.preventDefault()
      onCancel()
    }
  }
}
