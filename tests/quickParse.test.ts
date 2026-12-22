import { describe, expect, it } from 'vitest'
import { applySuggestion, parseDateWord, parseQuickAdd, suggest } from '../src/shared/quickParse'
import type { Category } from '../src/shared/types'

const today = new Date(2026, 11, 20) // Sun Dec 20 2026
const categories: Category[] = [
  { id: 'inbox', name: 'Inbox' },
  { id: 'work', name: 'Work' },
  { id: 'errands', name: 'Errands' },
  { id: 'pharmacy', name: 'Pharmacy', parentId: 'errands' },
  { id: 'travel', name: 'Travel' },
  { id: 'side', name: 'Side projects' }
]
const ctx = { today, categories }
const parse = (s: string) => {
  const r = parseQuickAdd(s, ctx)
  return { title: r.title, due: r.due, priority: r.priority, categoryId: r.categoryId }
}

describe('parseQuickAdd examples', () => {
  const rows: [string, string, string | undefined, number | undefined, string | undefined][] = [
    ['Ship release notes @fri !4', 'Ship release notes', '2026-12-25', 4, undefined],
    ['Call dentist @tomorrow @high', 'Call dentist', '2026-12-21', 3, undefined],
    ['Pay rent @1st !3', 'Pay rent', '2027-01-01', 3, undefined],
    ['Pick up prescription #errands/pharmacy @today', 'Pick up prescription', '2026-12-20', undefined, 'pharmacy'],
    ['Book flights @in2w #travel @med', 'Book flights', '2027-01-03', 2, 'travel'],
    ['Renew passport @2027-03-01 !2', 'Renew passport', '2027-03-01', 2, undefined],
    ['Water plants @2', 'Water plants', '2026-12-22', undefined, undefined],
    ['Team offsite @21dec2027 @high #work', 'Team offsite', '2027-12-21', 3, 'work'],
    ['Send invoices @eom !3', 'Send invoices', '2026-12-31', 3, undefined],
    ['Email @bob about the deck', 'Email @bob about the deck', undefined, undefined, undefined]
  ]
  for (const [input, title, due, priority, categoryId] of rows) {
    it(input, () => expect(parse(input)).toEqual({ title, due, priority, categoryId }))
  }
})

describe('date forms', () => {
  const d = (w: string) => parseDateWord(w, today)
  it.each([
    ['0', '2026-12-20'], ['2', '2026-12-22'], ['10', '2026-12-30'], ['+5', '2026-12-25'],
    ['in3d', '2026-12-23'], ['3d', '2026-12-23'], ['2w', '2027-01-03'], ['in1m', '2027-01-20'],
    ['today', '2026-12-20'], ['tod', '2026-12-20'], ['tomorrow', '2026-12-21'], ['tmr', '2026-12-21'], ['tom', '2026-12-21'], ['yesterday', '2026-12-19'],
    ['fri', '2026-12-25'], ['friday', '2026-12-25'], ['thu', '2026-12-24'], ['thurs', '2026-12-24'], ['sun', '2026-12-20'],
    ['nextfri', '2027-01-01'], ['next-friday', '2027-01-01'],
    ['nextweek', '2026-12-21'], ['weekend', '2026-12-26'], ['eow', '2026-12-25'], ['eom', '2026-12-31'],
    ['21dec', '2026-12-21'], ['21-dec', '2026-12-21'], ['21december', '2026-12-21'], ['dec21', '2026-12-21'],
    ['december21', '2026-12-21'], ['dec-21', '2026-12-21'], ['19dec', '2027-12-19'], ['21DEC', '2026-12-21'],
    ['21dec2027', '2027-12-21'], ['dec21-2027', '2027-12-21'],
    ['12/21', '2026-12-21'], ['21/12', '2026-12-21'], ['2026-12-21', '2026-12-21'], ['1/5', '2027-01-05'],
    ['1st', '2027-01-01'], ['20th', '2026-12-20'], ['22nd', '2026-12-22'], ['31st', '2026-12-31']
  ])('@%s → %s', (w, expected) => expect(d(w)).toBe(expected))

  it('nodate clears, invalid dates are not dates', () => {
    expect(d('nodate')).toBeNull()
    for (const w of ['31feb', '13/13', 'bob', 'may', '2026-02-30', 'nextbob']) expect(d(w)).toBeUndefined()
  })
  it('weekday is today when today is that day', () => {
    expect(parseDateWord('fri', new Date(2026, 11, 25))).toBe('2026-12-25')
  })
  it('day of month skips months without that day', () => {
    expect(parseDateWord('31st', new Date(2027, 1, 1))).toBe('2027-03-31')
  })
})

describe('parse rules', () => {
  it('keeps unknown tokens, last one wins, mixed case', () => {
    expect(parse('Plan #nope trip @FRI @mon !1 @URGENT')).toEqual({
      title: 'Plan #nope trip', due: '2026-12-21', priority: 4, categoryId: undefined
    })
  })
  it('matches folder names with spaces and suffix paths', () => {
    expect(parse('Idea #side-projects').categoryId).toBe('side')
    expect(parse('Pills #pharmacy').categoryId).toBe('pharmacy')
    expect(parse('Pills #Errands/Pharmacy').categoryId).toBe('pharmacy')
  })
  it('handles trailing punctuation and @nodate', () => {
    expect(parse('Call mum @fri, then relax')).toMatchObject({ title: 'Call mum , then relax', due: '2026-12-25' })
    expect(parse('Someday @nodate').due).toBeNull()
  })
  it('reports token ranges', () => {
    const r = parseQuickAdd('Ship @fri !4', ctx)
    expect(r.tokens.map((t) => [t.kind, 'Ship @fri !4'.slice(t.start, t.end)])).toEqual([['date', '@fri'], ['priority', '!4']])
  })
})

describe('suggest', () => {
  it('suggests dates and priorities after @', () => {
    const s = suggest('Call @to', 8, ctx)!
    expect(s.items.map((i) => i.insert)).toEqual(['@today', '@tomorrow'])
    expect(applySuggestion('Call @to', s, s.items[1])).toEqual({ text: 'Call @tomorrow ', caret: 15 })
  })
  it('shows the resolved date for a typed date', () => {
    const s = suggest('Party @24dec', 12, ctx)!
    expect(s.items[0]).toMatchObject({ insert: '@24dec', hint: 'Thu, Dec 24' })
  })
  it('suggests folders after #', () => {
    expect(suggest('x #pha', 6, ctx)!.items.map((i) => i.insert)).toEqual(['#errands/pharmacy'])
  })
  it('returns null outside a token', () => {
    expect(suggest('plain text', 5, ctx)).toBeNull()
  })
})

describe('+project tokens', () => {
  const projects = [
    { id: 'p1', name: 'Atlas', initiatives: [{ id: 'i1', name: 'Discovery' }, { id: 'i2', name: 'Launch prep' }] },
    { id: 'p2', name: 'Atlas Mobile', initiatives: [] },
    { id: 'p3', name: 'Billing revamp', initiatives: [] }
  ]
  const pctx = { today: new Date(2026, 11, 20), categories: [{ id: 'inbox', name: 'Inbox' }], projects }
  it('links a todo to a project, or a project and initiative', () => {
    expect(parseQuickAdd('Draft brief +atlas @fri', pctx)).toMatchObject({ title: 'Draft brief', projectId: 'p1', due: '2026-12-25' })
    expect(parseQuickAdd('Book venue +atlas/launch-prep', pctx)).toMatchObject({ title: 'Book venue', projectId: 'p1', initiativeId: 'i2' })
    expect(parseQuickAdd('Invoices +billing', pctx)).toMatchObject({ title: 'Invoices', projectId: 'p3' })
    expect(parseQuickAdd('Ship +atlas-mobile', pctx).projectId).toBe('p2')
  })
  it('leaves unknown projects and initiatives in the title', () => {
    const r = parseQuickAdd('Learn C++ basics +nope', pctx)
    expect(r.title).toBe('Learn C++ basics +nope')
    expect(r.projectId).toBeUndefined()
    expect(parseQuickAdd('x +atlas/nothing', pctx).projectId).toBeUndefined()
  })
  it('suggests projects, then their initiatives', () => {
    expect(suggest('+at', 3, pctx)!.items.map((i) => i.insert)).toEqual(['+atlas', '+atlas/discovery', '+atlas/launch-prep', '+atlas-mobile'])
    expect(suggest('+atlas/l', 8, pctx)!.items.map((i) => i.label)).toEqual(['Atlas › Launch prep'])
  })
})

describe('>contact tokens', () => {
  const contacts = [
    { id: 'c1', name: 'Jane Doe', role: 'PM' },
    { id: 'c2', name: 'John Smith' },
    { id: 'c3', name: 'Janet Lee' }
  ]
  const ctx = { today: new Date(2026, 11, 21), categories: [{ id: 'inbox', name: 'Inbox' }, { id: 'followup', name: 'Followup' }], contacts }
  it('assigns a contact by full name, first or last name, or prefix', async () => {
    const { parseQuickAdd, matchContact } = await import('../src/shared/quickParse')
    expect(parseQuickAdd('send the deck >jane-doe @fri', ctx)).toMatchObject({ title: 'send the deck', contactId: 'c1', due: '2026-12-25' })
    expect(matchContact('jane', contacts)).toBe('c1') // whole first name beats the prefix of "Janet"
    expect(matchContact('smith', contacts)).toBe('c2')
    expect(matchContact('jan', contacts)).toBe('c1')
    expect(matchContact('janet', contacts)).toBe('c3')
    expect(parseQuickAdd('ping >nobody', ctx).contactId).toBeUndefined()
    expect(parseQuickAdd('a > b', ctx).tokens).toHaveLength(0)
  })
  it('suggests contacts', async () => {
    const { suggest } = await import('../src/shared/quickParse')
    const s = suggest('call >sm', 8, ctx)
    expect(s?.items.map((i) => i.insert)).toEqual(['>john-smith'])
    expect(suggest('call >', 6, ctx)?.items.map((i) => i.label)).toEqual(['Jane Doe', 'Janet Lee', 'John Smith'])
    expect(suggest('call >ja', 8, ctx)?.items[0]).toMatchObject({ label: 'Jane Doe', hint: 'PM', kind: 'contact' })
  })
})
