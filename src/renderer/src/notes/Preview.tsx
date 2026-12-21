import { memo, useDeferredValue, useMemo, type RefObject } from 'react'
import { resolveNote } from '@shared/links'
import { renderMarkdown } from '../lib/markdown'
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

export const Preview = memo(function Preview({ content, containerRef }: { content: string; containerRef: RefObject<HTMLDivElement | null> }) {
  const deferred = useDeferredValue(content)
  const notes = useNotes((s) => s.notes)
  const html = useMemo(() => renderMarkdown(deferred, { noteExists: (t) => !!resolveNote(t, notes) }), [deferred, notes])

  return (
    <div
      ref={containerRef}
      className="preview-scroll"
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
      <article className="markdown-body" dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  )
})
