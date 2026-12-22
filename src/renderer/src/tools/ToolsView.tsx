import { AlarmClock, Calculator as CalcIcon, CalendarDays, Code2, Timer } from 'lucide-react'
import { useApp } from '../store/app'
import { Calculator } from './Calculator'
import { Calendar } from './Calendar'
import { Pomodoro } from './Pomodoro'
import { Reminders } from './Reminders'
import { VSCodeTool } from './VSCodeTool'

export type ToolId = 'calendar' | 'calculator' | 'vscode' | 'pomodoro' | 'reminders'
export const TOOLS: { id: ToolId; label: string; hint: string; icon: typeof CalendarDays; keys: string }[] = [
  { id: 'calendar', label: 'Calendar', hint: 'Milestones, todos and release dates', icon: CalendarDays, keys: '⌘⇧K' },
  { id: 'calculator', label: 'Calculator', hint: 'Quick arithmetic, keyboard only', icon: CalcIcon, keys: '⌘⇧=' },
  { id: 'vscode', label: 'VS Code', hint: 'Open the notes folder', icon: Code2, keys: '⌘⇧E' },
  { id: 'pomodoro', label: 'Pomodoro', hint: 'Focus timer, floats on top', icon: Timer, keys: '⌘⇧P' },
  { id: 'reminders', label: 'Reminders', hint: 'Alarms, even when noteit is closed', icon: AlarmClock, keys: '⌘⇧A' }
]

const FOCUS: Record<ToolId, string> = { calendar: 'calendar', calculator: 'calc-input', vscode: 'vscode-open', pomodoro: 'pomo-input', reminders: 'rem-input' }

/** Focus the active tool's main element */
export function focusTool(tool: ToolId) {
  requestAnimationFrame(() => {
    const el = document.getElementById(FOCUS[tool]) ?? document.getElementById(tool === 'vscode' ? 'vscode-tool' : FOCUS[tool])
    el?.focus()
  })
}

/** Switch to the Tools tab with a tool showing and focused */
export function openTool(tool: ToolId) {
  const app = useApp.getState()
  app.updateSettings({ tool })
  app.setTab('tools')
  focusTool(tool)
}

/**
 * Tools tab: the list of tools and the selected one.
 * In the list: j/k or ↑/↓ move, 1/2/3 jump, ↩ or l focus the tool. ⌥1/⌥2/⌥3 switch from anywhere in the tab.
 */
export function ToolsView() {
  const tool = useApp((s) => s.settings?.tool ?? 'calendar')
  const select = (id: ToolId) => useApp.getState().updateSettings({ tool: id })
  return (
    <div className="view">
      <aside className="sidebar tools-sidebar">
        <div className="sidebar-header">
          <h2>Tools</h2>
        </div>
        <div
          className="record-list"
          id="tools-list"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.metaKey || e.ctrlKey || e.altKey) return
            const i = TOOLS.findIndex((t) => t.id === tool)
            if (e.key === 'j' || e.key === 'ArrowDown') select(TOOLS[Math.min(TOOLS.length - 1, i + 1)].id)
            else if (e.key === 'k' || e.key === 'ArrowUp') select(TOOLS[Math.max(0, i - 1)].id)
            else if (/^[1-9]$/.test(e.key) && TOOLS[Number(e.key) - 1]) select(TOOLS[Number(e.key) - 1].id)
            else if (e.key === 'Enter' || e.key === 'l' || e.key === 'ArrowRight') focusTool(tool)
            else return
            e.preventDefault()
          }}
        >
          {TOOLS.map(({ id, label, hint, icon: Icon, keys }, n) => (
            <button key={id} tabIndex={-1} className={`record-item ${tool === id ? 'active' : ''}`} onClick={() => (select(id), focusTool(id))} title={`${label} (${keys}, or ⌥${n + 1} in Tools)`}>
              <Icon size={16} className="tool-icon" />
              <span className="record-item-text">
                <span className="record-item-title">{label}</span>
                <span className="record-item-sub">{hint}</span>
              </span>
              <span className="tool-keys-col">
                <kbd className="tool-keys">{keys}</kbd>
                <kbd className="tool-keys alt">⌥{n + 1}</kbd>
              </span>
            </button>
          ))}
        </div>
      </aside>
      <main className="main tools-main">{tool === 'calculator' ? <Calculator /> : tool === 'vscode' ? <VSCodeTool /> : tool === 'pomodoro' ? <Pomodoro /> : tool === 'reminders' ? <Reminders /> : <Calendar />}</main>
    </div>
  )
}
