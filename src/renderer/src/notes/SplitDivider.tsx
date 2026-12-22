import { useRef, useState } from 'react'
import { clampSplit } from '@shared/layout'
import { useApp } from '../store/app'

/**
 * The handle between the editor and the preview (split layout). Drag it, use ←/→ when focused,
 * or double-click to go back to half and half. The width is kept in settings.
 */
export function SplitDivider({ onLive }: { onLive: (ratio: number | null) => void }) {
  const saved = useApp((s) => clampSplit(s.settings?.splitRatio))
  const [dragging, setDragging] = useState(false)
  const live = useRef<number | null>(null)
  const save = (splitRatio: number) => useApp.getState().updateSettings({ splitRatio: clampSplit(splitRatio) })

  const move = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return
    const body = e.currentTarget.parentElement!.getBoundingClientRect()
    live.current = clampSplit((e.clientX - body.left) / body.width)
    onLive(live.current)
  }
  const end = () => {
    if (!dragging) return
    setDragging(false)
    if (live.current !== null) save(live.current)
    live.current = null
    onLive(null)
  }

  return (
    <div
      className={`split-divider ${dragging ? 'dragging' : ''}`}
      id="split-divider"
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize editor and preview"
      aria-valuemin={20}
      aria-valuemax={80}
      aria-valuenow={Math.round(saved * 100)}
      tabIndex={0}
      title="Drag to resize · double-click for half and half · ←/→ when focused"
      onPointerDown={(e) => {
        if (e.button !== 0) return
        e.preventDefault()
        e.currentTarget.setPointerCapture(e.pointerId)
        setDragging(true)
      }}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
      onLostPointerCapture={end}
      onDoubleClick={() => save(0.5)}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault()
          save(saved + (e.key === 'ArrowLeft' ? -0.05 : 0.05))
        }
      }}
    >
      <span className="split-divider-grip" />
    </div>
  )
}
