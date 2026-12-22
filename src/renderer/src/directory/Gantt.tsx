import { format } from 'date-fns'
import { ArrowDown, ArrowUp, Calendar, CalendarRange, ChevronRight, Diamond, Download, Flag, Layers, Link2, Pencil, Plus, Tag as TagIcon, Trash2 } from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  alignRange,
  cleanPlan,
  DAY_PX,
  days,
  fitRange,
  INITIATIVE_COLORS,
  INITIATIVE_ORDER,
  initiativeMatches,
  initiativeStats,
  matchesTags,
  MILESTONE_COLORS,
  MILESTONE_ORDER,
  moveTask,
  newInitiative,
  newMilestone,
  newPlan,
  newTask,
  nextInitiativeColor,
  parseTypedDate,
  planTagIds,
  RESOLUTION_LABELS,
  RESOLUTIONS,
  resizeTask,
  shift,
  snap,
  snapDays,
  taskTags,
  tasksByInitiative,
  unitGroups,
  units
} from '@shared/gantt'
import { parseLocalDate } from '@shared/todos'
import type { InitiativeColor, Milestone, MilestoneColor, Plan, PlanInitiative, PlanTask, Project, Resolution } from '@shared/types'
import { Popover } from '../components/ui'
import { today } from '../lib/dates'
import { planBridge } from '../lib/planBridge'
import { confirmAction, toast, useApp } from '../store/app'
import { useDirectory } from '../store/directory'
import { DatePopover } from '../todos/DatePopover'
import { InitiativeDocButton, LinkIcon, LinkPopover, TagChips, TagFilter, TagPicker } from './TagChips'
import { exportProjectsCsv } from './exportCsv'

const short = (d: string) => format(parseLocalDate(d), 'MMM d')
const long = (d: string) => format(parseLocalDate(d), 'MMM d, yyyy')

type Drag =
  | { kind: 'task'; id: string; mode: 'move' | 'start' | 'end'; x0: number; orig: PlanTask; moved: boolean }
  | { kind: 'milestone'; id: string; x0: number; orig: string; moved: boolean; anchor: DOMRect }

type Selected = { kind: 'initiative' | 'task'; id: string } | null
type DateTarget = { anchor: DOMRect; value?: string; onPick: (d: string) => void }

/** A date you can type ("Mar 1 2027", "2027-03-01", "21dec", "+30"…) or pick from a calendar */
function DateInput({ id, value, onCommit, onPick }: { id: string; value: string; onCommit: (d: string) => void; onPick: (anchor: DOMRect) => void }) {
  const [text, setText] = useState(long(value))
  const [bad, setBad] = useState(false)
  useEffect(() => {
    setText(long(value))
    setBad(false)
  }, [value])
  const commit = () => {
    const d = parseTypedDate(text, today())
    if (!d) return setBad(true)
    setBad(false)
    if (d !== value) onCommit(d)
    else setText(long(value))
  }
  return (
    <span className={`date-input ${bad ? 'bad' : ''}`}>
      <input
        id={id}
        value={text}
        spellCheck={false}
        title="Type a date (Mar 1 2027, 2027-03-01, 21dec, +30…) or use the calendar"
        onChange={(e) => {
          setText(e.target.value)
          setBad(false)
        }}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            commit()
          } else if (e.key === 'Escape') {
            e.preventDefault()
            e.stopPropagation()
            setText(long(value))
            setBad(false)
            ;(e.target as HTMLInputElement).blur()
          }
        }}
      />
      <button className="icon-btn tiny" title="Pick from calendar" onClick={(e) => onPick(e.currentTarget.getBoundingClientRect())}>
        <Calendar size={12} />
      </button>
    </span>
  )
}

/** Planning section: initiatives → tasks → milestones on a Gantt chart. Edit, then save or cancel. */
export function Gantt({ project }: { project: Project }) {
  const saved = project.plan
  const defaultResolution = useApp((s) => s.settings?.defaultResolution ?? 'months')
  const [draft, setDraft] = useState<Plan | null>(null)
  const editing = draft !== null
  const plan = draft ?? saved
  const [datePick, setDatePick] = useState<DateTarget | null>(null)
  const [drag, setDrag] = useState<Drag | null>(null)
  const [msEdit, setMsEdit] = useState<{ id: string; anchor: DOMRect } | null>(null)
  const [colorEdit, setColorEdit] = useState<{ id: string; anchor: DOMRect } | null>(null)
  /** Tag picker / link editor for an initiative or task row */
  const [tagEdit, setTagEdit] = useState<{ kind: 'initiative' | 'task'; id: string; anchor: DOMRect } | null>(null)
  const [linkEdit, setLinkEdit] = useState<{ kind: 'initiative' | 'task'; id: string; anchor: DOMRect } | null>(null)
  /** Highlight rows with any of these tags (others dim) */
  const [tagFilter, setTagFilter] = useState<string[]>([])
  const [selected, setSelected] = useState<Selected>(null)
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const [width, setWidth] = useState(800)
  const scrollRef = useRef<HTMLDivElement>(null)
  const savePlan = useDirectory.getState().savePlan
  const day = today()

  // Another project: drop unsaved changes, like Cancel
  useEffect(() => {
    setDraft(null)
    setSelected(null)
    setMsEdit(null)
  }, [project.id])

  useLayoutEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setWidth(el.clientWidth))
    ro.observe(el)
    setWidth(el.clientWidth)
    return () => ro.disconnect()
  }, [plan !== undefined])

  const dirty = editing && JSON.stringify(draft) !== JSON.stringify(saved)
  /** Range/resolution changes: into the draft while editing, otherwise saved right away */
  const change = (next: Plan) => (editing ? setDraft(next) : savePlan(project.id, next))
  const update = (fn: (p: Plan) => Plan) => setDraft((p) => (p ? fn(p) : p))

  // ── Actions (also reachable from the global shortcuts through planBridge) ──
  const ensureDraft = (): Plan => {
    if (draft) return draft
    const fresh = saved ? structuredClone(saved) : newPlan(day, defaultResolution)
    setDraft(fresh)
    return fresh
  }
  const startEdit = () => {
    const p = ensureDraft()
    if (!saved) {
      // New plan: name the first initiative straight away
      setSelected({ kind: 'initiative', id: p.initiatives[0].id })
      focusLater(`[data-init-input="${p.initiatives[0].id}"]`)
    }
  }
  const cancel = async () => {
    if (dirty && !(await confirmAction({ title: 'Discard plan changes?', confirmLabel: 'Discard', danger: true }))) return
    setDraft(null)
    setMsEdit(null)
  }
  const save = () => {
    if (!draft) return
    savePlan(project.id, cleanPlan(fitRange(draft)))
    setDraft(null)
    setMsEdit(null)
    toast('Plan saved')
  }
  const addInitiative = () => {
    const base = ensureDraft()
    const init = newInitiative(`Initiative ${base.initiatives.length + 1}`, nextInitiativeColor(base))
    setDraft((p) => ({ ...(p ?? base), initiatives: [...(p ?? base).initiatives, init] }))
    setSelected({ kind: 'initiative', id: init.id })
    focusLater(`[data-init-input="${init.id}"]`)
  }
  const targetInitiative = (p: Plan): string | undefined => {
    if (selected?.kind === 'initiative' && p.initiatives.some((i) => i.id === selected.id)) return selected.id
    if (selected?.kind === 'task') return p.tasks.find((t) => t.id === selected.id)?.initiativeId
    return p.initiatives[p.initiatives.length - 1]?.id
  }
  const addTask = (initOverride?: string) => {
    let base = ensureDraft()
    let initId = initOverride ?? targetInitiative(base)
    if (!initId) {
      const init = newInitiative('Initiative 1', nextInitiativeColor(base))
      base = { ...base, initiatives: [...base.initiatives, init] }
      initId = init.id
    }
    const siblings = base.tasks.filter((t) => t.initiativeId === initId)
    const after = selected?.kind === 'task' ? siblings.find((t) => t.id === selected.id) : siblings[siblings.length - 1]
    const from = after ? shift(after.end, 1) : base.start <= day && day <= base.end ? day : base.start
    const t = newTask(from, base.resolution, initId, `Task ${base.tasks.length + 1}`)
    const tasks = [...base.tasks]
    const idx = after ? tasks.findIndex((x) => x.id === after.id) + 1 : tasks.length
    tasks.splice(idx, 0, t)
    setDraft(fitRange({ ...base, tasks }))
    setCollapsed((c) => {
      const n = new Set(c)
      n.delete(initId!)
      return n
    })
    setSelected({ kind: 'task', id: t.id })
    focusLater(`[data-task-input="${t.id}"]`)
  }
  const addMilestone = (taskId?: string) => {
    const base = ensureDraft()
    const task =
      base.tasks.find((t) => t.id === (taskId ?? (selected?.kind === 'task' ? selected.id : ''))) ??
      [...base.tasks].reverse().find((t) => t.initiativeId === targetInitiative(base))
    if (!task) {
      toast('Add a task first: milestones sit on a task')
      return
    }
    const m = newMilestone(task.end, task.id, `Milestone ${base.milestones.length + 1}`)
    setDraft(fitRange({ ...base, milestones: [...base.milestones, m] }))
    setSelected({ kind: 'task', id: task.id })
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const el = document.querySelector<HTMLElement>(`[data-ms="${m.id}"]`)
        if (el) setMsEdit({ id: m.id, anchor: el.getBoundingClientRect() })
        focusLater('#ms-name')
      })
    )
  }

  // Register for the global shortcuts every render (closures stay current)
  /** Open the tag picker or link editor for the selected row (⌘⇧T / ⌘⇧U) */
  const openRowEditor = (which: 'tags' | 'link') => {
    if (!editing || !selected) return
    const sel = selected.kind === 'task' ? `[data-task="${selected.id}"] .gantt-name` : `[data-init="${selected.id}"] .gantt-name`
    const anchor = document.querySelector(sel)?.getBoundingClientRect()
    if (!anchor) return
    const target = { kind: selected.kind, id: selected.id, anchor }
    if (which === 'tags') setTagEdit(target)
    else setLinkEdit(target)
  }
  planBridge.current = {
    projectId: project.id,
    editing,
    startEdit,
    addInitiative,
    addTask: () => addTask(),
    addMilestone: () => addMilestone(),
    save,
    openTags: () => openRowEditor('tags'),
    openLink: () => openRowEditor('link')
  }
  useEffect(
    () => () => {
      if (planBridge.current?.projectId === project.id) planBridge.current = null
    },
    [project.id]
  )

  // Keys while editing: Esc cancels, ⌥↑/⌥↓ reorders, 1–5 / ⌥1–5 colour the open milestone
  useEffect(() => {
    if (!editing) return
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).tagName === 'INPUT' || (e.target as HTMLElement).tagName === 'SELECT'
      if (msEdit && /^Digit[1-5]$/.test(e.code) && (e.altKey || !typing) && !e.metaKey && !e.ctrlKey) {
        e.preventDefault()
        e.stopPropagation()
        updMilestone(msEdit.id, { color: MILESTONE_ORDER[Number(e.code.slice(5)) - 1] })
        return
      }
      if (e.altKey && !e.metaKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown') && selected) {
        e.preventDefault()
        e.stopPropagation()
        reorder(selected, e.key === 'ArrowUp' ? -1 : 1)
        return
      }
      if (e.key === 'Escape' && !e.defaultPrevented && !datePick && !msEdit && !colorEdit && !typing) {
        e.preventDefault()
        void cancel()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  })

  // ── Geometry ──
  const res: Resolution = plan?.resolution ?? defaultResolution
  const range = plan ? alignRange(plan.start, plan.end, res) : null
  const cols = useMemo(() => (plan ? units(plan.start, plan.end, res) : []), [plan?.start, plan?.end, res])
  const groups = useMemo(() => unitGroups(cols), [cols])
  const totalDays = cols.reduce((s, u) => s + u.days, 0)
  const usedTags = useMemo(() => planTagIds(plan ?? undefined), [plan])
  // Wider name column when rows carry tag chips (and room for the tag/link buttons while editing)
  const NAME_W = editing ? 470 : usedTags.length ? 310 : 240
  const filtering = tagFilter.some((id) => usedTags.includes(id))
  const px = totalDays ? Math.max(DAY_PX[res], (width - NAME_W - 2) / totalDays) : 1
  const chartW = totalDays * px
  const x = (date: string) => (range ? days(range.start, date) * px : 0)

  // ── Dragging bars and diamonds ──
  useEffect(() => {
    if (!drag || !draft) return
    const step = snapDays(res)
    const onMove = (e: PointerEvent) => {
      const delta = Math.round((e.clientX - drag.x0) / px / step) * step
      if (drag.kind === 'task') {
        const t = drag.mode === 'move' ? moveTask(drag.orig, delta) : resizeTask(drag.orig, drag.mode, delta)
        const snapped = res === 'quarters' && drag.mode !== 'move' ? { ...t, [drag.mode]: snap(t[drag.mode], res) } : t
        update((p) => ({ ...p, tasks: p.tasks.map((x) => (x.id === drag.id ? { ...x, start: snapped.start, end: snapped.end } : x)) }))
      } else {
        const date = snap(shift(drag.orig, delta), res)
        update((p) => ({ ...p, milestones: p.milestones.map((m) => (m.id === drag.id ? { ...m, date } : m)) }))
      }
      if (delta !== 0 && !drag.moved) setDrag({ ...drag, moved: true })
    }
    const onUp = () => {
      setDrag(null)
      if (drag.kind === 'milestone' && !drag.moved) setMsEdit({ id: drag.id, anchor: drag.anchor })
      update(fitRange)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp, { once: true })
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
  }, [drag, px, res])

  // Bring today into view when the chart first shows
  useEffect(() => {
    const el = scrollRef.current
    if (!el || !range || day < range.start || day > range.end) return
    el.scrollLeft = Math.max(0, x(day) - (width - NAME_W) / 3)
  }, [project.id, res])

  if (!plan) {
    return (
      <div className="gantt-empty">
        <CalendarRange size={34} strokeWidth={1.4} />
        <h3>No plan yet</h3>
        <p>
          A plan covers a year from today. Group the work into <b>initiatives</b>, add <b>tasks</b> to each, then mark <b>milestones</b> on the tasks.
        </p>
        <button className="btn primary" id="plan-create" onClick={startEdit}>
          <Plus size={14} /> Create a plan <kbd>⌘E</kbd>
        </button>
      </div>
    )
  }

  // ── Editing helpers ──
  const pickDate = (anchor: DOMRect, value: string, onPick: (d: string) => void) => setDatePick({ anchor, value, onPick })
  const updTask = (id: string, patch: Partial<PlanTask>) =>
    update((p) => fitRange({ ...p, tasks: p.tasks.map((t) => (t.id === id ? fixOrder({ ...t, ...patch }) : t)) }))
  const updInit = (id: string, patch: Partial<PlanInitiative>) => update((p) => ({ ...p, initiatives: p.initiatives.map((i) => (i.id === id ? { ...i, ...patch } : i)) }))
  function updMilestone(id: string, patch: Partial<Milestone>) {
    update((p) => fitRange({ ...p, milestones: p.milestones.map((m) => (m.id === id ? { ...m, ...patch } : m)) }))
  }
  function reorder(sel: NonNullable<Selected>, d: number) {
    update((p) => {
      if (sel.kind === 'initiative') {
        const list = [...p.initiatives]
        const i = list.findIndex((x) => x.id === sel.id)
        const j = i + d
        if (i < 0 || j < 0 || j >= list.length) return p
        ;[list[i], list[j]] = [list[j], list[i]]
        return { ...p, initiatives: list }
      }
      const t = p.tasks.find((x) => x.id === sel.id)
      if (!t) return p
      const siblings = p.tasks.filter((x) => x.initiativeId === t.initiativeId)
      const k = siblings.findIndex((x) => x.id === t.id) + d
      if (k < 0 || k >= siblings.length) return p
      const other = siblings[k]
      const list = [...p.tasks]
      const a = list.findIndex((x) => x.id === t.id)
      const b = list.findIndex((x) => x.id === other.id)
      ;[list[a], list[b]] = [list[b], list[a]]
      return { ...p, tasks: list }
    })
  }
  const deleteInitiative = async (init: PlanInitiative) => {
    const n = plan.tasks.filter((t) => t.initiativeId === init.id).length
    if (n && !(await confirmAction({ title: `Delete “${init.name}”?`, message: `Its ${n} task${n === 1 ? '' : 's'} and their milestones are deleted too.`, confirmLabel: 'Delete', danger: true }))) return
    update((p) => cleanPlan({ ...p, initiatives: p.initiatives.filter((i) => i.id !== init.id) }))
  }
  const toggle = (id: string) =>
    setCollapsed((c) => {
      const n = new Set(c)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })

  const msByTask = new Map<string, Milestone[]>()
  for (const m of [...plan.milestones].sort((a, b) => a.date.localeCompare(b.date))) msByTask.set(m.taskId, [...(msByTask.get(m.taskId) ?? []), m])
  const isSel = (kind: 'initiative' | 'task', id: string) => selected?.kind === kind && selected.id === id
  const editingMs = msEdit ? plan.milestones.find((m) => m.id === msEdit.id) : undefined
  const colorInit = colorEdit ? plan.initiatives.find((i) => i.id === colorEdit.id) : undefined

  const renderDiamond = (m: Milestone) => (
    <span key={m.id} className={`gantt-ms m-${m.color ?? 'amber'}`} style={{ left: x(m.date) + px / 2 }}>
      <span
        className={`gantt-diamond ${m.date < day ? 'past' : ''} ${msEdit?.id === m.id ? 'selected' : ''}`}
        data-ms={m.id}
        title={`◆ ${m.name} · ${long(m.date)}${editing ? '\nClick to edit, drag to move' : ''}`}
        onPointerDown={(e) => {
          if (!editing || e.button !== 0) return
          e.preventDefault()
          e.stopPropagation()
          setDrag({ kind: 'milestone', id: m.id, x0: e.clientX, orig: m.date, moved: false, anchor: e.currentTarget.getBoundingClientRect() })
        }}
      />
      <span className="gantt-ms-label">{m.name}</span>
    </span>
  )

  return (
    <div className={`gantt ${editing ? 'editing' : ''}`}>
      <div className="gantt-toolbar">
        <span className="gantt-label">Range</span>
        <DateInput id="plan-start" value={plan.start} onCommit={(d) => change(fixRange({ ...plan, start: d }))} onPick={(a) => pickDate(a, plan.start, (d) => change(fixRange({ ...plan, start: d })))} />
        <span className="muted">→</span>
        <DateInput id="plan-end" value={plan.end} onCommit={(d) => change(fixRange({ ...plan, end: d }))} onPick={(a) => pickDate(a, plan.end, (d) => change(fixRange({ ...plan, end: d })))} />
        <div className="segmented text" id="plan-resolution">
          {RESOLUTIONS.map((r) => (
            <button key={r} className={res === r ? 'active' : ''} onClick={() => change({ ...plan, resolution: r })}>
              {RESOLUTION_LABELS[r]}
            </button>
          ))}
        </div>
        <span className="grow" />
        {editing ? (
          <>
            <button className="btn small" id="plan-add-initiative" onClick={addInitiative} title="New initiative (⌘I)">
              <Layers size={12} /> Initiative
            </button>
            <button className="btn small" id="plan-add-task" onClick={() => addTask()} title="New task in the selected initiative (⌘T)">
              <Plus size={13} /> Task
            </button>
            <button className="btn small" id="plan-add-milestone" onClick={() => addMilestone()} title="New milestone on the selected task (⌘⇧M)">
              <Diamond size={11} /> Milestone
            </button>
            <span className="gantt-sep" />
            <button className="btn small" onClick={cancel}>
              Cancel
            </button>
            <button className="btn small primary" id="plan-save" onClick={save} title="Save (⌘S)">
              Save plan
            </button>
          </>
        ) : (
          <>
            <button className="btn small" id="plan-export" onClick={() => exportProjectsCsv([project], project.name)} title="Save this plan as a CSV file (the format Import CSV reads)">
              <Download size={12} /> Export CSV
            </button>
            <button className="btn small" id="plan-edit" onClick={startEdit} title="Edit plan (⌘E)">
              <Pencil size={12} /> Edit plan
            </button>
          </>
        )}
      </div>

      <TagFilter ids={usedTags} value={tagFilter} onChange={setTagFilter} />

      <div className="gantt-scroll" ref={scrollRef}>
        <div className="gantt-grid" style={{ width: NAME_W + chartW, ['--name-w' as string]: `${NAME_W}px` }}>
          <div className="gantt-head">
            <div className="gantt-corner">Initiative · Task</div>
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
                    <span>{u.label}</span>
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
              {range && day >= range.start && day <= range.end && <div className="gantt-today" style={{ left: x(day) + px / 2 }} title={`Today · ${long(day)}`} />}
              {range && project.releaseDate && project.releaseDate >= range.start && project.releaseDate <= range.end && (
                <div className="gantt-release" style={{ left: x(project.releaseDate) + px / 2 }} title={`Release · ${long(project.releaseDate)}`}>
                  <Flag size={11} />
                </div>
              )}
            </div>

            {plan.initiatives.length === 0 && (
              <div className="gantt-hint">{editing ? 'Start with an initiative (⌘I), then add tasks to it (⌘T) and milestones on the tasks (⌘⇧M).' : 'This plan is empty. Choose Edit plan (⌘E) to add initiatives and tasks.'}</div>
            )}

            {tasksByInitiative(plan).map(({ initiative: init, tasks }, ii) => {
              const stats = initiativeStats(plan, init.id, day)
              const closed = collapsed.has(init.id)
              return (
                <div key={init.id} className={`gantt-initiative c-${init.color}`}>
                  {/* Initiative header row */}
                  <div
                    className={`gantt-row init-row ${isSel('initiative', init.id) ? 'selected' : ''} ${filtering && !initiativeMatches(plan, init, tagFilter) ? 'dimmed' : ''}`}
                    data-init={init.id}
                    onMouseDown={() => setSelected({ kind: 'initiative', id: init.id })}
                  >
                    <div className="gantt-name">
                      <span className={`chevron ${closed ? '' : 'open'}`} onClick={() => toggle(init.id)}>
                        <ChevronRight size={12} />
                      </span>
                      <button
                        className="swatch"
                        title={editing ? 'Change colour' : INITIATIVE_COLORS[init.color].label}
                        disabled={!editing}
                        onClick={(e) => setColorEdit({ id: init.id, anchor: e.currentTarget.getBoundingClientRect() })}
                      />
                      {editing ? (
                        <input
                          className="gantt-input init-input"
                          data-init-input={init.id}
                          value={init.name}
                          onFocus={() => setSelected({ kind: 'initiative', id: init.id })}
                          onChange={(e) => updInit(init.id, { name: e.target.value })}
                          onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), (e.target as HTMLInputElement).blur())}
                        />
                      ) : (
                        <>
                          <span className="gantt-init-name">{init.name}</span>
                          <TagChips tags={(init.tagIds ?? []).map((id) => ({ id }))} max={2} />
                          <LinkIcon url={init.url} label={init.name} />
                          <InitiativeDocButton projectId={project.id} initiative={saved?.initiatives.find((i) => i.id === init.id) ?? init} />
                        </>
                      )}
                      <span className="gantt-task-dates">
                        {stats.total ? `${stats.done}/${stats.total}` : '0 tasks'}
                      </span>
                      {editing && (
                        <span className="gantt-row-actions">
                          <InitiativeDocButton projectId={project.id} initiative={saved?.initiatives.find((i) => i.id === init.id) ?? init} />
                          <RowTagButtons
                            count={init.tagIds?.length ?? 0}
                            url={init.url}
                            onTags={(anchor) => setTagEdit({ kind: 'initiative', id: init.id, anchor })}
                            onLink={(anchor) => setLinkEdit({ kind: 'initiative', id: init.id, anchor })}
                          />
                          <button className="icon-btn tiny" title="Add a task to this initiative (⌘T)" onClick={() => addTask(init.id)}>
                            <Plus size={12} />
                          </button>
                          <button className="icon-btn tiny" title="Move up (⌥↑)" disabled={ii === 0} onClick={() => reorder({ kind: 'initiative', id: init.id }, -1)}>
                            <ArrowUp size={11} />
                          </button>
                          <button className="icon-btn tiny" title="Move down (⌥↓)" disabled={ii === plan.initiatives.length - 1} onClick={() => reorder({ kind: 'initiative', id: init.id }, 1)}>
                            <ArrowDown size={11} />
                          </button>
                          <button className="icon-btn tiny danger-hover" title="Delete initiative" onClick={() => deleteInitiative(init)}>
                            <Trash2 size={11} />
                          </button>
                        </span>
                      )}
                    </div>
                    <div className="gantt-track" style={{ width: chartW }}>
                      {stats.start && stats.end && (
                        <div className="gantt-band" style={{ left: x(stats.start), width: (days(stats.start, stats.end) + 1) * px }} title={`${init.name}: ${long(stats.start)} – ${long(stats.end)}`} />
                      )}
                    </div>
                  </div>

                  {/* Its tasks */}
                  {!closed &&
                    tasks.map((t, ti) => {
                      const left = x(t.start)
                      const w = (days(t.start, t.end) + 1) * px
                      const len = days(t.start, t.end) + 1
                      return (
                        <div
                          key={t.id}
                          className={`gantt-row task-row ${isSel('task', t.id) ? 'selected' : ''} ${filtering && !matchesTags(taskTags(plan, t).map((x) => x.id), tagFilter) ? 'dimmed' : ''}`}
                          data-task={t.id}
                          onMouseDown={() => setSelected({ kind: 'task', id: t.id })}
                        >
                          <div className="gantt-name">
                            {editing ? (
                              <>
                                <input
                                  className="gantt-input"
                                  data-task-input={t.id}
                                  value={t.name}
                                  onFocus={() => setSelected({ kind: 'task', id: t.id })}
                                  onChange={(e) => updTask(t.id, { name: e.target.value })}
                                  onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), (e.target as HTMLInputElement).blur())}
                                />
                                <button className="date-chip" onClick={(e) => pickDate(e.currentTarget.getBoundingClientRect(), t.start, (d) => updTask(t.id, { start: d }))} title="Start date">
                                  {short(t.start)}
                                </button>
                                <button className="date-chip" onClick={(e) => pickDate(e.currentTarget.getBoundingClientRect(), t.end, (d) => updTask(t.id, { end: d }))} title="End date">
                                  {short(t.end)}
                                </button>
                                <span className="gantt-row-actions">
                                  <RowTagButtons
                                    count={taskTags(plan, t).length}
                                    url={t.url}
                                    onTags={(anchor) => setTagEdit({ kind: 'task', id: t.id, anchor })}
                                    onLink={(anchor) => setLinkEdit({ kind: 'task', id: t.id, anchor })}
                                  />
                                  <button className="icon-btn tiny ms-add" title="Add a milestone on this task (⌘⇧M)" data-add-ms={t.id} onClick={() => addMilestone(t.id)}>
                                    <Diamond size={10} />
                                    <Plus size={9} />
                                  </button>
                                  {plan.initiatives.length > 1 && (
                                    <select className="mini-select" title="Move to initiative" value={t.initiativeId} onChange={(e) => updTask(t.id, { initiativeId: e.target.value })}>
                                      {plan.initiatives.map((i) => (
                                        <option key={i.id} value={i.id}>
                                          {i.name}
                                        </option>
                                      ))}
                                    </select>
                                  )}
                                  <button className="icon-btn tiny" title="Move up (⌥↑)" disabled={ti === 0} onClick={() => reorder({ kind: 'task', id: t.id }, -1)}>
                                    <ArrowUp size={11} />
                                  </button>
                                  <button className="icon-btn tiny danger-hover" title="Delete task and its milestones" onClick={() => update((p) => cleanPlan({ ...p, tasks: p.tasks.filter((x) => x.id !== t.id) }))}>
                                    <Trash2 size={11} />
                                  </button>
                                </span>
                              </>
                            ) : (
                              <>
                                <span className="gantt-task-name">{t.name}</span>
                                <TagChips tags={taskTags(plan, t)} max={2} inheritedFrom={init.name} />
                                <LinkIcon url={t.url} label={t.name} />
                                <span className="gantt-task-dates">
                                  {short(t.start)} – {short(t.end)}
                                </span>
                              </>
                            )}
                          </div>
                          <div className="gantt-track" style={{ width: chartW }}>
                            <div
                              className={`gantt-bar ${t.end < day ? 'done' : t.start <= day ? 'active' : ''} ${drag?.kind === 'task' && drag.id === t.id ? 'dragging' : ''}`}
                              style={{ left, width: w }}
                              title={`${init.name} › ${t.name}\n${long(t.start)} – ${long(t.end)} · ${len} day${len === 1 ? '' : 's'}`}
                              onPointerDown={(e) => {
                                if (!editing || e.button !== 0) return
                                e.preventDefault()
                                setSelected({ kind: 'task', id: t.id })
                                const mode = (e.target as HTMLElement).dataset.edge as 'start' | 'end' | undefined
                                setDrag({ kind: 'task', id: t.id, mode: mode ?? 'move', x0: e.clientX, orig: t, moved: false })
                              }}
                            >
                              {editing && <span className="gantt-handle start" data-edge="start" />}
                              <span className="gantt-bar-label" style={w < 70 ? { left: '100%', marginLeft: 6, color: 'var(--text)' } : undefined}>
                                {t.name}
                              </span>
                              {editing && <span className="gantt-handle end" data-edge="end" />}
                            </div>
                            {(msByTask.get(t.id) ?? []).map(renderDiamond)}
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

      {editing && (
        <div className="gantt-foot">
          <kbd>⌘I</kbd> initiative · <kbd>⌘T</kbd> task · <kbd>⌘⇧M</kbd> milestone · drag bars or their ends{res === 'quarters' ? ' (snaps to weeks)' : ''} · click a ◆ to edit · <kbd>⌥↑</kbd>
          <kbd>⌥↓</kbd> reorder · <kbd>⌘S</kbd> save · <kbd>Esc</kbd> cancel
        </div>
      )}

      {editing && msEdit && editingMs && (
        <Popover anchor={msEdit.anchor} onClose={() => setMsEdit(null)} className="ms-popover">
          <div className="ms-popover-body">
            <input
              autoFocus
              className="gantt-input"
              id="ms-name"
              value={editingMs.name}
              onChange={(e) => updMilestone(editingMs.id, { name: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  setMsEdit(null)
                }
              }}
            />
            <div className="ms-colors" role="radiogroup" aria-label="Milestone colour">
              {MILESTONE_ORDER.map((c, i) => (
                <button
                  key={c}
                  role="radio"
                  aria-checked={(editingMs.color ?? 'amber') === c}
                  className={`ms-color m-${c} ${(editingMs.color ?? 'amber') === c ? 'on' : ''}`}
                  title={`${MILESTONE_COLORS[c].label} (⌥${i + 1})`}
                  onClick={() => updMilestone(editingMs.id, { color: c as MilestoneColor })}
                >
                  <span className="ms-color-key">{i + 1}</span>
                </button>
              ))}
            </div>
            <div className="ms-popover-row">
              <button className="date-chip" onClick={(e) => pickDate(e.currentTarget.getBoundingClientRect(), editingMs.date, (d) => updMilestone(editingMs.id, { date: d }))}>
                {long(editingMs.date)}
              </button>
              <select className="select" value={editingMs.taskId} title="Task row" onChange={(e) => updMilestone(editingMs.id, { taskId: e.target.value })}>
                {plan.tasks.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
              <span className="grow" />
              <button
                className="icon-btn tiny danger-hover"
                title="Delete milestone"
                onClick={() => {
                  update((p) => ({ ...p, milestones: p.milestones.filter((m) => m.id !== editingMs.id) }))
                  setMsEdit(null)
                }}
              >
                <Trash2 size={12} />
              </button>
            </div>
            <div className="ms-popover-hint">⌥1–⌥5 colour · ↩ done</div>
          </div>
        </Popover>
      )}

      {editing && colorEdit && colorInit && (
        <Popover anchor={colorEdit.anchor} onClose={() => setColorEdit(null)} className="color-popover">
          <div className="init-colors">
            {INITIATIVE_ORDER.map((c) => (
              <button
                key={c}
                className={`init-color c-${c} ${colorInit.color === c ? 'on' : ''}`}
                title={INITIATIVE_COLORS[c].label}
                onClick={() => {
                  updInit(colorInit.id, { color: c as InitiativeColor })
                  setColorEdit(null)
                }}
              />
            ))}
          </div>
        </Popover>
      )}

      {editing && tagEdit && (() => {
        const init = tagEdit.kind === 'initiative' ? plan.initiatives.find((i) => i.id === tagEdit.id) : undefined
        const task = tagEdit.kind === 'task' ? plan.tasks.find((t) => t.id === tagEdit.id) : undefined
        const parent = task ? plan.initiatives.find((i) => i.id === task.initiativeId) : undefined
        if (!init && !task) return null
        return (
          <TagPicker
            anchor={tagEdit.anchor}
            value={(init ?? task)!.tagIds ?? []}
            inherited={parent?.tagIds ?? []}
            inheritedFrom={parent?.name}
            onChange={(tagIds) => (init ? updInit(init.id, { tagIds }) : updTask(task!.id, { tagIds }))}
            onClose={() => setTagEdit(null)}
          />
        )
      })()}

      {editing && linkEdit && (() => {
        const item = linkEdit.kind === 'initiative' ? plan.initiatives.find((i) => i.id === linkEdit.id) : plan.tasks.find((t) => t.id === linkEdit.id)
        if (!item) return null
        return (
          <LinkPopover
            anchor={linkEdit.anchor}
            url={item.url}
            onSave={(url) => (linkEdit.kind === 'initiative' ? updInit(item.id, { url }) : updTask(item.id, { url }))}
            onClose={() => setLinkEdit(null)}
          />
        )
      })()}

      {datePick && (
        <DatePopover
          anchor={datePick.anchor}
          value={datePick.value}
          onPick={(d) => {
            if (d) datePick.onPick(d)
            setDatePick(null)
          }}
          onClose={() => setDatePick(null)}
        />
      )}
    </div>
  )
}

/** Tag and link buttons on a row while editing the plan */
function RowTagButtons({ count, url, onTags, onLink }: { count: number; url?: string; onTags: (a: DOMRect) => void; onLink: (a: DOMRect) => void }) {
  return (
    <>
      <button className={`icon-btn tiny row-tag-btn ${count ? 'set' : ''}`} title="Tags (⌘⇧T)" onClick={(e) => onTags(e.currentTarget.getBoundingClientRect())}>
        <TagIcon size={11} />
        {count > 0 && <span className="row-btn-count">{count}</span>}
      </button>
      <button className={`icon-btn tiny row-link-btn ${url ? 'set' : ''}`} title={url ? `Link: ${url} (⌘⇧U)` : 'Add a link (⌘⇧U)'} onClick={(e) => onLink(e.currentTarget.getBoundingClientRect())}>
        <Link2 size={11} />
      </button>
    </>
  )
}

function focusLater(selector: string) {
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      const el = document.querySelector<HTMLInputElement>(selector)
      el?.focus()
      el?.select()
    })
  )
}

/** Keep start ≤ end on a task after editing either date */
function fixOrder(t: PlanTask): PlanTask {
  return t.end < t.start ? { ...t, end: t.start } : t
}

/** Keep the range the right way round after editing either end */
function fixRange(p: Plan): Plan {
  return p.end < p.start ? { ...p, end: p.start } : p
}
