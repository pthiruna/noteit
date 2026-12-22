import { Search } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Modal } from './ui'

export interface PickerItem {
  id: string
  label: ReactNode
  sub?: ReactNode
  right?: ReactNode
  icon?: ReactNode
  group?: string
}

interface Props {
  placeholder: string
  query: string
  onQuery: (q: string) => void
  items: PickerItem[]
  /** `meta` is true when chosen with ⌘↩ or ⌘-click */
  onSelect: (item: PickerItem, mods?: { meta: boolean }) => void
  onClose: () => void
  emptyText?: string
  footer?: ReactNode
  className?: string
}

/** Spotlight-style list with a search box. ↑/↓ (or ⌃N/⌃P, ⌃J/⌃K) to move, ↩ to pick, Esc to close. */
export function Picker({ placeholder, query, onQuery, items, onSelect, onClose, emptyText = 'No results', footer, className = '' }: Props) {
  const [active, setActive] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)

  // Back to the top when the search changes (not when items merely update, e.g. a toggled check mark)
  useEffect(() => setActive(0), [query])
  useEffect(() => setActive((a) => Math.min(a, Math.max(0, items.length - 1))), [items.length])
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [active])

  const move = (delta: number) => setActive((a) => (items.length ? (a + delta + items.length) % items.length : 0))

  return (
    <Modal onClose={onClose} className={`picker ${className}`}>
      <div className="picker-input">
        <Search size={16} />
        <input
          autoFocus
          value={query}
          placeholder={placeholder}
          spellCheck={false}
          onChange={(e) => onQuery(e.target.value)}
          onKeyDown={(e) => {
            const ctrl = e.ctrlKey && !e.metaKey
            if (e.key === 'ArrowDown' || (ctrl && (e.key === 'n' || e.key === 'j'))) move(1)
            else if (e.key === 'ArrowUp' || (ctrl && (e.key === 'p' || e.key === 'k'))) move(-1)
            else if (e.key === 'Enter') items[active] && onSelect(items[active], { meta: e.metaKey })
            else if (e.key === 'Escape') onClose()
            else return
            e.preventDefault()
            e.stopPropagation()
          }}
        />
      </div>
      <div className="picker-list" ref={listRef}>
        {items.length === 0 && <div className="picker-empty">{emptyText}</div>}
        {items.map((item, i) => (
          <div key={item.id}>
            {item.group && item.group !== items[i - 1]?.group && <div className="picker-group">{item.group}</div>}
            <div
              data-index={i}
              className={`picker-item ${i === active ? 'active' : ''}`}
              onMouseMove={() => i !== active && setActive(i)}
              onClick={(e) => onSelect(item, { meta: e.metaKey })}
            >
              {item.icon && <span className="picker-icon">{item.icon}</span>}
              <div className="picker-text">
                <div className="picker-label">{item.label}</div>
                {item.sub && <div className="picker-sub">{item.sub}</div>}
              </div>
              {item.right && <span className="picker-right">{item.right}</span>}
            </div>
          </div>
        ))}
      </div>
      {footer && <div className="picker-footer">{footer}</div>}
    </Modal>
  )
}
