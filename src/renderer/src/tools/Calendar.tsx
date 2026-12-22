import { addDays, addMonths, differenceInCalendarDays, format, isSameMonth } from 'date-fns'
import { AlarmClock, CalendarDays, CheckSquare, ChevronLeft, ChevronRight, Diamond, Flag, List } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { agenda, byDay, collectEvents, describeEvent, monthGrid, type CalendarEvent, type Sources } from '@shared/calendar'
import { localDate, parseLocalDate } from '@shared/todos'
import type { CalendarSettings } from '@shared/types'
import { today } from '../lib/dates'
import { focusById } from '../lib/editorBridge'
import { useApp } from '../store/app'
import { useDirectory } from '../store/directory'
import { useTodos } from '../store/todos'
import { useReminders } from '../store/reminders'

const DEFAULTS: CalendarSettings = { view: 'month', sources: { todos: true, milestones: true, releases: true, reminders: true }, showDone: false }
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const SOURCE_META: { key: keyof Sources; label: string; icon: typeof Flag; key1: string }[] = [
  { key: 'todos', label: 'Todos', icon: CheckSquare, key1: '1' },
  { key: 'milestones', label: 'Milestones', icon: Diamond, key1: '2' },
  { key: 'releases', label: 'Release dates', icon: Flag, key1: '3' },
  { key: 'reminders', label: 'Reminders', icon: AlarmClock, key1: '4' }
]

function relative(date: string, day: string): string {
  const d = differenceInCalendarDays(parseLocalDate(date), parseLocalDate(day))
  if (d === 0) return 'Today'
  if (d === 1) return 'Tomorrow'
  if (d === -1) return 'Yesterday'
  return d > 0 ? `in ${d} days` : `${-d} days ago`
}

/** Open what a calendar item points at */
function openEvent(e: CalendarEvent) {
  if (e.ref.type === 'todo') {
    const todos = useTodos.getState()
    useApp.getState().setTab('todos')
    todos.setView('all')
    if (useApp.getState().settings?.showCompleted === false && e.done) useApp.getState().updateSettings({ showCompleted: true })
    todos.select(e.ref.id)
    useTodos.setState({ detailId: e.ref.id })
    requestAnimationFrame(() => focusById('todo-list'))
  } else if (e.ref.type === 'reminder') {
    useApp.getState().updateSettings({ tool: 'reminders' })
    requestAnimationFrame(() => document.getElementById('rem-input')?.focus())
  } else {
    useApp.getState().updateSettings({ projectSection: e.ref.section })
    useDirectory.getState().goTo('projects', e.ref.id)
  }
}

const tip = (e: CalendarEvent) => describeEvent(e, format(parseLocalDate(e.date), 'EEE, MMM d, yyyy'))

/** Short context under the title: project · initiative (with its colour), or the list for plain todos */
function Context({ e, short = false }: { e: CalendarEvent; short?: boolean }) {
  // Month cells are narrow: project · initiative only (the task is in the tooltip and the agenda)
  const text = short && e.project ? [e.project, e.initiative].filter(Boolean).join(' · ') : e.sub
  if (!text) return null
  return (
    <span className={`cal-context ${e.initiativeColor ? `c-${e.initiativeColor}` : ''}`}>
      {e.initiativeColor && <span className="cal-init-dot" />}
      {text}
    </span>
  )
}

function EventChip({ e }: { e: CalendarEvent }) {
  return (
    <button
      className={`cal-event kind-${e.kind} ${e.color ? `m-${e.color}` : ''} ${e.done ? 'done' : ''} ${e.priority ? `p${e.priority}` : ''}`}
      title={tip(e)}
      onClick={(ev) => {
        ev.stopPropagation()
        openEvent(e)
      }}
    >
      <span className="cal-event-line">
        <span className="cal-dot" />
        <span className="cal-event-title">{e.title}</span>
      </span>
      {(e.kind !== 'todo' || e.project) && <Context e={e} short />}
    </button>
  )
}

/** Tools › Calendar: milestones from every project, dated todos and release dates, by month or as an agenda. */
export function Calendar() {
  const settings = useApp((s) => s.settings?.calendar ?? DEFAULTS)
  const todos = useTodos((s) => s.data.todos)
  const domains = useDirectory((s) => s.domains)
  const reminders = useReminders((s) => s.list)
  const categories = useTodos((s) => s.data.categories)
  const projects = useDirectory((s) => s.projects)
  const day = today()
  const [cursor, setCursor] = useState(day) // focused date (month shown / agenda start)
  const rootRef = useRef<HTMLDivElement>(null)

  const update = (patch: Partial<CalendarSettings>) => useApp.getState().updateSettings({ calendar: { ...settings, ...patch } })
  const isOn = (k: keyof Sources) => settings.sources[k] !== false
  const toggleSource = (k: keyof Sources) => update({ sources: { ...settings.sources, [k]: !isOn(k) } })

  const events = useMemo(() => collectEvents({ todos, categories, projects, domains, reminders }, settings.sources, settings.showDone), [todos, categories, projects, domains, reminders, settings.sources, settings.showDone])
  const days = useMemo(() => byDay(events), [events])
  const c = parseLocalDate(cursor)
  const grid = useMemo(() => monthGrid(c.getFullYear(), c.getMonth()), [c.getFullYear(), c.getMonth()])
  const ag = useMemo(() => agenda(events, cursor, 60, day), [events, cursor, day])
  const [expanded, setExpanded] = useState<string | null>(null)

  const move = (n: number) => setCursor((d) => localDate(settings.view === 'month' ? addMonths(parseLocalDate(d), n) : addDays(parseLocalDate(d), n * 7)))

  const onKey = (e: React.KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).tagName === 'INPUT') return
    switch (e.key) {
      case 'h':
      case 'ArrowLeft':
        move(-1)
        break
      case 'l':
      case 'ArrowRight':
        move(1)
        break
      case 't':
        setCursor(day)
        break
      case 'v':
        update({ view: settings.view === 'month' ? 'agenda' : 'month' })
        break
      case '1':
      case '2':
      case '3':
      case '4':
        toggleSource(SOURCE_META[Number(e.key) - 1].key)
        break
      default:
        return
    }
    e.preventDefault()
  }

  useEffect(() => {
    rootRef.current?.focus()
  }, [])

  const title = settings.view === 'month' ? format(c, 'MMMM yyyy') : `${format(c, 'MMM d')} – ${format(addDays(c, 59), 'MMM d, yyyy')}`

  return (
    <div className="calendar" id="calendar" ref={rootRef} tabIndex={0} onKeyDown={onKey}>
      <div className="cal-toolbar">
        <div className="cal-nav">
          <button className="icon-btn" title="Previous (h)" onClick={() => move(-1)}>
            <ChevronLeft size={16} />
          </button>
          <button className="btn small" title="Today (t)" onClick={() => setCursor(day)}>
            Today
          </button>
          <button className="icon-btn" title="Next (l)" onClick={() => move(1)}>
            <ChevronRight size={16} />
          </button>
        </div>
        <h2 className="cal-title">{title}</h2>
        <span className="grow" />
        <div className="cal-sources">
          {SOURCE_META.map(({ key, label, icon: Icon, key1 }) => (
            <button key={key} id={`cal-src-${key}`} className={`cal-source src-${key} ${isOn(key) ? 'on' : ''}`} onClick={() => toggleSource(key)} title={`Show / hide ${label.toLowerCase()} (${key1})`}>
              <Icon size={12} /> {label}
            </button>
          ))}
          <label className="cal-done" title="Show completed todos">
            <input type="checkbox" checked={settings.showDone} onChange={(e) => update({ showDone: e.target.checked })} /> Done
          </label>
        </div>
        <div className="segmented text" id="cal-view">
          <button className={settings.view === 'month' ? 'active' : ''} onClick={() => update({ view: 'month' })} title="Month (v)">
            <CalendarDays size={12} /> Month
          </button>
          <button className={settings.view === 'agenda' ? 'active' : ''} onClick={() => update({ view: 'agenda' })} title="Agenda (v)">
            <List size={12} /> Agenda
          </button>
        </div>
      </div>

      {settings.view === 'month' ? (
        <div className="cal-month">
          {WEEKDAYS.map((w) => (
            <div key={w} className="cal-weekday">
              {w}
            </div>
          ))}
          {grid.map((d) => {
            const list = days.get(d) ?? []
            const open = expanded === d
            const shown = open ? list : list.slice(0, 3)
            const date = parseLocalDate(d)
            return (
              <div key={d} className={`cal-day ${isSameMonth(date, c) ? '' : 'other'} ${d === day ? 'today' : ''} ${d < day ? 'past' : ''} ${open ? 'expanded' : ''}`} data-date={d}>
                <div className="cal-day-num">{date.getDate() === 1 ? format(date, 'MMM d') : date.getDate()}</div>
                <div className="cal-day-events">
                  {shown.map((e) => (
                    <EventChip key={e.id} e={e} />
                  ))}
                  {list.length > 3 && (
                    <button className="cal-more" onClick={() => setExpanded(open ? null : d)}>
                      {open ? 'Show less' : `+${list.length - 3} more`}
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      ) : (
        <div className="cal-agenda">
          {ag.overdue.length > 0 && (
            <div className="agenda-day overdue">
              <div className="agenda-date">
                <span className="agenda-dow">Overdue</span>
                <span className="agenda-rel">{ag.overdue.length} todo{ag.overdue.length === 1 ? '' : 's'}</span>
              </div>
              <div className="agenda-events">
                {ag.overdue.map((e) => (
                  <AgendaRow key={e.id} e={e} day={day} showDate />
                ))}
              </div>
            </div>
          )}
          {ag.days.length === 0 && ag.overdue.length === 0 && <div className="cal-empty">Nothing in the next 60 days{Object.values(settings.sources).some((v) => !v) ? ' for the sources shown' : ''}.</div>}
          {ag.days.map(({ date, events: list }) => (
            <div key={date} className={`agenda-day ${date === day ? 'today' : ''}`}>
              <div className="agenda-date">
                <span className="agenda-dow">{format(parseLocalDate(date), 'EEE')}</span>
                <span className="agenda-num">{format(parseLocalDate(date), 'MMM d')}</span>
                <span className="agenda-rel">{relative(date, day)}</span>
              </div>
              <div className="agenda-events">
                {list.map((e) => (
                  <AgendaRow key={e.id} e={e} day={day} />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
      <div className="cal-foot">
        <kbd>h</kbd>
        <kbd>l</kbd> previous / next · <kbd>t</kbd> today · <kbd>v</kbd> month / agenda · <kbd>1</kbd>
        <kbd>2</kbd>
        <kbd>3</kbd>
        <kbd>4</kbd> show / hide todos, milestones, release dates, reminders · click an item to open it
      </div>
    </div>
  )
}

function AgendaRow({ e, day, showDate = false }: { e: CalendarEvent; day: string; showDate?: boolean }) {
  const Icon = e.kind === 'todo' ? CheckSquare : e.kind === 'milestone' ? Diamond : e.kind === 'reminder' ? AlarmClock : Flag
  return (
    <button className={`agenda-event kind-${e.kind} ${e.color ? `m-${e.color}` : ''} ${e.done ? 'done' : ''}`} onClick={() => openEvent(e)} title={tip(e)}>
      <Icon size={13} className="agenda-icon" />
      <span className="agenda-title">{e.title}</span>
      <Context e={e} />
      {e.kind === 'milestone' && <span className="agenda-tag">milestone</span>}
      {e.kind === 'todo' && e.project && <span className="agenda-tag">todo · {e.list}</span>}
      {showDate && <span className="agenda-when">{relative(e.date, day)}</span>}
    </button>
  )
}
