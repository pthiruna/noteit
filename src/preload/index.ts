import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { Api, NotesChange } from '../shared/types'

const api: Api = {
  notesDir: () => ipcRenderer.invoke('notes:dir'),
  listNotes: () => ipcRenderer.invoke('notes:list'),
  readNote: (id) => ipcRenderer.invoke('notes:read', id),
  writeNote: (id, content) => ipcRenderer.invoke('notes:write', id, content),
  writeNoteSync: (id, content) => ipcRenderer.sendSync('notes:writeSync', id, content),
  createNote: (title, content) => ipcRenderer.invoke('notes:create', title, content),
  renameNote: (id, title) => ipcRenderer.invoke('notes:rename', id, title),
  trashNote: (id) => ipcRenderer.invoke('notes:trash', id),
  searchNotes: (q) => ipcRenderer.invoke('notes:search', q),
  revealNote: (id) => ipcRenderer.invoke('notes:reveal', id),
  onNotesChanged: (cb) => {
    const listener = (_e: IpcRendererEvent, change: NotesChange) => cb(change)
    ipcRenderer.on('notes:changed', listener)
    return () => ipcRenderer.removeListener('notes:changed', listener)
  },
  listVersions: (id) => ipcRenderer.invoke('history:list', id),
  readVersion: (id, stamp) => ipcRenderer.invoke('history:read', id, stamp),
  snapshotNote: (id, content) => ipcRenderer.invoke('history:snapshot', id, content),
  saveAttachment: (noteId, bytes, ext) => ipcRenderer.invoke('attachments:save', noteId, bytes, ext),
  loadTodos: () => ipcRenderer.invoke('todos:load'),
  saveTodos: (data) => ipcRenderer.invoke('todos:save', data),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  saveSettings: (patch) => ipcRenderer.invoke('settings:save', patch),
  setTheme: (theme) => ipcRenderer.invoke('theme:set', theme),
  openExternal: (url) => ipcRenderer.invoke('shell:openExternal', url)
}

contextBridge.exposeInMainWorld('api', api)
