import { create } from 'zustand'
import { findHeadingLine, resolveNote } from '@shared/links'
import { baseName, buildTree, parentOf } from '@shared/noteTree'
import type { FolderResult, NoteMeta, NotesChange } from '@shared/types'
import { confirmAction, promptText, toast, useApp } from './app'

export interface Jump {
  line: number
  /** Text to select on that line, if found */
  term?: string
}

interface NotesState {
  notes: NoteMeta[]
  /** Every notes folder, as relative paths */
  folders: string[]
  /** A folder row selected in the tree (null when a note is selected) */
  selectedFolder: string | null
  currentId: string | null
  content: string
  savedContent: string
  /** Bumped whenever content is replaced from outside the editor (open, external edit). */
  docVersion: number
  jump: Jump | null
  history: string[]
  historyIndex: number
  vimMode: string
  cursor: { line: number; col: number }

  refresh(): Promise<void>
  open(id: string, opts?: { jump?: Jump; fromHistory?: boolean }): Promise<void>
  setContent(text: string): void
  save(): Promise<void>
  /** New note in `folder` (default: the selected folder, or the open note's folder) */
  create(folder?: string): Promise<void>
  rename(id?: string): Promise<void>
  selectFolder(path: string | null): void
  toggleFolder(path: string, collapsed?: boolean): void
  createFolder(parent?: string): Promise<void>
  renameFolder(path: string): Promise<void>
  removeFolder(path: string): Promise<void>
  moveNote(id: string, folder: string): Promise<void>
  moveFolder(path: string, parent: string): Promise<void>
  /** Folder new notes go into right now */
  targetFolder(): string
  remove(id?: string): Promise<void>
  step(delta: 1 | -1): void
  back(): void
  forward(): void
  handleExternal(change: NotesChange): Promise<void>
  /** Follow a [[link]]: open the note (at the heading), or create it if it doesn't exist */
  openLink(target: string, heading?: string): Promise<void>
  /** Replace the open note's text with an older version (the current text is snapshotted first) */
  restore(content: string, label: string): Promise<void>
}

let saveTimer: ReturnType<typeof setTimeout> | undefined
const AUTOSAVE_MS = 500

export const useNotes = create<NotesState>((set, get) => ({
  notes: [],
  folders: [],
  selectedFolder: null,
  currentId: null,
  content: '',
  savedContent: '',
  docVersion: 0,
  jump: null,
  history: [],
  historyIndex: -1,
  vimMode: 'normal',
  cursor: { line: 1, col: 1 },

  refresh: async () => {
    const [notes, folders] = await Promise.all([window.api.listNotes(), window.api.listFolders()])
    set({ notes, folders })
  },

  open: async (id, opts = {}) => {
    const s = get()
    if (s.currentId === id) {
      if (opts.jump) set({ jump: opts.jump, docVersion: s.docVersion + 1 })
      return
    }
    await get().save()
    // Leaving a note: keep a version of it in the history
    if (s.currentId) void window.api.snapshotNote(s.currentId).catch(() => {})
    let content: string
    try {
      content = await window.api.readNote(id)
    } catch {
      toast('That note no longer exists')
      await get().refresh()
      return
    }
    let { history, historyIndex } = get()
    if (!opts.fromHistory) {
      history = [...history.slice(0, historyIndex + 1), id].slice(-100)
      historyIndex = history.length - 1
    }
    set({
      selectedFolder: null,
      currentId: id,
      content,
      savedContent: content,
      docVersion: get().docVersion + 1,
      jump: opts.jump ?? null,
      history,
      historyIndex,
      cursor: { line: 1, col: 1 }
    })
    useApp.getState().updateSettings({ lastNoteId: id })
  },

  setContent: (text) => {
    set({ content: text })
    clearTimeout(saveTimer)
    saveTimer = setTimeout(() => get().save(), AUTOSAVE_MS)
  },

  save: async () => {
    clearTimeout(saveTimer)
    const { currentId, content, savedContent } = get()
    if (!currentId || content === savedContent) return
    try {
      const meta = await window.api.writeNote(currentId, content)
      set((s) => ({
        savedContent: s.currentId === currentId ? content : s.savedContent,
        notes: [meta, ...s.notes.filter((n) => n.id !== meta.id)]
      }))
    } catch (err) {
      toast(`Could not save: ${(err as Error).message}`)
    }
  },

  create: async (folder) => {
    const where = folder ?? get().targetFolder()
    const title = await promptText({
      title: where ? `New note in ${where}` : 'New note',
      placeholder: 'Note name',
      confirmLabel: 'Create'
    })
    if (!title?.trim()) return
    const meta = await window.api.createNote(title.trim(), undefined, where)
    await get().refresh()
    await get().open(meta.id)
    requestAnimationFrame(() => document.dispatchEvent(new CustomEvent('noteit:focus-editor', { detail: { insertAtEnd: true } })))
  },

  targetFolder: () => {
    const { selectedFolder, currentId } = get()
    if (selectedFolder !== null) return selectedFolder
    return currentId ? parentOf(currentId) : ''
  },

  selectFolder: (path) => set({ selectedFolder: path }),

  toggleFolder: (path, collapsed) => {
    const app = useApp.getState()
    const cur = new Set(app.settings?.noteFoldersCollapsed ?? [])
    const close = collapsed ?? !cur.has(path)
    if (close) cur.add(path)
    else cur.delete(path)
    app.updateSettings({ noteFoldersCollapsed: [...cur] })
  },

  createFolder: async (parent) => {
    const where = parent ?? get().targetFolder()
    const name = await promptText({ title: where ? `New folder in ${where}` : 'New folder', placeholder: 'Folder name', confirmLabel: 'Create' })
    if (!name?.trim()) return
    try {
      const rel = await window.api.createFolder(where ? `${where}/${name.trim()}` : name.trim())
      if (where) get().toggleFolder(where, false)
      await get().refresh()
      set({ selectedFolder: rel })
    } catch (err) {
      toast(`Could not create the folder: ${(err as Error).message}`)
    }
  },

  renameFolder: async (path) => {
    const name = await promptText({ title: 'Rename folder', placeholder: 'Folder name', initial: baseName(path), confirmLabel: 'Rename' })
    if (!name?.trim() || name.trim() === baseName(path)) return
    await get().save()
    try {
      applyFolderResult(await window.api.renameFolder(path, name.trim()), path)
    } catch (err) {
      toast(`Could not rename the folder: ${(err as Error).message}`)
    }
  },

  removeFolder: async (path) => {
    const count = get().notes.filter((n) => n.folder === path || n.folder.startsWith(`${path}/`)).length
    const ok = await confirmAction({
      title: `Delete folder “${baseName(path)}”?`,
      message: count ? `It holds ${count} note${count === 1 ? '' : 's'}. The folder and everything in it will be moved to the Trash.` : 'The empty folder will be moved to the Trash.',
      confirmLabel: 'Delete',
      danger: true
    })
    if (!ok) return
    await get().save()
    try {
      await window.api.trashFolder(path)
    } catch (err) {
      toast(`Could not delete the folder: ${(err as Error).message}`)
      return
    }
    const inside = (id: string | null) => !!id && id.startsWith(`${path}/`)
    if (inside(get().currentId)) set({ currentId: null, content: '', savedContent: '' })
    set((s) => ({ selectedFolder: null, history: s.history.filter((h) => !inside(h)), historyIndex: -1 }))
    await get().refresh()
    toast(`Moved “${baseName(path)}” to the Trash`)
  },

  moveNote: async (id, folder) => {
    if (parentOf(id) === folder) return
    if (id === get().currentId) await get().save()
    try {
      const { meta, updatedIds } = await window.api.moveNote(id, folder)
      set((s) => ({
        currentId: s.currentId === id ? meta.id : s.currentId,
        history: s.history.map((h) => (h === id ? meta.id : h))
      }))
      if (get().currentId === meta.id) useApp.getState().updateSettings({ lastNoteId: meta.id })
      if (folder) get().toggleFolder(folder, false)
      await get().refresh()
      await reloadIfChanged(updatedIds)
      toast(`Moved “${meta.title}” to ${folder || 'Notes'}`, {
        label: 'Undo',
        run: () => void get().moveNote(meta.id, parentOf(id))
      })
    } catch (err) {
      toast(`Could not move the note: ${(err as Error).message}`)
    }
  },

  moveFolder: async (path, parent) => {
    await get().save()
    try {
      const res = await window.api.moveFolder(path, parent)
      applyFolderResult(res, path)
      if (parent) get().toggleFolder(parent, false)
      toast(`Moved “${baseName(path)}” to ${parent || 'Notes'}`, {
        label: 'Undo',
        run: () => void get().moveFolder(res.folder, parentOf(path))
      })
    } catch (err) {
      toast(`Could not move the folder: ${(err as Error).message}`)
    }
  },

  rename: async (id = get().currentId ?? undefined) => {
    if (!id) return
    const note = get().notes.find((n) => n.id === id)
    const title = await promptText({
      title: 'Rename note',
      placeholder: 'Note name',
      initial: note?.title ?? id.replace(/\.md$/, ''),
      confirmLabel: 'Rename'
    })
    if (!title?.trim() || title.trim() === note?.title) return
    if (id === get().currentId) await get().save()
    try {
      const { meta, updatedIds } = await window.api.renameNote(id, title.trim())
      set((s) => ({
        currentId: s.currentId === id ? meta.id : s.currentId,
        history: s.history.map((h) => (h === id ? meta.id : h)),
        notes: s.notes.map((n) => (n.id === id ? meta : n))
      }))
      if (get().currentId === meta.id) useApp.getState().updateSettings({ lastNoteId: meta.id })
      await get().refresh()
      // The open note may have had its own links rewritten
      const cur = get().currentId
      if (cur && updatedIds.includes(cur)) {
        const content = await window.api.readNote(cur)
        if (content !== get().content) set({ content, savedContent: content, docVersion: get().docVersion + 1 })
      }
      const others = updatedIds.filter((u) => u !== meta.id).length
      if (others > 0) toast(`Renamed · updated links in ${others} note${others === 1 ? '' : 's'}`)
    } catch (err) {
      toast(`Could not rename: ${(err as Error).message}`)
    }
  },

  remove: async (id = get().currentId ?? undefined) => {
    if (!id) return
    const note = get().notes.find((n) => n.id === id)
    const ok = await confirmAction({
      title: `Delete “${note?.title ?? id}”?`,
      message: 'The file will be moved to the Trash.',
      confirmLabel: 'Delete',
      danger: true
    })
    if (!ok) return
    if (id === get().currentId) await get().save()
    const content = id === get().currentId ? get().content : await window.api.readNote(id).catch(() => '')
    const idx = get().notes.findIndex((n) => n.id === id)
    await window.api.trashNote(id)
    const notes = get().notes.filter((n) => n.id !== id)
    set((s) => ({ notes, history: s.history.filter((h) => h !== id), historyIndex: Math.min(s.historyIndex, s.history.length - 2) }))
    if (get().currentId === id) {
      set({ currentId: null, content: '', savedContent: '' })
      const next = notes[Math.min(idx, notes.length - 1)]
      if (next) await get().open(next.id)
    }
    toast(`Deleted “${note?.title ?? id}”`, {
      label: 'Undo',
      run: async () => {
        const meta = await window.api.createNote(note?.title ?? id.replace(/\.md$/, ''), content)
        await get().refresh()
        await get().open(meta.id)
      }
    })
  },

  step: (delta) => {
    const order = visibleNotes()
    if (order.length === 0) return
    const i = order.findIndex((n) => n.id === get().currentId)
    const next = order[Math.max(0, Math.min(order.length - 1, i + delta))]
    if (next) get().open(next.id)
  },

  back: () => {
    const { history, historyIndex } = get()
    if (historyIndex <= 0) return
    set({ historyIndex: historyIndex - 1 })
    get().open(history[historyIndex - 1], { fromHistory: true })
  },

  forward: () => {
    const { history, historyIndex } = get()
    if (historyIndex >= history.length - 1) return
    set({ historyIndex: historyIndex + 1 })
    get().open(history[historyIndex + 1], { fromHistory: true })
  },

  handleExternal: async (change) => {
    await get().refresh()
    if (change.type === 'folders') return
    const s = get()
    if (change.id !== s.currentId) return
    if (change.type === 'removed') {
      set({ currentId: null, content: '', savedContent: '' })
      toast('The open note was removed outside noteit')
      const first = get().notes[0]
      if (first) await get().open(first.id)
      return
    }
    const dirty = s.content !== s.savedContent
    if (dirty) {
      toast('Note changed on disk — keeping your unsaved edits')
      return
    }
    const content = await window.api.readNote(change.id)
    if (content !== get().content) set({ content, savedContent: content, docVersion: get().docVersion + 1 })
  },

  openLink: async (target, heading) => {
    if (!target) return
    let note = resolveNote(target, get().notes, get().currentId ? parentOf(get().currentId!) : '')
    if (!note) {
      const meta = await window.api.createNote(target)
      await get().refresh()
      note = meta
      toast(`Created “${meta.title}”`)
    }
    let jump: Jump | undefined
    if (heading) {
      const text = note.id === get().currentId ? get().content : await window.api.readNote(note.id).catch(() => '')
      const line = findHeadingLine(text, heading)
      if (line) jump = { line }
    }
    await get().open(note.id, { jump })
  },

  restore: async (content, label) => {
    const id = get().currentId
    if (!id) return
    await get().save()
    await window.api.snapshotNote(id, get().content)
    set({ content, docVersion: get().docVersion + 1 })
    await get().save()
    toast(`Restored the version from ${label}`)
  }
}))

export const isDirty = () => {
  const s = useNotes.getState()
  return s.content !== s.savedContent
}

/** Synchronously persist unsaved edits (used when the window closes). */
export function flushNotesSync(): void {
  const s = useNotes.getState()
  if (s.currentId && s.content !== s.savedContent) window.api.writeNoteSync(s.currentId, s.content)
}

/** Notes in the order the tree shows them (collapsed folders skipped) */
export function visibleNotes(): NoteMeta[] {
  const { notes, folders } = useNotes.getState()
  const collapsed = useApp.getState().settings?.noteFoldersCollapsed ?? []
  return buildTree(notes, folders, collapsed).flatMap((r) => (r.kind === 'note' ? [r.note] : []))
}

/** Reload the open note if a rename/move rewrote links inside it */
async function reloadIfChanged(updatedIds: string[]): Promise<void> {
  const s = useNotes.getState()
  if (!s.currentId || !updatedIds.includes(s.currentId)) return
  const content = await window.api.readNote(s.currentId)
  if (content !== s.content) useNotes.setState({ content, savedContent: content, docVersion: s.docVersion + 1 })
}

/** After a folder was renamed or moved: follow the open note, history and selection to their new paths */
function applyFolderResult(res: FolderResult, oldPath: string): void {
  const map = new Map(res.moved)
  const s = useNotes.getState()
  const cur = s.currentId && map.get(s.currentId)
  useNotes.setState({
    currentId: cur || s.currentId,
    history: s.history.map((h) => map.get(h) ?? h),
    selectedFolder: s.selectedFolder === oldPath ? res.folder : s.selectedFolder
  })
  if (cur) useApp.getState().updateSettings({ lastNoteId: cur })
  // Collapsed state follows the folder
  const app = useApp.getState()
  const collapsed = (app.settings?.noteFoldersCollapsed ?? []).map((f) =>
    f === oldPath || f.startsWith(`${oldPath}/`) ? res.folder + f.slice(oldPath.length) : f
  )
  app.updateSettings({ noteFoldersCollapsed: collapsed })
  void s.refresh().then(() => reloadIfChanged(res.updatedIds))
}
