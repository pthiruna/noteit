import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { SoundId, TimerState } from '../shared/pomodoro'
import type { Reminder } from '../shared/reminders'
import type { Api, NotesChange } from '../shared/types'

const api: Api = {
  notesDir: () => ipcRenderer.invoke('notes:dir'),
  listNotes: () => ipcRenderer.invoke('notes:list'),
  readNote: (id) => ipcRenderer.invoke('notes:read', id),
  writeNote: (id, content) => ipcRenderer.invoke('notes:write', id, content),
  writeNoteSync: (id, content) => ipcRenderer.sendSync('notes:writeSync', id, content),
  createNote: (title, content, folder) => ipcRenderer.invoke('notes:create', title, content, folder),
  listFolders: () => ipcRenderer.invoke('folders:list'),
  createFolder: (rel) => ipcRenderer.invoke('folders:create', rel),
  renameFolder: (rel, name) => ipcRenderer.invoke('folders:rename', rel, name),
  moveFolder: (rel, parent) => ipcRenderer.invoke('folders:move', rel, parent),
  trashFolder: (rel) => ipcRenderer.invoke('folders:trash', rel),
  moveNote: (id, folder) => ipcRenderer.invoke('notes:move', id, folder),
  renameNote: (id, title) => ipcRenderer.invoke('notes:rename', id, title),
  trashNote: (id) => ipcRenderer.invoke('notes:trash', id),
  searchNotes: (q) => ipcRenderer.invoke('notes:search', q),
  backlinks: (id) => ipcRenderer.invoke('notes:backlinks', id),
  revealNote: (id) => ipcRenderer.invoke('notes:reveal', id),
  openNoteWindow: (id) => ipcRenderer.invoke('notes:openWindow', id),
  showInMainWindow: (id) => ipcRenderer.invoke('notes:showInMain', id),
  onOpenInMain: (cb) => {
    const listener = (_e: IpcRendererEvent, id: string) => cb(id)
    ipcRenderer.on('notes:openInMain', listener)
    return () => ipcRenderer.removeListener('notes:openInMain', listener)
  },
  vscodeStatus: () => ipcRenderer.invoke('editor:status'),
  openInVSCode: (noteId) => ipcRenderer.invoke('editor:open', noteId),
  revealNotesFolder: () => ipcRenderer.invoke('editor:revealFolder'),
  onNotesChanged: (cb) => {
    const listener = (_e: IpcRendererEvent, change: NotesChange) => cb(change)
    ipcRenderer.on('notes:changed', listener)
    return () => ipcRenderer.removeListener('notes:changed', listener)
  },
  listVersions: (id) => ipcRenderer.invoke('history:list', id),
  readVersion: (id, stamp) => ipcRenderer.invoke('history:read', id, stamp),
  snapshotNote: (id, content) => ipcRenderer.invoke('history:snapshot', id, content),
  saveAttachment: (noteId, bytes, ext) => ipcRenderer.invoke('attachments:save', noteId, bytes, ext),
  loadRecords: (kind) => ipcRenderer.invoke('records:load', kind),
  saveRecords: (kind, data) => ipcRenderer.invoke('records:save', kind, data),
  loadTodos: () => ipcRenderer.invoke('todos:load'),
  saveTodos: (data) => ipcRenderer.invoke('todos:save', data),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  saveSettings: (patch) => ipcRenderer.invoke('settings:save', patch),
  setTheme: (theme) => ipcRenderer.invoke('theme:set', theme),
  openExternal: (url) => ipcRenderer.invoke('shell:openExternal', url),
  saveTextFile: (name, content) => ipcRenderer.invoke('file:saveText', name, content),
  revealFile: (file) => ipcRenderer.invoke('file:reveal', file),
  // The clipboard module isn't available in preloads any more: ask the main process
  reminders: {
    list: () => ipcRenderer.invoke('reminders:list'),
    add: (r) => ipcRenderer.invoke('reminders:add', r),
    update: (id, patch) => ipcRenderer.invoke('reminders:update', id, patch),
    remove: (id) => ipcRenderer.invoke('reminders:remove', id),
    done: (id) => ipcRenderer.invoke('reminders:done', id),
    snooze: (id, minutes) => ipcRenderer.invoke('reminders:snooze', id, minutes),
    test: (id) => ipcRenderer.invoke('reminders:test', id),
    alerting: () => ipcRenderer.invoke('reminders:alerting'),
    playSound: (name) => ipcRenderer.invoke('reminders:play', name),
    onChanged: (cb) => {
      const l = (_e: IpcRendererEvent, list: Reminder[]) => cb(list)
      ipcRenderer.on('reminders:changed', l)
      return () => ipcRenderer.removeListener('reminders:changed', l)
    }
  },
  pomodoro: {
    get: () => ipcRenderer.invoke('pomodoro:get'),
    start: (ms, kind, label) => ipcRenderer.invoke('pomodoro:start', ms, kind, label),
    pause: () => ipcRenderer.invoke('pomodoro:pause'),
    resume: () => ipcRenderer.invoke('pomodoro:resume'),
    add: (ms) => ipcRenderer.invoke('pomodoro:add', ms),
    remove: () => ipcRenderer.invoke('pomodoro:delete'),
    showFloat: () => ipcRenderer.invoke('pomodoro:showFloat'),
    hideFloat: () => ipcRenderer.invoke('pomodoro:hideFloat'),
    openTool: () => ipcRenderer.invoke('pomodoro:openTool'),
    onState: (cb) => {
      const l = (_e: IpcRendererEvent, s: TimerState) => cb(s)
      ipcRenderer.on('pomodoro:state', l)
      return () => ipcRenderer.removeListener('pomodoro:state', l)
    },
    onRing: (cb) => {
      const l = (_e: IpcRendererEvent, sound: SoundId, volume: number) => cb(sound, volume)
      ipcRenderer.on('pomodoro:ring', l)
      return () => ipcRenderer.removeListener('pomodoro:ring', l)
    },
    onOpenTool: (cb) => {
      const l = () => cb()
      ipcRenderer.on('pomodoro:openTool', l)
      return () => ipcRenderer.removeListener('pomodoro:openTool', l)
    }
  },
  readClipboardText: () => ipcRenderer.invoke('clipboard:readText')
}

contextBridge.exposeInMainWorld('api', api)
