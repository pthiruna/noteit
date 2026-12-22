import { describe, expect, it } from 'vitest'
import { agenda, collectEvents, monthGrid } from '../src/shared/calendar'
import type { Category, Project, Todo } from '../src/shared/types'

const categories: Category[] = [{ id: 'inbox', name: 'Inbox' }, { id: 'w', name: 'Work' }]
const todo = (id: string, due?: string, done = false): Todo => ({ id, title: id, categoryId: 'w', priority: 0, due, createdAt: 0, completedAt: done ? 1 : undefined })
const project: Project = {
  id: 'p',
  name: 'Atlas',
  createdAt: 0,
  updatedAt: 0,
  releaseDate: '2027-03-01',
  plan: {
    start: '2027-01-01',
    end: '2027-12-31',
    resolution: 'months',
    initiatives: [{ id: 'i', name: 'Launch', color: 'teal' }],
    tasks: [{ id: 't', name: 'Build', start: '2027-01-01', end: '2027-02-01', initiativeId: 'i' }],
    milestones: [{ id: 'm', name: 'Beta', date: '2027-01-15', taskId: 't', color: 'red' }]
  }
}
const data = { todos: [todo('a', '2027-01-15'), todo('b'), todo('c', '2027-01-02', true), todo('late', '2026-12-01')], categories, projects: [project] }
const all = { todos: true, milestones: true, releases: true }

describe('collectEvents', () => {
  it('gathers dated todos, milestones and release dates in date order', () => {
    const ev = collectEvents(data, all)
    expect(ev.map((e) => `${e.date} ${e.kind} ${e.title}`)).toEqual(['2026-12-01 todo late', '2027-01-15 milestone Beta', '2027-01-15 todo a', '2027-03-01 release Atlas release'])
    const ms = ev.find((e) => e.kind === 'milestone')!
    expect(ms).toMatchObject({ sub: 'Atlas · Launch › Build', project: 'Atlas', initiative: 'Launch', initiativeColor: 'teal', task: 'Build', color: 'red', ref: { type: 'project', id: 'p', section: 'planning' } })
    expect(ev.find((e) => e.title === 'a')?.sub).toBe('Work')
  })
  it('hides sources that are switched off, and completed todos unless asked', () => {
    expect(collectEvents(data, { ...all, todos: false }).some((e) => e.kind === 'todo')).toBe(false)
    expect(collectEvents(data, { ...all, milestones: false }).some((e) => e.kind === 'milestone')).toBe(false)
    expect(collectEvents(data, { ...all, releases: false }).some((e) => e.kind === 'release')).toBe(false)
    expect(collectEvents(data, all, true).some((e) => e.title === 'c' && e.done)).toBe(true)
  })
})

describe('grids and agenda', () => {
  it('makes a 6-week month grid starting on Monday', () => {
    const g = monthGrid(2027, 2) // March 2027 starts on a Monday
    expect(g).toHaveLength(42)
    expect(g[0]).toBe('2027-03-01')
    const jan = monthGrid(2027, 0) // Jan 1 2027 is a Friday
    expect(jan[0]).toBe('2026-12-28')
  })
  it('lists the days ahead that have events, with overdue todos separately', () => {
    const ev = collectEvents(data, all)
    const a = agenda(ev, '2027-01-01', 60, '2027-01-01')
    expect(a.overdue.map((e) => e.title)).toEqual(['late'])
    expect(a.days.map((d) => [d.date, d.events.length])).toEqual([['2027-01-15', 2], ['2027-03-01', 1]])
  })
})

describe('descriptive events', () => {
  it('shows a todo\'s project and initiative, and describes events for tooltips', async () => {
    const { describeEvent } = await import('../src/shared/calendar')
    const linked = { ...data, todos: [{ ...todo('x', '2027-01-20'), projectId: 'p', initiativeId: 'i', priority: 3 as const }], domains: [{ id: 'd', name: 'Growth', createdAt: 0, updatedAt: 0 }], projects: [{ ...project, domainId: 'd' }] }
    const ev = collectEvents(linked, all)
    const t = ev.find((e) => e.kind === 'todo')!
    expect(t).toMatchObject({ sub: 'Atlas › Launch', project: 'Atlas', initiative: 'Launch', domain: 'Growth', list: 'Work' })
    expect(ev.find((e) => e.kind === 'release')!.sub).toBe('Growth domain')
    expect(describeEvent(t, 'Wed, Jan 20')).toBe('Todo: x\nWed, Jan 20\nProject: Atlas (Growth)\nInitiative: Launch\nList: Work\nPriority: High')
  })
})
