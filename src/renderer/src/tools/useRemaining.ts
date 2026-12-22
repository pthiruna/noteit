import { useEffect, useState } from 'react'
import { remaining, type TimerState } from '@shared/pomodoro'

/** Time left, re-rendering a few times a second while the timer runs */
export function useRemaining(timer: TimerState): number {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    if (!timer.running) return
    const id = setInterval(() => setNow(Date.now()), 200)
    return () => clearInterval(id)
  }, [timer.running, timer.endsAt])
  return remaining(timer, timer.running ? now : undefined)
}
