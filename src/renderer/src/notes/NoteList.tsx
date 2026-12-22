import { ChevronRight, FileText, Folder, FolderOpen, FolderPlus, Pencil, Plus, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { buildTree, canMoveFolder, parentOf, type TreeRow } from '@shared/noteTree'
import type { NoteMeta } from '@shared/types'
import { relativeTime } from '../lib/dates'
import { editorBridge } from '../lib/editorBridge'
import { useApp } from '../store/app'
import { useNotes } from '../store/notes'
import { openNoteInWindow } from './openWindow'

export const NOTE_DRAG = 'application/x-noteit-note'
export const FOLDER_DRAG = 'application/x-noteit-notefolder'

type Row = TreeRow<NoteMeta>
const rowKey = (r: Row) => (r.kind === 'folder' ? `f:${r.path}` : `n:${r.note.id}`)

/** Whether a drag can be dropped into `target` ('' = top level) */
function canDrop(types: readonly string[], dragged: { kind: 'note' | 'folder'; id: string } | null, target: string): boolean {
  if (!dragged) return false
  if (dragged.kind === 'note') return types.includes(NOTE_DRAG) && parentOf(dragged.id) !== target
  return types.includes(FOLDER_DRAG) && canMoveFolder(dragged.id, target)
}

export function NoteList() {
  const notes = useNotes((s) => s.notes)
  const folders = useNotes((s) => s.folders)
  const currentId = useNotes((s) => s.currentId)
  const selectedFolder = useNotes((s) => s.selectedFolder)
  const collapsed = useApp((s) => s.settings?.noteFoldersCollapsed)
  const ref = useRef<HTMLDivElement>(null)
  const [dragged, setDragged] = useState<{ kind: 'note' | 'folder'; id: string } | null>(null)
  const [dropTarget, setDropTarget] = useState<string | null>(null)
  const expandTimer = useRef<{ path: string; t: ReturnType<typeof setTimeout> } | null>(null)

  const rows = useMemo(() => buildTree(notes, folders, collapsed ?? []), [notes, folders, collapsed])
  const activeKey = selectedFolder !== null ? `f:${selectedFolder}` : currentId ? `n:${currentId}` : null
  const store = useNotes.getState()

  useEffect(() => {
    ref.current?.querySelector('.tree-row.active')?.scrollIntoView({ block: 'nearest' })
  }, [activeKey])

  // Opening a note inside a collapsed folder (search, link, quick open) reveals it
  useEffect(() => {
    if (!currentId) return
    const folder = parentOf(currentId)
    const closed = (collapsed ?? []).filter((f) => folder === f || folder.startsWith(`${f}/`))
    for (const f of closed) store.toggleFolder(f, false)
  }, [currentId])

  const activate = (r: Row) => {
    if (r.kind === 'folder') store.selectFolder(r.path)
    else void store.open(r.note.id)
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || (e.altKey && e.key !== 'Enter')) return
    const i = rows.findIndex((r) => rowKey(r) === activeKey)
    const cur = rows[i]
    const go = (j: number) => rows[j] && activate(rows[j])
    switch (e.key) {
      case 'j':
      case 'ArrowDown':
        go(Math.min(rows.length - 1, i + 1))
        break
      case 'k':
      case 'ArrowUp':
        go(Math.max(0, i - 1))
        break
      case 'g':
        go(0)
        break
      case 'G':
        go(rows.length - 1)
        break
      case 'h':
      case 'ArrowLeft':
        // Collapse a folder, or jump to the parent folder
        if (cur?.kind === 'folder' && !cur.collapsed) store.toggleFolder(cur.path, true)
        else {
          const parent = cur?.kind === 'folder' ? parentOf(cur.path) : cur ? cur.note.folder : ''
          if (parent) store.selectFolder(parent)
        }
        break
      case 'l':
      case 'ArrowRight':
      case 'Enter':
        // ⌥↩ opens the note in its own window
        if (e.key === 'Enter' && cur?.kind === 'note' && e.altKey) {
          void openNoteInWindow(cur.note.id)
          break
        }
        if (cur?.kind === 'folder') store.toggleFolder(cur.path, e.key === 'Enter' ? undefined : false)
        else if (cur) editorBridge.focus()
        break
      case ' ':
        if (cur?.kind === 'folder') store.toggleFolder(cur.path)
        break
      case 'a':
        void store.createFolder()
        break
      case 'n':
        void store.create()
        break
      case 'F2':
        if (cur?.kind === 'folder') void store.renameFolder(cur.path)
        else if (cur) void store.rename(cur.note.id)
        break
      case 'Backspace':
      case 'Delete':
        if (cur?.kind === 'folder') void store.removeFolder(cur.path)
        else if (cur) void store.remove(cur.note.id)
        break
      default:
        return
    }
    e.preventDefault()
  }

  // ── Drag and drop ──
  const endDrag = () => {
    setDragged(null)
    setDropTarget(null)
    if (expandTimer.current) clearTimeout(expandTimer.current.t)
    expandTimer.current = null
  }
  const dropOn = (target: string) => {
    if (!dragged) return
    if (dragged.kind === 'note') void store.moveNote(dragged.id, target)
    else void store.moveFolder(dragged.id, target)
    endDrag()
  }
  const dragOverFolder = (e: React.DragEvent, path: string, isCollapsed: boolean) => {
    if (!canDrop(e.dataTransfer.types, dragged, path)) return
    e.preventDefault()
    e.stopPropagation()
    e.dataTransfer.dropEffect = 'move'
    if (dropTarget !== path) setDropTarget(path)
    // Hovering over a collapsed folder opens it after a moment
    if (isCollapsed && expandTimer.current?.path !== path) {
      if (expandTimer.current) clearTimeout(expandTimer.current.t)
      expandTimer.current = { path, t: setTimeout(() => store.toggleFolder(path, false), 600) }
    }
  }

  return (
    <div
      id="note-list"
      className={`note-list tree ${dropTarget === '' ? 'drop-root' : ''}`}
      ref={ref}
      tabIndex={0}
      onKeyDown={onKeyDown}
      onDragOver={(e) => {
        // Empty space in the list = the top level
        if (!canDrop(e.dataTransfer.types, dragged, '')) return
        e.preventDefault()
        if (dropTarget !== '') setDropTarget('')
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setDropTarget(null)
      }}
      onDrop={(e) => {
        e.preventDefault()
        // Rows handle their own drops; anything reaching the list itself goes to the top level
        if (canDrop(e.dataTransfer.types, dragged, '')) dropOn('')
        else endDrag()
      }}
    >
      {rows.length === 0 && <div className="list-empty">No notes yet. Press ⌘N to create one.</div>}
      {rows.map((r) => {
        const key = rowKey(r)
        const pad = { paddingLeft: 8 + r.depth * 14 }
        if (r.kind === 'folder') {
          return (
            <div
              key={key}
              role="button"
              tabIndex={-1}
              className={`tree-row folder ${key === activeKey ? 'active' : ''} ${dropTarget === r.path ? 'drop-into' : ''} ${dragged?.id === r.path ? 'dragging' : ''}`}
              style={pad}
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData(FOLDER_DRAG, r.path)
                e.dataTransfer.effectAllowed = 'move'
                setDragged({ kind: 'folder', id: r.path })
              }}
              onDragEnd={endDrag}
              onDragOver={(e) => dragOverFolder(e, r.path, r.collapsed)}
              onDrop={(e) => {
                e.preventDefault()
                e.stopPropagation()
                dropOn(r.path)
              }}
              onClick={() => store.selectFolder(r.path)}
              onDoubleClick={() => store.toggleFolder(r.path)}
            >
              <span
                className={`chevron ${r.collapsed ? '' : 'open'}`}
                onClick={(e) => {
                  e.stopPropagation()
                  store.toggleFolder(r.path)
                }}
              >
                <ChevronRight size={12} />
              </span>
              {r.collapsed ? <Folder size={14} className="tree-icon" /> : <FolderOpen size={14} className="tree-icon" />}
              <span className="tree-name">{r.name}</span>
              <span className="tree-actions">
                <button className="icon-btn tiny" title="New note here" onClick={(e) => (e.stopPropagation(), store.create(r.path))}>
                  <Plus size={12} />
                </button>
                <button className="icon-btn tiny" title="New folder here (a)" onClick={(e) => (e.stopPropagation(), store.createFolder(r.path))}>
                  <FolderPlus size={12} />
                </button>
                <button className="icon-btn tiny" title="Rename (F2)" onClick={(e) => (e.stopPropagation(), store.renameFolder(r.path))}>
                  <Pencil size={11} />
                </button>
                <button className="icon-btn tiny danger-hover" title="Delete folder (⌫)" onClick={(e) => (e.stopPropagation(), store.removeFolder(r.path))}>
                  <Trash2 size={11} />
                </button>
              </span>
              <span className="tree-count">{r.count}</span>
            </div>
          )
        }
        const n = r.note
        return (
          <button
            key={key}
            tabIndex={-1}
            className={`tree-row note ${key === activeKey ? 'active' : ''} ${dragged?.id === n.id ? 'dragging' : ''}`}
            style={{ paddingLeft: pad.paddingLeft + 20 }}
            draggable
            onDragStart={(e) => {
              e.dataTransfer.setData(NOTE_DRAG, n.id)
              e.dataTransfer.effectAllowed = 'move'
              setDragged({ kind: 'note', id: n.id })
            }}
            onDragEnd={endDrag}
            onClick={() => store.open(n.id)}
            onDoubleClick={(e) => (e.altKey ? void openNoteInWindow(n.id) : editorBridge.focus())}
          >
            <FileText size={14} className="tree-icon" />
            <span className="tree-text">
              <span className="note-item-title">{n.title}</span>
              <span className="note-item-meta">
                <span className="note-item-date">{relativeTime(n.mtime)}</span>
                <span className="note-item-excerpt">{n.excerpt || 'No additional text'}</span>
              </span>
            </span>
          </button>
        )
      })}
    </div>
  )
}
