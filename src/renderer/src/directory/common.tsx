import { format } from 'date-fns'
import { AppWindow, CircleDot, ExternalLink, FolderKanban, Tag as TagIcon, Target, User, X } from 'lucide-react'
import { useMemo, type ReactNode } from 'react'
import { appUrl, contactUrl, initials } from '@shared/directory'
import { parseLocalDate } from '@shared/todos'
import type { Application, Contact, RecordKind } from '@shared/types'
import { today } from '../lib/dates'
import { useApp } from '../store/app'
import { useDirectory } from '../store/directory'
import { useNotes } from '../store/notes'

export const KIND_ICON: Record<RecordKind, typeof User> = {
  contacts: User,
  projects: FolderKanban,
  applications: AppWindow,
  domains: Target,
  issues: CircleDot,
  tags: TagIcon
}

/** Switch to the Notes tab with a note open and the editor focused */
export async function openInNotes(id: string): Promise<void> {
  useApp.getState().setTab('notes')
  await useNotes.getState().open(id)
  requestAnimationFrame(() => document.dispatchEvent(new CustomEvent('noteit:focus-editor')))
}

export function openSettings(section?: string) {
  useApp.setState({ settingsSection: section ?? null })
  useApp.getState().setOverlay('settings')
}

/** The contact's profile URL, built from the template in Settings (null if not available) */
export function useContactUrl(contact: Contact): string | null {
  const template = useApp((s) => s.settings?.contactLinkTemplate ?? '')
  return contactUrl(template, contact)
}

/** Contact name as a link to their profile page (opens in the browser); plain text when there's no link. */
export function ContactName({ contact, className = '', icon = false }: { contact: Contact; className?: string; icon?: boolean }) {
  const url = useContactUrl(contact)
  if (!url) return <span className={className}>{contact.name}</span>
  return (
    <a
      href={url}
      className={`contact-link ${className}`}
      title={`Open profile: ${url}`}
      onClick={(e) => {
        e.preventDefault()
        e.stopPropagation()
        window.api.openExternal(url)
      }}
    >
      {contact.name}
      {icon && <ExternalLink size={13} className="contact-link-icon" />}
    </a>
  )
}

/** App id as a link to the application's page (Settings → Applications); plain text when there's no link */
export function AppIdLink({ app }: { app: Application }) {
  const template = useApp((s) => s.settings?.appLinkTemplate ?? '')
  if (!app.appId) return null
  const url = appUrl(template, app)
  if (!url) return <span className="app-id">{app.appId}</span>
  return (
    <a
      href={url}
      className="app-id link"
      title={`Open ${url}`}
      onClick={(e) => {
        e.preventDefault()
        e.stopPropagation()
        window.api.openExternal(url)
      }}
    >
      {app.appId}
      <ExternalLink size={11} />
    </a>
  )
}

export function Avatar({ name, size = 28 }: { name: string; size?: number }) {
  // Stable hue per name so the same person always gets the same colour
  let h = 0
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) % 360
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.4, ['--hue' as string]: h }}>
      {initials(name)}
    </span>
  )
}

/** "Mar 1, 2027", flagged when it's in the past */
export function ReleaseDate({ date, compact = false }: { date?: string; compact?: boolean }) {
  if (!date) return compact ? null : <span className="release-date none">No release date</span>
  const d = parseLocalDate(date)
  const past = date < today()
  const label = format(d, d.getFullYear() === new Date().getFullYear() ? 'MMM d' : 'MMM d, yyyy')
  return (
    <span className={`release-date ${past ? 'past' : ''}`} title={past ? 'Release date has passed' : 'Release date'}>
      {compact ? label : `Release ${format(d, 'EEE, MMM d, yyyy')}`}
    </span>
  )
}

/** A clickable chip for a linked record, with an optional remove button */
export function LinkChip({ kind, label, onOpen, onRemove }: { kind: RecordKind; label: ReactNode; onOpen?: () => void; onRemove?: () => void }) {
  const Icon = KIND_ICON[kind]
  return (
    <span className={`link-chip kind-${kind}`}>
      <button className="link-chip-main" onClick={onOpen} title="Open">
        <Icon size={12} />
        <span>{label}</span>
      </button>
      {onRemove && (
        <button className="link-chip-x" title="Remove link" onClick={onRemove}>
          <X size={11} />
        </button>
      )}
    </span>
  )
}

/** Projects (and their plan initiatives) for +project tokens */
export function useProjectRefs() {
  const projects = useDirectory((s) => s.projects)
  return useMemo(() => projects.map((p) => ({ id: p.id, name: p.name, initiatives: (p.plan?.initiatives ?? []).map((i) => ({ id: i.id, name: i.name })) })), [projects])
}

/** Contacts for >name tokens in todos */
export function useContactRefs() {
  const contacts = useDirectory((s) => s.contacts)
  return useMemo(() => contacts.map((c) => ({ id: c.id, name: c.name, role: c.role })), [contacts])
}

/** "Atlas › Launch" for a todo's project link (undefined when not linked) */
export function useProjectLabel(projectId?: string, initiativeId?: string): { label: string; color?: string } | undefined {
  const project = useDirectory((s) => (projectId ? s.projects.find((p) => p.id === projectId) : undefined))
  if (!project) return undefined
  const init = initiativeId ? project.plan?.initiatives.find((i) => i.id === initiativeId) : undefined
  return { label: init ? `${project.name} › ${init.name}` : project.name, color: init?.color }
}
