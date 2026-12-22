import { Code2, Download, FileText, FolderOpen } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { toast } from '../store/app'
import { useNotes } from '../store/notes'

/** Open VS Code on the notes folder (and optionally the open note). Edits there show up in noteit live. */
export async function openNotesInVSCode(withNote = false): Promise<void> {
  const notes = useNotes.getState()
  // Make sure VS Code sees the latest text
  await notes.save()
  const noteId = withNote ? notes.currentId ?? undefined : undefined
  const res = await window.api.openInVSCode(noteId)
  if (res.ok) toast(noteId ? `Opened ${notes.notes.find((n) => n.id === noteId)?.title ?? 'the note'} in VS Code` : 'Opened the notes folder in VS Code')
  else if (res.reason === 'not-installed') {
    toast('VS Code isn’t installed', { label: 'Get it', run: () => window.api.openExternal('https://code.visualstudio.com') })
  } else toast(`Could not open VS Code: ${res.message ?? 'unknown error'}`)
}

/** Tools › VS Code */
export function VSCodeTool() {
  const [status, setStatus] = useState<{ installed: boolean; folder: string } | null>(null)
  const current = useNotes((s) => s.notes.find((n) => n.id === s.currentId))
  const openBtn = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    window.api.vscodeStatus().then(setStatus)
  }, [])
  useEffect(() => openBtn.current?.focus(), [status !== null])

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && e.metaKey && current) {
      e.preventDefault()
      void openNotesInVSCode(true)
    } else if (e.key === 'Enter' && !e.metaKey && (e.target as HTMLElement).tagName !== 'BUTTON') {
      e.preventDefault()
      void openNotesInVSCode(false)
    } else if (e.key === 'f' && !e.metaKey) {
      e.preventDefault()
      void window.api.revealNotesFolder()
    } else if (e.key === 'Escape') {
      e.preventDefault()
      document.getElementById('tools-list')?.focus()
    }
  }

  return (
    <div className="vscode-tool" id="vscode-tool" tabIndex={-1} onKeyDown={onKeyDown}>
      <div className="calc-head">
        <Code2 size={16} />
        <h2>VS Code</h2>
      </div>
      <p className="vscode-intro">Open the folder with all your notes in Visual Studio Code, for its search, extensions and multi-file editing. Changes you make there show up in noteit straight away.</p>

      <div className="vscode-folder">
        <FolderOpen size={14} />
        <code>{status?.folder ?? '…'}</code>
      </div>

      {status && !status.installed ? (
        <div className="vscode-missing">
          <p>Visual Studio Code wasn’t found on this Mac.</p>
          <div className="vscode-actions">
            <button ref={openBtn} className="btn primary" onClick={() => window.api.openExternal('https://code.visualstudio.com')}>
              <Download size={14} /> Download VS Code
            </button>
            <button className="btn" onClick={() => window.api.revealNotesFolder()}>
              <FolderOpen size={14} /> Open folder in Finder <kbd>F</kbd>
            </button>
          </div>
        </div>
      ) : (
        <div className="vscode-actions">
          <button ref={openBtn} id="vscode-open" className="btn primary big" onClick={() => openNotesInVSCode(false)}>
            <Code2 size={15} /> Open notes folder in VS Code <kbd>↩</kbd>
          </button>
          {current && (
            <button id="vscode-open-note" className="btn big" onClick={() => openNotesInVSCode(true)}>
              <FileText size={15} /> …with “{current.title}” open <kbd>⌘↩</kbd>
            </button>
          )}
          <button className="btn big" onClick={() => window.api.revealNotesFolder()}>
            <FolderOpen size={15} /> Show in Finder <kbd>F</kbd>
          </button>
        </div>
      )}

      <div className="cal-foot">
        <kbd>⌘⇧E</kbd> opens the notes folder in VS Code from anywhere · <kbd>Esc</kbd> back to the tools list
      </div>
    </div>
  )
}
