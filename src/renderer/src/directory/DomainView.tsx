import { format } from 'date-fns'
import { Diamond, Download, FileSpreadsheet, FolderKanban, Pencil, Plus, Target, Trash2 } from 'lucide-react'
import { useMemo } from 'react'
import { sortByName } from '@shared/directory'
import { days, domainRollup, INITIATIVE_STATUS_LABELS, relativeDays, type InitiativeStatus, type RollupInitiative } from '@shared/gantt'
import { parseLocalDate } from '@shared/todos'
import type { Domain } from '@shared/types'
import { today } from '../lib/dates'
import { useDirectory } from '../store/directory'
import { ReleaseDate } from './common'
import { DescriptionSection } from './ProjectView'
import { SectionHead } from './sections'
import { openProject, RollupGantt } from './RollupGantt'
import { exportProjectsCsv } from './exportCsv'
import { InitiativeDocButton, LinkIcon, TagChips } from './TagChips'

/** A domain: its projects and their initiatives on one Gantt chart scaled to fit, plus a summary of every initiative. */
export function DomainDetail({ domain }: { domain: Domain }) {
  const all = useDirectory((s) => s.projects)
  const projects = useMemo(() => sortByName(all.filter((p) => p.domainId === domain.id)), [all, domain.id])
  const { startEdit, remove, startCreate, select } = useDirectory.getState()

  const day = today()
  const rollup = useMemo(() => domainRollup(projects, day), [projects, day])
  const initiativeCount = rollup.initiatives.length
  const nm = rollup.nextMilestone

  return (
    <div className="record-detail">
      <div className="record-head">
        <span className="record-icon kind-domains">
          <Target size={20} />
        </span>
        <div className="record-head-text">
          <h1>{domain.name}</h1>
          <span className="record-head-sub">
            Domain · {projects.length} project{projects.length === 1 ? '' : 's'}
          </span>
        </div>
        <span className="grow" />
        <button className="btn" id="domain-import" title="Create or update projects, initiatives and tasks from a CSV file" onClick={() => useDirectory.getState().openImport(domain.id)}>
          <FileSpreadsheet size={13} /> Import CSV
        </button>
        <button className="btn" id="domain-export" title="Save this domain's projects, initiatives, tasks and milestones as a CSV file (the import format)" onClick={() => exportProjectsCsv(projects, domain.name)}>
          <Download size={13} /> Export CSV
        </button>
        <button className="btn" title="Edit (e)" onClick={() => startEdit('domains', domain.id)}>
          <Pencil size={13} /> Edit
        </button>
        <button className="icon-btn danger-hover" title="Delete (⌫)" onClick={() => remove('domains', domain.id)}>
          <Trash2 size={15} />
        </button>
      </div>

      <DescriptionSection text={domain.description} />

      <section className="record-section">
        <SectionHead
          title="Projects"
          count={projects.length}
          action={
            <button className="btn small" onClick={() => startCreate('projects', { domainId: domain.id })}>
              <Plus size={13} /> New project
            </button>
          }
        />
        {projects.length === 0 ? (
          <p className="muted">No projects yet. Drag projects onto “{domain.name}” in the list, or create one here.</p>
        ) : (
          <>
            <div className="summary-stats">
              <Stat label="Projects" value={String(projects.length)} sub={`${projects.filter((p) => p.plan?.tasks.length).length} with a plan`} />
              <Stat label="Initiatives" value={String(initiativeCount)} sub={statusLine(rollup.initiatives)} />
              <Stat label="Tasks" value={rollup.total ? `${rollup.done}/${rollup.total}` : '—'} sub={rollup.total ? `${Math.round((rollup.done / rollup.total) * 100)}% done` : 'none planned'} />
              <Stat label="Next milestone" value={nm ? nm.name : '—'} sub={nm ? `${nm.projectName} · ${fmt(nm.date)} · ${relativeDays(days(day, nm.date))}` : 'none ahead'} />
            </div>
            {rollup.range ? (
              <RollupGantt rollup={rollup} />
            ) : (
              <p className="muted">No dates yet. Give projects a release date or a plan to see them on a timeline.</p>
            )}
            <div className="contact-rows">
              {projects.map((p) => (
                <div key={p.id} className="contact-row" onClick={() => select('projects', p.id)}>
                  <span className="record-icon kind-projects small">
                    <FolderKanban size={14} />
                  </span>
                  <div className="contact-row-text">
                    <span className="contact-row-name">{p.name}</span>
                    <span className="contact-row-sub">{p.description?.split('\n').find((l) => l.trim()) || ' '}</span>
                  </div>
                  <ReleaseDate date={p.releaseDate} compact />
                </div>
              ))}
            </div>
          </>
        )}
      </section>

      {initiativeCount > 0 && (
        <section className="record-section">
          <SectionHead title="Initiatives" count={initiativeCount} />
          <div className="rollup-table" role="table">
            <div className="rollup-tr head" role="row">
              <span>Initiative</span>
              <span>Dates</span>
              <span>Progress</span>
              <span>Next milestone</span>
              <span>Status</span>
            </div>
            {rollup.initiatives.map((i) => (
              <div key={`${i.projectId}:${i.initiative.id}`} role="row" className={`rollup-tr c-${i.initiative.color}`} onClick={() => openProject(i.projectId, true)} title={`Open ${i.projectName}’s plan`}>
                <span className="rollup-td-name">
                  <span className="swatch static" />
                  <span className="rollup-td-text">
                    <span className="rollup-td-title">
                      {i.initiative.name} <LinkIcon url={i.initiative.url} label={i.initiative.name} /> <InitiativeDocButton projectId={i.projectId} initiative={i.initiative} always={false} />
                    </span>
                    <span className="rollup-td-sub">
                      {i.projectName} <TagChips tags={(i.initiative.tagIds ?? []).map((id) => ({ id }))} max={2} />
                    </span>
                  </span>
                </span>
                <span className="rollup-td-dates">{i.start && i.end ? `${fmt(i.start)} – ${fmt(i.end, 'MMM d, yyyy')}` : '—'}</span>
                <span className="rollup-td-progress">
                  <span className="initiative-progress" title={`${i.done} of ${i.total} tasks done`}>
                    <span style={{ width: i.total ? `${(i.done / i.total) * 100}%` : 0 }} />
                  </span>
                  <span className="initiative-item-count">
                    {i.done}/{i.total}
                  </span>
                </span>
                <span className={`rollup-td-ms ${i.nextMilestone ? `m-${i.nextMilestone.color ?? 'amber'}` : ''}`}>
                  {i.nextMilestone ? (
                    <>
                      <Diamond size={11} className="rollup-ms-icon" /> {i.nextMilestone.name} <span className="rollup-td-sub">{fmt(i.nextMilestone.date)}</span>
                    </>
                  ) : (
                    <span className="rollup-td-sub">—</span>
                  )}
                </span>
                <span>
                  <span className={`status-pill s-${i.status}`} title={i.status === 'at-risk' ? `Runs past ${i.projectName}’s release date${i.releaseDate ? ` (${fmt(i.releaseDate, 'MMM d, yyyy')})` : ''}` : undefined}>
                    {INITIATIVE_STATUS_LABELS[i.status]}
                  </span>
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}

const fmt = (d: string, pattern = 'MMM d') => format(parseLocalDate(d), pattern)

function statusLine(list: RollupInitiative[]): string {
  const n = (s: InitiativeStatus) => list.filter((i) => i.status === s).length
  const parts = [n('in-progress') && `${n('in-progress')} in progress`, n('at-risk') && `${n('at-risk')} at risk`, n('finished') && `${n('finished')} finished`].filter(Boolean)
  return parts.length ? parts.join(' · ') : list.length ? 'not started' : 'none yet'
}

function Stat({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="stat">
      <span className="stat-label">{label}</span>
      <span className="stat-value" title={value}>
        {value}
      </span>
      <span className="stat-sub" title={sub}>
        {sub}
      </span>
    </div>
  )
}
