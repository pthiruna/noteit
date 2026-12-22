import { useApp } from '../store/app'
/** Imperative handle to the CodeMirror editor, filled in by <Editor/> when it mounts. */
export const editorBridge = {
  focus: (_opts?: { insertAtEnd?: boolean }) => {},
  openFind: () => {},
  openReplace: () => {},
  isFocused: () => false
}

export function focusById(id: string): void {
  const el = document.getElementById(id)
  if (!el) return
  // Moving to a list in a hidden sidebar brings the sidebar back
  if (el.closest('.sidebar') && document.querySelector('.app.sidebar-hidden')) useApp.getState().updateSettings({ sidebarHidden: false })
  el.focus()
}
