/** Contacts, projects and applications: links, search and the profile-link template. */
import { tokenize } from './search'
import type { Application, Contact, Domain, ItemKind, Project, ProjectRole } from './types'

export const KIND_LABELS = {
  contacts: { one: 'contact', many: 'Contacts' },
  projects: { one: 'project', many: 'Projects' },
  applications: { one: 'application', many: 'Applications' },
  domains: { one: 'domain', many: 'Domains' },
  issues: { one: 'issue', many: 'Issues' },
  tags: { one: 'tag', many: 'Tags' }
} as const

/** Anything with a name that can be linked to (projects and applications) */
type Named = { id: string; name: string; description?: string }

/** The contact field that holds links of each kind */
export const LINK_FIELD = { projects: 'projectIds', applications: 'applicationIds' } as const satisfies Record<ItemKind, keyof Contact>

export const PLACEHOLDERS = ['anumber', 'email', 'name'] as const

/**
 * Fill a link template such as https://people.example.com/u/{anumber}. Placeholders are case-insensitive
 * and URL-encoded. Returns null when the template is empty, uses a value that's missing, or doesn't
 * produce an http(s) URL. Unknown placeholders are left as written.
 */
export function fillTemplate(template: string, values: Record<string, string | undefined>): string | null {
  const t = template.trim()
  if (!t) return null
  let missing = false
  const url = t.replace(/\{(\w+)\}/g, (whole, key: string) => {
    const k = key.toLowerCase()
    if (!(k in values)) return whole
    const v = values[k]?.trim()
    if (!v) {
      missing = true
      return ''
    }
    return encodeURIComponent(v)
  })
  if (missing || !isHttpUrl(url)) return null
  return url
}

/** A contact's profile link: {anumber}, {email}, {name} */
export function contactUrl(template: string, contact: Pick<Contact, 'aNumber' | 'email' | 'name'>): string | null {
  return fillTemplate(template, { anumber: contact.aNumber, email: contact.email, name: contact.name })
}

/** An application's link: {appid}, {name} */
export function appUrl(template: string, app: Pick<Application, 'appId' | 'name'>): string | null {
  return fillTemplate(template, { appid: app.appId, name: app.name })
}

export function isHttpUrl(s: string): boolean {
  try {
    const u = new URL(s)
    return u.protocol === 'http:' || u.protocol === 'https:'
  } catch {
    return false
  }
}

/** Contacts linked to a project or application, sorted by name */
export function contactsLinkedTo(contacts: Contact[], kind: ItemKind, id: string): Contact[] {
  const field = LINK_FIELD[kind]
  return sortByName(contacts.filter((c) => c[field].includes(id)))
}

/** The projects or applications a contact is linked to, sorted by name (dangling ids are skipped) */
export function linkedItems<T extends Named>(contact: Contact, kind: ItemKind, items: T[]): T[] {
  const ids = new Set(contact[LINK_FIELD[kind]])
  return sortByName(items.filter((i) => ids.has(i.id)))
}

/** Add or remove one link on a contact. Returns the same object when nothing changes. */
export function setLink(contact: Contact, kind: ItemKind, id: string, on: boolean, role?: ProjectRole): Contact {
  const field = LINK_FIELD[kind]
  const has = contact[field].includes(id)
  if (has === on) return role && on && kind === 'projects' ? setRole(contact, id, role) : contact
  const next: Contact = { ...contact, [field]: on ? [...contact[field], id] : contact[field].filter((x) => x !== id), updatedAt: Date.now() }
  if (kind === 'projects') {
    // The role (core / dependent + note) lives and dies with the link
    const roles = { ...contact.projectRoles }
    if (on) roles[id] = role ?? roles[id] ?? { team: 'core' }
    else delete roles[id]
    next.projectRoles = roles
  }
  return next
}

/** How a contact is involved in a project (core team unless said otherwise) */
export function roleOf(contact: Contact, projectId: string): ProjectRole {
  return contact.projectRoles?.[projectId] ?? { team: 'core' }
}

export function setRole(contact: Contact, projectId: string, patch: Partial<ProjectRole>): Contact {
  const role = { ...roleOf(contact, projectId), ...patch }
  if (role.note !== undefined && !role.note.trim()) delete role.note
  return { ...contact, projectRoles: { ...contact.projectRoles, [projectId]: role }, updatedAt: Date.now() }
}

/** Remove every link to a deleted project/application. Returns the new list and the ids of the contacts changed. */
export function stripLinks(contacts: Contact[], kind: ItemKind, id: string): { contacts: Contact[]; changed: string[] } {
  const changed: string[] = []
  const next = contacts.map((c) => {
    const n = setLink(c, kind, id, false)
    if (n !== c) changed.push(c.id)
    return n
  })
  return { contacts: next, changed }
}

/** Every word must appear in at least one field (name, A-number, role, team, email, phone, notes, linked names). */
export function searchContacts(contacts: Contact[], query: string, linked: { projects: Named[]; applications: Named[] }): Contact[] {
  const terms = tokenize(query)
  if (!terms.length) return sortByName(contacts)
  const names = (items: Named[]) => new Map(items.map((i) => [i.id, i.name]))
  const projectNames = names(linked.projects)
  const appNames = names(linked.applications)
  return sortByName(
    contacts.filter((c) => {
      const hay = [
        c.name,
        c.aNumber,
        c.role,
        c.team,
        c.email,
        c.phone,
        c.notes,
        ...c.projectIds.map((id) => projectNames.get(id)),
        ...c.applicationIds.map((id) => appNames.get(id))
      ]
        .filter(Boolean)
        .join('\n')
        .toLowerCase()
      return terms.every((t) => hay.includes(t))
    })
  )
}

/** Every word must appear in the name, description or any of the `extra` strings for an item */
export function searchItems<T extends Named>(items: T[], query: string, extra?: (item: T) => (string | undefined)[]): T[] {
  const terms = tokenize(query)
  const hay = (i: T) => [i.name, i.description, ...(extra?.(i) ?? [])].filter(Boolean).join('\n').toLowerCase()
  const list = terms.length ? items.filter((i) => terms.every((t) => hay(i).includes(t))) : items
  return sortByName(list)
}

// ── Applications ↔ projects (links stored on the application) ──

export function applicationsForProject(apps: Application[], projectId: string): Application[] {
  return sortByName(apps.filter((a) => a.projectIds.includes(projectId)))
}

export function setAppProject(app: Application, projectId: string, on: boolean): Application {
  const has = app.projectIds.includes(projectId)
  if (has === on) return app
  return { ...app, projectIds: on ? [...app.projectIds, projectId] : app.projectIds.filter((x) => x !== projectId), updatedAt: Date.now() }
}

/** Remove a deleted project from every application. Returns the new list and the ids of the applications changed. */
export function stripAppProject(apps: Application[], projectId: string): { apps: Application[]; changed: string[] } {
  const changed: string[] = []
  const next = apps.map((a) => {
    const n = setAppProject(a, projectId, false)
    if (n !== a) changed.push(a.id)
    return n
  })
  return { apps: next, changed }
}

// ── Domains ──

export interface ProjectGroup {
  /** null = projects without a domain */
  domain: Domain | null
  projects: Project[]
}

/**
 * Projects grouped under their domains (A–Z), then the ones without a domain.
 * With a search query, only matching projects are kept, plus domains whose name or description matches.
 */
export function groupProjects(projects: Project[], domains: Domain[], query = ''): ProjectGroup[] {
  const terms = tokenize(query)
  const known = new Set(domains.map((i) => i.id))
  const matches = (text: string) => terms.every((t) => text.toLowerCase().includes(t))
  const groups: ProjectGroup[] = sortByName(domains).map((domain) => {
    const own = projects.filter((p) => p.domainId === domain.id)
    const initMatch = terms.length > 0 && matches(`${domain.name}\n${domain.description ?? ''}`)
    const shown = !terms.length || initMatch ? own : own.filter((p) => matches(`${p.name}\n${p.description ?? ''}\n${domain.name}`))
    return { domain, projects: sortByName(shown), keep: !terms.length || initMatch || shown.length > 0 }
  }).filter((g) => (g as ProjectGroup & { keep: boolean }).keep).map(({ domain, projects }) => ({ domain, projects }))
  const loose = projects.filter((p) => !p.domainId || !known.has(p.domainId))
  const looseShown = terms.length ? loose.filter((p) => matches(`${p.name}\n${p.description ?? ''}`)) : loose
  if (looseShown.length || !terms.length) groups.push({ domain: null, projects: sortByName(looseShown) })
  return groups
}

export function sortByName<T extends { name: string }>(list: T[]): T[] {
  return [...list].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true }))
}

/** Initials for an avatar: "Jane van Doe" → "JD" */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return '?'
  const first = parts[0][0]
  const last = parts.length > 1 ? parts[parts.length - 1][0] : ''
  return (first + last).toUpperCase()
}
