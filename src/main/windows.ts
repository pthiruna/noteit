import { BrowserWindow, screen, shell } from 'electron'
import path from 'node:path'
import { notesDir } from './paths'
import { resolveInside } from './safe-path'

let mainWindow: BrowserWindow | null = null
export const setMainWindow = (w: BrowserWindow) => {
  mainWindow = w
  w.on('closed', () => (mainWindow = null))
}
export const getMainWindow = () => mainWindow

export const webPreferences = () => ({
  preload: path.join(__dirname, '../preload/index.js'),
  contextIsolation: true,
  nodeIntegration: false,
  sandbox: false
})

/** Links open in the default browser, never inside the app; then load the renderer (optionally at a #hash) */
export function secureAndLoad(win: BrowserWindow, hash?: string): void {
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^(https?|mailto):/i.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (e, url) => {
    if (url !== win.webContents.getURL()) {
      e.preventDefault()
      if (/^(https?|mailto):/i.test(url)) shell.openExternal(url)
    }
  })
  if (process.env['ELECTRON_RENDERER_URL']) win.loadURL(process.env['ELECTRON_RENDERER_URL'] + (hash ? `#${hash}` : ''))
  else win.loadFile(path.join(__dirname, '../renderer/index.html'), hash ? { hash } : undefined)
}

let opened = 0

/** A window showing one note: fills the screen's work area (not native full screen, so several can sit side by side) */
export function openNoteWindow(noteId: string): void {
  resolveInside(notesDir(), noteId) // refuse anything outside the notes folder
  const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea
  // Each new window is nudged a little so they don't stack exactly
  const nudge = (opened++ % 6) * 28
  const win = new BrowserWindow({
    x: area.x + nudge,
    y: area.y + nudge,
    width: area.width - nudge,
    height: area.height - nudge,
    minWidth: 520,
    minHeight: 360,
    show: false,
    title: path.posix.basename(noteId, '.md'),
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 14, y: 13 },
    backgroundColor: '#00000000',
    vibrancy: 'window',
    visualEffectState: 'active',
    webPreferences: webPreferences()
  })
  win.once('ready-to-show', () => win.show())
  secureAndLoad(win, `note=${encodeURIComponent(noteId)}`)
}

/** Bring the main window forward with a note open */
export function showInMainWindow(noteId: string): void {
  resolveInside(notesDir(), noteId)
  const w = mainWindow
  if (!w) return
  if (w.isMinimized()) w.restore()
  w.show()
  w.focus()
  w.webContents.send('notes:openInMain', noteId)
}

/** Tell every window except `except` that a note changed */
export function broadcastNoteChange(id: string, except?: Electron.WebContents): void {
  for (const w of BrowserWindow.getAllWindows()) if (w.webContents !== except) w.webContents.send('notes:changed', { type: 'changed', id })
}
