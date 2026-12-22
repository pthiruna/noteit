import { Coffee, Eye, EyeOff, Pause, Play, Plus, RotateCcw, Settings2, Timer, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { describeDuration, formatClock, parseDuration, PRESETS, type TimerKind } from '@shared/pomodoro'
import { openSettings } from '../directory/common'
import { useApp } from '../store/app'
import { usePomodoro } from '../store/pomodoro'
import { useRemaining } from './useRemaining'

const api = () => window.api.pomodoro

/** "45 write report" → 45 minutes labelled "Write report"; "1h30" → 90 minutes */
export function parseTimerInput(text: string): { ms: number; label: string } | null {
  const whole = parseDuration(text)
  if (whole) return { ms: whole, label: 'Focus' }
  const m = /^(\S+)\s+(.+)$/.exec(text.trim())
  if (!m) return null
  const ms = parseDuration(m[1])
  if (!ms) return null
  const label = m[2].trim()
  return { ms, label: label[0].toUpperCase() + label.slice(1) }
}

export function startPreset(kind: TimerKind) {
  const p = PRESETS.find((x) => x.kind === kind)!
  void api().start(p.minutes * 60_000, p.kind, p.label)
}

export function toggleTimer() {
  const t = usePomodoro.getState().timer
  if (!t.active) startPreset('focus')
  else if (t.running) void api().pause()
  else void api().resume()
}

/** Tools › Pomodoro: type a duration (or pick a preset) and press ↩. */
export function Pomodoro() {
  const timer = usePomodoro((s) => s.timer)
  const left = useRemaining(timer)
  const sound = useApp((s) => s.settings?.pomodoro.sound ?? 'chime')
  const [text, setText] = useState('')
  const [bad, setBad] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const parsed = text.trim() ? parseTimerInput(text) : null

  useEffect(() => inputRef.current?.focus(), [])

  const start = () => {
    if (!text.trim()) {
      toggleTimer()
      return
    }
    if (!parsed) return setBad(true)
    void api().start(parsed.ms, parsed.label === 'Focus' ? 'focus' : 'custom', parsed.label)
    setText('')
  }

  const progress = timer.active ? 1 - left / Math.max(1, timer.durationMs) : 0
  const R = 108
  const C = 2 * Math.PI * R
  const status = !timer.active ? 'Ready' : timer.done ? 'Time’s up' : timer.running ? 'Running' : 'Paused'
  const isBreak = timer.kind === 'short' || timer.kind === 'long'

  const onKeyDown = (e: React.KeyboardEvent) => {
    const typing = (e.target as HTMLElement).tagName === 'INPUT'
    if (e.metaKey || e.ctrlKey || e.altKey) return
    if (typing && e.key === 'Enter') {
      e.preventDefault()
      start()
      return
    }
    if (typing && e.key === 'Escape') {
      e.preventDefault()
      if (text) setText('')
      else (e.currentTarget as HTMLElement).focus()
      return
    }
    // Keys that act when the input is empty (or not focused)
    if (typing && text) return
    const k = e.key.toLowerCase()
    if (e.key === ' ') toggleTimer()
    else if (!typing && PRESETS.some((p) => p.key === k)) startPreset(PRESETS.find((p) => p.key === k)!.kind)
    else if (!typing && k === 'h') void (timer.floatVisible ? api().hideFloat() : api().showFloat())
    else if (!typing && (e.key === '+' || e.key === '=')) void api().add(60_000)
    else if (!typing && (e.key === 'Backspace' || e.key === 'Delete')) void api().remove()
    else if (!typing && k === 'r' && timer.active) void api().start(timer.durationMs, timer.kind, timer.label)
    else if (!typing && k === 'i') inputRef.current?.focus()
    else if (e.key === 'Escape') document.getElementById('tools-list')?.focus()
    else return
    e.preventDefault()
  }

  return (
    <div className="pomodoro" id="pomodoro" tabIndex={-1} onKeyDown={onKeyDown}>
      <div className="calc-head">
        <Timer size={16} />
        <h2>Pomodoro</h2>
        <span className="grow" />
        <span className="pomo-today" title="Focus sessions finished today">
          {Array.from({ length: Math.min(timer.completedToday, 12) }, (_, i) => (
            <span key={i} className="pomo-dot" />
          ))}
          {timer.completedToday > 0 ? `${timer.completedToday} today` : 'No sessions yet today'}
        </span>
        <button className="icon-btn" title={`Sound: ${sound} — change in Settings`} onClick={() => openSettings('pomodoro')}>
          <Settings2 size={15} />
        </button>
      </div>

      <div className={`pomo-stage ${isBreak ? 'break' : ''} ${timer.done ? 'done' : ''} ${timer.running ? 'running' : ''}`}>
        <svg className="pomo-ring" viewBox="0 0 240 240" width="240" height="240" aria-hidden>
          <circle cx="120" cy="120" r={R} className="pomo-track" />
          <circle cx="120" cy="120" r={R} className="pomo-progress" strokeDasharray={C} strokeDashoffset={C * (1 - progress)} transform="rotate(-90 120 120)" />
        </svg>
        <div className="pomo-center">
          <span className="pomo-label">
            {isBreak && <Coffee size={13} />} {timer.active ? timer.label : 'Focus'}
          </span>
          <span className="pomo-time" id="pomo-time">
            {formatClock(left)}
          </span>
          <span className="pomo-status">{status}</span>
        </div>
      </div>

      <div className="pomo-controls">
        <button className="btn pomo-main" id="pomo-toggle" onClick={toggleTimer} title="Start / pause (Space)">
          {timer.running ? <Pause size={15} /> : <Play size={15} />}
          {!timer.active ? 'Start focus' : timer.running ? 'Pause' : timer.done ? 'Again' : 'Resume'}
          <kbd>Space</kbd>
        </button>
        <button className="btn" disabled={!timer.active} onClick={() => api().add(60_000)} title="Add a minute (+)">
          <Plus size={13} /> 1 min
        </button>
        <button className="btn" disabled={!timer.active} onClick={() => api().start(timer.durationMs, timer.kind, timer.label)} title="Restart (R)">
          <RotateCcw size={13} />
        </button>
        <button className="btn" disabled={!timer.active} onClick={() => (timer.floatVisible ? api().hideFloat() : api().showFloat())} title="Show / hide the floating timer (H)">
          {timer.floatVisible ? <EyeOff size={13} /> : <Eye size={13} />} Floating
        </button>
        <button className="btn danger-hover" disabled={!timer.active} onClick={() => api().remove()} title="Delete the timer (⌫)">
          <Trash2 size={13} />
        </button>
      </div>

      <div className="pomo-presets">
        {PRESETS.map((p) => (
          <button key={p.kind} className={`pomo-preset kind-${p.kind}`} onClick={() => startPreset(p.kind)} title={`${p.label} (${p.key.toUpperCase()})`}>
            <span className="pomo-preset-min">{p.minutes}</span>
            <span className="pomo-preset-label">{p.label}</span>
            <kbd>{p.key.toUpperCase()}</kbd>
          </button>
        ))}
      </div>

      <div className={`pomo-input ${bad ? 'bad' : ''}`}>
        <Timer size={15} />
        <input
          ref={inputRef}
          id="pomo-input"
          value={text}
          spellCheck={false}
          placeholder="Type a duration and press ↩ — 25, 50m, 1h30, 90s, or “45 write report”"
          onChange={(e) => {
            setText(e.target.value)
            setBad(false)
          }}
        />
        <span className="pomo-input-hint">
          {parsed ? `${describeDuration(parsed.ms)}${parsed.label !== 'Focus' ? ` · ${parsed.label}` : ''}` : text.trim() ? 'Try 25, 1h30, 90s' : ''}
        </span>
      </div>

      <div className="cal-foot">
        <kbd>↩</kbd> start typed duration · <kbd>Space</kbd> start / pause · <kbd>F</kbd> <kbd>S</kbd> <kbd>L</kbd> focus / short / long break · <kbd>+</kbd> add a minute · <kbd>R</kbd> restart · <kbd>H</kbd> floating timer ·{' '}
        <kbd>⌫</kbd> delete · <kbd>Esc</kbd> leave the input
      </div>
    </div>
  )
}
