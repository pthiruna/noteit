import { useEffect, useRef, useState } from 'react'
import { dismissToast, useApp } from '../store/app'
import { Modal } from './ui'

export function PromptDialog() {
  const req = useApp((s) => s.prompt)
  const [value, setValue] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!req) return
    setValue(req.initial ?? '')
    requestAnimationFrame(() => inputRef.current?.select())
  }, [req])

  if (!req) return null
  return (
    <Modal onClose={() => req.resolve(null)} className="dialog">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (value.trim()) req.resolve(value)
        }}
      >
        <div className="dialog-title">{req.title}</div>
        <input
          ref={inputRef}
          className="text-input"
          autoFocus
          value={value}
          placeholder={req.placeholder}
          spellCheck={false}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault()
              req.resolve(null)
            } else if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
              e.preventDefault()
              if (value.trim()) req.resolve(value)
            }
          }}
        />
        <div className="dialog-actions">
          <button type="button" className="btn" onClick={() => req.resolve(null)}>
            Cancel <kbd>Esc</kbd>
          </button>
          <button type="submit" className="btn primary" disabled={!value.trim()}>
            {req.confirmLabel ?? 'OK'} <kbd>↩</kbd>
          </button>
        </div>
      </form>
    </Modal>
  )
}

export function ConfirmDialog() {
  const req = useApp((s) => s.confirm)
  const okRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (req) requestAnimationFrame(() => okRef.current?.focus())
  }, [req])
  if (!req) return null
  return (
    <Modal onClose={() => req.resolve(false)} className="dialog">
      <div
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault()
            req.resolve(false)
          } else if (e.key === 'Enter') {
            e.preventDefault()
            req.resolve(true)
          }
        }}
      >
        <div className="dialog-title">{req.title}</div>
        {req.message && <p className="dialog-message">{req.message}</p>}
        <div className="dialog-actions">
          <button className="btn" onClick={() => req.resolve(false)}>
            Cancel <kbd>Esc</kbd>
          </button>
          <button ref={okRef} className={`btn ${req.danger ? 'danger' : 'primary'}`} onClick={() => req.resolve(true)}>
            {req.confirmLabel ?? 'OK'} <kbd>↩</kbd>
          </button>
        </div>
      </div>
    </Modal>
  )
}

export function Toasts() {
  const toasts = useApp((s) => s.toasts)
  return (
    <div className="toasts">
      {toasts.map((t) => (
        <div key={t.id} className="toast">
          <span>{t.message}</span>
          {t.action && (
            <button
              className="toast-action"
              onClick={() => {
                t.action!.run()
                dismissToast(t.id)
              }}
            >
              {t.action.label}
            </button>
          )}
        </div>
      ))}
    </div>
  )
}
