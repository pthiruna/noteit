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

/** Find the note a link points at: exact title first, then case-insensitive title or file name. */
export function resolveNote<T extends { id: string; title: string }>(target: string, notes: T[]): T | undefined {
  const exact = notes.find((n) => n.title === target)
  if (exact) return exact
  const t = norm(target)
  if (!t) return undefined
  return notes.find((n) => norm(n.title) === t || norm(n.id) === t)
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
