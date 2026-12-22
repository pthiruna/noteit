import { describe, expect, it } from 'vitest'
import { buildTree, canMoveFolder, rebaseLinks, relativePath, resolveFromFolder } from '../src/shared/noteTree'

const n = (id: string, mtime: number) => ({ id, title: id.split('/').pop()!.replace('.md', ''), folder: id.includes('/') ? id.slice(0, id.lastIndexOf('/')) : '', mtime })
const notes = [n('Inbox.md', 5), n('Work/Plan.md', 3), n('Work/2027/Goals.md', 9), n('Archive/Old.md', 1), n('Ideas.md', 7)]

const show = (rows: ReturnType<typeof buildTree>) =>
  rows.map((r) => `${'  '.repeat(r.depth)}${r.kind === 'folder' ? `[${r.name}] ${r.count}${r.collapsed ? '+' : ''}` : r.note.title}`)

describe('buildTree', () => {
  it('lists folders A–Z first, then notes by last edited, with recursive counts', () => {
    expect(show(buildTree(notes, ['Empty', 'Work', 'Work/2027'], []))).toEqual([
      '[Archive] 1',
      '  Old',
      '[Empty] 0',
      '[Work] 2',
      '  [2027] 1',
      '    Goals',
      '  Plan',
      'Ideas',
      'Inbox'
    ])
  })
  it('hides children of collapsed folders', () => {
    expect(show(buildTree(notes, [], ['Work']))).toEqual(['[Archive] 1', '  Old', '[Work] 2+', 'Ideas', 'Inbox'])
  })
})

describe('folder moves and paths', () => {
  it('refuses moving a folder into itself or where it already is', () => {
    expect(canMoveFolder('Work', 'Work/2027')).toBe(false)
    expect(canMoveFolder('Work', 'Work')).toBe(false)
    expect(canMoveFolder('Work/2027', 'Work')).toBe(false)
    expect(canMoveFolder('Work/2027', '')).toBe(true)
    expect(canMoveFolder('Work', 'Archive')).toBe(true)
    expect(canMoveFolder('Work', 'Workshop')).toBe(true)
  })
  it('builds relative paths for images and resolves them back', () => {
    expect(relativePath('', 'attachments/x.png')).toBe('attachments/x.png')
    expect(relativePath('Work', 'attachments/x.png')).toBe('../attachments/x.png')
    expect(relativePath('Work/2027', 'attachments/x.png')).toBe('../../attachments/x.png')
    expect(resolveFromFolder('Work/2027', '../../attachments/x.png')).toBe('attachments/x.png')
    expect(resolveFromFolder('', 'attachments/x.png')).toBe('attachments/x.png')
    expect(resolveFromFolder('Work', '../../x.png')).toBeNull()
  })
})

describe('rebaseLinks', () => {
  it('keeps relative images and links pointing at the same files after a move', () => {
    const src = '![](../attachments/a.png) [o](Other.md#h) [web](https://x.test/a) ![t](<../attachments/my pic.png> "t") <img src="../attachments/b.png">'
    expect(rebaseLinks(src, 'Work', '')).toBe(
      '![](attachments/a.png) [o](Work/Other.md#h) [web](https://x.test/a) ![t](<attachments/my pic.png> "t") <img src="attachments/b.png">'
    )
    expect(rebaseLinks('![](attachments/a.png)', '', 'Work/2027')).toBe('![](../../attachments/a.png)')
    expect(rebaseLinks('![](a.png)', 'Work', 'Work')).toBe('![](a.png)')
    // Whole folder Work → Archive/Work: siblings moved too, attachments didn't
    const follow = (p: string) => (p.startsWith('Work/') ? `Archive/${p}` : p)
    expect(rebaseLinks('[s](Sibling.md) ![](../attachments/a.png)', 'Work', 'Archive/Work', follow)).toBe('[s](Sibling.md) ![](../../attachments/a.png)')
  })
})
