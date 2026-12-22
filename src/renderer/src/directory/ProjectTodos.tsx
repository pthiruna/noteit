import { Check, ListTodo } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { Contact, Project, Todo } from '@shared/types'
import { dueInfo } from '../lib/dates'
import { focusById } from '../lib/editorBridge'
import { useApp } from '../store/app'
import { useDirectory } from '../store/directory'
import { useTodos } from '../store/todos'
import { PriorityFlag } from '../todos/common'
import { QuickAdd } from '../todos/QuickAdd'
import { SectionHead } from './sections'

/** Open a todo in the Todos tab with its details showing */
export function openTodo(t: Todo) {
  const todos = useTodos.getState()
  useApp.getState().setTab('todos')
  todos.setView('all')
  if (t.completedAt && !useApp.getState().settings?.showCompleted) useApp.getState().updateSettings({ showCompleted: true })
  todos.select(t.id)
  useTodos.setState({ detailId: t.id })
  requestAnimationFrame(() => focusById('todo-list'))
}

/** Todos linked to a project: open ones (soonest due first), add new ones right here */
export function ProjectTodos({ project }: { project: Project }) {
  const all = useTodos((s) => s.data.todos)
  const [showDone, setShowDone] = useState(false)
  const mine = useMemo(() => all.filter((t) => t.projectId === project.id), [all, project.id])
  const open = useMemo(() => mine.filter((t) => !t.completedAt).sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999') || b.priority - a.priority || b.createdAt - a.createdAt), [mine])
  const done = mine.filter((t) => t.completedAt)
  const initiatives = new Map((project.plan?.initiatives ?? []).map((i) => [i.id, i]))
  const list = showDone ? [...open, ...done] : open

  return (
    <section className="record-section">
      <SectionHead
        title="Todos"
        count={open.length}
        action={
          done.length > 0 ? (
            <button className="btn small" onClick={() => setShowDone((v) => !v)}>
              <Check size={12} /> {showDone ? 'Hide' : 'Show'} {done.length} done
            </button>
          ) : undefined
        }
      />
      <div className="project-quickadd">
        <QuickAdd
          projectId={project.id}
          inputId={`project-todo-add`}
          placeholder={`Add a todo for ${project.name}… (@date !priority +${project.name.toLowerCase().replace(/\s+/g, '-')}/initiative)`}
        />
      </div>
      {list.length === 0 ? (
        <p className="muted">
          <ListTodo size={13} className="inline-icon" /> No todos for this project yet. Add one above, or type <code>+{project.name.toLowerCase().replace(/\s+/g, '-')}</code> in any todo.
        </p>
      ) : (
        <MiniTodoList
          list={list}
          chip={(t) => {
            const init = t.initiativeId ? initiatives.get(t.initiativeId) : undefined
            return init ? <span className={`project-chip c-${init.color}`}>{init.name}</span> : null
          }}
        />
      )}
    </section>
  )
}

/** Compact todo rows (check, title, chip, priority, due); click opens it in Todos */
export function MiniTodoList({ list, chip }: { list: Todo[]; chip?: (t: Todo) => React.ReactNode }) {
  return (
    <div className="project-todos">
      {list.map((t) => {
        const due = t.due ? dueInfo(t.due) : null
        return (
          <div key={t.id} className={`project-todo ${t.completedAt ? 'done' : ''}`} onClick={() => openTodo(t)} title="Open in Todos">
            <button
              className={`check p${t.priority} ${t.completedAt ? 'checked' : ''}`}
              title={t.completedAt ? 'Mark as not done' : 'Complete'}
              onClick={(e) => {
                e.stopPropagation()
                useTodos.getState().toggle(t.id)
              }}
            >
              {t.completedAt && <Check size={11} strokeWidth={3} />}
            </button>
            <span className="project-todo-title">{t.title}</span>
            {chip?.(t)}
            {t.priority > 0 && (
              <span className={`prio-chip p${t.priority}`}>
                <PriorityFlag priority={t.priority} size={11} />
              </span>
            )}
            {due && <span className={`due-chip ${t.completedAt ? '' : due.tone}`}>{due.label}</span>}
          </div>
        )
      })}
    </div>
  )
}

const openFirst = (a: Todo, b: Todo) => (a.due ?? '9999').localeCompare(b.due ?? '9999') || b.priority - a.priority || b.createdAt - a.createdAt

/** Tasks assigned to a contact (Followup): open ones first, add new ones right here */
export function ContactTodos({ contact }: { contact: Contact }) {
  const all = useTodos((s) => s.data.todos)
  const projects = useDirectory((s) => s.projects)
  const [showDone, setShowDone] = useState(false)
  const mine = useMemo(() => all.filter((t) => t.contactId === contact.id), [all, contact.id])
  const open = useMemo(() => mine.filter((t) => !t.completedAt).sort(openFirst), [mine])
  const done = mine.filter((t) => t.completedAt)
  const list = showDone ? [...open, ...done] : open
  const slug = contact.name
    .toLowerCase()
    .trim()
    .replace(/[\s_-]+/g, '-')
  return (
    <section className="record-section">
      <SectionHead
        title="Follow-ups"
        count={open.length}
        action={
          done.length > 0 ? (
            <button className="btn small" onClick={() => setShowDone((v) => !v)}>
              <Check size={12} /> {showDone ? 'Hide' : 'Show'} {done.length} done
            </button>
          ) : undefined
        }
      />
      <div className="project-quickadd">
        <QuickAdd contactId={contact.id} inputId="contact-todo-add" placeholder={`Add a follow-up for ${contact.name}… (@date !priority +project)`} />
      </div>
      {list.length === 0 ? (
        <p className="muted">
          <ListTodo size={13} className="inline-icon" /> Nothing assigned to {contact.name}. Add one above, or type <code>&gt;{slug}</code> in any todo.
        </p>
      ) : (
        <MiniTodoList
          list={list}
          chip={(t) => {
            const p = t.projectId ? projects.find((x) => x.id === t.projectId) : undefined
            return p ? <span className="project-chip">{p.name}</span> : null
          }}
        />
      )}
    </section>
  )
}
