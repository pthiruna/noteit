import type { PreviewMode } from '@shared/types'
import { toast, useApp } from '../store/app'
import { useNotes } from '../store/notes'
import { useTodos } from '../store/todos'
import { editorBridge, focusById } from './editorBridge'
import { bind, isTypingTarget, type Binding } from './keys'

export type CommandGroup = 'General' | 'Notes' | 'Todos'

export interface Command {
  id: string
  title: string
  group: CommandGroup
  binding?: Binding
  /** Extra display-only key hint for shortcuts handled elsewhere */
  hint?: string[]
  /** Whether the command is available right now (hidden from palette and shortcut ignored when false) */
  when?: () => boolean
  /** Allow the shortcut to fire while an overlay/dialog is open */
  allowInModal?: boolean
  run: () => void
}

const app = () => useApp.getState()
const notes = () => useNotes.getState()
const todos = () => useTodos.getState()
const onNotes = () => app().tab === 'notes'
const onTodos = () => app().tab === 'todos'
const hasNote = () => onNotes() && notes().currentId !== null

const PREVIEW_ORDER: PreviewMode[] = ['editor', 'split', 'preview']

function setPreview(mode: PreviewMode) {
  app().updateSettings({ previewMode: mode })
  if (mode !== 'preview') requestAnimationFrame(() => editorBridge.focus())
}

/** Switch to the notes tab first, then open an overlay. */
function notesOverlay(overlay: 'quickopen' | 'search') {
  app().setTab('notes')
  app().toggleOverlay(overlay)
}

export const commands: Command[] = [
  // ── General ─────────────────────────────────────────────
  { id: 'tab.todos', title: 'Go to Todos', group: 'General', binding: bind('mod+Digit1'), allowInModal: true, run: () => app().setTab('todos') },
  { id: 'tab.notes', title: 'Go to Notes', group: 'General', binding: bind('mod+Digit2'), allowInModal: true, run: () => app().setTab('notes') },
  {
    id: 'tab.toggle',
    title: 'Toggle Todos / Notes',
    group: 'General',
    binding: bind('ctrl+Tab'),
    allowInModal: true,
    run: () => app().setTab(app().tab === 'notes' ? 'todos' : 'notes')
  },
  { id: 'palette', title: 'Command palette', group: 'General', binding: bind('mod+KeyK'), allowInModal: true, run: () => app().toggleOverlay('palette') },
  { id: 'help', title: 'Keyboard shortcuts', group: 'General', binding: bind('mod+Slash'), allowInModal: true, run: () => app().toggleOverlay('help') },
  { id: 'theme', title: 'Cycle theme (system / light / dark)', group: 'General', binding: bind('mod+shift+KeyL'), run: () => app().cycleTheme() },
  {
    id: 'new',
    title: 'New note / New task',
    group: 'General',
    binding: bind('mod+KeyN'),
    run: () => (onNotes() ? notes().create() : focusById('todo-quickadd'))
  },

  // ── Notes ───────────────────────────────────────────────
  { id: 'notes.quickopen', title: 'Quick open note by title', group: 'Notes', binding: bind('mod+KeyP'), allowInModal: true, run: () => notesOverlay('quickopen') },
  { id: 'notes.search', title: 'Search in all notes', group: 'Notes', binding: bind('mod+shift+KeyF'), allowInModal: true, run: () => notesOverlay('search') },
  {
    id: 'notes.find',
    title: 'Find in note',
    group: 'Notes',
    binding: bind('mod+KeyF'),
    when: hasNote,
    run: () => {
      if (app().settings?.previewMode === 'preview') setPreview('split')
      requestAnimationFrame(() => editorBridge.openFind())
    }
  },
  {
    id: 'notes.replace',
    title: 'Find and replace in note',
    group: 'Notes',
    binding: bind('mod+alt+KeyF'),
    when: hasNote,
    run: () => {
      if (app().settings?.previewMode === 'preview') setPreview('split')
      requestAnimationFrame(() => editorBridge.openReplace())
    }
  },
  {
    id: 'notes.preview.cycle',
    title: 'Cycle preview: editor / split / preview',
    group: 'Notes',
    binding: bind('mod+KeyE'),
    when: onNotes,
    run: () => {
      const cur = app().settings?.previewMode ?? 'split'
      setPreview(PREVIEW_ORDER[(PREVIEW_ORDER.indexOf(cur) + 1) % PREVIEW_ORDER.length])
    }
  },
  { id: 'notes.preview.editor', title: 'Layout: editor only', group: 'Notes', when: onNotes, run: () => setPreview('editor') },
  { id: 'notes.preview.split', title: 'Layout: split editor and preview', group: 'Notes', when: onNotes, run: () => setPreview('split') },
  { id: 'notes.preview.preview', title: 'Layout: preview only', group: 'Notes', when: onNotes, run: () => setPreview('preview') },
  { id: 'notes.save', title: 'Save note', group: 'Notes', binding: bind('mod+KeyS'), when: hasNote, run: () => notes().save() },
  { id: 'notes.rename', title: 'Rename note', group: 'Notes', binding: bind('F2'), when: hasNote, run: () => notes().rename() },
  { id: 'notes.delete', title: 'Delete note', group: 'Notes', binding: bind('mod+Backspace'), when: () => hasNote() && !isTypingTarget(document.activeElement), run: () => notes().remove() },
  { id: 'notes.next', title: 'Next note in list', group: 'Notes', binding: bind('mod+shift+BracketRight'), when: onNotes, run: () => notes().step(1) },
  { id: 'notes.prev', title: 'Previous note in list', group: 'Notes', binding: bind('mod+shift+BracketLeft'), when: onNotes, run: () => notes().step(-1) },
  { id: 'notes.back', title: 'Go back', group: 'Notes', binding: bind('mod+BracketLeft'), when: onNotes, run: () => notes().back() },
  { id: 'notes.forward', title: 'Go forward', group: 'Notes', binding: bind('mod+BracketRight'), when: onNotes, run: () => notes().forward() },
  { id: 'notes.focusList', title: 'Focus note list', group: 'Notes', binding: bind('mod+Digit0'), when: onNotes, run: () => focusById('note-list') },
  { id: 'notes.focusEditor', title: 'Focus editor', group: 'Notes', binding: bind('mod+Enter'), when: hasNote, run: () => editorBridge.focus() },
  {
    id: 'notes.vim',
    title: 'Toggle vim mode',
    group: 'Notes',
    binding: bind('mod+shift+KeyV'),
    run: () => {
      const vim = !app().settings?.vimMode
      app().updateSettings({ vimMode: vim })
      toast(`Vim mode ${vim ? 'on' : 'off'}`)
    }
  },
  {
    id: 'notes.history',
    title: 'Version history of note',
    group: 'Notes',
    binding: bind('mod+shift+KeyH'),
    when: hasNote,
    run: () => app().toggleOverlay('history')
  },
  { id: 'notes.reveal', title: 'Reveal note in Finder', group: 'Notes', when: hasNote, run: () => window.api.revealNote(notes().currentId!) },

  // ── Todos (single-key shortcuts are handled by the list itself) ──
  { id: 'todos.add', title: 'New task', group: 'Todos', hint: ['n'], when: onTodos, run: () => focusById('todo-quickadd') },
  { id: 'todos.filter', title: 'Filter tasks', group: 'Todos', hint: ['/'], when: onTodos, run: () => focusById('todo-filter') },
  { id: 'todos.newList', title: 'New list', group: 'Todos', when: onTodos, run: () => todos().addCategory() },
  {
    id: 'todos.showCompleted',
    title: 'Show / hide completed tasks',
    group: 'Todos',
    hint: ['⇧', 'H'],
    when: onTodos,
    run: () => app().updateSettings({ showCompleted: !app().settings?.showCompleted })
  },
  ...(['all', 'today', 'upcoming', 'overdue', 'completed'] as const).map((v) => ({
    id: `todos.view.${v}`,
    title: `Todos: show ${v[0].toUpperCase() + v.slice(1)}`,
    group: 'Todos' as const,
    run: () => {
      app().setTab('todos')
      todos().setView(v)
    }
  }))
]
