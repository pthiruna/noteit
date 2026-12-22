import { describe, expect, it } from 'vitest'
import {
  alignRange,
  cleanPlan,
  fitRange,
  INITIATIVE_COLORS,
  initiativeStats,
  keyMilestones,
  MILESTONE_COLORS,
  milestoneRows,
  moveTask,
  newPlan,
  nextInitiativeColor,
  normalizePlan,
  parseTypedDate,
  relativeDays,
  resizeTask,
  snap,
  unitGroups,
  units,
  upcomingDates
} from '../src/shared/gantt'
import type { Plan } from '../src/shared/types'

const task = (id: string, start: string, end: string, initiativeId = 'i1') => ({ id, name: id, start, end, initiativeId })
const plan = (over: Partial<Plan> = {}): Plan => ({
  start: '2026-12-01',
  end: '2027-06-01',
  resolution: 'months',
  initiatives: [{ id: 'i1', name: 'Discovery', color: 'indigo' }],
  tasks: [],
  milestones: [],
  ...over
})

describe('units', () => {
  it('makes ISO weeks across a year boundary', () => {
    const u = units('2026-12-23', '2027-01-06', 'weeks')
    expect(u.map((x) => x.label)).toEqual(['W52', 'W53', 'W1'])
    expect(u[0].start).toBe('2026-12-21')
    expect(unitGroups(u).map((g) => [g.label, g.days])).toEqual([['Dec 2026', 14], ['Jan 2027', 7]])
  })
  it('makes months and quarters aligned to whole units', () => {
    expect(units('2026-12-20', '2027-02-03', 'months').map((x) => `${x.label}:${x.days}`)).toEqual(['Dec:31', 'Jan:31', 'Feb:28'])
    expect(units('2026-11-01', '2027-05-01', 'quarters').map((x) => x.label)).toEqual(['Q4', 'Q1', 'Q2'])
    expect(alignRange('2026-11-15', '2027-05-01', 'quarters')).toEqual({ start: '2026-10-01', end: '2027-06-30' })
  })
})

describe('editing', () => {
  const t = task('t', '2027-01-04', '2027-01-08')
  it('moves and resizes tasks, never shorter than a day', () => {
    expect(moveTask(t, 3)).toMatchObject({ start: '2027-01-07', end: '2027-01-11' })
    expect(resizeTask(t, 'end', 2).end).toBe('2027-01-10')
    expect(resizeTask(t, 'end', -10).end).toBe('2027-01-04')
    expect(resizeTask(t, 'start', 10).start).toBe('2027-01-08')
  })
  it('snaps to Mondays on quarters only', () => {
    expect(snap('2027-01-06', 'quarters')).toBe('2027-01-04')
    expect(snap('2027-01-08', 'quarters')).toBe('2027-01-11')
    expect(snap('2027-01-06', 'months')).toBe('2027-01-06')
  })
  it('widens the range to fit tasks and milestones', () => {
    const p = plan({ start: '2027-01-01', end: '2027-02-01', tasks: [task('t', '2027-01-04', '2027-03-01')], milestones: [{ id: 'm', name: 'Go', date: '2026-12-15', taskId: 't' }] })
    expect(fitRange(p)).toMatchObject({ start: '2026-12-15', end: '2027-03-01' })
  })
  it('starts a plan at today for one year, with a first initiative', () => {
    const p = newPlan('2026-12-21')
    expect(p).toMatchObject({ start: '2026-12-21', end: '2027-12-20', resolution: 'months', tasks: [], milestones: [] })
    expect(p.initiatives).toHaveLength(1)
    expect(newPlan('2026-12-21', 'weeks').resolution).toBe('weeks')
  })
})

describe('plan shape', () => {
  it('drops plans made before initiatives', () => {
    expect(normalizePlan(undefined)).toBeUndefined()
    expect(normalizePlan({ start: 'x', end: 'y', resolution: 'months', tasks: [], milestones: [] })).toBeUndefined()
    expect(normalizePlan(plan({ tasks: [{ id: 't', name: 't', start: 'a', end: 'b' } as never] }))).toBeUndefined()
    const ok = plan({ tasks: [task('t', '2027-01-01', '2027-01-05')] })
    expect(normalizePlan(ok)).toBe(ok)
  })
  it('cleans orphaned tasks and milestones', () => {
    const p = plan({
      tasks: [task('a', '2027-01-01', '2027-01-05'), task('b', '2027-01-01', '2027-01-05', 'gone')],
      milestones: [{ id: 'm1', name: 'x', date: '2027-01-03', taskId: 'a' }, { id: 'm2', name: 'y', date: '2027-01-03', taskId: 'b' }]
    })
    const c = cleanPlan(p)
    expect(c.tasks.map((t) => t.id)).toEqual(['a'])
    expect(c.milestones.map((m) => m.id)).toEqual(['m1'])
    expect(Object.fromEntries(milestoneRows(p))).toEqual({ m1: 'a', m2: 'b' })
  })
  it('summarises an initiative', () => {
    const p = plan({ tasks: [task('a', '2027-01-01', '2027-01-05'), task('b', '2027-02-01', '2027-03-05')] })
    expect(initiativeStats(p, 'i1', '2027-01-20')).toEqual({ start: '2027-01-01', end: '2027-03-05', total: 2, done: 1 })
    expect(initiativeStats(p, 'none', '2027-01-20')).toEqual({ total: 0, done: 0 })
  })
})

describe('colours', () => {
  it('keeps milestone colours well away from every initiative colour', () => {
    const dist = (a: number, b: number) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b))
    for (const m of Object.values(MILESTONE_COLORS)) for (const i of Object.values(INITIATIVE_COLORS)) expect(dist(m.hue, i.hue)).toBeGreaterThanOrEqual(30)
  })
  it('hands out unused initiative colours first', () => {
    expect(nextInitiativeColor({ initiatives: [{ id: 'a', name: 'a', color: 'indigo' }] })).toBe('blue')
  })
})

describe('typed dates', () => {
  const today = '2026-12-21'
  it('reads common formats and quick-add words', () => {
    expect(parseTypedDate('2027-03-01', today)).toBe('2027-03-01')
    expect(parseTypedDate('3/1/2027', today)).toBe('2027-03-01')
    expect(parseTypedDate('25/12/2027', today)).toBe('2027-12-25')
    expect(parseTypedDate('Mar 1 2027', today)).toBe('2027-03-01')
    expect(parseTypedDate('March 1, 2027', today)).toBe('2027-03-01')
    expect(parseTypedDate('1 March 2027', today)).toBe('2027-03-01')
    expect(parseTypedDate('21dec', today)).toBe('2026-12-21')
    expect(parseTypedDate('@fri', today)).toBe('2026-12-25')
    expect(parseTypedDate('+30', today)).toBe('2027-01-20')
  })
  it('rejects nonsense and impossible dates', () => {
    expect(parseTypedDate('', today)).toBeNull()
    expect(parseTypedDate('soon', today)).toBeNull()
    expect(parseTypedDate('2027-02-30', today)).toBeNull()
    expect(parseTypedDate('Foo 1 2027', today)).toBeNull()
  })
})

describe('milestones and upcoming dates', () => {
  const p = plan({
    initiatives: [{ id: 'i1', name: 'Discovery', color: 'indigo' }, { id: 'i2', name: 'Launch', color: 'teal' }],
    tasks: [task('research', '2026-12-01', '2027-01-10'), task('build', '2026-12-28', '2027-03-01', 'i2')],
    milestones: [
      { id: 'kick', name: 'Kickoff', date: '2026-12-01', taskId: 'research' },
      { id: 'beta', name: 'Beta', date: '2027-02-01', taskId: 'build', color: 'red' },
      { id: 'alpha', name: 'Alpha', date: '2027-01-10', taskId: 'build' }
    ]
  })
  it('lists upcoming milestones first, then past ones', () => {
    const k = keyMilestones(p, '2026-12-21')
    expect(k.map((m) => m.name)).toEqual(['Alpha', 'Beta', 'Kickoff'])
    expect(k[0]).toMatchObject({ daysAway: 20, past: false })
  })
  it('collects upcoming dates with initiative and task', () => {
    const u = upcomingDates(p, '2027-04-01', '2026-12-21')
    expect(u.map((x) => `${x.date} ${x.kind} ${x.title}`)).toEqual([
      '2026-12-28 start build',
      '2027-01-10 milestone Alpha',
      '2027-01-10 end research',
      '2027-02-01 milestone Beta',
      '2027-03-01 end build',
      '2027-04-01 release Release'
    ])
    expect(u[1].initiative?.name).toBe('Launch')
    expect(u[3].color).toBe('red')
    expect(upcomingDates(p, undefined, '2026-12-21', 2)).toHaveLength(2)
  })
  it('describes distances', () => {
    expect(relativeDays(0)).toBe('today')
    expect(relativeDays(-6)).toBe('6 days ago')
    expect(relativeDays(21)).toBe('in 3 weeks')
  })
})

describe('domain roll-up', () => {
  it('picks a resolution that fits the span', async () => {
    const { autoResolution } = await import('../src/shared/gantt')
    expect(autoResolution('2027-01-01', '2027-02-12')).toBe('weeks')
    expect(autoResolution('2027-01-01', '2027-09-30')).toBe('months')
    expect(autoResolution('2027-01-01', '2028-12-31')).toBe('quarters')
  })
  it('rolls up projects, initiatives and statuses', async () => {
    const { domainRollup } = await import('../src/shared/gantt')
    const a: Plan = {
      start: '2026-10-01',
      end: '2027-06-30',
      resolution: 'months',
      initiatives: [
        { id: 'i1', name: 'Discovery', color: 'indigo' },
        { id: 'i2', name: 'Build', color: 'teal' },
        { id: 'i3', name: 'Launch', color: 'green' },
        { id: 'i4', name: 'Empty', color: 'blue' }
      ],
      tasks: [task('t1', '2026-10-01', '2026-11-30', 'i1'), task('t2', '2026-12-01', '2027-03-31', 'i2'), task('t3', '2027-05-01', '2027-06-15', 'i3')],
      milestones: [
        { id: 'm1', name: 'Beta', date: '2027-02-01', taskId: 't2' },
        { id: 'm2', name: 'Kickoff', date: '2026-10-01', taskId: 't1' }
      ]
    }
    const r = domainRollup(
      [
        { id: 'pa', name: 'Alpha', releaseDate: '2027-06-01', plan: a },
        { id: 'pb', name: 'Beta project', releaseDate: '2027-08-01' }
      ],
      '2026-12-21'
    )
    expect(r.range).toEqual({ start: '2026-10-01', end: '2027-08-01' })
    expect(r.projects.map((p) => p.initiatives.length)).toEqual([4, 0])
    const byName = Object.fromEntries(r.initiatives.map((i) => [i.initiative.name, i]))
    expect(byName.Discovery.status).toBe('finished')
    expect(byName.Build.status).toBe('in-progress')
    expect(byName.Build.nextMilestone?.name).toBe('Beta')
    expect(byName.Launch.status).toBe('at-risk') // ends after the June 1 release
    expect(byName.Empty.status).toBe('empty')
    expect(r.initiatives.map((i) => i.initiative.name)).toEqual(['Discovery', 'Build', 'Launch', 'Empty'])
    expect(r.nextMilestone).toMatchObject({ name: 'Beta', projectName: 'Alpha' })
    expect([r.done, r.total]).toEqual([1, 3])
  })
  it('marks not-started work', async () => {
    const { initiativeStatus } = await import('../src/shared/gantt')
    expect(initiativeStatus({ start: '2027-03-01', end: '2027-04-01', total: 2, done: 0 }, '2026-12-21', '2027-06-01')).toBe('not-started')
    expect(initiativeStatus({ start: '2026-03-01', end: '2026-04-01', total: 2, done: 1 }, '2026-12-21', '2026-06-01')).toBe('at-risk')
  })
})

describe('tags and links', () => {
  const base: Plan = {
    start: '2027-01-01',
    end: '2027-06-30',
    resolution: 'months',
    initiatives: [
      { id: 'i1', name: 'Backend', color: 'indigo', tagIds: ['be', 'q1'] },
      { id: 'i2', name: 'Web', color: 'teal' }
    ],
    tasks: [
      { id: 't1', name: 'API', start: '2027-01-01', end: '2027-02-01', initiativeId: 'i1', tagIds: ['blocked', 'be'] },
      { id: 't2', name: 'UI', start: '2027-02-01', end: '2027-03-01', initiativeId: 'i2', tagIds: ['blocked'], url: 'https://x.example.com' }
    ],
    milestones: []
  }
  it('adds the initiative tags to its tasks, once, and follows a move', async () => {
    const { taskTags } = await import('../src/shared/gantt')
    expect(taskTags(base, base.tasks[0])).toEqual([
      { id: 'blocked', inherited: false },
      { id: 'be', inherited: false },
      { id: 'q1', inherited: true }
    ])
    expect(taskTags(base, { ...base.tasks[0], initiativeId: 'i2' })).toEqual([
      { id: 'blocked', inherited: false },
      { id: 'be', inherited: false }
    ])
  })
  it('filters initiatives by their own or their tasks’ tags', async () => {
    const { initiativeMatches, matchesTags } = await import('../src/shared/gantt')
    expect(matchesTags(['a'], [])).toBe(true)
    expect(matchesTags(['a', 'b'], ['b', 'c'])).toBe(true)
    expect(matchesTags(['a'], ['c'])).toBe(false)
    expect(initiativeMatches(base, base.initiatives[1], ['blocked'])).toBe(true)
    expect(initiativeMatches(base, base.initiatives[1], ['q1'])).toBe(false)
    expect(initiativeMatches(base, base.initiatives[0], ['q1'])).toBe(true)
  })
  it('lists, strips and keeps tags and links', async () => {
    const { planTagIds, stripTag, cleanPlan } = await import('../src/shared/gantt')
    expect(planTagIds(base).sort()).toEqual(['be', 'blocked', 'q1'])
    const s = stripTag(base, 'blocked')
    expect(planTagIds(s).sort()).toEqual(['be', 'q1'])
    expect(stripTag(base, 'nope')).toBe(base)
    expect(cleanPlan(base).tasks[1].url).toBe('https://x.example.com')
  })
  it('normalizes typed links and refuses unsafe ones', async () => {
    const { normalizeUrl } = await import('../src/shared/gantt')
    expect(normalizeUrl('jira.example.com/ABC-1')).toBe('https://jira.example.com/ABC-1')
    expect(normalizeUrl(' https://docs.example.com/a?b=1 ')).toBe('https://docs.example.com/a?b=1')
    expect(normalizeUrl('mailto:jane@example.com')).toBe('mailto:jane@example.com')
    expect(normalizeUrl('javascript:alert(1)')).toBeNull()
    expect(normalizeUrl('file:///etc/passwd')).toBeNull()
    expect(normalizeUrl('not a link')).toBeNull()
    expect(normalizeUrl('word')).toBeNull()
  })
  it('picks the least used tag colour', async () => {
    const { nextTagColor } = await import('../src/shared/gantt')
    expect(nextTagColor([])).toBe('blue')
    expect(nextTagColor([{ color: 'blue' }])).toBe('green')
  })
})

describe('initiative reference docs', () => {
  it('cleans names for files and adds the suffix', async () => {
    const { cleanFileName, initiativeNoteTitle } = await import('../src/shared/gantt')
    expect(cleanFileName('Q1: Build / ship! (v2.0)')).toBe('Q1 Build ship v2 0')
    expect(cleanFileName('Café — déploiement')).toBe('Café déploiement')
    expect(initiativeNoteTitle('Platform build')).toBe('Platform build_initiative')
    expect(initiativeNoteTitle('Discovery', 'Atlas Two')).toBe('Discovery Atlas Two_initiative')
    expect(initiativeNoteTitle('!!!')).toBe('Initiative_initiative')
  })
  it('starts the doc with the initiative, its project and tasks', async () => {
    const { initiativeTemplate } = await import('../src/shared/gantt')
    const t = initiativeTemplate({ name: 'Build', url: 'https://x.example.com' }, { name: 'Atlas', noteTitle: 'Atlas_project' }, [{ name: 'API', start: '2027-02-01', end: '2027-03-31' }])
    expect(t).toContain('# Build')
    expect(t).toContain('Initiative in [[Atlas_project|Atlas]] · [Link](https://x.example.com)')
    expect(t).toContain('- API (2027-02-01 → 2027-03-31)')
  })
})
