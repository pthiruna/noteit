import { shell } from 'electron'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import { searchNotes, type SearchDoc } from '../shared/search'
import { renameLinks } from '../shared/links'
import type { NoteMeta, NotesChange, RenameResult, SearchHit } from '../shared/types'
import { renameHistory, snapshot } from './history'
import { notesDir } from './paths'
import { resolveInside, sanitizeTitle } from './safe-path'

const index = new Map<string, SearchDoc>()
let listeners: ((c: NotesChange) => void)[] = []

const titleOf = (id: string) => id.replace(/\.md$/, '')

function excerptOf(content: string): string {
  for (const raw of content.split('\n')) {
    const line = raw.replace(/^#+\s*|^[-*>]\s+|[*_`]/g, '').trim()
    if (line) return line.slice(0, 140)
  }
  return ''
}

function metaOf(doc: SearchDoc): NoteMeta {
  // Skip a leading "# Title" heading that just repeats the file name
  const body = doc.content.replace(/^#\s+.*\n?/, (m) =>
    m.replace(/^#\s+/, '').trim() === doc.title ? '' : m
  )
  return { id: doc.id, title: doc.title, mtime: doc.mtime, excerpt: excerptOf(body) }
}

async function load(id: string): Promise<SearchDoc | null> {
  try {
    const full = resolveInside(notesDir(), id)
    const [content, stat] = await Promise.all([fsp.readFile(full, 'utf8'), fsp.stat(full)])
    const doc = { id, title: titleOf(id), content, mtime: stat.mtimeMs }
    index.set(id, doc)
    return doc
  } catch {
    return null
  }
}

export async function initNotes(): Promise<void> {
  await fsp.mkdir(notesDir(), { recursive: true })
  const files = (await fsp.readdir(notesDir())).filter((f) => f.endsWith('.md'))
  await Promise.all(files.map(load))
  if (index.size === 0) await createNote('Welcome', WELCOME)
  startWatcher()
}

export function onNotesChanged(cb: (c: NotesChange) => void): void {
  listeners.push(cb)
}
const emit = (c: NotesChange) => listeners.forEach((l) => l(c))

export function listNotes(): NoteMeta[] {
  return [...index.values()].sort((a, b) => b.mtime - a.mtime).map(metaOf)
}

export async function readNote(id: string): Promise<string> {
  const doc = index.get(id) ?? (await load(id))
  if (!doc) throw new Error(`Note not found: ${id}`)
  return doc.content
}

export async function writeNote(id: string, content: string): Promise<NoteMeta> {
  const full = resolveInside(notesDir(), id)
  await fsp.writeFile(full, content, 'utf8')
  const doc = { id, title: titleOf(id), content, mtime: Date.now() }
  index.set(id, doc)
  void snapshot(id, content)
  return metaOf(doc)
}

export function writeNoteSync(id: string, content: string): void {
  const full = resolveInside(notesDir(), id)
  fs.writeFileSync(full, content, 'utf8')
  index.set(id, { id, title: titleOf(id), content, mtime: Date.now() })
}

function uniqueId(title: string): string {
  const stem = sanitizeTitle(title)
  let id = `${stem}.md`
  for (let n = 2; index.has(id) || fs.existsSync(path.join(notesDir(), id)); n++) id = `${stem} ${n}.md`
  return id
}

export async function createNote(title: string, content?: string): Promise<NoteMeta> {
  const id = uniqueId(title)
  return writeNote(id, content ?? `# ${titleOf(id)}\n\n`)
}

export async function renameNote(id: string, title: string): Promise<RenameResult> {
  const from = resolveInside(notesDir(), id)
  const stem = sanitizeTitle(title)
  if (`${stem}.md` === id) return { meta: metaOf(index.get(id)!), updatedIds: [] }
  // Allow case-only renames on case-insensitive file systems
  const newId = stem.toLowerCase() === titleOf(id).toLowerCase() ? `${stem}.md` : uniqueId(stem)
  const to = resolveInside(notesDir(), newId)
  await fsp.rename(from, to)
  const old = index.get(id)
  index.delete(id)
  const doc = { id: newId, title: titleOf(newId), content: old?.content ?? '', mtime: Date.now() }
  index.set(newId, doc)
  await renameHistory(id, newId)

  // Point [[Old title]] links in every note (including this one) at the new title
  const updatedIds: string[] = []
  for (const other of [...index.values()]) {
    const next = renameLinks(other.content, titleOf(id), titleOf(newId))
    if (next !== other.content) {
      await writeNote(other.id, next)
      updatedIds.push(other.id)
    }
  }
  return { meta: metaOf(index.get(newId)!), updatedIds }
}

export async function trashNote(id: string): Promise<void> {
  const full = resolveInside(notesDir(), id)
  const doc = index.get(id)
  if (doc) await snapshot(id, doc.content, { force: true })
  await shell.trashItem(full)
  index.delete(id)
}

export function revealNote(id: string): void {
  shell.showItemInFolder(resolveInside(notesDir(), id))
}

export function search(query: string): SearchHit[] {
  return searchNotes([...index.values()], query)
}

/** Watch the notes folder so edits made outside the app (vim, Finder, sync) show up live. */
function startWatcher(): void {
  const pending = new Map<string, NodeJS.Timeout>()
  fs.watch(notesDir(), (_event, filename) => {
    if (!filename || !filename.endsWith('.md') || filename.startsWith('.')) return
    clearTimeout(pending.get(filename))
    pending.set(
      filename,
      setTimeout(async () => {
        pending.delete(filename)
        const existing = index.get(filename)
        if (!fs.existsSync(path.join(notesDir(), filename))) {
          if (existing) {
            index.delete(filename)
            emit({ type: 'removed', id: filename })
          }
          return
        }
        const before = existing?.content
        const doc = await load(filename)
        if (!doc) return
        if (!existing) emit({ type: 'added', id: filename })
        else if (doc.content !== before) {
          // Keep what the app had before another program changed the file
          if (before !== undefined) await snapshot(filename, before, { force: true })
          void snapshot(filename, doc.content)
          emit({ type: 'changed', id: filename })
        }
      }, 120)
    )
  })
}

const WELCOME = `# Welcome

Welcome to **noteit**: todos and markdown notes, built for the keyboard.

## Getting around

| Action | Shortcut |
| --- | --- |
| Switch to Todos / Notes | ⌘1 / ⌘2 (or ⌃Tab) |
| Command palette | ⌘K |
| All shortcuts | ⌘/ |
| New note | ⌘N |
| Quick open by title | ⌘P |
| Search all notes | ⌘⇧F |
| Find in note | ⌘F |
| Cycle preview (editor / split / preview) | ⌘E |

## Vim mode

The editor starts in **normal** mode. Press \`i\` to insert, \`Esc\` to go back.
Type \`jj\` quickly in insert mode to go back to normal mode too.
Notes save as you type; \`:w\` saves right away. Toggle vim with ⌘⇧V.

## Linking and images

- Link another note with \`[[Note title]]\` (type \`[[\` for suggestions), \`[[Note title|shown text]]\` or \`[[Note title#Heading]]\`.
- Click a link in the preview, ⌘-click it in the editor, or press \`gf\` on it in vim to open the note.
- Paste an image (⌘V) or drop an image file into the editor: it is saved in \`notes/attachments/\`.
- Every note keeps a version history: press ⌘⇧H to compare and restore.

- [x] Read this note
- [ ] Write your first note

\`\`\`js
console.log('Notes are plain .md files in ~/Documents/noteit/notes')
\`\`\`
`
