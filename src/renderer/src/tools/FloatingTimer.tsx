import { GripVertical, Pause, Play, X } from 'lucide-react'
import { useEffect } from 'react'
import { formatClock } from '@shared/pomodoro'
import { connectPomodoro, usePomodoro } from '../store/pomodoro'
import { useRemaining } from './useRemaining'
import { playSound } from '../lib/sounds'

const api = () => window.api.pomodoro

/**
 * The small always-on-top timer (its own window). Click it, then H hides it, ⌫ deletes the timer,
 * Space pauses / resumes. Double-click opens the Pomodoro tool. Drag it by the grip.
 */
export function FloatingTimer() {
  const timer = usePomodoro((s) => s.timer)
  const left = useRemaining(timer)
  const progress = timer.active ? 1 - left / Math.max(1, timer.durationMs) : 0

  useEffect(() => {
    document.documentElement.classList.add('float-root')
    connectPomodoro()
    // When this window is showing, it's the one that rings
    const offRing = window.api.pomodoro.onRing((sound, volume) => playSound(sound, volume))
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const k = e.key.toLowerCase()
      if (k === 'h') void api().hideFloat()
      else if (e.key === 'Backspace' || e.key === 'Delete') void api().remove()
      else if (e.key === ' ') void (usePomodoro.getState().timer.running ? api().pause() : api().resume())
      else if (e.key === 'Escape') window.blur()
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      offRing()
    }
  }, [])

  const isBreak = timer.kind === 'short' || timer.kind === 'long'
  return (
    <div
      className={`float-timer ${isBreak ? 'break' : ''} ${timer.done ? 'done' : ''} ${timer.running ? 'running' : 'paused'}`}
      onDoubleClick={() => api().openTool()}
      title="Click, then H to hide · ⌫ to delete · Space to pause · double-click to open"
    >
      <span className="float-grip" title="Drag to move">
        <GripVertical size={14} />
      </span>
      <div className="float-body">
        <span className="float-time">{timer.done ? 'Done' : formatClock(left)}</span>
        <span className="float-label">{timer.label}</span>
      </div>
      <button className="float-btn" title={timer.running ? 'Pause (Space)' : 'Resume (Space)'} onClick={() => (timer.running ? api().pause() : api().resume())}>
        {timer.running ? <Pause size={14} /> : <Play size={14} />}
      </button>
      <button className="float-btn danger" title="Delete the timer (⌫)" onClick={() => api().remove()}>
        <X size={14} />
      </button>
      <span className="float-progress" style={{ width: `${progress * 100}%` }} />
    </div>
  )
}
