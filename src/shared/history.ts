/** Version-history helpers shared by the main process and tests. */

const pad = (n: number) => String(n).padStart(2, '0')

/** Snapshot file stem for a moment in local time: 20261220-140501 */
export function versionStamp(d: Date): string {
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`
}

export const STAMP_RE = /^\d{8}-\d{6}$/

export function parseStamp(stamp: string): number {
  const m = /^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})$/.exec(stamp)
  if (!m) return NaN
  return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime()
}

const HOUR = 3600_000
const DAY = 24 * HOUR
export const MAX_VERSIONS = 200

/**
 * Which snapshots to keep: everything from the last 24 hours, the newest per day for 30 days,
 * then the newest per week; never more than MAX_VERSIONS. Returns the times to keep, newest first.
 */
export function pruneVersions(times: number[], now: number): number[] {
  const sorted = [...times].sort((a, b) => b - a)
  const keep: number[] = []
  const seen = new Set<string>()
  for (const t of sorted) {
    const age = now - t
    if (age < DAY) keep.push(t)
    else {
      const bucket = age < 30 * DAY ? `d${Math.floor(age / DAY)}` : `w${Math.floor(age / (7 * DAY))}`
      if (seen.has(bucket)) continue
      seen.add(bucket)
      keep.push(t)
    }
  }
  return keep.slice(0, MAX_VERSIONS)
}

/** Attachment file name: note-slug-20261220-140501.png, with -2, -3… when taken. */
export function attachmentName(noteTitle: string, ext: string, d: Date, taken: (name: string) => boolean): string {
  const slug =
    noteTitle
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^\w-]+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40) || 'image'
  const base = `${slug}-${versionStamp(d)}`
  let name = `${base}.${ext}`
  for (let n = 2; taken(name); n++) name = `${base}-${n}.${ext}`
  return name
}

export const IMAGE_EXTS: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/svg+xml': 'svg'
}
