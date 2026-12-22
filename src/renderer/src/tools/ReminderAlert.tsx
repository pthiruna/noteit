import { AlarmClock, Check, Clock } from 'lucide-react'
import { useEffect, useState } from 'react'
import { countdown, dueAt, parseReminder, type Reminder } from '@shared/reminders'
import { whenLabel } from './Reminders'

const api = () => window.api.reminders

/** The reminder alert window (#alert): always on top, keys ↩ done, 1/2/3 snooze 5/10/60 min, S snooze until… */
export function ReminderAlert() {
  const [items, setItems] = useState<Reminder[]>([])
  const [until, setUntil] = useState<string | null>(null)

  useEffect(() => {
    document.documentElement.classList.add('float-root')
    void api().alerting().then(setItems)
    return api().onChanged((list) => setItems(list.filter((r) => r.alerting)))
  }, [])

  const top = items[0]
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!top || until !== null || e.metaKey || e.ctrlKey) return
      if (e.key === 'Enter') void api().done(top.id)
      else if (e.key === '1') void api().snooze(top.id, 5)
      else if (e.key === '2') void api().snooze(top.id, 10)
      else if (e.key === '3') void api().snooze(top.id, 60)
      else if (e.key.toLowerCase() === 's') setUntil('')
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [top?.id, until])

  if (!top) return <div className="rem-alert empty" />
  const late = Date.now() - dueAt(top)
  const parsedUntil = until ? parseReminder(until) : null

  return (
    <div className="rem-alert">
      <div className="rem-alert-head">
        <span className="rem-alert-icon">
          <AlarmClock size={20} />
        </span>
        <span className="rem-alert-time">
          {whenLabel(dueAt(top))}
          {late > 90_000 && <span className="rem-alert-late"> · late by {countdown(-late).replace(' ago', '')}</span>}
        </span>
        {items.length > 1 && <span className="rem-alert-more">+{items.length - 1} more</span>}
      </div>
      <div className="rem-alert-title">{top.title}</div>
      {top.note && <div className="rem-alert-note">{top.note}</div>}

      {until === null ? (
        <div className="rem-alert-actions">
          <button className="btn primary" id="rem-done" autoFocus onClick={() => api().done(top.id)}>
            <Check size={14} /> Done <kbd>↩</kbd>
          </button>
          <button className="btn" title="Snooze 5 minutes" onClick={() => api().snooze(top.id, 5)}>
            5m <kbd>1</kbd>
          </button>
          <button className="btn" title="Snooze 10 minutes" onClick={() => api().snooze(top.id, 10)}>
            10m <kbd>2</kbd>
          </button>
          <button className="btn" title="Snooze 1 hour" onClick={() => api().snooze(top.id, 60)}>
            1h <kbd>3</kbd>
          </button>
          <button className="btn" title="Snooze until a time you type" onClick={() => setUntil('')}>
            <Clock size={13} /> <kbd>S</kbd>
          </button>
        </div>
      ) : (
        <div className="rem-alert-until">
          <input
            autoFocus
            value={until}
            placeholder="Snooze until… 3pm, in 45 min, tomorrow 9am"
            onChange={(e) => setUntil(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setUntil(null)
              else if (e.key === 'Enter' && parsedUntil) {
                void api().snooze(top.id, Math.max(1, Math.round((parsedUntil.at - Date.now()) / 60_000)))
                setUntil(null)
              }
            }}
          />
          <span className="rem-alert-hint">{parsedUntil ? whenLabel(parsedUntil.at) : 'Esc to go back'}</span>
        </div>
      )}
    </div>
  )
}
