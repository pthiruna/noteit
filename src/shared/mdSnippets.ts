/** Slash commands for the markdown editor: "/table 3x4", "/code js", "/todo"… Pure, so they can be tested. */

export interface SlashCommand {
  name: string
  aliases?: string[]
  /** Shown in the menu */
  label: string
  description: string
  /** Text to insert. `${…}` marks tab stops (CodeMirror snippet syntax); `${}` is where the cursor ends up. */
  build(arg: string, now: Date): string
  /** Takes an argument (shown as a hint) */
  argHint?: string
}

const pad = (n: number) => String(n).padStart(2, '0')
const isoDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const time = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`

/** "3x4", "3 4", "3*4", "3×4" → rows and columns (defaults 2 × 3, capped at 50 × 20) */
export function parseTableSize(arg: string): { rows: number; cols: number } {
  const m = /^\s*(\d{1,3})\s*(?:[x×*,]|\s)\s*(\d{1,3})\s*$/i.exec(arg)
  const one = /^\s*(\d{1,3})\s*$/.exec(arg)
  let rows = 2
  let cols = 3
  if (m) {
    rows = +m[1]
    cols = +m[2]
  } else if (one) rows = +one[1]
  return { rows: Math.min(50, Math.max(1, rows)), cols: Math.min(20, Math.max(1, cols)) }
}

/** Escape text for a snippet placeholder (no `$`, `{` or `}` inside) */
const field = (n: number, text: string) => `\${${n}:${text.replace(/[${}]/g, '')}}`

/**
 * A blank markdown table: an empty header row, the separator, then `rows` body rows of `cols` cells.
 * With `fields`, every cell is a tab stop, so Tab walks through the table (header first, row by row).
 * ⌃K with the table selected tidies it up once it's filled in (see formatTables).
 */
export function tableMarkdown(rows: number, cols: number, fields = false): string {
  let n = 0
  const cell = () => (fields ? `\${${++n}}` : '') + '   '
  const line = (cells: string[]) => `| ${cells.join(' | ')} |`
  const header = line(Array.from({ length: cols }, cell))
  const sep = line(Array.from({ length: cols }, () => '---'))
  const body = Array.from({ length: rows }, () => line(Array.from({ length: cols }, cell)))
  return [header, sep, ...body].join('\n') + '\n'
}

// ── Table formatting ──

const isRow = (line: string) => /^\s*\|/.test(line) || (/\|/.test(line) && /^\s*\S/.test(line) && !/^\s*(```|~~~)/.test(line))
const DELIM_CELL = /^\s*:?-{1,}:?\s*$/

/** Cells of a row: split on unescaped pipes, outer pipes optional */
export function splitRow(line: string): string[] {
  const cells: string[] = []
  let cur = ''
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === '\\' && line[i + 1] === '|') {
      cur += '\\|'
      i++
    } else if (ch === '|') {
      cells.push(cur)
      cur = ''
    } else cur += ch
  }
  cells.push(cur)
  const t = line.trim()
  if (t.startsWith('|')) cells.shift()
  if (t.endsWith('|') && !t.endsWith('\\|')) cells.pop()
  return cells.map((c) => c.trim())
}

/** Display width: CJK and emoji count as two columns */
function width(s: string): number {
  let w = 0
  for (const ch of s) w += /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe4f\uff00-\uff60\uffe0-\uffe6]|\p{Extended_Pictographic}/u.test(ch) ? 2 : 1
  return w
}

/** One table (its lines) laid out with aligned columns; null when it isn't a table (no separator row) */
export function formatTable(lines: string[]): string[] | null {
  if (lines.length < 2) return null
  const indent = /^\s*/.exec(lines[0])![0]
  const rows = lines.map(splitRow)
  const delimAt = rows.findIndex((r) => r.length > 0 && r.every((c) => DELIM_CELL.test(c)))
  if (delimAt !== 1) return null
  const cols = Math.max(...rows.map((r) => r.length))
  const align = Array.from({ length: cols }, (_, i) => {
    const c = (rows[1][i] ?? '').trim()
    return c.startsWith(':') && c.endsWith(':') ? 'center' : c.endsWith(':') ? 'right' : c.startsWith(':') ? 'left' : 'none'
  })
  const widths = Array.from({ length: cols }, (_, i) => Math.max(3, ...rows.map((r, ri) => (ri === 1 ? 0 : width(r[i] ?? '')))))
  const pad = (text: string, i: number) => {
    const gap = widths[i] - width(text)
    if (align[i] === 'right') return ' '.repeat(gap) + text
    if (align[i] === 'center') return ' '.repeat(Math.floor(gap / 2)) + text + ' '.repeat(Math.ceil(gap / 2))
    return text + ' '.repeat(gap)
  }
  return rows.map((r, ri) => {
    const cells = Array.from({ length: cols }, (_, i) => {
      if (ri !== 1) return pad(r[i] ?? '', i)
      const w = widths[i]
      return align[i] === 'center' ? ':' + '-'.repeat(w - 2) + ':' : align[i] === 'right' ? '-'.repeat(w - 1) + ':' : align[i] === 'left' ? ':' + '-'.repeat(w - 1) : '-'.repeat(w)
    })
    return `${indent}| ${cells.join(' | ')} |`
  })
}

/**
 * Tidy every table touching lines `from`..`to` (0-based, inclusive) of `text`: each table is widened to its
 * full extent first. Returns the new text and the line range it covers, or null when there's no table there.
 */
export function formatTables(text: string, from: number, to: number): { text: string; from: number; to: number } | null {
  const lines = text.split('\n')
  let start = from
  let end = Math.min(to, lines.length - 1)
  while (start > 0 && isRow(lines[start - 1]) && isRow(lines[start])) start--
  while (start <= end && !isRow(lines[start])) start++
  while (end + 1 < lines.length && isRow(lines[end + 1]) && isRow(lines[end])) end++
  while (end >= start && !isRow(lines[end])) end--
  if (start > end) return null
  const out: string[] = []
  let changed = false
  for (let i = start; i <= end; ) {
    if (!isRow(lines[i])) {
      out.push(lines[i++])
      continue
    }
    let j = i
    while (j + 1 <= end && isRow(lines[j + 1])) j++
    const block = lines.slice(i, j + 1)
    const formatted = formatTable(block)
    if (formatted) changed = true
    out.push(...(formatted ?? block))
    i = j + 1
  }
  if (!changed) return null
  return { text: out.join('\n'), from: start, to: end }
}

const mermaid = (body: string) => '```mermaid\n' + body + '\n```\n${}'

/** Sample diagrams (rendered in the preview); edit from there */
export const MERMAID_SAMPLES: Record<string, { label: string; aliases?: string[]; body: (now: Date) => string }> = {
  flowchart: {
    label: 'Flowchart',
    aliases: ['flow', 'mermaid', 'diagram'],
    body: () => 'flowchart TD\n  A[Start] --> B{Is it working?}\n  B -- Yes --> C[Ship it]\n  B -- No --> D[Debug]\n  D --> B'
  },
  sequence: {
    label: 'Sequence diagram',
    aliases: ['seq'],
    body: () => 'sequenceDiagram\n  participant U as User\n  participant A as App\n  participant S as Server\n  U->>A: Click save\n  A->>S: POST /notes\n  S-->>A: 201 Created\n  A-->>U: Saved ✓'
  },
  classdiagram: {
    label: 'Class diagram',
    aliases: ['class', 'uml'],
    body: () => 'classDiagram\n  class Project {\n    +String name\n    +Date release\n    +plan()\n  }\n  class Task {\n    +String name\n    +Date start\n    +Date end\n  }\n  Project "1" --> "*" Task : has'
  },
  state: {
    label: 'State diagram',
    aliases: ['statediagram'],
    body: () => 'stateDiagram-v2\n  [*] --> Draft\n  Draft --> Review : submit\n  Review --> Draft : changes requested\n  Review --> Approved : approve\n  Approved --> [*]'
  },
  er: {
    label: 'Entity relationship',
    aliases: ['erd', 'entity'],
    body: () => 'erDiagram\n  PROJECT ||--o{ TASK : contains\n  PROJECT }o--o{ CONTACT : involves\n  TASK ||--o{ MILESTONE : marks'
  },
  gantt: {
    label: 'Gantt chart',
    aliases: ['timeline-gantt'],
    body: (now) => {
      const d = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
      return `gantt\n  title Project plan\n  dateFormat YYYY-MM-DD\n  section Discovery\n    Research      :a1, ${d}, 14d\n    Design        :a2, after a1, 10d\n  section Build\n    Implementation :b1, after a2, 30d\n    Launch         :milestone, after b1, 0d`
    }
  },
  pie: { label: 'Pie chart', body: () => 'pie title Time spent\n  "Building" : 55\n  "Meetings" : 25\n  "Reviews" : 20' },
  mindmap: {
    label: 'Mind map',
    aliases: ['mind'],
    body: () => 'mindmap\n  root((Product))\n    Goals\n      Growth\n      Retention\n    Risks\n      Scope\n      Staffing\n    Ideas'
  },
  timeline: {
    label: 'Timeline',
    body: () => 'timeline\n  title Release history\n  2025 : v1.0 launch\n  2026 : Mobile app : API v2\n  2027 : Enterprise plan'
  },
  journey: {
    label: 'User journey',
    aliases: ['userjourney'],
    body: () => 'journey\n  title Signing up\n  section Discover\n    Visit site: 5: User\n    Read pricing: 3: User\n  section Sign up\n    Create account: 4: User\n    Verify email: 2: User'
  }
}

export const SLASH_COMMANDS: SlashCommand[] = [
  {
    name: 'table',
    label: 'Table',
    description: 'Table: /table 3x4 = 3 rows × 4 columns',
    argHint: 'rows x columns',
    build: (arg) => {
      const { rows, cols } = parseTableSize(arg)
      return tableMarkdown(rows, cols, true)
    }
  },
  { name: 'h1', label: 'Heading 1', description: '# Big heading', build: () => '# ${}' },
  { name: 'h2', label: 'Heading 2', description: '## Section heading', build: () => '## ${}' },
  { name: 'h3', label: 'Heading 3', description: '### Sub-heading', build: () => '### ${}' },
  { name: 'todo', aliases: ['task', 'check'], label: 'To-do', description: '- [ ] checkbox item', build: () => '- [ ] ${}' },
  { name: 'bullet', aliases: ['list', 'ul'], label: 'Bulleted list', description: '- item', build: () => '- ${}' },
  { name: 'numbered', aliases: ['ol'], label: 'Numbered list', description: '1. item', build: () => '1. ${}' },
  { name: 'quote', label: 'Quote', description: '> quoted text', build: () => '> ${}' },
  {
    name: 'code',
    label: 'Code block',
    description: 'Fenced code: /code js',
    argHint: 'language',
    build: (arg) => `\`\`\`${arg.trim().split(/\s+/)[0] ?? ''}\n\${}\n\`\`\`\n`
  },
  { name: 'hr', aliases: ['divider', 'line'], label: 'Divider', description: '--- horizontal rule', build: () => '---\n${}' },
  { name: 'date', aliases: ['today'], label: 'Today’s date', description: 'e.g. 2026-12-21', build: (_a, now) => isoDate(now) },
  { name: 'time', label: 'Current time', description: 'e.g. 14:05', build: (_a, now) => time(now) },
  { name: 'now', label: 'Date and time', description: 'e.g. 2026-12-21 14:05', build: (_a, now) => `${isoDate(now)} ${time(now)}` },
  {
    name: 'link',
    aliases: ['note', 'ref'],
    label: 'Link to a note',
    description: '[[Note title]]: /link or /link Title',
    argHint: 'note title',
    build: (arg) => (arg.trim() ? `[[${arg.trim()}]]` : '[[')
  },
  {
    name: 'url',
    aliases: ['hyperlink', 'weblink'],
    label: 'Link from clipboard',
    description: '[name](url) from the copied URL',
    argHint: 'name',
    // The editor passes "name\u0000url" (url read from the clipboard); the cursor ends inside [] when no name is given
    build: (arg) => {
      const [name = '', url = ''] = arg.split('\u0000')
      if (!asUrl(url)) return name
      const link = linkFromPaste(url, name)
      return name.trim() ? link.insert + '${}' : `[\${}](${link.insert.slice(3)}`
    }
  },
  { name: 'image', aliases: ['img'], label: 'Image', description: '![alt](path) — or just paste one', build: () => '![${1:alt text}](${2:attachments/})' },
  ...Object.entries(MERMAID_SAMPLES).map(
    ([name, m]): SlashCommand => ({
      name,
      aliases: m.aliases,
      label: m.label,
      description: `Mermaid ${m.label.toLowerCase()} (sample)`,
      build: (_a, now) => mermaid(m.body(now))
    })
  ),
  {
    name: 'details',
    aliases: ['toggle', 'collapse'],
    label: 'Collapsible section',
    description: '<details> with a summary',
    build: () => '<details>\n<summary>${1:Summary}</summary>\n\n${2}\n\n</details>\n'
  }
]

export interface SlashMatch {
  command: SlashCommand
  arg: string
}

/**
 * Commands matching what's typed after a slash, e.g. "ta" → table, "table 3x4" → table with arg "3x4".
 * Exact names come first, then prefix matches on names and aliases.
 */
export function matchSlash(typed: string): SlashMatch[] {
  const [word = '', ...rest] = typed.replace(/^\//, '').split(/\s+/)
  const arg = rest.join(' ')
  const w = word.toLowerCase()
  const names = (c: SlashCommand) => [c.name, ...(c.aliases ?? [])]
  // With an argument the command name must be complete
  if (rest.length) {
    const c = SLASH_COMMANDS.find((x) => names(x).includes(w))
    return c && (c.argHint || !arg) ? [{ command: c, arg }] : []
  }
  const exact = SLASH_COMMANDS.filter((c) => names(c).includes(w))
  // Commands whose own name starts with what's typed, then those matched by an alias
  const byName = SLASH_COMMANDS.filter((c) => !exact.includes(c) && c.name.startsWith(w))
  const byAlias = SLASH_COMMANDS.filter((c) => !exact.includes(c) && !byName.includes(c) && names(c).some((n) => n.startsWith(w)))
  const prefix = [...byName, ...byAlias]
  return [...exact, ...prefix].map((command) => ({ command, arg: '' }))
}

// ── Pasting URLs as links ──

/** The text as a single URL (http, https or mailto), or null */
export function asUrl(text: string): string | null {
  const t = text.trim()
  if (!t || /\s/.test(t)) return null
  if (!/^(https?:\/\/[^\s/$.?#].[^\s]*|mailto:[^\s@]+@[^\s@]+)$/i.test(t)) return null
  return t
}

/** Escape characters that would end a markdown link early */
const escapeUrl = (url: string) => url.replace(/\(/g, '%28').replace(/\)/g, '%29').replace(/ /g, '%20')
const escapeText = (text: string) => text.replace(/([[\]])/g, '\\$1')

/**
 * The markdown for a pasted URL: "[selected](url)", or "[](url)" with the cursor between the brackets
 * so a name can be typed straight away. `cursor` is the offset of the caret inside `insert`.
 */
export function linkFromPaste(url: string, selected = ''): { insert: string; cursor: number } {
  const target = escapeUrl(url)
  if (selected.trim()) {
    const insert = `[${escapeText(selected)}](${target})`
    return { insert, cursor: insert.length }
  }
  return { insert: `[](${target})`, cursor: 1 }
}

/**
 * Keep a paste as a plain URL where markdown already expects one: right after "](" or "<", inside an
 * existing link or URL, or in code.
 */
export function shouldStayPlain(textBefore: string, inCodeOrLink: boolean): boolean {
  return inCodeOrLink || /\]\($/.test(textBefore) || /<$/.test(textBefore) || /\]:\s*$/.test(textBefore)
}
