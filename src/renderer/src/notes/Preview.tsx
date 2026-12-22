import { memo, useDeferredValue, useEffect, useMemo, useRef, type RefObject } from 'react'
import { resolveNote } from '@shared/links'
import { parentOf } from '@shared/noteTree'
import { renderMarkdown } from '../lib/markdown'
import { renderMermaid } from '../lib/mermaid'
import { useNotes } from '../store/notes'

/** Scroll the preview so the block that starts at or before `line` is at the top. */
export function scrollPreviewToLine(container: HTMLElement | null, line: number) {
  if (!container) return
  if (line <= 1) {
    container.scrollTop = 0
    return
  }
  const blocks = container.querySelectorAll<HTMLElement>('[data-line]')
  let target: HTMLElement | null = null
  for (const el of blocks) {
    if (Number(el.dataset.line) <= line) target = el
    else break
  }
  if (target) container.scrollTop = target.offsetTop - 24
}

export const Preview = memo(function Preview({
  content,
  containerRef,
  noteId
}: {
  content: string
  containerRef?: RefObject<HTMLDivElement | null>
  /** Note being shown, when it isn't the open one (e.g. a project's reference note) */
  noteId?: string
}) {
  const deferred = useDeferredValue(content)
  const notes = useNotes((s) => s.notes)
  const currentId = useNotes((s) => s.currentId)
  const baseDir = noteId !== undefined ? parentOf(noteId) : currentId ? parentOf(currentId) : ''
  const html = useMemo(
    () => renderMarkdown(deferred, { baseDir, noteExists: (t) => !!resolveNote(t, notes, baseDir) }),
    [deferred, notes, baseDir]
  )
  // Draw ```mermaid diagrams after each render
  const articleRef = useRef<HTMLElement>(null)
  useEffect(() => {
    void renderMermaid(articleRef.current)
  }, [html])

  return (
    <div
      ref={containerRef}
      className="preview-scroll"
      tabIndex={-1}
      onClick={(e) => {
        const a = (e.target as HTMLElement).closest('a')
        if (!a) return
        e.preventDefault()
        if (a.dataset.note !== undefined) {
          useNotes.getState().openLink(a.dataset.note, a.dataset.heading)
          return
        }
        const href = a.getAttribute('href') ?? ''
        if (/^(https?|mailto):/i.test(href)) window.api.openExternal(href)
        else if (/\.md(#.*)?$/i.test(href) && !/^[a-z]+:/i.test(href)) {
          // [text](Other%20Note.md#Heading) → open that note
          const [file, hash] = href.split('#')
          const target = decodeURIComponent(file.split('/').pop() ?? '').replace(/\.md$/i, '')
          useNotes.getState().openLink(target, hash ? decodeURIComponent(hash).replace(/-/g, ' ') : undefined)
        }
      }}
    >
      <article ref={articleRef} className="markdown-body" dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  )
})
