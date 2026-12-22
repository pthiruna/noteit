import { Calculator as CalcIcon, Copy, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { evaluate, formatNumber, withAns } from '@shared/calc'
import { toast, useApp } from '../store/app'

const MAX_TAPE = 100

/** Tools › Calculator: type an expression, ↩ to keep it on the tape. No mouse needed. */
export function Calculator() {
  const tape = useApp((s) => s.settings?.calcHistory ?? [])
  const [input, setInput] = useState('')
  /** Position while browsing the tape with ↑/↓ (null = typing a new line) */
  const [browse, setBrowse] = useState<number | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const tapeRef = useRef<HTMLDivElement>(null)
  const ans = tape.length ? tape[tape.length - 1].value : 0
  const expr = withAns(input)
  const live = useMemo(() => (input.trim() ? evaluate(expr, ans) : null), [expr, ans, input])

  useEffect(() => inputRef.current?.focus(), [])
  useEffect(() => {
    tapeRef.current?.querySelector('.calc-line.browsing')?.scrollIntoView({ block: 'nearest' })
  }, [browse])
  useEffect(() => {
    if (browse === null && tapeRef.current) tapeRef.current.scrollTop = tapeRef.current.scrollHeight
  }, [tape.length, browse])

  const save = (next: { expr: string; value: number }[]) => useApp.getState().updateSettings({ calcHistory: next.slice(-MAX_TAPE) })
  const copy = (v: number) => {
    void navigator.clipboard.writeText(String(v))
    toast(`Copied ${formatNumber(v)}`)
  }

  const commit = () => {
    if (!input.trim() || !live?.ok) return
    save([...tape, { expr: expr.replace(/^ans /, input.trim().match(/^[-+*/^%]/) ? 'ans ' : ''), value: live.value }])
    setInput('')
    setBrowse(null)
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || (e.key === '=' && !e.metaKey)) {
      e.preventDefault()
      commit()
    } else if (e.key === 'ArrowUp' && tape.length) {
      e.preventDefault()
      const i = browse === null ? tape.length - 1 : Math.max(0, browse - 1)
      setBrowse(i)
      setInput(tape[i].expr)
    } else if (e.key === 'ArrowDown' && browse !== null) {
      e.preventDefault()
      const i = browse + 1
      if (i >= tape.length) {
        setBrowse(null)
        setInput('')
      } else {
        setBrowse(i)
        setInput(tape[i].expr)
      }
    } else if (e.key === 'Escape') {
      e.preventDefault()
      if (input || browse !== null) {
        setInput('')
        setBrowse(null)
      } else document.getElementById('tools-list')?.focus()
    } else if (e.metaKey && e.key === 'c' && inputRef.current?.selectionStart === inputRef.current?.selectionEnd) {
      // ⌘C with nothing selected copies the result
      e.preventDefault()
      const v = live?.ok ? live.value : tape.length ? ans : null
      if (v !== null) copy(v)
    } else if (e.metaKey && e.key === 'Backspace') {
      e.preventDefault()
      save([])
      toast('Calculator history cleared')
    } else if (e.key === 'Tab' && !e.shiftKey) {
      // Tab puts the last answer into the expression
      e.preventDefault()
      const el = e.currentTarget
      const at = el.selectionStart ?? input.length
      const text = String(browse !== null ? tape[browse].value : ans)
      setInput(input.slice(0, at) + text + input.slice(el.selectionEnd ?? at))
      requestAnimationFrame(() => el.setSelectionRange(at + text.length, at + text.length))
    }
  }

  return (
    <div className="calculator" onMouseDown={(e) => e.target === e.currentTarget && inputRef.current?.focus()}>
      <div className="calc-head">
        <CalcIcon size={16} />
        <h2>Calculator</h2>
        <span className="grow" />
        {tape.length > 0 && (
          <button className="btn small" onClick={() => save([])} title="Clear history (⌘⌫)">
            <Trash2 size={12} /> Clear
          </button>
        )}
      </div>

      <div className="calc-tape" ref={tapeRef}>
        {tape.length === 0 && (
          <div className="calc-empty">
            Type a calculation and press <kbd>↩</kbd>. Try <code>12.5 * 4</code>, <code>200 + 15%</code>, <code>(3 + 4)^2</code>, <code>sqrt(2)</code>.
          </div>
        )}
        {tape.map((l, i) => (
          <div key={i} className={`calc-line ${browse === i ? 'browsing' : ''}`} onClick={() => (setInput(l.expr), setBrowse(i), inputRef.current?.focus())}>
            <span className="calc-expr">{l.expr}</span>
            <span className="calc-eq">=</span>
            <span className="calc-value">{formatNumber(l.value)}</span>
            <button className="icon-btn tiny" title="Copy" onClick={(e) => (e.stopPropagation(), copy(l.value))}>
              <Copy size={11} />
            </button>
          </div>
        ))}
      </div>

      <div className={`calc-input-row ${live && !live.ok ? 'bad' : ''}`}>
        <input
          ref={inputRef}
          id="calc-input"
          value={input}
          spellCheck={false}
          autoComplete="off"
          placeholder={tape.length ? 'Next… (start with * + - / to use the last answer)' : 'e.g. 1250 * 12 + 300'}
          onChange={(e) => {
            setInput(e.target.value)
            setBrowse(null)
          }}
          onKeyDown={onKeyDown}
        />
        <span className="calc-live">
          {live ? (live.ok ? <>= {formatNumber(live.value)}</> : <span className="calc-error">{live.error}</span>) : tape.length ? <>ans = {formatNumber(ans)}</> : null}
        </span>
      </div>

      <div className="cal-foot">
        <kbd>↩</kbd> keep · <kbd>↑</kbd>
        <kbd>↓</kbd> history · <kbd>Tab</kbd> insert last answer · <kbd>⌘C</kbd> copy result · <kbd>Esc</kbd> clear · <kbd>⌘⌫</kbd> clear history · <code>+ − × ÷ ^ % ( )</code>, <code>sqrt round min max</code>, <code>pi</code>, <code>ans</code>
      </div>
    </div>
  )
}
