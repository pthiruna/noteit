import { Calendar, Check, StickyNote, UserRound } from 'lucide-react'
import { memo } from 'react'
import { categoryPath } from '@shared/todos'
import type { Category, Todo } from '@shared/types'
import { dueInfo } from '../lib/dates'
import { useProjectLabel } from '../directory/common'
import { useDirectory } from '../store/directory'
import { useTodos } from '../store/todos'
import { PriorityFlag } from './common'

export const TODO_DRAG_TYPE = 'application/x-noteit-todos'

interface Props {
  todo: Todo
  /** Part of the current selection */
  selected: boolean
  /** The keyboard cursor row */
  cursor: boolean
  fading: boolean
  showCategory: boolean
  categories: Category[]
  onComplete: (id: string) => void
  onPointer: (id: string, e: React.MouseEvent) => void
  onDragIds: (id: string) => string[]
}

/** A small "3 tasks" badge used as the drag image. */
function dragBadge(count: number, title: string): HTMLElement {
  const el = document.createElement('div')
  el.className = 'drag-badge'
  el.textContent = count === 1 ? title : `${count} tasks`
  document.body.appendChild(el)
  setTimeout(() => el.remove(), 0)
  return el
}

export const TodoItem = memo(function TodoItem({ todo, selected, cursor, fading, showCategory, categories, onComplete, onPointer, onDragIds }: Props) {
  const done = todo.completedAt !== undefined || fading
  const due = todo.due ? dueInfo(todo.due) : null
  const notesLine = todo.notes?.split('\n').find((l) => l.trim())

  return (
    <div
      id={`todo-${todo.id}`}
      className={`todo-item ${selected ? 'selected' : ''} ${cursor ? 'cursor' : ''} ${done ? 'done' : ''} ${fading ? 'fading' : ''}`}
      draggable
      onMouseDown={(e) => onPointer(todo.id, e)}
      onDoubleClick={() => useTodos.setState({ detailId: todo.id })}
      onDragStart={(e) => {
        const ids = onDragIds(todo.id)
        e.dataTransfer.setData(TODO_DRAG_TYPE, JSON.stringify(ids))
        e.dataTransfer.effectAllowed = 'move'
        e.dataTransfer.setDragImage(dragBadge(ids.length, todo.title), -12, -8)
        document.body.classList.add('dragging-todos')
      }}
      onDragEnd={() => document.body.classList.remove('dragging-todos')}
    >
      <button
        className={`check p${todo.priority} ${done ? 'checked' : ''}`}
        title={done ? 'Mark as not done (x)' : 'Complete (x)'}
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation()
          onComplete(todo.id)
        }}
      >
        <Check size={11} strokeWidth={3.5} />
      </button>
      <div className="todo-main">
        <div className="todo-title">{todo.title}</div>
        {notesLine && (
          <div className="todo-notes">
            <StickyNote size={11} /> {notesLine}
          </div>
        )}
      </div>
      <div className="todo-meta">
        {todo.contactId && <ContactTag contactId={todo.contactId} />}
        {todo.projectId && <ProjectTag projectId={todo.projectId} initiativeId={todo.initiativeId} />}
        {showCategory && <span className="cat-chip">{categoryPath(categories, todo.categoryId)}</span>}
        {todo.priority > 0 && (
          <span className={`prio-chip p${todo.priority}`}>
            <PriorityFlag priority={todo.priority} size={11} />
          </span>
        )}
        {due && (
          <button
            className={`due-chip ${todo.completedAt ? '' : due.tone}`}
            title="Change date (d)"
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation()
              useTodos.getState().select(todo.id)
              useTodos.setState({ datePicker: { target: [todo.id], anchor: e.currentTarget.getBoundingClientRect() } })
            }}
          >
            <Calendar size={11} /> {due.label}
          </button>
        )}
      </div>
    </div>
  )
})

/** Who the task is assigned to; click opens the contact */
function ContactTag({ contactId }: { contactId: string }) {
  const name = useDirectory((s) => s.contacts.find((c) => c.id === contactId)?.name)
  if (!name) return null
  return (
    <button
      className="contact-chip"
      title={`Assigned to ${name} (click to open)`}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation()
        useDirectory.getState().goTo('contacts', contactId)
      }}
    >
      <UserRound size={10} /> {name}
    </button>
  )
}

/** Small chip with the todo's project (› initiative); click opens the project */
function ProjectTag({ projectId, initiativeId }: { projectId: string; initiativeId?: string }) {
  const p = useProjectLabel(projectId, initiativeId)
  if (!p) return null
  return (
    <button
      className={`project-chip ${p.color ? `c-${p.color}` : ''}`}
      title={`Project: ${p.label} (click to open)`}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation()
        useDirectory.getState().goTo('projects', projectId)
      }}
    >
      {p.label}
    </button>
  )
}
