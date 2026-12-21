import { app, BrowserWindow, Menu, nativeTheme, net, protocol, screen, shell } from 'electron'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { resolveAssetUrl } from './attachments'
import { flushPendingSync } from './history'
import { registerIpc } from './ipc'
import { initNotes } from './notes'
import { flushSettings, getSettings, saveSettings } from './settings'

// noteit-file://notes/attachments/x.png serves images that live next to the notes
protocol.registerSchemesAsPrivileged([{ scheme: 'noteit-file', privileges: { standard: true, secure: true, supportFetchAPI: true } }])

function registerAssetProtocol(): void {
  protocol.handle('noteit-file', (req) => {
    const file = resolveAssetUrl(req.url)
    if (!file) return new Response('Not found', { status: 404 })
    return net.fetch(pathToFileURL(file).toString())
  })
}

function buildMenu(): void {
  // Only standard roles: app shortcuts (⌘N, ⌘P, ⌘0 …) are handled in the renderer,
  // so the menu must not claim those accelerators.
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      { role: 'appMenu' },
      {
        label: 'Edit',
        submenu: [
          { role: 'undo' },
          { role: 'redo' },
          { type: 'separator' },
          { role: 'cut' },
          { role: 'copy' },
          { role: 'paste' },
          { role: 'selectAll' }
        ]
      },
      {
        label: 'View',
        submenu: [{ role: 'reload' }, { role: 'toggleDevTools' }, { type: 'separator' }, { role: 'togglefullscreen' }]
      },
      { role: 'windowMenu' }
    ])
  )
}

function boundsOnScreen(b: { x?: number; y?: number; width: number; height: number }) {
  if (b.x === undefined || b.y === undefined) return { width: b.width, height: b.height }
  const visible = screen.getAllDisplays().some(({ workArea: a }) =>
    b.x! >= a.x - 50 && b.y! >= a.y - 50 && b.x! < a.x + a.width - 100 && b.y! < a.y + a.height - 100
  )
  return visible ? b : { width: b.width, height: b.height }
}

function createWindow(): void {
  const settings = getSettings()
  const win = new BrowserWindow({
    ...boundsOnScreen(settings.window),
    minWidth: 760,
    minHeight: 480,
    show: false,
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 16, y: 15 },
    vibrancy: 'sidebar',
    visualEffectState: 'active',
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  })

  win.once('ready-to-show', () => win.show())

  const saveBounds = () => {
    if (!win.isMinimized() && !win.isFullScreen()) saveSettings({ window: win.getBounds() })
  }
  win.on('resize', saveBounds)
  win.on('move', saveBounds)

  // Links open in the default browser, never inside the app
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

  if (process.env['ELECTRON_RENDERER_URL']) win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  else win.loadFile(path.join(__dirname, '../renderer/index.html'))
}

app.whenReady().then(async () => {
  app.setName('noteit')
  nativeTheme.themeSource = getSettings().theme
  buildMenu()
  registerAssetProtocol()
  registerIpc()
  await initNotes()
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('before-quit', flushSettings)
// will-quit runs after windows close, so the renderer's final save has already landed
app.on('will-quit', flushPendingSync)
app.on('window-all-closed', () => {
  flushSettings()
  if (process.platform !== 'darwin') app.quit()
})
