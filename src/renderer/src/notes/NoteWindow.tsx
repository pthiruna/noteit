import { History, PanelTop } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { relativeTime } from '../lib/dates'
import { editorBridge } from '../lib/editorBridge'
import { useApp } from '../store/app'
import { useNotes } from '../store/notes'
import { Editor } from './Editor'
import { MODES, StatusBar } from './NotesView'
import { Preview, scrollPreviewToLine } from './Preview'
import { SplitDivider } from './SplitDivider'
import { clampSplit } from '@shared/layout'

/**
 * A window showing a single note (opened with ⌘⇧O): editor, preview and status bar, no sidebar.
 * Several can be open side by side; ⌃⌘F makes one full screen.
 */
export function NoteWindow() {
  const currentId = useNotes((s) => s.currentId)
  const note = useNotes((s) => s.notes.find((n) => n.id === s.currentId))
  const content = useNotes((s) => s.content)
  const mode = useApp((s) => s.settings?.previewMode ?? 'split')
  const split = useApp((s) => clampSplit(s.settings?.splitRatio))
  /** While dragging the divider (saved on release) */
  const [liveSplit, setLiveSplit] = useState<number | null>(null)
  const previewRef = useRef<HTMLDivElement>(null)

  // The window title follows the note (Mission Control, Window menu)
  useEffect(() => {
    document.title = note ? note.title : 'noteit'
  }, [note?.title])

  if (!currentId) {
    return (
      <div className="note-window empty-state">
        <h3>This note is no longer available</h3>
        <p>It may have been renamed, moved or deleted. Press ⌘P to open another note, or ⌘W to close this window.</p>
      </div>
    )
  }

  const setMode = (previewMode: typeof mode) => {
    useApp.getState().updateSettings({ previewMode })
    if (previewMode !== 'preview') requestAnimationFrame(() => editorBridge.focus())
  }

  return (
    <div className="note-window">
      <div className="note-window-bar">
        <span className="note-window-title">
          {note?.folder && <span className="note-path">{note.folder.split('/').join(' › ')} ›</span>}
          <span className="note-title static">{note?.title ?? currentId.replace(/\.md$/, '')}</span>
          {note && <span className="note-meta">Edited {relativeTime(note.mtime)}</span>}
        </span>
        <span className="grow" />
        <div className="segmented" title="Layout (⌘E cycles, ⌘⌥1/2/3)">
          {MODES.map(({ mode: m, icon: Icon, label }) => (
            <button key={m} className={mode === m ? 'active' : ''} title={label} onClick={() => setMode(m)}>
              <Icon size={14} />
            </button>
          ))}
        </div>
        <button className="icon-btn" title="Version history (⌘⇧H)" onClick={() => useApp.getState().toggleOverlay('history')}>
          <History size={15} />
        </button>
        <button className="icon-btn" title="Show in the main window" onClick={() => window.api.showInMainWindow(currentId)}>
          <PanelTop size={15} />
        </button>
      </div>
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
    </div>
  )
}
