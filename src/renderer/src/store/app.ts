import { create } from 'zustand'
import type { Settings, Tab, ThemePref } from '@shared/types'

export type Overlay = null | 'palette' | 'help' | 'quickopen' | 'search' | 'move-category' | 'history'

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

  init: (settings) => set({ settings, tab: settings.lastTab }),

  setTab: (tab) => {
    if (get().tab === tab) return
    set({ tab, overlay: null })
    get().updateSettings({ lastTab: tab })
  },

  setOverlay: (overlay) => set({ overlay }),
  toggleOverlay: (overlay) => set({ overlay: get().overlay === overlay ? null : overlay }),

  updateSettings: (patch) => {
    const current = get().settings
    if (!current) return
    set({ settings: { ...current, ...patch } })
    window.api.saveSettings(patch)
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
