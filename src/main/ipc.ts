import { BrowserWindow, ipcMain, nativeTheme, shell } from 'electron'
import type { Settings, ThemePref, TodoData } from '../shared/types'
import { saveAttachment } from './attachments'
import { listVersions, readVersion, snapshot } from './history'
import * as notes from './notes'
import { notesDir } from './paths'
import { getSettings, saveSettings } from './settings'
import { loadTodos, saveTodos } from './todos'

export function registerIpc(): void {
  ipcMain.handle('notes:dir', () => notesDir())
  ipcMain.handle('notes:list', () => notes.listNotes())
  ipcMain.handle('notes:read', (_e, id: string) => notes.readNote(id))
  ipcMain.handle('notes:write', (_e, id: string, content: string) => notes.writeNote(id, content))
  ipcMain.on('notes:writeSync', (e, id: string, content: string) => {
    try {
      notes.writeNoteSync(id, content)
      e.returnValue = true
    } catch {
      e.returnValue = false
    }
  })
  ipcMain.handle('notes:create', (_e, title: string, content?: string) => notes.createNote(title, content))
  ipcMain.handle('notes:rename', (_e, id: string, title: string) => notes.renameNote(id, title))
  ipcMain.handle('notes:trash', (_e, id: string) => notes.trashNote(id))
  ipcMain.handle('notes:search', (_e, q: string) => notes.search(q))
  ipcMain.handle('history:list', (_e, id: string) => listVersions(id))
  ipcMain.handle('history:read', (_e, id: string, stamp: string) => readVersion(id, stamp))
  ipcMain.handle('history:snapshot', async (_e, id: string, content?: string) =>
    snapshot(id, content ?? (await notes.readNote(id)), { force: true })
  )
  ipcMain.handle('attachments:save', (_e, noteId: string, bytes: Uint8Array, ext: string) => saveAttachment(noteId, bytes, ext))
  ipcMain.handle('notes:reveal', (_e, id: string) => notes.revealNote(id))

  notes.onNotesChanged((change) => {
    for (const win of BrowserWindow.getAllWindows()) win.webContents.send('notes:changed', change)
  })

  ipcMain.handle('todos:load', () => loadTodos())
  ipcMain.handle('todos:save', (_e, data: TodoData) => saveTodos(data))

  ipcMain.handle('settings:get', () => getSettings())
  ipcMain.handle('settings:save', (_e, patch: Partial<Settings>) => saveSettings(patch))
  ipcMain.handle('theme:set', (_e, theme: ThemePref) => {
    nativeTheme.themeSource = theme
    saveSettings({ theme })
  })
  ipcMain.handle('shell:openExternal', (_e, url: string) => {
    if (/^(https?|mailto):/i.test(url)) return shell.openExternal(url)
  })
}
