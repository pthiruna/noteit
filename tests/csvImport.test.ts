import { describe, expect, it } from 'vitest'
import { CSV_EXAMPLE, mapHeader, mergeIntoPlan, parseCsv, parseImportDate, parseMilestones, readImport } from '../src/shared/csvImport'
import type { Plan } from '../src/shared/types'

const today = '2026-12-22'

describe('parseCsv', () => {
  it('handles quotes, escaped quotes, commas and newlines in fields, CRLF and a BOM', () => {
    const t = '﻿a,b,c\r\n"x, y","say ""hi""","line1\nline2"\r\n\r\n1,,3'
    expect(parseCsv(t)).toEqual([
      ['a', 'b', 'c'],
      ['x, y', 'say "hi"', 'line1\nline2'],
      ['1', '', '3']
    ])
  })
})

describe('headers, dates and milestones', () => {
  it('maps headers loosely, including the "Initiaitve link" typo', () => {
    expect(mapHeader(['Project', 'Initiative', 'Task', 'Start Date', 'End Date', 'Milestones', 'Initiaitve link', 'Task link'])).toEqual({
      project: 0,
      initiative: 1,
      task: 2,
      start: 3,
      end: 4,
      milestones: 5,
      initiativeLink: 6,
      taskLink: 7
    })
  })
  it('reads common date formats', () => {
    expect(parseImportDate('2027-03-01', today)).toBe('2027-03-01')
    expect(parseImportDate('3/1/2027', today)).toBe('2027-03-01')
    expect(parseImportDate('2027/03/01', today)).toBe('2027-03-01')
    expect(parseImportDate('Mar 1 2027', today)).toBe('2027-03-01')
    expect(parseImportDate('2027-03-01 00:00:00', today)).toBe('2027-03-01')
    expect(parseImportDate('soon', today)).toBeNull()
  })
  it('reads the milestones cell in its variations', () => {
    expect(parseMilestones('[{"Beta":"2027-02-15"},{"GA":"2027-04-30"}]', today).milestones).toEqual([
      { name: 'Beta', date: '2027-02-15' },
      { name: 'GA', date: '2027-04-30' }
    ])
    expect(parseMilestones('{"Beta":"2027-02-15","GA":"4/30/2027"}', today).milestones).toHaveLength(2)
    expect(parseMilestones("[{'Beta':'2027-02-15'}]", today).milestones).toEqual([{ name: 'Beta', date: '2027-02-15' }])
    expect(parseMilestones('[{“Beta”:“2027-02-15”}]', today).milestones).toHaveLength(1)
    expect(parseMilestones('', today)).toEqual({ milestones: [], errors: [] })
    expect(parseMilestones('[{"Beta":"whenever"}]', today).errors[0]).toMatch(/can't read the date/)
    expect(parseMilestones('Beta 2027-02-15', today).errors[0]).toMatch(/format/)
  })
})

describe('readImport', () => {
  it('builds projects → initiatives → tasks with milestones and links', () => {
    const r = readImport(CSV_EXAMPLE, today)
    expect(r.missing).toEqual([])
    expect(r.notes).toEqual([])
    expect(r.projects).toHaveLength(1)
    const [disc, build] = r.projects[0].initiatives
    expect(disc).toMatchObject({ name: 'Discovery', url: 'https://wiki.example.com/atlas' })
    expect(disc.tasks[0]).toMatchObject({ name: 'User interviews', start: '2027-01-04', end: '2027-01-29', milestones: [{ name: 'Research done', date: '2027-01-29' }] })
    expect(build.tasks[0]).toMatchObject({ name: 'API', url: 'https://jira.example.com/ATL-12' })
    expect(build.tasks[0].milestones).toHaveLength(2)
  })
  it('fills blank Project/Initiative from the row above and reports problems by row', () => {
    const csv = `Project,Initiative,Task,Start Date,End Date,Milestones,Initiative link,Task link
Atlas,Build,API,2027-02-01,2027-03-31,,,
,,Web,2027-03-01,,,,not a url
,Launch,,,,"[{""GA"":""2027-05-01""}]",,
Beacon,Data,Pipeline,,,,,
Beacon,Data,ETL,2027-05-10,2027-05-01,,,`
    const r = readImport(csv, today)
    expect(r.projects.map((p) => p.name)).toEqual(['Atlas', 'Beacon'])
    const atlas = r.projects[0]
    expect(atlas.initiatives.map((i) => i.name)).toEqual(['Build', 'Launch'])
    expect(atlas.initiatives[0].tasks[1]).toMatchObject({ name: 'Web', start: '2027-03-01', end: '2027-03-01', url: undefined })
    expect(atlas.initiatives[1].milestones).toEqual([{ name: 'GA', date: '2027-05-01' }])
    expect(r.notes.map((n) => n.row)).toEqual([3, 5, 6])
    expect(r.notes[1].message).toMatch(/no dates/)
    expect(r.projects[1].initiatives[0].tasks[0]).toMatchObject({ name: 'ETL', start: '2027-05-10', end: '2027-05-10' })
  })
  it('says which required columns are missing', () => {
    expect(readImport('Name,Task\nx,y', today).missing).toEqual(['Project', 'Initiative'])
  })
})

describe('mergeIntoPlan', () => {
  const parsed = readImport(CSV_EXAMPLE, today).projects[0]
  it('creates a plan spanning the imported work', () => {
    const { plan, counts } = mergeIntoPlan(undefined, parsed, { today, resolution: 'months' })
    expect(counts).toEqual({ initiatives: 2, tasks: 2, updatedTasks: 0, milestones: 3 })
    expect([plan.start, plan.end]).toEqual(['2027-01-04', '2027-03-31'])
    expect(plan.initiatives[0].url).toBe('https://wiki.example.com/atlas')
    expect(plan.milestones.every((m) => plan.tasks.some((t) => t.id === m.taskId))).toBe(true)
  })
  it('merges by name into an existing plan without deleting anything', () => {
    const existing: Plan = {
      start: '2026-12-01',
      end: '2027-02-15',
      resolution: 'months',
      initiatives: [{ id: 'b', name: 'build', color: 'teal' }],
      tasks: [
        { id: 't1', name: 'api', start: '2027-01-01', end: '2027-02-01', initiativeId: 'b' },
        { id: 't2', name: 'Docs', start: '2027-01-01', end: '2027-01-10', initiativeId: 'b' }
      ],
      milestones: [{ id: 'm1', name: 'Beta', date: '2027-02-01', taskId: 't1' }]
    }
    const { plan, counts } = mergeIntoPlan(existing, parsed, { today, resolution: 'months' })
    expect(counts).toEqual({ initiatives: 1, tasks: 1, updatedTasks: 1, milestones: 2 })
    expect(plan.tasks.find((t) => t.id === 't1')).toMatchObject({ start: '2027-02-01', end: '2027-03-31', url: 'https://jira.example.com/ATL-12' })
    expect(plan.tasks.some((t) => t.id === 't2')).toBe(true)
    expect(plan.milestones.find((m) => m.id === 'm1')?.date).toBe('2027-03-15')
    expect([plan.start, plan.end]).toEqual(['2026-12-01', '2027-03-31'])
  })
})

describe('exportCsv', () => {
  const plan: Plan = {
    start: '2027-01-01',
    end: '2027-06-30',
    resolution: 'months',
    initiatives: [
      { id: 'i1', name: 'Build, phase 1', color: 'teal', url: 'https://wiki.example.com/b' },
      { id: 'i2', name: 'Later', color: 'blue' }
    ],
    tasks: [
      { id: 't1', name: 'API "v2"', start: '2027-02-01', end: '2027-03-31', initiativeId: 'i1', url: 'https://jira.example.com/A-1' },
      { id: 't2', name: '=SUM(A1)', start: '2027-03-01', end: '2027-03-10', initiativeId: 'i1' }
    ],
    milestones: [
      { id: 'm2', name: 'Freeze', date: '2027-03-31', taskId: 't1' },
      { id: 'm1', name: 'Beta', date: '2027-03-15', taskId: 't1' }
    ]
  }
  it('writes the import format, quoting and guarding cells', async () => {
    const { exportCsv, csvCell } = await import('../src/shared/csvImport')
    const { csv, projects, tasks, skipped } = exportCsv([{ name: 'Atlas', plan }, { name: 'Empty' }])
    expect([projects, tasks, skipped]).toEqual([1, 2, ['Empty']])
    const lines = csv.trimEnd().split('\r\n')
    expect(lines[0]).toBe('Project,Initiative,Task,Start Date,End Date,Milestones,Initiative link,Task link')
    expect(lines[1]).toBe('Atlas,"Build, phase 1","API ""v2""",2027-02-01,2027-03-31,"[{""Beta"":""2027-03-15""},{""Freeze"":""2027-03-31""}]",https://wiki.example.com/b,https://jira.example.com/A-1')
    expect(lines[2]).toContain(",'=SUM(A1),")
    expect(lines[3]).toBe('Atlas,Later,,,,,,')
    expect(csvCell(' padded')).toBe('" padded"')
  })
  it('round-trips through the importer', async () => {
    const { exportCsv } = await import('../src/shared/csvImport')
    const r = readImport(exportCsv([{ name: 'Atlas', plan }]).csv, today)
    expect(r.notes).toEqual([])
    const { plan: back, counts } = mergeIntoPlan(undefined, r.projects[0], { today, resolution: 'months' })
    expect(counts).toEqual({ initiatives: 2, tasks: 2, updatedTasks: 0, milestones: 2 })
    expect(back.initiatives.map((i) => [i.name, i.url])).toEqual([
      ['Build, phase 1', 'https://wiki.example.com/b'],
      ['Later', undefined]
    ])
    expect(back.tasks.map((t) => [t.name, t.start, t.end, t.url])).toEqual([
      ['API "v2"', '2027-02-01', '2027-03-31', 'https://jira.example.com/A-1'],
      ['=SUM(A1)', '2027-03-01', '2027-03-10', undefined]
    ])
    expect(back.milestones.map((m) => [m.name, m.date]).sort()).toEqual([
      ['Beta', '2027-03-15'],
      ['Freeze', '2027-03-31']
    ])
    // Importing the same file again changes nothing
    const again = mergeIntoPlan(back, r.projects[0], { today, resolution: 'months' })
    expect(again.counts).toEqual({ initiatives: 0, tasks: 0, updatedTasks: 0, milestones: 0 })
  })
})
