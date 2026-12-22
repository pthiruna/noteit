/** Notes folder tree: visible rows, moves and relative paths. Pure, so it can be unit-tested. */

export interface TreeNote {
  id: string
  title: string
  folder: string
  mtime: number
}

export type TreeRow<N extends TreeNote = TreeNote> =
  | { kind: 'folder'; path: string; name: string; depth: number; count: number; collapsed: boolean }
  | { kind: 'note'; note: N; depth: number }

const byName = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true })
export const parentOf = (rel: string) => (rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : '')
export const baseName = (rel: string) => rel.slice(rel.lastIndexOf('/') + 1)

/**
 * Rows in display order: in each folder, sub-folders (A–Z) first, then notes (last edited first).
 * Children of collapsed folders are left out. `count` is the number of notes inside, at any depth.
 */
export function buildTree<N extends TreeNote>(notes: N[], folders: string[], collapsed: Set<string> | string[]): TreeRow<N>[] {
  const closed = collapsed instanceof Set ? collapsed : new Set(collapsed)
  const all = new Set<string>()
  // Include parents of every folder and every note's folder, even if not listed
  const addChain = (rel: string) => {
    const parts = rel.split('/')
    for (let i = 1; i <= parts.length; i++) all.add(parts.slice(0, i).join('/'))
  }
  for (const f of folders) if (f) addChain(f)
  for (const n of notes) if (n.folder) addChain(n.folder)

  const childFolders = new Map<string, string[]>()
  for (const f of all) {
    const p = parentOf(f)
    childFolders.set(p, [...(childFolders.get(p) ?? []), f])
  }
  const notesIn = new Map<string, N[]>()
  for (const n of notes) notesIn.set(n.folder, [...(notesIn.get(n.folder) ?? []), n])

  const countCache = new Map<string, number>()
  const count = (f: string): number => {
    if (countCache.has(f)) return countCache.get(f)!
    const c = (notesIn.get(f)?.length ?? 0) + (childFolders.get(f) ?? []).reduce((s, sub) => s + count(sub), 0)
    countCache.set(f, c)
    return c
  }

  const rows: TreeRow<N>[] = []
  const walk = (folder: string, depth: number) => {
    for (const f of (childFolders.get(folder) ?? []).sort((a, b) => byName(baseName(a), baseName(b)))) {
      const isClosed = closed.has(f)
      rows.push({ kind: 'folder', path: f, name: baseName(f), depth, count: count(f), collapsed: isClosed })
      if (!isClosed) walk(f, depth + 1)
    }
    for (const n of (notesIn.get(folder) ?? []).sort((a, b) => b.mtime - a.mtime)) rows.push({ kind: 'note', note: n, depth })
  }
  walk('', 0)
  return rows
}

/** Whether folder `rel` may move into `parent` ('' = top level): not into itself, its own sub-folders, or where it already is. */
export function canMoveFolder(rel: string, parent: string): boolean {
  if (!rel) return false
  if (parent === rel || parent.startsWith(`${rel}/`)) return false
  return parentOf(rel) !== parent
}

/** Path from a note in `fromFolder` to `target` (both relative to the notes folder), e.g. "../attachments/x.png". */
export function relativePath(fromFolder: string, target: string): string {
  const from = fromFolder ? fromFolder.split('/') : []
  const to = target.split('/')
  let i = 0
  while (i < from.length && i < to.length - 1 && from[i] === to[i]) i++
  return [...Array(from.length - i).fill('..'), ...to.slice(i)].join('/')
}

/** Resolve a relative path written in a note in `fromFolder` to a path from the notes folder (null if it escapes). */
export function resolveFromFolder(fromFolder: string, rel: string): string | null {
  const parts = fromFolder ? fromFolder.split('/') : []
  for (const seg of rel.split('/')) {
    if (seg === '' || seg === '.') continue
    if (seg === '..') {
      if (!parts.length) return null
      parts.pop()
    } else parts.push(seg)
  }
  return parts.join('/')
}

const MD_LINK_RE = /(!?\[[^\]\n]*\]\()(<[^>\n]+>|[^)\s]+)((?:\s+"[^"\n]*")?\))/g
const HTML_SRC_RE = /(<img\b[^>]*?\bsrc=")([^"]+)(")/gi
const isRelativeRef = (p: string) => !!p && !/^[a-z][a-z0-9+.-]*:/i.test(p) && !p.startsWith('/') && !p.startsWith('#')

/**
 * A note moved from `fromFolder` to `toFolder`: rewrite its relative links and images
 * (![](../attachments/x.png), [x](Other.md), <img src="…">) so they still point at the same files.
 */
/** `moved` maps a path that also moved (e.g. a whole folder: old prefix → new prefix) to where it is now. */
export function rebaseLinks(content: string, fromFolder: string, toFolder: string, moved?: (path: string) => string): string {
  if (fromFolder === toFolder) return content
  const fix = (raw: string) => {
    const angled = raw.startsWith('<') && raw.endsWith('>')
    const p = angled ? raw.slice(1, -1) : raw
    if (!isRelativeRef(p)) return raw
    const [pathPart, suffix = ''] = p.split(/(?=[?#])/, 2)
    const abs = resolveFromFolder(fromFolder, pathPart)
    if (abs === null || abs === '') return raw
    const next = relativePath(toFolder, moved ? moved(abs) : abs) + suffix
    return angled ? `<${next}>` : next
  }
  return content.replace(MD_LINK_RE, (_m, a: string, p: string, b: string) => a + fix(p) + b).replace(HTML_SRC_RE, (_m, a: string, p: string, b: string) => a + fix(p) + b)
}
