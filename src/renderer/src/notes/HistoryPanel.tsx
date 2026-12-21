import { diffLines, type Change } from 'diff'
import { differenceInCalendarDays, format } from 'date-fns'
import { History, RotateCcw, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { NoteVersion } from '@shared/types'
import { Kbd, Modal } from '../components/ui'
import { editorBridge } from '../lib/editorBridge'
import { renderMarkdown } from '../lib/markdown'
import { useApp } from '../store/app'
import { useNotes } from '../store/notes'

function whenLabel(ms: number): string {
  const d = new Date(ms)
  const days = differenceInCalendarDays(new Date(), d)
  const time = format(d, 'h:mm a')
  if (days === 0) return `Today ${format(d, 'h:mm:ss a')}`
  if (days === 1) return `Yesterday ${time}`
  if (days < 7) return `${format(d, 'EEEE')} ${time}`
  return format(d, 'MMM d, yyyy · h:mm a')
}

const sizeLabel = (n: number) => (n < 1024 ? `${n} B` : `${(n / 1024).toFixed(1)} KB`)

/** Unchanged runs longer than this are folded to a few lines of context */
const CONTEXT = 3

function DiffView({ changes }: { changes: Change[] }) {
  const rows: React.ReactNode[] = []
  changes.forEach((c, i) => {
    const lines = c.value.replace(/\n$/, '').split('\n')
    const kind = c.added ? 'add' : c.removed ? 'del' : 'same'
    if (kind === 'same' && lines.length > CONTEXT * 2 + 1) {
      const head = i === 0 ? [] : lines.slice(0, CONTEXT)
      const tail = i === changes.length - 1 ? [] : lines.slice(-CONTEXT)
      const hidden = lines.length - head.length - tail.length
      head.forEach((l, j) => rows.push(<div key={`${i}h${j}`} className="diff-line same">{l || ' '}</div>))
      rows.push(<div key={`${i}gap`} className="diff-gap">⋯ {hidden} unchanged line{hidden === 1 ? '' : 's'}</div>)
      tail.forEach((l, j) => rows.push(<div key={`${i}t${j}`} className="diff-line same">{l || ' '}</div>))
    } else {
      lines.forEach((l, j) => (
        rows.push(
          <div key={`${i}-${j}`} className={`diff-line ${kind}`}>
            <span className="diff-sign">{kind === 'add' ? '+' : kind === 'del' ? '−' : ' '}</span>
            {l || ' '}
          </div>
        )
      ))
    }
  })
  return <div className="diff">{rows}</div>
}

export function HistoryPanel() {
  const currentId = useNotes((s) => s.currentId)
  const current = useNotes((s) => s.content)
  const [versions, setVersions] = useState<NoteVersion[] | null>(null)
  const [index, setIndex] = useState(0)
  const [text, setText] = useState<string | null>(null)
  const [view, setView] = useState<'diff' | 'rendered'>('diff')
  const listRef = useRef<HTMLDivElement>(null)

  const close = () => {
    useApp.getState().setOverlay(null)
    requestAnimationFrame(() => editorBridge.focus())
  }

  useEffect(() => {
    if (!currentId) return
    // Save first so the list includes everything up to now
    void useNotes
      .getState()
      .save()
      .then(() => window.api.listVersions(currentId))
      .then(setVersions)
  }, [currentId])

  const selected = versions?.[index]
  useEffect(() => {
    if (!currentId || !selected) return
    let live = true
    setText(null)
    window.api.readVersion(currentId, selected.stamp).then((t) => live && setText(t))
    return () => {
      live = false
    }
  }, [currentId, selected?.stamp])

  const changes = useMemo(() => (text === null ? [] : diffLines(text, current)), [text, current])
  const stats = useMemo(() => {
    let add = 0
    let del = 0
    for (const c of changes) {
      if (c.added) add += c.count ?? 0
      if (c.removed) del += c.count ?? 0
    }
    return { add, del }
  }, [changes])
  const same = text !== null && text === current

  const restore = async () => {
    if (text === null || !selected || same) return
    await useNotes.getState().restore(text, whenLabel(selected.time))
    close()
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!versions?.length) {
        if (e.key === 'Escape') close()
        return
      }
      const move = (d: number) => {
        e.preventDefault()
        setIndex((i) => Math.max(0, Math.min(versions.length - 1, i + d)))
      }
      if (e.key === 'Escape') close()
      else if (e.key === 'j' || e.key === 'ArrowDown') move(1)
      else if (e.key === 'k' || e.key === 'ArrowUp') move(-1)
      else if (e.key === 'Tab') {
        e.preventDefault()
        setView((v) => (v === 'diff' ? 'rendered' : 'diff'))
      } else if (e.key === 'Enter') {
        e.preventDefault()
        void restore()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  })

  useEffect(() => {
    listRef.current?.querySelector('.active')?.scrollIntoView({ block: 'nearest' })
  }, [index])

  return (
    <Modal onClose={close} className="history">
      <div className="history-header">
        <History size={16} />
        <h2>Version history</h2>
        <span className="grow" />
        <div className="segmented">
          <button className={view === 'diff' ? 'active' : ''} onClick={() => setView('diff')}>
            Changes
          </button>
          <button className={view === 'rendered' ? 'active' : ''} onClick={() => setView('rendered')}>
            Rendered
          </button>
        </div>
        <button className="icon-btn" onClick={close} title="Close (Esc)">
          <X size={16} />
        </button>
      </div>

      {versions && versions.length === 0 ? (
        <div className="history-empty">
          <History size={30} strokeWidth={1.4} />
          <p>No earlier versions yet.</p>
          <span>A version is kept every few minutes while you edit, and whenever you switch to another note.</span>
        </div>
      ) : (
        <div className="history-body">
          <div className="history-list" ref={listRef}>
            {versions?.map((v, i) => (
              <button key={v.stamp} className={`history-item ${i === index ? 'active' : ''}`} onClick={() => setIndex(i)} onDoubleClick={restore}>
                <span>{whenLabel(v.time)}</span>
                <span className="history-size">{sizeLabel(v.size)}</span>
              </button>
            ))}
          </div>
          <div className="history-preview">
            {text === null ? null : view === 'rendered' ? (
              <article className="markdown-body" dangerouslySetInnerHTML={{ __html: renderMarkdown(text) }} />
            ) : same ? (
              <div className="history-same">This version is the same as the current note.</div>
            ) : (
              <DiffView changes={changes} />
            )}
          </div>
        </div>
      )}

      <div className="history-foot">
        {text !== null && !same && view === 'diff' && (
          <span className="history-stats">
            Since this version: <span className="add">+{stats.add}</span> <span className="del">−{stats.del}</span> lines
          </span>
        )}
        <span className="history-keys">
          <Kbd keys={['j', '/', 'k']} /> choose · <Kbd keys={['Tab']} /> view · <Kbd keys={['↩']} /> restore
        </span>
        <span className="grow" />
        <button className="btn primary" disabled={text === null || same} onClick={restore}>
          <RotateCcw size={13} /> Restore this version
        </button>
      </div>
    </Modal>
  )
}
