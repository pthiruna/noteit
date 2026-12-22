/** Issue tracker: labels, keys, note names and templates, search and sort. Pure and unit-tested. */
import { tokenize } from './search'
import type { Issue, IssueResolution, IssueStatus, Severity } from './types'

export const SEVERITIES: { id: Severity; label: string }[] = [
  { id: 'critical', label: 'Critical' },
  { id: 'high', label: 'High' },
  { id: 'medium', label: 'Medium' },
  { id: 'low', label: 'Low' }
]
export const SEVERITY_LABEL = Object.fromEntries(SEVERITIES.map((s) => [s.id, s.label])) as Record<Severity, string>
const SEVERITY_RANK: Record<Severity, number> = { critical: 0, high: 1, medium: 2, low: 3 }

export const STATUSES: { id: IssueStatus; label: string }[] = [
  { id: 'open', label: 'Open' },
  { id: 'in-progress', label: 'In progress' },
  { id: 'resolved', label: 'Resolved' }
]
export const STATUS_LABEL = Object.fromEntries(STATUSES.map((s) => [s.id, s.label])) as Record<IssueStatus, string>
const STATUS_RANK: Record<IssueStatus, number> = { 'in-progress': 0, open: 1, resolved: 2 }

/** The next free key: one more than the highest ISS-n so far */
export function nextIssueKey(issues: Pick<Issue, 'key'>[]): string {
  const max = issues.reduce((m, i) => Math.max(m, Number(/^ISS-(\d+)$/.exec(i.key ?? '')?.[1] ?? 0)), 0)
  return `ISS-${max + 1}`
}

// ── Note names ──

export const ISSUE_SUFFIX = '_issue'
export const PROJECT_SUFFIX = '_project'

/** A note title safe for a file name, with the suffix added once */
function withSuffix(name: string, suffix: string): string {
  const base = stripNoteSuffix(name.replace(/[/\\:]+/g, '-').trim()) || 'Untitled'
  return `${base}${suffix}`
}
export const issueNoteTitle = (name: string) => withSuffix(name, ISSUE_SUFFIX)
export const projectNoteTitle = (name: string) => withSuffix(name, PROJECT_SUFFIX)

/** "Login fails_issue" → "Login fails" */
export function stripNoteSuffix(title: string): string {
  return title.replace(/_(issue|project)$/i, '')
}

/** The file-name stem of a note id ("Issues/Login fails_issue.md" → "Login fails_issue") */
export const noteStem = (id: string) => id.replace(/\.md$/, '').split('/').pop() ?? id

// ── Note content ──

export interface IssueNames {
  raisedBy?: string
  application?: string
  project?: string
  initiative?: string
}

const fmtDate = (ms: number) => {
  const d = new Date(ms)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** The issue's note when it's created */
export function issueTemplate(issue: Pick<Issue, 'name' | 'key' | 'severity' | 'status' | 'description' | 'createdAt'>, names: IssueNames = {}): string {
  const rows: [string, string | undefined][] = [
    ['Issue', issue.key],
    ['Severity', SEVERITY_LABEL[issue.severity]],
    ['Status', STATUS_LABEL[issue.status]],
    ['Raised by', names.raisedBy],
    ['Application', names.application],
    ['Project', names.project && (names.initiative ? `${names.project} › ${names.initiative}` : names.project)],
    ['Created', fmtDate(issue.createdAt)]
  ]
  const cells = rows.filter(([, v]) => v).map(([k, v]) => `| **${k}** | ${String(v).replace(/\|/g, '\\|')} |`)
  // The first row (the issue key) is the table's header
  const table = [cells[0], '| --- | --- |', ...cells.slice(1)].join('\n')
  return `# ${issue.name}

${table}

## Details

${issue.description?.trim() ? `${issue.description.trim()}\n` : ''}
## Notes

`
}

/** The "## Resolution" section added to the note when the issue is resolved */
export function resolutionBlock(r: IssueResolution, resolvedBy?: string): string {
  return `## Resolution

**Resolved ${fmtDate(r.resolvedAt)}${resolvedBy ? ` by ${resolvedBy}` : ''}**

${r.summary.trim()}
`
}

/** Add (or replace) the resolution section in a note */
export function withResolution(note: string, block: string): string {
  const at = note.search(/^## Resolution\b.*$/m)
  if (at === -1) return `${note.replace(/\s*$/, '')}\n\n${block}`
  // Replace up to the next heading of the same level
  const rest = note.slice(at)
  const next = rest.slice(1).search(/^## /m)
  const end = next === -1 ? note.length : at + 1 + next
  return `${note.slice(0, at)}${block}${end < note.length ? '\n' + note.slice(end) : ''}`
}

/** Keep the "| **Status** | … |" row of the note's table in step */
export function withStatus(note: string, status: IssueStatus): string {
  return note.replace(/^\| \*\*Status\*\* \| .* \|$/m, `| **Status** | ${STATUS_LABEL[status]} |`)
}

/** Mark the resolution in a note as reopened (keeps the text) */
export function markReopened(note: string, when: number): string {
  return note.replace(/^## Resolution\b.*$/m, `## Resolution (reopened ${fmtDate(when)})`)
}

// ── Search & sort ──

/** Open work first (in progress, then open, then resolved), then by severity, then newest */
export function sortIssues<T extends Pick<Issue, 'status' | 'severity' | 'createdAt'>>(list: T[]): T[] {
  return [...list].sort((a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status] || SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] || b.createdAt - a.createdAt)
}

/** Every word must match the key, name, description, severity, status or a linked name */
export function searchIssues<T extends Issue>(list: T[], query: string, names: (i: T) => (string | undefined)[] = () => []): T[] {
  const words = tokenize(query)
  if (!words.length) return list
  return list.filter((i) => {
    const hay = [i.key, i.name, i.description, SEVERITY_LABEL[i.severity], STATUS_LABEL[i.status], ...names(i)].filter(Boolean).join(' ').toLowerCase()
    return words.every((w) => hay.includes(w))
  })
}
