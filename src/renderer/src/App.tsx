import { useEffect, useState } from 'react'
import { CommandPalette } from './components/CommandPalette'
import { ConfirmDialog, PromptDialog, Toasts } from './components/Dialogs'
import { SettingsDialog } from './components/SettingsDialog'
import { ShortcutHelp } from './components/ShortcutHelp'
import { TitleBar } from './components/TitleBar'
import { IssueView } from './issues/IssueView'
import { ResolveDialog } from './issues/ResolveDialog'
import { ImportCsvDialog } from './directory/ImportCsvDialog'
import { SidebarToggle } from './components/SidebarToggle'
import { commands } from './lib/commands'
import { editorBridge, focusById } from './lib/editorBridge'
import { matches } from './lib/keys'
import { isModalOpen, NOTE_WINDOW_ID, useApp } from './store/app'
import { flushNotesSync, useNotes } from './store/notes'
import { ensureAllReferenceNotes, useDirectory } from './store/directory'
import { useTodos } from './store/todos'
import { ContactView } from './directory/ContactView'
import { ApplicationView } from './directory/ApplicationView'
import { ProjectView } from './directory/ProjectView'
import { focusTool, openTool, ToolsView } from './tools/ToolsView'
import { connectPomodoro } from './store/pomodoro'
import { connectReminders } from './store/reminders'
import { playSound } from './lib/sounds'
import { LinkPicker } from './directory/LinkPicker'
import { NewContactDialog } from './directory/NewContactDialog'
import { NotesView } from './notes/NotesView'
import { NoteWindow } from './notes/NoteWindow'
import { QuickOpen } from './notes/QuickOpen'
import { SearchPanel } from './notes/SearchPanel'
import { HistoryPanel } from './notes/HistoryPanel'
import { MoveCategory } from './todos/MoveCategory'
import { TodosView } from './todos/TodosView'

/** Shortcuts that make sense in a note window (no tabs there) */
const NOTE_WINDOW_COMMANDS = new Set([
  'help',
  'theme',
  'notes.quickopen',
  'notes.search',
  'notes.find',
  'notes.replace',
  'notes.preview.cycle',
  'notes.preview.editor',
  'notes.preview.split',
  'notes.preview.preview',
  'notes.save',
  'notes.rename',
  'notes.back',
  'notes.forward',
  'notes.vim',
  'notes.history',
  'notes.focusEditor'
])

export function App() {
  const [ready, setReady] = useState(false)
  const tab = useApp((s) => s.tab)
  const sidebarHidden = useApp((s) => !!s.settings?.sidebarHidden)
  const overlay = useApp((s) => s.overlay)

  // Boot: settings → notes + todos → reopen the last note
  useEffect(() => {
    ;(async () => {
      const settings = await window.api.getSettings()
      useApp.getState().init(settings)
      await Promise.all([useNotes.getState().refresh(), useTodos.getState().load(), useDirectory.getState().load()])
      if (NOTE_WINDOW_ID) {
        // A note window: just this note, on the Notes "tab" so the note commands apply
        useApp.setState({ tab: 'notes' })
        await useNotes.getState().open(NOTE_WINDOW_ID)
        setReady(true)
        return
      }
      const { notes, open } = useNotes.getState()
      const last = notes.find((n) => n.id === settings.lastNoteId) ?? notes[0]
      if (last) await open(last.id)
      setReady(true)
      // Projects from before reference notes existed get theirs now
      void ensureAllReferenceNotes()
    })()
  }, [])

  // Global shortcuts (capture phase, so they win over the editor and inputs)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      for (const c of commands) {
        if (!c.binding || !matches(e, c.binding)) continue
        if (NOTE_WINDOW_ID && !NOTE_WINDOW_COMMANDS.has(c.id)) continue
        if (isModalOpen() && !c.allowInModal) return
        if (c.when && !c.when()) continue
        e.preventDefault()
        e.stopPropagation()
        c.run()
        return
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  // Pomodoro: mirror the timer, ring when it ends, open the tool from the floating timer
  useEffect(() => {
    connectPomodoro()
    connectReminders()
    const offRing = window.api.pomodoro.onRing((sound, volume) => playSound(sound, volume))
    const offOpen = window.api.pomodoro.onOpenTool(() => openTool('pomodoro'))
    return () => {
      offRing()
      offOpen()
    }
  }, [])

  // "Show in main window" from a note window
  useEffect(() => {
    if (NOTE_WINDOW_ID) return
    return window.api.onOpenInMain((id) => {
      useApp.getState().setTab('notes')
      void useNotes.getState().open(id)
    })
  }, [])

  // Live updates when notes change on disk
  useEffect(() => window.api.onNotesChanged((c) => useNotes.getState().handleExternal(c)), [])

  // Never lose edits when the window closes
  useEffect(() => {
    window.addEventListener('beforeunload', flushNotesSync)
    return () => window.removeEventListener('beforeunload', flushNotesSync)
  }, [])

  // Put focus somewhere useful after switching tabs
  useEffect(() => {
    if (!ready) return
    requestAnimationFrame(() => {
      if (tab === 'todos') focusById('todo-list')
      else if (tab === 'tools') focusTool(useApp.getState().settings?.tool ?? 'calendar')
      else if (tab !== 'notes') focusById(`${tab}-list`)
      else if (useNotes.getState().currentId && useApp.getState().settings?.previewMode !== 'preview') editorBridge.focus()
      else focusById('note-list')
    })
  }, [tab, ready])

  // Return focus after an overlay closes
  useEffect(() => {
    if (overlay !== null || !ready) return
    requestAnimationFrame(() => {
      if (document.activeElement && document.activeElement !== document.body) return
      const t = useApp.getState().tab
      if (t === 'todos') focusById('todo-list')
      else if (t === 'tools') focusTool(useApp.getState().settings?.tool ?? 'calendar')
      else if (t !== 'notes') focusById(`${t}-list`)
      else if (useNotes.getState().currentId) editorBridge.focus()
    })
  }, [overlay, ready])

  if (!ready) return <div className="boot" />

  if (NOTE_WINDOW_ID) {
    return (
      <div className="app note-window-app">
        <NoteWindow />
        {overlay === 'help' && <ShortcutHelp />}
        {overlay === 'quickopen' && <QuickOpen />}
        {overlay === 'search' && <SearchPanel />}
        {overlay === 'history' && <HistoryPanel />}
        <PromptDialog />
        <ConfirmDialog />
        <Toasts />
      </div>
    )
  }

  return (
    <div className={`app ${sidebarHidden ? 'sidebar-hidden' : ''}`}>
      <TitleBar />
      <div className="views">
        <SidebarToggle />
        <section className={`view-wrap ${tab === 'todos' ? 'active' : ''}`} aria-hidden={tab !== 'todos'}>
          <TodosView />
        </section>
        <section className={`view-wrap ${tab === 'notes' ? 'active' : ''}`} aria-hidden={tab !== 'notes'}>
          <NotesView />
        </section>
        <section className={`view-wrap ${tab === 'issues' ? 'active' : ''}`} aria-hidden={tab !== 'issues'}>
          <IssueView />
        </section>
        <section className={`view-wrap ${tab === 'projects' ? 'active' : ''}`} aria-hidden={tab !== 'projects'}>
          <ProjectView />
        </section>
        <section className={`view-wrap ${tab === 'applications' ? 'active' : ''}`} aria-hidden={tab !== 'applications'}>
          <ApplicationView />
        </section>
        <section className={`view-wrap ${tab === 'contacts' ? 'active' : ''}`} aria-hidden={tab !== 'contacts'}>
          <ContactView />
        </section>
        <section className={`view-wrap ${tab === 'tools' ? 'active' : ''}`} aria-hidden={tab !== 'tools'}>
          <ToolsView />
        </section>
      </div>

      {overlay === 'palette' && <CommandPalette />}
      {overlay === 'help' && <ShortcutHelp />}
      {overlay === 'quickopen' && <QuickOpen />}
      {overlay === 'search' && <SearchPanel />}
      {overlay === 'move-category' && <MoveCategory />}
      {overlay === 'history' && <HistoryPanel />}
      {overlay === 'settings' && <SettingsDialog />}
      {overlay === 'link-picker' && <LinkPicker />}
      {overlay === 'resolve-issue' && <ResolveDialog />}
      {overlay === 'import-csv' && <ImportCsvDialog />}
      {overlay === 'new-contact' && <NewContactDialog />}
      <PromptDialog />
      <ConfirmDialog />
      <Toasts />
    </div>
  )
}
