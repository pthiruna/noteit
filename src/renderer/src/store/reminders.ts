import { create } from 'zustand'
import type { Reminder } from '@shared/reminders'

/** Mirror of the reminders kept by the main process */
export const useReminders = create<{ list: Reminder[] }>(() => ({ list: [] }))

let started = false
export function connectReminders(): void {
  if (started) return
  started = true
  void window.api.reminders.list().then((list) => useReminders.setState({ list }))
  window.api.reminders.onChanged((list) => useReminders.setState({ list }))
}
