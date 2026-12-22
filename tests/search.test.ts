import { describe, expect, it } from 'vitest'
import { searchNotes } from '../src/shared/search'
import { resolveFolder, resolveInside, sanitizeTitle } from '../src/main/safe-path'

const docs = [
  { id: 'Groceries.md', title: 'Groceries', content: '# Groceries\n- apples\n- oat milk', mtime: 1 },
  { id: 'Ideas.md', title: 'Ideas', content: 'Build a grocery app\nsomething else\nanother grocery idea', mtime: 2 },
  { id: 'Work.md', title: 'Work', content: 'Quarterly plan', mtime: 3 }
]

describe('searchNotes', () => {
  it('ranks title matches above content matches', () => {
    const hits = searchNotes(docs, 'grocer')
    expect(hits.map((h) => h.id)).toEqual(['Groceries.md', 'Ideas.md'])
    expect(hits[0].titleRanges).toEqual([[0, 6]])
  })
  it('reports line numbers and highlight ranges for content matches', () => {
    const [hit] = searchNotes(docs, 'oat milk')
    expect(hit.id).toBe('Groceries.md')
    expect(hit.matches[0].line).toBe(3)
    expect(hit.matches[0].ranges).toEqual([[2, 5], [6, 10]])
    const ideas = searchNotes(docs, 'idea').find((h) => h.id === 'Ideas.md')!
    expect(ideas.matches.map((m) => m.line)).toEqual([3])
  })
  it('requires every term to match and is case-insensitive', () => {
    expect(searchNotes(docs, 'QUARTERLY plan').map((h) => h.id)).toEqual(['Work.md'])
    expect(searchNotes(docs, 'quarterly apples')).toEqual([])
    expect(searchNotes(docs, '   ')).toEqual([])
  })
  it('trims long lines into snippets that keep the match', () => {
    const long = 'x'.repeat(300) + ' needle ' + 'y'.repeat(300)
    const [hit] = searchNotes([{ id: 'L.md', title: 'L', content: long, mtime: 0 }], 'needle')
    const m = hit.matches[0]
    expect(m.text.length).toBeLessThan(140)
    expect(m.text.slice(m.ranges[0][0], m.ranges[0][1])).toBe('needle')
  })
})

describe('path safety', () => {
  it('rejects ids that escape the notes folder', () => {
    expect(() => resolveInside('/notes', '../secret.md')).toThrow()
    expect(resolveInside('/notes', 'Work/2027/x.md')).toBe('/notes/Work/2027/x.md')
    expect(() => resolveInside('/notes', 'Work/../../x.md')).toThrow()
    expect(() => resolveInside('/notes', '/etc/x.md')).toThrow()
    expect(() => resolveInside('/notes', '.history/x.md')).toThrow()
    expect(() => resolveInside('/notes', 'a\\b.md')).toThrow()
    expect(() => resolveInside('/notes', 'a//b.md')).toThrow()
    expect(resolveFolder('/notes', '')).toBe('/notes')
    expect(resolveFolder('/notes', 'Project Reference')).toBe('/notes/Project Reference')
    expect(() => resolveFolder('/notes', '..')).toThrow()
    expect(() => resolveInside('/notes', 'x.txt')).toThrow()
    expect(resolveInside('/notes', 'Ideas.md')).toBe('/notes/Ideas.md')
  })
  it('sanitizes titles into safe file names', () => {
    expect(sanitizeTitle('a/b:c')).toBe('a-b-c')
    expect(sanitizeTitle('..hidden')).toBe('hidden')
    expect(sanitizeTitle('   ')).toBe('Untitled')
  })
})
