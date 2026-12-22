import { app } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import type { Settings } from '../shared/types'

const defaults: Settings = {
  theme: 'system',
  lastTab: 'notes',
  lastNoteId: null,
  previewMode: 'split',
  splitRatio: 0.5,
  sidebarHidden: false,
  vimMode: true,
  showCompleted: false,
  lastTodoView: 'all',
  todoSort: {},
  defaultTodoSort: { key: 'created', dir: 'desc' },
  jjEscape: true,
  contactLinkTemplate: '',
  lastSelected: {},
  noteFoldersCollapsed: [],
  appLinkTemplate: '',
  projectSection: 'summary',
  domainsCollapsed: [],
  tool: 'calendar',
  reminders: { sound: 'Glass', repeatSound: true, snoozeMinutes: 10 },
  pomodoro: { sound: 'chime', volume: 0.7, notify: true, autoFloat: true },
  calcHistory: [],
  calendar: { view: 'month', sources: { todos: true, milestones: true, releases: true }, showDone: false },
  defaultResolution: 'months',
  window: { width: 1280, height: 820 }
}

let cache: Settings | null = null
const file = () => path.join(app.getPath('userData'), 'settings.json')

export function getSettings(): Settings {
  if (cache) return cache
  try {
    const saved = JSON.parse(fs.readFileSync(file(), 'utf8'))
    // Renamed settings
    if (saved.initiativesCollapsed && !saved.domainsCollapsed) saved.domainsCollapsed = saved.initiativesCollapsed
    delete saved.initiativesCollapsed
    if (saved.projectSection === 'reference') saved.projectSection = 'summary'
    cache = { ...defaults, ...saved }
  } catch {
    cache = { ...defaults }
  }
  return cache!
}

let timer: NodeJS.Timeout | undefined
export function saveSettings(patch: Partial<Settings>): Settings {
  cache = { ...getSettings(), ...patch }
  clearTimeout(timer)
  timer = setTimeout(flushSettings, 200)
  return cache
}

export function flushSettings(): void {
  clearTimeout(timer)
  if (!cache) return
  fs.mkdirSync(path.dirname(file()), { recursive: true })
  fs.writeFileSync(file(), JSON.stringify(cache, null, 2))
}
