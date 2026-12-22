import { Check, Plus } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { KIND_LABELS, sortByName } from '@shared/directory'
import type { ItemKind } from '@shared/types'
import { Popover } from '../components/ui'
import { useDirectory } from '../store/directory'
import { LinkChip } from './common'

/** Multi-select for a form: chips for what's chosen, and an "Add…" popover with search. */
export function ChipSelect({ kind, value, onChange }: { kind: ItemKind; value: string[]; onChange: (ids: string[]) => void }) {
  const items: { id: string; name: string }[] = useDirectory((s) => s[kind])
  const [anchor, setAnchor] = useState<DOMRect | null>(null)
  const [q, setQ] = useState('')
  const [active, setActive] = useState(0)
  const btn = useRef<HTMLButtonElement>(null)
  const label = KIND_LABELS[kind]

  const chosen = sortByName(items.filter((i) => value.includes(i.id)))
  const list = useMemo(() => {
    const t = q.trim().toLowerCase()
    return sortByName(items).filter((i) => !t || i.name.toLowerCase().includes(t))
  }, [items, q])
  const canCreate = q.trim() && !items.some((i) => i.name.toLowerCase() === q.trim().toLowerCase())
  const rows = list.length + (canCreate ? 1 : 0)

  const toggle = (id: string) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id])
  const pick = async (i: number) => {
    if (i < list.length) toggle(list[i].id)
    else if (canCreate) {
      const id = await useDirectory.getState().quickCreate(kind, q.trim())
      onChange([...value, id])
      setQ('')
    }
  }

  return (
    <div className="chip-select">
      {chosen.map((i) => (
        <LinkChip key={i.id} kind={kind} label={i.name} onRemove={() => toggle(i.id)} />
      ))}
      <button
        ref={btn}
        type="button"
        className="chip-add"
        onClick={(e) => {
          setQ('')
          setActive(0)
          setAnchor(e.currentTarget.getBoundingClientRect())
        }}
      >
        <Plus size={12} /> Add {label.one}
      </button>
      {anchor && (
        <Popover
          anchor={anchor}
          onClose={() => {
            setAnchor(null)
            btn.current?.focus()
          }}
          className="chip-popover"
        >
          <input
            autoFocus
            className="chip-popover-input"
            placeholder={`Find or create a ${label.one}…`}
            value={q}
            onChange={(e) => {
              setQ(e.target.value)
              setActive(0)
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown' || (e.ctrlKey && e.key === 'n')) setActive((a) => Math.min(rows - 1, a + 1))
              else if (e.key === 'ArrowUp' || (e.ctrlKey && e.key === 'p')) setActive((a) => Math.max(0, a - 1))
              else if (e.key === 'Enter') void pick(active)
              else return
              e.preventDefault()
              e.stopPropagation()
            }}
          />
          <div className="chip-popover-list">
            {list.map((i, n) => (
              <button
                key={i.id}
                type="button"
                className={`menu-item ${n === active ? 'active' : ''}`}
                onMouseEnter={() => setActive(n)}
                onClick={() => pick(n)}
              >
                <span className="menu-label">{i.name}</span>
                {value.includes(i.id) && <Check size={13} className="menu-check" />}
              </button>
            ))}
            {canCreate && (
              <button
                type="button"
                className={`menu-item ${active === list.length ? 'active' : ''}`}
                onMouseEnter={() => setActive(list.length)}
                onClick={() => pick(list.length)}
              >
                <Plus size={13} />
                <span className="menu-label">Create “{q.trim()}”</span>
              </button>
            )}
            {rows === 0 && <div className="chip-popover-empty">No {label.many.toLowerCase()} yet. Type a name to create one.</div>}
          </div>
        </Popover>
      )}
    </div>
  )
}
