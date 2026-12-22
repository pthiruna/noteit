import { format, isToday, isTomorrow } from 'date-fns'
import { AlarmClock, Bell, BellRing, Play, Repeat as RepeatIcon, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { countdown, dueAt, editText, parseReminder, REPEAT_LABELS, type Reminder } from '@shared/reminders'
import { openSettings } from '../directory/common'
import { useApp } from '../store/app'
import { useReminders } from '../store/reminders'

const api = () => window.api.reminders

export function whenLabel(ms: number): string {
  const d = new Date(ms)
  const time = format(d, 'h:mm a')
  if (isToday(d)) return `Today ${time}`
  if (isTomorrow(d)) return `Tomorrow ${time}`
  return format(d, d.getFullYear() === new Date().getFullYear() ? 'EEE, MMM d · h:mm a' : 'MMM d, yyyy · h:mm a')
}

/** Tools › Reminders: type when and what, press ↩. Reminders go off even when noteit is closed. */
export function Reminders() {
  const list = useReminders((s) => s.list)
  const defaultSound = useApp((s) => s.settings?.reminders.sound ?? 'Glass')
  const [text, setText] = useState('')
  const [bad, setBad] = useState(false)
  const [sel, setSel] = useState(0)
  const [showDone, setShowDone] = useState(false)
  const [now, setNow] = useState(Date.now())
  const inputRef = useRef<HTMLInputElement>(null)
  const parsed = useMemo(() => (text.trim() ? parseReminder(text) : null), [text, now])

  useEffect(() => inputRef.current?.focus(), [])
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 15_000)
    return () => clearInterval(id)
  }, [])

  const upcoming = useMemo(() => list.filter((r) => r.status === 'pending').sort((a, b) => dueAt(a) - dueAt(b)), [list])
  const done = useMemo(() => list.filter((r) => r.status === 'done').sort((a, b) => (b.firedAt ?? 0) - (a.firedAt ?? 0)), [list])
  const current = upcoming[Math.min(sel, upcoming.length - 1)]

  const add = async () => {
    if (!parsed) return setBad(true)
    await api().add({ title: parsed.title, at: parsed.at, repeat: parsed.repeat })
    setText('')
  }

  const onListKey = (e: React.KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return
    if (e.key === 'j' || e.key === 'ArrowDown') setSel((s) => Math.min(upcoming.length - 1, s + 1))
    else if (e.key === 'k' || e.key === 'ArrowUp') {
      if (sel === 0) inputRef.current?.focus()
      else setSel((s) => Math.max(0, s - 1))
    } else if ((e.key === 'Backspace' || e.key === 'Delete') && current) void api().remove(current.id)
    else if (e.key === 'Enter' && current) void api().test(current.id)
    else if (e.key === 'e' && current) {
      // Edit: put it back in the box (and remove the old one once re-added)
      setText(editText(current))
      void api().remove(current.id)
      inputRef.current?.focus()
    } else if (e.key === 'i' || e.key === '/') inputRef.current?.focus()
    else if (e.key === 'Escape') document.getElementById('tools-list')?.focus()
    else return
    e.preventDefault()
  }

  return (
    <div className="reminders" id="reminders">
      <div className="calc-head">
        <AlarmClock size={16} />
        <h2>Reminders</h2>
        <span className="grow" />
        <button className="btn small" onClick={() => openSettings('reminders')} title="Sound, snooze length">
          <Bell size={12} /> {defaultSound}
        </button>
      </div>
      <p className="reminders-intro">Reminders ring and pop up on screen at the time you set — even when noteit is closed.</p>

      <div className={`pomo-input rem-input ${bad ? 'bad' : ''}`}>
        <AlarmClock size={15} />
        <input
          ref={inputRef}
          id="rem-input"
          value={text}
          spellCheck={false}
          placeholder="in 20 min stretch · 5pm call mom · tomorrow 9am standup · every weekday 9:15 standup"
          onChange={(e) => {
            setText(e.target.value)
            setBad(false)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              void add()
            } else if (e.key === 'ArrowDown' && upcoming.length) {
              e.preventDefault()
              setSel(0)
              document.getElementById('rem-list')?.focus()
            } else if (e.key === 'Escape') {
              e.preventDefault()
              if (text) setText('')
              else document.getElementById('tools-list')?.focus()
            }
          }}
        />
        <span className="pomo-input-hint rem-hint">
          {parsed ? `${whenLabel(parsed.at)} · ${parsed.title}${parsed.repeat !== 'none' ? ` · ${REPEAT_LABELS[parsed.repeat]}` : ''}` : text.trim() ? 'Add a time: 5pm, in 20 min, tomorrow 9am' : ''}
        </span>
      </div>

      <div className="rem-section-head">
        Upcoming <span className="count">{upcoming.length}</span>
      </div>
      <div className="rem-list" id="rem-list" tabIndex={0} onKeyDown={onListKey}>
        {upcoming.length === 0 && <div className="calc-empty">No reminders yet. Type one above and press ↩.</div>}
        {upcoming.map((r, i) => (
          <ReminderRow key={r.id} r={r} now={now} selected={i === sel} onSelect={() => setSel(i)} />
        ))}
      </div>

      {done.length > 0 && (
        <>
          <button className="rem-section-head toggle" onClick={() => setShowDone((v) => !v)}>
            {showDone ? '▾' : '▸'} Done <span className="count">{done.length}</span>
          </button>
          {showDone && (
            <div className="rem-list done">
              {done.slice(0, 30).map((r) => (
                <ReminderRow key={r.id} r={r} now={now} selected={false} onSelect={() => {}} />
              ))}
            </div>
          )}
        </>
      )}

      <div className="cal-foot">
        <kbd>↩</kbd> add · <kbd>↓</kbd> to the list, then <kbd>j</kbd>/<kbd>k</kbd> move · <kbd>↩</kbd> test the alert · <kbd>e</kbd> edit · <kbd>⌫</kbd> delete · <kbd>Esc</kbd> back
      </div>
    </div>
  )
}

function ReminderRow({ r, now, selected, onSelect }: { r: Reminder; now: number; selected: boolean; onSelect: () => void }) {
  const due = dueAt(r)
  return (
    <div className={`rem-row ${selected ? 'selected' : ''} ${r.alerting ? 'alerting' : ''} ${r.status}`} onClick={onSelect}>
      <span className="rem-icon">{r.alerting ? <BellRing size={15} /> : <AlarmClock size={15} />}</span>
      <span className="rem-main">
        <span className="rem-title">{r.title}</span>
        <span className="rem-when">
          {r.status === 'done' ? `Done${r.firedAt ? ` · went off ${whenLabel(r.firedAt)}` : ''}${r.handledWhileClosed ? ' (while noteit was closed)' : ''}` : whenLabel(due)}
          {r.snoozedUntil && r.status === 'pending' && ' · snoozed'}
        </span>
      </span>
      {r.repeat !== 'none' && (
        <span className="rem-badge" title={REPEAT_LABELS[r.repeat]}>
          <RepeatIcon size={11} /> {REPEAT_LABELS[r.repeat]}
        </span>
      )}
      {r.status === 'pending' && <span className="rem-countdown">{r.alerting ? 'now' : countdown(due - now)}</span>}
      {r.status === 'pending' && (
        <button className="icon-btn tiny" title="Test the alert (↩)" onClick={(e) => (e.stopPropagation(), api().test(r.id))}>
          <Play size={11} />
        </button>
      )}
      <button className="icon-btn tiny danger-hover" title="Delete (⌫)" onClick={(e) => (e.stopPropagation(), api().remove(r.id))}>
        <Trash2 size={11} />
      </button>
    </div>
  )
}
