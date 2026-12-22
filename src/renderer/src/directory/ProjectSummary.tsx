import { format } from 'date-fns'
import { CalendarRange, Diamond, Flag, Play, Square } from 'lucide-react'
import { useCallback, useMemo } from 'react'
import { applicationsForProject, contactsLinkedTo } from '@shared/directory'
import { initiativeStats, keyMilestones, planSpan, relativeDays, upcomingDates, type UpcomingItem } from '@shared/gantt'
import { parseLocalDate } from '@shared/todos'
import type { Issue, Project, ProjectSection } from '@shared/types'
import { today } from '../lib/dates'
import { useDirectory } from '../store/directory'
import { AppIdLink } from './common'
import { DescriptionSection } from './ProjectView'
import { ChipsSection, ContactsSection, SectionHead } from './sections'
import { ProjectTodos } from './ProjectTodos'
import { IssueMiniList } from '../issues/IssueMiniList'
import { TimelineStrip } from './Timeline'
import { InitiativeDocButton, LinkIcon, TagChips } from './TagChips'

const fmt = (d: string, pattern = 'EEE, MMM d') => format(parseLocalDate(d), pattern)
const daysFrom = (from: string, to: string) => Math.round((+parseLocalDate(to) - +parseLocalDate(from)) / 864e5)

/** Default project section: what's coming up, progress per initiative, people and applications. */
export function ProjectSummary({ project, onOpenSection }: { project: Project; onOpenSection: (s: ProjectSection) => void }) {
  const apps = useDirectory((s) => s.applications)
  const contacts = useDirectory((s) => s.contacts)
  const linkedApps = useMemo(() => applicationsForProject(apps, project.id), [apps, project.id])
  const people = useMemo(() => contactsLinkedTo(contacts, 'projects', project.id), [contacts, project.id])
  const plan = project.plan
  const day = today()
  const upcoming = useMemo(() => upcomingDates(plan, project.releaseDate, day, 8), [plan, project.releaseDate, day])
  const recent = useMemo(() => keyMilestones(plan, day).filter((m) => m.past).slice(0, 3), [plan, day])
  const span = plan ? planSpan(plan) : null
  const tasks = plan?.tasks ?? []
  const active = tasks.filter((t) => t.start <= day && t.end >= day)
  const done = tasks.filter((t) => t.end < day).length
  const nextMs = upcoming.find((u) => u.kind === 'milestone')
  const initName = (id: string) => plan?.initiatives.find((i) => i.id === id)?.name
  const issueFilter = useCallback((i: Issue) => i.projectId === project.id, [project.id])

  return (
    <div className="summary">
      <div className="summary-stats">
        <Stat label="Release" value={project.releaseDate ? fmt(project.releaseDate, 'MMM d, yyyy') : '—'} sub={project.releaseDate ? relativeDays(daysFrom(day, project.releaseDate)) : 'not set'} />
        <Stat label="Next milestone" value={nextMs ? nextMs.title : '—'} sub={nextMs ? `${fmt(nextMs.date, 'MMM d')} · ${relativeDays(daysFrom(day, nextMs.date))}` : 'none ahead'} />
        <Stat label="Tasks" value={tasks.length ? `${done}/${tasks.length}` : '—'} sub={tasks.length ? `${active.length} in progress` : 'none planned'} />
        <Stat label="People" value={String(people.length)} sub={`${linkedApps.length} application${linkedApps.length === 1 ? '' : 's'}`} />
      </div>

      <section className="record-section">
        <SectionHead
          title="Coming up"
          count={upcoming.length || undefined}
          action={
            <button className="btn small" onClick={() => onOpenSection('planning')}>
              <CalendarRange size={13} /> {plan ? 'Open plan' : 'Create a plan'}
            </button>
          }
        />
        {upcoming.length === 0 ? (
          <p className="muted">{plan ? 'Nothing scheduled ahead. Add milestones in Planning.' : 'No plan yet. Planning lays out initiatives, tasks and milestones on a Gantt chart.'}</p>
        ) : (
          <div className="upcoming-list">
            {upcoming.map((u) => (
              <UpcomingRow key={u.id} item={u} day={day} />
            ))}
          </div>
        )}
        {recent.length > 0 && (
          <div className="recent-line">
            Recent: {recent.map((m) => `${m.name} (${fmt(m.date, 'MMM d')})`).join(' · ')}
          </div>
        )}
      </section>

      <ProjectTodos project={project} />

      <IssueMiniList filter={issueFilter} emptyHint={`No open issues for ${project.name}.`} />

      {plan && plan.initiatives.length > 0 && (
        <section className="record-section">
          <SectionHead title="Initiatives" count={plan.initiatives.length} />
          <div className="initiative-list">
            {plan.initiatives.map((i) => {
              const st = initiativeStats(plan, i.id, day)
              return (
                <div key={i.id} className={`initiative-item c-${i.color}`} onClick={() => onOpenSection('planning')}>
                  <span className="swatch static" />
                  <span className="initiative-item-name">
                    {i.name} <TagChips tags={(i.tagIds ?? []).map((id) => ({ id }))} /> <LinkIcon url={i.url} label={i.name} /> <InitiativeDocButton projectId={project.id} initiative={i} always={false} />
                  </span>
                  <span className="initiative-item-span">{st.start ? `${fmt(st.start, 'MMM d')} – ${fmt(st.end!, 'MMM d, yyyy')}` : 'No tasks yet'}</span>
                  <span className="initiative-progress" title={`${st.done} of ${st.total} tasks done`}>
                    <span style={{ width: st.total ? `${(st.done / st.total) * 100}%` : 0 }} />
                  </span>
                  <span className="initiative-item-count">
                    {st.done}/{st.total}
                  </span>
                </div>
              )
            })}
          </div>
        </section>
      )}

      {plan && (
        <section className="record-section">
          <SectionHead title="Timeline" />
          <TimelineStrip
            start={plan.start}
            end={plan.end}
            resolution={plan.resolution}
            rows={Math.max(1, plan.initiatives.length)}
            bars={tasks.map((t) => ({
              id: t.id,
              start: t.start,
              end: t.end,
              label: `${initName(t.initiativeId) ?? ''} › ${t.name}`,
              row: Math.max(0, plan.initiatives.findIndex((i) => i.id === t.initiativeId)),
              color: plan.initiatives.find((i) => i.id === t.initiativeId)?.color
            }))}
            marks={[
              ...plan.milestones.map((m) => ({ id: m.id, date: m.date, label: m.name, kind: 'milestone' as const, color: m.color ?? 'amber' })),
              ...(project.releaseDate ? [{ id: 'release', date: project.releaseDate, label: 'Release', kind: 'release' as const }] : [])
            ]}
            onClick={() => onOpenSection('planning')}
          />
          {active.length > 0 && (
            <div className="now-line">
              <span className="now-dot" /> Now: {active.map((t) => `${initName(t.initiativeId)} › ${t.name}`).join(', ')}
            </div>
          )}
        </section>
      )}

      <div className="summary-columns">
        <ContactsSection kind="projects" id={project.id} compact />
        <ChipsSection
          title="Applications"
          owner={{ kind: 'projects', id: project.id }}
          target="applications"
          items={linkedApps}
          onUnlink={(appId) => useDirectory.getState().linkAppProject(appId, project.id, false)}
          meta={(id) => {
            const a = linkedApps.find((x) => x.id === id)
            return a?.appId ? <AppIdLink app={a} /> : null
          }}
        />
      </div>

      <DescriptionSection text={project.description} />
      {span && <p className="summary-foot">Plan runs {fmt(span.start, 'MMM d, yyyy')} – {fmt(span.end, 'MMM d, yyyy')}</p>}
    </div>
  )
}

function UpcomingRow({ item: u, day }: { item: UpcomingItem; day: string }) {
  const d = daysFrom(day, u.date)
  const icon =
    u.kind === 'milestone' ? <Diamond size={12} /> : u.kind === 'release' ? <Flag size={12} /> : u.kind === 'start' ? <Play size={11} /> : <Square size={10} />
  const what = u.kind === 'start' ? 'starts' : u.kind === 'end' ? 'ends' : u.kind === 'release' ? '' : ''
  return (
    <div className={`upcoming-item kind-${u.kind} ${u.color ? `m-${u.color}` : ''} ${u.initiative ? `c-${u.initiative.color}` : ''}`}>
      <span className="upcoming-icon">{icon}</span>
      <span className="upcoming-main">
        <span className="upcoming-title">
          {u.kind === 'release' ? 'Release' : u.title} {what && <span className="upcoming-what">{what}</span>}
        </span>
        {u.initiative && (
          <span className="upcoming-context">
            <span className="dot" /> {u.initiative.name}
            {u.kind === 'milestone' && u.task ? ` › ${u.task.name}` : ''}
          </span>
        )}
      </span>
      <span className="upcoming-date">{fmt(u.date)}</span>
      <span className={`upcoming-when ${d <= 7 ? 'soon' : ''}`}>{relativeDays(d)}</span>
    </div>
  )
}

function Stat({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="stat">
      <span className="stat-label">{label}</span>
      <span className="stat-value" title={value}>
        {value}
      </span>
      <span className="stat-sub">{sub}</span>
    </div>
  )
}
