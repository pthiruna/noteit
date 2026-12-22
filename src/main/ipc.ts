import { app, BrowserWindow, clipboard, dialog, ipcMain, nativeTheme, shell } from 'electron'
import fsp from 'node:fs/promises'
import path from 'node:path'
import type { AnyRecord, RecordFile, RecordKind, Settings, ThemePref, TodoData } from '../shared/types'
import { saveAttachment } from './attachments'
import { openInVSCode, revealNotesFolder, vscodeStatus } from './editor'
import { listVersions, readVersion, snapshot } from './history'
import * as notes from './notes'
import * as pomodoro from './pomodoro'
import * as reminders from './reminders'
import type { Repeat } from '../shared/reminders'
import type { TimerKind } from '../shared/pomodoro'
import { broadcastNoteChange, openNoteWindow, showInMainWindow } from './windows'
import { notesDir } from './paths'
import { getSettings, saveSettings } from './settings'
import { loadRecords, saveRecords } from './records'
import { loadTodos, saveTodos } from './todos'

export function registerIpc(): void {
  ipcMain.handle('notes:dir', () => notesDir())
  ipcMain.handle('notes:list', () => notes.listNotes())
  ipcMain.handle('notes:read', (_e, id: string) => notes.readNote(id))
  ipcMain.handle('notes:write', async (e, id: string, content: string) => {
    const meta = await notes.writeNote(id, content)
    // Other windows showing this note pick up the change
    broadcastNoteChange(id, e.sender)
    return meta
  })
  ipcMain.handle('notes:openWindow', (_e, id: string) => openNoteWindow(id))
  ipcMain.handle('notes:showInMain', (_e, id: string) => showInMainWindow(id))
  ipcMain.on('notes:writeSync', (e, id: string, content: string) => {
    try {
      notes.writeNoteSync(id, content)
      broadcastNoteChange(id, e.sender)
      e.returnValue = true
    } catch {
      e.returnValue = false
    }
  })
  ipcMain.handle('notes:create', (_e, title: string, content?: string, folder?: string) => notes.createNote(title, content, folder ?? ''))
  ipcMain.handle('folders:list', () => notes.listFolders())
  ipcMain.handle('folders:create', (_e, rel: string) => notes.createFolder(rel))
  ipcMain.handle('folders:rename', (_e, rel: string, name: string) => notes.renameFolder(rel, name))
  ipcMain.handle('folders:move', (_e, rel: string, parent: string) => notes.moveFolder(rel, parent))
  ipcMain.handle('folders:trash', (_e, rel: string) => notes.trashFolder(rel))
  ipcMain.handle('notes:move', (_e, id: string, folder: string) => notes.moveNote(id, folder))
  ipcMain.handle('notes:rename', (_e, id: string, title: string) => notes.renameNote(id, title))
  ipcMain.handle('notes:trash', (_e, id: string) => notes.trashNote(id))
  ipcMain.handle('notes:search', (_e, q: string) => notes.search(q))
  ipcMain.handle('notes:backlinks', (_e, id: string) => notes.listBacklinks(id))
  ipcMain.handle('history:list', (_e, id: string) => listVersions(id))
  ipcMain.handle('history:read', (_e, id: string, stamp: string) => readVersion(id, stamp))
  ipcMain.handle('history:snapshot', async (_e, id: string, content?: string) =>
    snapshot(id, content ?? (await notes.readNote(id)), { force: true })
  )
  ipcMain.handle('attachments:save', (_e, noteId: string, bytes: Uint8Array, ext: string) => saveAttachment(noteId, bytes, ext))
  ipcMain.handle('editor:status', () => vscodeStatus())
  ipcMain.handle('editor:open', (_e, noteId?: string) => openInVSCode(noteId))
  ipcMain.handle('editor:revealFolder', () => revealNotesFolder())
  ipcMain.handle('notes:reveal', (_e, id: string) => notes.revealNote(id))

  notes.onNotesChanged((change) => {
    for (const win of BrowserWindow.getAllWindows()) win.webContents.send('notes:changed', change)
  })

  ipcMain.handle('records:load', (_e, kind: RecordKind) => loadRecords(kind))
  ipcMain.handle('records:save', (_e, kind: RecordKind, data: RecordFile<AnyRecord>) => saveRecords(kind, data))
  ipcMain.handle('todos:load', () => loadTodos())
  ipcMain.handle('todos:save', (_e, data: TodoData) => saveTodos(data))

  ipcMain.handle('settings:get', () => getSettings())
  ipcMain.handle('settings:save', (_e, patch: Partial<Settings>) => saveSettings(patch))
  ipcMain.handle('theme:set', (_e, theme: ThemePref) => {
    nativeTheme.themeSource = theme
    saveSettings({ theme })
  })
  ipcMain.handle('clipboard:readText', () => clipboard.readText())
  ipcMain.handle('reminders:list', () => reminders.listReminders())
  ipcMain.handle('reminders:add', (_e, r: { title: string; at: number; repeat: Repeat; note?: string; sound?: string }) => reminders.addReminder(r))
  ipcMain.handle('reminders:update', (_e, id: string, patch) => reminders.updateReminder(id, patch))
  ipcMain.handle('reminders:remove', (_e, id: string) => reminders.deleteReminder(id))
  ipcMain.handle('reminders:done', (_e, id: string) => reminders.doneReminder(id))
  ipcMain.handle('reminders:snooze', (_e, id: string, minutes: number) => reminders.snoozeReminder(id, minutes))
  ipcMain.handle('reminders:test', (_e, id: string) => reminders.testReminder(id))
  ipcMain.handle('reminders:alerting', () => reminders.alerting())
  ipcMain.handle('reminders:play', (_e, name: string) => reminders.play(String(name)))
  ipcMain.handle('pomodoro:get', () => pomodoro.getTimer())
  ipcMain.handle('pomodoro:start', (_e, ms: number, kind: TimerKind, label: string) => pomodoro.startTimer(Math.min(Math.max(1000, ms), 24 * 3600_000), kind, String(label).slice(0, 60)))
  ipcMain.handle('pomodoro:pause', () => pomodoro.pauseTimer())
  ipcMain.handle('pomodoro:resume', () => pomodoro.resumeTimer())
  ipcMain.handle('pomodoro:add', (_e, ms: number) => pomodoro.addTime(Math.max(-3600_000, Math.min(3600_000, ms))))
  ipcMain.handle('pomodoro:delete', () => pomodoro.deleteTimer())
  ipcMain.handle('pomodoro:showFloat', () => pomodoro.showFloat())
  ipcMain.handle('pomodoro:hideFloat', () => pomodoro.hideFloat())
  ipcMain.handle('pomodoro:openTool', () => pomodoro.openToolFromFloat())
  // Save a text file the user names (CSV export). Tests set NOTEIT_SAVE_DIR to skip the dialog.
  ipcMain.handle('file:saveText', async (e, suggestedName: string, content: string) => {
    const name = String(suggestedName).replace(/[/\\:]+/g, '-').slice(0, 120) || 'export.csv'
    let file: string | undefined
    if (process.env.NOTEIT_SAVE_DIR) file = path.join(process.env.NOTEIT_SAVE_DIR, name)
    else {
      const win = BrowserWindow.fromWebContents(e.sender) ?? undefined
      const opts = { defaultPath: path.join(app.getPath('downloads'), name), filters: [{ name: 'CSV', extensions: ['csv'] }] }
      const res = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts)
      if (res.canceled || !res.filePath) return { saved: false }
      file = res.filePath
    }
    await fsp.writeFile(file, String(content), 'utf8')
    return { saved: true, path: file }
  })
  ipcMain.handle('file:reveal', (_e, file: string) => shell.showItemInFolder(String(file)))
  ipcMain.handle('shell:openExternal', (_e, url: string) => {
    if (/^(https?|mailto):/i.test(url)) return shell.openExternal(url)
  })
}
