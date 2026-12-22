import { Check, CircleDot } from 'lucide-react'
import { useMemo, useState } from 'react'
import { SEVERITY_LABEL, sortIssues, STATUS_LABEL } from '@shared/issues'
import type { Issue } from '@shared/types'
import { useDirectory } from '../store/directory'
import { SectionHead } from '../directory/sections'

/** Issues linked to a project, application or contact (open first; resolved on request) */
export function IssueMiniList({ filter, emptyHint, title = 'Issues' }: { filter: (i: Issue) => boolean; emptyHint: string; title?: string }) {
  const all = useDirectory((s) => s.issues)
  const [showResolved, setShowResolved] = useState(false)
  const mine = useMemo(() => sortIssues(all.filter(filter)), [all, filter])
  const open = mine.filter((i) => i.status !== 'resolved')
  const resolved = mine.length - open.length
  const list = showResolved ? mine : open
  if (!mine.length) return null

  return (
    <section className="record-section">
      <SectionHead
        title={title}
        count={open.length}
        action={
          resolved > 0 ? (
            <button className="btn small" onClick={() => setShowResolved((v) => !v)}>
              <Check size={12} /> {showResolved ? 'Hide' : 'Show'} {resolved} resolved
            </button>
          ) : undefined
        }
      />
      {list.length === 0 ? (
        <p className="muted">
          <CircleDot size={13} className="inline-icon" /> {emptyHint}
        </p>
      ) : (
        <div className="project-todos issue-mini">
          {list.map((i) => (
            <div key={i.id} className={`project-todo ${i.status === 'resolved' ? 'done' : ''}`} onClick={() => useDirectory.getState().goTo('issues', i.id)} title="Open in Issues">
              <span className={`sev-dot sev-${i.severity}`} title={`${SEVERITY_LABEL[i.severity]} severity`} />
              <span className="issue-key">{i.key}</span>
              <span className="project-todo-title">{i.name}</span>
              <span className={`status-pill st-${i.status}`}>{STATUS_LABEL[i.status]}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
