import { UserPlus, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { TeamKind } from '@shared/types'
import { Modal } from '../components/ui'
import { useApp } from '../store/app'
import { useDirectory } from '../store/directory'
import { Field } from './RecordLayout'

const FIELDS: { key: 'aNumber' | 'role' | 'team' | 'email' | 'phone'; label: string; placeholder: string; type?: string }[] = [
  { key: 'aNumber', label: 'A-number', placeholder: 'e.g. A12345' },
  { key: 'role', label: 'Role', placeholder: 'e.g. Engineering manager' },
  { key: 'team', label: 'Team', placeholder: 'e.g. Payments platform' },
  { key: 'email', label: 'Email', placeholder: 'name@company.com', type: 'email' },
  { key: 'phone', label: 'Phone', placeholder: '+1 555 123 4567', type: 'tel' }
]

/** Create a contact without leaving a project or application; it's linked straight away. */
export function NewContactDialog() {
  const state = useDirectory((s) => s.newContact)
  const ownerName = useDirectory((s) => (state ? (s[state.owner.kind] as { id: string; name: string }[]).find((x) => x.id === state.owner.id)?.name : undefined))
  const [d, setD] = useState({ name: state?.name ?? '', aNumber: '', role: '', team: '', email: '', phone: '' })
  const [team, setTeam] = useState<TeamKind>(state?.role?.team ?? 'core')
  const [note, setNote] = useState(state?.role?.note ?? '')
  const nameRef = useRef<HTMLInputElement>(null)
  const prevFocus = useRef<HTMLElement | null>(document.activeElement as HTMLElement | null)
  const isProject = state?.owner.kind === 'projects'

  useEffect(() => {
    nameRef.current?.focus()
    nameRef.current?.select()
  }, [])

  if (!state) return null

  const close = () => {
    useDirectory.setState({ newContact: null })
    useApp.getState().setOverlay(null)
    const el = prevFocus.current
    requestAnimationFrame(() => (el && el.isConnected ? el.focus() : document.getElementById(`${state.owner.kind}-list`)?.focus()))
  }
  const create = () => {
    if (!d.name.trim()) return nameRef.current?.focus()
    useDirectory.getState().addContactTo(state.owner, d, isProject ? { team, ...(note.trim() && { note: note.trim() }) } : undefined)
    close()
  }

  return (
    <Modal onClose={close} className="new-contact">
      <form
        onSubmit={(e) => (e.preventDefault(), create())}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault()
            e.stopPropagation()
            close()
          } else if (e.key === 'Enter' && (e.metaKey || (e.target as HTMLElement).tagName === 'INPUT')) {
            e.preventDefault()
            create()
          }
        }}
      >
        <div className="new-contact-head">
          <UserPlus size={16} />
          <h2>
            New contact for <span className="new-contact-owner">{ownerName}</span>
          </h2>
          <span className="grow" />
          <button type="button" className="icon-btn" title="Cancel (Esc)" onClick={close}>
            <X size={16} />
          </button>
        </div>
        <div className="new-contact-body">
          <Field label="Name">
            <input ref={nameRef} id="nc-name" className="text-input" value={d.name} placeholder="Full name" onChange={(e) => setD({ ...d, name: e.target.value })} />
          </Field>
          <div className="form-grid">
            {FIELDS.map((f) => (
              <Field key={f.key} label={f.label}>
                <input
                  id={`nc-${f.key}`}
                  className="text-input"
                  type={f.type}
                  spellCheck={false}
                  value={d[f.key]}
                  placeholder={f.placeholder}
                  onChange={(e) => setD({ ...d, [f.key]: e.target.value })}
                />
              </Field>
            ))}
          </div>
          {isProject && (
            <Field label="Part of the project as">
              <div className="role-bar">
                <span className="team-toggle">
                  <button type="button" className={team === 'core' ? 'on' : ''} onClick={() => setTeam('core')}>
                    Core team
                  </button>
                  <button type="button" className={team === 'dependent' ? 'on' : ''} onClick={() => setTeam('dependent')}>
                    Dependent team
                  </button>
                </span>
                <input
                  id="nc-note"
                  className="role-note-input"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder={team === 'dependent' ? 'How does the project depend on them? (optional)' : 'Their part in the project (optional)'}
                />
              </div>
            </Field>
          )}
        </div>
        <div className="form-actions new-contact-foot">
          <span className="form-keys">
            <kbd>↩</kbd> create · <kbd>Esc</kbd> cancel
          </span>
          <span className="grow" />
          <button type="button" className="btn" onClick={close}>
            Cancel
          </button>
          <button type="submit" className="btn primary" id="nc-create" disabled={!d.name.trim()}>
            Create and link
          </button>
        </div>
      </form>
    </Modal>
  )
}
