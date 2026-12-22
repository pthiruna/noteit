/** Wiki-style links between notes: [[Title]], [[Title|shown text]], [[Title#Heading]]. */

export interface WikiLink {
  target: string
  heading?: string
  alias?: string
}

/** Matches [[...]] without nested brackets or line breaks. Group 1 is the inside. */
export const WIKI_LINK_RE = /\[\[([^[\]\n]+?)\]\]/g

export function parseWikiLink(inner: string): WikiLink {
  let rest = inner
  let alias: string | undefined
  const bar = rest.indexOf('|')
  if (bar >= 0) {
    alias = rest.slice(bar + 1).trim() || undefined
    rest = rest.slice(0, bar)
  }
  let heading: string | undefined
  const hash = rest.indexOf('#')
  if (hash >= 0) {
    heading = rest.slice(hash + 1).trim() || undefined
    rest = rest.slice(0, hash)
  }
  return { target: rest.trim().replace(/\.md$/i, ''), heading, alias }
}

const norm = (s: string) => s.trim().toLowerCase().replace(/\.md$/, '')

/**
 * Find the note a link points at: a path ("Work/Plan") or a title ("Plan"). Titles are matched exactly first,
 * then regardless of case. When several notes share a title, the one in `fromFolder` (or nearest to it) wins.
 */
export function resolveNote<T extends { id: string; title: string; folder?: string }>(target: string, notes: T[], fromFolder = ''): T | undefined {
  const t = norm(target)
  if (!t) return undefined
  if (t.includes('/')) return notes.find((n) => norm(n.id) === t)
  const exact = notes.filter((n) => n.title === target.trim())
  const candidates = exact.length ? exact : notes.filter((n) => norm(n.title) === t)
  if (candidates.length <= 1) return candidates[0]
  // Prefer the same folder, then the deepest shared parent folder
  const score = (n: T) => {
    const a = (n.folder ?? '').split('/')
    const b = fromFolder.split('/')
    let i = 0
    while (i < a.length && i < b.length && a[i] === b[i]) i++
    return (n.folder ?? '') === fromFolder ? 1000 : i
  }
  return [...candidates].sort((x, y) => score(y) - score(x))[0]
}

/** Rewrite links to `oldTitle` so they point at `newTitle`, keeping any heading and alias. */
export function renameLinks(content: string, oldTitle: string, newTitle: string): string {
  const old = norm(oldTitle)
  return content.replace(WIKI_LINK_RE, (whole, inner: string) => {
    const link = parseWikiLink(inner)
    if (norm(link.target) !== old) return whole
    return `[[${newTitle}${link.heading ? `#${link.heading}` : ''}${link.alias ? `|${link.alias}` : ''}]]`
  })
}

/** The 1-based line of the first markdown heading whose text matches `heading`. */
export function findHeadingLine(content: string, heading: string): number | undefined {
  const want = heading.trim().toLowerCase()
  const lines = content.split('\n')
  for (let i = 0; i < lines.length; i++) {
    const m = /^#{1,6}\s+(.*?)\s*#*\s*$/.exec(lines[i])
    if (m && m[1].toLowerCase() === want) return i + 1
  }
  return undefined
}

/** The wiki link that contains position `pos` in `text`, if any. */
export function linkAt(text: string, pos: number): (WikiLink & { from: number; to: number }) | undefined {
  WIKI_LINK_RE.lastIndex = 0
  for (let m; (m = WIKI_LINK_RE.exec(text)); ) {
    const from = m.index
    const to = from + m[0].length
    if (pos >= from && pos <= to) return { ...parseWikiLink(m[1]), from, to }
    if (from > pos) break
  }
  return undefined
}

/** Notes that link to `id` (by title, path or heading link), excluding the note itself; sorted by title */
export function backlinks<T extends { id: string; title: string; folder?: string; content: string }>(id: string, docs: T[]): T[] {
  const out: T[] = []
  for (const d of docs) {
    if (d.id === id || !d.content.includes('[[')) continue
    const folder = d.folder ?? (d.id.includes('/') ? d.id.slice(0, d.id.lastIndexOf('/')) : '')
    WIKI_LINK_RE.lastIndex = 0
    for (let m; (m = WIKI_LINK_RE.exec(d.content)); ) {
      if (resolveNote(parseWikiLink(m[1]).target, docs, folder)?.id === id) {
        out.push(d)
        break
      }
    }
  }
  return out.sort((a, b) => a.title.localeCompare(b.title))
}
