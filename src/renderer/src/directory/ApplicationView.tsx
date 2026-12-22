import { AppWindow, Calendar, Pencil, Settings2, Trash2, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { appUrl, searchItems, sortByName } from '@shared/directory'
import type { Application, Issue } from '@shared/types'
import { renderMarkdown } from '../lib/markdown'
import { confirmAction, useApp } from '../store/app'
import { useDirectory } from '../store/directory'
import { DatePopover } from '../todos/DatePopover'
import { ChipSelect } from './ChipSelect'
import { AppIdLink, openSettings, ReleaseDate } from './common'
import { EmptyDetail, Field, RecordLayout, useFormKeys } from './RecordLayout'
import { ChipsSection, ContactsSection } from './sections'
import { IssueMiniList } from '../issues/IssueMiniList'

/** Applications tab: name, App id, description, release date, linked projects and contacts. */
export function ApplicationView() {
  const apps = useDirectory((s) => s.applications)
  const projects = useDirectory((s) => s.projects)
  const query = useDirectory((s) => s.query.applications)
  const selected = useDirectory((s) => s.selected.applications)
  const editing = useDirectory((s) => s.editing)

  const filtered = useMemo(() => {
    const names = new Map(projects.map((p) => [p.id, p.name]))
    return searchItems(apps, query, (a) => [a.appId, ...a.projectIds.map((id) => names.get(id))])
  }, [apps, projects, query])
  const rows = filtered.map((a) => ({
    id: a.id,
    title: a.name,
    sub: a.description?.split('\n').find((l) => l.trim()) ?? undefined,
    right: a.appId ? <span className="app-id">{a.appId}</span> : <ReleaseDate date={a.releaseDate} compact />
  }))
  const current = apps.find((a) => a.id === selected)
  const isEditing = editing?.kind === 'applications'

  return (
    <RecordLayout kind="applications" rows={rows} total={apps.length} emptyHint="No applications yet. Press n to add one.">
      {isEditing ? (
        <ApplicationForm key={editing.id ?? 'new'} app={editing.id ? apps.find((a) => a.id === editing.id) : undefined} initialName={editing.name} />
      ) : current ? (
        <ApplicationDetail app={current} />
      ) : (
        <EmptyDetail
          icon={<AppWindow size={36} strokeWidth={1.4} />}
          title="No application selected"
          hint="Applications have an App id, a description and a release date, and can be linked to projects and contacts."
          action={
            <button className="btn primary" onClick={() => useDirectory.getState().startCreate('applications')}>
              New application <kbd>⌘N</kbd>
            </button>
          }
        />
      )}
    </RecordLayout>
  )
}

function ApplicationDetail({ app }: { app: Application }) {
  const projects = useDirectory((s) => s.projects)
  const template = useApp((s) => s.settings?.appLinkTemplate ?? '')
  const { startEdit, remove, linkAppProject } = useDirectory.getState()
  const html = useMemo(() => (app.description ? renderMarkdown(app.description) : ''), [app.description])
  const issueFilter = useCallback((i: Issue) => i.applicationId === app.id, [app.id])
  const linkedProjects = useMemo(() => sortByName(projects.filter((p) => app.projectIds.includes(p.id))), [projects, app.projectIds])
  const releaseOf = (id: string) => <ReleaseDate date={projects.find((p) => p.id === id)?.releaseDate} compact />

  return (
    <div className="record-detail">
      <div className="record-head">
        <span className="record-icon kind-applications">
          <AppWindow size={20} />
        </span>
        <div className="record-head-text">
          <h1>{app.name}</h1>
          <span className="record-head-meta">
            {app.appId ? <AppIdLink app={app} /> : <span className="muted">No App id</span>}
            <ReleaseDate date={app.releaseDate} />
          </span>
          {app.appId && !appUrl(template, app) && (
            <button className="link-hint" onClick={() => openSettings('applications')}>
              <Settings2 size={12} />
              {template.trim() ? 'The App id link in Settings is not a valid web address' : 'Set an App id link in Settings to make it clickable'}
            </button>
          )}
        </div>
        <span className="grow" />
        <button className="btn" title="Edit (e)" onClick={() => startEdit('applications', app.id)}>
          <Pencil size={13} /> Edit
        </button>
        <button className="icon-btn danger-hover" title="Delete (⌫)" onClick={() => remove('applications', app.id)}>
          <Trash2 size={15} />
        </button>
      </div>

      <section className="record-section">
        <h3>Description</h3>
        {html ? <article className="markdown-body compact" dangerouslySetInnerHTML={{ __html: html }} /> : <p className="muted">No description yet.</p>}
      </section>

      <ChipsSection
        title="Projects"
        owner={{ kind: 'applications', id: app.id }}
        target="projects"
        items={linkedProjects}
        onUnlink={(pid) => linkAppProject(app.id, pid, false)}
        meta={releaseOf}
      />
      <ContactsSection kind="applications" id={app.id} />
      <IssueMiniList filter={issueFilter} emptyHint={`No open issues for ${app.name}.`} />
    </div>
  )
}

function ApplicationForm({ app, initialName }: { app?: Application; initialName?: string }) {
  const initial = useMemo(
    () => ({
      name: app?.name ?? initialName ?? '',
      appId: app?.appId ?? '',
      description: app?.description ?? '',
      releaseDate: app?.releaseDate,
      projectIds: app?.projectIds ?? []
    }),
    [app, initialName]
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
    void save('applications', { id: app?.id, ...d })
    requestAnimationFrame(() => document.getElementById('applications-list')?.focus())
  }
  const cancel = async () => {
    if (dirty && !(await confirmAction({ title: 'Discard changes?', confirmLabel: 'Discard', danger: true }))) return
    cancelEdit()
    requestAnimationFrame(() => document.getElementById('applications-list')?.focus())
  }
  const onKeyDown = useFormKeys(submit, cancel)

  return (
    <form className="record-form" onKeyDown={onKeyDown} onSubmit={(e) => (e.preventDefault(), submit())}>
      <h2>{app ? 'Edit application' : 'New application'}</h2>
      <div className="form-grid">
        <Field label="Name">
          <input ref={nameRef} id="record-name" className="text-input" value={d.name} onChange={(e) => set('name', e.target.value)} placeholder="Application name" />
        </Field>
        <Field label="App id" hint="Links to the address set in Settings → Applications.">
          <input id="app-id" className="text-input mono" value={d.appId} spellCheck={false} onChange={(e) => set('appId', e.target.value)} placeholder="e.g. APP-1042" />
        </Field>
      </div>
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
      <Field label="Projects">
        <ChipSelect kind="projects" value={d.projectIds} onChange={(ids) => set('projectIds', ids)} />
      </Field>
      <Field label="Description" hint="Markdown is supported.">
        <textarea className="text-input textarea" rows={6} value={d.description} onChange={(e) => set('description', e.target.value)} placeholder="What does it do, who owns it…" />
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
          {app ? 'Save' : 'Create application'}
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
