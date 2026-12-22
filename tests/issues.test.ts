import { describe, expect, it } from 'vitest'
import {
  issueNoteTitle,
  issueTemplate,
  markReopened,
  nextIssueKey,
  noteStem,
  projectNoteTitle,
  resolutionBlock,
  searchIssues,
  sortIssues,
  stripNoteSuffix,
  withResolution,
  withStatus
} from '../src/shared/issues'
import type { Issue } from '../src/shared/types'

const issue = (o: Partial<Issue>): Issue => ({ id: o.key ?? 'x', key: 'ISS-1', name: 'Bug', severity: 'medium', status: 'open', createdAt: 0, updatedAt: 0, ...o })

describe('issue keys and note names', () => {
  it('numbers issues after the highest key', () => {
    expect(nextIssueKey([])).toBe('ISS-1')
    expect(nextIssueKey([{ key: 'ISS-3' }, { key: 'ISS-12' }, { key: 'junk' }])).toBe('ISS-13')
  })
  it('adds the suffix once and makes names file-safe', () => {
    expect(issueNoteTitle('Login fails')).toBe('Login fails_issue')
    expect(issueNoteTitle('Login fails_issue')).toBe('Login fails_issue')
    expect(issueNoteTitle('a/b: c')).toBe('a-b- c_issue')
    expect(projectNoteTitle('Atlas')).toBe('Atlas_project')
    expect(projectNoteTitle('Atlas_project')).toBe('Atlas_project')
    expect(stripNoteSuffix('Atlas_project')).toBe('Atlas')
    expect(noteStem('Issues/Login fails_issue.md')).toBe('Login fails_issue')
  })
})

describe('issue note content', () => {
  it('builds the template with the known fields only', () => {
    const t = issueTemplate(
      { name: 'Login fails', key: 'ISS-4', severity: 'high', status: 'open', description: 'Users get a 500.', createdAt: new Date(2026, 11, 22).getTime() },
      { raisedBy: 'Jane Doe', project: 'Atlas', initiative: 'Launch' }
    )
    expect(t).toContain('# Login fails')
    expect(t).toContain('| **Severity** | High |')
    expect(t).toContain('| **Project** | Atlas › Launch |')
    expect(t).toContain('| **Created** | 2026-12-22 |')
    expect(t).not.toContain('Application')
    expect(t).toContain('## Details\n\nUsers get a 500.\n')
    expect(t).toContain('## Notes')
  })
  it('adds, replaces and reopens the resolution section', () => {
    const r = { summary: 'Fixed the token refresh.', resolvedAt: new Date(2026, 11, 23).getTime() }
    const block = resolutionBlock(r, 'Raj')
    expect(block).toContain('**Resolved 2026-12-23 by Raj**')
    const once = withResolution('# Bug\n\n## Notes\n\nstuff\n', block)
    expect(once).toMatch(/## Notes\n\nstuff\n\n## Resolution\n/)
    const twice = withResolution(once + '\n## Later\n\nmore\n', resolutionBlock({ ...r, summary: 'Second fix.' }))
    expect(twice.match(/## Resolution/g)).toHaveLength(1)
    expect(twice).toContain('Second fix.')
    expect(twice).toContain('## Later')
    expect(withStatus('| **Status** | Open |\n', 'resolved')).toBe('| **Status** | Resolved |\n')
    expect(markReopened(once, new Date(2026, 11, 24).getTime())).toContain('## Resolution (reopened 2026-12-24)')
  })
})

describe('issue sort and search', () => {
  it('puts work in progress first, then open, then resolved; worse severity first', () => {
    const list = [
      issue({ key: 'a', status: 'resolved', severity: 'critical' }),
      issue({ key: 'b', status: 'open', severity: 'low' }),
      issue({ key: 'c', status: 'open', severity: 'critical' }),
      issue({ key: 'd', status: 'in-progress', severity: 'medium' })
    ]
    expect(sortIssues(list).map((i) => i.key)).toEqual(['d', 'c', 'b', 'a'])
  })
  it('matches every word across fields and linked names', () => {
    const list = [issue({ key: 'ISS-1', name: 'Login fails', severity: 'high' }), issue({ key: 'ISS-2', name: 'Slow search', description: 'Takes 10s' })]
    expect(searchIssues(list, 'login high').map((i) => i.key)).toEqual(['ISS-1'])
    expect(searchIssues(list, 'iss-2').map((i) => i.key)).toEqual(['ISS-2'])
    expect(searchIssues(list, 'jane', (i) => (i.key === 'ISS-2' ? ['Jane Doe'] : [])).map((i) => i.key)).toEqual(['ISS-2'])
  })
})
