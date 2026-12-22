import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

export function Kbd({ keys }: { keys: string[] }) {
  return (
    <span className="kbd-group">
      {keys.map((k, i) => (
        <kbd key={i}>{k}</kbd>
      ))}
    </span>
  )
}

/** Render text with [start, end) ranges wrapped in <mark>. */
export function Highlight({ text, ranges }: { text: string; ranges: [number, number][] }) {
  if (!ranges.length) return <>{text}</>
  const out: ReactNode[] = []
  let pos = 0
  ranges.forEach(([s, e], i) => {
    if (s > pos) out.push(text.slice(pos, s))
    out.push(<mark key={i}>{text.slice(s, e)}</mark>)
    pos = e
  })
  out.push(text.slice(pos))
  return <>{out}</>
}

/** Floating layer anchored below a rectangle; closes on outside click or Escape. */
export function Popover({
  anchor,
  onClose,
  children,
  align = 'left',
  className = ''
}: {
  anchor: DOMRect
  onClose: () => void
  children: ReactNode
  align?: 'left' | 'right'
  className?: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ top: anchor.bottom + 6, left: anchor.left, visible: false })

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const { width, height } = el.getBoundingClientRect()
    let left = align === 'right' ? anchor.right - width : anchor.left
    left = Math.max(8, Math.min(left, window.innerWidth - width - 8))
    let top = anchor.bottom + 6
    if (top + height > window.innerHeight - 8) top = Math.max(8, anchor.top - height - 6)
    setPos({ top, left, visible: true })
  }, [anchor, align])

  // It renders hidden while it measures, and hidden elements can't take focus, so autoFocus inside
  // misses: once visible, focus its first field (unless something inside already has focus)
  useEffect(() => {
    const el = ref.current
    if (!pos.visible || !el || el.contains(document.activeElement)) return
    el.querySelector<HTMLElement>('input, textarea, [data-autofocus]')?.focus()
  }, [pos.visible])

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        onClose()
      }
    }
    document.addEventListener('mousedown', onDown, true)
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('mousedown', onDown, true)
      document.removeEventListener('keydown', onKey, true)
    }
  }, [onClose])

  return createPortal(
    <div
      ref={ref}
      className={`popover ${className}`}
      style={{ top: pos.top, left: pos.left, visibility: pos.visible ? 'visible' : 'hidden' }}
    >
      {children}
    </div>,
    document.body
  )
}

export interface MenuItem {
  id: string
  label: ReactNode
  icon?: ReactNode
  hint?: ReactNode
  checked?: boolean
  indent?: number
  separatorBefore?: boolean
}

/** Keyboard-navigable menu (↑/↓ or j/k, Enter). Focuses itself on mount. */
export function Menu({ items, onSelect }: { items: MenuItem[]; onSelect: (id: string) => void }) {
  const [active, setActive] = useState(() => Math.max(0, items.findIndex((i) => i.checked)))
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => ref.current?.focus(), [])
  return (
    <div
      ref={ref}
      className="menu"
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key === 'ArrowDown' || e.key === 'j') setActive((a) => Math.min(items.length - 1, a + 1))
        else if (e.key === 'ArrowUp' || e.key === 'k') setActive((a) => Math.max(0, a - 1))
        else if (e.key === 'Enter' || e.key === ' ') onSelect(items[active].id)
        else return
        e.preventDefault()
        e.stopPropagation()
      }}
    >
      {items.map((item, i) => (
        <div key={item.id}>
          {item.separatorBefore && <div className="menu-sep" />}
          <button
            className={`menu-item ${i === active ? 'active' : ''}`}
            style={item.indent ? { paddingLeft: 10 + item.indent * 14 } : undefined}
            onMouseEnter={() => setActive(i)}
            onClick={() => onSelect(item.id)}
          >
            <span className="menu-icon">{item.icon}</span>
            <span className="menu-label">{item.label}</span>
            {item.hint && <span className="menu-hint">{item.hint}</span>}
            {item.checked && <span className="menu-check">✓</span>}
          </button>
        </div>
      ))}
    </div>
  )
}

export function Modal({ onClose, children, className = '' }: { onClose: () => void; children: ReactNode; className?: string }) {
  return createPortal(
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${className}`}>{children}</div>
    </div>,
    document.body
  )
}
