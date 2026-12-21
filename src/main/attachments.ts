import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import { attachmentName } from '../shared/history'
import { attachmentsDir, notesDir } from './paths'

const ALLOWED = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'])
const MAX_BYTES = 25 * 1024 * 1024

/** Save image bytes next to the notes and return the markdown-relative path, e.g. attachments/ideas-20261220-140501.png */
export async function saveAttachment(noteId: string, bytes: Uint8Array, ext: string): Promise<string> {
  const e = ext.toLowerCase().replace(/^\./, '')
  if (!ALLOWED.has(e)) throw new Error(`Unsupported image type: ${ext}`)
  if (bytes.byteLength > MAX_BYTES) throw new Error('Image is larger than 25 MB')
  const dir = attachmentsDir()
  await fsp.mkdir(dir, { recursive: true })
  const name = attachmentName(noteId.replace(/\.md$/, ''), e === 'jpeg' ? 'jpg' : e, new Date(), (n) => fs.existsSync(path.join(dir, n)))
  await fsp.writeFile(path.join(dir, name), bytes)
  return `attachments/${name}`
}

/**
 * Map a noteit-file:// URL to a file inside the notes folder, or null when it points elsewhere.
 * URL form: noteit-file://notes/<relative path>
 */
export function resolveAssetUrl(url: string): string | null {
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return null
  }
  if (u.host !== 'notes') return null
  const rel = decodeURIComponent(u.pathname).replace(/^\/+/, '')
  return resolveAsset(notesDir(), rel)
}

/** Resolve `rel` inside `root`, refusing anything that escapes it. */
export function resolveAsset(root: string, rel: string): string | null {
  if (!rel || rel.includes('\0')) return null
  const base = path.resolve(root)
  const full = path.resolve(base, rel)
  return full.startsWith(base + path.sep) ? full : null
}
