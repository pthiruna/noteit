import { create } from 'zustand'
import { findHeadingLine, resolveNote } from '@shared/links'
import type { NoteMeta, NotesChange } from '@shared/types'
import { confirmAction, promptText, toast, useApp } from './app'

export interface Jump {
  line: number
  /** Text to select on that line, if found */
  term?: string
}

interface NotesState {
  notes: NoteMeta[]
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
  create(): Promise<void>
  rename(id?: string): Promise<void>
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
    set({ notes: await window.api.listNotes() })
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

  create: async () => {
    const title = await promptText({ title: 'New note', placeholder: 'Note name', confirmLabel: 'Create' })
    if (!title?.trim()) return
    const meta = await window.api.createNote(title.trim())
    await get().refresh()
    await get().open(meta.id)
    requestAnimationFrame(() => document.dispatchEvent(new CustomEvent('noteit:focus-editor', { detail: { insertAtEnd: true } })))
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
    const { notes, currentId } = get()
    if (notes.length === 0) return
    const i = notes.findIndex((n) => n.id === currentId)
    const next = notes[Math.max(0, Math.min(notes.length - 1, i + delta))]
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
    let note = resolveNote(target, get().notes)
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
