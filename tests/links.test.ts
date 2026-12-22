import { describe, expect, it } from 'vitest'
import { findHeadingLine, linkAt, parseWikiLink, renameLinks, resolveNote } from '../src/shared/links'

const notes = [
  { id: 'Project Plan.md', title: 'Project Plan' },
  { id: 'ideas.md', title: 'ideas' }
]

describe('parseWikiLink', () => {
  it('reads target, heading and alias', () => {
    expect(parseWikiLink('Project Plan')).toEqual({ target: 'Project Plan', heading: undefined, alias: undefined })
    expect(parseWikiLink('Project Plan#Goals')).toEqual({ target: 'Project Plan', heading: 'Goals', alias: undefined })
    expect(parseWikiLink('Project Plan|the plan')).toEqual({ target: 'Project Plan', heading: undefined, alias: 'the plan' })
    expect(parseWikiLink(' Project Plan.md # Goals | see goals ')).toEqual({ target: 'Project Plan', heading: 'Goals', alias: 'see goals' })
  })
})

describe('resolveNote', () => {
  it('matches titles regardless of case and file names', () => {
    expect(resolveNote('Project Plan', notes)?.id).toBe('Project Plan.md')
    expect(resolveNote('project plan', notes)?.id).toBe('Project Plan.md')
    expect(resolveNote('IDEAS.md', notes)?.id).toBe('ideas.md')
    expect(resolveNote('Nope', notes)).toBeUndefined()
    expect(resolveNote('  ', notes)).toBeUndefined()
  })
})

describe('resolveNote with folders', () => {
  const list = [
    { id: 'Plan.md', title: 'Plan', folder: '' },
    { id: 'Work/Plan.md', title: 'Plan', folder: 'Work' },
    { id: 'Work/2027/Goals.md', title: 'Goals', folder: 'Work/2027' }
  ]
  it('follows paths and prefers the nearest folder for shared titles', () => {
    expect(resolveNote('Work/Plan', list)?.id).toBe('Work/Plan.md')
    expect(resolveNote('work/2027/goals', list)?.id).toBe('Work/2027/Goals.md')
    expect(resolveNote('Plan', list, '')?.id).toBe('Plan.md')
    expect(resolveNote('Plan', list, 'Work')?.id).toBe('Work/Plan.md')
    expect(resolveNote('Plan', list, 'Work/2027')?.id).toBe('Work/Plan.md')
    expect(resolveNote('Goals', list)?.id).toBe('Work/2027/Goals.md')
  })
  it('rewrites path links on a move', () => {
    expect(renameLinks('[[Work/Plan#A|x]] [[Plan]]', 'Work/Plan', 'Archive/Plan')).toBe('[[Archive/Plan#A|x]] [[Plan]]')
  })
})

describe('renameLinks', () => {
  it('rewrites links and keeps headings and aliases', () => {
    const src = 'See [[Project Plan]], [[project plan#Goals]] and [[Project Plan|the plan]]. Not [[Project Planning]].'
    expect(renameLinks(src, 'Project Plan', 'Roadmap')).toBe(
      'See [[Roadmap]], [[Roadmap#Goals]] and [[Roadmap|the plan]]. Not [[Project Planning]].'
    )
  })
  it('leaves content without links unchanged', () => {
    expect(renameLinks('Project Plan', 'Project Plan', 'X')).toBe('Project Plan')
  })
})

describe('findHeadingLine / linkAt', () => {
  it('finds a heading by text', () => {
    expect(findHeadingLine('# Title\n\nintro\n## Goals ##\n', 'goals')).toBe(4)
    expect(findHeadingLine('# Title', 'Missing')).toBeUndefined()
  })
  it('finds the link under a position', () => {
    const line = 'a [[One]] b [[Two#H|t]]'
    expect(linkAt(line, 0)).toBeUndefined()
    expect(linkAt(line, 4)?.target).toBe('One')
    expect(linkAt(line, 15)).toMatchObject({ target: 'Two', heading: 'H', alias: 't' })
  })
})

describe('backlinks', () => {
  it('finds notes linking by title, path or heading, but not the note itself', async () => {
    const { backlinks } = await import('../src/shared/links')
    const docs = [
      { id: 'Plan.md', title: 'Plan', folder: '', content: 'see [[Goals]] and [[Plan]]' },
      { id: 'Work/Notes.md', title: 'Notes', folder: 'Work', content: 'ref [[Work/2027/Goals#Q1|q1]]' },
      { id: 'Work/2027/Goals.md', title: 'Goals', folder: 'Work/2027', content: '[[Goals]] self' },
      { id: 'Other.md', title: 'Other', folder: '', content: 'no links' }
    ]
    expect(backlinks('Work/2027/Goals.md', docs).map((d) => d.title)).toEqual(['Notes', 'Plan'])
    expect(backlinks('Plan.md', docs)).toEqual([])
  })
})
