import { create } from 'zustand'
import type { Settings, Tab, ThemePref } from '@shared/types'

/** The note shown when this window is a note window (opened with #note=<id>), else null */
export const NOTE_WINDOW_ID: string | null = (() => {
  const m = /(?:^#|&)note=([^&]+)/.exec(typeof location !== 'undefined' ? location.hash : '')
  return m ? decodeURIComponent(m[1]) : null
})()

export type Overlay = null | 'palette' | 'help' | 'quickopen' | 'search' | 'move-category' | 'history' | 'settings' | 'link-picker' | 'new-contact' | 'resolve-issue' | 'import-csv'

export interface PromptRequest {
  title: string
  placeholder?: string
  initial?: string
  confirmLabel?: string
  resolve: (value: string | null) => void
}

export interface ConfirmRequest {
  title: string
  message?: string
  confirmLabel?: string
  danger?: boolean
  resolve: (ok: boolean) => void
}

export interface Toast {
  id: number
  message: string
  action?: { label: string; run: () => void }
}

interface AppState {
  settings: Settings | null
  tab: Tab
  overlay: Overlay
  prompt: PromptRequest | null
  confirm: ConfirmRequest | null
  toasts: Toast[]
  /** Section the settings dialog opens at */
  settingsSection: string | null
  init(settings: Settings): void
  setTab(tab: Tab): void
  setOverlay(overlay: Overlay): void
  toggleOverlay(overlay: Exclude<Overlay, null>): void
  updateSettings(patch: Partial<Settings>): void
  cycleTheme(): void
}

export const useApp = create<AppState>((set, get) => ({
  settings: null,
  tab: 'notes',
  overlay: null,
  prompt: null,
  confirm: null,
  toasts: [],
  settingsSection: null,

  init: (settings) => set({ settings, tab: settings.lastTab }),

  setTab: (tab) => {
    if (get().tab === tab) return
    set({ tab, overlay: null })
    get().updateSettings({ lastTab: tab })
  },

  setOverlay: (overlay) => set(overlay === null ? { overlay, settingsSection: null } : { overlay }),
  toggleOverlay: (overlay) => set({ overlay: get().overlay === overlay ? null : overlay }),

  updateSettings: (patch) => {
    const current = get().settings
    if (!current) return
    set({ settings: { ...current, ...patch } })
    // A note window keeps its own layout and doesn't change which note/tab the main window reopens
    const saved: Partial<Settings> = { ...patch }
    if (NOTE_WINDOW_ID) {
      delete saved.previewMode
      delete saved.lastNoteId
      delete saved.lastTab
    }
    if (Object.keys(saved).length) window.api.saveSettings(saved)
  },

  cycleTheme: () => {
    const order: ThemePref[] = ['system', 'light', 'dark']
    const cur = get().settings?.theme ?? 'system'
    const next = order[(order.indexOf(cur) + 1) % order.length]
    set((s) => ({ settings: s.settings && { ...s.settings, theme: next } }))
    window.api.setTheme(next)
    toast(`Theme: ${next === 'system' ? 'Follow macOS' : next[0].toUpperCase() + next.slice(1)}`)
  }
}))

export const isModalOpen = () => {
  const s = useApp.getState()
  return s.overlay !== null || s.prompt !== null || s.confirm !== null
}

/** Put focus back where it was before a dialog opened (unless something else took it). */
function restoreFocusLater(): () => void {
  const prev = document.activeElement as HTMLElement | null
  return () =>
    requestAnimationFrame(() => {
      if (prev && prev.isConnected && (document.activeElement === document.body || !document.activeElement)) prev.focus()
    })
}

export function promptText(opts: Omit<PromptRequest, 'resolve'>): Promise<string | null> {
  const restore = restoreFocusLater()
  return new Promise((resolve) => {
    useApp.setState({
      prompt: {
        ...opts,
        resolve: (v) => {
          useApp.setState({ prompt: null })
          restore()
          resolve(v)
        }
      }
    })
  })
}

export function confirmAction(opts: Omit<ConfirmRequest, 'resolve'>): Promise<boolean> {
  const restore = restoreFocusLater()
  return new Promise((resolve) => {
    useApp.setState({
      confirm: {
        ...opts,
        resolve: (ok) => {
          useApp.setState({ confirm: null })
          restore()
          resolve(ok)
        }
      }
    })
  })
}

let toastId = 0
export function toast(message: string, action?: Toast['action'], ms = 4500): void {
  const id = ++toastId
  useApp.setState((s) => ({ toasts: [...s.toasts.slice(-2), { id, message, action }] }))
  setTimeout(() => dismissToast(id), ms)
}

export function dismissToast(id: number): void {
  useApp.setState((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }))
}
