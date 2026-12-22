import { Plus, UserPlus, X } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { contactsLinkedTo, KIND_LABELS, roleOf } from '@shared/directory'
import type { Contact, ItemKind, RecordKind } from '@shared/types'
import { useDirectory } from '../store/directory'
import { Avatar, ContactName, KIND_ICON, LinkChip } from './common'
import { openLinkPicker } from './LinkPicker'

export function SectionHead({ title, count, action }: { title: string; count?: number; action?: ReactNode }) {
  return (
    <div className="section-head">
      <h3>
        {title} {count !== undefined && <span className="count">{count}</span>}
      </h3>
      <span className="grow" />
      {action}
    </div>
  )
}

/** Contacts linked to a project or application, with unlink and "Link contacts". Projects split core and dependent teams. */
export function ContactsSection({ kind, id, compact = false }: { kind: ItemKind; id: string; compact?: boolean }) {
  const contacts = useDirectory((s) => s.contacts)
  const linked = useMemo(() => contactsLinkedTo(contacts, kind, id), [contacts, kind, id])
  const action = (
    <span className="section-actions">
      <button className="btn small" id={`new-contact-${kind}`} title="Create a new contact linked here (⌘⇧C)" onClick={() => useDirectory.getState().openNewContact({ owner: { kind, id } })}>
        <Plus size={13} /> New contact
      </button>
      <button className="btn small" onClick={() => openLinkPicker(kind, id, 'contacts')}>
        <UserPlus size={13} /> Link contacts
      </button>
    </span>
  )
  if (kind !== 'projects') {
    return (
      <section className="record-section">
        <SectionHead title="Contacts" count={linked.length} action={action} />
        {linked.length === 0 ? (
          <p className="muted">No contacts linked to this {KIND_LABELS[kind].one} yet.</p>
        ) : (
          <div className={`contact-rows ${compact ? 'compact' : ''}`}>
            {linked.map((c) => (
              <ContactRow key={c.id} contact={c} kind={kind} id={id} compact={compact} />
            ))}
          </div>
        )}
      </section>
    )
  }
  const core = linked.filter((c) => roleOf(c, id).team === 'core')
  const dependent = linked.filter((c) => roleOf(c, id).team === 'dependent')
  return (
    <section className="record-section">
      <SectionHead title="Contacts" count={linked.length} action={action} />
      {linked.length === 0 ? (
        <p className="muted">No contacts linked yet. Add the core team, and the teams this project depends on.</p>
      ) : (
        <>
          <div className="team-head">
            Core team <span className="count">{core.length}</span>
          </div>
          {core.length === 0 ? (
            <p className="muted small">No one in the core team yet.</p>
          ) : (
            <div className={`contact-rows ${compact ? 'compact' : ''}`}>
              {core.map((c) => (
                <ContactRow key={c.id} contact={c} kind={kind} id={id} compact={compact} />
              ))}
            </div>
          )}
          <div className="team-head dependent">
            Dependent teams <span className="count">{dependent.length}</span>
          </div>
          {dependent.length === 0 ? (
            <p className="muted small">No dependencies recorded.</p>
          ) : (
            <div className={`contact-rows ${compact ? 'compact' : ''}`}>
              {dependent.map((c) => (
                <ContactRow key={c.id} contact={c} kind={kind} id={id} compact={compact} />
              ))}
            </div>
          )}
        </>
      )}
    </section>
  )
}

function ContactRow({ contact: c, kind, id, compact }: { contact: Contact; kind: ItemKind; id: string; compact: boolean }) {
  const { link, goTo, setProjectRole } = useDirectory.getState()
  const role = kind === 'projects' ? roleOf(c, id) : undefined
  const [editingNote, setEditingNote] = useState(false)
  return (
    <div className={`contact-row ${role ? `team-${role.team}` : ''}`} onClick={() => goTo('contacts', c.id)} title="Open contact">
      <Avatar name={c.name} size={compact ? 24 : 28} />
      <div className="contact-row-text">
        <ContactName contact={c} className="contact-row-name" />
        <span className="contact-row-sub">{[c.role, c.team].filter(Boolean).join(' · ') || c.email || ' '}</span>
        {role &&
          (editingNote ? (
            <input
              autoFocus
              className="note-input"
              defaultValue={role.note ?? ''}
              placeholder={role.team === 'dependent' ? 'How does the project depend on them?' : 'Their part in the project…'}
              onClick={(e) => e.stopPropagation()}
              onBlur={(e) => {
                setProjectRole(c.id, id, { note: e.target.value })
                setEditingNote(false)
              }}
              onKeyDown={(e) => {
                e.stopPropagation()
                if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
                if (e.key === 'Escape') setEditingNote(false)
              }}
            />
          ) : (
            <button
              className={`role-note ${role.note ? '' : 'empty'}`}
              title="Edit the note"
              onClick={(e) => {
                e.stopPropagation()
                setEditingNote(true)
              }}
            >
              {role.note || (role.team === 'dependent' ? '+ Add how the project depends on them' : '+ Add a note')}
            </button>
          ))}
      </div>
      {c.aNumber && <span className="anumber">{c.aNumber}</span>}
      {role && (
        <span className="team-toggle" onClick={(e) => e.stopPropagation()}>
          <button className={role.team === 'core' ? 'on' : ''} title="Core team" onClick={() => setProjectRole(c.id, id, { team: 'core' })}>
            Core
          </button>
          <button className={role.team === 'dependent' ? 'on' : ''} title="Dependent team" onClick={() => setProjectRole(c.id, id, { team: 'dependent' })}>
            Dependent
          </button>
        </span>
      )}
      <button
        className="icon-btn tiny unlink"
        title="Unlink"
        onClick={(e) => {
          e.stopPropagation()
          link(c.id, kind, id, false)
        }}
      >
        <X size={13} />
      </button>
    </div>
  )
}

/** Chips for linked records, with a "Link …" button that opens the picker */
export function ChipsSection({
  title,
  owner,
  target,
  items,
  onUnlink,
  meta
}: {
  title: string
  owner: { kind: RecordKind; id: string }
  target: RecordKind
  items: { id: string; name: string }[]
  onUnlink: (id: string) => void
  meta?: (id: string) => ReactNode
}) {
  const goTo = useDirectory.getState().goTo
  const Icon = KIND_ICON[target]
  return (
    <section className="record-section">
      <SectionHead
        title={title}
        count={items.length}
        action={
          <button className="btn small" onClick={() => openLinkPicker(owner.kind, owner.id, target)}>
            <Plus size={13} /> Link {KIND_LABELS[target].many.toLowerCase()}
          </button>
        }
      />
      {items.length === 0 ? (
        <p className="muted">
          <Icon size={13} className="inline-icon" /> No {KIND_LABELS[target].many.toLowerCase()} linked yet.
        </p>
      ) : (
        <div className="chip-row">
          {items.map((i) => (
            <LinkChip
              key={i.id}
              kind={target}
              label={
                <>
                  {i.name}
                  {meta && <span className="chip-meta">{meta(i.id)}</span>}
                </>
              }
              onOpen={() => goTo(target, i.id)}
              onRemove={() => onUnlink(i.id)}
            />
          ))}
        </div>
      )}
    </section>
  )
}
