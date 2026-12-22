import { Copy, Mail, Pencil, Phone, Plus, Settings2, Trash2, Users } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { linkedItems, roleOf, searchContacts } from '@shared/directory'
import type { Contact, Issue, ItemKind } from '@shared/types'
import { renderMarkdown } from '../lib/markdown'
import { confirmAction, toast, useApp } from '../store/app'
import { useDirectory } from '../store/directory'
import { ChipSelect } from './ChipSelect'
import { Avatar, ContactName, LinkChip, openSettings, ReleaseDate, useContactUrl } from './common'
import { openLinkPicker } from './LinkPicker'
import { ContactTodos } from './ProjectTodos'
import { IssueMiniList } from '../issues/IssueMiniList'
import { EmptyDetail, Field, RecordLayout, useFormKeys } from './RecordLayout'

export function ContactView() {
  const contacts = useDirectory((s) => s.contacts)
  const projects = useDirectory((s) => s.projects)
  const applications = useDirectory((s) => s.applications)
  const query = useDirectory((s) => s.query.contacts)
  const selected = useDirectory((s) => s.selected.contacts)
  const editing = useDirectory((s) => s.editing)

  const filtered = useMemo(() => searchContacts(contacts, query, { projects, applications }), [contacts, query, projects, applications])
  const rows = filtered.map((c) => ({
    id: c.id,
    avatar: <Avatar name={c.name} />,
    title: c.name,
    sub: [c.role, c.team].filter(Boolean).join(' · ') || c.email,
    right: c.aNumber ? <span className="anumber">{c.aNumber}</span> : undefined
  }))
  const current = contacts.find((c) => c.id === selected)
  const isEditing = editing?.kind === 'contacts'

  return (
    <RecordLayout kind="contacts" rows={rows} total={contacts.length} emptyHint="No contacts yet. Press n to add one.">
      {isEditing ? (
        <ContactForm key={editing.id ?? 'new'} contact={editing.id ? contacts.find((c) => c.id === editing.id) : undefined} initialName={editing.name} />
      ) : current ? (
        <ContactDetail contact={current} />
      ) : (
        <EmptyDetail
          icon={<Users size={36} strokeWidth={1.4} />}
          title="No contact selected"
          hint="Keep track of people, their A-number, and the projects and applications they work on."
          action={
            <button className="btn primary" onClick={() => useDirectory.getState().startCreate('contacts')}>
              New contact <kbd>⌘N</kbd>
            </button>
          }
        />
      )}
    </RecordLayout>
  )
}

function ContactDetail({ contact }: { contact: Contact }) {
  const issueFilter = useCallback((i: Issue) => i.raisedById === contact.id, [contact.id])
  const template = useApp((s) => s.settings?.contactLinkTemplate ?? '')
  const url = useContactUrl(contact)
  const { startEdit, remove } = useDirectory.getState()
  const notesHtml = useMemo(() => (contact.notes ? renderMarkdown(contact.notes) : ''), [contact.notes])

  const copy = (label: string, value: string) => {
    void navigator.clipboard.writeText(value)
    toast(`${label} copied`)
  }

  return (
    <div className="record-detail">
      <div className="record-head">
        <Avatar name={contact.name} size={48} />
        <div className="record-head-text">
          <h1>
            <ContactName contact={contact} icon />
          </h1>
          <span className="record-head-sub">{[contact.role, contact.team].filter(Boolean).join(' · ') || 'No role or team'}</span>
          {!url && (
            <button className="link-hint" onClick={() => openSettings('contacts')}>
              <Settings2 size={12} />
              {!template.trim()
                ? 'Set a profile link in Settings to make the name clickable'
                : !contact.aNumber && /\{anumber\}/i.test(template)
                  ? 'Add an A-number to link this name to the profile page'
                  : 'The profile link in Settings is not a valid web address'}
            </button>
          )}
        </div>
        <span className="grow" />
        <button className="btn" title="Edit (e)" onClick={() => startEdit('contacts', contact.id)}>
          <Pencil size={13} /> Edit
        </button>
        <button className="icon-btn danger-hover" title="Delete (⌫)" onClick={() => remove('contacts', contact.id)}>
          <Trash2 size={15} />
        </button>
      </div>

      <section className="record-section">
        <dl className="field-grid">
          <dt>A-number</dt>
          <dd>{contact.aNumber ? <span className="anumber big">{contact.aNumber}</span> : <span className="muted">—</span>}</dd>
          <dt>Role</dt>
          <dd>{contact.role || <span className="muted">—</span>}</dd>
          <dt>Team</dt>
          <dd>{contact.team || <span className="muted">—</span>}</dd>
          <dt>Email</dt>
          <dd>
            {contact.email ? (
              <span className="field-actions">
                <a
                  href={`mailto:${contact.email}`}
                  onClick={(e) => {
                    e.preventDefault()
                    window.api.openExternal(`mailto:${contact.email}`)
                  }}
                >
                  <Mail size={13} /> {contact.email}
                </a>
                <button className="icon-btn tiny" title="Copy email" onClick={() => copy('Email', contact.email!)}>
                  <Copy size={12} />
                </button>
              </span>
            ) : (
              <span className="muted">—</span>
            )}
          </dd>
          <dt>Phone</dt>
          <dd>
            {contact.phone ? (
              <span className="field-actions">
                <span>
                  <Phone size={13} /> {contact.phone}
                </span>
                <button className="icon-btn tiny" title="Copy phone" onClick={() => copy('Phone number', contact.phone!)}>
                  <Copy size={12} />
                </button>
              </span>
            ) : (
              <span className="muted">—</span>
            )}
          </dd>
        </dl>
      </section>

      <ContactTodos contact={contact} />
      <IssueMiniList title="Issues raised" filter={issueFilter} emptyHint={`No open issues raised by ${contact.name}.`} />
      <LinkedSection contact={contact} kind="projects" />
      <LinkedSection contact={contact} kind="applications" />

      <section className="record-section">
        <h3>Notes</h3>
        {notesHtml ? <article className="markdown-body compact" dangerouslySetInnerHTML={{ __html: notesHtml }} /> : <p className="muted">No notes.</p>}
      </section>
    </div>
  )
}

function LinkedSection({ contact, kind }: { contact: Contact; kind: ItemKind }) {
  const items: { id: string; name: string; releaseDate?: string }[] = useDirectory((s) => s[kind])
  const linked = useMemo(() => linkedItems(contact, kind, items), [contact, kind, items])
  const { link, goTo } = useDirectory.getState()
  const title = kind === 'projects' ? 'Projects' : 'Applications'
  return (
    <section className="record-section">
      <div className="section-head">
        <h3>
          {title} <span className="count">{linked.length}</span>
        </h3>
        <span className="grow" />
        <button className="btn small" onClick={() => openLinkPicker('contacts', contact.id, kind)}>
          <Plus size={13} /> Link {kind === 'projects' ? 'projects' : 'applications'}
        </button>
      </div>
      {linked.length === 0 ? (
        <p className="muted">Not linked to any {kind === 'projects' ? 'projects' : 'applications'}.</p>
      ) : (
        <div className="chip-row">
          {linked.map((i) => (
            <LinkChip
              key={i.id}
              kind={kind}
              label={
                <>
                  {i.name}
                  {kind === 'projects' && (
                    <span className={`team-badge ${roleOf(contact, i.id).team}`} title={roleOf(contact, i.id).note ?? ''}>
                      {roleOf(contact, i.id).team === 'core' ? 'Core' : 'Dependent'}
                    </span>
                  )}
                  {i.releaseDate && (
                    <span className="chip-meta">
                      <ReleaseDate date={i.releaseDate} compact />
                    </span>
                  )}
                </>
              }
              onOpen={() => goTo(kind, i.id)}
              onRemove={() => link(contact.id, kind, i.id, false)}
            />
          ))}
        </div>
      )}
      {kind === 'projects' && linked.some((i) => roleOf(contact, i.id).note) && (
        <ul className="role-notes">
          {linked
            .filter((i) => roleOf(contact, i.id).note)
            .map((i) => (
              <li key={i.id}>
                <b>{i.name}:</b> {roleOf(contact, i.id).note}
              </li>
            ))}
        </ul>
      )}
    </section>
  )
}

const FIELDS = ['name', 'aNumber', 'role', 'team', 'email', 'phone', 'notes'] as const
type Draft = Record<(typeof FIELDS)[number], string> & { projectIds: string[]; applicationIds: string[] }

function ContactForm({ contact, initialName }: { contact?: Contact; initialName?: string }) {
  const initial = useMemo<Draft>(
    () => ({
      name: contact?.name ?? initialName ?? '',
      aNumber: contact?.aNumber ?? '',
      role: contact?.role ?? '',
      team: contact?.team ?? '',
      email: contact?.email ?? '',
      phone: contact?.phone ?? '',
      notes: contact?.notes ?? '',
      projectIds: contact?.projectIds ?? [],
      applicationIds: contact?.applicationIds ?? []
    }),
    [contact, initialName]
  )
  const [d, setD] = useState<Draft>(initial)
  const nameRef = useRef<HTMLInputElement>(null)
  const { save, cancelEdit } = useDirectory.getState()
  useEffect(() => nameRef.current?.focus(), [])

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }))
  const dirty = JSON.stringify(d) !== JSON.stringify(initial)
  const emailBad = d.email.trim() !== '' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email.trim())

  const submit = () => {
    if (!d.name.trim()) return nameRef.current?.focus()
    save('contacts', { id: contact?.id, ...d })
    requestAnimationFrame(() => document.getElementById('contacts-list')?.focus())
  }
  const cancel = async () => {
    if (dirty && !(await confirmAction({ title: 'Discard changes?', confirmLabel: 'Discard', danger: true }))) return
    cancelEdit()
    requestAnimationFrame(() => document.getElementById('contacts-list')?.focus())
  }
  const onKeyDown = useFormKeys(submit, cancel)
  const input = (k: (typeof FIELDS)[number], placeholder: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <input id={`contact-${k}`} className="text-input" value={d[k]} placeholder={placeholder} spellCheck={false} onChange={(e) => set(k, e.target.value)} {...props} />
  )

  return (
    <form className="record-form" onKeyDown={onKeyDown} onSubmit={(e) => (e.preventDefault(), submit())}>
      <h2>{contact ? 'Edit contact' : 'New contact'}</h2>
      <div className="form-grid">
        <Field label="Name">
          <input ref={nameRef} id="contact-name" className="text-input" value={d.name} placeholder="Full name" onChange={(e) => set('name', e.target.value)} />
        </Field>
        <Field label="A-number">{input('aNumber', 'e.g. A12345')}</Field>
        <Field label="Role">{input('role', 'e.g. Engineering manager')}</Field>
        <Field label="Team">{input('team', 'e.g. Payments platform')}</Field>
        <Field label="Email" hint={emailBad ? <span className="warn">That doesn't look like an email address.</span> : undefined}>
          {input('email', 'name@company.com', { type: 'email' })}
        </Field>
        <Field label="Phone">{input('phone', '+1 555 123 4567', { type: 'tel' })}</Field>
      </div>
      <Field label="Projects">
        <ChipSelect kind="projects" value={d.projectIds} onChange={(ids) => set('projectIds', ids)} />
      </Field>
      <Field label="Applications">
        <ChipSelect kind="applications" value={d.applicationIds} onChange={(ids) => set('applicationIds', ids)} />
      </Field>
      <Field label="Notes" hint="Markdown is supported.">
        <textarea id="contact-notes" className="text-input textarea" rows={5} value={d.notes} onChange={(e) => set('notes', e.target.value)} placeholder="Anything worth remembering…" />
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
          {contact ? 'Save' : 'Create contact'}
        </button>
      </div>
    </form>
  )
}
