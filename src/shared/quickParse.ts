import { addDays, addMonths, addWeeks, endOfMonth, format, getDaysInMonth } from 'date-fns'
import { categoryPath, localDate, parseLocalDate, PRIORITY_LABELS } from './todos'
import type { Category, Priority } from './types'

export type TokenKind = 'date' | 'priority' | 'list' | 'project' | 'contact'

export interface QuickToken {
  start: number
  end: number
  kind: TokenKind
}

export interface QuickParse {
  title: string
  /** YYYY-MM-DD, or null when explicitly cleared with @nodate; undefined when not mentioned */
  due?: string | null
  priority?: Priority
  categoryId?: string
  /** +project or +project/initiative */
  projectId?: string
  initiativeId?: string
  /** >contact */
  contactId?: string
  tokens: QuickToken[]
}

/** What +project tokens can match: projects and the initiatives in their plans */
export interface ProjectRef {
  id: string
  name: string
  initiatives: { id: string; name: string }[]
}

export interface ParseContext {
  today: Date
  categories: Category[]
  projects?: ProjectRef[]
  contacts?: ContactRef[]
}

/** What >contact tokens can match */
export interface ContactRef {
  id: string
  name: string
  role?: string
}

/** ">jane-doe", ">jane", ">doe": exact full name first, then first/last name, then the shortest prefix */
export function matchContact(query: string, contacts: ContactRef[] = []): string | undefined {
  const q = norm(query)
  if (!q) return undefined
  const exact = contacts.find((c) => norm(c.name) === q)
  if (exact) return exact.id
  const byWord = contacts.filter((c) => norm(c.name).split('-').includes(q))
  if (byWord.length === 1) return byWord[0].id
  const prefix = contacts.filter((c) => norm(c.name).startsWith(q) || norm(c.name).split('-').some((w) => w.startsWith(q)))
  prefix.sort((a, b) => a.name.length - b.name.length)
  return (byWord[0] ?? prefix[0])?.id
}

const MONTHS: Record<string, number> = {}
;[
  ['jan', 'january'],
  ['feb', 'february'],
  ['mar', 'march'],
  ['apr', 'april'],
  ['may'],
  ['jun', 'june'],
  ['jul', 'july'],
  ['aug', 'august'],
  ['sep', 'sept', 'september'],
  ['oct', 'october'],
  ['nov', 'november'],
  ['dec', 'december']
].forEach((names, i) => names.forEach((n) => (MONTHS[n] = i)))

const WEEKDAYS: Record<string, number> = {}
;[
  ['sun', 'sunday'],
  ['mon', 'monday'],
  ['tue', 'tues', 'tuesday'],
  ['wed', 'weds', 'wednesday'],
  ['thu', 'thur', 'thurs', 'thursday'],
  ['fri', 'friday'],
  ['sat', 'saturday']
].forEach((names, i) => names.forEach((n) => (WEEKDAYS[n] = i)))

export const PRIORITY_WORDS: Record<string, Priority> = {
  none: 0,
  low: 1,
  medium: 2,
  med: 2,
  high: 3,
  urgent: 4
}

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate())

/** The given weekday on or after today. */
function upcoming(today: Date, dow: number): Date {
  return addDays(today, (dow - today.getDay() + 7) % 7)
}

function validDate(y: number, m: number, d: number): Date | null {
  if (m < 0 || m > 11 || d < 1) return null
  if (d > getDaysInMonth(new Date(y, m, 1))) return null
  return new Date(y, m, d)
}

/** A month/day without a year: this year if still ahead (or today), otherwise next year. */
function nextOccurrence(today: Date, m: number, d: number): Date | null {
  for (let y = today.getFullYear(); y <= today.getFullYear() + 4; y++) {
    const date = validDate(y, m, d)
    if (date && date >= today) return date
  }
  return null
}

const year = (s?: string) => (s ? (s.length === 2 ? 2000 + Number(s) : Number(s)) : undefined)

/**
 * Parse the text after "@" as a date. Returns YYYY-MM-DD, null for "nodate",
 * or undefined if it isn't a date.
 */
export function parseDateWord(word: string, todayIn: Date): string | null | undefined {
  const w = word.toLowerCase()
  const today = startOfDay(todayIn)
  const out = (d: Date | null | undefined) => (d ? localDate(d) : undefined)
  let m: RegExpMatchArray | null

  if (w === 'nodate' || w === 'no-date') return null
  if (w === 'today' || w === 'tod') return out(today)
  if (w === 'tomorrow' || w === 'tmr' || w === 'tom' || w === 'tmrw') return out(addDays(today, 1))
  if (w === 'yesterday') return out(addDays(today, -1))
  if (w === 'nextweek' || w === 'next-week') return out(upcoming(addDays(today, 1), 1))
  if (w === 'weekend') return out(upcoming(today, 6))
  if (w === 'eow') return out(upcoming(today, 5))
  if (w === 'eom') return out(endOfMonth(today))

  // @2, @+5, @0 → days from now
  if ((m = w.match(/^\+?(\d{1,3})$/))) return out(addDays(today, Number(m[1])))

  // @in3d, @3d, @2w, @in1m, @in2weeks
  if ((m = w.match(/^(?:in-?)?(\d{1,3})-?(d|days?|w|wks?|weeks?|m|mos?|months?)$/))) {
    const n = Number(m[1])
    const unit = m[2][0]
    return out(unit === 'd' ? addDays(today, n) : unit === 'w' ? addWeeks(today, n) : addMonths(today, n))
  }

  // @fri, @friday
  if (w in WEEKDAYS) return out(upcoming(today, WEEKDAYS[w]))
  // @nextfri, @next-friday
  if ((m = w.match(/^next-?([a-z]+)$/)) && m[1] in WEEKDAYS) return out(addDays(upcoming(today, WEEKDAYS[m[1]]), 7))

  // @2026-12-21
  if ((m = w.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) return out(validDate(Number(m[1]), Number(m[2]) - 1, Number(m[3])))

  // @12/21, @21/12, @12/21/2027
  if ((m = w.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?$/))) {
    let [a, b] = [Number(m[1]), Number(m[2])]
    const [month, day] = a > 12 ? [b, a] : [a, b]
    const y = year(m[3])
    return out(y ? validDate(y, month - 1, day) : nextOccurrence(today, month - 1, day))
  }

  // @21dec, @21-dec, @21st-dec, @21december, @21dec2027
  if ((m = w.match(/^(\d{1,2})(?:st|nd|rd|th)?-?([a-z]+)-?(\d{4})?$/)) && m[2] in MONTHS) {
    const y = year(m[3])
    return out(y ? validDate(y, MONTHS[m[2]], Number(m[1])) : nextOccurrence(today, MONTHS[m[2]], Number(m[1])))
  }
  // @dec21, @dec-21, @december21, @dec21-2027
  if ((m = w.match(/^([a-z]+)-?(\d{1,2})(?:st|nd|rd|th)?(?:-?(\d{4}))?$/)) && m[1] in MONTHS) {
    const y = year(m[3])
    return out(y ? validDate(y, MONTHS[m[1]], Number(m[2])) : nextOccurrence(today, MONTHS[m[1]], Number(m[2])))
  }

  // @1st, @15th, @22nd → next occurrence of that day of the month
  if ((m = w.match(/^(\d{1,2})(st|nd|rd|th)$/))) {
    const day = Number(m[1])
    for (let i = 0; i < 24; i++) {
      const base = addMonths(new Date(today.getFullYear(), today.getMonth(), 1), i)
      const date = validDate(base.getFullYear(), base.getMonth(), day)
      if (date && date >= today) return out(date)
    }
  }
  return undefined
}

export function parsePriorityWord(sigil: '@' | '!', word: string): Priority | undefined {
  const w = word.toLowerCase()
  if (sigil === '!' && /^[0-4]$/.test(w)) return Number(w) as Priority
  return w in PRIORITY_WORDS ? PRIORITY_WORDS[w] : undefined
}

const norm = (s: string) => s.toLowerCase().trim().replace(/[\s_-]+/g, '-')

/** Match "#errands/pharmacy" or "#pharmacy" against folder paths. Shortest match wins. */
export function matchCategory(query: string, categories: Category[]): string | undefined {
  const q = query.split('/').map(norm).filter(Boolean).join('/')
  if (!q) return undefined
  const paths = categories.map((c) => ({ id: c.id, path: categoryPath(categories, c.id).split(' › ').map(norm).join('/') }))
  const hits = paths.filter((p) => p.path === q || p.path.endsWith('/' + q))
  hits.sort((a, b) => a.path.length - b.path.length)
  return hits[0]?.id
}

/** Match "+atlas" or "+atlas/launch" to a project (and initiative). Exact name first, then the shortest prefix match. */
export function matchProject(query: string, projects: ProjectRef[] = []): { projectId: string; initiativeId?: string } | undefined {
  const [pq, iq] = query.split('/').map(norm)
  if (!pq) return undefined
  const pick = <T extends { name: string }>(list: T[], q: string) =>
    list.find((x) => norm(x.name) === q) ?? [...list].filter((x) => norm(x.name).startsWith(q)).sort((a, b) => a.name.length - b.name.length)[0]
  const project = pick(projects, pq)
  if (!project) return undefined
  const initiative = iq ? pick(project.initiatives, iq) : undefined
  if (iq && !initiative) return undefined
  return { projectId: project.id, initiativeId: initiative?.id }
}

const TOKEN_RE = /(^|\s)([@!#+>])([^\s@!#>]+)/g
const TRAILING_PUNCT = /[.,;:)]+$/

export function parseQuickAdd(text: string, ctx: ParseContext): QuickParse {
  const result: QuickParse = { title: text, tokens: [] }
  for (const match of text.matchAll(TOKEN_RE)) {
    const sigil = match[2] as '@' | '!' | '#' | '+' | '>'
    const word = match[3].replace(TRAILING_PUNCT, '')
    const start = match.index! + match[1].length
    const end = start + 1 + word.length
    if (sigil === '>') {
      const id = matchContact(word, ctx.contacts)
      if (id) {
        result.contactId = id
        result.tokens.push({ start, end, kind: 'contact' })
      }
      continue
    }
    if (sigil === '+') {
      const hit = matchProject(word, ctx.projects)
      if (hit) {
        result.projectId = hit.projectId
        result.initiativeId = hit.initiativeId
        result.tokens.push({ start, end, kind: 'project' })
      }
      continue
    }
    if (sigil === '#') {
      const id = matchCategory(word, ctx.categories)
      if (id) {
        result.categoryId = id
        result.tokens.push({ start, end, kind: 'list' })
      }
      continue
    }
    const priority = parsePriorityWord(sigil, word)
    if (priority !== undefined) {
      result.priority = priority
      result.tokens.push({ start, end, kind: 'priority' })
      continue
    }
    if (sigil === '@') {
      const due = parseDateWord(word, ctx.today)
      if (due !== undefined) {
        result.due = due
        result.tokens.push({ start, end, kind: 'date' })
      }
    }
  }
  // Remove recognised tokens from the title, back to front
  let title = text
  for (const t of [...result.tokens].sort((a, b) => b.start - a.start)) title = title.slice(0, t.start) + title.slice(t.end)
  result.title = title.replace(/\s+/g, ' ').trim()
  return result
}

// ── Autocomplete ──────────────────────────────────────────────────────

export interface Suggestion {
  /** Text inserted in place of the partial token, including the sigil */
  insert: string
  label: string
  hint?: string
  kind: TokenKind
}

export interface SuggestResult {
  start: number
  end: number
  items: Suggestion[]
}

const DATE_SUGGESTIONS = ['today', 'tomorrow', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun', 'nextweek', 'weekend', 'eom', '2w', 'nodate']

function dateHint(due: string | null | undefined): string | undefined {
  if (due === null) return 'No date'
  if (!due) return undefined
  return format(parseLocalDate(due), 'EEE, MMM d')
}

/** Suggestions for the token under the caret, if it starts with @, !, #, + or >. */
export function suggest(text: string, caret: number, ctx: ParseContext): SuggestResult | null {
  let start = caret
  while (start > 0 && !/\s/.test(text[start - 1])) start--
  let end = caret
  while (end < text.length && !/\s/.test(text[end])) end++
  const token = text.slice(start, end)
  const sigil = token[0]
  if (!sigil || !'@!#+>'.includes(sigil)) return null
  const partial = token.slice(1).toLowerCase()
  const items: Suggestion[] = []

  if (sigil === '#') {
    for (const c of ctx.categories) {
      const path = categoryPath(ctx.categories, c.id)
      const slug = path.split(' › ').map(norm).join('/')
      if (!partial || slug.includes(norm(partial)) || norm(c.name).startsWith(norm(partial))) {
        items.push({ insert: `#${slug}`, label: path, kind: 'list' })
      }
    }
    return { start, end, items: items.slice(0, 8) }
  }

  if (sigil === '>') {
    const q = norm(partial)
    const scored = (ctx.contacts ?? [])
      .map((c) => {
        const n = norm(c.name)
        const rank = !q ? 2 : n.startsWith(q) ? 0 : n.split('-').some((w) => w.startsWith(q)) ? 1 : n.includes(q) ? 2 : -1
        return { c, n, rank }
      })
      .filter((x) => x.rank >= 0)
      .sort((a, b) => a.rank - b.rank || a.c.name.localeCompare(b.c.name))
    for (const { c, n } of scored) items.push({ insert: `>${n}`, label: c.name, hint: c.role || 'contact', kind: 'contact' })
    return { start, end, items: items.slice(0, 8) }
  }

  if (sigil === '+') {
    const [pq = '', iq] = partial.split('/').map(norm)
    for (const p of ctx.projects ?? []) {
      const slug = norm(p.name)
      if (iq === undefined) {
        if (!pq || slug.includes(pq)) items.push({ insert: `+${slug}`, label: p.name, hint: 'project', kind: 'project' })
        // Offer its initiatives too once the project name is clear
        if (pq && slug.startsWith(pq)) {
          for (const i of p.initiatives) items.push({ insert: `+${slug}/${norm(i.name)}`, label: `${p.name} › ${i.name}`, hint: 'initiative', kind: 'project' })
        }
      } else if (slug.startsWith(pq)) {
        for (const i of p.initiatives) {
          if (!iq || norm(i.name).includes(iq)) items.push({ insert: `+${slug}/${norm(i.name)}`, label: `${p.name} › ${i.name}`, hint: 'initiative', kind: 'project' })
        }
      }
    }
    return { start, end, items: items.slice(0, 9) }
  }

  if (sigil === '!') {
    for (const p of [4, 3, 2, 1, 0] as Priority[]) {
      if (!partial || String(p).startsWith(partial) || PRIORITY_LABELS[p].toLowerCase().startsWith(partial)) {
        items.push({ insert: `!${p}`, label: PRIORITY_LABELS[p], hint: `!${p}`, kind: 'priority' })
      }
    }
    return { start, end, items }
  }

  // "@": an exact date typed so far goes first, then matching words
  const exact = partial ? parseDateWord(partial, ctx.today) : undefined
  if (exact !== undefined && !DATE_SUGGESTIONS.includes(partial)) {
    items.push({ insert: `@${partial}`, label: `@${partial}`, hint: dateHint(exact), kind: 'date' })
  }
  for (const w of DATE_SUGGESTIONS) {
    if (!partial || w.startsWith(partial)) items.push({ insert: `@${w}`, label: `@${w}`, hint: dateHint(parseDateWord(w, ctx.today)), kind: 'date' })
  }
  for (const [w, p] of Object.entries(PRIORITY_WORDS)) {
    if (w === 'med' || w === 'none') continue
    if (!partial || w.startsWith(partial)) items.push({ insert: `@${w}`, label: `@${w}`, hint: `${PRIORITY_LABELS[p]} priority`, kind: 'priority' })
  }
  return { start, end, items: items.slice(0, 9) }
}

/** Replace the partial token with the chosen suggestion; returns new text and caret. */
export function applySuggestion(text: string, s: SuggestResult, choice: Suggestion): { text: string; caret: number } {
  const after = text.slice(s.end)
  const sep = after.startsWith(' ') ? '' : ' '
  const next = text.slice(0, s.start) + choice.insert + sep + after
  return { text: next, caret: s.start + choice.insert.length + 1 }
}
