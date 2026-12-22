import { Calendar, ChevronRight, FilePlus, FileText, FolderKanban, Pencil, Target, Trash2, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { groupProjects, sortByName } from '@shared/directory'
import type { Domain, Project, ProjectSection } from '@shared/types'
import { Picker } from '../components/Picker'
import { Menu, Popover } from '../components/ui'
import { focusById } from '../lib/editorBridge'
import { renderMarkdown } from '../lib/markdown'
import { confirmAction, useApp } from '../store/app'
import { useDirectory } from '../store/directory'
import { DatePopover } from '../todos/DatePopover'
import { useNotes } from '../store/notes'
import { openInNotes, ReleaseDate } from './common'
import { Gantt } from './Gantt'
import { DomainDetail } from './DomainView'
import { ProjectSummary } from './ProjectSummary'
import { EmptyDetail, Field, RecordLayout, useFormKeys, type Row } from './RecordLayout'

export const PROJECT_DRAG = 'application/x-noteit-project'
const NONE = 'none'

export const SECTIONS: { id: ProjectSection; label: string }[] = [
  { id: 'summary', label: 'Summary' },
  { id: 'planning', label: 'Planning' }
]

/** Projects tab: projects grouped by domain (drag to regroup), and a project in three sections. */
export function ProjectView() {
  const projects = useDirectory((s) => s.projects)
  const domains = useDirectory((s) => s.domains)
  const query = useDirectory((s) => s.query.projects)
  const selected = useDirectory((s) => s.selected.projects)
  const selectedDomain = useDirectory((s) => s.selectedDomain)
  const editing = useDirectory((s) => s.editing)
  const collapsed = useApp((s) => s.settings?.domainsCollapsed ?? [])
  const store = useDirectory.getState()

  const [newMenu, setNewMenu] = useState<DOMRect | null>(null)
  const [moving, setMoving] = useState<string | null>(null)
  const [dragId, setDragId] = useState<string | null>(null)
  const [dropGroup, setDropGroup] = useState<string | null>(null)

  const groups = useMemo(() => groupProjects(projects, domains, query), [projects, domains, query])
  const showGroups = domains.length > 0

  const toggleGroup = (key: string) => {
    const set = new Set(collapsed)
    if (set.has(key)) set.delete(key)
    else set.add(key)
    useApp.getState().updateSettings({ domainsCollapsed: [...set] })
  }

  const dropProps = (group: string) => ({
    onDragOver: (e: React.DragEvent) => {
      if (!dragId || !e.dataTransfer.types.includes(PROJECT_DRAG)) return
      const p = projects.find((x) => x.id === dragId)
      if ((p?.domainId ?? NONE) === group) return
      e.preventDefault()
      e.dataTransfer.dropEffect = 'move'
      if (dropGroup !== group) setDropGroup(group)
    },
    onDragLeave: (e: React.DragEvent) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node) && dropGroup === group) setDropGroup(null)
    },
    onDrop: (e: React.DragEvent) => {
      e.preventDefault()
      e.stopPropagation()
      const id = dragId ?? e.dataTransfer.getData(PROJECT_DRAG)
      if (id) store.moveProject(id, group === NONE ? null : group)
      setDragId(null)
      setDropGroup(null)
    }
  })

  const rows: Row[] = []
  for (const g of groups) {
    const key = g.domain?.id ?? NONE
    const isCollapsed = !query && collapsed.includes(key)
    if (showGroups) {
      rows.push({
        id: `init:${key}`,
        header: true,
        className: `domain-row ${key === NONE ? 'none' : ''} ${dropGroup === key ? 'drop-into' : ''}`,
        title: (
          <span className="domain-title">
            <span
              className={`chevron ${isCollapsed ? '' : 'open'}`}
              onClick={(e) => {
                e.stopPropagation()
                toggleGroup(key)
              }}
            >
              <ChevronRight size={12} />
            </span>
            {key === NONE ? <span className="domain-none">No domain</span> : <><Target size={13} className="domain-icon" /> {g.domain!.name}</>}
          </span>
        ),
        right: <span className="tree-count">{g.projects.length}</span>,
        attrs: dropProps(key)
      })
    }
    if (isCollapsed) continue
    for (const p of g.projects) {
      rows.push({
        id: p.id,
        indent: showGroups ? 1 : 0,
        title: p.name,
        sub: p.description?.split('\n').find((l) => l.trim()) ?? undefined,
        right: <ReleaseDate date={p.releaseDate} compact />,
        className: dragId === p.id ? 'dragging' : dropGroup === key ? 'drop-sibling' : '',
        attrs: {
          draggable: true,
          onDragStart: (e: React.DragEvent) => {
            e.dataTransfer.setData(PROJECT_DRAG, p.id)
            e.dataTransfer.effectAllowed = 'move'
            setDragId(p.id)
          },
          onDragEnd: () => {
            setDragId(null)
            setDropGroup(null)
          },
          ...dropProps(key)
        }
      })
    }
  }

  const activeId = selectedDomain ? `init:${selectedDomain}` : selected
  const current = projects.find((p) => p.id === selected)
  const domainOf = (r: Row) => (r.id.startsWith('init:') ? r.id.slice(5) : null)

  let main: React.ReactNode
  if (editing?.kind === 'domains') {
    main = <DomainForm key={editing.id ?? 'new'} domain={editing.id ? domains.find((i) => i.id === editing.id) : undefined} />
  } else if (editing?.kind === 'projects') {
    main = <ProjectForm key={editing.id ?? 'new'} project={editing.id ? projects.find((p) => p.id === editing.id) : undefined} initialName={editing.name} initialDomain={editing.domainId} />
  } else if (selectedDomain && domains.some((i) => i.id === selectedDomain)) {
    main = <DomainDetail domain={domains.find((i) => i.id === selectedDomain)!} />
  } else if (current) {
    main = <ProjectDetail project={current} />
  } else {
    main = (
      <EmptyDetail
        icon={<FolderKanban size={36} strokeWidth={1.4} />}
        title="No project selected"
        hint="Group projects into domains, plan them on a timeline, and keep their notes in one place."
        action={
          <>
            <button className="btn primary" onClick={() => store.startCreate('projects')}>
              New project <kbd>⌘N</kbd>
            </button>
            <button className="btn" onClick={() => store.startCreate('domains')}>
              New domain
            </button>
          </>
        }
      />
    )
  }

  return (
    <>
      <RecordLayout
        kind="projects"
        rows={rows}
        total={projects.length}
        emptyHint="No projects yet. Press n to add one, or ⇧D for a domain."
        newTitle="New project or domain"
        activeId={activeId}
        onSelectRow={(r) => {
          const init = domainOf(r)
          if (init === NONE) toggleGroup(NONE)
          else if (init) store.selectDomain(init)
          else store.select('projects', r.id)
        }}
        onEditRow={(r) => {
          const init = domainOf(r)
          if (init && init !== NONE) store.startEdit('domains', init)
          else if (!init) store.startEdit('projects', r.id)
        }}
        onDeleteRow={(r) => {
          const init = domainOf(r)
          if (init && init !== NONE) void store.remove('domains', init)
          else if (!init) void store.remove('projects', r.id)
        }}
        onNew={(anchor) => setNewMenu(anchor ?? document.getElementById('projects-new')!.getBoundingClientRect())}
        onExtraKey={(e, cur) => {
          const init = cur ? domainOf(cur) : null
          if (e.key === 'n') {
            // New project inside the domain that's selected (or the selected project's domain)
            const inInit = init && init !== NONE ? init : cur && !init ? projects.find((p) => p.id === cur.id)?.domainId : undefined
            store.startCreate('projects', { domainId: inInit })
            return true
          }
          if (e.key === 'D') {
            store.startCreate('domains')
            return true
          }
          if (e.key === ' ' && init) {
            toggleGroup(init)
            return true
          }
          if (e.key === 'm' && cur && !init) {
            setMoving(cur.id)
            return true
          }
          return false
        }}
        listHeader={
          showGroups && dragId ? <div className="drag-hint">Drop on a domain to move the project</div> : undefined
        }
      >
        {main}
      </RecordLayout>

      {newMenu && (
        <Popover anchor={newMenu} align="right" onClose={() => setNewMenu(null)}>
          <Menu
            items={[
              { id: 'project', label: 'New project', icon: <FolderKanban size={14} />, hint: 'n' },
              { id: 'domain', label: 'New domain', icon: <Target size={14} />, hint: '⇧D' }
            ]}
            onSelect={(id) => {
              setNewMenu(null)
              if (id === 'project') store.startCreate('projects', { domainId: selectedDomain ?? current?.domainId })
              else store.startCreate('domains')
            }}
          />
        </Popover>
      )}
      {moving && <MoveToDomain projectId={moving} onClose={() => setMoving(null)} />}
    </>
  )
}

/** Keyboard alternative to dragging: pick the domain for a project */
function MoveToDomain({ projectId, onClose }: { projectId: string; onClose: () => void }) {
  const domains = useDirectory((s) => s.domains)
  const project = useDirectory((s) => s.projects.find((p) => p.id === projectId))
  const [q, setQ] = useState('')
  const options = [...sortByName(domains).map((i) => ({ id: i.id, name: i.name })), { id: NONE, name: 'No domain' }]
  const results = options.filter((o) => o.name.toLowerCase().includes(q.trim().toLowerCase()))
  const close = () => {
    onClose()
    requestAnimationFrame(() => focusById('projects-list'))
  }
  return (
    <Picker
      placeholder={`Move “${project?.name}” to…`}
      query={q}
      onQuery={setQ}
      onClose={close}
      items={results.map((o) => ({
        id: o.id,
        icon: o.id === NONE ? <X size={14} /> : <Target size={14} />,
        label: o.name,
        right: (project?.domainId ?? NONE) === o.id ? 'current' : undefined
      }))}
      onSelect={(item) => {
        useDirectory.getState().moveProject(projectId, item.id === NONE ? null : item.id)
        close()
      }}
    />
  )
}

/** Header button: open the project's reference note in Notes (or create it if it's missing) */
function ReferenceButton({ project }: { project: Project }) {
  const note = useNotes((s) => s.notes.find((n) => n.id === project.referenceNoteId))
  if (!note) {
    return (
      <button
        className="btn"
        id="reference-link"
        title="Create the project's reference note in Notes › Project Reference"
        onClick={async () => {
          const id = await useDirectory.getState().ensureReferenceNote(project.id)
          if (id) await openInNotes(id)
        }}
      >
        <FilePlus size={13} /> Reference note
      </button>
    )
  }
  return (
    <button className="btn reference-btn" id="reference-link" title={`Open ${note.id.replace(/\.md$/, '').split('/').join(' › ')} in Notes (⌘⇧R)`} onClick={() => openInNotes(note.id)}>
      <FileText size={13} /> Reference note
    </button>
  )
}

function ProjectDetail({ project }: { project: Project }) {
  // Older settings may still say 'reference' (that section was folded into Summary)
  const section: ProjectSection = useApp((s) => (s.settings?.projectSection === 'planning' ? 'planning' : 'summary'))
  const domain = useDirectory((s) => s.domains.find((i) => i.id === project.domainId))
  const { startEdit, remove } = useDirectory.getState()
  const setSection = (projectSection: ProjectSection) => useApp.getState().updateSettings({ projectSection })

  return (
    <div className={`record-detail project-detail section-${section}`}>
      <div className="record-head">
        <span className="record-icon kind-projects">
          <FolderKanban size={20} />
        </span>
        <div className="record-head-text">
          <h1>{project.name}</h1>
          <span className="record-head-meta">
            {domain && (
              <button className="domain-chip" onClick={() => useDirectory.getState().selectDomain(domain.id)} title="Open domain">
                <Target size={12} /> {domain.name}
              </button>
            )}
            <ReleaseDate date={project.releaseDate} />
          </span>
        </div>
        <span className="grow" />
        <ReferenceButton project={project} />
        <button className="btn" title="Edit (e)" onClick={() => startEdit('projects', project.id)}>
          <Pencil size={13} /> Edit
        </button>
        <button className="icon-btn danger-hover" title="Delete (⌫)" onClick={() => remove('projects', project.id)}>
          <Trash2 size={15} />
        </button>
      </div>

      <div className="section-tabs" role="tablist">
        {SECTIONS.map((s, i) => (
          <button key={s.id} role="tab" id={`project-tab-${s.id}`} aria-selected={section === s.id} className={section === s.id ? 'active' : ''} onClick={() => setSection(s.id)} title={`${s.label} (⌘⌥${i + 1})`}>
            {s.label}
          </button>
        ))}
      </div>

      {section === 'summary' && <ProjectSummary project={project} onOpenSection={setSection} />}
      {section === 'planning' && <Gantt project={project} />}
    </div>
  )
}

function ProjectForm({ project, initialName, initialDomain }: { project?: Project; initialName?: string; initialDomain?: string }) {
  const domains = useDirectory((s) => s.domains)
  const initial = useMemo(
    () => ({
      name: project?.name ?? initialName ?? '',
      description: project?.description ?? '',
      releaseDate: project?.releaseDate,
      domainId: project?.domainId ?? initialDomain ?? ''
    }),
    [project, initialName, initialDomain]
  )
  const [d, setD] = useState(initial)
  const [picker, setPicker] = useState<DOMRect | null>(null)
  const nameRef = useRef<HTMLInputElement>(null)
  const { save, cancelEdit } = useDirectory.getState()
  useEffect(() => nameRef.current?.focus(), [])

  const set = <K extends keyof typeof d>(k: K, v: (typeof d)[K]) => setD((x) => ({ ...x, [k]: v }))
  const dirty = JSON.stringify(d) !== JSON.stringify(initial)
  const submit = () => {
    if (!d.name.trim()) return nameRef.current?.focus()
    void save('projects', { id: project?.id, ...d })
    requestAnimationFrame(() => document.getElementById('projects-list')?.focus())
  }
  const cancel = async () => {
    if (dirty && !(await confirmAction({ title: 'Discard changes?', confirmLabel: 'Discard', danger: true }))) return
    cancelEdit()
    requestAnimationFrame(() => document.getElementById('projects-list')?.focus())
  }
  const onKeyDown = useFormKeys(submit, cancel)

  return (
    <form className="record-form" onKeyDown={onKeyDown} onSubmit={(e) => (e.preventDefault(), submit())}>
      <h2>{project ? 'Edit project' : 'New project'}</h2>
      <Field label="Name" hint={project ? undefined : 'A reference note is created for it in Notes › Project Reference.'}>
        <input ref={nameRef} id="record-name" className="text-input" value={d.name} onChange={(e) => set('name', e.target.value)} placeholder="Project name" />
      </Field>
      <div className="form-grid">
        <Field label="Domain">
          <select id="project-domain" className="select full" value={d.domainId} onChange={(e) => set('domainId', e.target.value)}>
            <option value="">No domain</option>
            {sortByName(domains).map((i) => (
              <option key={i.id} value={i.id}>
                {i.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Release date">
          <div className="date-field">
            <button type="button" id="record-date" className="btn" onClick={(e) => setPicker(e.currentTarget.getBoundingClientRect())}>
              <Calendar size={13} /> {d.releaseDate ? <ReleaseDate date={d.releaseDate} /> : 'Pick a date'}
            </button>
            {d.releaseDate && (
              <button type="button" className="icon-btn tiny" title="Clear date" onClick={() => set('releaseDate', undefined)}>
                <X size={12} />
              </button>
            )}
          </div>
        </Field>
      </div>
      <Field label="Description" hint="Markdown is supported.">
        <textarea className="text-input textarea" rows={6} value={d.description} onChange={(e) => set('description', e.target.value)} placeholder="What is it, who is it for, what's the goal…" />
      </Field>
      <div className="form-actions">
        <span className="form-keys">
          <kbd>⌘↩</kbd> save · <kbd>Esc</kbd> cancel
        </span>
        <span className="grow" />
        <button type="button" className="btn" onClick={cancel}>
          Cancel
        </button>
        <button type="submit" className="btn primary" disabled={!d.name.trim()}>
          {project ? 'Save' : 'Create project'}
        </button>
      </div>
      {picker && (
        <DatePopover
          anchor={picker}
          value={d.releaseDate}
          onPick={(v) => {
            set('releaseDate', v)
            setPicker(null)
          }}
          onClose={() => setPicker(null)}
        />
      )}
    </form>
  )
}

function DomainForm({ domain }: { domain?: Domain }) {
  const [name, setName] = useState(domain?.name ?? '')
  const [description, setDescription] = useState(domain?.description ?? '')
  const nameRef = useRef<HTMLInputElement>(null)
  const { save, cancelEdit } = useDirectory.getState()
  useEffect(() => nameRef.current?.focus(), [])
  const dirty = name !== (domain?.name ?? '') || description !== (domain?.description ?? '')
  const submit = () => {
    if (!name.trim()) return nameRef.current?.focus()
    void save('domains', { id: domain?.id, name, description })
    requestAnimationFrame(() => document.getElementById('projects-list')?.focus())
  }
  const cancel = async () => {
    if (dirty && !(await confirmAction({ title: 'Discard changes?', confirmLabel: 'Discard', danger: true }))) return
    cancelEdit()
    requestAnimationFrame(() => document.getElementById('projects-list')?.focus())
  }
  const onKeyDown = useFormKeys(submit, cancel)
  return (
    <form className="record-form" onKeyDown={onKeyDown} onSubmit={(e) => (e.preventDefault(), submit())}>
      <h2>
        <Target size={18} className="inline-icon" /> {domain ? 'Edit domain' : 'New domain'}
      </h2>
      <Field label="Name" hint={domain ? undefined : 'Drag projects onto it in the list, or pick it when editing a project.'}>
        <input ref={nameRef} id="domain-name" className="text-input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Grow self-serve revenue" />
      </Field>
      <Field label="Description" hint="Markdown is supported.">
        <textarea className="text-input textarea" rows={6} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Why it matters and what success looks like…" />
      </Field>
      <div className="form-actions">
        <span className="form-keys">
          <kbd>⌘↩</kbd> save · <kbd>Esc</kbd> cancel
        </span>
        <span className="grow" />
        <button type="button" className="btn" onClick={cancel}>
          Cancel
        </button>
        <button type="submit" className="btn primary" disabled={!name.trim()}>
          {domain ? 'Save' : 'Create domain'}
        </button>
      </div>
    </form>
  )
}

export function DescriptionSection({ text, empty = 'No description yet.' }: { text?: string; empty?: string }) {
  const html = useMemo(() => (text ? renderMarkdown(text) : ''), [text])
  return (
    <section className="record-section">
      <h3>Description</h3>
      {html ? <article className="markdown-body compact" dangerouslySetInnerHTML={{ __html: html }} /> : <p className="muted">{empty}</p>}
    </section>
  )
}

