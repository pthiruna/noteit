import type { Reminder, Repeat } from './reminders'
import type { SoundId, TimerKind, TimerState } from './pomodoro'
export type Tab = 'todos' | 'notes' | 'issues' | 'projects' | 'applications' | 'contacts' | 'tools'
export type PreviewMode = 'editor' | 'split' | 'preview'
export type ThemePref = 'system' | 'light' | 'dark'

export interface NoteMeta {
  /** File name, e.g. "Ideas.md" — unique within the notes folder */
  id: string
  title: string
  /** Folder path relative to the notes folder ('' for the top level) */
  folder: string
  mtime: number
  excerpt: string
}

export interface FolderResult {
  /** The folder's new path */
  folder: string
  /** [old id, new id] for every note that moved */
  moved: [string, string][]
  /** Notes whose [[links]] were rewritten */
  updatedIds: string[]
}

export interface SearchMatch {
  /** 1-based line number */
  line: number
  text: string
  /** [start, end) character ranges within `text` to highlight */
  ranges: [number, number][]
}

export interface SearchHit {
  id: string
  title: string
  titleRanges: [number, number][]
  matches: SearchMatch[]
  totalMatches: number
}

export interface NoteVersion {
  /** File stem, e.g. 20261220-140501 */
  stamp: string
  time: number
  size: number
}

export interface RenameResult {
  meta: NoteMeta
  /** Other notes whose [[links]] were rewritten to the new title */
  updatedIds: string[]
}

export type NotesChange = { type: 'changed' | 'added' | 'removed' | 'folders'; id: string }

export type Priority = 0 | 1 | 2 | 3 | 4

export interface Todo {
  id: string
  title: string
  notes?: string
  categoryId: string
  priority: Priority
  /** Local date, YYYY-MM-DD */
  due?: string
  createdAt: number
  completedAt?: number
  /** Project (and initiative in its plan) this todo belongs to */
  projectId?: string
  initiativeId?: string
  /** Contact the task is assigned to / waiting on (Followup) */
  contactId?: string
}

export interface Category {
  id: string
  name: string
  parentId?: string
  collapsed?: boolean
}

export interface TodoData {
  version: 1
  categories: Category[]
  todos: Todo[]
  /** Default lists already added once (so deleting one doesn't bring it back) */
  seeded?: string[]
}

export type SortKey = 'created' | 'due' | 'priority' | 'title' | 'list' | 'project' | 'assignee' | 'completed'
export interface SortSpec {
  key: SortKey
  dir: 'asc' | 'desc'
  /** Tie-breaker, in its natural direction */
  then?: SortKey
}

/** ── Projects, applications, contacts ── */
export interface BaseRecord {
  id: string
  createdAt: number
  updatedAt: number
}

export interface Project extends BaseRecord {
  name: string
  description?: string
  /** Local date, YYYY-MM-DD */
  releaseDate?: string
  domainId?: string
  /** The project's note, e.g. "Project Reference/Atlas.md" */
  referenceNoteId?: string
  plan?: Plan
}

export interface Application extends BaseRecord {
  name: string
  description?: string
  releaseDate?: string
  appId?: string
  /** Projects this application belongs to (links live here, not on the project) */
  projectIds: string[]
}

export interface Domain extends BaseRecord {
  name: string
  description?: string
}

export type Severity = 'critical' | 'high' | 'medium' | 'low'
export type IssueStatus = 'open' | 'in-progress' | 'resolved'

export interface IssueResolution {
  /** What fixed it (markdown) */
  summary: string
  resolvedAt: number
  resolvedById?: string
  /** Set when the issue was opened again after being resolved */
  reopenedAt?: number
}

/** An issue in the tracker. Its notes live in a markdown note in Notes › Issues (<name>_issue.md). */
export interface Issue extends BaseRecord {
  name: string
  /** ISS-1, ISS-2… */
  key: string
  description?: string
  severity: Severity
  status: IssueStatus
  /** Contact who raised it */
  raisedById?: string
  applicationId?: string
  projectId?: string
  /** An initiative in that project's plan */
  initiativeId?: string
  noteId?: string
  resolution?: IssueResolution
}

/** ── Project planning (Gantt) ── */
export type Resolution = 'weeks' | 'months' | 'quarters'

export type InitiativeColor = 'indigo' | 'blue' | 'teal' | 'green' | 'violet' | 'cyan' | 'slate' | 'lime'
export type MilestoneColor = 'amber' | 'red' | 'orange' | 'pink' | 'gold'
export type TagColor = 'gray' | 'red' | 'orange' | 'yellow' | 'green' | 'teal' | 'blue' | 'purple' | 'pink'

/** A tag for plan initiatives and tasks, shared by every project */
export interface Tag extends BaseRecord {
  name: string
  color: TagColor
}

/** A group of tasks inside a project's plan, drawn in its own colour */
export interface PlanInitiative {
  id: string
  name: string
  color: InitiativeColor
  /** Tags (shared across projects); its tasks inherit them */
  tagIds?: string[]
  /** One hyperlink (Jira epic, design doc…) */
  url?: string
  /** Its reference doc: "Initiatives/<Name>_initiative.md" */
  noteId?: string
}

export interface PlanTask {
  id: string
  name: string
  /** YYYY-MM-DD, both inclusive */
  start: string
  end: string
  initiativeId: string
  /** Its own tags (the initiative's are added on top) */
  tagIds?: string[]
  url?: string
}

export interface Milestone {
  id: string
  name: string
  date: string
  /** The task row the milestone sits on */
  taskId: string
  color?: MilestoneColor
}

export interface Plan {
  start: string
  end: string
  resolution: Resolution
  initiatives: PlanInitiative[]
  tasks: PlanTask[]
  milestones: Milestone[]
}

export interface Contact extends BaseRecord {
  name: string
  aNumber?: string
  role?: string
  team?: string
  email?: string
  phone?: string
  notes?: string
  projectIds: string[]
  applicationIds: string[]
  /** How the contact is involved in each linked project */
  projectRoles?: Record<string, ProjectRole>
}

export type TeamKind = 'core' | 'dependent'
export interface ProjectRole {
  team: TeamKind
  /** Free-form context, e.g. how the project depends on them */
  note?: string
}

export type RecordKind = 'contacts' | 'projects' | 'applications' | 'domains' | 'issues' | 'tags'
/** Kinds a contact can be linked to */
export type ItemKind = 'projects' | 'applications'
export type AnyRecord = Contact | Project | Application | Domain | Issue | Tag

export interface RecordFile<T> {
  version: 1
  items: T[]
}

export interface ReminderSettings {
  /** macOS system sound name, or 'none' */
  sound: string
  /** Keep ringing every few seconds (up to a minute) until dismissed */
  repeatSound: boolean
  snoozeMinutes: number
}

export interface PomodoroSettings {
  sound: SoundId
  /** 0–1 */
  volume: number
  /** Desktop notification when a timer ends */
  notify: boolean
  /** Show the floating timer when a timer starts */
  autoFloat: boolean
}

export type ProjectSection = 'summary' | 'planning'

export interface CalendarSettings {
  view: 'month' | 'agenda'
  sources: { todos: boolean; milestones: boolean; releases: boolean; reminders?: boolean }
  showDone: boolean
}

export interface WindowBounds {
  x?: number
  y?: number
  width: number
  height: number
}

export interface Settings {
  theme: ThemePref
  lastTab: Tab
  lastNoteId: string | null
  previewMode: PreviewMode
  /** Editor share of the split note layout (0.2–0.8) */
  splitRatio: number
  /** Left sidebar hidden (all tabs) */
  sidebarHidden: boolean
  /** Project reference notes have been renamed to Name_project.md (done once) */
  notesSuffixMigrated?: boolean
  vimMode: boolean
  showCompleted: boolean
  lastTodoView: string
  todoSort: Record<string, SortSpec>
  /** Sort for todo views that have none saved */
  defaultTodoSort: SortSpec
  /** jj leaves vim insert mode */
  jjEscape: boolean
  /** Profile link for a contact's name, e.g. https://people.example.com/u/{anumber} */
  contactLinkTemplate: string
  lastSelected: Partial<Record<RecordKind, string>>
  /** Note folders shown collapsed in the tree */
  noteFoldersCollapsed: string[]
  /** Link for an application's App id, e.g. https://apps.example.com/{appid} */
  appLinkTemplate: string
  /** Section a project opens at */
  projectSection: ProjectSection
  domainsCollapsed: string[]
  calendar: CalendarSettings
  /** Tool shown in the Tools tab */
  tool: 'calendar' | 'calculator' | 'vscode' | 'pomodoro' | 'reminders'
  pomodoro: PomodoroSettings
  reminders: ReminderSettings
  /** Calculator tape, oldest first */
  calcHistory: { expr: string; value: number }[]
  defaultResolution: Resolution
  window: WindowBounds
}

export interface Api {
  notesDir(): Promise<string>
  listNotes(): Promise<NoteMeta[]>
  readNote(id: string): Promise<string>
  writeNote(id: string, content: string): Promise<NoteMeta>
  writeNoteSync(id: string, content: string): void
  createNote(title: string, content?: string, folder?: string): Promise<NoteMeta>
  listFolders(): Promise<string[]>
  createFolder(rel: string): Promise<string>
  renameFolder(rel: string, name: string): Promise<FolderResult>
  moveFolder(rel: string, parent: string): Promise<FolderResult>
  trashFolder(rel: string): Promise<void>
  moveNote(id: string, folder: string): Promise<RenameResult>
  renameNote(id: string, title: string): Promise<RenameResult>
  trashNote(id: string): Promise<void>
  searchNotes(query: string): Promise<SearchHit[]>
  backlinks(id: string): Promise<NoteMeta[]>
  revealNote(id: string): Promise<void>
  openNoteWindow(id: string): Promise<void>
  showInMainWindow(id: string): Promise<void>
  onOpenInMain(cb: (id: string) => void): () => void
  vscodeStatus(): Promise<{ installed: boolean; folder: string }>
  openInVSCode(noteId?: string): Promise<{ ok: true } | { ok: false; reason: 'not-installed' | 'failed'; message?: string }>
  revealNotesFolder(): Promise<void>
  onNotesChanged(cb: (change: NotesChange) => void): () => void
  listVersions(id: string): Promise<NoteVersion[]>
  readVersion(id: string, stamp: string): Promise<string>
  snapshotNote(id: string, content?: string): Promise<boolean>
  saveAttachment(noteId: string, bytes: Uint8Array, ext: string): Promise<string>

  loadRecords<T extends AnyRecord>(kind: RecordKind): Promise<RecordFile<T>>
  saveRecords<T extends AnyRecord>(kind: RecordKind, data: RecordFile<T>): Promise<void>

  loadTodos(): Promise<TodoData>
  saveTodos(data: TodoData): Promise<void>

  getSettings(): Promise<Settings>
  saveSettings(patch: Partial<Settings>): Promise<Settings>
  setTheme(theme: ThemePref): Promise<void>
  openExternal(url: string): Promise<void>
  /** Ask where to save a text file (CSV export) and write it */
  saveTextFile(suggestedName: string, content: string): Promise<{ saved: boolean; path?: string }>
  revealFile(path: string): Promise<void>
  readClipboardText(): Promise<string>
  reminders: {
    list(): Promise<Reminder[]>
    add(r: { title: string; at: number; repeat: Repeat; note?: string; sound?: string }): Promise<Reminder>
    update(id: string, patch: Partial<Pick<Reminder, 'title' | 'note' | 'at' | 'repeat' | 'sound'>>): Promise<void>
    remove(id: string): Promise<void>
    done(id: string): Promise<void>
    snooze(id: string, minutes: number): Promise<void>
    test(id: string): Promise<void>
    alerting(): Promise<Reminder[]>
    playSound(name: string): Promise<void>
    onChanged(cb: (list: Reminder[]) => void): () => void
  }
  pomodoro: {
    get(): Promise<TimerState>
    start(ms: number, kind: TimerKind, label: string): Promise<TimerState>
    pause(): Promise<TimerState>
    resume(): Promise<TimerState>
    add(ms: number): Promise<TimerState>
    remove(): Promise<TimerState>
    showFloat(): Promise<void>
    hideFloat(): Promise<void>
    openTool(): Promise<void>
    onState(cb: (s: TimerState) => void): () => void
    onRing(cb: (sound: SoundId, volume: number) => void): () => void
    onOpenTool(cb: () => void): () => void
  }
}
