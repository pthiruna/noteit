import { app, BrowserWindow, screen } from 'electron'
import { execFile, spawn } from 'node:child_process'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { agentPlist, calendarIntervals, dueAt, nextOccurrence, SYSTEM_SOUNDS, type Reminder, type Repeat } from '../shared/reminders'
import { loadJson, saveJson } from './jsonStore'
import { dataDir } from './paths'
import { getSettings } from './settings'
import { secureAndLoad, webPreferences } from './windows'

/**
 * Reminders. Each pending reminder gets a launchd agent (~/Library/LaunchAgents) that runs a small
 * stand-alone script at the due time, so it goes off even when noteit isn't running. When noteit IS
 * running, the script sees that and steps aside; the app shows its own alert window instead.
 */

const remindersFile = () => path.join(dataDir(), 'reminders.json')
const logFile = () => path.join(dataDir(), 'reminders-log.json')
/** Tests point this somewhere harmless so nothing is installed for real */
const agentsDir = () => process.env.NOTEIT_LAUNCHAGENTS_DIR || path.join(os.homedir(), 'Library', 'LaunchAgents')
const useLaunchctl = () => !process.env.NOTEIT_LAUNCHAGENTS_DIR
const scriptPath = () => path.join(app.getPath('userData'), 'remind.js')
const LABEL = 'dev.noteit.reminder.'
const label = (id: string, snooze = false) => `${LABEL}${id}${snooze ? '.snooze' : ''}`
const plistPath = (l: string) => path.join(agentsDir(), `${l}.plist`)

let reminders: Reminder[] = []
let alertWin: BrowserWindow | null = null
let ticker: NodeJS.Timeout | null = null
let soundRepeat: NodeJS.Timeout | null = null

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8)
const safeSound = (s?: string) => (s && (SYSTEM_SOUNDS as readonly string[]).includes(s) ? s : s === 'none' ? 'none' : getSettings().reminders.sound)

// ── Store ──

async function save(): Promise<void> {
  // The stand-alone alert reads the default sound from here too
  await saveJson(remindersFile(), { version: 1, defaultSound: getSettings().reminders.sound, items: reminders })
  for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('reminders:changed', reminders)
}

export function listReminders(): Reminder[] {
  return reminders
}

export async function initReminders(): Promise<void> {
  const { data } = await loadJson<{ version: 1; items: Reminder[] }>(remindersFile(), () => ({ version: 1, items: [] }))
  reminders = Array.isArray(data.items) ? data.items : []
  await writeScript()
  await importLog()
  // Anything that came due while noteit was closed and wasn't handled by the stand-alone alert
  for (const r of reminders) if (r.status === 'pending' && dueAt(r) <= Date.now() && !r.alerting) r.alerting = true
  await syncAgents()
  await save()
  ticker = setInterval(tick, 5000)
  tick()
  app.on('browser-window-focus', () => {
    void importLog().then((changed) => {
      if (changed) void save()
    })
  })
}

// ── In-app firing ──

function tick(): void {
  const now = Date.now()
  let fired = false
  for (const r of reminders) {
    if (r.status !== 'pending' || r.alerting) continue
    if (dueAt(r) <= now) {
      r.alerting = true
      r.firedAt = now
      fired = true
    }
  }
  if (fired) {
    void save()
    ring()
  }
  if (reminders.some((r) => r.alerting)) showAlert()
}

function ring(): void {
  const first = reminders.find((r) => r.alerting)
  if (!first) return
  play(safeSound(first.sound))
  if (soundRepeat) clearInterval(soundRepeat)
  if (!getSettings().reminders.repeatSound) return
  let n = 0
  soundRepeat = setInterval(() => {
    const still = reminders.find((r) => r.alerting)
    if (!still || ++n >= 12) {
      if (soundRepeat) clearInterval(soundRepeat)
      soundRepeat = null
      return
    }
    play(safeSound(still.sound))
  }, 5000)
}

/** Play a macOS system sound (the same sounds the stand-alone alert uses) */
export function play(sound: string): void {
  if (sound === 'none' || !(SYSTEM_SOUNDS as readonly string[]).includes(sound)) return
  const file = `/System/Library/Sounds/${sound}.aiff`
  if (fs.existsSync(file)) spawn('/usr/bin/afplay', [file], { stdio: 'ignore', detached: false }).on('error', () => {})
}

function showAlert(): void {
  if (alertWin && !alertWin.isDestroyed()) {
    if (!alertWin.isVisible()) alertWin.show()
    return
  }
  const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea
  const width = 460
  const height = 210
  alertWin = new BrowserWindow({
    width,
    height,
    x: Math.round(area.x + (area.width - width) / 2),
    y: Math.round(area.y + area.height * 0.18),
    frame: false,
    transparent: true,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    show: false,
    title: 'Reminder',
    webPreferences: webPreferences()
  })
  alertWin.setAlwaysOnTop(true, 'screen-saver')
  alertWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
  alertWin.once('ready-to-show', () => {
    alertWin?.show()
    alertWin?.focus()
  })
  alertWin.on('closed', () => (alertWin = null))
  secureAndLoad(alertWin, 'alert')
}

function closeAlertIfDone(): void {
  if (reminders.some((r) => r.alerting)) return
  if (soundRepeat) clearInterval(soundRepeat)
  soundRepeat = null
  if (alertWin && !alertWin.isDestroyed()) alertWin.close()
}

// ── Actions ──

export async function addReminder(input: { title: string; at: number; repeat: Repeat; note?: string; sound?: string }): Promise<Reminder> {
  const r: Reminder = {
    id: uid(),
    title: String(input.title).slice(0, 200) || 'Reminder',
    note: input.note ? String(input.note).slice(0, 1000) : undefined,
    at: Number(input.at),
    repeat: (['none', 'daily', 'weekdays', 'weekly'] as Repeat[]).includes(input.repeat) ? input.repeat : 'none',
    sound: input.sound,
    status: 'pending',
    createdAt: Date.now()
  }
  reminders.push(r)
  await installAgent(r)
  await save()
  return r
}

export async function updateReminder(id: string, patch: Partial<Pick<Reminder, 'title' | 'note' | 'at' | 'repeat' | 'sound'>>): Promise<void> {
  const r = reminders.find((x) => x.id === id)
  if (!r) return
  Object.assign(r, patch, { snoozedUntil: undefined, status: 'pending', alerting: false })
  await installAgent(r)
  await save()
}

export async function deleteReminder(id: string): Promise<void> {
  reminders = reminders.filter((r) => r.id !== id)
  await removeAgents(id)
  await save()
  closeAlertIfDone()
}

export async function doneReminder(id: string): Promise<void> {
  const r = reminders.find((x) => x.id === id)
  if (!r) return
  r.alerting = false
  r.snoozedUntil = undefined
  await removeAgent(label(id, true))
  if (r.repeat !== 'none') {
    r.at = nextOccurrence(r, Math.max(Date.now(), r.at))
    await installAgent(r)
  } else {
    r.status = 'done'
    await removeAgent(label(id))
  }
  await save()
  closeAlertIfDone()
}

export async function snoozeReminder(id: string, minutes: number): Promise<void> {
  const r = reminders.find((x) => x.id === id)
  if (!r) return
  const mins = Math.max(1, Math.min(24 * 60, Number(minutes) || getSettings().reminders.snoozeMinutes))
  r.alerting = false
  r.status = 'pending'
  r.snoozedUntil = Date.now() + mins * 60_000
  await installAgent(r)
  await save()
  closeAlertIfDone()
}

/** Show the alert now, to try it out */
export async function testReminder(id: string): Promise<void> {
  const r = reminders.find((x) => x.id === id)
  if (!r) return
  r.alerting = true
  await save()
  ring()
  showAlert()
}

export const alerting = () => reminders.filter((r) => r.alerting)

// ── launchd agents ──

async function launchctl(...args: string[]): Promise<void> {
  if (!useLaunchctl()) return
  await new Promise<void>((resolve) => execFile('/bin/launchctl', args, () => resolve()))
}

const guiDomain = () => `gui/${process.getuid?.() ?? 501}`

async function writeAgent(l: string, id: string, intervals: Record<string, number>[]): Promise<void> {
  const args = ['/usr/bin/osascript', '-l', 'JavaScript', scriptPath(), id, remindersFile(), logFile(), process.execPath, l, plistPath(l), guiDomain()]
  const xml = agentPlist(l, args, intervals)
  const file = plistPath(l)
  const current = fs.existsSync(file) ? await fsp.readFile(file, 'utf8') : ''
  if (current === xml) return
  await fsp.mkdir(agentsDir(), { recursive: true })
  await launchctl('bootout', `${guiDomain()}/${l}`)
  await fsp.writeFile(file, xml, 'utf8')
  await launchctl('bootstrap', guiDomain(), file)
}

async function removeAgent(l: string): Promise<void> {
  const file = plistPath(l)
  if (!fs.existsSync(file)) return
  await launchctl('bootout', `${guiDomain()}/${l}`)
  await fsp.rm(file, { force: true })
}

async function removeAgents(id: string): Promise<void> {
  await removeAgent(label(id))
  await removeAgent(label(id, true))
}

async function installAgent(r: Reminder): Promise<void> {
  if (r.status !== 'pending') return removeAgents(r.id)
  await writeAgent(label(r.id), r.id, calendarIntervals(r))
  if (r.snoozedUntil) await writeAgent(label(r.id, true), r.id, calendarIntervals({ at: r.snoozedUntil, repeat: 'none' }))
  else await removeAgent(label(r.id, true))
}

/** Make the agents on disk match the reminders: add missing ones, remove leftovers */
async function syncAgents(): Promise<void> {
  const wanted = new Set<string>()
  for (const r of reminders) {
    if (r.status !== 'pending') continue
    wanted.add(label(r.id))
    if (r.snoozedUntil) wanted.add(label(r.id, true))
    await installAgent(r)
  }
  const dir = agentsDir()
  if (!fs.existsSync(dir)) return
  for (const f of await fsp.readdir(dir)) {
    if (f.startsWith(LABEL) && f.endsWith('.plist') && !wanted.has(f.slice(0, -6))) await removeAgent(f.slice(0, -6))
  }
}

/** Apply what the stand-alone alert did while noteit was closed */
async function importLog(): Promise<boolean> {
  if (!fs.existsSync(logFile())) return false
  let entries: { id: string; action: 'done' | 'snoozed'; time: number; minutes?: number }[] = []
  try {
    entries = JSON.parse(await fsp.readFile(logFile(), 'utf8'))
  } catch {
    /* unreadable: drop it */
  }
  await fsp.rm(logFile(), { force: true })
  let changed = false
  for (const e of Array.isArray(entries) ? entries : []) {
    const r = reminders.find((x) => x.id === e.id)
    if (!r) continue
    changed = true
    r.firedAt = e.time
    r.handledWhileClosed = e.action
    r.alerting = false
    if (e.action === 'done') {
      r.snoozedUntil = undefined
      if (r.repeat !== 'none') r.at = nextOccurrence(r, Math.max(Date.now(), r.at))
      else r.status = 'done'
    }
  }
  if (changed) await syncAgents()
  return changed
}

/**
 * The stand-alone alert (JavaScript for Automation). launchd passes everything as separate arguments,
 * so nothing from a reminder's text is ever run as code.
 */
const SCRIPT = `
ObjC.import('Foundation')
function read(p) { const s = $.NSString.stringWithContentsOfFileEncodingError(p, $.NSUTF8StringEncoding, null); return s.isNil() ? null : ObjC.unwrap(s) }
function write(p, text) { $(text).writeToFileAtomicallyEncodingError(p, true, $.NSUTF8StringEncoding, null) }
function q(s) { return "'" + String(s).replace(/'/g, "'\\\\''") + "'" }
function run(argv) {
  const [id, remindersPath, logPath, appExe, label, plist, domain] = argv
  const app = Application.currentApplication(); app.includeStandardAdditions = true
  // noteit is running: it shows its own alert
  try { app.doShellScript('/usr/bin/pgrep -f ' + q(appExe)); return } catch (e) {}
  const data = JSON.parse(read(remindersPath) || '{"items":[]}')
  const r = (data.items || []).find(x => x.id === id)
  if (!r || r.status !== 'pending') return
  const due = r.snoozedUntil || r.at
  const now = Date.now()
  // launchd calendar times repeat yearly: only act near the real due time (or when waking up late)
  if (now < due - 90000 || now - due > 12 * 3600000) return
  const sound = /^[A-Za-z]+$/.test(r.sound || '') ? r.sound : (data.defaultSound || 'Glass')
  const when = new Date(due).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  let snoozes = 0
  for (;;) {
    if (sound !== 'none') { try { app.doShellScript('/usr/bin/afplay /System/Library/Sounds/' + sound + '.aiff > /dev/null 2>&1 &') } catch (e) {} }
    let res
    try {
      res = app.displayDialog((r.note ? r.note + '\\n\\n' : '') + 'Due ' + when, { withTitle: '⏰ ' + r.title, buttons: ['Snooze 10 min', 'Done'], defaultButton: 'Done', givingUpAfter: 3600 })
    } catch (e) { res = { buttonReturned: 'Done' } }
    if (res.buttonReturned === 'Snooze 10 min') { snoozes++; delay(600); continue }
    break
  }
  let log = []
  try { log = JSON.parse(read(logPath) || '[]') } catch (e) {}
  log.push({ id: id, action: 'done', time: Date.now(), snoozes: snoozes })
  write(logPath, JSON.stringify(log))
  // A one-off reminder's agent isn't needed any more
  if (r.repeat === 'none' || label.endsWith('.snooze')) {
    try { app.doShellScript('/bin/rm -f ' + q(plist) + '; /bin/launchctl bootout ' + q(domain + '/' + label) + ' > /dev/null 2>&1 &') } catch (e) {}
  }
}
`

async function writeScript(): Promise<void> {
  await fsp.mkdir(path.dirname(scriptPath()), { recursive: true })
  await fsp.writeFile(scriptPath(), SCRIPT, 'utf8')
}

export function stopReminders(): void {
  if (ticker) clearInterval(ticker)
  if (soundRepeat) clearInterval(soundRepeat)
}
