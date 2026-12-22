import { Plus, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { planTagIds, TAG_COLOR_ORDER, TAG_COLORS } from '@shared/gantt'
import type { TagColor } from '@shared/types'
import { Popover } from '../components/ui'
import { useDirectory } from '../store/directory'
import { tagStyle } from './TagChips'

/** Settings › Tags: the shared tag list — add, rename, recolour, delete */
export function TagSettings() {
  const tags = useDirectory((s) => s.tags)
  const projects = useDirectory((s) => s.projects)
  const [name, setName] = useState('')
  const [colorFor, setColorFor] = useState<{ id: string; anchor: DOMRect } | null>(null)
  const usage = useMemo(() => {
    const m = new Map<string, number>()
    for (const p of projects) for (const id of planTagIds(p.plan)) m.set(id, (m.get(id) ?? 0) + 1)
    return m
  }, [projects])
  const sorted = [...tags].sort((a, b) => a.name.localeCompare(b.name))
  const { createTag, updateTag, deleteTag } = useDirectory.getState()
  const add = () => {
    if (!name.trim()) return
    createTag(name)
    setName('')
  }

  return (
    <>
      <div className="settings-block">
        <div className="settings-label">Tags</div>
        <div className="settings-hint">
          Tags label plan initiatives and tasks in every project; an initiative's tags apply to all its tasks. Add them while editing a plan (the tag button on a row, or ⌘⇧T), or here.
        </div>
        <div className="tag-new">
          <input
            className="text-input"
            id="tag-new-name"
            placeholder="New tag name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                add()
              }
            }}
          />
          <button className="btn" onClick={add} disabled={!name.trim()}>
            <Plus size={13} /> New tag
          </button>
        </div>
        {sorted.length === 0 ? (
          <p className="muted">No tags yet.</p>
        ) : (
          <div className="tag-settings-list">
            {sorted.map((t) => (
              <div key={t.id} className="tag-settings-row">
                <button className="tag-swatch" style={tagStyle(t.color)} title="Change colour" onClick={(e) => setColorFor({ id: t.id, anchor: e.currentTarget.getBoundingClientRect() })} />
                <input
                  className="tag-name-input"
                  defaultValue={t.name}
                  key={t.name}
                  onBlur={(e) => e.target.value.trim() !== t.name && updateTag(t.id, { name: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
                    else if (e.key === 'Escape') {
                      ;(e.target as HTMLInputElement).value = t.name
                      ;(e.target as HTMLInputElement).blur()
                      e.stopPropagation()
                    }
                  }}
                />
                <span className="tag-chip" style={tagStyle(t.color)}>
                  {t.name}
                </span>
                <span className="tag-usage">{usage.get(t.id) ? `used in ${usage.get(t.id)} project${usage.get(t.id) === 1 ? '' : 's'}` : 'not used'}</span>
                <button className="icon-btn tiny danger-hover" title="Delete tag (removed from every plan; Undo in the message)" onClick={() => deleteTag(t.id)}>
                  <Trash2 size={12} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
      {colorFor && (
        <Popover anchor={colorFor.anchor} onClose={() => setColorFor(null)} className="color-popover">
          <div className="init-colors">
            {TAG_COLOR_ORDER.map((c) => (
              <button
                key={c}
                className={`tag-swatch ${tags.find((t) => t.id === colorFor.id)?.color === c ? 'on' : ''}`}
                style={tagStyle(c as TagColor)}
                title={TAG_COLORS[c].label}
                onClick={() => {
                  updateTag(colorFor.id, { color: c })
                  setColorFor(null)
                }}
              />
            ))}
          </div>
        </Popover>
      )}
    </>
  )
}
