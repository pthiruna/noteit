import Fuse from 'fuse.js'
import { Check, Plus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { KIND_LABELS, LINK_FIELD, sortByName } from '@shared/directory'
import type { ItemKind, ProjectRole, RecordKind, TeamKind } from '@shared/types'
import { Kbd } from '../components/ui'
import { Picker, type PickerItem } from '../components/Picker'
import { focusById } from '../lib/editorBridge'
import { useApp } from '../store/app'
import { useDirectory } from '../store/directory'
import { Avatar, KIND_ICON } from './common'

const CREATE = '__create'

interface Option {
  id: string
  name: string
  sub?: string
  checked: boolean
}

/**
 * Link a record to others. Supported pairs: contact ↔ project, contact ↔ application, application ↔ project.
 * ↩ or click toggles a link immediately; Esc closes.
 */
export function LinkPicker() {
  const picker = useDirectory((s) => s.picker)
  const contacts = useDirectory((s) => s.contacts)
  const projects = useDirectory((s) => s.projects)
  const applications = useDirectory((s) => s.applications)
  const [query, setQuery] = useState('')
  // Contact ↔ project links: which team, and a note about how they're involved
  const [team, setTeam] = useState<TeamKind>('core')
  const [note, setNote] = useState('')
  const roleFor = (): ProjectRole => ({ team, ...(note.trim() && { note: note.trim() }) })

  const close = () => {
    useDirectory.setState({ picker: null })
    useApp.getState().setOverlay(null)
    const tab = useApp.getState().tab
    requestAnimationFrame(() => focusById(`${tab}-list`))
  }

  const { options, toggle } = useMemo(() => {
    const none = { options: [] as Option[], toggle: (_id: string, _on: boolean, _role?: ProjectRole) => {} }
    if (!picker) return none
    const s = useDirectory.getState()
    const { kind, id, target } = picker

    if (kind === 'contacts' && (target === 'projects' || target === 'applications')) {
      const contact = contacts.find((c) => c.id === id)
      const linked = new Set(contact?.[LINK_FIELD[target]] ?? [])
      const list: { id: string; name: string; description?: string }[] = target === 'projects' ? projects : applications
      return {
        options: sortByName(list).map((i) => ({ id: i.id, name: i.name, sub: i.description?.split('\n')[0], checked: linked.has(i.id) })),
        toggle: (itemId: string, on: boolean, role?: ProjectRole) => s.link(id, target, itemId, on, target === 'projects' ? role : undefined)
      }
    }
    if (target === 'contacts' && (kind === 'projects' || kind === 'applications')) {
      const field = LINK_FIELD[kind]
      return {
        options: sortByName(contacts).map((c) => ({
          id: c.id,
          name: c.name,
          sub: [c.role, c.team, c.aNumber].filter(Boolean).join(' · '),
          checked: c[field].includes(id)
        })),
        toggle: (contactId: string, on: boolean, role?: ProjectRole) => s.link(contactId, kind, id, on, kind === 'projects' ? role : undefined)
      }
    }
    if (kind === 'applications' && target === 'projects') {
      const app = applications.find((a) => a.id === id)
      return {
        options: sortByName(projects).map((p) => ({ id: p.id, name: p.name, sub: p.description?.split('\n')[0], checked: !!app?.projectIds.includes(p.id) })),
        toggle: (projectId: string, on: boolean) => s.linkAppProject(id, projectId, on)
      }
    }
    if (kind === 'projects' && target === 'applications') {
      return {
        options: sortByName(applications).map((a) => ({ id: a.id, name: a.name, sub: a.appId, checked: a.projectIds.includes(id) })),
        toggle: (appId: string, on: boolean) => s.linkAppProject(appId, id, on)
      }
    }
    return none
  }, [picker, contacts, projects, applications])

  const fuse = useMemo(() => new Fuse(options, { keys: ['name', 'sub'], threshold: 0.35 }), [options])
  if (!picker) return null

  const target = picker.target
  const q = query.trim()
  const results = q ? fuse.search(q).map((r) => r.item) : options
  const canCreate = !!q && !options.some((o) => o.name.toLowerCase() === q.toLowerCase()) && (target === 'projects' || target === 'applications' || ((picker.kind === 'projects' || picker.kind === 'applications') && target === 'contacts'))
  const Icon = KIND_ICON[target]
  const label = KIND_LABELS[target as RecordKind]

  const items: PickerItem[] = results.map((o) => ({
    id: o.id,
    icon: target === 'contacts' ? <Avatar name={o.name} size={22} /> : <Icon size={15} />,
    label: o.name,
    sub: o.sub || undefined,
    right: <span className={`pick-check ${o.checked ? 'on' : ''}`}>{o.checked && <Check size={13} />}</span>
  }))
  if (canCreate) items.push({ id: CREATE, icon: <Plus size={15} />, label: target === 'contacts' ? `Create contact “${q}” and link it…` : `Create ${label.one} “${q}” and link it` })

  const withRole = (picker.kind === 'projects' && target === 'contacts') || (picker.kind === 'contacts' && target === 'projects')
  const owner = (useDirectory.getState()[picker.kind] as { id: string; name: string }[]).find((x) => x.id === picker.id)?.name
  const linkedCount = options.filter((o) => o.checked).length

  return (
    <Picker
      className="link-picker"
      placeholder={`Link ${label.many.toLowerCase()} to “${owner ?? ''}”…`}
      query={query}
      onQuery={setQuery}
      onClose={close}
      emptyText={options.length === 0 ? `No ${label.many.toLowerCase()} yet.${target !== 'contacts' ? ' Type a name to create one.' : ''}` : 'No matches'}
      items={items}
      onSelect={async (item) => {
        if (item.id === CREATE && target === 'contacts') {
          // A new person: open the contact dialog with the name, team and note already filled in
          useDirectory.getState().openNewContact({ owner: { kind: picker.kind as ItemKind, id: picker.id }, name: q, role: roleFor() })
          return
        }
        if (item.id === CREATE) {
          const id = await useDirectory.getState().quickCreate(target as ItemKind, q)
          toggle(id, true, roleFor())
          setQuery('')
          setNote('')
          return
        }
        const o = options.find((x) => x.id === item.id)
        if (!o) return
        toggle(o.id, !o.checked, roleFor())
        if (!o.checked) setNote('')
      }}
      footer={
        <>
        {withRole && (
          <div className="role-bar" onKeyDown={(e) => e.stopPropagation()}>
            <span className="role-bar-label">Add as</span>
            <span className="team-toggle">
              <button className={team === 'core' ? 'on' : ''} onClick={() => setTeam('core')}>
                Core team
              </button>
              <button className={team === 'dependent' ? 'on' : ''} onClick={() => setTeam('dependent')}>
                Dependent team
              </button>
            </span>
            <input
              className="role-note-input"
              id="link-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={team === 'dependent' ? 'How does the project depend on them? (optional)' : 'Their part in the project (optional)'}
            />
          </div>
        )}
        <span className="picker-hint">
          {linkedCount} linked · <Kbd keys={['↩']} /> link / unlink · <Kbd keys={['Esc']} /> done
        </span>
        </>
      }
    />
  )
}

export function openLinkPicker(kind: RecordKind, id: string, target: RecordKind) {
  useDirectory.setState({ picker: { kind, id, target } })
  useApp.getState().setOverlay('link-picker')
}
