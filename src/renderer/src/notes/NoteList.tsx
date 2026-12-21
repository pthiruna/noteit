import { useEffect, useRef } from 'react'
import { editorBridge } from '../lib/editorBridge'
import { relativeTime } from '../lib/dates'
import { useNotes } from '../store/notes'

export function NoteList() {
  const notes = useNotes((s) => s.notes)
  const currentId = useNotes((s) => s.currentId)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    ref.current?.querySelector('.note-item.active')?.scrollIntoView({ block: 'nearest' })
  }, [currentId])

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return
    const { step, remove, open } = useNotes.getState()
    switch (e.key) {
      case 'j':
      case 'ArrowDown':
        step(1)
        break
      case 'k':
      case 'ArrowUp':
        step(-1)
        break
      case 'g':
        if (notes[0]) open(notes[0].id)
        break
      case 'G':
        if (notes.length) open(notes[notes.length - 1].id)
        break
      case 'Enter':
      case 'l':
        editorBridge.focus()
        break
      case 'Backspace':
      case 'Delete':
        remove()
        break
      default:
        return
    }
    e.preventDefault()
  }

  return (
    <div id="note-list" className="note-list" ref={ref} tabIndex={0} onKeyDown={onKeyDown}>
      {notes.length === 0 && <div className="list-empty">No notes yet. Press ⌘N to create one.</div>}
      {notes.map((n) => (
        <button
          key={n.id}
          tabIndex={-1}
          className={`note-item ${n.id === currentId ? 'active' : ''}`}
          onClick={() => useNotes.getState().open(n.id)}
          onDoubleClick={() => editorBridge.focus()}
        >
          <div className="note-item-title">{n.title}</div>
          <div className="note-item-meta">
            <span className="note-item-date">{relativeTime(n.mtime)}</span>
            <span className="note-item-excerpt">{n.excerpt || 'No additional text'}</span>
          </div>
        </button>
      ))}
    </div>
  )
}
