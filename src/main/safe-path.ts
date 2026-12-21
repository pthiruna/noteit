import path from 'node:path'

/** Resolve a note id (file name) to an absolute path, refusing anything outside the notes folder. */
export function resolveInside(dir: string, id: string): string {
  if (!id.endsWith('.md') || id !== path.basename(id)) throw new Error(`Invalid note id: ${id}`)
  const full = path.resolve(dir, id)
  if (path.dirname(full) !== path.resolve(dir)) throw new Error(`Invalid note id: ${id}`)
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
