import { format } from 'date-fns'
import { alignRange, days, units } from '@shared/gantt'
import { parseLocalDate } from '@shared/todos'
import type { Resolution } from '@shared/types'
import { today } from '../lib/dates'

export interface StripBar {
  id: string
  start: string
  end: string
  label: string
  /** Row index for stacked layouts (0 = single band) */
  row?: number
  /** Initiative colour token (indigo, teal…) */
  color?: string
}

export interface StripMark {
  id: string
  date: string
  label: string
  kind: 'milestone' | 'release'
  /** Milestone colour token (amber, red…) */
  color?: string
}

const long = (d: string) => format(parseLocalDate(d), 'MMM d, yyyy')

/** A compact, full-width timeline: bars, milestone diamonds, today and release markers. */
export function TimelineStrip({
  start,
  end,
  resolution,
  bars,
  marks,
  rows = 1,
  onClick,
  rowLabels
}: {
  start: string
  end: string
  resolution: Resolution
  bars: StripBar[]
  marks: StripMark[]
  rows?: number
  onClick?: () => void
  rowLabels?: string[]
}) {
  const range = alignRange(start, end, resolution)
  const total = days(range.start, range.end) + 1
  const pct = (d: string) => `${(Math.max(0, Math.min(total, days(range.start, d))) / total) * 100}%`
  const width = (s: string, e: string) => `${(Math.max(1, Math.min(total, days(range.start, e) + 1) - Math.max(0, days(range.start, s))) / total) * 100}%`
  const cols = units(start, end, resolution)
  const day = today()
  const showLabels = cols.length <= 16
  const ROW_H = rows > 1 ? 22 : 18

  return (
    <div className={`strip ${onClick ? 'clickable' : ''} ${rowLabels ? 'with-labels' : ''}`} onClick={onClick} title={onClick ? 'Open Planning' : undefined}>
      {rowLabels && (
        <div className="strip-labels" style={{ paddingTop: 20 }}>
          {rowLabels.map((l, i) => (
            <div key={i} className="strip-label" style={{ height: ROW_H }}>
              {l}
            </div>
          ))}
        </div>
      )}
      <div className="strip-main">
        <div className="strip-scale">
          {cols.map((u) => (
            <span key={u.start} className="strip-unit" style={{ left: pct(u.start), width: `${(u.days / total) * 100}%` }}>
              {showLabels ? `${u.label}${resolution !== 'weeks' && (u.label === 'Jan' || u.label === 'Q1' || u === cols[0]) ? ` ’${u.group.slice(2)}` : ''}` : ''}
            </span>
          ))}
        </div>
        <div className="strip-track" style={{ height: rows * ROW_H + 8 }}>
          {cols.map((u) => (
            <span key={u.start} className="strip-line" style={{ left: pct(u.start) }} />
          ))}
          {bars.map((b) => (
            <span
              key={b.id}
              className={`strip-bar ${b.color ? `c-${b.color}` : ''}`}
              style={{ left: pct(b.start), width: width(b.start, b.end), top: 4 + (b.row ?? 0) * ROW_H, height: ROW_H - 6 }}
              title={`${b.label}\n${long(b.start)} – ${long(b.end)}`}
            />
          ))}
          {marks.map((m) => (
            <span
              key={m.id}
              className={`strip-mark ${m.kind} ${m.color ? `m-${m.color}` : ''} ${m.date < day ? 'past' : ''}`}
              style={{ left: pct(m.date) }}
              title={`${m.kind === 'release' ? 'Release' : m.label} · ${long(m.date)}`}
            />
          ))}
          {day >= range.start && day <= range.end && <span className="strip-today" style={{ left: pct(day) }} title={`Today · ${long(day)}`} />}
        </div>
      </div>
    </div>
  )
}
