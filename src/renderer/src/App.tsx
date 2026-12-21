import { useEffect, useState } from 'react'
import { CommandPalette } from './components/CommandPalette'
import { ConfirmDialog, PromptDialog, Toasts } from './components/Dialogs'
import { ShortcutHelp } from './components/ShortcutHelp'
import { TitleBar } from './components/TitleBar'
import { commands } from './lib/commands'
import { editorBridge, focusById } from './lib/editorBridge'
import { matches } from './lib/keys'
import { isModalOpen, useApp } from './store/app'
import { flushNotesSync, useNotes } from './store/notes'
import { useTodos } from './store/todos'
import { NotesView } from './notes/NotesView'
import { QuickOpen } from './notes/QuickOpen'
import { SearchPanel } from './notes/SearchPanel'
import { HistoryPanel } from './notes/HistoryPanel'
import { MoveCategory } from './todos/MoveCategory'
import { TodosView } from './todos/TodosView'

export function App() {
  const [ready, setReady] = useState(false)
  const tab = useApp((s) => s.tab)
  const overlay = useApp((s) => s.overlay)

  // Boot: settings → notes + todos → reopen the last note
  useEffect(() => {
    ;(async () => {
      const settings = await window.api.getSettings()
      useApp.getState().init(settings)
      await Promise.all([useNotes.getState().refresh(), useTodos.getState().load()])
      const { notes, open } = useNotes.getState()
      const last = notes.find((n) => n.id === settings.lastNoteId) ?? notes[0]
      if (last) await open(last.id)
      setReady(true)
    })()
  }, [])

  // Global shortcuts (capture phase, so they win over the editor and inputs)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      for (const c of commands) {
        if (!c.binding || !matches(e, c.binding)) continue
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
      else if (useNotes.getState().currentId && useApp.getState().settings?.previewMode !== 'preview') editorBridge.focus()
      else focusById('note-list')
    })
  }, [tab, ready])

  // Return focus after an overlay closes
  useEffect(() => {
    if (overlay !== null || !ready) return
    requestAnimationFrame(() => {
      if (document.activeElement && document.activeElement !== document.body) return
      if (useApp.getState().tab === 'todos') focusById('todo-list')
      else if (useNotes.getState().currentId) editorBridge.focus()
    })
  }, [overlay, ready])

  if (!ready) return <div className="boot" />

  return (
    <div className="app">
      <TitleBar />
      <div className="views">
        <section className={`view-wrap ${tab === 'todos' ? 'active' : ''}`} aria-hidden={tab !== 'todos'}>
          <TodosView />
        </section>
        <section className={`view-wrap ${tab === 'notes' ? 'active' : ''}`} aria-hidden={tab !== 'notes'}>
          <NotesView />
        </section>
      </div>

      {overlay === 'palette' && <CommandPalette />}
      {overlay === 'help' && <ShortcutHelp />}
      {overlay === 'quickopen' && <QuickOpen />}
      {overlay === 'search' && <SearchPanel />}
      {overlay === 'move-category' && <MoveCategory />}
      {overlay === 'history' && <HistoryPanel />}
      <PromptDialog />
      <ConfirmDialog />
      <Toasts />
    </div>
  )
}
