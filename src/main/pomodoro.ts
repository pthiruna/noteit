import { BrowserWindow, Notification, screen } from 'electron'
import { describeDuration, IDLE, type TimerKind, type TimerState } from '../shared/pomodoro'
import { getSettings } from './settings'
import { getMainWindow, secureAndLoad, webPreferences } from './windows'

/** The one timer lives here, so the Tools panel and the floating window always agree. */
let state: TimerState = { ...IDLE }
let doneTimer: NodeJS.Timeout | null = null
let floatWin: BrowserWindow | null = null
let countDay = new Date().toDateString()

function broadcast(): void {
  for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('pomodoro:state', state)
}

function set(patch: Partial<TimerState>): TimerState {
  state = { ...state, ...patch }
  broadcast()
  return state
}

function schedule(): void {
  if (doneTimer) clearTimeout(doneTimer)
  doneTimer = null
  if (state.running && state.endsAt) doneTimer = setTimeout(finish, Math.max(0, state.endsAt - Date.now()))
}

function finish(): void {
  doneTimer = null
  const today = new Date().toDateString()
  if (today !== countDay) {
    countDay = today
    state.completedToday = 0
  }
  set({
    running: false,
    endsAt: null,
    remainingMs: 0,
    done: true,
    completedToday: state.completedToday + (state.kind === 'focus' ? 1 : 0)
  })
  const prefs = getSettings().pomodoro
  // One window plays the sound: the floating timer if it's showing, else the main window
  const player = floatWin && !floatWin.isDestroyed() && floatWin.isVisible() ? floatWin : getMainWindow() ?? BrowserWindow.getAllWindows()[0]
  player?.webContents.send('pomodoro:ring', prefs.sound, prefs.volume)
  if (prefs.notify && Notification.isSupported()) {
    new Notification({
      title: state.kind === 'focus' ? 'Focus session done' : `${state.label} over`,
      body: state.kind === 'focus' ? `Nice work — ${describeDuration(state.durationMs)} of focus. Time for a break.` : 'Back to it.',
      silent: true
    }).show()
  }
}

export function getTimer(): TimerState {
  return state
}

export function startTimer(durationMs: number, kind: TimerKind, label: string): TimerState {
  set({ active: true, running: true, kind, label, durationMs, endsAt: Date.now() + durationMs, remainingMs: durationMs, done: false })
  schedule()
  if (getSettings().pomodoro.autoFloat) showFloat()
  return state
}

export function pauseTimer(): TimerState {
  if (!state.running || !state.endsAt) return state
  set({ running: false, remainingMs: Math.max(0, state.endsAt - Date.now()), endsAt: null })
  schedule()
  return state
}

export function resumeTimer(): TimerState {
  if (state.running || !state.active) return state
  if (state.done || state.remainingMs <= 0) return startTimer(state.durationMs, state.kind, state.label)
  set({ running: true, endsAt: Date.now() + state.remainingMs })
  schedule()
  return state
}

export function addTime(ms: number): TimerState {
  if (!state.active) return state
  if (state.running && state.endsAt) set({ endsAt: state.endsAt + ms, durationMs: state.durationMs + ms })
  else set({ remainingMs: Math.max(1000, state.remainingMs + ms), durationMs: state.durationMs + ms, done: false })
  schedule()
  return state
}

/** Stop and forget the timer; the floating window goes too */
export function deleteTimer(): TimerState {
  if (doneTimer) clearTimeout(doneTimer)
  doneTimer = null
  closeFloat()
  set({ ...IDLE, completedToday: state.completedToday, floatVisible: false })
  return state
}

/** The small always-on-top timer, shown over every app and Space (including full-screen apps) */
export function showFloat(): void {
  if (floatWin && !floatWin.isDestroyed()) {
    floatWin.showInactive()
    set({ floatVisible: true })
    return
  }
  const area = screen.getPrimaryDisplay().workArea
  const width = 216
  const height = 74
  floatWin = new BrowserWindow({
    width,
    height,
    x: area.x + area.width - width - 24,
    y: area.y + 24,
    frame: false,
    transparent: true,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: true,
    alwaysOnTop: true,
    show: false,
    title: 'Pomodoro',
    webPreferences: webPreferences()
  })
  floatWin.setAlwaysOnTop(true, 'floating')
  floatWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
  floatWin.once('ready-to-show', () => floatWin?.showInactive())
  floatWin.on('closed', () => {
    floatWin = null
    if (state.floatVisible) set({ floatVisible: false })
  })
  secureAndLoad(floatWin, 'float')
  set({ floatVisible: true })
}

export function hideFloat(): void {
  if (floatWin && !floatWin.isDestroyed()) floatWin.hide()
  set({ floatVisible: false })
}

function closeFloat(): void {
  if (floatWin && !floatWin.isDestroyed()) floatWin.close()
  floatWin = null
}

/** Bring the main window forward on the Pomodoro tool (from the floating timer) */
export function openToolFromFloat(): void {
  const w = getMainWindow()
  if (!w) return
  w.show()
  w.focus()
  w.webContents.send('pomodoro:openTool')
}
