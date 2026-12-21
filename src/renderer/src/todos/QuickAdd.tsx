import { Calendar, Flag, Folder, Plus } from 'lucide-react'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { applySuggestion, parseQuickAdd, suggest, type QuickToken, type Suggestion } from '@shared/quickParse'
import { categoryPath, INBOX_ID, PRIORITY_LABELS } from '@shared/todos'
import type { Priority } from '@shared/types'
import { Menu, Popover } from '../components/ui'
import { dueInfo } from '../lib/dates'
import { focusById } from '../lib/editorBridge'
import { useTodos } from '../store/todos'
import { categoryMenuItems, PriorityFlag, priorityMenuItems } from './common'

/** Text with recognised tokens wrapped in tinted spans (rendered behind the transparent input). */
function Mirror({ text, tokens }: { text: string; tokens: QuickToken[] }) {
  const parts: React.ReactNode[] = []
  let pos = 0
  for (const t of [...tokens].sort((a, b) => a.start - b.start)) {
    if (t.start > pos) parts.push(text.slice(pos, t.start))
    parts.push(
      <span key={t.start} className={`tok tok-${t.kind}`}>
        {text.slice(t.start, t.end)}
      </span>
    )
    pos = t.end
  }
  parts.push(text.slice(pos))
  return <>{parts}</>
}

export function QuickAdd({ placeholder }: { placeholder: string }) {
  const [text, setText] = useState('')
  const [caret, setCaret] = useState(0)
  const [active, setActive] = useState(0)
  const [dismissed, setDismissed] = useState(false)
  /** True once the user picks a suggestion with the arrow keys */
  const [navigated, setNavigated] = useState(false)
  const [menu, setMenu] = useState<{ kind: 'priority' | 'category'; anchor: DOMRect } | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const mirrorRef = useRef<HTMLDivElement>(null)
  const draft = useTodos((s) => s.draft)
  const view = useTodos((s) => s.view)
  const categories = useTodos((s) => s.data.categories)
  const viewCat = view.startsWith('cat:') ? view.slice(4) : undefined

  const ctx = useMemo(() => ({ today: new Date(), categories }), [categories, text === ''])
  const parsed = useMemo(() => parseQuickAdd(text, ctx), [text, ctx])
  const sugg = useMemo(() => (dismissed ? null : suggest(text, caret, ctx)), [text, caret, ctx, dismissed])
  // A token the parser already understands (e.g. "!4", "@fri") is finished: hide suggestions, Enter adds the task
  const tokenComplete = !!sugg && parsed.tokens.some((t) => t.start === sugg.start && t.end <= sugg.end)
  const showSugg = !!sugg && sugg.items.length > 0 && (!tokenComplete || navigated)

  // What the task will get if added now: inline tokens win over the buttons
  const due = parsed.due !== undefined ? parsed.due ?? undefined : draft.due
  const priority = parsed.priority ?? draft.priority
  const categoryId = parsed.categoryId ?? draft.categoryId ?? viewCat ?? INBOX_ID

  useLayoutEffect(() => {
    if (mirrorRef.current && inputRef.current) mirrorRef.current.scrollLeft = inputRef.current.scrollLeft
  })

  const setDraft = (patch: Partial<typeof draft>) => useTodos.setState((s) => ({ draft: { ...s.draft, ...patch } }))

  const change = (value: string, pos: number) => {
    setText(value)
    setCaret(pos)
    setActive(0)
    setDismissed(false)
    setNavigated(false)
  }

  const accept = (choice: Suggestion) => {
    const next = applySuggestion(text, sugg!, choice)
    change(next.text, next.caret)
    setDismissed(true)
    requestAnimationFrame(() => inputRef.current?.setSelectionRange(next.caret, next.caret))
  }

  const submit = () => {
    if (!parsed.title) return
    useTodos.getState().add({ title: parsed.title, due: parsed.due, priority: parsed.priority, categoryId: parsed.categoryId })
    change('', 0)
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (showSugg) {
      const pick = () => accept(sugg!.items[Math.min(active, sugg!.items.length - 1)])
      if (e.key === 'ArrowDown' || (e.ctrlKey && e.key === 'n')) {
        setActive((a) => (a + 1) % sugg!.items.length)
        setNavigated(true)
      } else if (e.key === 'ArrowUp' || (e.ctrlKey && e.key === 'p')) {
        setActive((a) => (a - 1 + sugg!.items.length) % sugg!.items.length)
        setNavigated(true)
      } else if (e.key === 'Tab') pick()
      else if (e.key === 'Enter' && (navigated || !tokenComplete)) pick()
      else if (e.key === 'Escape') setDismissed(true)
      else if (e.key === 'Enter') {
        // Finished token: fall through and add the task
      } else return
      if (e.key !== 'Enter' || navigated || !tokenComplete) {
        e.preventDefault()
        return
      }
    }
    if (e.key === 'Enter') {
      e.preventDefault()
      submit()
    } else if (e.key === 'Escape') {
      e.preventDefault()
      change('', 0)
      focusById('todo-list')
    }
  }

  const hasTokens = parsed.tokens.length > 0
  const fromText = (kind: QuickToken['kind']) => parsed.tokens.some((t) => t.kind === kind)

  return (
    <div className="quick-add-wrap">
      <div className="quick-add">
        <Plus size={16} className="quick-add-icon" />
        <div className="qa-field">
          <div className="qa-mirror" ref={mirrorRef} aria-hidden>
            <Mirror text={text} tokens={parsed.tokens} />
          </div>
          <input
            ref={inputRef}
            id="todo-quickadd"
            value={text}
            placeholder={placeholder}
            spellCheck={false}
            autoComplete="off"
            onChange={(e) => change(e.target.value, e.target.selectionStart ?? e.target.value.length)}
            onSelect={(e) => setCaret(e.currentTarget.selectionStart ?? 0)}
            onScroll={(e) => mirrorRef.current && (mirrorRef.current.scrollLeft = e.currentTarget.scrollLeft)}
            onBlur={() => setDismissed(true)}
            onFocus={() => setDismissed(false)}
            onKeyDown={onKeyDown}
          />
        </div>
        <button
          className={`chip-btn ${priority ? 'set' : ''} ${fromText('priority') ? 'from-text' : ''}`}
          title="Priority (or type @high, !3)"
          onClick={(e) => setMenu({ kind: 'priority', anchor: e.currentTarget.getBoundingClientRect() })}
        >
          <PriorityFlag priority={priority} size={13} />
        </button>
        <button
          className={`chip-btn ${due ? 'set' : ''} ${fromText('date') ? 'from-text' : ''}`}
          title="Due date (or type @fri, @2, @21dec)"
          onClick={(e) => useTodos.setState({ datePicker: { target: 'quickadd', anchor: e.currentTarget.getBoundingClientRect() } })}
        >
          <Calendar size={13} />
          {due && <span>{dueInfo(due).label}</span>}
        </button>
        {(!viewCat || fromText('list')) && (
          <button
            className={`chip-btn ${fromText('list') ? 'from-text' : ''}`}
            title="List (or type #work)"
            onClick={(e) => setMenu({ kind: 'category', anchor: e.currentTarget.getBoundingClientRect() })}
          >
            <Folder size={13} />
            <span>{categoryPath(categories, categoryId)}</span>
          </button>
        )}
      </div>

      {hasTokens && (
        <div className="qa-preview">
          <span className="qa-preview-title">{parsed.title || <em>Add a title…</em>}</span>
          {parsed.due !== undefined && (
            <span className="qa-chip tok-date">
              <Calendar size={11} /> {parsed.due ? `${dueInfo(parsed.due).label} · ${parsed.due}` : 'No date'}
            </span>
          )}
          {parsed.priority !== undefined && (
            <span className="qa-chip tok-priority">
              <Flag size={11} /> {PRIORITY_LABELS[parsed.priority]}
            </span>
          )}
          {parsed.categoryId && (
            <span className="qa-chip tok-list">
              <Folder size={11} /> {categoryPath(categories, parsed.categoryId)}
            </span>
          )}
          <span className="qa-preview-hint">
            <kbd>↩</kbd> to add
          </span>
        </div>
      )}

      {showSugg && (
        <div className="qa-suggest">
          {sugg!.items.map((item, i) => (
            <div
              key={item.insert}
              className={`qa-suggest-item ${i === active ? 'active' : ''}`}
              onMouseDown={(e) => {
                e.preventDefault()
                accept(item)
              }}
              onMouseMove={() => setActive(i)}
            >
              <span className={`qa-suggest-label tok-${item.kind}`}>{item.label}</span>
              {item.hint && <span className="qa-suggest-hint">{item.hint}</span>}
            </div>
          ))}
          <div className="qa-suggest-foot">
            <kbd>↑</kbd>
            <kbd>↓</kbd> choose · <kbd>Tab</kbd> accept · <kbd>Esc</kbd> dismiss
          </div>
        </div>
      )}

      {menu && (
        <Popover anchor={menu.anchor} align="right" onClose={() => setMenu(null)}>
          {menu.kind === 'priority' ? (
            <Menu
              items={priorityMenuItems(priority)}
              onSelect={(id) => {
                setDraft({ priority: Number(id) as Priority })
                setMenu(null)
                focusById('todo-quickadd')
              }}
            />
          ) : (
            <Menu
              items={categoryMenuItems(categories, categoryId)}
              onSelect={(id) => {
                setDraft({ categoryId: id })
                setMenu(null)
                focusById('todo-quickadd')
              }}
            />
          )}
        </Popover>
      )}
    </div>
  )
}
