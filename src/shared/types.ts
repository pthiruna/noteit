export type Tab = 'todos' | 'notes'
export type PreviewMode = 'editor' | 'split' | 'preview'
export type ThemePref = 'system' | 'light' | 'dark'

export interface NoteMeta {
  /** File name, e.g. "Ideas.md" — unique within the notes folder */
  id: string
  title: string
  mtime: number
  excerpt: string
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

export type NotesChange = { type: 'changed' | 'added' | 'removed'; id: string }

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
}

export type SortKey = 'created' | 'due' | 'priority' | 'title'
export interface SortSpec {
  key: SortKey
  dir: 'asc' | 'desc'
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
  vimMode: boolean
  showCompleted: boolean
  lastTodoView: string
  todoSort: Record<string, SortSpec>
  window: WindowBounds
}

export interface Api {
  notesDir(): Promise<string>
  listNotes(): Promise<NoteMeta[]>
  readNote(id: string): Promise<string>
  writeNote(id: string, content: string): Promise<NoteMeta>
  writeNoteSync(id: string, content: string): void
  createNote(title: string, content?: string): Promise<NoteMeta>
  renameNote(id: string, title: string): Promise<RenameResult>
  trashNote(id: string): Promise<void>
  searchNotes(query: string): Promise<SearchHit[]>
  revealNote(id: string): Promise<void>
  onNotesChanged(cb: (change: NotesChange) => void): () => void
  listVersions(id: string): Promise<NoteVersion[]>
  readVersion(id: string, stamp: string): Promise<string>
  snapshotNote(id: string, content?: string): Promise<boolean>
  saveAttachment(noteId: string, bytes: Uint8Array, ext: string): Promise<string>

  loadTodos(): Promise<TodoData>
  saveTodos(data: TodoData): Promise<void>

  getSettings(): Promise<Settings>
  saveSettings(patch: Partial<Settings>): Promise<Settings>
  setTheme(theme: ThemePref): Promise<void>
  openExternal(url: string): Promise<void>
}
