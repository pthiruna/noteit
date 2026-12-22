import { acceptCompletion, autocompletion, moveCompletionSelection, snippet, startCompletion, type Completion, type CompletionContext, type CompletionResult } from '@codemirror/autocomplete'
import { asUrl, formatTables, linkFromPaste, matchSlash, shouldStayPlain } from '@shared/mdSnippets'
import { isolateHistory } from '@codemirror/commands'
import { Prec, type Extension } from '@codemirror/state'
import type { SyntaxNode } from '@lezer/common'
import { syntaxTree } from '@codemirror/language'
import { Decoration, EditorView, keymap, MatchDecorator, ViewPlugin, type DecorationSet, type ViewUpdate } from '@codemirror/view'
import { getCM, Vim } from '@replit/codemirror-vim'
import Fuse from 'fuse.js'
import { IMAGE_EXTS } from '@shared/history'
import { linkAt, resolveNote } from '@shared/links'
import { parentOf, relativePath } from '@shared/noteTree'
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

// ── Slash commands: /table 3x4, /code js, /todo… ─────────

async function slashCompletions(ctx: CompletionContext): Promise<CompletionResult | null> {
  // A slash at the start of a line or after a space (so "and/or" or URLs don't trigger it)
  const m = ctx.matchBefore(/(?:^|\s)\/[\w-]*(?: [^\n/]*)?$/)
  if (!m) return null
  const offset = m.text.indexOf('/')
  const from = m.from + offset
  const typed = m.text.slice(offset + 1)
  const matches = matchSlash(typed)
  if (!matches.length) return null
  const now = new Date()
  // /url makes a link from whatever URL is on the clipboard
  // A clipboard problem must never stop the menu from showing
  let clip: string | null = null
  if (matches.some((m) => m.command.name === 'url')) {
    try {
      clip = asUrl(await window.api.readClipboardText())
    } catch {
      clip = null
    }
  }
  return {
    from,
    to: ctx.pos,
    filter: false,
    options: matches.map(({ command, arg }, i): Completion => {
      const isLinkPicker = command.name === 'link' && !arg.trim()
      if (command.name === 'url') {
        return {
          label: `/url${arg ? ` ${arg}` : ' ‹name›'}`,
          detail: clip ? `Link to ${clip.length > 48 ? clip.slice(0, 47) + '…' : clip}` : 'Copy a URL first (clipboard has no link)',
          type: 'keyword',
          boost: -i,
          apply: clip ? snippet(command.build(`${arg}\u0000${clip}`, now)) : ''
        }
      }
      return {
        label: `/${command.name}${arg ? ` ${arg}` : command.argHint ? ` ‹${command.argHint}›` : ''}`,
        detail: command.name === 'table' && arg ? `${command.label}: ${tableLabel(arg)}` : command.description,
        type: 'keyword',
        boost: -i,
        apply: isLinkPicker
          ? (view: EditorView, _c: Completion, f: number, t: number) => {
              // Insert "[[" and open the note-title list
              view.dispatch({ changes: { from: f, to: t, insert: '[[' }, selection: { anchor: f + 2 } })
              startCompletion(view)
            }
          : snippet(command.build(arg, now))
      }
    })
  }
}

function tableLabel(arg: string): string {
  const m = /(\d+)\D+(\d+)/.exec(arg)
  if (m) return `${m[1]} rows × ${m[2]} columns`
  const one = /(\d+)/.exec(arg)
  return one ? `${one[1]} rows × 3 columns` : '2 rows × 3 columns'
}

// ── Link highlighting ────────────────────────────────────

const linkMark = Decoration.mark({ class: 'cm-wikilink' })
const missingMark = Decoration.mark({ class: 'cm-wikilink missing' })

const decorator = new MatchDecorator({
  regexp: /\[\[([^[\]\n]+?)\]\]/g,
  decoration: (m) => {
    const target = m[1].split('|')[0].split('#')[0].trim()
    const { notes, currentId } = useNotes.getState()
    return resolveNote(target, notes, currentId ? parentOf(currentId) : '') ? linkMark : missingMark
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
      const saved = await window.api.saveAttachment(id, new Uint8Array(await f.arrayBuffer()), IMAGE_EXTS[f.type])
      // Relative to the note, so other markdown apps find it too (../attachments/x.png from a sub-folder)
      const rel = relativePath(parentOf(id), saved)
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

/** In code, an existing link or a bare URL, a pasted URL stays as it is */
function inCodeOrLink(view: EditorView, pos: number): boolean {
  for (let node: SyntaxNode | null = syntaxTree(view.state).resolveInner(pos, -1); node; node = node.parent) {
    if (/^(FencedCode|CodeBlock|InlineCode|CodeText|Link|URL|Autolink|LinkReference)$/.test(node.name)) return true
  }
  return false
}

/**
 * Put a URL in as a markdown link: the selection becomes its name, otherwise the cursor waits in the empty
 * brackets ("[](url)") for one. The plain URL goes in first, so ⌘Z right after turns it back into plain text.
 */
function pasteAsLink(view: EditorView, url: string): void {
  const { from, to } = view.state.selection.main
  const selected = view.state.sliceDoc(from, to)
  view.dispatch({ changes: { from, to, insert: url }, selection: { anchor: from + url.length }, userEvent: 'input.paste' })
  const link = linkFromPaste(url, selected)
  view.dispatch({
    changes: { from, to: from + url.length, insert: link.insert },
    selection: { anchor: from + link.cursor },
    annotations: isolateHistory.of('before'),
    userEvent: 'input.paste'
  })
}

/** ⌘⌥V: paste the clipboard URL as a link, wherever the cursor is */
const pasteLinkKeymap = Prec.high(
  keymap.of([
    {
      key: 'Mod-Alt-v',
      run: (view) => {
        void window.api
          .readClipboardText()
          .then((text) => {
            const url = asUrl(text)
            if (url) pasteAsLink(view, url)
            else toast('The clipboard doesn’t hold a link')
          })
          .catch(() => toast('Could not read the clipboard'))
        return true
      }
    }
  ])
)

const imageHandlers = EditorView.domEventHandlers({
  paste(e, view) {
    const files = imageFiles(e.clipboardData?.items, e.clipboardData?.files)
    if (files.length === 0) {
      // A single URL becomes a markdown link (unless a URL is already expected here)
      const url = asUrl(e.clipboardData?.getData('text/plain') ?? '')
      if (!url) return false
      const { from } = view.state.selection.main
      const before = view.state.sliceDoc(view.state.doc.lineAt(from).from, from)
      if (shouldStayPlain(before, inCodeOrLink(view, from))) return false
      e.preventDefault()
      pasteAsLink(view, url)
      return true
    }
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

/**
 * ⌃K with a selection touching a table, or with the cursor in one: line its columns up (pads cells,
 * keeps :--: alignment). Anywhere else ⌃K does its usual job (delete to the end of the line).
 */
export function formatSelectedTables(view: EditorView): boolean {
  const sel = view.state.selection.main
  const doc = view.state.doc
  if (sel.empty) {
    // Cursor inside a table: format that table (so ⌃K never wipes a table row by accident)
    const line = doc.lineAt(sel.head)
    if (!line.text.includes('|')) return false
    const r = formatTables(doc.toString(), line.number - 1, line.number - 1)
    if (!r) return false
    applyFormatted(view, r)
    return true
  }
  const fromLine = doc.lineAt(sel.from).number - 1
  // A selection ending at the start of a line doesn't include that line
  const toPos = sel.to > sel.from && doc.lineAt(sel.to).from === sel.to ? sel.to - 1 : sel.to
  const toLine = doc.lineAt(toPos).number - 1
  const r = formatTables(doc.toString(), fromLine, toLine)
  if (!r) {
    toast('No table in the selection to format')
    return true
  }
  applyFormatted(view, r)
  return true
}

function applyFormatted(view: EditorView, r: { text: string; from: number; to: number }) {
  const doc = view.state.doc
  const from = doc.line(r.from + 1).from
  const to = doc.line(r.to + 1).to
  // Keep the cursor on the same row (start of the line), so you can carry on editing
  const row = Math.min(r.to, Math.max(r.from, doc.lineAt(view.state.selection.main.head).number - 1)) - r.from
  const before = r.text.split('\n').slice(0, row).join('\n')
  const anchor = from + (row ? before.length + 1 : 0) + (/^\s*\| ?/.exec(r.text.split('\n')[row] ?? '')?.[0].length ?? 0)
  view.dispatch({ changes: { from, to, insert: r.text }, selection: { anchor }, scrollIntoView: true, userEvent: 'input.format' })
  // Leave vim's visual mode
  const cm = getCM(view) as { state?: { vim?: { visualMode?: boolean } } } | null
  if (cm?.state?.vim?.visualMode) Vim.exitVisualMode(cm as never)
  toast('Table formatted')
}

/**
 * Picking from the / and [[ menus: Tab (or ⌃Y) inserts, ⌃J/⌃K or ⌃N/⌃P move.
 * Each does nothing without an open menu, so Tab still indents / jumps snippet fields. ⌃K with a selection
 * formats tables; otherwise it still deletes to the end of the line.
 */
const completionPickKeymap = Prec.highest(
  keymap.of([
    { key: 'Tab', run: acceptCompletion },
    { key: 'Ctrl-y', run: acceptCompletion },
    { key: 'Ctrl-j', run: moveCompletionSelection(true) },
    { key: 'Ctrl-k', run: moveCompletionSelection(false) },
    { key: 'Ctrl-k', run: formatSelectedTables },
    { key: 'Ctrl-n', run: moveCompletionSelection(true) },
    { key: 'Ctrl-p', run: moveCompletionSelection(false) }
  ])
)

export function noteLinks(): Extension {
  return [
    autocompletion({ override: [noteCompletions, slashCompletions], icons: false, activateOnTyping: true, tooltipClass: () => 'note-completions' }),
    completionPickKeymap,
    linkHighlighter,
    imageHandlers,
    pasteLinkKeymap
  ]
}
