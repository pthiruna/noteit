import { format } from 'date-fns'
import { FolderKanban, Flag } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { alignRange, autoResolution, days, RESOLUTION_LABELS, unitGroups, units, type DomainRollup } from '@shared/gantt'
import { parseLocalDate } from '@shared/todos'
import type { Resolution } from '@shared/types'
import { today } from '../lib/dates'
import { useApp } from '../store/app'
import { useDirectory } from '../store/directory'
import { LinkIcon, TagChips } from './TagChips'

const long = (d: string) => format(parseLocalDate(d), 'EEE, MMM d, yyyy')
const short = (d: string) => format(parseLocalDate(d), 'MMM d')
/** Narrowest a day may get so each unit's label still fits */
const MIN_PX: Record<Resolution, number> = {
  weeks: 6,
  months: 1.2,
  quarters: 0.45
}
const NAME_W = 240

/** Kept for the session, so moving between domains keeps the chosen scale */
let chosen: 'auto' | Resolution = 'auto'

/** Open a project, optionally on its Planning section */
export function openProject(id: string, planning = false) {
  useApp.getState().updateSettings({ projectSection: planning ? 'planning' : 'summary' })
  useDirectory.getState().select('projects', id)
}

type Row = { key: string; kind: 'project' | 'initiative'; projectId: string }

/** Every project in a domain with its initiatives, on one read-only chart scaled to fit. */
export function RollupGantt({ rollup }: { rollup: DomainRollup }) {
  const [scale, setScale] = useState<'auto' | Resolution>(chosen)
  const [width, setWidth] = useState(800)
  const [sel, setSel] = useState(0)
  const ref = useRef<HTMLDivElement>(null)
  const day = today()

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => setWidth(el.clientWidth))
    ro.observe(el)
    setWidth(el.clientWidth)
    return () => ro.disconnect()
  }, [])

  const span = rollup.range!
  const res: Resolution = scale === 'auto' ? autoResolution(span.start, span.end) : scale
  const range = alignRange(span.start, span.end, res)
  const cols = useMemo(() => units(span.start, span.end, res), [span.start, span.end, res])
  const groups = useMemo(() => unitGroups(cols), [cols])
  const totalDays = cols.reduce((s, u) => s + u.days, 0)
  const px = Math.max(MIN_PX[res], (width - NAME_W - 2) / totalDays)
  const chartW = totalDays * px
  const x = (d: string) => days(range.start, d) * px
  const w = (a: string, b: string) => (days(a, b) + 1) * px

  const rows: Row[] = rollup.projects.flatMap((p) => [
    { key: p.id, kind: 'project' as const, projectId: p.id },
    ...p.initiatives.map((i) => ({
      key: `${p.id}:${i.initiative.id}`,
      kind: 'initiative' as const,
      projectId: p.id
    }))
  ])
  const open = (r: Row | undefined) => r && openProject(r.projectId, r.kind === 'initiative')
  const pick = (s: 'auto' | Resolution) => {
    chosen = s
    setScale(s)
  }

  const onKey = (e: React.KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return
    if (e.key === 'j' || e.key === 'ArrowDown') setSel((s) => Math.min(rows.length - 1, s + 1))
    else if (e.key === 'k' || e.key === 'ArrowUp') setSel((s) => Math.max(0, s - 1))
    else if (e.key === 'Enter') open(rows[sel])
    else if (e.key === 'a') pick('auto')
    else if (e.key === 'w') pick('weeks')
    else if (e.key === 'm') pick('months')
    else if (e.key === 'q') pick('quarters')
    else return
    e.preventDefault()
    e.stopPropagation()
  }

  let rowIndex = -1
  const rowProps = (key: string) => {
    rowIndex++
    const i = rowIndex
    return {
      'data-row': key,
      className: sel === i ? 'selected' : '',
      onMouseDown: () => setSel(i)
    }
  }

  return (
    <div className="rollup">
      <div className="gantt-toolbar">
        <span className="gantt-label">Scale</span>
        <div className="rollup-scale" role="radiogroup" aria-label="Scale">
          {(['auto', 'weeks', 'months', 'quarters'] as const).map((s) => (
            <button key={s} className={scale === s ? 'active' : ''} onClick={() => pick(s)} title={`${s === 'auto' ? 'Fit everything' : RESOLUTION_LABELS[s]} (${s[0].toUpperCase()})`}>
              {s === 'auto' ? `Auto · ${RESOLUTION_LABELS[res]}` : RESOLUTION_LABELS[s]}
            </button>
          ))}
        </div>
        <span className="grow" />
        <span className="gantt-label">
          {long(span.start)} – {long(span.end)}
        </span>
      </div>

      <div className="gantt-scroll rollup-scroll" ref={ref} tabIndex={0} id="rollup-gantt" onKeyDown={onKey}>
        <div
          className="gantt-grid"
          style={{
            width: NAME_W + chartW,
            ['--name-w' as string]: `${NAME_W}px`
          }}
        >
          <div className="gantt-head">
            <div className="gantt-corner">Project · Initiative</div>
            <div className="gantt-scale" style={{ width: chartW }}>
              <div className="gantt-groups">
                {groups.map((g) => (
                  <div key={g.offset} className="gantt-group" style={{ left: g.offset * px, width: g.days * px }}>
                    <span>{g.label}</span>
                  </div>
                ))}
              </div>
              <div className="gantt-units">
                {cols.map((u) => (
                  <div key={u.start} className="gantt-unit" style={{ left: u.offset * px, width: u.days * px }} title={`${u.label} · ${long(u.start)}`}>
                    <span>{u.days * px >= 22 ? u.label : ''}</span>
                    {u.sub && u.days * px > 54 && <small>{u.sub}</small>}
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="gantt-body">
            <div className="gantt-lines" style={{ left: NAME_W, width: chartW }}>
              {cols.map((u) => (
                <div key={u.start} className="gantt-line" style={{ left: u.offset * px }} />
              ))}
              {day >= range.start && day <= range.end && <div className="gantt-today" style={{ left: x(day) + px / 2 }} title={`Today · ${long(day)}`} />}
            </div>

            {rollup.projects.map((p) => {
              const pp = rowProps(p.id)
              return (
                <div key={p.id} className="rollup-project">
                  <div {...pp} className={`gantt-row rollup-project-row ${pp.className}`} onClick={() => openProject(p.id)}>
                    <div className="gantt-name" title={`Open ${p.name}`}>
                      <FolderKanban size={13} className="rollup-project-icon" />
                      <span className="gantt-init-name rollup-project-name">{p.name}</span>
                      <span className="gantt-task-dates">{p.total ? `${p.done}/${p.total}` : p.span ? '' : 'No plan yet'}</span>
                    </div>
                    <div className="gantt-track" style={{ width: chartW }}>
                      {p.span && (
                        <div
                          className="rollup-span"
                          style={{
                            left: x(p.span.start),
                            width: w(p.span.start, p.span.end)
                          }}
                          title={`${p.name}: ${long(p.span.start)} – ${long(p.span.end)}`}
                        />
                      )}
                      {p.releaseDate && p.releaseDate >= range.start && p.releaseDate <= range.end && (
                        <span
                          className={`rollup-release ${x(p.releaseDate) > chartW - 120 ? 'flip' : ''}`}
                          style={{ left: x(p.releaseDate) + px / 2 }}
                          title={`${p.name} release · ${long(p.releaseDate)}`}
                        >
                          <Flag size={11} /> <span>Release {short(p.releaseDate)}</span>
                        </span>
                      )}
                    </div>
                  </div>
                  {p.initiatives.map((i) => {
                    const props = rowProps(`${p.id}:${i.initiative.id}`)
                    const late = p.releaseDate && i.end && i.end > p.releaseDate
                    return (
                      <div key={i.initiative.id} {...props} className={`gantt-row rollup-init-row c-${i.initiative.color} ${props.className}`} onClick={() => openProject(p.id, true)}>
                        <div className="gantt-name" title={`${i.initiative.name} — open ${p.name}’s plan`}>
                          <span className="swatch static" />
                          <span className="gantt-task-name">{i.initiative.name}</span>
                          <TagChips tags={(i.initiative.tagIds ?? []).map((id) => ({ id }))} max={1} />
                          <LinkIcon url={i.initiative.url} label={i.initiative.name} />
                          <span className="gantt-task-dates">{i.total ? `${i.done}/${i.total}` : '0 tasks'}</span>
                        </div>
                        <div className="gantt-track" style={{ width: chartW }}>
                          {i.start && i.end && (
                            <div
                              className={`gantt-bar ${i.status === 'finished' ? 'done' : i.start <= day ? 'active' : ''} ${late ? 'late' : ''}`}
                              style={{
                                left: x(i.start),
                                width: w(i.start, i.end)
                              }}
                              title={`${p.name} › ${i.initiative.name}\n${long(i.start)} – ${long(i.end)} · ${i.done}/${i.total} tasks done${late ? '\nEnds after the release date' : ''}`}
                            >
                              <span
                                className="gantt-bar-label"
                                style={
                                  w(i.start, i.end) < 90
                                    ? {
                                        left: '100%',
                                        marginLeft: 6,
                                        color: 'var(--text)'
                                      }
                                    : undefined
                                }
                              >
                                {i.initiative.name}
                                {i.total ? ` · ${i.done}/${i.total}` : ''}
                              </span>
                            </div>
                          )}
                          {i.milestones.map((m) => (
                            <span key={m.id} className={`gantt-ms m-${m.color ?? 'amber'} rollup-ms`} style={{ left: x(m.date) + px / 2 }}>
                              <span className={`gantt-diamond ${m.date < day ? 'past' : ''}`} title={`◆ ${m.name} · ${long(m.date)}`} />
                            </span>
                          ))}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )
            })}
          </div>
        </div>
      </div>
      <div className="gantt-foot">
        Click a project to open it, an initiative to open its plan · in the chart: <kbd>j</kbd>/<kbd>k</kbd> move · <kbd>↩</kbd> open · <kbd>A</kbd> <kbd>W</kbd> <kbd>M</kbd> <kbd>Q</kbd> scale
      </div>
    </div>
  )
}
