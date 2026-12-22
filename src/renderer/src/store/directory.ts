import { create } from 'zustand'
import { initiativeNoteTitle, initiativeTemplate, INITIATIVES_FOLDER, nextTagColor, normalizePlan, stripTag } from '@shared/gantt'
import { mergeIntoPlan, type ImportProject, type MergeCounts } from '@shared/csvImport'
import { localDate } from '@shared/todos'
import { KIND_LABELS, LINK_FIELD, setAppProject, setLink, setRole, stripAppProject, stripLinks } from '@shared/directory'
import { uid } from '@shared/todos'
import type { Application, Contact, Domain, Issue, Tag, TagColor, IssueResolution, IssueStatus, ItemKind, Plan, Project, ProjectRole, RecordKind, Severity } from '@shared/types'
import { issueNoteTitle, issueTemplate, markReopened, nextIssueKey, noteStem, projectNoteTitle, resolutionBlock, withResolution, withStatus } from '@shared/issues'
import { confirmAction, toast, useApp } from './app'
import { useNotes } from './notes'

/** Kinds that have their own tab */
export type TabKind = 'contacts' | 'projects' | 'applications' | 'issues'

export interface Editing {
  kind: RecordKind
  /** null while creating a new record */
  id: string | null
  /** Prefilled name for a new record (e.g. "Create project ‘X’" from a picker) */
  name?: string
  /** New project: the domain it starts in */
  domainId?: string
}

/** One end of a link: the record whose links are being edited, and what it's being linked to */
export interface PickerState {
  kind: RecordKind
  id: string
  target: RecordKind
}

interface Lists {
  contacts: Contact[]
  projects: Project[]
  applications: Application[]
  domains: Domain[]
  issues: Issue[]
  tags: Tag[]
}

interface DirectoryState extends Lists {
  selected: Record<TabKind, string | null>
  /** Domain shown in the Projects tab (instead of a project) */
  selectedDomain: string | null
  editing: Editing | null
  query: Record<TabKind, string>
  picker: PickerState | null
  /** "New contact" dialog opened from a project or application */
  newContact: NewContactState | null

  load(): Promise<void>
  select(kind: TabKind, id: string | null): void
  selectDomain(id: string | null): void
  setQuery(kind: TabKind, q: string): void
  startCreate(kind: RecordKind, opts?: { name?: string; domainId?: string }): void
  startEdit(kind: RecordKind, id: string): void
  cancelEdit(): void
  /** Insert or update a record; returns its id */
  save(kind: RecordKind, record: RecordInput): Promise<string>
  /** Create a bare project/application by name (used by pickers) */
  quickCreate(kind: ItemKind, name: string): Promise<string>
  remove(kind: RecordKind, id: string): Promise<void>
  /** Link a contact to a project/application */
  link(contactId: string, kind: ItemKind, itemId: string, on: boolean, role?: ProjectRole): void
  /** Core / dependent and the note for a contact in a project */
  setProjectRole(contactId: string, projectId: string, patch: Partial<ProjectRole>): void
  /** Create a contact already linked to a project/application (with its role for a project); returns its id */
  addContactTo(owner: { kind: ItemKind; id: string }, fields: Partial<Contact> & { name: string }, role?: ProjectRole): string
  openNewContact(state: NewContactState): void
  /** Link an application to a project */
  linkAppProject(appId: string, projectId: string, on: boolean): void
  moveProject(projectId: string, domainId: string | null): void
  savePlan(projectId: string, plan: Plan | undefined): void
  /** Make sure a project has its note in Project Reference; returns the note id */
  ensureReferenceNote(projectId: string): Promise<string | null>
  /** Make sure an initiative has its reference doc in Notes › Initiatives; returns the note id */
  ensureInitiativeNote(projectId: string, initiativeId: string): Promise<string | null>
  /** CSV import: the domain new projects go into (null = No domain) while the dialog is open */
  importTarget: { domainId: string | null } | null
  openImport(domainId: string | null): void
  /** Create / update projects from an import; returns what happened per project */
  importProjects(list: ImportProject[], domainId: string | null): Promise<ImportResult[]>
  /** A tag by name (an existing one, ignoring case, or a new one); returns its id */
  createTag(name: string, color?: TagColor): string
  updateTag(id: string, patch: Partial<Pick<Tag, 'name' | 'color'>>): void
  /** Delete a tag and take it off every plan (with Undo) */
  deleteTag(id: string): void
  /** Create a bare contact by name without leaving the current form; returns its id */
  quickCreateContact(name: string): string
  /** Create or update an issue (and its note); returns its id */
  saveIssue(input: IssueInput): Promise<string>
  /** Change status; resolving needs the resolution */
  setIssueStatus(id: string, status: IssueStatus, resolution?: IssueResolution): Promise<void>
  /** Make sure an issue has its note in Notes › Issues; returns the note id */
  ensureIssueNote(issueId: string): Promise<string | null>
  /** Ask for the resolution (dialog) before resolving */
  resolving: string | null
  startResolve(issueId: string | null): void
  /** Switch to a record's tab and select it */
  goTo(kind: RecordKind, id: string): void
}

/** Fields a form can send */
export type RecordInput = Partial<Omit<Contact, 'name'>> & Partial<Omit<Project, 'name'>> & Partial<Omit<Application, 'name'>> & { id?: string; name: string }

export interface NewContactState {
  owner: { kind: ItemKind; id: string }
  name?: string
  role?: ProjectRole
}

export interface ImportResult {
  name: string
  id: string
  created: boolean
  counts: MergeCounts
  notes: string[]
}

export interface IssueInput {
  id?: string
  name: string
  description?: string
  severity: Severity
  status?: IssueStatus
  raisedById?: string
  applicationId?: string
  projectId?: string
  initiativeId?: string
}

export const REFERENCE_FOLDER = 'Project Reference'
export const ISSUES_FOLDER = 'Issues'
export const ARCHIVE_FOLDER = 'Archive'

/**
 * Rename a record's note to a new title, keep its "# Name" heading in step, and follow it if it's open.
 * Returns the new note id (or the old one when the rename fails, e.g. the note was deleted).
 */
async function renameRecordNote(noteId: string, title: string, oldHeading: string, newHeading: string): Promise<string> {
  if (useNotes.getState().currentId === noteId) await useNotes.getState().save()
  try {
    if (noteStem(noteId) === title) return noteId
    const { meta } = await window.api.renameNote(noteId, title)
    const text = await window.api.readNote(meta.id)
    const first = text.split('\n', 1)[0]
    if (oldHeading !== newHeading && first.trim() === `# ${oldHeading}`) await window.api.writeNote(meta.id, `# ${newHeading}${text.slice(first.length)}`)
    await useNotes.getState().refresh()
    const ns = useNotes.getState()
    if (ns.currentId === noteId || ns.currentId === meta.id) {
      const content = await window.api.readNote(meta.id)
      useNotes.setState({ currentId: meta.id, content, savedContent: content, docVersion: ns.docVersion + 1 })
    }
    return meta.id
  } catch {
    return noteId
  }
}

function persist(kind: RecordKind, items: Lists[RecordKind]): void {
  window.api.saveRecords(kind, { version: 1, items }).catch((err: Error) => toast(`Could not save ${kind}: ${err.message}`))
}

const clean = (s?: string) => {
  const t = s?.trim()
  return t ? t : undefined
}

function referenceTemplate(p: Project): string {
  return `# ${p.name}

${p.description ? `${p.description}\n\n` : ''}## Overview

## Decisions

## Meeting notes

## Links
`
}

export const useDirectory = create<DirectoryState>((set, get) => {
  /** Replace a list in state and write it to disk */
  const put = <K extends RecordKind>(kind: K, items: Lists[K]) => {
    set({ [kind]: items } as unknown as Partial<DirectoryState>)
    persist(kind, items)
  }

  return {
    contacts: [],
    projects: [],
    applications: [],
    domains: [],
    issues: [],
    tags: [],
    resolving: null,
    importTarget: null,
    selected: { contacts: null, projects: null, applications: null, issues: null },
    selectedDomain: null,
    editing: null,
    query: { contacts: '', projects: '', applications: '', issues: '' },
    picker: null,
    newContact: null,

    load: async () => {
      const [c, p, a, i, iss, tg] = await Promise.all([
        window.api.loadRecords<Contact>('contacts'),
        window.api.loadRecords<Project>('projects'),
        window.api.loadRecords<Application>('applications'),
        window.api.loadRecords<Domain>('domains'),
        window.api.loadRecords<Issue>('issues'),
        window.api.loadRecords<Tag>('tags')
      ])
      const contacts = c.items.map((x) => ({ ...x, projectIds: x.projectIds ?? [], applicationIds: x.applicationIds ?? [] }))
      const applications = a.items.map((x) => ({ ...x, projectIds: x.projectIds ?? [] }))
      // Plans from before initiatives existed are discarded (saved once)
      let dropped = false
      const projects = p.items.map((x) => {
        if (!x.plan) return x
        const plan = normalizePlan(x.plan)
        if (plan === x.plan) return x
        dropped = true
        return { ...x, plan }
      })
      if (dropped) persist('projects', projects)
      const last = useApp.getState().settings?.lastSelected ?? {}
      const pick = (kind: TabKind, list: { id: string }[]) => (list.some((x) => x.id === last[kind]) ? last[kind]! : null)
      set({
        contacts,
        projects,
        applications,
        domains: i.items,
        issues: iss.items,
        tags: tg.items,
        selected: {
          contacts: pick('contacts', contacts),
          projects: pick('projects', projects),
          applications: pick('applications', applications),
          issues: pick('issues', iss.items)
        }
      })
    },

    select: (kind, id) => {
      if (kind === 'projects') set({ selectedDomain: null })
      if (get().selected[kind] === id) return
      set((s) => ({ selected: { ...s.selected, [kind]: id } }))
      const settings = useApp.getState().settings
      useApp.getState().updateSettings({ lastSelected: { ...settings?.lastSelected, [kind]: id ?? undefined } })
    },

    selectDomain: (id) => set({ selectedDomain: id, editing: null }),

    setQuery: (kind, q) => set((s) => ({ query: { ...s.query, [kind]: q } })),

    startCreate: (kind, opts) => set({ editing: { kind, id: null, name: opts?.name, domainId: opts?.domainId } }),
    startEdit: (kind, id) => set({ editing: { kind, id } }),
    cancelEdit: () => set({ editing: null }),

    save: async (kind, rec) => {
      const now = Date.now()
      const id = rec.id ?? uid()
      const name = rec.name.trim()
      const common = { id, updatedAt: now, name, description: clean(rec.description) }

      if (kind === 'contacts') {
        const prev = get().contacts.find((c) => c.id === id)
        const next: Contact = {
          ...common,
          createdAt: prev?.createdAt ?? now,
          aNumber: clean(rec.aNumber),
          role: clean(rec.role),
          team: clean(rec.team),
          email: clean(rec.email),
          phone: clean(rec.phone),
          notes: clean(rec.notes),
          projectIds: rec.projectIds ?? prev?.projectIds ?? [],
          applicationIds: rec.applicationIds ?? prev?.applicationIds ?? []
        }
        delete (next as Partial<Contact> & { description?: string }).description
        put('contacts', prev ? get().contacts.map((c) => (c.id === id ? next : c)) : [...get().contacts, next])
        set({ editing: null })
        get().select('contacts', id)
      } else if (kind === 'applications') {
        const prev = get().applications.find((x) => x.id === id)
        const next: Application = {
          ...common,
          createdAt: prev?.createdAt ?? now,
          releaseDate: clean(rec.releaseDate),
          appId: clean(rec.appId),
          projectIds: rec.projectIds ?? prev?.projectIds ?? []
        }
        put('applications', prev ? get().applications.map((x) => (x.id === id ? next : x)) : [...get().applications, next])
        set({ editing: null })
        get().select('applications', id)
      } else if (kind === 'domains') {
        const prev = get().domains.find((x) => x.id === id)
        const next: Domain = { ...common, createdAt: prev?.createdAt ?? now }
        put('domains', prev ? get().domains.map((x) => (x.id === id ? next : x)) : [...get().domains, next])
        set({ editing: null, selectedDomain: id })
      } else {
        const prev = get().projects.find((x) => x.id === id)
        const next: Project = {
          ...prev,
          ...common,
          createdAt: prev?.createdAt ?? now,
          releaseDate: clean(rec.releaseDate),
          domainId: rec.domainId !== undefined ? rec.domainId || undefined : prev?.domainId
        }
        put('projects', prev ? get().projects.map((x) => (x.id === id ? next : x)) : [...get().projects, next])
        set({ editing: null })
        get().select('projects', id)
        if (!prev) await get().ensureReferenceNote(id)
        else if (prev.name !== name && prev.referenceNoteId) {
          // Keep the reference note's name (Name_project.md) and heading in step with the project
          const noteId = await renameRecordNote(prev.referenceNoteId, projectNoteTitle(name), prev.name, name)
          if (noteId !== prev.referenceNoteId) put('projects', get().projects.map((x) => (x.id === id ? { ...x, referenceNoteId: noteId } : x)))
        }
      }
      return id
    },

    quickCreate: async (kind, name) => {
      const now = Date.now()
      const id = uid()
      if (kind === 'applications') put('applications', [...get().applications, { id, name: name.trim(), projectIds: [], createdAt: now, updatedAt: now }])
      else {
        put('projects', [...get().projects, { id, name: name.trim(), createdAt: now, updatedAt: now }])
        await get().ensureReferenceNote(id)
      }
      toast(`Created ${KIND_LABELS[kind].one} “${name.trim()}”`)
      return id
    },

    remove: async (kind, id) => {
      const list = get()[kind] as { id: string; name: string }[]
      const index = list.findIndex((x) => x.id === id)
      const rec = list[index]
      if (!rec) return

      const contactLinks = kind === 'projects' || kind === 'applications' ? get().contacts.filter((c) => c[LINK_FIELD[kind]].includes(id)).length : 0
      const appLinks = kind === 'projects' ? get().applications.filter((a) => a.projectIds.includes(id)).length : 0
      const initProjects = kind === 'domains' ? get().projects.filter((p) => p.domainId === id) : []
      const reference = kind === 'projects' ? (rec as Project).referenceNoteId : kind === 'issues' ? (rec as Issue).noteId : undefined
      const noteFolder = kind === 'issues' ? ISSUES_FOLDER : REFERENCE_FOLDER
      const noteField = kind === 'issues' ? 'noteId' : 'referenceNoteId'

      const parts: string[] = []
      if (contactLinks) parts.push(`${contactLinks} contact${contactLinks === 1 ? '' : 's'}`)
      if (appLinks) parts.push(`${appLinks} application${appLinks === 1 ? '' : 's'}`)
      let message = parts.length ? `It is linked to ${parts.join(' and ')}. Those links will be removed.` : ''
      if (initProjects.length) message = `Its ${initProjects.length} project${initProjects.length === 1 ? '' : 's'} will move to “No domain”.`
      const initDocs = kind === 'projects' ? ((rec as Project).plan?.initiatives ?? []).map((i) => i.noteId).filter((n): n is string => !!n && useNotes.getState().notes.some((x) => x.id === n)) : []
      if (reference) message += `${message ? ' ' : ''}Its ${kind === 'issues' ? 'issue' : 'reference'} note${initDocs.length ? ` and ${initDocs.length} initiative doc${initDocs.length === 1 ? '' : 's'}` : ''} move${initDocs.length ? '' : 's'} to the ${ARCHIVE_FOLDER} folder in Notes.`

      const ok = await confirmAction({
        title: `Delete ${KIND_LABELS[kind].one} “${kind === 'issues' ? `${(rec as Issue).key} ${rec.name}` : rec.name}”?`,
        message: message || undefined,
        confirmLabel: 'Delete',
        danger: true
      })
      if (!ok) return

      const before = { contacts: get().contacts, applications: get().applications }
      if ((kind === 'projects' || kind === 'applications') && contactLinks) put('contacts', stripLinks(get().contacts, kind, id).contacts)
      if (kind === 'projects' && appLinks) put('applications', stripAppProject(get().applications, id).apps)
      if (kind === 'domains' && initProjects.length) put('projects', get().projects.map((p) => (p.domainId === id ? { ...p, domainId: undefined } : p)))
      put(kind, list.filter((x) => x.id !== id) as Lists[typeof kind])

      // Initiative docs go to Archive too (and come back on Undo)
      const archivedDocs: [string, string][] = []
      for (const doc of initDocs) {
        try {
          archivedDocs.push([doc, (await window.api.moveNote(doc, ARCHIVE_FOLDER)).meta.id])
        } catch {
          /* leave it */
        }
      }
      // The reference note goes to Archive (kept, not deleted)
      let archivedNote: string | undefined
      if (reference && useNotes.getState().notes.some((n) => n.id === reference)) {
        try {
          const res = await window.api.moveNote(reference, ARCHIVE_FOLDER)
          archivedNote = res.meta.id
          await useNotes.getState().refresh()
          if (useNotes.getState().currentId === reference) useNotes.setState({ currentId: res.meta.id })
        } catch {
          /* leave the note where it is */
        }
      }

      if (kind === 'domains') {
        if (get().selectedDomain === id) set({ selectedDomain: null })
      } else if (kind !== 'projects' || get().selected.projects === id) {
        const tab = kind as TabKind
        if (get().selected[tab] === id) {
          const rest = get()[tab] as { id: string }[]
          get().select(tab, rest[Math.min(index, rest.length - 1)]?.id ?? null)
        }
      }
      if (get().editing?.id === id) set({ editing: null })

      toast(`Deleted “${rec.name}”`, {
        label: 'Undo',
        run: async () => {
          const cur = get()[kind] as { id: string }[]
          let restored = rec as Project
          if (archivedNote) {
            try {
              const res = await window.api.moveNote(archivedNote, noteFolder)
              restored = { ...(rec as Project), [noteField]: res.meta.id }
              await useNotes.getState().refresh()
            } catch {
              /* keep it in Archive */
            }
          }
          if (archivedDocs.length && restored.plan) {
            const back = new Map<string, string>()
            for (const [from, to] of archivedDocs) {
              try {
                back.set(from, (await window.api.moveNote(to, INITIATIVES_FOLDER)).meta.id)
              } catch {
                /* keep it in Archive */
              }
            }
            restored = { ...restored, plan: { ...restored.plan, initiatives: restored.plan.initiatives.map((i) => (i.noteId && back.has(i.noteId) ? { ...i, noteId: back.get(i.noteId) } : i)) } }
            await useNotes.getState().refresh()
          }
          put(kind, [...cur.slice(0, index), restored, ...cur.slice(index)] as Lists[typeof kind])
          if (kind === 'projects' || kind === 'applications') {
            const field = LINK_FIELD[kind]
            const had = new Map(before.contacts.map((c) => [c.id, c]))
            // Links come back with the role and note they had
            if (contactLinks) put('contacts', get().contacts.map((c) => (had.get(c.id)?.[field].includes(id) ? setLink(c, kind, id, true, had.get(c.id)?.projectRoles?.[id]) : c)))
          }
          if (kind === 'projects' && appLinks) {
            const had = new Map(before.applications.map((a) => [a.id, a]))
            put('applications', get().applications.map((a) => (had.get(a.id)?.projectIds.includes(id) ? setAppProject(a, id, true) : a)))
          }
          if (kind === 'domains' && initProjects.length) {
            const ids = new Set(initProjects.map((p) => p.id))
            put('projects', get().projects.map((p) => (ids.has(p.id) ? { ...p, domainId: id } : p)))
            set({ selectedDomain: id })
          } else get().select(kind as TabKind, id)
        }
      })
    },

    link: (contactId, kind, itemId, on, role) => {
      put('contacts', get().contacts.map((c) => (c.id === contactId ? setLink(c, kind, itemId, on, role) : c)))
    },

    addContactTo: (owner, fields, role) => {
      const now = Date.now()
      const clean2 = (v?: string) => (v?.trim() ? v.trim() : undefined)
      const contact: Contact = {
        id: uid(),
        createdAt: now,
        updatedAt: now,
        name: fields.name.trim(),
        aNumber: clean2(fields.aNumber),
        role: clean2(fields.role),
        team: clean2(fields.team),
        email: clean2(fields.email),
        phone: clean2(fields.phone),
        projectIds: owner.kind === 'projects' ? [owner.id] : [],
        applicationIds: owner.kind === 'applications' ? [owner.id] : [],
        ...(owner.kind === 'projects' && { projectRoles: { [owner.id]: role ?? { team: 'core' } } })
      }
      put('contacts', [...get().contacts, contact])
      const ownerName = (get()[owner.kind] as { id: string; name: string }[]).find((x) => x.id === owner.id)?.name ?? ''
      toast(`Added ${contact.name} to ${ownerName}`, {
        label: 'Undo',
        run: () => put('contacts', get().contacts.filter((c) => c.id !== contact.id))
      })
      return contact.id
    },

    openNewContact: (state) => {
      set({ newContact: state, picker: null })
      useApp.getState().setOverlay('new-contact')
    },

    setProjectRole: (contactId, projectId, patch) => {
      put('contacts', get().contacts.map((c) => (c.id === contactId ? setRole(c, projectId, patch) : c)))
    },

    linkAppProject: (appId, projectId, on) => {
      put('applications', get().applications.map((a) => (a.id === appId ? setAppProject(a, projectId, on) : a)))
    },

    moveProject: (projectId, domainId) => {
      const p = get().projects.find((x) => x.id === projectId)
      if (!p || (p.domainId ?? null) === domainId) return
      const before = p.domainId
      put('projects', get().projects.map((x) => (x.id === projectId ? { ...x, domainId: domainId ?? undefined, updatedAt: Date.now() } : x)))
      const target = domainId ? get().domains.find((i) => i.id === domainId)?.name : 'No domain'
      if (domainId) {
        const collapsed = useApp.getState().settings?.domainsCollapsed ?? []
        if (collapsed.includes(domainId)) useApp.getState().updateSettings({ domainsCollapsed: collapsed.filter((x) => x !== domainId) })
      }
      toast(`Moved “${p.name}” to ${target}`, {
        label: 'Undo',
        run: () => put('projects', get().projects.map((x) => (x.id === projectId ? { ...x, domainId: before } : x)))
      })
    },

    savePlan: (projectId, planIn) => {
      const prev = get().projects.find((x) => x.id === projectId)?.plan
      // A plan edited elsewhere (the Edit plan draft) may not know a doc made meanwhile: keep the link
      const plan =
        planIn && prev
          ? { ...planIn, initiatives: planIn.initiatives.map((i) => (i.noteId ? i : { ...i, noteId: prev.initiatives.find((p) => p.id === i.id)?.noteId })) }
          : planIn
      put('projects', get().projects.map((x) => (x.id === projectId ? { ...x, plan, updatedAt: Date.now() } : x)))
      // Initiative reference docs follow renames; a deleted initiative's doc goes to Archive
      const work = (prev?.initiatives ?? []).filter((i) => i.noteId)
      if (!work.length || !plan) return
      void (async () => {
        const patches = new Map<string, string>()
        for (const old of work) {
          const now = plan.initiatives.find((i) => i.id === old.id)
          const noteId = now?.noteId ?? old.noteId!
          if (!useNotes.getState().notes.some((n) => n.id === noteId)) continue
          if (!now) {
            try {
              await window.api.moveNote(noteId, ARCHIVE_FOLDER)
              toast(`“${old.name}” was removed: its reference doc moved to ${ARCHIVE_FOLDER}`)
            } catch {
              /* leave it */
            }
          } else if (now.name !== old.name) {
            const project = get().projects.find((x) => x.id === projectId)
            const taken = (t: string) => useNotes.getState().notes.some((n) => n.id === `${INITIATIVES_FOLDER}/${t}.md` && n.id !== noteId)
            const title = taken(initiativeNoteTitle(now.name)) ? initiativeNoteTitle(now.name, project?.name) : initiativeNoteTitle(now.name)
            const next = await renameRecordNote(noteId, title, old.name, now.name)
            if (next !== noteId) patches.set(now.id, next)
          }
        }
        await useNotes.getState().refresh()
        if (patches.size) {
          put('projects', get().projects.map((x) => (x.id === projectId && x.plan ? { ...x, plan: { ...x.plan, initiatives: x.plan.initiatives.map((i) => (patches.has(i.id) ? { ...i, noteId: patches.get(i.id) } : i)) } } : x)))
        }
      })()
    },

    ensureInitiativeNote: async (projectId, initiativeId) => {
      const project = get().projects.find((x) => x.id === projectId)
      const init = project?.plan?.initiatives.find((i) => i.id === initiativeId)
      if (!project?.plan || !init) return null
      const notes = useNotes.getState().notes
      if (init.noteId && notes.some((n) => n.id === init.noteId)) return init.noteId
      // The plain name first; if another initiative (often in another project) has it, add the project name
      const exists = (title: string) => notes.some((n) => n.id.toLowerCase() === `${INITIATIVES_FOLDER}/${title}.md`.toLowerCase())
      let title = initiativeNoteTitle(init.name)
      if (exists(title)) title = initiativeNoteTitle(init.name, project.name)
      for (let n = 2; exists(title); n++) title = initiativeNoteTitle(`${init.name} ${project.name} ${n}`)
      let id: string
      try {
        const refTitle = project.referenceNoteId ? noteStem(project.referenceNoteId) : undefined
        const content = initiativeTemplate(init, { name: project.name, noteTitle: refTitle }, project.plan.tasks.filter((t) => t.initiativeId === init.id))
        id = (await window.api.createNote(title, content, INITIATIVES_FOLDER)).id
        await useNotes.getState().refresh()
      } catch (err) {
        toast(`Could not create the initiative doc: ${(err as Error).message}`)
        return null
      }
      put('projects', get().projects.map((x) => (x.id === projectId && x.plan ? { ...x, plan: { ...x.plan, initiatives: x.plan.initiatives.map((i) => (i.id === initiativeId ? { ...i, noteId: id } : i)) } } : x)))
      return id
    },

    ensureReferenceNote: async (projectId) => {
      const p = get().projects.find((x) => x.id === projectId)
      if (!p) return null
      const notes = useNotes.getState().notes
      if (p.referenceNoteId && notes.some((n) => n.id === p.referenceNoteId)) return p.referenceNoteId
      // Reuse a note that already has the project's name in Project Reference
      const title = projectNoteTitle(p.name)
      const existing = notes.find((n) => n.folder === REFERENCE_FOLDER && n.title.toLowerCase() === title.toLowerCase())
      let id = existing?.id
      if (!id) {
        try {
          id = (await window.api.createNote(title, referenceTemplate(p), REFERENCE_FOLDER)).id
          await useNotes.getState().refresh()
        } catch (err) {
          toast(`Could not create the reference note: ${(err as Error).message}`)
          return null
        }
      }
      put('projects', get().projects.map((x) => (x.id === projectId ? { ...x, referenceNoteId: id } : x)))
      return id
    },

    openImport: (domainId) => {
      set({ importTarget: { domainId } })
      useApp.getState().setOverlay('import-csv')
    },

    importProjects: async (list, domainId) => {
      const before = get().projects
      const today = localDate()
      const resolution = useApp.getState().settings?.defaultResolution ?? 'months'
      const now = Date.now()
      let projects = [...before]
      const results: ImportResult[] = []
      for (const ip of list) {
        const existing = projects.find((p) => p.name.trim().toLowerCase() === ip.name.trim().toLowerCase())
        const { plan, counts, notes } = mergeIntoPlan(existing?.plan, ip, { today, resolution })
        if (existing) {
          projects = projects.map((p) => (p.id === existing.id ? { ...p, plan, updatedAt: now } : p))
          results.push({ name: existing.name, id: existing.id, created: false, counts, notes })
        } else {
          const id = uid()
          projects.push({ id, name: ip.name.trim(), domainId: domainId ?? undefined, plan, createdAt: now, updatedAt: now })
          results.push({ name: ip.name.trim(), id, created: true, counts, notes })
        }
      }
      put('projects', projects)
      // New projects get their reference note, like projects made by hand
      const notesMade: string[] = []
      for (const r of results.filter((x) => x.created)) {
        const noteId = await get().ensureReferenceNote(r.id)
        if (noteId) notesMade.push(noteId)
      }
      const made = results.filter((r) => r.created).length
      const updated = results.length - made
      toast(`Imported ${results.length} project${results.length === 1 ? '' : 's'} (${made} new, ${updated} updated)`, {
        label: 'Undo',
        run: async () => {
          put('projects', before)
          // The new projects' reference notes go to Archive, as when a project is deleted
          for (const n of notesMade) {
            try {
              await window.api.moveNote(n, ARCHIVE_FOLDER)
            } catch {
              /* already gone */
            }
          }
          await useNotes.getState().refresh()
        }
      })
      return results
    },

    createTag: (name, color) => {
      const n = name.trim().replace(/^#/, '')
      const existing = get().tags.find((t) => t.name.toLowerCase() === n.toLowerCase())
      if (existing) return existing.id
      const now = Date.now()
      const tag: Tag = { id: uid(), name: n, color: color ?? nextTagColor(get().tags), createdAt: now, updatedAt: now }
      put('tags', [...get().tags, tag])
      return tag.id
    },

    updateTag: (id, patch) => {
      const name = patch.name?.trim()
      if (patch.name !== undefined && !name) return
      if (name && get().tags.some((t) => t.id !== id && t.name.toLowerCase() === name.toLowerCase())) {
        toast(`There's already a tag “${name}”`)
        return
      }
      put('tags', get().tags.map((t) => (t.id === id ? { ...t, ...patch, ...(name && { name }), updatedAt: Date.now() } : t)))
    },

    deleteTag: (id) => {
      const tag = get().tags.find((t) => t.id === id)
      if (!tag) return
      const beforeProjects = get().projects
      const beforeTags = get().tags
      const projects = beforeProjects.map((p) => (p.plan ? { ...p, plan: stripTag(p.plan, id) } : p))
      const used = projects.filter((p, i) => p.plan !== beforeProjects[i].plan).length
      put('tags', beforeTags.filter((t) => t.id !== id))
      if (used) put('projects', projects)
      toast(`Deleted tag “${tag.name}”${used ? ` (removed from ${used} project${used === 1 ? '' : 's'})` : ''}`, {
        label: 'Undo',
        run: () => {
          put('tags', beforeTags)
          if (used) put('projects', get().projects.map((p) => beforeProjects.find((b) => b.id === p.id && p.plan && b.plan) ?? p))
        }
      })
    },

    quickCreateContact: (name) => {
      const now = Date.now()
      const contact: Contact = { id: uid(), name: name.trim(), projectIds: [], applicationIds: [], createdAt: now, updatedAt: now }
      put('contacts', [...get().contacts, contact])
      toast(`Created contact “${contact.name}”`)
      return contact.id
    },

    saveIssue: async (input) => {
      const now = Date.now()
      const prev = input.id ? get().issues.find((x) => x.id === input.id) : undefined
      const id = prev?.id ?? uid()
      const name = input.name.trim()
      const next: Issue = {
        ...prev,
        id,
        key: prev?.key ?? nextIssueKey(get().issues),
        name,
        description: clean(input.description),
        severity: input.severity,
        status: input.status ?? prev?.status ?? 'open',
        raisedById: input.raisedById || undefined,
        applicationId: input.applicationId || undefined,
        projectId: input.projectId || undefined,
        initiativeId: (input.projectId && input.initiativeId) || undefined,
        createdAt: prev?.createdAt ?? now,
        updatedAt: now
      }
      put('issues', prev ? get().issues.map((x) => (x.id === id ? next : x)) : [next, ...get().issues])
      set({ editing: null })
      get().select('issues', id)
      if (!prev) await get().ensureIssueNote(id)
      else if (prev.name !== name && prev.noteId) {
        const noteId = await renameRecordNote(prev.noteId, issueNoteTitle(name), prev.name, name)
        if (noteId !== prev.noteId) put('issues', get().issues.map((x) => (x.id === id ? { ...x, noteId } : x)))
      }
      return id
    },

    setIssueStatus: async (id, status, resolution) => {
      const prev = get().issues.find((x) => x.id === id)
      if (!prev || (prev.status === status && !resolution)) return
      if (status === 'resolved' && !resolution) return get().startResolve(id)
      const now = Date.now()
      const next: Issue = {
        ...prev,
        status,
        updatedAt: now,
        resolution: status === 'resolved' ? resolution : prev.resolution && prev.status === 'resolved' ? { ...prev.resolution, reopenedAt: now } : prev.resolution
      }
      put('issues', get().issues.map((x) => (x.id === id ? next : x)))
      // The note records the resolution (or that it was reopened)
      const noteId = prev.noteId && useNotes.getState().notes.some((n) => n.id === prev.noteId) ? prev.noteId : await get().ensureIssueNote(id)
      if (noteId) {
        try {
          const ns = useNotes.getState()
          if (ns.currentId === noteId) await ns.save()
          const text = await window.api.readNote(noteId)
          const by = resolution?.resolvedById ? get().contacts.find((c) => c.id === resolution.resolvedById)?.name : undefined
          let updated = withStatus(text, status)
          if (status === 'resolved') updated = withResolution(updated, resolutionBlock(resolution!, by))
          else if (prev.status === 'resolved') updated = markReopened(updated, now)
          if (updated !== text) {
            await window.api.writeNote(noteId, updated)
            if (useNotes.getState().currentId === noteId) useNotes.setState((s) => ({ content: updated, savedContent: updated, docVersion: s.docVersion + 1 }))
            await useNotes.getState().refresh()
          }
        } catch (err) {
          toast(`Could not update the issue note: ${(err as Error).message}`)
        }
      }
      toast(`${prev.key} is now ${status === 'in-progress' ? 'in progress' : status}`)
    },

    ensureIssueNote: async (issueId) => {
      const issue = get().issues.find((x) => x.id === issueId)
      if (!issue) return null
      const notes = useNotes.getState().notes
      if (issue.noteId && notes.some((n) => n.id === issue.noteId)) return issue.noteId
      const title = issueNoteTitle(issue.name)
      let id = notes.find((n) => n.folder === ISSUES_FOLDER && n.title.toLowerCase() === title.toLowerCase())?.id
      if (!id) {
        const s = get()
        const project = s.projects.find((p) => p.id === issue.projectId)
        const content = issueTemplate(issue, {
          raisedBy: s.contacts.find((c) => c.id === issue.raisedById)?.name,
          application: s.applications.find((a) => a.id === issue.applicationId)?.name,
          project: project?.name,
          initiative: project?.plan?.initiatives.find((i) => i.id === issue.initiativeId)?.name
        })
        try {
          id = (await window.api.createNote(title, content, ISSUES_FOLDER)).id
          await useNotes.getState().refresh()
        } catch (err) {
          toast(`Could not create the issue note: ${(err as Error).message}`)
          return null
        }
      }
      put('issues', get().issues.map((x) => (x.id === issueId ? { ...x, noteId: id } : x)))
      return id
    },

    startResolve: (issueId) => {
      set({ resolving: issueId })
      useApp.getState().setOverlay(issueId ? 'resolve-issue' : null)
    },

    goTo: (kind, id) => {
      set({ editing: null })
      if (kind === 'domains') {
        useApp.getState().setTab('projects')
        set({ selectedDomain: id })
        return
      }
      get().select(kind as TabKind, id)
      useApp.getState().setTab(kind as TabKind)
      requestAnimationFrame(() => document.getElementById(`${kind}-list`)?.focus())
    }
  }
})

/** Projects created before reference notes existed get one (after notes and records have loaded) */
export async function ensureAllReferenceNotes(): Promise<void> {
  await migrateProjectNoteNames()
  const { projects, ensureReferenceNote } = useDirectory.getState()
  // Only projects that never had one: a note deleted on purpose isn't recreated behind the user's back
  for (const p of projects) if (!p.referenceNoteId) await ensureReferenceNote(p.id)
}

/**
 * Once: project reference notes made before the naming change ("Atlas.md") become "Atlas_project.md".
 * [[links]] to them are rewritten by the rename.
 */
async function migrateProjectNoteNames(): Promise<void> {
  const app = useApp.getState()
  if (app.settings?.notesSuffixMigrated) return
  let renamed = 0
  for (const p of useDirectory.getState().projects) {
    const notes = useNotes.getState().notes
    const noteId =
      (p.referenceNoteId && notes.some((n) => n.id === p.referenceNoteId) ? p.referenceNoteId : undefined) ??
      notes.find((n) => n.folder === REFERENCE_FOLDER && n.title.toLowerCase() === p.name.toLowerCase())?.id
    if (!noteId || noteStem(noteId).endsWith('_project')) continue
    const next = await renameRecordNote(noteId, projectNoteTitle(p.name), p.name, p.name)
    if (next !== noteId) {
      renamed++
      const projects = useDirectory.getState().projects.map((x) => (x.id === p.id ? { ...x, referenceNoteId: next } : x))
      useDirectory.setState({ projects })
      persist('projects', projects)
    }
  }
  app.updateSettings({ notesSuffixMigrated: true })
  if (renamed) toast(`Renamed ${renamed} project reference note${renamed === 1 ? '' : 's'} to “Name_project”`)
}
