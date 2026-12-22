import { format } from 'date-fns'
import { AppWindow, Check, CircleDot, FilePlus, FileText, FolderKanban, Pencil, Plus, Trash2, User, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { searchIssues, SEVERITIES, SEVERITY_LABEL, sortIssues, STATUS_LABEL, STATUSES } from '@shared/issues'
import type { Issue, IssueStatus, Severity } from '@shared/types'
import { Popover } from '../components/ui'
import { renderMarkdown } from '../lib/markdown'
import { Preview } from '../notes/Preview'
import { openNoteInWindow } from '../notes/openWindow'
import { confirmAction, useApp } from '../store/app'
import { useDirectory, type IssueInput } from '../store/directory'
import { useNotes } from '../store/notes'
import { AppIdLink, openInNotes } from '../directory/common'
import { EmptyDetail, Field, RecordLayout, useFormKeys, type Row } from '../directory/RecordLayout'

type Filter = 'active' | 'all' | IssueStatus
const FILTERS: [Filter, string][] = [
  ['all', 'All'],
  ['active', 'Active'],
  ['open', 'Open'],
  ['in-progress', 'In progress'],
  ['resolved', 'Resolved']
]

/** Names of everything an issue points at (for search and display) */
function useIssueNames() {
  const contacts = useDirectory((s) => s.contacts)
  const projects = useDirectory((s) => s.projects)
  const applications = useDirectory((s) => s.applications)
  return useMemo(() => {
    const c = new Map(contacts.map((x) => [x.id, x.name]))
    const p = new Map(projects.map((x) => [x.id, x]))
    const a = new Map(applications.map((x) => [x.id, x.name]))
    return (i: Issue) => {
      const project = i.projectId ? p.get(i.projectId) : undefined
      return {
        raisedBy: i.raisedById ? c.get(i.raisedById) : undefined,
        application: i.applicationId ? a.get(i.applicationId) : undefined,
        project: project?.name,
        initiative: project?.plan?.initiatives.find((x) => x.id === i.initiativeId)
      }
    }
  }, [contacts, projects, applications])
}

/** Issues tab: searchable, filterable list + the selected issue (or its form). */
export function IssueView() {
  const issues = useDirectory((s) => s.issues)
  const query = useDirectory((s) => s.query.issues)
  const selected = useDirectory((s) => s.selected.issues)
  const editing = useDirectory((s) => s.editing)
  const [filter, setFilter] = useState<Filter>('all')
  const names = useIssueNames()

  const filtered = useMemo(() => {
    const byStatus = issues.filter((i) => (filter === 'all' ? true : filter === 'active' ? i.status !== 'resolved' : i.status === filter))
    return sortIssues(
      searchIssues(byStatus, query, (i) => {
        const n = names(i)
        return [n.raisedBy, n.application, n.project, n.initiative?.name]
      })
    )
  }, [issues, filter, query, names])

  const rows: Row[] = filtered.map((i) => ({
    id: i.id,
    avatar: <span className={`sev-dot sev-${i.severity}`} title={`${SEVERITY_LABEL[i.severity]} severity`} />,
    title: (
      <>
        <span className="issue-key">{i.key}</span> {i.name}
      </>
    ),
    sub: [names(i).project, names(i).application].filter(Boolean).join(' · ') || SEVERITY_LABEL[i.severity],
    right: <span className={`status-pill st-${i.status}`}>{STATUS_LABEL[i.status]}</span>,
    className: i.status === 'resolved' ? 'issue-resolved' : undefined
  }))
  const current = issues.find((i) => i.id === selected)
  const isEditing = editing?.kind === 'issues'
  const counts = useMemo(() => {
    const n = (f: Filter) => issues.filter((i) => (f === 'all' ? true : f === 'active' ? i.status !== 'resolved' : i.status === f)).length
    return Object.fromEntries(FILTERS.map(([f]) => [f, n(f)])) as Record<Filter, number>
  }, [issues])

  return (
    <RecordLayout
      kind="issues"
      rows={rows}
      total={issues.length}
      emptyHint="No issues yet. Press n to raise one."
      listHeader={
        <div className="issue-filter" role="radiogroup" aria-label="Show">
          {FILTERS.map(([f, label]) => (
            <button key={f} className={filter === f ? 'active' : ''} onClick={() => setFilter(f)} title={`${label} (${counts[f]})`}>
              {label}
            </button>
          ))}
        </div>
      }
      onExtraKey={(e, row) => {
        // 1 / 2 / 3 set the status of the selected issue
        const st = ({ '1': 'open', '2': 'in-progress', '3': 'resolved' } as Record<string, IssueStatus>)[e.key]
        if (st && row) {
          void useDirectory.getState().setIssueStatus(row.id, st)
          return true
        }
        if (e.key === 'o' && row) {
          void openIssueNote(row.id)
          return true
        }
        return false
      }}
    >
      {isEditing ? (
        <IssueForm key={editing.id ?? 'new'} issue={editing.id ? issues.find((i) => i.id === editing.id) : undefined} initialName={editing.name} />
      ) : current ? (
        <IssueDetail issue={current} />
      ) : (
        <EmptyDetail
          icon={<CircleDot size={36} strokeWidth={1.4} />}
          title={issues.length ? 'No issue selected' : 'No issues yet'}
          hint="Track problems with their severity, who raised them, and the application and project they affect. Each issue gets a note in Notes › Issues."
          action={
            <button className="btn primary" onClick={() => useDirectory.getState().startCreate('issues')}>
              New issue <kbd>n</kbd>
            </button>
          }
        />
      )}
    </RecordLayout>
  )
}

/** Open (creating if needed) an issue's note in Notes */
export async function openIssueNote(issueId: string, inWindow = false) {
  const id = await useDirectory.getState().ensureIssueNote(issueId)
  if (!id) return
  if (inWindow) await openNoteInWindow(id)
  else await openInNotes(id)
}

const fmt = (ms: number) => format(ms, 'MMM d, yyyy')

function IssueDetail({ issue }: { issue: Issue }) {
  const names = useIssueNames()(issue)
  const app = useDirectory((s) => s.applications.find((a) => a.id === issue.applicationId))
  const resolvedBy = useDirectory((s) => (issue.resolution?.resolvedById ? s.contacts.find((c) => c.id === issue.resolution!.resolvedById)?.name : undefined))
  const { startEdit, remove, setIssueStatus, goTo } = useDirectory.getState()
  const descHtml = useMemo(() => (issue.description ? renderMarkdown(issue.description) : ''), [issue.description])
  const missing = (id?: string, name?: string) => !!id && !name

  return (
    <div className="record-detail issue-detail">
      <div className="record-head">
        <span className={`record-icon kind-issues sev-${issue.severity}`}>
          <CircleDot size={20} />
        </span>
        <div className="record-head-text">
          <h1>
            <span className="issue-key big">{issue.key}</span> {issue.name}
          </h1>
          <span className="record-head-sub">
            <span className={`sev-pill sev-${issue.severity}`}>{SEVERITY_LABEL[issue.severity]}</span>
            Raised {fmt(issue.createdAt)}
            {issue.updatedAt - issue.createdAt > 60_000 && ` · updated ${fmt(issue.updatedAt)}`}
          </span>
        </div>
        <span className="grow" />
        <IssueNoteButton issue={issue} />
        <button className="btn" title="Edit (e)" onClick={() => startEdit('issues', issue.id)}>
          <Pencil size={13} /> Edit
        </button>
        <button className="icon-btn danger-hover" title="Delete (⌫) — its note moves to Archive" onClick={() => remove('issues', issue.id)}>
          <Trash2 size={15} />
        </button>
      </div>

      <section className="record-section">
        <div className="issue-status-row">
          <span className="form-label">Status</span>
          <div className="segmented text issue-status" role="radiogroup" aria-label="Status">
            {STATUSES.map((s, n) => (
              <button key={s.id} id={`issue-status-${s.id}`} className={`st-${s.id} ${issue.status === s.id ? 'active' : ''}`} title={`${s.label} (${n + 1} in the list)`} onClick={() => setIssueStatus(issue.id, s.id)}>
                {issue.status === s.id && <Check size={12} />} {s.label}
              </button>
            ))}
          </div>
        </div>
        <dl className="field-grid issue-fields">
          <dt>Raised by</dt>
          <dd>
            {names.raisedBy ? (
              <button className="ref-chip" onClick={() => goTo('contacts', issue.raisedById!)}>
                <User size={12} /> {names.raisedBy}
              </button>
            ) : missing(issue.raisedById, names.raisedBy) ? (
              <span className="muted">(deleted contact)</span>
            ) : (
              <span className="muted">—</span>
            )}
          </dd>
          <dt>Application</dt>
          <dd>
            {app ? (
              <span className="field-actions">
                <button className="ref-chip" onClick={() => goTo('applications', app.id)}>
                  <AppWindow size={12} /> {app.name}
                </button>
                {app.appId && <AppIdLink app={app} />}
              </span>
            ) : !!issue.applicationId ? (
              <span className="muted">(deleted application)</span>
            ) : (
              <span className="muted">—</span>
            )}
          </dd>
          <dt>Project</dt>
          <dd>
            {names.project ? (
              <button
                className={`ref-chip ${names.initiative ? `c-${names.initiative.color}` : ''}`}
                title={names.initiative ? 'Open the project plan' : 'Open the project'}
                onClick={() => {
                  useApp.getState().updateSettings({ projectSection: names.initiative ? 'planning' : 'summary' })
                  goTo('projects', issue.projectId!)
                }}
              >
                <FolderKanban size={12} /> {names.project}
                {names.initiative && (
                  <>
                    {' '}
                    › <span className="swatch static mini" /> {names.initiative.name}
                  </>
                )}
              </button>
            ) : missing(issue.projectId, names.project) ? (
              <span className="muted">(deleted project)</span>
            ) : (
              <span className="muted">—</span>
            )}
          </dd>
        </dl>
      </section>

      {issue.status === 'resolved' && issue.resolution && (
        <section className="record-section resolution-card">
          <h3>
            <Check size={14} /> Resolved {fmt(issue.resolution.resolvedAt)}
            {resolvedBy && ` by ${resolvedBy}`}
          </h3>
          <article className="markdown-body compact" dangerouslySetInnerHTML={{ __html: renderMarkdown(issue.resolution.summary) }} />
          <button className="btn small" onClick={() => useDirectory.getState().startResolve(issue.id)}>
            <Pencil size={12} /> Edit resolution
          </button>
        </section>
      )}

      <section className="record-section">
        <h3>Description</h3>
        {descHtml ? <article className="markdown-body compact" dangerouslySetInnerHTML={{ __html: descHtml }} /> : <p className="muted">No description.</p>}
      </section>

      <IssueNotes issue={issue} />
    </div>
  )
}

function IssueNoteButton({ issue }: { issue: Issue }) {
  const note = useNotes((s) => s.notes.find((n) => n.id === issue.noteId))
  return (
    <button
      className={`btn ${note ? 'reference-btn' : ''}`}
      id="issue-note-link"
      title={note ? `Open ${note.id.replace(/\.md$/, '').split('/').join(' › ')} in Notes (⌘⇧R, or o in the list)` : 'Create the issue note in Notes › Issues'}
      onClick={() => openIssueNote(issue.id)}
    >
      {note ? <FileText size={13} /> : <FilePlus size={13} />} Issue note
    </button>
  )
}

/** The issue's note, rendered (all markdown: tables, diagrams, links, images); edited in Notes */
function IssueNotes({ issue }: { issue: Issue }) {
  const meta = useNotes((s) => s.notes.find((n) => n.id === issue.noteId))
  const live = useNotes((s) => (s.currentId === issue.noteId ? s.content : null))
  const [text, setText] = useState<string | null>(null)

  useEffect(() => {
    if (!meta) return setText(null)
    let cancelled = false
    window.api
      .readNote(meta.id)
      .then((t) => !cancelled && setText(t))
      .catch(() => {
        /* renamed or moved meanwhile: the next notes refresh brings the new id */
      })
    return () => {
      cancelled = true
    }
  }, [meta?.id, meta?.mtime])

  const content = live ?? text
  return (
    <section className="record-section issue-notes">
      <div className="section-head">
        <h3>Notes</h3>
        {meta && <span className="issue-note-path">{meta.id}</span>}
        <span className="grow" />
        {meta && (
          <>
            <button className="btn small" id="issue-note-edit" title="Edit in Notes (⌘⇧R)" onClick={() => openIssueNote(issue.id)}>
              <Pencil size={12} /> Edit in Notes
            </button>
            <button className="btn small" title="Open the note in its own window" onClick={() => openIssueNote(issue.id, true)}>
              <AppWindow size={12} /> Window
            </button>
          </>
        )}
      </div>
      {!meta ? (
        <div className="issue-note-missing">
          <p className="muted">This issue has no note yet (or it was moved or deleted).</p>
          <button className="btn small" onClick={() => openIssueNote(issue.id)}>
            <FilePlus size={12} /> Create the issue note
          </button>
        </div>
      ) : content === null ? (
        <p className="muted">Loading…</p>
      ) : (
        <div className="issue-note-preview" onDoubleClick={() => openIssueNote(issue.id)} title="Double-click to edit in Notes">
          <Preview content={content} noteId={meta.id} />
        </div>
      )}
    </section>
  )
}

// ── Form ──

function IssueForm({ issue, initialName }: { issue?: Issue; initialName?: string }) {
  const initial = useMemo<IssueInput>(
    () => ({
      name: issue?.name ?? initialName ?? '',
      description: issue?.description ?? '',
      severity: issue?.severity ?? 'medium',
      status: issue?.status ?? 'open',
      raisedById: issue?.raisedById,
      applicationId: issue?.applicationId,
      projectId: issue?.projectId,
      initiativeId: issue?.initiativeId
    }),
    [issue, initialName]
  )
  const [d, setD] = useState<IssueInput>(initial)
  const nameRef = useRef<HTMLInputElement>(null)
  const contacts = useDirectory((s) => s.contacts)
  const projects = useDirectory((s) => s.projects)
  const applications = useDirectory((s) => s.applications)
  useEffect(() => nameRef.current?.focus(), [])

  const set = <K extends keyof IssueInput>(k: K, v: IssueInput[K]) => setD((x) => ({ ...x, [k]: v }))
  const dirty = JSON.stringify(d) !== JSON.stringify(initial)
  const project = projects.find((p) => p.id === d.projectId)
  const initiatives = project?.plan?.initiatives ?? []
  // Applications linked to the chosen project first
  const appItems = useMemo(() => {
    const linked = (a: (typeof applications)[number]) => !!d.projectId && a.projectIds.includes(d.projectId)
    return [...applications]
      .sort((a, b) => Number(linked(b)) - Number(linked(a)) || a.name.localeCompare(b.name))
      .map((a) => ({ id: a.id, label: a.name, hint: linked(a) ? `in ${project?.name}` : a.appId }))
  }, [applications, d.projectId, project?.name])

  const submit = async () => {
    if (!d.name.trim()) return nameRef.current?.focus()
    const before = issue?.status ?? 'open'
    const id = await useDirectory.getState().saveIssue({ ...d, id: issue?.id, status: before })
    // Status changes go through setIssueStatus: resolving asks for the resolution, reopening notes it
    if (d.status && d.status !== before) await useDirectory.getState().setIssueStatus(id, d.status)
    requestAnimationFrame(() => document.getElementById('issues-list')?.focus())
  }
  const cancel = async () => {
    if (dirty && !(await confirmAction({ title: 'Discard changes?', confirmLabel: 'Discard', danger: true }))) return
    useDirectory.getState().cancelEdit()
    requestAnimationFrame(() => document.getElementById('issues-list')?.focus())
  }
  const onKeyDown = useFormKeys(() => void submit(), cancel)

  return (
    <form className="record-form issue-form" onKeyDown={onKeyDown} onSubmit={(e) => (e.preventDefault(), void submit())}>
      <h2>{issue ? `Edit ${issue.key}` : 'New issue'}</h2>
      <Field label="Name">
        <input ref={nameRef} id="record-name" className="text-input" value={d.name} onChange={(e) => set('name', e.target.value)} placeholder="What's wrong, in a few words" />
      </Field>
      <div className="form-grid">
        <Field label="Severity">
          <div className="segmented text sev-select" role="radiogroup" aria-label="Severity">
            {SEVERITIES.map((s) => (
              <button type="button" key={s.id} id={`sev-${s.id}`} className={`sev-${s.id} ${d.severity === s.id ? 'active' : ''}`} onClick={() => set('severity', s.id as Severity)}>
                <span className={`sev-dot sev-${s.id}`} /> {s.label}
              </button>
            ))}
          </div>
        </Field>
        <Field label="Status">
          <div className="segmented text" role="radiogroup" aria-label="Status">
            {STATUSES.map((s) => (
              <button type="button" key={s.id} className={d.status === s.id ? 'active' : ''} onClick={() => set('status', s.id)}>
                {s.label}
              </button>
            ))}
          </div>
        </Field>
      </div>
      <div className="form-grid">
        <Field label="Raised by" hint="A contact. Type a new name to add one.">
          <RefPicker
            id="pick-raised-by"
            icon={<User size={12} />}
            placeholder="Pick a contact"
            items={[...contacts].sort((a, b) => a.name.localeCompare(b.name)).map((c) => ({ id: c.id, label: c.name, hint: c.role }))}
            value={d.raisedById}
            onChange={(v) => set('raisedById', v)}
            onCreate={(name) => useDirectory.getState().quickCreateContact(name)}
            noun="contact"
          />
        </Field>
        <Field label="Application">
          <RefPicker id="pick-app" icon={<AppWindow size={12} />} placeholder="Pick an application" items={appItems} value={d.applicationId} onChange={(v) => set('applicationId', v)} noun="application" />
        </Field>
      </div>
      <div className="form-grid">
        <Field label="Project">
          <RefPicker
            id="pick-project"
            icon={<FolderKanban size={12} />}
            placeholder="Pick a project"
            items={[...projects].sort((a, b) => a.name.localeCompare(b.name)).map((p) => ({ id: p.id, label: p.name }))}
            value={d.projectId}
            onChange={(v) => setD((x) => ({ ...x, projectId: v, initiativeId: v === x.projectId ? x.initiativeId : undefined }))}
            noun="project"
          />
        </Field>
        <Field label="Initiative" hint={!d.projectId ? 'Pick a project first.' : initiatives.length ? undefined : 'This project has no plan initiatives yet.'}>
          <RefPicker
            id="pick-initiative"
            placeholder={d.projectId ? 'Pick an initiative' : '—'}
            disabled={!d.projectId || !initiatives.length}
            items={initiatives.map((i) => ({ id: i.id, label: i.name, color: i.color }))}
            value={d.initiativeId}
            onChange={(v) => set('initiativeId', v)}
            noun="initiative"
          />
        </Field>
      </div>
      <Field label="Description" hint="Markdown is supported. Longer notes go in the issue's note (Notes › Issues).">
        <textarea className="text-input textarea" id="issue-description" rows={5} value={d.description} onChange={(e) => set('description', e.target.value)} placeholder="Steps to reproduce, what you expected, what happened…" />
      </Field>
      <div className="form-actions">
        <span className="form-keys">
          <kbd>⌘↩</kbd> save · <kbd>Esc</kbd> cancel
        </span>
        <span className="grow" />
        <button type="button" className="btn" onClick={cancel}>
          Cancel
        </button>
        <button type="submit" className="btn primary" id="issue-save" disabled={!d.name.trim()}>
          {issue ? 'Save' : 'Create issue'}
        </button>
      </div>
    </form>
  )
}

interface PickItem {
  id: string
  label: string
  hint?: string
  color?: string
}

/** Pick one existing record (type to filter), or clear it. With onCreate, a new name can be added. */
export function RefPicker({
  id,
  items,
  value,
  onChange,
  placeholder,
  icon,
  noun,
  disabled,
  onCreate
}: {
  id: string
  items: PickItem[]
  value?: string
  onChange: (id: string | undefined) => void
  placeholder: string
  icon?: React.ReactNode
  noun: string
  disabled?: boolean
  onCreate?: (name: string) => string
}) {
  const [anchor, setAnchor] = useState<DOMRect | null>(null)
  const [q, setQ] = useState('')
  const [active, setActive] = useState(0)
  const btn = useRef<HTMLButtonElement>(null)
  const chosen = items.find((i) => i.id === value)
  const list = useMemo(() => {
    const t = q.trim().toLowerCase()
    return items.filter((i) => !t || i.label.toLowerCase().includes(t) || i.hint?.toLowerCase().includes(t))
  }, [items, q])
  const canCreate = !!onCreate && !!q.trim() && !items.some((i) => i.label.toLowerCase() === q.trim().toLowerCase())
  const rows = list.length + (canCreate ? 1 : 0)
  const close = () => {
    setAnchor(null)
    btn.current?.focus()
  }
  const pick = (n: number) => {
    if (n < list.length) onChange(list[n].id)
    else if (canCreate) onChange(onCreate!(q.trim()))
    else return
    close()
  }

  return (
    <div className={`ref-picker ${disabled ? 'disabled' : ''}`}>
      <button
        ref={btn}
        type="button"
        id={id}
        className={`ref-picker-btn ${chosen ? 'set' : ''} ${chosen?.color ? `c-${chosen.color}` : ''}`}
        disabled={disabled}
        onClick={(e) => {
          setQ('')
          setActive(Math.max(0, list.findIndex((i) => i.id === value)))
          setAnchor(e.currentTarget.getBoundingClientRect())
        }}
      >
        {chosen?.color ? <span className="swatch static mini" /> : icon}
        <span className="ref-picker-label">{chosen ? chosen.label : value ? `(deleted ${noun})` : placeholder}</span>
      </button>
      {value && !disabled && (
        <button type="button" className="icon-btn tiny" title={`Clear ${noun}`} onClick={() => onChange(undefined)}>
          <X size={12} />
        </button>
      )}
      {anchor && (
        <Popover anchor={anchor} onClose={close} className="chip-popover">
          <input
            autoFocus
            className="chip-popover-input"
            placeholder={onCreate ? `Find or add a ${noun}…` : `Find a ${noun}…`}
            value={q}
            onChange={(e) => {
              setQ(e.target.value)
              setActive(0)
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown' || (e.ctrlKey && (e.key === 'n' || e.key === 'j'))) setActive((a) => Math.min(rows - 1, a + 1))
              else if (e.key === 'ArrowUp' || (e.ctrlKey && (e.key === 'p' || e.key === 'k'))) setActive((a) => Math.max(0, a - 1))
              else if (e.key === 'Enter') pick(active)
              else if (e.key === 'Escape') close()
              else return
              e.preventDefault()
              e.stopPropagation()
            }}
          />
          <div className="chip-popover-list">
            {list.map((i, n) => (
              <button key={i.id} type="button" className={`menu-item ${n === active ? 'active' : ''} ${i.color ? `c-${i.color}` : ''}`} onMouseEnter={() => setActive(n)} onClick={() => pick(n)}>
                {i.color && <span className="swatch static mini" />}
                <span className="menu-label">{i.label}</span>
                {i.hint && <span className="menu-hint">{i.hint}</span>}
                {i.id === value && <Check size={13} className="menu-check" />}
              </button>
            ))}
            {canCreate && (
              <button type="button" className={`menu-item ${active === list.length ? 'active' : ''}`} onMouseEnter={() => setActive(list.length)} onClick={() => pick(list.length)}>
                <Plus size={13} />
                <span className="menu-label">Add {noun} “{q.trim()}”</span>
              </button>
            )}
            {rows === 0 && <div className="chip-popover-empty">{items.length ? `No ${noun} matches “${q}”.` : `No ${noun}s yet.`}</div>}
          </div>
        </Popover>
      )}
    </div>
  )
}
