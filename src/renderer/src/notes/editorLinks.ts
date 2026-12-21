import { autocompletion, type CompletionContext, type CompletionResult } from '@codemirror/autocomplete'
import type { Extension } from '@codemirror/state'
import { Decoration, EditorView, MatchDecorator, ViewPlugin, type DecorationSet, type ViewUpdate } from '@codemirror/view'
import { Vim } from '@replit/codemirror-vim'
import Fuse from 'fuse.js'
import { IMAGE_EXTS } from '@shared/history'
import { linkAt, resolveNote } from '@shared/links'
import { toast } from '../store/app'
import { useNotes } from '../store/notes'

// ── [[ autocomplete ───────────────────────────────────────

function noteCompletions(ctx: CompletionContext): CompletionResult | null {
  const before = ctx.matchBefore(/\[\[[^[\]\n|#]*$/)
  if (!before) return null
  const query = before.text.slice(2)
  const { notes, currentId } = useNotes.getState()
  const candidates = notes.filter((n) => n.id !== currentId)
  const list = query.trim() ? new Fuse(candidates, { keys: ['title'], threshold: 0.4 }).search(query, { limit: 30 }).map((r) => r.item) : candidates.slice(0, 30)
  // Skip a "]]" that closeBrackets or the user already typed after the cursor
  const after = ctx.state.sliceDoc(ctx.pos, ctx.pos + 2)
  const to = after === ']]' ? ctx.pos + 2 : ctx.pos
  return {
    from: before.from + 2,
    to,
    filter: false,
    options: list.map((n, i) => ({
      label: n.title,
      detail: n.excerpt ? n.excerpt.slice(0, 48) : undefined,
      type: 'text',
      boost: -i,
      apply: `${n.title}]]`
    }))
  }
}

// ── Link highlighting ────────────────────────────────────

const linkMark = Decoration.mark({ class: 'cm-wikilink' })
const missingMark = Decoration.mark({ class: 'cm-wikilink missing' })

const decorator = new MatchDecorator({
  regexp: /\[\[([^[\]\n]+?)\]\]/g,
  decoration: (m) => {
    const target = m[1].split('|')[0].split('#')[0].trim()
    return resolveNote(target, useNotes.getState().notes) ? linkMark : missingMark
  }
})

const linkHighlighter = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet
    noteCount = useNotes.getState().notes.length
    constructor(view: EditorView) {
      this.decorations = decorator.createDeco(view)
    }
    update(u: ViewUpdate) {
      const count = useNotes.getState().notes.length
      // A note created or deleted elsewhere changes which links are "missing"
      if (count !== this.noteCount) {
        this.noteCount = count
        this.decorations = decorator.createDeco(u.view)
      } else this.decorations = decorator.updateDeco(u, this.decorations)
    }
  },
  { decorations: (v) => v.decorations }
)

// ── Following links ──────────────────────────────────────

/** Open the [[link]] at a document position. Returns false when there's no link there. */
export function followLinkAt(view: EditorView, pos: number): boolean {
  const line = view.state.doc.lineAt(pos)
  const link = linkAt(line.text, pos - line.from)
  if (!link) return false
  void useNotes.getState().openLink(link.target, link.heading)
  return true
}

// vim: gf ("go to file") follows the link under the cursor
Vim.defineAction('followNoteLink', (cm: { cm6: EditorView }) => {
  const view = cm.cm6
  if (!followLinkAt(view, view.state.selection.main.head)) toast('No [[link]] under the cursor')
})
Vim.mapCommand('gf', 'action', 'followNoteLink', {}, { context: 'normal' })

// ── Pasting and dropping images ──────────────────────────

function imageFiles(list: DataTransferItemList | null | undefined, files: FileList | null | undefined): File[] {
  const out: File[] = []
  for (const item of list ? [...list] : []) {
    if (item.kind === 'file' && IMAGE_EXTS[item.type]) {
      const f = item.getAsFile()
      if (f) out.push(f)
    }
  }
  if (out.length === 0) for (const f of files ? [...files] : []) if (IMAGE_EXTS[f.type]) out.push(f)
  return out
}

async function insertImages(view: EditorView, files: File[], pos: number): Promise<void> {
  const id = useNotes.getState().currentId
  if (!id) return
  const parts: string[] = []
  for (const f of files) {
    try {
      const rel = await window.api.saveAttachment(id, new Uint8Array(await f.arrayBuffer()), IMAGE_EXTS[f.type])
      const alt = f.name && !/^image\.\w+$/i.test(f.name) ? f.name.replace(/\.\w+$/, '') : ''
      parts.push(`![${alt}](${rel})`)
    } catch (err) {
      toast(`Could not save image: ${(err as Error).message}`)
    }
  }
  if (parts.length === 0) return
  const at = Math.min(pos, view.state.doc.length)
  const line = view.state.doc.lineAt(at)
  // Put images on their own line(s)
  const lead = at > line.from ? '\n' : ''
  const insert = `${lead}${parts.join('\n')}\n`
  view.dispatch({ changes: { from: at, insert }, selection: { anchor: at + insert.length }, scrollIntoView: true })
  view.focus()
  toast(parts.length === 1 ? 'Image saved to attachments/' : `${parts.length} images saved to attachments/`)
}

const imageHandlers = EditorView.domEventHandlers({
  paste(e, view) {
    const files = imageFiles(e.clipboardData?.items, e.clipboardData?.files)
    if (files.length === 0) return false
    e.preventDefault()
    void insertImages(view, files, view.state.selection.main.head)
    return true
  },
  drop(e, view) {
    const files = imageFiles(e.dataTransfer?.items, e.dataTransfer?.files)
    if (files.length === 0) return false
    e.preventDefault()
    const pos = view.posAtCoords({ x: e.clientX, y: e.clientY }) ?? view.state.selection.main.head
    void insertImages(view, files, pos)
    return true
  },
  mousedown(e, view) {
    // ⌘-click a [[link]] to open it
    if (!e.metaKey || e.button !== 0) return false
    const pos = view.posAtCoords({ x: e.clientX, y: e.clientY })
    if (pos == null || !followLinkAt(view, pos)) return false
    e.preventDefault()
    return true
  }
})

export function noteLinks(): Extension {
  return [autocompletion({ override: [noteCompletions], icons: false, activateOnTyping: true }), linkHighlighter, imageHandlers]
}
