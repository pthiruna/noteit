import { shell } from 'electron'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import { backlinks, renameLinks } from '../shared/links'
import { rebaseLinks } from '../shared/noteTree'
import { searchNotes, type SearchDoc } from '../shared/search'
import type { FolderResult, NoteMeta, NotesChange, RenameResult, SearchHit } from '../shared/types'
import { renameHistory, renameHistoryFolder, snapshot } from './history'
import { notesDir } from './paths'
import { folderOf, joinRel, resolveFolder, resolveInside, sanitizeTitle } from './safe-path'

/** Note id (relative path, e.g. "Work/Plan.md") → document */
const index = new Map<string, SearchDoc>()
/** Every folder under notes/, as relative paths ("Work", "Work/2027") — including empty ones */
const folders = new Set<string>()
let listeners: ((c: NotesChange) => void)[] = []

/** Folders the app never shows as note folders */
const SKIP_DIRS = new Set(['attachments'])

const titleOf = (id: string) => path.posix.basename(id).replace(/\.md$/, '')
const stemOf = (id: string) => id.replace(/\.md$/, '')

function excerptOf(content: string): string {
  for (const raw of content.split('\n')) {
    const line = raw.replace(/^#+\s*|^[-*>]\s+|[*_`]/g, '').trim()
    if (line) return line.slice(0, 140)
  }
  return ''
}

function metaOf(doc: SearchDoc): NoteMeta {
  // Skip a leading "# Title" heading that just repeats the file name
  const body = doc.content.replace(/^#\s+.*\n?/, (m) => (m.replace(/^#\s+/, '').trim() === doc.title ? '' : m))
  return { id: doc.id, title: doc.title, folder: folderOf(doc.id), mtime: doc.mtime, excerpt: excerptOf(body) }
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

const skipName = (name: string, rel: string) => name.startsWith('.') || (rel === '' && SKIP_DIRS.has(name))

/** Walk the notes folder, loading every note and recording every folder. */
async function scan(rel: string): Promise<void> {
  let entries: fs.Dirent[]
  try {
    entries = await fsp.readdir(resolveFolder(notesDir(), rel), { withFileTypes: true })
  } catch {
    return
  }
  await Promise.all(
    entries.map(async (e) => {
      if (skipName(e.name, rel)) return
      const child = joinRel(rel, e.name)
      if (e.isDirectory()) {
        folders.add(child)
        await scan(child)
      } else if (e.isFile() && e.name.endsWith('.md')) await load(child)
    })
  )
}

export async function initNotes(): Promise<void> {
  await fsp.mkdir(notesDir(), { recursive: true })
  await scan('')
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

export function listFolders(): string[] {
  return [...folders].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true }))
}

export async function readNote(id: string): Promise<string> {
  const doc = index.get(id) ?? (await load(id))
  if (!doc) throw new Error(`Note not found: ${id}`)
  return doc.content
}

export async function writeNote(id: string, content: string): Promise<NoteMeta> {
  const full = resolveInside(notesDir(), id)
  await fsp.mkdir(path.dirname(full), { recursive: true })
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

const exists = (rel: string) => fs.existsSync(path.join(notesDir(), rel))

/** A free note id for `title` in `folder` ("Plan.md", "Plan 2.md", …) */
function uniqueId(title: string, folder: string, except?: string): string {
  const stem = sanitizeTitle(title)
  let id = joinRel(folder, `${stem}.md`)
  for (let n = 2; id !== except && (index.has(id) || exists(id)); n++) id = joinRel(folder, `${stem} ${n}.md`)
  return id
}

function addFolderChain(rel: string): void {
  const parts = rel.split('/')
  for (let i = 1; i <= parts.length; i++) folders.add(parts.slice(0, i).join('/'))
}

export async function createFolder(rel: string): Promise<string> {
  const clean = rel
    .split('/')
    .map((seg) => sanitizeTitle(seg))
    .join('/')
  await fsp.mkdir(resolveFolder(notesDir(), clean), { recursive: true })
  addFolderChain(clean)
  return clean
}

export async function createNote(title: string, content?: string, folder = ''): Promise<NoteMeta> {
  if (folder) await createFolder(folder)
  const id = uniqueId(title, folder)
  return writeNote(id, content ?? `# ${titleOf(id)}\n\n`)
}

/** Rewrite [[links]] in every note; returns the ids of the notes that changed. */
async function rewriteLinks(pairs: [string, string][]): Promise<string[]> {
  const updated: string[] = []
  for (const doc of [...index.values()]) {
    let next = doc.content
    for (const [from, to] of pairs) if (from !== to) next = renameLinks(next, from, to)
    if (next !== doc.content) {
      await writeNote(doc.id, next)
      updated.push(doc.id)
    }
  }
  return updated
}

/** Move a note's file to a new id (rename and/or move), keeping its history. */
async function relocate(id: string, newId: string): Promise<SearchDoc> {
  const from = resolveInside(notesDir(), id)
  const to = resolveInside(notesDir(), newId)
  await fsp.mkdir(path.dirname(to), { recursive: true })
  await fsp.rename(from, to)
  const old = index.get(id)
  index.delete(id)
  const content = old?.content ?? (await fsp.readFile(to, 'utf8'))
  const doc = { id: newId, title: titleOf(newId), content, mtime: Date.now() }
  index.set(newId, doc)
  await renameHistory(id, newId)
  // Relative images and links still point at the same files from the new folder
  const rebased = rebaseLinks(content, folderOf(id), folderOf(newId))
  if (rebased !== content) await writeNote(newId, rebased)
  return index.get(newId)!
}

export async function renameNote(id: string, title: string): Promise<RenameResult> {
  resolveInside(notesDir(), id)
  const folder = folderOf(id)
  const stem = sanitizeTitle(title)
  if (joinRel(folder, `${stem}.md`) === id) return { meta: metaOf(index.get(id)!), updatedIds: [] }
  // Allow case-only renames on case-insensitive file systems
  const newId = stem.toLowerCase() === titleOf(id).toLowerCase() ? joinRel(folder, `${stem}.md`) : uniqueId(stem, folder)
  await relocate(id, newId)
  // [[Old title]] and [[Folder/Old title]] now point at the new name
  const updatedIds = await rewriteLinks([
    [titleOf(id), titleOf(newId)],
    [stemOf(id), stemOf(newId)]
  ])
  return { meta: metaOf(index.get(newId)!), updatedIds }
}

export async function moveNote(id: string, folder: string): Promise<RenameResult> {
  resolveInside(notesDir(), id)
  if (folderOf(id) === folder) return { meta: metaOf(index.get(id)!), updatedIds: [] }
  if (folder) await createFolder(folder)
  const newId = uniqueId(titleOf(id), folder)
  await relocate(id, newId)
  // Only path-style links ([[Work/Plan]]) change; [[Plan]] still finds it by title
  const updatedIds = await rewriteLinks([[stemOf(id), stemOf(newId)]])
  return { meta: metaOf(index.get(newId)!), updatedIds }
}

/** Re-key everything under folder `from` to `to` after the folder itself moved on disk. */
async function rekeyFolder(from: string, to: string): Promise<FolderResult> {
  const moved: [string, string][] = []
  for (const id of [...index.keys()]) {
    if (!id.startsWith(`${from}/`)) continue
    const newId = to + id.slice(from.length)
    const doc = index.get(id)!
    index.delete(id)
    index.set(newId, { ...doc, id: newId })
    moved.push([id, newId])
  }
  for (const f of [...folders]) {
    if (f === from || f.startsWith(`${from}/`)) {
      folders.delete(f)
      folders.add(to + f.slice(from.length))
    }
  }
  addFolderChain(to)
  await renameHistoryFolder(from, to)
  // A folder that moved to a different depth: fix relative links in the notes inside it
  for (const [oldId, newId] of moved) {
    const doc = index.get(newId)!
    const follow = (p: string) => (p === from || p.startsWith(`${from}/`) ? to + p.slice(from.length) : p)
    const rebased = rebaseLinks(doc.content, folderOf(oldId), folderOf(newId), follow)
    if (rebased !== doc.content) await writeNote(newId, rebased)
  }
  const updatedIds = await rewriteLinks(moved.map(([a, b]) => [stemOf(a), stemOf(b)]))
  return { folder: to, moved, updatedIds }
}

export async function renameFolder(rel: string, name: string): Promise<FolderResult> {
  const from = resolveFolder(notesDir(), rel)
  const to = joinRel(folderOf(rel), sanitizeTitle(name))
  if (to === rel) return { folder: rel, moved: [], updatedIds: [] }
  const caseOnly = to.toLowerCase() === rel.toLowerCase()
  if (!caseOnly && exists(to)) throw new Error(`“${to}” already exists`)
  await fsp.rename(from, resolveFolder(notesDir(), to))
  return rekeyFolder(rel, to)
}

export async function moveFolder(rel: string, parent: string): Promise<FolderResult> {
  const from = resolveFolder(notesDir(), rel)
  if (parent === rel || parent.startsWith(`${rel}/`)) throw new Error('A folder can’t be moved inside itself')
  const to = joinRel(parent, path.posix.basename(rel))
  if (to === rel) return { folder: rel, moved: [], updatedIds: [] }
  if (exists(to)) throw new Error(`“${to}” already exists`)
  if (parent) await createFolder(parent)
  await fsp.rename(from, resolveFolder(notesDir(), to))
  return rekeyFolder(rel, to)
}

export async function trashFolder(rel: string): Promise<void> {
  const full = resolveFolder(notesDir(), rel)
  if (!rel) throw new Error('Can’t delete the notes folder')
  for (const [id, doc] of index) if (id.startsWith(`${rel}/`)) await snapshot(id, doc.content, { force: true })
  await shell.trashItem(full)
  for (const id of [...index.keys()]) if (id.startsWith(`${rel}/`)) index.delete(id)
  for (const f of [...folders]) if (f === rel || f.startsWith(`${rel}/`)) folders.delete(f)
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

/** Notes that link to `id` with [[…]] */
export function listBacklinks(id: string): NoteMeta[] {
  return backlinks(id, [...index.values()].map((d) => ({ ...d, folder: folderOf(d.id) }))).map(metaOf)
}

export function search(query: string): SearchHit[] {
  return searchNotes([...index.values()], query)
}

/** Watch the notes folder (and sub-folders) so edits made outside the app show up live. */
function startWatcher(): void {
  const pending = new Map<string, NodeJS.Timeout>()
  const ignored = (rel: string) => rel.split('/').some((seg, i) => seg.startsWith('.') || (i === 0 && SKIP_DIRS.has(seg)))

  fs.watch(notesDir(), { recursive: true }, (_event, filename) => {
    if (!filename) return
    const rel = filename.split(path.sep).join('/')
    if (ignored(rel)) return
    clearTimeout(pending.get(rel))
    pending.set(
      rel,
      setTimeout(async () => {
        pending.delete(rel)
        const full = path.join(notesDir(), rel)
        const there = fs.existsSync(full)
        const isDir = there && fs.statSync(full).isDirectory()

        if (!rel.endsWith('.md') || isDir) {
          // A folder appeared or disappeared (made in Finder, for example)
          if (isDir && !folders.has(rel)) {
            addFolderChain(rel)
            await scan(rel)
            emit({ type: 'folders', id: rel })
          } else if (!there && folders.has(rel)) {
            for (const f of [...folders]) if (f === rel || f.startsWith(`${rel}/`)) folders.delete(f)
            for (const id of [...index.keys()]) if (id.startsWith(`${rel}/`)) index.delete(id)
            emit({ type: 'folders', id: rel })
          }
          return
        }

        const existing = index.get(rel)
        if (!there) {
          if (existing) {
            index.delete(rel)
            emit({ type: 'removed', id: rel })
          }
          return
        }
        const before = existing?.content
        const doc = await load(rel)
        if (!doc) return
        if (!existing) {
          if (folderOf(rel)) addFolderChain(folderOf(rel))
          emit({ type: 'added', id: rel })
        } else if (doc.content !== before) {
          // Keep what the app had before another program changed the file
          if (before !== undefined) await snapshot(rel, before, { force: true })
          void snapshot(rel, doc.content)
          emit({ type: 'changed', id: rel })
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
