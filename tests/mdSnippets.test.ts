import { describe, expect, it } from 'vitest'
import { formatTables, matchSlash, parseTableSize, SLASH_COMMANDS, tableMarkdown } from '../src/shared/mdSnippets'

describe('tables', () => {
  it('reads sizes in several forms, with sensible defaults and limits', () => {
    expect(parseTableSize('3x4')).toEqual({ rows: 3, cols: 4 })
    expect(parseTableSize('3 4')).toEqual({ rows: 3, cols: 4 })
    expect(parseTableSize('3*4')).toEqual({ rows: 3, cols: 4 })
    expect(parseTableSize('3×4')).toEqual({ rows: 3, cols: 4 })
    expect(parseTableSize('5')).toEqual({ rows: 5, cols: 3 })
    expect(parseTableSize('')).toEqual({ rows: 2, cols: 3 })
    expect(parseTableSize('999x999')).toEqual({ rows: 50, cols: 20 })
  })
  it('builds a blank header, separator and the body rows', () => {
    const t = tableMarkdown(3, 4).split('\n').filter(Boolean)
    expect(t).toHaveLength(5)
    expect(t[0]).toBe('|     |     |     |     |')
    expect(t[1]).toBe('| --- | --- | --- | --- |')
    expect(t[2].split('|')).toHaveLength(6)
  })
  it('makes every cell a tab stop for the editor, header first', () => {
    const t = tableMarkdown(1, 2, true).split('\n')
    expect(t[0]).toBe('| ${1}    | ${2}    |')
    expect(t[2]).toBe('| ${3}    | ${4}    |')
  })
})

describe('formatTables', () => {
  it('aligns columns, keeps alignment markers and fills short rows', () => {
    const src = ['intro', '|Name|Qty|Note|', '|:-|-:|:-:|', '|Apples|3|fresh|', '|Kiwi|12|', 'after'].join('\n')
    const r = formatTables(src, 2, 2)!
    expect(r).toMatchObject({ from: 1, to: 4 })
    // Only the table's lines come back (they replace lines 1–4)
    expect(r.text.split('\n')).toEqual([
      '| Name   | Qty | Note  |',
      '| :----- | --: | :---: |',
      '| Apples |   3 | fresh |',
      '| Kiwi   |  12 |       |'
    ])
  })
  it('formats a freshly inserted blank table and keeps escaped pipes', () => {
    const src = '|  a\\|b |   |\n| --- | --- |\n| long value |  x |'
    expect(formatTables(src, 0, 2)!.text.split('\n')).toEqual(['| a\\|b       |     |', '| ---------- | --- |', '| long value | x   |'])
  })
  it('handles several tables in a selection and ignores non-tables', () => {
    const src = '| a | b |\n|---|---|\n| 1 | 2 |\n\ntext\n\n|x|\n|-|\n|yy|'
    const out = formatTables(src, 0, 8)!.text.split('\n')
    expect(out[0]).toBe('| a   | b   |')
    expect(out[6]).toBe('| x   |')
    expect(out[8]).toBe('| yy  |')
    expect(formatTables('just text\nmore', 0, 1)).toBeNull()
    expect(formatTables('a | b\nc | d', 0, 1)).toBeNull() // pipes but no separator row
  })
  it('keeps a table indented', () => {
    expect(formatTables('  |a|b|\n  |-|-|', 0, 1)!.text).toBe('  | a   | b   |\n  | --- | --- |')
  })
})

describe('matchSlash', () => {
  const now = new Date(2026, 11, 21, 14, 5)
  const names = (q: string) => matchSlash(q).map((m) => m.command.name)
  it('finds commands by prefix and alias, exact names first', () => {
    expect(names('ta')[0]).toBe('table')
    expect(names('h')).toEqual(expect.arrayContaining(['h1', 'h2', 'h3', 'hr']))
    expect(names('task')).toEqual(['todo'])
    expect(names('li')[0]).toBe('link')
    expect(names('')).toHaveLength(SLASH_COMMANDS.length)
    expect(names('zzz')).toEqual([])
  })
  it('passes arguments to commands that take them', () => {
    const [m] = matchSlash('table 3x4')
    expect(m.command.build(m.arg, now).trim().split('\n')).toHaveLength(5)
    const [c] = matchSlash('code ts')
    expect(c.command.build(c.arg, now)).toBe('```ts\n${}\n```\n')
    expect(matchSlash('h2 extra')).toEqual([])
    expect(matchSlash('link Weekly sync')[0].command.build('Weekly sync', now)).toBe('[[Weekly sync]]')
  })
  it('inserts dates and times', () => {
    const run = (q: string) => matchSlash(q)[0].command.build('', now)
    expect(run('date')).toBe('2026-12-21')
    expect(run('time')).toBe('14:05')
    expect(run('now')).toBe('2026-12-21 14:05')
  })
})

describe('mermaid samples', () => {
  const now = new Date(2026, 11, 21)
  it('offers each diagram type as a slash command wrapped in a mermaid fence', async () => {
    const { MERMAID_SAMPLES } = await import('../src/shared/mdSnippets')
    for (const name of Object.keys(MERMAID_SAMPLES)) {
      const [m] = matchSlash(name)
      expect(m.command.name).toBe(name)
      const text = m.command.build('', now)
      expect(text.startsWith('```mermaid\n')).toBe(true)
      expect(text).toContain('\n```\n')
    }
    expect(matchSlash('seq')[0].command.name).toBe('sequence')
    expect(matchSlash('mermaid')[0].command.name).toBe('flowchart')
    expect(matchSlash('gantt')[0].command.build('', now)).toContain('Research      :a1, 2026-12-21, 14d')
  })
  it('has no clashing command names or aliases', () => {
    const all = SLASH_COMMANDS.flatMap((c) => [c.name, ...(c.aliases ?? [])])
    expect(new Set(all).size).toBe(all.length)
  })
})

describe('pasting URLs as links', () => {
  it('recognises single URLs only', async () => {
    const { asUrl } = await import('../src/shared/mdSnippets')
    expect(asUrl(' https://example.com/a?b=1 ')).toBe('https://example.com/a?b=1')
    expect(asUrl('http://localhost:3000')).toBe('http://localhost:3000')
    expect(asUrl('mailto:jane@example.com')).toBe('mailto:jane@example.com')
    expect(asUrl('see https://example.com')).toBeNull()
    expect(asUrl('https://a.com\nhttps://b.com')).toBeNull()
    expect(asUrl('javascript:alert(1)')).toBeNull()
    expect(asUrl('example.com')).toBeNull()
  })
  it('wraps the selection, or leaves the cursor in empty brackets', async () => {
    const { linkFromPaste } = await import('../src/shared/mdSnippets')
    expect(linkFromPaste('https://x.test/a', 'the docs')).toEqual({ insert: '[the docs](https://x.test/a)', cursor: 28 })
    expect(linkFromPaste('https://x.test/a')).toEqual({ insert: '[](https://x.test/a)', cursor: 1 })
    expect(linkFromPaste('https://en.wikipedia.org/wiki/Foo_(bar)').insert).toBe('[](https://en.wikipedia.org/wiki/Foo_%28bar%29)')
    expect(linkFromPaste('https://x.test', 'a [b]').insert).toBe('[a \\[b\\]](https://x.test)')
  })
  it('keeps URLs plain where markdown already expects one', async () => {
    const { shouldStayPlain } = await import('../src/shared/mdSnippets')
    expect(shouldStayPlain('see [docs](', false)).toBe(true)
    expect(shouldStayPlain('<', false)).toBe(true)
    expect(shouldStayPlain('[ref]: ', false)).toBe(true)
    expect(shouldStayPlain('Read ', true)).toBe(true)
    expect(shouldStayPlain('Read ', false)).toBe(false)
  })
  it('/url builds a link from the clipboard', () => {
    const [m] = matchSlash('url')
    expect(m.command.build('\u0000https://x.test', new Date())).toBe('[${}](https://x.test)')
    expect(m.command.build('Docs\u0000https://x.test', new Date())).toBe('[Docs](https://x.test)${}')
  })
})
