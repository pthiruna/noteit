import { useEffect } from 'react'
import { DayPicker } from 'react-day-picker'
import 'react-day-picker/style.css'
import { localDate, parseLocalDate } from '@shared/todos'
import { Popover } from '../components/ui'
import { nextWeek, today, tomorrow } from '../lib/dates'

interface Props {
  anchor: DOMRect
  value?: string
  onPick: (date: string | undefined) => void
  onClose: () => void
}

/** Calendar popover with quick picks. Keys: t today, m tomorrow, w next week, x clear, arrows move. */
export function DatePopover({ anchor, value, onPick, onClose }: Props) {
  const selected = value ? parseLocalDate(value) : undefined
  const quick: [string, string, () => string | undefined][] = [
    ['Today', 't', today],
    ['Tomorrow', 'm', tomorrow],
    ['Next week', 'w', nextWeek],
    ['No date', 'x', () => undefined]
  ]

  // Quick keys work wherever focus is (the list keeps focus while the popover is open)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const q = quick.find(([, key]) => key === e.key)
      if (q) {
        e.preventDefault()
        e.stopPropagation()
        onPick(q[2]())
      }
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  })

  return (
    <Popover anchor={anchor} onClose={onClose} className="date-popover">
      <div>
        <div className="date-quick">
          {quick.map(([label, key, fn]) => (
            <button key={key} className="date-quick-btn" onClick={() => onPick(fn())}>
              {label}
              <kbd>{key}</kbd>
            </button>
          ))}
        </div>
        <DayPicker
          mode="single"
          selected={selected}
          defaultMonth={selected}
          onSelect={(d) => onPick(d ? localDate(d) : undefined)}
          weekStartsOn={1}
          showOutsideDays
          autoFocus
        />
      </div>
    </Popover>
  )
}
