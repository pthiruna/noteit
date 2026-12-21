/** Imperative handle to the CodeMirror editor, filled in by <Editor/> when it mounts. */
export const editorBridge = {
  focus: (_opts?: { insertAtEnd?: boolean }) => {},
  openFind: () => {},
  openReplace: () => {},
  isFocused: () => false
}

export function focusById(id: string): void {
  const el = document.getElementById(id)
  if (el) el.focus()
}
