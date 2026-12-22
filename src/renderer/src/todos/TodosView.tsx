import { ArrowDownNarrowWide, ArrowUpNarrowWide, Calendar, CheckCircle2, Eye, EyeOff, Flag, Folder, FolderInput, Inbox, Search, Trash2, X } from 'lucide-react'
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { categoryPath, DEFAULT_SORT, filterTodos, INBOX_ID, NATURAL_DIR, SORT_KEYS, SORT_LABELS, sortGroup, sortTodos, type SortNames, type ViewKey } from '@shared/todos'
import type { Priority, SortKey, SortSpec } from '@shared/types'
import { Kbd, Menu, Popover } from '../components/ui'
import { today } from '../lib/dates'
import { focusById } from '../lib/editorBridge'
import { useApp } from '../store/app'
import { useDirectory } from '../store/directory'
import { useTodos } from '../store/todos'
import { CategorySidebar, SMART_META } from './CategorySidebar'
import { priorityMenuItems } from './common'
import { DatePopover } from './DatePopover'
import { QuickAdd } from './QuickAdd'
import { TodoDetail } from './TodoDetail'
import { TodoItem } from './TodoItem'

function defaultSortFor(view: ViewKey, fallback: SortSpec = DEFAULT_SORT): SortSpec {
  if (view === 'today' || view === 'upcoming' || view === 'overdue') return { key: 'due', dir: 'asc' }
  return fallback
}

export function TodosView() {
  const data = useTodos((s) => s.data)
  const view = useTodos((s) => s.view)
  const selectedId = useTodos((s) => s.selectedId)
  const marked = useTodos((s) => s.marked)
  const detailId = useTodos((s) => s.detailId)
  const filter = useTodos((s) => s.filter)
  const datePicker = useTodos((s) => s.datePicker)
  const draftDue = useTodos((s) => s.draft.due)
  const settings = useApp((s) => s.settings)!
  const [sortMenu, setSortMenu] = useState<DOMRect | null>(null)
  const [prioMenu, setPrioMenu] = useState<DOMRect | null>(null)
  const [fading, setFading] = useState<Set<string>>(new Set())
  const listRef = useRef<HTMLDivElement>(null)

  const sort = settings.todoSort[view] ?? defaultSortFor(view, settings.defaultTodoSort)
  const showCompleted = settings.showCompleted
  const day = today()

  const projects = useDirectory((s) => s.projects)
  const contacts = useDirectory((s) => s.contacts)
  // Names for sorting/grouping by list, project and person
  const names: SortNames = useMemo(() => {
    const p = new Map(projects.map((x) => [x.id, x.name]))
    const c = new Map(contacts.map((x) => [x.id, x.name]))
    return {
      list: (id) => categoryPath(data.categories, id),
      project: (id) => p.get(id),
      contact: (id) => c.get(id)
    }
  }, [projects, contacts, data.categories])
  const visible = useMemo(() => sortTodos(filterTodos(data, view, { today: day, showCompleted, text: filter }), sort, names), [data, view, day, showCompleted, filter, sort, names])
  const visibleIds = useMemo(() => visible.map((t) => t.id), [visible])
  const selection = useMemo(() => new Set(marked.length ? marked : selectedId ? [selectedId] : []), [marked, selectedId])

  const viewCat = view.startsWith('cat:') ? view.slice(4) : null
  const viewTitle = viewCat ? categoryPath(data.categories, viewCat) : SMART_META[view as keyof typeof SMART_META].label
  const ViewIcon = viewCat ? (viewCat === INBOX_ID ? Inbox : Folder) : SMART_META[view as keyof typeof SMART_META].icon
  const detailTodo = data.todos.find((t) => t.id === detailId)

  // Keep the cursor on a visible row and drop marks that left the list
  useEffect(() => {
    const s = useTodos.getState()
    if (!visibleIds.includes(selectedId ?? '')) useTodos.setState({ selectedId: visibleIds[0] ?? null })
    if (s.marked.some((id) => !visibleIds.includes(id)))
      useTodos.setState({
        marked: s.marked.filter((id) => visibleIds.includes(id))
      })
  }, [visibleIds, selectedId])

  useEffect(() => {
    if (selectedId) document.getElementById(`todo-${selectedId}`)?.scrollIntoView({ block: 'nearest' })
  }, [selectedId])

  const setSort = (spec: SortSpec) => useApp.getState().updateSettings({ todoSort: { ...settings.todoSort, [view]: spec } })

  /** Complete (or reopen) tasks, fading out the ones that are about to leave the list. */
  const complete = useCallback(
    (ids: string[]) => {
      const todos = useTodos.getState().data.todos.filter((t) => ids.includes(t.id))
      if (!todos.length) return
      const reopen = todos.every((t) => t.completedAt)
      const changing = todos.filter((t) => !!t.completedAt === reopen).map((t) => t.id)
      const hides = reopen ? view === 'completed' : !showCompleted && view !== 'completed'
      const apply = () =>
        useTodos.getState().updateMany(changing, {
          completedAt: reopen ? undefined : Date.now()
        })
      if (!hides) {
        apply()
        return
      }
      const after = visible.filter((t) => !changing.includes(t.id))
      const cursorIdx = visible.findIndex((t) => t.id === useTodos.getState().selectedId)
      const neighbour = after.find((t) => visible.indexOf(t) > cursorIdx) ?? after[after.length - 1]
      setFading((f) => new Set([...f, ...changing]))
      setTimeout(() => {
        apply()
        setFading((f) => new Set([...f].filter((id) => !changing.includes(id))))
        useTodos.setState({ selectedId: neighbour?.id ?? null, marked: [] })
      }, 380)
    },
    [visible, showCompleted, view]
  )
  const completeOne = useCallback((id: string) => complete([id]), [complete])

  // ── Mouse selection ─────────────────────────────────────
  const dragged = useRef(false)
  const onPointer = useCallback(
    (id: string, e: React.MouseEvent) => {
      if (e.button !== 0) return
      const s = useTodos.getState()
      listRef.current?.focus({ preventScroll: true })
      if (e.metaKey) s.toggleMark(id)
      else if (e.shiftKey) s.selectRange(id, visibleIds)
      else if (s.marked.length > 1 && s.marked.includes(id)) {
        // Keep the group selected in case this is the start of a drag; plain click collapses it
        dragged.current = false
        useTodos.setState({ selectedId: id })
        window.addEventListener('mouseup', () => !dragged.current && useTodos.getState().select(id), { once: true })
      } else s.select(id)
    },
    [visibleIds]
  )
  const onDragIds = useCallback((id: string) => {
    dragged.current = true
    const targets = useTodos.getState().targets()
    if (targets.includes(id)) return targets
    useTodos.getState().select(id)
    return [id]
  }, [])

  // ⌘A through the Edit menu arrives as a native "select all": turn it into "select all tasks"
  useEffect(() => {
    const onSelectStart = (e: Event) => {
      if (document.activeElement?.id === 'todo-list') {
        e.preventDefault()
        useTodos.setState({ marked: visibleIds })
      }
    }
    document.addEventListener('selectstart', onSelectStart)
    return () => document.removeEventListener('selectstart', onSelectStart)
  }, [visibleIds])

  const openDatePicker = (ids: string[]) => {
    const el = document.querySelector(`#todo-${ids[0]} .due-chip`) ?? document.getElementById(`todo-${ids[0]}`)
    if (!el) return
    const r = el.getBoundingClientRect()
    useTodos.setState({
      datePicker: {
        target: ids,
        anchor: el.classList.contains('due-chip') ? r : new DOMRect(r.right - 280, r.top, 0, r.height)
      }
    })
  }
  const openMove = (ids: string[]) => {
    useTodos.setState({ moveTodoIds: ids, moveFolderId: null })
    useApp.getState().setOverlay('move-category')
  }
  const deleteTargets = async (ids: string[]) => {
    const i = visible.findIndex((t) => ids.includes(t.id))
    const neighbour =
      visible.slice(i).find((t) => !ids.includes(t.id)) ??
      visible
        .slice(0, i)
        .reverse()
        .find((t) => !ids.includes(t.id))
    const before = useTodos.getState().data.todos.length
    await useTodos.getState().removeMany(ids)
    if (useTodos.getState().data.todos.length < before) useTodos.setState({ selectedId: neighbour?.id ?? null })
    focusById('todo-list')
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    const s = useTodos.getState()
    const i = visible.findIndex((t) => t.id === s.selectedId)
    const targets = s.targets()

    if (e.metaKey && e.key === 'a') {
      useTodos.setState({ marked: visibleIds })
      e.preventDefault()
      return
    }
    if (e.metaKey || e.ctrlKey || e.altKey) return

    const moveTo = (idx: number, extend = false) => {
      const t = visible[idx]
      if (!t) return
      if (extend) s.selectRange(t.id, visibleIds)
      else s.select(t.id)
    }

    switch (e.key) {
      case 'j':
      case 'ArrowDown':
        moveTo(Math.min(visible.length - 1, i + 1), e.shiftKey)
        break
      case 'k':
      case 'ArrowUp':
        moveTo(Math.max(0, i - 1), e.shiftKey)
        break
      case 'J':
        moveTo(Math.min(visible.length - 1, i + 1), true)
        break
      case 'K':
        moveTo(Math.max(0, i - 1), true)
        break
      case 'g':
        moveTo(0)
        break
      case 'G':
        moveTo(visible.length - 1)
        break
      case 'v':
        if (s.selectedId) s.toggleMark(s.selectedId)
        break
      case 'x':
      case ' ':
        complete(targets)
        break
      case 'e':
      case 'Enter':
        if (s.selectedId) useTodos.setState({ detailId: s.selectedId, marked: [] })
        break
      case 'd':
        if (targets.length) openDatePicker(targets)
        break
      case 'c':
        if (targets.length) openMove(targets)
        break
      case '0':
      case '1':
      case '2':
      case '3':
      case '4':
        s.updateMany(targets, { priority: Number(e.key) as Priority })
        break
      case 's': {
        const next = SORT_KEYS[(SORT_KEYS.indexOf(sort.key) + 1) % SORT_KEYS.length]
        setSort({
          key: next,
          dir: NATURAL_DIR[next],
          then: sort.then === next ? undefined : sort.then
        })
        break
      }
      case 'S':
        setSort({ ...sort, dir: sort.dir === 'asc' ? 'desc' : 'asc' })
        break
      case 'H':
        useApp.getState().updateSettings({ showCompleted: !showCompleted })
        break
      case 'n':
        focusById('todo-quickadd')
        break
      case '/':
        focusById('todo-filter')
        break
      case 'h':
      case 'ArrowLeft':
        focusById('todo-sidebar')
        break
      case 'Backspace':
      case 'Delete':
        if (targets.length) deleteTargets(targets)
        break
      case 'Escape':
        if (s.marked.length) s.clearMarks()
        else if (s.detailId) useTodos.setState({ detailId: null })
        break
      default:
        return
    }
    e.preventDefault()
  }

  const pickerIds = datePicker && datePicker.target !== 'quickadd' ? datePicker.target : null
  const pickerValue = datePicker?.target === 'quickadd' ? draftDue : pickerIds?.length === 1 ? data.todos.find((t) => t.id === pickerIds[0])?.due : undefined
  const closeDatePicker = () => {
    const target = useTodos.getState().datePicker?.target
    useTodos.setState({ datePicker: null })
    requestAnimationFrame(() => {
      if (target === 'quickadd') focusById('todo-quickadd')
      else if (!useTodos.getState().detailId) focusById('todo-list')
    })
  }

  const DirIcon = sort.dir === 'asc' ? ArrowUpNarrowWide : ArrowDownNarrowWide
  const multi = marked.length > 1

  return (
    <div className="view">
      <CategorySidebar />
      <main className="main todos-main">
        <div className="todos-header">
          <div className="todos-title">
            <ViewIcon size={20} className={`view-icon ${viewCat ? '' : `smart-${view}`}`} />
            <h1>{viewTitle}</h1>
            <span className="count">{visible.length}</span>
          </div>
          <span className="grow" />
          <div className="filter-box">
            <Search size={13} />
            <input
              id="todo-filter"
              placeholder="Filter"
              value={filter}
              spellCheck={false}
              onChange={(e) => useTodos.setState({ filter: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === 'Escape' || e.key === 'Enter') {
                  e.preventDefault()
                  if (e.key === 'Escape') useTodos.setState({ filter: '' })
                  focusById('todo-list')
                }
              }}
            />
            {filter ? (
              <button className="icon-btn tiny" onClick={() => useTodos.setState({ filter: '' })}>
                <X size={12} />
              </button>
            ) : (
              <kbd>/</kbd>
            )}
          </div>
          <button className="toolbar-btn" title="Sort (s / ⇧S)" onClick={(e) => setSortMenu(e.currentTarget.getBoundingClientRect())}>
            <DirIcon size={14} /> {SORT_LABELS[sort.key]}
            {sort.then && sort.then !== sort.key && <span className="sort-then">then {SORT_LABELS[sort.then]}</span>}
          </button>
          {view !== 'completed' && (
            <button className={`toolbar-btn ${showCompleted ? 'on' : ''}`} title="Show completed (⇧H)" onClick={() => useApp.getState().updateSettings({ showCompleted: !showCompleted })}>
              {showCompleted ? <Eye size={14} /> : <EyeOff size={14} />} Done
            </button>
          )}
        </div>

        {view !== 'completed' && <QuickAdd placeholder={`Add a task to ${viewTitle}…  try @fri !3 #list +project >contact`} />}

        {multi && (
          <div className="selection-bar">
            <span className="selection-count">{marked.length} selected</span>
            <button className="toolbar-btn" title="Complete (x)" onClick={() => complete(marked)}>
              <CheckCircle2 size={14} /> Complete
            </button>
            <button className="toolbar-btn" title="Priority (0–4)" onClick={(e) => setPrioMenu(e.currentTarget.getBoundingClientRect())}>
              <Flag size={14} /> Priority
            </button>
            <button className="toolbar-btn" title="Due date (d)" onClick={() => openDatePicker(marked)}>
              <Calendar size={14} /> Date
            </button>
            <button className="toolbar-btn" title="Move to list (c)" onClick={() => openMove(marked)}>
              <FolderInput size={14} /> Move
            </button>
            <button className="toolbar-btn danger-hover" title="Delete (⌫)" onClick={() => deleteTargets(marked)}>
              <Trash2 size={14} /> Delete
            </button>
            <span className="grow" />
            <button className="icon-btn" title="Clear selection (Esc)" onClick={() => useTodos.getState().clearMarks()}>
              <X size={14} />
            </button>
          </div>
        )}

        <div className="todos-content">
          <div id="todo-list" className={`todo-list ${multi ? 'multi' : ''}`} ref={listRef} tabIndex={0} onKeyDown={onKeyDown}>
            {visible.length === 0 ? (
              <div className="empty-state small">
                <CheckCircle2 size={34} strokeWidth={1.4} />
                <h3>{filter ? 'No matching tasks' : view === 'completed' ? 'Nothing completed yet' : 'All clear'}</h3>
                <p>
                  {filter ? (
                    'Try a different filter.'
                  ) : (
                    <>
                      Press <Kbd keys={['n']} /> to add a task.
                    </>
                  )}
                </p>
              </div>
            ) : (
              visible.map((t, i) => {
                const group = sortGroup(t, sort.key, names)
                const heading = group !== null && (i === 0 || sortGroup(visible[i - 1], sort.key, names) !== group)
                const count = heading ? visible.slice(i).findIndex((x, j) => j > 0 && sortGroup(x, sort.key, names) !== group) : 0
                return (
                  <Fragment key={t.id}>
                    {heading && (
                      <div className="todo-group-head" aria-hidden>
                        {group} <span className="count">{count === -1 ? visible.length - i : count}</span>
                      </div>
                    )}
                    <TodoItem
                      todo={t}
                      selected={selection.has(t.id)}
                      cursor={t.id === selectedId}
                      fading={fading.has(t.id)}
                      showCategory={viewCat !== t.categoryId}
                      categories={data.categories}
                      onComplete={completeOne}
                      onPointer={onPointer}
                      onDragIds={onDragIds}
                    />
                  </Fragment>
                )
              })
            )}
          </div>
          {detailTodo && <TodoDetail key={detailTodo.id} todo={detailTodo} />}
        </div>
      </main>

      {sortMenu && (
        <Popover anchor={sortMenu} align="right" onClose={() => setSortMenu(null)}>
          <Menu
            items={[
              ...SORT_KEYS.map((k) => ({ id: k, label: SORT_LABELS[k], checked: sort.key === k })),
              {
                id: 'asc',
                label: 'Ascending',
                icon: <ArrowUpNarrowWide size={14} />,
                checked: sort.dir === 'asc',
                separatorBefore: true
              },
              {
                id: 'desc',
                label: 'Descending',
                icon: <ArrowDownNarrowWide size={14} />,
                checked: sort.dir === 'desc'
              },
              {
                id: 'then:',
                label: 'Then by: nothing',
                checked: !sort.then || sort.then === sort.key,
                separatorBefore: true
              },
              ...SORT_KEYS.filter((k) => k !== sort.key).map((k) => ({
                id: `then:${k}`,
                label: `Then by ${SORT_LABELS[k].toLowerCase()}`,
                checked: sort.then === k,
                indent: 1
              }))
            ]}
            onSelect={(id) => {
              if (id === 'asc' || id === 'desc') setSort({ ...sort, dir: id })
              else if (id.startsWith('then:'))
                setSort({
                  ...sort,
                  then: (id.slice(5) as SortKey) || undefined
                })
              else if (id !== sort.key)
                setSort({
                  key: id as SortKey,
                  dir: NATURAL_DIR[id as SortKey],
                  then: sort.then === id ? undefined : sort.then
                })
              setSortMenu(null)
              focusById('todo-list')
            }}
          />
        </Popover>
      )}

      {prioMenu && (
        <Popover anchor={prioMenu} onClose={() => setPrioMenu(null)}>
          <Menu
            items={priorityMenuItems(-1 as Priority)}
            onSelect={(id) => {
              useTodos.getState().updateMany(useTodos.getState().targets(), {
                priority: Number(id) as Priority
              })
              setPrioMenu(null)
              focusById('todo-list')
            }}
          />
        </Popover>
      )}

      {datePicker && (
        <DatePopover
          anchor={datePicker.anchor}
          value={pickerValue}
          onClose={closeDatePicker}
          onPick={(date) => {
            if (datePicker.target === 'quickadd') useTodos.setState((s) => ({ draft: { ...s.draft, due: date } }))
            else useTodos.getState().updateMany(datePicker.target, { due: date })
            closeDatePicker()
          }}
        />
      )}
    </div>
  )
}
