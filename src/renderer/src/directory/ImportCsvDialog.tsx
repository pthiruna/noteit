import { AlertTriangle, Check, FileSpreadsheet, FolderKanban, Upload, X } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { CSV_EXAMPLE, mergeIntoPlan, readImport, type ParsedImport } from '@shared/csvImport'
import { localDate } from '@shared/todos'
import { Modal } from '../components/ui'
import { useApp } from '../store/app'
import { useDirectory, type ImportResult } from '../store/directory'

type Step = { kind: 'pick'; error?: string } | { kind: 'preview'; file: string; parsed: ParsedImport } | { kind: 'done'; results: ImportResult[] }

/**
 * Projects › Import CSV: pick a file with Project, Initiative, Task, Start Date, End Date, Milestones,
 * Initiative link, Task link; see what it will create or update; import.
 */
export function ImportCsvDialog() {
  const target = useDirectory((s) => s.importTarget)
  const domains = useDirectory((s) => s.domains)
  const projects = useDirectory((s) => s.projects)
  const resolution = useApp((s) => s.settings?.defaultResolution ?? 'months')
  const [domainId, setDomainId] = useState<string | null>(target?.domainId ?? null)
  const [step, setStep] = useState<Step>({ kind: 'pick' })
  const [dragOver, setDragOver] = useState(false)
  const [showNotes, setShowNotes] = useState(true)
  const [busy, setBusy] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const close = () => {
    useApp.getState().setOverlay(null)
    useDirectory.setState({ importTarget: null })
  }

  const readFile = async (file: File | undefined) => {
    if (!file) return
    if (!/\.(csv|txt)$/i.test(file.name) && file.type !== 'text/csv') return setStep({ kind: 'pick', error: `${file.name} isn't a .csv file.` })
    if (file.size > 5_000_000) return setStep({ kind: 'pick', error: 'That file is larger than 5 MB.' })
    const parsed = readImport(await file.text(), localDate())
    if (parsed.missing.length) return setStep({ kind: 'pick', error: `${file.name} has no ${parsed.missing.join(' or ')} column. The first row must be the column names.` })
    if (!parsed.projects.length) return setStep({ kind: 'pick', error: `Nothing to import in ${file.name}${parsed.notes.length ? `: ${parsed.notes[0].message} (row ${parsed.notes[0].row})` : '.'}` })
    setStep({ kind: 'preview', file: file.name, parsed })
  }

  // What each project will get (a dry run of the merge)
  const preview = useMemo(() => {
    if (step.kind !== 'preview') return []
    return step.parsed.projects.map((ip) => {
      const existing = projects.find((p) => p.name.trim().toLowerCase() === ip.name.trim().toLowerCase())
      const { counts, notes } = mergeIntoPlan(existing?.plan, ip, { today: localDate(), resolution })
      return { ip, existing, counts, notes, domain: existing ? domains.find((d) => d.id === existing.domainId)?.name ?? 'No domain' : undefined }
    })
  }, [step, projects, domains, resolution])

  const doImport = async () => {
    if (step.kind !== 'preview') return
    setBusy(true)
    const results = await useDirectory.getState().importProjects(step.parsed.projects, domainId)
    setBusy(false)
    setStep({ kind: 'done', results })
  }

  const totalNotes = step.kind === 'preview' ? step.parsed.notes.length + preview.reduce((n, p) => n + p.notes.length, 0) : 0

  return (
    <Modal onClose={close} className="import-dialog">
      <div
        className="import-body"
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault()
            close()
          } else if (e.key === 'Enter' && e.metaKey && step.kind === 'preview') {
            e.preventDefault()
            void doImport()
          }
        }}
      >
        <div className="new-contact-head">
          <FileSpreadsheet size={16} className="import-icon" />
          <h2>Import projects from CSV</h2>
          <span className="grow" />
          <button type="button" className="icon-btn" title="Close (Esc)" onClick={close}>
            <X size={15} />
          </button>
        </div>

        {step.kind === 'pick' && (
          <div className="new-contact-body">
            <label className="form-field">
              <span className="form-label">New projects go into</span>
              <select className="select" id="import-domain" value={domainId ?? ''} onChange={(e) => setDomainId(e.target.value || null)}>
                <option value="">No domain</option>
                {[...domains]
                  .sort((a, b) => a.name.localeCompare(b.name))
                  .map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
              </select>
              <span className="form-hint">Projects that already exist (same name) are updated where they are.</span>
            </label>
            <div
              className={`import-drop ${dragOver ? 'over' : ''}`}
              onDragOver={(e) => {
                e.preventDefault()
                setDragOver(true)
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault()
                setDragOver(false)
                void readFile(e.dataTransfer.files[0])
              }}
            >
              <Upload size={22} />
              <div>Drop a .csv file here, or</div>
              <button type="button" className="btn primary" id="import-choose" autoFocus onClick={() => fileRef.current?.click()}>
                Choose a CSV file…
              </button>
              <input
                ref={fileRef}
                id="import-file"
                type="file"
                accept=".csv,text/csv"
                hidden
                onChange={(e) => {
                  void readFile(e.target.files?.[0])
                  e.target.value = ''
                }}
              />
            </div>
            {step.error && (
              <div className="import-error">
                <AlertTriangle size={14} /> {step.error}
              </div>
            )}
            <details className="import-format">
              <summary>File format</summary>
              <p>
                A header row with <b>Project, Initiative, Task, Start Date, End Date, Milestones, Initiative link, Task link</b> (Project and Initiative are required). One row per task; a blank Project or Initiative means
                the same as the row above. Dates like <code>2027-03-01</code>, <code>3/1/2027</code> or <code>Mar 1 2027</code>. Milestones: <code>[{'{'}"Beta":"2027-03-15"{'}'}]</code> — they go on that row's task.
                Existing projects, initiatives and tasks are matched by name and updated; nothing is deleted.
              </p>
              <pre>{CSV_EXAMPLE}</pre>
            </details>
          </div>
        )}

        {step.kind === 'preview' && (
          <div className="new-contact-body">
            <div className="import-file-line">
              <FileSpreadsheet size={13} /> {step.file} · {step.parsed.rows} row{step.parsed.rows === 1 ? '' : 's'}
            </div>
            <div className="import-table" role="table">
              <div className="import-tr head" role="row">
                <span>Project</span>
                <span>Initiatives</span>
                <span>Tasks</span>
                <span>Milestones</span>
              </div>
              {preview.map(({ ip, existing, counts, domain }) => (
                <div key={ip.name} className="import-tr" role="row">
                  <span className="import-project">
                    <FolderKanban size={13} />
                    <span>{existing?.name ?? ip.name}</span>
                    <span className={`import-badge ${existing ? 'update' : 'new'}`}>{existing ? `update · ${domain}` : 'new'}</span>
                  </span>
                  <span>{plus(counts.initiatives, ip.initiatives.length)}</span>
                  <span>
                    {plus(counts.tasks, ip.initiatives.reduce((n, i) => n + i.tasks.length, 0))}
                    {counts.updatedTasks > 0 && <small> · {counts.updatedTasks} changed</small>}
                  </span>
                  <span>{counts.milestones ? `+${counts.milestones}` : '—'}</span>
                </div>
              ))}
            </div>
            {totalNotes > 0 && (
              <div className="import-notes">
                <button type="button" className="import-notes-toggle" onClick={() => setShowNotes((v) => !v)}>
                  <AlertTriangle size={13} /> {totalNotes} thing{totalNotes === 1 ? '' : 's'} to check {showNotes ? '▾' : '▸'}
                </button>
                {showNotes && (
                  <ul>
                    {step.parsed.notes.map((n, i) => (
                      <li key={`r${i}`}>
                        <span className="import-row">Row {n.row}</span> {n.message}
                      </li>
                    ))}
                    {preview.flatMap((p) => p.notes.map((n, i) => <li key={`${p.ip.name}${i}`}>{n}</li>))}
                  </ul>
                )}
              </div>
            )}
          </div>
        )}

        {step.kind === 'done' && (
          <div className="new-contact-body">
            <div className="import-done">
              <Check size={18} /> Imported {step.results.length} project{step.results.length === 1 ? '' : 's'}.
            </div>
            <div className="import-table">
              {step.results.map((r) => (
                <div key={r.id} className="import-tr done" role="row">
                  <span className="import-project">
                    <FolderKanban size={13} />
                    <span>{r.name}</span>
                    <span className={`import-badge ${r.created ? 'new' : 'update'}`}>{r.created ? 'created' : 'updated'}</span>
                  </span>
                  <span>
                    +{r.counts.initiatives} initiatives · +{r.counts.tasks} tasks{r.counts.updatedTasks ? ` (${r.counts.updatedTasks} changed)` : ''} · +{r.counts.milestones} milestones
                  </span>
                  <button
                    className="btn small"
                    onClick={() => {
                      close()
                      useApp.getState().updateSettings({ projectSection: 'planning' })
                      useDirectory.getState().goTo('projects', r.id)
                    }}
                  >
                    Open plan
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="form-actions new-contact-foot">
          {step.kind === 'preview' ? (
            <>
              <span className="form-keys">
                <kbd>⌘↩</kbd> import · <kbd>Esc</kbd> cancel
              </span>
              <span className="grow" />
              <button type="button" className="btn" onClick={() => setStep({ kind: 'pick' })}>
                Choose another file
              </button>
              <button type="button" className="btn primary" id="import-go" disabled={busy} onClick={() => void doImport()}>
                <Upload size={13} /> Import {preview.length} project{preview.length === 1 ? '' : 's'}
              </button>
            </>
          ) : (
            <>
              <span className="grow" />
              <button type="button" className="btn" onClick={close}>
                {step.kind === 'done' ? 'Done' : 'Cancel'}
              </button>
            </>
          )}
        </div>
      </div>
    </Modal>
  )
}

/** "+3 new of 5" style counts */
function plus(added: number, total: number) {
  if (!total) return '—'
  return added === total ? `+${added}` : added ? `+${added} new of ${total}` : `${total} (all exist)`
}
