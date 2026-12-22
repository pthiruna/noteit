import { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete'
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { markdown, markdownLanguage } from '@codemirror/lang-markdown'
import { bracketMatching, indentOnInput, syntaxHighlighting } from '@codemirror/language'
import { languages } from '@codemirror/language-data'
import { highlightSelectionMatches, openSearchPanel, search, searchKeymap } from '@codemirror/search'
import { Compartment, EditorSelection, EditorState, type Extension } from '@codemirror/state'
import { drawSelection, dropCursor, EditorView, highlightActiveLine, keymap, placeholder } from '@codemirror/view'
import { getCM, Vim, vim } from '@replit/codemirror-vim'
import { useEffect, useRef } from 'react'
import { editorBridge } from '../lib/editorBridge'
import { useApp } from '../store/app'
import { useNotes, type Jump } from '../store/notes'
import { noteLinks } from './editorLinks'
import { editorTheme, markdownHighlight } from './editorTheme'

// `:w` saves, `:q` is a harmless no-op so muscle memory doesn't produce errors
Vim.defineEx('write', 'w', () => useNotes.getState().save())
Vim.defineEx('quit', 'q', () => {})
Vim.defineEx('wq', 'wq', () => useNotes.getState().save())
// Type jj quickly in insert mode to get back to normal mode (Settings → Notes can turn it off)
let jjMapped = false
function applyJjEscape(on: boolean) {
  if (on === jjMapped) return
  if (on) Vim.map('jj', '<Esc>', 'insert')
  else {
    try {
      Vim.unmap('jj', 'insert')
    } catch {
      /* not mapped */
    }
  }
  jjMapped = on
}

const vimCompartment = new Compartment()

function buildExtensions(vimOn: boolean, onUpdate: Extension): Extension[] {
  return [
    // vim must come before other keymaps so it sees keys first
    vimCompartment.of(vimOn ? vim({ status: false }) : []),
    history(),
    drawSelection(),
    dropCursor(),
    indentOnInput(),
    bracketMatching(),
    closeBrackets(),
    highlightActiveLine(),
    highlightSelectionMatches(),
    search({ top: true }),
    keymap.of([...closeBracketsKeymap, ...defaultKeymap, ...searchKeymap, ...historyKeymap, indentWithTab]),
    markdown({ base: markdownLanguage, codeLanguages: languages }),
    syntaxHighlighting(markdownHighlight),
    noteLinks(),
    editorTheme,
    EditorView.lineWrapping,
    EditorView.contentAttributes.of({ spellcheck: 'true', autocorrect: 'off', autocapitalize: 'off' }),
    placeholder('Start writing…'),
    onUpdate
  ]
}

function applyJump(view: EditorView, jump: Jump) {
  const doc = view.state.doc
  const line = doc.line(Math.max(1, Math.min(jump.line, doc.lines)))
  let anchor = line.from
  let head = line.from
  if (jump.term) {
    const i = line.text.toLowerCase().indexOf(jump.term.toLowerCase())
    if (i >= 0) {
      anchor = line.from + i
      // In vim a selection would switch to visual mode, so just place the cursor
      head = useApp.getState().settings?.vimMode ? anchor : anchor + jump.term.length
    }
  }
  view.dispatch({
    selection: EditorSelection.single(anchor, head),
    effects: EditorView.scrollIntoView(anchor, { y: 'center' })
  })
}

function trackVimMode(view: EditorView, on: boolean) {
  if (!on) {
    useNotes.setState({ vimMode: 'off' })
    return
  }
  useNotes.setState({ vimMode: 'normal' })
  getCM(view)?.on('vim-mode-change', (e: { mode: string; subMode?: string }) => {
    useNotes.setState({ vimMode: e.subMode ? `${e.mode} ${e.subMode}` : e.mode })
  })
}

export function Editor({ onScrollLine }: { onScrollLine?: (line: number) => void }) {
  const host = useRef<HTMLDivElement>(null)
  const viewRef = useRef<EditorView | null>(null)
  const loaded = useRef<{ id: string | null; version: number }>({ id: null, version: -1 })
  const vimOn = useApp((s) => s.settings?.vimMode ?? true)
  const docVersion = useNotes((s) => s.docVersion)
  const scrollCb = useRef(onScrollLine)
  scrollCb.current = onScrollLine

  const updateListener = useRef(
    EditorView.updateListener.of((u) => {
      if (u.docChanged) useNotes.getState().setContent(u.state.doc.toString())
      if (u.docChanged || u.selectionSet) {
        const head = u.state.selection.main.head
        const line = u.state.doc.lineAt(head)
        useNotes.setState({ cursor: { line: line.number, col: head - line.from + 1 } })
      }
    })
  ).current

  // Create the view once
  useEffect(() => {
    const view = new EditorView({
      parent: host.current!,
      state: EditorState.create({ doc: '', extensions: buildExtensions(vimOn, updateListener) })
    })
    viewRef.current = view

    const onScroll = () => {
      const block = view.lineBlockAtHeight(view.scrollDOM.scrollTop)
      scrollCb.current?.(view.state.doc.lineAt(block.from).number)
    }
    view.scrollDOM.addEventListener('scroll', onScroll, { passive: true })

    Object.assign(editorBridge, {
      focus: (opts?: { insertAtEnd?: boolean }) => {
        view.focus()
        if (opts?.insertAtEnd) {
          const end = view.state.doc.length
          view.dispatch({ selection: { anchor: end }, effects: EditorView.scrollIntoView(end) })
          const cm = getCM(view)
          if (cm && useApp.getState().settings?.vimMode) Vim.handleKey(cm, 'i', 'user')
        }
      },
      openFind: () => {
        view.focus()
        openSearchPanel(view)
      },
      openReplace: () => {
        openSearchPanel(view)
        requestAnimationFrame(() => view.dom.querySelector<HTMLInputElement>('.cm-search input[name=replace]')?.focus())
      },
      isFocused: () => view.hasFocus
    })

    const onFocusRequest = (e: Event) => editorBridge.focus((e as CustomEvent).detail)
    document.addEventListener('noteit:focus-editor', onFocusRequest)

    return () => {
      document.removeEventListener('noteit:focus-editor', onFocusRequest)
      view.destroy()
      viewRef.current = null
      editorBridge.focus = () => {}
      editorBridge.isFocused = () => false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Load a note, apply an external change, or jump to a line
  useEffect(() => {
    const view = viewRef.current
    if (!view) return
    const { currentId, content, jump } = useNotes.getState()
    const prev = loaded.current
    loaded.current = { id: currentId, version: docVersion }

    if (prev.id !== currentId) {
      // Different note: fresh state so undo history doesn't leak between notes
      view.setState(EditorState.create({ doc: content, extensions: buildExtensions(vimOn, updateListener) }))
      trackVimMode(view, vimOn)
      view.scrollDOM.scrollTop = 0
    } else if (view.state.doc.toString() !== content) {
      // Same note changed on disk: replace text but keep the cursor where it was
      const head = Math.min(view.state.selection.main.head, content.length)
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: content }, selection: { anchor: head } })
    }
    if (jump) {
      applyJump(view, jump)
      useNotes.setState({ jump: null })
      view.focus()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docVersion])

  const jjEscape = useApp((s) => s.settings?.jjEscape ?? true)
  useEffect(() => applyJjEscape(jjEscape), [jjEscape])

  // Toggle vim without recreating the editor
  useEffect(() => {
    const view = viewRef.current
    if (!view) return
    view.dispatch({ effects: vimCompartment.reconfigure(vimOn ? vim({ status: false }) : []) })
    trackVimMode(view, vimOn)
  }, [vimOn])

  return <div className="editor-host" ref={host} />
}
