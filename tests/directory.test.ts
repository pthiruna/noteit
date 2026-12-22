import { describe, expect, it } from 'vitest'
import { appUrl, applicationsForProject, contactsLinkedTo, contactUrl, groupProjects, initials, linkedItems, searchContacts, searchItems, setAppProject, setLink, stripAppProject, stripLinks } from '../src/shared/directory'
import type { Application, Contact, Domain, Project } from '../src/shared/types'

const contact = (over: Partial<Contact>): Contact => ({
  id: 'c1',
  name: 'Jane Doe',
  projectIds: [],
  applicationIds: [],
  createdAt: 0,
  updatedAt: 0,
  ...over
})
const item = (id: string, name: string, description?: string): Project => ({ id, name, description, createdAt: 0, updatedAt: 0 })

describe('contactUrl', () => {
  const jane = contact({ aNumber: 'A12345', email: 'jane@example.com' })
  it('fills placeholders, case-insensitively, URL-encoded', () => {
    expect(contactUrl('https://people.example.com/u/{anumber}', jane)).toBe('https://people.example.com/u/A12345')
    expect(contactUrl('https://x.test/?id={ANumber}&m={email}', jane)).toBe('https://x.test/?id=A12345&m=jane%40example.com')
    expect(contactUrl('https://x.test/{name}', jane)).toBe('https://x.test/Jane%20Doe')
  })
  it('returns null when it cannot build a usable link', () => {
    expect(contactUrl('', jane)).toBeNull()
    expect(contactUrl('https://x.test/{anumber}', contact({}))).toBeNull()
    expect(contactUrl('javascript:alert({anumber})', jane)).toBeNull()
    expect(contactUrl('not a url {anumber}', jane)).toBeNull()
  })
  it('leaves unknown placeholders alone', () => {
    expect(contactUrl('https://x.test/{other}/{anumber}', jane)).toBe('https://x.test/{other}/A12345')
  })
})

describe('links', () => {
  const projects = [item('p1', 'Atlas'), item('p2', 'Zephyr'), item('p3', 'Borealis')]
  it('adds and removes links without duplicates', () => {
    let c = contact({})
    c = setLink(c, 'projects', 'p1', true)
    expect(setLink(c, 'projects', 'p1', true)).toBe(c)
    c = setLink(c, 'applications', 'a1', true)
    expect(c.projectIds).toEqual(['p1'])
    expect(c.applicationIds).toEqual(['a1'])
    expect(setLink(c, 'projects', 'p1', false).projectIds).toEqual([])
  })
  it('lists linked records both ways, sorted by name', () => {
    const c = contact({ projectIds: ['p2', 'p1', 'gone'] })
    expect(linkedItems(c, 'projects', projects).map((p) => p.name)).toEqual(['Atlas', 'Zephyr'])
    const others = [c, contact({ id: 'c2', name: 'Adam', projectIds: ['p1'] }), contact({ id: 'c3', name: 'Zed' })]
    expect(contactsLinkedTo(others, 'projects', 'p1').map((x) => x.name)).toEqual(['Adam', 'Jane Doe'])
  })
  it('strips links to a deleted record and reports which contacts changed', () => {
    const list = [contact({ projectIds: ['p1', 'p2'] }), contact({ id: 'c2', projectIds: ['p2'] })]
    const { contacts, changed } = stripLinks(list, 'projects', 'p1')
    expect(changed).toEqual(['c1'])
    expect(contacts[0].projectIds).toEqual(['p2'])
    expect(contacts[1]).toBe(list[1])
  })
})

describe('search', () => {
  const projects = [item('p1', 'Atlas'), item('p2', 'Billing revamp', 'Move invoices to the new ledger')]
  const apps = [item('a1', 'Payments API')]
  const list = [
    contact({ name: 'Jane Doe', aNumber: 'A12345', role: 'Engineer', projectIds: ['p1'] }),
    contact({ id: 'c2', name: 'Raj Patel', team: 'Platform', email: 'raj@example.com', applicationIds: ['a1'] })
  ]
  const s = (q: string) => searchContacts(list, q, { projects, applications: apps }).map((c) => c.name)
  it('matches any field and every word', () => {
    expect(s('a123')).toEqual(['Jane Doe'])
    expect(s('platform raj')).toEqual(['Raj Patel'])
    expect(s('engineer raj')).toEqual([])
    expect(s('')).toEqual(['Jane Doe', 'Raj Patel'])
  })
  it('matches linked project and application names', () => {
    expect(s('atlas')).toEqual(['Jane Doe'])
    expect(s('payments')).toEqual(['Raj Patel'])
  })
  it('searches items by name and description', () => {
    expect(searchItems(projects, 'ledger').map((p) => p.id)).toEqual(['p2'])
    expect(searchItems(projects, '').map((p) => p.name)).toEqual(['Atlas', 'Billing revamp'])
  })
  it('makes initials', () => {
    expect(initials('Jane van Doe')).toBe('JD')
    expect(initials('raj')).toBe('R')
    expect(initials('  ')).toBe('?')
  })
})

describe('applications', () => {
  const app = (id: string, name: string, projectIds: string[] = [], appId?: string): Application => ({ id, name, appId, projectIds, createdAt: 0, updatedAt: 0 })
  it('builds the App id link', () => {
    expect(appUrl('https://apps.example.com/{appid}', app('a', 'Billing', [], 'APP 42'))).toBe('https://apps.example.com/APP%2042')
    expect(appUrl('https://apps.example.com/{AppId}?n={name}', app('a', 'Billing', [], 'X1'))).toBe('https://apps.example.com/X1?n=Billing')
    expect(appUrl('https://apps.example.com/{appid}', app('a', 'Billing'))).toBeNull()
  })
  it('links applications to projects and strips deleted projects', () => {
    let a = setAppProject(app('a', 'Billing'), 'p1', true)
    expect(setAppProject(a, 'p1', true)).toBe(a)
    a = setAppProject(a, 'p2', true)
    const list = [a, app('b', 'Auth', ['p2']), app('c', 'Ads')]
    expect(applicationsForProject(list, 'p2').map((x) => x.name)).toEqual(['Auth', 'Billing'])
    const { apps, changed } = stripAppProject(list, 'p2')
    expect(changed).toEqual(['a', 'b'])
    expect(apps[0].projectIds).toEqual(['p1'])
  })
})

describe('groupProjects', () => {
  const init = (id: string, name: string, description?: string): Domain => ({ id, name, description, createdAt: 0, updatedAt: 0 })
  const p = (id: string, name: string, domainId?: string): Project => ({ id, name, domainId, createdAt: 0, updatedAt: 0 })
  const inits = [init('i2', 'Platform'), init('i1', 'Growth', 'Revenue')]
  const projects = [p('a', 'Atlas', 'i1'), p('b', 'Beacon', 'i1'), p('c', 'Core', 'i2'), p('d', 'Dash'), p('e', 'Echo', 'gone')]
  const show = (q = '') => groupProjects(projects, inits, q).map((g) => `${g.domain?.name ?? '—'}: ${g.projects.map((x) => x.name).join(',')}`)
  it('groups by domain A–Z, then projects without one (including unknown domains)', () => {
    expect(show()).toEqual(['Growth: Atlas,Beacon', 'Platform: Core', '—: Dash,Echo'])
  })
  it('filters by project, keeping groups that match by name or description', () => {
    expect(show('atl')).toEqual(['Growth: Atlas'])
    expect(show('revenue')).toEqual(['Growth: Atlas,Beacon'])
    expect(show('zzz')).toEqual([])
  })
  it('keeps empty domains visible when not searching', () => {
    expect(groupProjects([], [init('x', 'Empty')]).map((g) => g.domain?.name ?? '—')).toEqual(['Empty', '—'])
  })
})

describe('project roles', () => {
  it('defaults to core team, keeps a note, and drops the role with the link', async () => {
    const { roleOf, setRole } = await import('../src/shared/directory')
    let c = contact({})
    c = setLink(c, 'projects', 'p1', true)
    expect(roleOf(c, 'p1')).toEqual({ team: 'core' })
    c = setRole(c, 'p1', { team: 'dependent', note: 'Owns the payments API we call' })
    expect(roleOf(c, 'p1')).toEqual({ team: 'dependent', note: 'Owns the payments API we call' })
    c = setRole(c, 'p1', { note: '   ' })
    expect(roleOf(c, 'p1')).toEqual({ team: 'dependent' })
    c = setLink(c, 'projects', 'p2', true, { team: 'dependent', note: 'x' })
    expect(roleOf(c, 'p2').team).toBe('dependent')
    c = setLink(c, 'projects', 'p1', false)
    expect(c.projectRoles?.p1).toBeUndefined()
    expect(stripLinks([c], 'projects', 'p2').contacts[0].projectRoles).toEqual({})
  })
})
