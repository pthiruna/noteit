import { format } from 'date-fns'
import { Check, User, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Modal } from '../components/ui'
import { useDirectory } from '../store/directory'
import { RefPicker } from './IssueView'

/** Resolving an issue: what fixed it (markdown), who, and when. Saved on the issue and in its note. */
export function ResolveDialog() {
  const id = useDirectory((s) => s.resolving)
  const issue = useDirectory((s) => s.issues.find((i) => i.id === s.resolving))
  const contacts = useDirectory((s) => s.contacts)
  const prev = issue?.resolution
  const [summary, setSummary] = useState(prev?.summary ?? '')
  const [by, setBy] = useState<string | undefined>(prev?.resolvedById)
  const [date, setDate] = useState(format(prev?.resolvedAt ?? Date.now(), 'yyyy-MM-dd'))
  const ref = useRef<HTMLTextAreaElement>(null)
  useEffect(() => ref.current?.focus(), [])

  if (!id || !issue) return null
  const close = () => {
    useDirectory.getState().startResolve(null)
    requestAnimationFrame(() => document.getElementById('issues-list')?.focus())
  }
  const save = async () => {
    if (!summary.trim()) return ref.current?.focus()
    const [y, m, d] = date.split('-').map(Number)
    const at = new Date(y, m - 1, d, new Date().getHours(), new Date().getMinutes()).getTime()
    const resolvedAt = Number.isFinite(at) ? at : Date.now()
    close()
    await useDirectory.getState().setIssueStatus(issue.id, 'resolved', { summary: summary.trim(), resolvedAt, resolvedById: by })
  }

  return (
    <Modal onClose={close} className="resolve-dialog">
      <form
        onSubmit={(e) => (e.preventDefault(), void save())}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && !e.defaultPrevented) {
            e.preventDefault()
            close()
          } else if (e.metaKey && e.key === 'Enter') {
            e.preventDefault()
            void save()
          }
        }}
      >
        <div className="new-contact-head">
          <Check size={16} className="resolve-icon" />
          <h2>
            Resolve <span className="issue-key">{issue.key}</span> {issue.name}
          </h2>
          <span className="grow" />
          <button type="button" className="icon-btn" title="Cancel (Esc)" onClick={close}>
            <X size={15} />
          </button>
        </div>
        <div className="new-contact-body">
          <label className="form-field">
            <span className="form-label">Resolution</span>
            <textarea
              ref={ref}
              id="resolution-text"
              className="text-input textarea"
              rows={6}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="What was wrong and how it was fixed (markdown works). Added to the issue note under ## Resolution."
            />
          </label>
          <div className="form-grid">
            <label className="form-field">
              <span className="form-label">Resolved by</span>
              <RefPicker
                id="pick-resolved-by"
                icon={<User size={12} />}
                placeholder="Optional"
                items={[...contacts].sort((a, b) => a.name.localeCompare(b.name)).map((c) => ({ id: c.id, label: c.name, hint: c.role }))}
                value={by}
                onChange={setBy}
                onCreate={(name) => useDirectory.getState().quickCreateContact(name)}
                noun="contact"
              />
            </label>
            <label className="form-field">
              <span className="form-label">Resolved on</span>
              <input type="date" className="text-input" id="resolution-date" value={date} onChange={(e) => setDate(e.target.value)} />
            </label>
          </div>
        </div>
        <div className="form-actions new-contact-foot">
          <span className="form-keys">
            <kbd>⌘↩</kbd> resolve · <kbd>Esc</kbd> cancel
          </span>
          <span className="grow" />
          <button type="button" className="btn" onClick={close}>
            Cancel
          </button>
          <button type="submit" className="btn primary" id="resolve-save" disabled={!summary.trim()}>
            <Check size={13} /> {prev && issue.status === 'resolved' ? 'Save resolution' : 'Resolve issue'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
