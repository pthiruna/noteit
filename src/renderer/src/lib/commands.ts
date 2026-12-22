import { exportProjectsCsv } from '../directory/exportCsv'
import { openIssueNote } from '../issues/IssueView'
import { toggleSidebar } from '../components/SidebarToggle'
import type { PreviewMode, Tab } from '@shared/types'
import { useDirectory, type TabKind } from '../store/directory'
import { planBridge, type PlanActions } from './planBridge'
import { openInNotes } from '../directory/common'
import { openTool, TOOLS } from '../tools/ToolsView'
import { startPreset, toggleTimer } from '../tools/Pomodoro'
import { usePomodoro } from '../store/pomodoro'
import { openNoteInWindow } from '../notes/openWindow'
import { openNotesInVSCode } from '../tools/VSCodeTool'
import { toast, useApp } from '../store/app'
import { useNotes } from '../store/notes'
import { useTodos } from '../store/todos'
import { editorBridge, focusById } from './editorBridge'
import { bind, isTypingTarget, type Binding } from './keys'

export type CommandGroup = 'General' | 'Notes' | 'Todos' | 'Projects'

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
const TAB_ORDER: Tab[] = ['todos', 'notes', 'issues', 'projects', 'applications', 'contacts', 'tools']
const RECORD_TABS: TabKind[] = ['issues', 'projects', 'applications', 'contacts']
const onRecords = () => (RECORD_TABS as Tab[]).includes(app().tab)
/** Planning shortcuts: only on the Projects tab with a project selected (not while a form is open) */
const onProjectPlan = () => app().tab === 'projects' && !!useDirectory.getState().selected.projects && !useDirectory.getState().selectedDomain && !useDirectory.getState().editing
function withPlan(fn: (a: PlanActions) => void) {
  const id = useDirectory.getState().selected.projects
  const ready = () => planBridge.current?.projectId === id
  if (ready()) return fn(planBridge.current!)
  // Planning isn't on screen yet: open it, then act once the chart has mounted
  app().updateSettings({ projectSection: 'planning' })
  requestAnimationFrame(() => requestAnimationFrame(() => ready() && fn(planBridge.current!)))
}
const cycleTab = (d: 1 | -1) => app().setTab(TAB_ORDER[(TAB_ORDER.indexOf(app().tab) + d + TAB_ORDER.length) % TAB_ORDER.length])
const KIND_TITLES: Record<TabKind, [string, string]> = { issues: ['Issues', 'issue'], projects: ['Projects', 'project'], applications: ['Applications', 'application'], contacts: ['Contacts', 'contact'] }
const hasNote = () => onNotes() && notes().currentId !== null

const PREVIEW_ORDER: PreviewMode[] = ['editor', 'split', 'preview']

const MODE_NAMES: Record<PreviewMode, string> = { editor: 'Editor', split: 'Split: editor + preview', preview: 'Preview' }

function setPreview(mode: PreviewMode, announce = false) {
  app().updateSettings({ previewMode: mode })
  if (announce) toast(`Layout: ${MODE_NAMES[mode]}`, undefined, 1200)
  // Editor layouts put the cursor back in the editor; preview-only focuses the preview so ↑↓/Space scroll it
  if (mode !== 'preview') requestAnimationFrame(() => editorBridge.focus())
  else requestAnimationFrame(() => document.querySelector<HTMLElement>('.view-wrap.active .preview-scroll')?.focus())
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
  ...RECORD_TABS.map((k, i) => ({
    id: `tab.${k}`,
    title: `Go to ${KIND_TITLES[k][0]}`,
    group: 'General' as const,
    binding: bind(`mod+Digit${i + 3}`),
    allowInModal: true,
    run: () => app().setTab(k)
  })),
  { id: 'tab.next', title: 'Next tab', group: 'General', binding: bind('ctrl+Tab'), allowInModal: true, run: () => cycleTab(1) },
  { id: 'tab.prev', title: 'Previous tab', group: 'General', binding: bind('ctrl+shift+Tab'), allowInModal: true, run: () => cycleTab(-1) },
  { id: 'view.toggleSidebar', title: 'Hide / show sidebar', group: 'General', binding: bind('mod+Backslash'), run: () => toggleSidebar(true) },
  { id: 'settings', title: 'Settings…', group: 'General', binding: bind('mod+Comma'), allowInModal: true, run: () => app().toggleOverlay('settings') },
  { id: 'palette', title: 'Command palette', group: 'General', binding: bind('mod+KeyK'), allowInModal: true, run: () => app().toggleOverlay('palette') },
  { id: 'help', title: 'Keyboard shortcuts', group: 'General', binding: bind('mod+Slash'), allowInModal: true, run: () => app().toggleOverlay('help') },
  { id: 'theme', title: 'Cycle theme (system / light / dark)', group: 'General', binding: bind('mod+shift+KeyL'), run: () => app().cycleTheme() },
  {
    id: 'new',
    title: 'New note, task, project, application or contact',
    group: 'General',
    binding: bind('mod+KeyN'),
    run: () => {
      const t = app().tab
      if (t === 'notes') notes().create()
      else if (t === 'todos') focusById('todo-quickadd')
      else useDirectory.getState().startCreate(t as TabKind)
    }
  },
  ...RECORD_TABS.flatMap((k) => [
    {
      id: `${k}.new`,
      title: `New ${KIND_TITLES[k][1]}`,
      group: 'General' as const,
      run: () => {
        app().setTab(k)
        useDirectory.getState().startCreate(k)
      }
    },
    {
      id: `${k}.search`,
      title: `Search ${KIND_TITLES[k][0].toLowerCase()}`,
      group: 'General' as const,
      run: () => {
        app().setTab(k)
        requestAnimationFrame(() => focusById(`${k}-search`))
      }
    }
  ]),
  ...(['summary', 'planning'] as const).map((sec, i) => ({
    id: `projects.section.${sec}`,
    title: `Project: ${sec[0].toUpperCase() + sec.slice(1)}`,
    group: 'General' as const,
    binding: bind(`mod+alt+Digit${i + 1}`),
    when: () => app().tab === 'projects',
    run: () => app().updateSettings({ projectSection: sec })
  })),
  { id: 'plan.edit', title: 'Plan: edit (or create) the plan', group: 'Projects', binding: bind('mod+KeyE'), when: onProjectPlan, run: () => withPlan((p) => p.startEdit()) },
  { id: 'plan.initiative', title: 'Plan: new initiative', group: 'Projects', binding: bind('mod+KeyI'), when: onProjectPlan, run: () => withPlan((p) => p.addInitiative()) },
  { id: 'plan.task', title: 'Plan: new task', group: 'Projects', binding: bind('mod+KeyT'), when: onProjectPlan, run: () => withPlan((p) => p.addTask()) },
  { id: 'plan.milestone', title: 'Plan: new milestone on the selected task', group: 'Projects', binding: bind('mod+shift+KeyM'), when: onProjectPlan, run: () => withPlan((p) => p.addMilestone()) },
  {
    id: 'projects.importCsv',
    title: 'Import projects from CSV…',
    group: 'Projects',
    run: () => {
      app().setTab('projects')
      useDirectory.getState().openImport(useDirectory.getState().selectedDomain)
    }
  },
  {
    id: 'projects.exportCsv',
    title: 'Export projects to CSV… (this domain, or all)',
    group: 'Projects',
    run: () => {
      const d = useDirectory.getState()
      const domain = d.domains.find((x) => x.id === d.selectedDomain)
      void exportProjectsCsv(domain ? d.projects.filter((p) => p.domainId === domain.id) : d.projects, domain?.name ?? 'All projects')
    }
  },
  {
    id: 'projects.exportPlanCsv',
    title: 'Export this project’s plan to CSV…',
    group: 'Projects',
    when: () => app().tab === 'projects' && !!useDirectory.getState().selected.projects && !useDirectory.getState().selectedDomain,
    run: () => {
      const d = useDirectory.getState()
      const p = d.projects.find((x) => x.id === d.selected.projects)
      if (p) void exportProjectsCsv([p], p.name)
    }
  },
  {
    id: 'plan.tags',
    title: 'Plan: tags of the selected initiative / task',
    group: 'Projects',
    binding: bind('mod+shift+KeyT'),
    when: () => onProjectPlan() && !!planBridge.current?.editing,
    run: () => planBridge.current?.openTags()
  },
  {
    id: 'plan.link',
    title: 'Plan: link of the selected initiative / task',
    group: 'Projects',
    binding: bind('mod+shift+KeyU'),
    when: () => onProjectPlan() && !!planBridge.current?.editing,
    run: () => planBridge.current?.openLink()
  },
  {
    id: 'plan.save',
    title: 'Plan: save',
    group: 'Projects',
    binding: bind('mod+KeyS'),
    when: () => onProjectPlan() && !!planBridge.current?.editing,
    allowInModal: true,
    run: () => planBridge.current?.save()
  },
  {
    id: 'projects.reference',
    title: 'Open the project reference note',
    group: 'Projects',
    binding: bind('mod+shift+KeyR'),
    when: onProjectPlan,
    run: async () => {
      const d = useDirectory.getState()
      const id = await d.ensureReferenceNote(d.selected.projects!)
      if (id) await openInNotes(id)
    }
  },
  {
    id: 'issues.note',
    title: 'Open the issue note',
    group: 'General',
    binding: bind('mod+shift+KeyR'),
    when: () => app().tab === 'issues' && !!useDirectory.getState().selected.issues && !useDirectory.getState().editing,
    run: () => openIssueNote(useDirectory.getState().selected.issues!)
  },
  {
    id: 'issues.resolve',
    title: 'Resolve the selected issue',
    group: 'General',
    when: () => app().tab === 'issues' && !!useDirectory.getState().selected.issues,
    run: () => useDirectory.getState().startResolve(useDirectory.getState().selected.issues!)
  },
  {
    id: 'contacts.newHere',
    title: 'New contact for this project / application',
    group: 'Projects',
    binding: bind('mod+shift+KeyC'),
    when: () => {
      const t = app().tab
      const d = useDirectory.getState()
      if (d.editing) return false
      if (t === 'projects') return !!d.selected.projects && !d.selectedDomain
      return t === 'applications' && !!d.selected.applications
    },
    run: () => {
      const t = app().tab as 'projects' | 'applications'
      useDirectory.getState().openNewContact({ owner: { kind: t, id: useDirectory.getState().selected[t]! } })
    }
  },
  { id: 'tab.tools', title: 'Go to Tools', group: 'General', binding: bind('mod+Digit7'), allowInModal: true, run: () => app().setTab('tools') },
  { id: 'tools.calendar', title: 'Calendar', group: 'General', binding: bind('mod+shift+KeyK'), allowInModal: true, run: () => openTool('calendar') },
  { id: 'tools.calculator', title: 'Calculator', group: 'General', binding: bind('mod+shift+Equal'), allowInModal: true, run: () => openTool('calculator') },
  { id: 'tools.pomodoro', title: 'Pomodoro timer', group: 'General', binding: bind('mod+shift+KeyP'), allowInModal: true, run: () => openTool('pomodoro') },
  { id: 'pomodoro.toggle', title: 'Pomodoro: start / pause', group: 'General', run: () => toggleTimer() },
  { id: 'pomodoro.focus', title: 'Pomodoro: start a 25-minute focus session', group: 'General', run: () => startPreset('focus') },
  { id: 'pomodoro.break', title: 'Pomodoro: start a 5-minute break', group: 'General', run: () => startPreset('short') },
  { id: 'pomodoro.float', title: 'Pomodoro: show / hide the floating timer', group: 'General', run: () => void (usePomodoro.getState().timer.floatVisible ? window.api.pomodoro.hideFloat() : window.api.pomodoro.showFloat()) },
  { id: 'tools.reminders', title: 'Reminders', group: 'General', binding: bind('mod+shift+KeyA'), allowInModal: true, run: () => openTool('reminders') },
  { id: 'tools.vscode', title: 'Open the notes folder in VS Code', group: 'General', binding: bind('mod+shift+KeyE'), run: () => void openNotesInVSCode(false) },
  { id: 'tools.vscodeNote', title: 'Open this note in VS Code', group: 'Notes', when: hasNote, run: () => void openNotesInVSCode(true) },
  { id: 'tools.vscodePanel', title: 'Tools: VS Code', group: 'General', run: () => openTool('vscode') },
  ...TOOLS.map((t, i) => ({
    id: `tools.switch.${t.id}`,
    title: `Tools: ${t.label}`,
    group: 'General' as const,
    binding: bind(`alt+Digit${i + 1}`),
    when: () => app().tab === 'tools',
    run: () => openTool(t.id)
  })),
  {
    id: 'projects.newDomain',
    title: 'New domain',
    group: 'General',
    run: () => {
      app().setTab('projects')
      useDirectory.getState().startCreate('domains')
    }
  },
  {
    id: 'records.search',
    title: 'Search this list',
    group: 'General',
    binding: bind('mod+KeyF'),
    when: onRecords,
    run: () => {
      const input = document.getElementById(`${app().tab}-search`) as HTMLInputElement | null
      input?.focus()
      input?.select()
    }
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
      setPreview(PREVIEW_ORDER[(PREVIEW_ORDER.indexOf(cur) + 1) % PREVIEW_ORDER.length], true)
    }
  },
  { id: 'notes.preview.editor', title: 'Layout: editor only', group: 'Notes', binding: bind('mod+alt+Digit1'), when: onNotes, run: () => setPreview('editor', true) },
  { id: 'notes.preview.split', title: 'Layout: split editor and preview', group: 'Notes', binding: bind('mod+alt+Digit2'), when: onNotes, run: () => setPreview('split', true) },
  { id: 'notes.preview.preview', title: 'Layout: preview only', group: 'Notes', binding: bind('mod+alt+Digit3'), when: onNotes, run: () => setPreview('preview', true) },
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
  {
    id: 'notes.openWindow',
    title: 'Open note in a new window',
    group: 'Notes',
    binding: bind('mod+shift+KeyO'),
    when: hasNote,
    run: () => void openNoteInWindow(notes().currentId)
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
