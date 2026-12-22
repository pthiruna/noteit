import { AppWindow, CheckSquare, CircleDot, Command, FileText, FolderKanban, Keyboard, Monitor, Moon, Settings, Sun, Users, Wrench } from 'lucide-react'
import type { Tab } from '@shared/types'
import { useApp } from '../store/app'

export const TABS: { id: Tab; label: string; icon: typeof Users }[] = [
  { id: 'todos', label: 'Todos', icon: CheckSquare },
  { id: 'notes', label: 'Notes', icon: FileText },
  { id: 'issues', label: 'Issues', icon: CircleDot },
  { id: 'projects', label: 'Projects', icon: FolderKanban },
  { id: 'applications', label: 'Applications', icon: AppWindow },
  { id: 'contacts', label: 'Contacts', icon: Users },
  { id: 'tools', label: 'Tools', icon: Wrench }
]

export function TitleBar() {
  const tab = useApp((s) => s.tab)
  const theme = useApp((s) => s.settings?.theme ?? 'system')
  const { setTab, toggleOverlay, cycleTheme } = useApp.getState()
  const ThemeIcon = theme === 'light' ? Sun : theme === 'dark' ? Moon : Monitor

  return (
    <header className="titlebar">
      <div className="titlebar-spacer" />
      <nav className="tabs" role="tablist" style={{ ['--tab-count' as string]: TABS.length }}>
        {TABS.map(({ id, label, icon: Icon }, i) => (
          <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)} title={`${label} (⌘${i + 1})`}>
            <Icon size={14} /> <span className="tab-label">{label}</span> <kbd>⌘{i + 1}</kbd>
          </button>
        ))}
        <span className="tab-indicator" style={{ transform: `translateX(${TABS.findIndex((t) => t.id === tab) * 100}%)` }} />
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
        <button className="icon-btn" id="settings-button" title="Settings (⌘,)" onClick={() => toggleOverlay('settings')}>
          <Settings size={15} />
        </button>
      </div>
    </header>
  )
}
