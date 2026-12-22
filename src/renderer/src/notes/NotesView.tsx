import { AppWindow, Columns2, Eye, Link2, FolderOpen, FolderPlus, History, PenLine, Plus, Search, TextSearch, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { NoteMeta, PreviewMode } from '@shared/types'
import { relativeTime } from '../lib/dates'
import { editorBridge } from '../lib/editorBridge'
import { useApp } from '../store/app'
import { useNotes } from '../store/notes'
import { openNoteInWindow } from './openWindow'
import { Editor } from './Editor'
import { NoteList } from './NoteList'
import { Preview, scrollPreviewToLine } from './Preview'
import { SplitDivider } from './SplitDivider'
import { clampSplit } from '@shared/layout'

export const MODES: { mode: PreviewMode; icon: typeof Eye; label: string }[] = [
  { mode: 'editor', icon: PenLine, label: 'Editor' },
  { mode: 'split', icon: Columns2, label: 'Split' },
  { mode: 'preview', icon: Eye, label: 'Preview' }
]

export function StatusBar() {
  const content = useNotes((s) => s.content)
  const saved = useNotes((s) => s.content === s.savedContent)
  const vimMode = useNotes((s) => s.vimMode)
  const cursor = useNotes((s) => s.cursor)
  const words = useMemo(() => (content.match(/\S+/g) ?? []).length, [content])
  const modeName = vimMode.split(' ')[0]

  return (
    <footer className="statusbar">
      {vimMode !== 'off' && <span className={`vim-pill vim-${modeName}`}>{vimMode.toUpperCase()}</span>}
      <span className={`save-state ${saved ? 'saved' : 'dirty'}`}>
        <span className="dot" />
        {saved ? 'Saved' : 'Editing…'}
      </span>
      <span className="grow" />
      <span>{words.toLocaleString()} words</span>
      <span>{content.length.toLocaleString()} chars</span>
      <span>
        Ln {cursor.line}, Col {cursor.col}
      </span>
    </footer>
  )
}

export function NotesView() {
  const notes = useNotes((s) => s.notes)
  const currentId = useNotes((s) => s.currentId)
  const content = useNotes((s) => s.content)
  const mode = useApp((s) => s.settings?.previewMode ?? 'split')
  const split = useApp((s) => clampSplit(s.settings?.splitRatio))
  /** While dragging the divider (saved on release) */
  const [liveSplit, setLiveSplit] = useState<number | null>(null)
  const previewRef = useRef<HTMLDivElement>(null)
  const current = notes.find((n) => n.id === currentId)
  const { create, rename, remove } = useNotes.getState()
  const { toggleOverlay, updateSettings } = useApp.getState()

  return (
    <div className="view">
      <aside className="sidebar">
        <div className="sidebar-header">
          <h2>Notes</h2>
          <span className="count">{notes.length}</span>
          <span className="grow" />
          <button className="icon-btn" title="Search all notes (⌘⇧F)" onClick={() => toggleOverlay('search')}>
            <TextSearch size={15} />
          </button>
          <button className="icon-btn" title="New folder (a in the list)" onClick={() => useNotes.getState().createFolder()}>
            <FolderPlus size={15} />
          </button>
          <button className="icon-btn" title="New note (⌘N)" onClick={() => create()}>
            <Plus size={16} />
          </button>
        </div>
        <button className="search-trigger" onClick={() => toggleOverlay('quickopen')}>
          <Search size={14} />
          <span>Find a note…</span>
          <kbd>⌘P</kbd>
        </button>
        <NoteList />
      </aside>

      <main className="main">
        {currentId ? (
          <>
            <div className="note-header">
              {current?.folder && <span className="note-path">{current.folder.split('/').join(' › ')} ›</span>}
              <button className="note-title" title="Rename (F2)" onClick={() => rename()}>
                {current?.title ?? currentId.replace(/\.md$/, '')}
              </button>
              {current && <span className="note-meta">Edited {relativeTime(current.mtime)}</span>}
              <span className="grow" />
              <div className="segmented" title="Cycle layout (⌘E)">
                {MODES.map(({ mode: m, icon: Icon, label }) => (
                  <button key={m} className={mode === m ? 'active' : ''} title={label} onClick={() => updateSettings({ previewMode: m })}>
                    <Icon size={14} />
                  </button>
                ))}
              </div>
              <button className="icon-btn" id="open-note-window" title="Open in a new window (⌘⇧O)" onClick={() => openNoteInWindow(currentId)}>
                <AppWindow size={15} />
              </button>
              <button className="icon-btn" title="Version history (⌘⇧H)" onClick={() => toggleOverlay('history')}>
                <History size={15} />
              </button>
              <button className="icon-btn" title="Reveal in Finder" onClick={() => window.api.revealNote(currentId)}>
                <FolderOpen size={15} />
              </button>
              <button className="icon-btn danger-hover" title="Delete note (⌘⌫)" onClick={() => remove()}>
                <Trash2 size={15} />
              </button>
            </div>
            <LinkedFrom noteId={currentId} />
            <div className={`note-body mode-${mode}`} style={{ ['--split' as string]: liveSplit ?? split }}>
              <div className="pane editor-pane" onMouseDown={(e) => e.target === e.currentTarget && editorBridge.focus()}>
                <Editor onScrollLine={mode === 'split' ? (line) => scrollPreviewToLine(previewRef.current, line) : undefined} />
              </div>
              {mode === 'split' && <SplitDivider onLive={setLiveSplit} />}
              {mode !== 'editor' && (
                <div className="pane preview-pane">
                  <Preview content={content} containerRef={previewRef} />
                </div>
              )}
            </div>
            <StatusBar />
          </>
        ) : (
          <div className="empty-state">
            <PenLine size={36} strokeWidth={1.4} />
            <h3>No note selected</h3>
            <p>Pick a note from the list, or create a new one.</p>
            <div className="empty-actions">
              <button className="btn primary" onClick={() => create()}>
                New note <kbd>⌘N</kbd>
              </button>
              <button className="btn" onClick={() => toggleOverlay('quickopen')}>
                Open… <kbd>⌘P</kbd>
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  )
}

/** Notes that link here with [[…]], as chips that open them */
function LinkedFrom({ noteId }: { noteId: string }) {
  const notes = useNotes((s) => s.notes)
  const [links, setLinks] = useState<NoteMeta[]>([])
  // Recompute when the open note changes or any note is saved (the list's mtimes move)
  const stamp = useMemo(() => notes.reduce((m, n) => Math.max(m, n.mtime), 0) + notes.length, [notes])
  useEffect(() => {
    let live = true
    const t = setTimeout(() => window.api.backlinks(noteId).then((l) => live && setLinks(l)), 150)
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [noteId, stamp])
  if (!links.length) return null
  return (
    <div className="linked-from" id="linked-from">
      <Link2 size={12} />
      <span className="linked-from-label">Linked from</span>
      {links.map((n) => (
        <button key={n.id} className="linked-chip" title={n.id.replace(/\.md$/, '')} onClick={() => useNotes.getState().open(n.id)}>
          {n.title}
          {n.folder && <span className="linked-chip-folder">{n.folder}</span>}
        </button>
      ))}
    </div>
  )
}

