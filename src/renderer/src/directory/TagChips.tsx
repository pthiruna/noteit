import { Check, FilePlus, FileText, Link2, Lock, Plus, Tag as TagIcon, Trash2 } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { normalizeUrl, TAG_COLORS } from '@shared/gantt'
import type { Tag, TagColor } from '@shared/types'
import { Popover } from '../components/ui'
import { useDirectory } from '../store/directory'
import { useNotes } from '../store/notes'
import { openInNotes } from './common'

/** Colour variables for a tag chip */
export const tagStyle = (color: TagColor) => ({ ['--t' as string]: `${TAG_COLORS[color].hue} ${TAG_COLORS[color].sat}%` })

/** Small coloured chips for tags; inherited ones (from the initiative) are faded */
export function TagChips({ tags, max = 3, inheritedFrom }: { tags: { id: string; inherited?: boolean }[]; max?: number; inheritedFrom?: string }) {
  const all = useDirectory((s) => s.tags)
  const byId = useMemo(() => new Map(all.map((t) => [t.id, t])), [all])
  const known = tags.filter((t) => byId.has(t.id))
  if (!known.length) return null
  const shown = known.slice(0, max)
  const rest = known.slice(max)
  return (
    <span className="tag-chips">
      {shown.map(({ id, inherited }) => {
        const t = byId.get(id)!
        return (
          <span key={id} className={`tag-chip ${inherited ? 'inherited' : ''}`} style={tagStyle(t.color)} title={inherited ? `${t.name} (from ${inheritedFrom ?? 'the initiative'})` : t.name}>
            {t.name}
          </span>
        )
      })}
      {rest.length > 0 && (
        <span className="tag-chip more" title={rest.map((r) => byId.get(r.id)!.name).join(', ')}>
          +{rest.length}
        </span>
      )}
    </span>
  )
}

/** The link icon next to an initiative or task: opens the URL */
export function LinkIcon({ url, label }: { url?: string; label?: string }) {
  if (!url) return null
  return (
    <button
      className="plan-link-icon"
      title={`Open ${label ? `${label}: ` : ''}${url}`}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation()
        window.api.openExternal(url)
      }}
    >
      <Link2 size={12} />
    </button>
  )
}

/**
 * Pick tags for an initiative or task. Type to filter; ↩ toggles the highlighted tag, or creates
 * "Create tag ‘x’" when nothing has that name. Inherited tags show checked and locked.
 */
export function TagPicker({
  anchor,
  value,
  inherited = [],
  inheritedFrom,
  onChange,
  onClose
}: {
  anchor: DOMRect
  value: string[]
  inherited?: string[]
  inheritedFrom?: string
  onChange: (ids: string[]) => void
  onClose: () => void
}) {
  const tags = useDirectory((s) => s.tags)
  const [q, setQ] = useState('')
  const [active, setActive] = useState(0)
  const list = useMemo(() => {
    const t = q.trim().replace(/^#/, '').toLowerCase()
    return [...tags].sort((a, b) => a.name.localeCompare(b.name)).filter((x) => !t || x.name.toLowerCase().includes(t))
  }, [tags, q])
  const name = q.trim().replace(/^#/, '')
  const canCreate = !!name && !tags.some((t) => t.name.toLowerCase() === name.toLowerCase())
  const rows = list.length + (canCreate ? 1 : 0)

  const toggle = (id: string) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id])
  const pick = (n: number) => {
    if (n < list.length) {
      if (!inherited.includes(list[n].id)) toggle(list[n].id)
    } else if (canCreate) {
      onChange([...value, useDirectory.getState().createTag(name)])
      setQ('')
      setActive(0)
    }
  }

  return (
    <Popover anchor={anchor} onClose={onClose} className="chip-popover tag-picker">
      <input
        autoFocus
        className="chip-popover-input"
        id="tag-picker-input"
        placeholder="Find or create a tag…"
        value={q}
        onChange={(e) => {
          setQ(e.target.value)
          setActive(0)
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || (e.ctrlKey && (e.key === 'n' || e.key === 'j'))) setActive((a) => Math.min(rows - 1, a + 1))
          else if (e.key === 'ArrowUp' || (e.ctrlKey && (e.key === 'p' || e.key === 'k'))) setActive((a) => Math.max(0, a - 1))
          else if (e.key === 'Enter') pick(active)
          else if (e.key === 'Escape') onClose()
          else return
          e.preventDefault()
          e.stopPropagation()
        }}
      />
      <div className="chip-popover-list">
        {list.map((t, n) => {
          const locked = inherited.includes(t.id)
          const on = locked || value.includes(t.id)
          return (
            <button
              key={t.id}
              type="button"
              className={`menu-item ${n === active ? 'active' : ''} ${locked ? 'locked' : ''}`}
              onMouseEnter={() => setActive(n)}
              onClick={() => pick(n)}
              title={locked ? `From ${inheritedFrom ?? 'the initiative'}; change it there` : undefined}
            >
              <span className="tag-dot" style={tagStyle(t.color)} />
              <span className="menu-label">{t.name}</span>
              {locked && (
                <span className="menu-hint">
                  <Lock size={10} /> from initiative
                </span>
              )}
              {on && <Check size={13} className="menu-check" />}
            </button>
          )
        })}
        {canCreate && (
          <button type="button" className={`menu-item ${active === list.length ? 'active' : ''}`} onMouseEnter={() => setActive(list.length)} onClick={() => pick(list.length)}>
            <Plus size={13} />
            <span className="menu-label">Create tag “{name}”</span>
          </button>
        )}
        {rows === 0 && <div className="chip-popover-empty">No tags yet. Type a name to create one.</div>}
      </div>
      <div className="tag-picker-foot">↩ toggle · type a new name to create · Esc done</div>
    </Popover>
  )
}

/** Set, change or remove the one link on an initiative or task */
export function LinkPopover({ anchor, url, onSave, onClose }: { anchor: DOMRect; url?: string; onSave: (url: string | undefined) => void; onClose: () => void }) {
  const [text, setText] = useState(url ?? '')
  const [error, setError] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const save = () => {
    if (!text.trim()) {
      onSave(undefined)
      return onClose()
    }
    const u = normalizeUrl(text)
    if (!u) {
      setError(true)
      return input.current?.focus()
    }
    onSave(u)
    onClose()
  }
  return (
    <Popover anchor={anchor} onClose={onClose} className="link-popover">
      <label className="link-popover-label">
        <Link2 size={13} /> Link
      </label>
      <input
        ref={input}
        autoFocus
        id="plan-link-input"
        className={`text-input ${error ? 'bad' : ''}`}
        value={text}
        spellCheck={false}
        placeholder="https://jira.example.com/browse/ABC-1"
        onChange={(e) => {
          setText(e.target.value)
          setError(false)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            save()
          } else if (e.key === 'Escape') {
            e.preventDefault()
            e.stopPropagation()
            onClose()
          }
        }}
      />
      {error && <div className="link-popover-error">That doesn't look like a web link (https://…) or a mailto: address.</div>}
      <div className="link-popover-actions">
        {url && (
          <button
            type="button"
            className="btn small danger-hover"
            onClick={() => {
              onSave(undefined)
              onClose()
            }}
          >
            <Trash2 size={12} /> Remove link
          </button>
        )}
        <span className="grow" />
        <span className="form-keys">
          <kbd>↩</kbd> save · <kbd>Esc</kbd> cancel
        </span>
      </div>
    </Popover>
  )
}

/** Small toggle-able tag chips for filtering */
export function TagFilter({ ids, value, onChange }: { ids: string[]; value: string[]; onChange: (ids: string[]) => void }) {
  const all = useDirectory((s) => s.tags)
  const tags = all.filter((t) => ids.includes(t.id)).sort((a, b) => a.name.localeCompare(b.name))
  if (!tags.length) return null
  return (
    <div className="tag-filter" id="plan-tag-filter">
      <span className="gantt-label">
        <TagIcon size={11} /> Tags
      </span>
      {tags.map((t: Tag) => (
        <button key={t.id} className={`tag-chip toggle ${value.includes(t.id) ? 'on' : ''}`} style={tagStyle(t.color)} onClick={() => onChange(value.includes(t.id) ? value.filter((x) => x !== t.id) : [...value, t.id])}>
          {t.name}
        </button>
      ))}
      {value.length > 0 && (
        <button className="btn small tag-filter-clear" onClick={() => onChange([])}>
          Clear
        </button>
      )}
    </div>
  )
}

/** An initiative's reference doc: opens it in Notes (creating it the first time) */
export function InitiativeDocButton({ projectId, initiative, always = true }: { projectId: string; initiative: { id: string; name: string; noteId?: string }; always?: boolean }) {
  const note = useNotes((s) => (initiative.noteId ? s.notes.find((n) => n.id === initiative.noteId) : undefined))
  if (!note && !always) return null
  return (
    <button
      className={`plan-doc-icon ${note ? 'has-doc' : ''}`}
      data-init-doc={initiative.id}
      title={note ? `Open ${note.id.replace(/\.md$/, '').split('/').join(' › ')} in Notes` : `Create a reference doc for ${initiative.name} (Notes › Initiatives)`}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={async (e) => {
        e.stopPropagation()
        const id = await useDirectory.getState().ensureInitiativeNote(projectId, initiative.id)
        if (id) await openInNotes(id)
      }}
    >
      {note ? <FileText size={12} /> : <FilePlus size={12} />}
    </button>
  )
}
