import { create } from 'zustand'
import { IDLE, type TimerState } from '@shared/pomodoro'

/** Mirror of the timer that runs in the main process */
export const usePomodoro = create<{ timer: TimerState }>(() => ({ timer: IDLE }))

let started = false
export function connectPomodoro(): void {
  if (started) return
  started = true
  void window.api.pomodoro.get().then((timer) => usePomodoro.setState({ timer }))
  window.api.pomodoro.onState((timer) => usePomodoro.setState({ timer }))
}
