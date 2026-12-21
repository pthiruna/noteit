import type { SearchHit, SearchMatch } from './types'

export interface SearchDoc {
  id: string
  title: string
  content: string
  mtime: number
}

const MAX_MATCHES_PER_DOC = 5
const SNIPPET_RADIUS = 60

export function tokenize(query: string): string[] {
  return query
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.trim())
    .filter(Boolean)
}

function findRanges(text: string, terms: string[]): [number, number][] {
  const lower = text.toLowerCase()
  const ranges: [number, number][] = []
  for (const term of terms) {
    let i = lower.indexOf(term)
    while (i !== -1) {
      ranges.push([i, i + term.length])
      i = lower.indexOf(term, i + term.length)
    }
  }
  ranges.sort((a, b) => a[0] - b[0])
  // merge overlaps
  const merged: [number, number][] = []
  for (const r of ranges) {
    const last = merged[merged.length - 1]
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1])
    else merged.push([r[0], r[1]])
  }
  return merged
}

/** Trim a long line around its first match so the snippet stays readable. */
function snippet(line: string, ranges: [number, number][]): Pick<SearchMatch, 'text' | 'ranges'> {
  if (line.length <= SNIPPET_RADIUS * 2) return { text: line, ranges }
  const first = ranges[0]?.[0] ?? 0
  const start = Math.max(0, first - SNIPPET_RADIUS)
  const end = Math.min(line.length, start + SNIPPET_RADIUS * 2)
  const prefix = start > 0 ? '…' : ''
  const suffix = end < line.length ? '…' : ''
  const shift = start - prefix.length
  return {
    text: prefix + line.slice(start, end) + suffix,
    ranges: ranges
      .filter(([s, e]) => s >= start && e <= end)
      .map(([s, e]) => [s - shift, e - shift] as [number, number])
  }
}

/**
 * Search notes by title and content. Every query term must appear somewhere
 * in the note (title or body). Title matches rank first, then by number of
 * content matches, then by most recently modified.
 */
export function searchNotes(docs: SearchDoc[], query: string, limit = 50): SearchHit[] {
  const terms = tokenize(query)
  if (terms.length === 0) return []

  const scored: { hit: SearchHit; score: number; mtime: number }[] = []
  for (const doc of docs) {
    const haystack = (doc.title + '\n' + doc.content).toLowerCase()
    if (!terms.every((t) => haystack.includes(t))) continue

    const titleRanges = findRanges(doc.title, terms)
    const matches: SearchMatch[] = []
    let totalMatches = 0
    const lines = doc.content.split('\n')
    for (let i = 0; i < lines.length; i++) {
      const ranges = findRanges(lines[i], terms)
      if (ranges.length === 0) continue
      totalMatches += ranges.length
      if (matches.length < MAX_MATCHES_PER_DOC) {
        const s = snippet(lines[i], ranges)
        matches.push({ line: i + 1, text: s.text, ranges: s.ranges })
      }
    }
    const titleScore = titleRanges.length > 0 ? 1000 : 0
    const exactTitle = doc.title.toLowerCase() === query.trim().toLowerCase() ? 5000 : 0
    scored.push({
      hit: { id: doc.id, title: doc.title, titleRanges, matches, totalMatches },
      score: exactTitle + titleScore + Math.min(totalMatches, 100),
      mtime: doc.mtime
    })
  }
  scored.sort((a, b) => b.score - a.score || b.mtime - a.mtime)
  return scored.slice(0, limit).map((s) => s.hit)
}
