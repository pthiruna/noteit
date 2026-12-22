import { ChevronLeft, ChevronRight } from 'lucide-react'
import { toast, useApp } from '../store/app'

/** Hide or show the left sidebar in every tab (⌘\) */
export function toggleSidebar(announce = false) {
  const hidden = !useApp.getState().settings?.sidebarHidden
  useApp.getState().updateSettings({ sidebarHidden: hidden })
  if (announce) toast(hidden ? 'Sidebar hidden · ⌘\\ to show it' : 'Sidebar shown')
}

/** The small arrow on the sidebar's edge */
export function SidebarToggle() {
  const hidden = useApp((s) => !!s.settings?.sidebarHidden)
  return (
    <button
      className="sidebar-toggle"
      id="sidebar-toggle"
      tabIndex={-1}
      title={hidden ? 'Show sidebar (⌘\\)' : 'Hide sidebar (⌘\\)'}
      aria-label={hidden ? 'Show sidebar' : 'Hide sidebar'}
      aria-expanded={!hidden}
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => toggleSidebar()}
    >
      {hidden ? <ChevronRight size={13} strokeWidth={2.5} /> : <ChevronLeft size={13} strokeWidth={2.5} />}
    </button>
  )
}
