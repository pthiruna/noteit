import { Columns2, Eye, FolderOpen, History, PenLine, Plus, Search, TextSearch, Trash2 } from 'lucide-react'
import { useMemo, useRef } from 'react'
import type { PreviewMode } from '@shared/types'
import { relativeTime } from '../lib/dates'
import { editorBridge } from '../lib/editorBridge'
import { useApp } from '../store/app'
import { useNotes } from '../store/notes'
import { Editor } from './Editor'
import { NoteList } from './NoteList'
import { Preview, scrollPreviewToLine } from './Preview'

const MODES: { mode: PreviewMode; icon: typeof Eye; label: string }[] = [
  { mode: 'editor', icon: PenLine, label: 'Editor' },
  { mode: 'split', icon: Columns2, label: 'Split' },
  { mode: 'preview', icon: Eye, label: 'Preview' }
]

function StatusBar() {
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
            <div className={`note-body mode-${mode}`}>
              <div className="pane editor-pane" onMouseDown={(e) => e.target === e.currentTarget && editorBridge.focus()}>
                <Editor onScrollLine={mode === 'split' ? (line) => scrollPreviewToLine(previewRef.current, line) : undefined} />
              </div>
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
