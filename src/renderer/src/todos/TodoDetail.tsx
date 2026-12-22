import { ArrowUpRight, Calendar, Folder, FolderKanban, Trash2, UserRound, X } from 'lucide-react'
import { sortByName } from '@shared/directory'
import { useDirectory } from '../store/directory'
import { useContactRefs, useProjectRefs } from '../directory/common'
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
  const projects = useProjectRefs()
  const contacts = useContactRefs()
  const project = useDirectory((s) => s.projects.find((x) => x.id === todo.projectId))

  /** Typing @fri / !3 / #work in the title applies them, like the quick-add bar. */
  const applyTitleTokens = () => {
    const p = parseQuickAdd(todo.title, { today: new Date(), categories, projects, contacts })
    if (!p.tokens.length || !p.title) return
    update(todo.id, {
      title: p.title,
      ...(p.due !== undefined && { due: p.due ?? undefined }),
      ...(p.priority !== undefined && { priority: p.priority }),
      ...(p.categoryId && { categoryId: p.categoryId }),
      ...(p.projectId && { projectId: p.projectId, initiativeId: p.initiativeId }),
      ...(p.contactId && { contactId: p.contactId })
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
        placeholder="Task title  (@date !priority #list +project >contact work here too)"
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
          <span className="field-label">Assigned to</span>
          <div className="field-row">
            <UserRound size={13} className="field-icon" />
            <select className="select field-select" id="todo-contact" value={todo.contactId ?? ''} onChange={(e) => update(todo.id, { contactId: e.target.value || undefined })}>
              <option value="">No one</option>
              {[...contacts]
                .sort((a, b) => a.name.localeCompare(b.name))
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                    {c.role ? ` · ${c.role}` : ''}
                  </option>
                ))}
            </select>
            {todo.contactId && contacts.some((c) => c.id === todo.contactId) && (
              <button className="icon-btn tiny" title="Open contact" onClick={() => useDirectory.getState().goTo('contacts', todo.contactId!)}>
                <ArrowUpRight size={12} />
              </button>
            )}
          </div>
        </div>

        <div className="field">
          <span className="field-label">Project</span>
          <div className="field-row">
            <FolderKanban size={13} className="field-icon" />
            <select
              className="select field-select"
              value={todo.projectId ?? ''}
              onChange={(e) => update(todo.id, { projectId: e.target.value || undefined, initiativeId: undefined })}
            >
              <option value="">No project</option>
              {sortByName(projects).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            {project && (project.plan?.initiatives.length ?? 0) > 0 && (
              <select className="select field-select" value={todo.initiativeId ?? ''} onChange={(e) => update(todo.id, { initiativeId: e.target.value || undefined })}>
                <option value="">Any initiative</option>
                {project.plan!.initiatives.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name}
                  </option>
                ))}
              </select>
            )}
          </div>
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
