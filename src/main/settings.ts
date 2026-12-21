import { app } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import type { Settings } from '../shared/types'

const defaults: Settings = {
  theme: 'system',
  lastTab: 'notes',
  lastNoteId: null,
  previewMode: 'split',
  vimMode: true,
  showCompleted: false,
  lastTodoView: 'all',
  todoSort: {},
  window: { width: 1280, height: 820 }
}

let cache: Settings | null = null
const file = () => path.join(app.getPath('userData'), 'settings.json')

export function getSettings(): Settings {
  if (cache) return cache
  try {
    cache = { ...defaults, ...JSON.parse(fs.readFileSync(file(), 'utf8')) }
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
