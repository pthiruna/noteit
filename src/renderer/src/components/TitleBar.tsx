import { CheckSquare, Command, FileText, Keyboard, Monitor, Moon, Sun } from 'lucide-react'
import { useApp } from '../store/app'

export function TitleBar() {
  const tab = useApp((s) => s.tab)
  const theme = useApp((s) => s.settings?.theme ?? 'system')
  const { setTab, toggleOverlay, cycleTheme } = useApp.getState()
  const ThemeIcon = theme === 'light' ? Sun : theme === 'dark' ? Moon : Monitor

  return (
    <header className="titlebar">
      <div className="titlebar-spacer" />
      <nav className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'todos'} className={tab === 'todos' ? 'active' : ''} onClick={() => setTab('todos')}>
          <CheckSquare size={14} /> Todos <kbd>⌘1</kbd>
        </button>
        <button role="tab" aria-selected={tab === 'notes'} className={tab === 'notes' ? 'active' : ''} onClick={() => setTab('notes')}>
          <FileText size={14} /> Notes <kbd>⌘2</kbd>
        </button>
        <span className="tab-indicator" data-tab={tab} />
      </nav>
      <div className="titlebar-actions">
        <button className="icon-btn" title="Command palette (⌘K)" onClick={() => toggleOverlay('palette')}>
          <Command size={15} />
        </button>
        <button className="icon-btn" title={`Theme: ${theme} (⌘⇧L)`} onClick={cycleTheme}>
          <ThemeIcon size={15} />
        </button>
        <button className="icon-btn" title="Keyboard shortcuts (⌘/)" onClick={() => toggleOverlay('help')}>
          <Keyboard size={15} />
        </button>
      </div>
    </header>
  )
}
