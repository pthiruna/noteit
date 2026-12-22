import path from 'node:path'

/** Check a posix relative path: no absolute paths, no "..", no hidden or empty segments, no backslashes. */
function validRelative(rel: string): boolean {
  if (!rel || rel.includes('\\') || rel.includes('\0') || rel.startsWith('/')) return false
  return rel.split('/').every((seg) => seg !== '' && seg !== '.' && seg !== '..' && !seg.startsWith('.'))
}

function inside(dir: string, rel: string): string | null {
  const base = path.resolve(dir)
  const full = path.resolve(base, rel)
  return full.startsWith(base + path.sep) ? full : null
}

/**
 * Resolve a note id (a path relative to the notes folder, e.g. "Work/Ideas.md") to an absolute path,
 * refusing anything that could escape the notes folder.
 */
export function resolveInside(dir: string, id: string): string {
  const full = id.endsWith('.md') && validRelative(id) ? inside(dir, id) : null
  if (!full) throw new Error(`Invalid note id: ${id}`)
  return full
}

/** Resolve a folder path relative to the notes folder ("" is the notes folder itself). */
export function resolveFolder(dir: string, rel: string): string {
  if (rel === '') return path.resolve(dir)
  const full = validRelative(rel) ? inside(dir, rel) : null
  if (!full) throw new Error(`Invalid folder: ${rel}`)
  return full
}

/** Turn a user-typed title into a safe file name stem. */
export function sanitizeTitle(title: string): string {
  const clean = title
    .replace(/[/\\:*?"<>|\u0000-\u001f]/g, '-')
    .replace(/^\.+/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120)
  return clean || 'Untitled'
}

/** Folder part of a note id: "Work/2027/Plan.md" → "Work/2027", "Plan.md" → "" */
export const folderOf = (id: string): string => (id.includes('/') ? id.slice(0, id.lastIndexOf('/')) : '')
/** Join folder + name with "/" (no leading slash for the root) */
export const joinRel = (folder: string, name: string): string => (folder ? `${folder}/${name}` : name)
