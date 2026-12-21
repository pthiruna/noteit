import { Calendar, Folder, Trash2, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { parseQuickAdd } from '@shared/quickParse'
import { categoryPath, PRIORITY_LABELS } from '@shared/todos'
import type { Priority, Todo } from '@shared/types'
import { Menu, Popover } from '../components/ui'
import { dueInfo, longDate } from '../lib/dates'
import { focusById } from '../lib/editorBridge'
import { useTodos } from '../store/todos'
import { categoryMenuItems, PriorityFlag } from './common'

function AutoTextarea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const ref = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [props.value])
  return <textarea ref={ref} rows={1} {...props} />
}

export function TodoDetail({ todo }: { todo: Todo }) {
  const categories = useTodos((s) => s.data.categories)
  const [catMenu, setCatMenu] = useState<DOMRect | null>(null)
  const { update, remove } = useTodos.getState()

  /** Typing @fri / !3 / #work in the title applies them, like the quick-add bar. */
  const applyTitleTokens = () => {
    const p = parseQuickAdd(todo.title, { today: new Date(), categories })
    if (!p.tokens.length || !p.title) return
    update(todo.id, {
      title: p.title,
      ...(p.due !== undefined && { due: p.due ?? undefined }),
      ...(p.priority !== undefined && { priority: p.priority }),
      ...(p.categoryId && { categoryId: p.categoryId })
    })
  }
  const close = () => {
    useTodos.setState({ detailId: null })
    focusById('todo-list')
  }

  return (
    <aside
      className="todo-detail"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !e.defaultPrevented) {
          e.preventDefault()
          close()
        }
      }}
    >
      <div className="detail-header">
        <span className="detail-label">Task details</span>
        <span className="grow" />
        <button className="icon-btn" title="Close (Esc)" onClick={close}>
          <X size={15} />
        </button>
      </div>

      <AutoTextarea
        autoFocus
        className="detail-title"
        value={todo.title}
        placeholder="Task title  (@date !priority #list work here too)"
        onChange={(e) => update(todo.id, { title: e.target.value.replace(/\n/g, ' ') })}
        onBlur={applyTitleTokens}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            applyTitleTokens()
            ;(e.currentTarget.parentElement?.querySelector('.detail-notes') as HTMLElement | null)?.focus()
          }
        }}
      />
      <AutoTextarea
        className="detail-notes"
        value={todo.notes ?? ''}
        placeholder="Add notes…"
        onChange={(e) => update(todo.id, { notes: e.target.value || undefined })}
      />

      <div className="detail-fields">
        <div className="field">
          <span className="field-label">List</span>
          <button className="field-btn" onClick={(e) => setCatMenu(e.currentTarget.getBoundingClientRect())}>
            <Folder size={13} /> {categoryPath(categories, todo.categoryId)}
          </button>
        </div>

        <div className="field">
          <span className="field-label">Priority</span>
          <div className="prio-segmented">
            {([0, 1, 2, 3, 4] as Priority[]).map((p) => (
              <button
                key={p}
                className={`p${p} ${todo.priority === p ? 'active' : ''}`}
                title={`${PRIORITY_LABELS[p]} (${p})`}
                onClick={() => update(todo.id, { priority: p })}
              >
                <PriorityFlag priority={p} size={12} />
                <span>{PRIORITY_LABELS[p]}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <span className="field-label">Due</span>
          <div className="field-row">
            <button
              className={`field-btn ${todo.due && !todo.completedAt ? dueInfo(todo.due).tone : ''}`}
              onClick={(e) => useTodos.setState({ datePicker: { target: [todo.id], anchor: e.currentTarget.getBoundingClientRect() } })}
            >
              <Calendar size={13} /> {todo.due ? `${dueInfo(todo.due).label} · ${todo.due}` : 'No date'}
            </button>
            {todo.due && (
              <button className="icon-btn" title="Clear date" onClick={() => update(todo.id, { due: undefined })}>
                <X size={13} />
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="detail-footer">
        <div className="detail-dates">
          <div>Created {longDate(todo.createdAt)}</div>
          {todo.completedAt && <div>Completed {longDate(todo.completedAt)}</div>}
        </div>
        <button
          className="btn danger-ghost"
          onClick={() => {
            remove(todo.id)
            focusById('todo-list')
          }}
        >
          <Trash2 size={13} /> Delete
        </button>
      </div>

      {catMenu && (
        <Popover anchor={catMenu} onClose={() => setCatMenu(null)}>
          <Menu
            items={categoryMenuItems(categories, todo.categoryId)}
            onSelect={(id) => {
              update(todo.id, { categoryId: id })
              setCatMenu(null)
            }}
          />
        </Popover>
      )}
    </aside>
  )
}
