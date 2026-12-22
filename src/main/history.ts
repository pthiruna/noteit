import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import { parseStamp, pruneVersions, STAMP_RE, versionStamp } from '../shared/history'
import type { NoteVersion } from '../shared/types'
import { historyDir } from './paths'
import { resolveInside } from './safe-path'

const THROTTLE_MS = 5 * 60_000

/**
 * Folder holding the snapshots of one note: .history/<note id>/ (e.g. .history/Work/Plan.md/).
 * Keeping ".md" in the folder name means a note "Work.md" and a folder "Work" never share a history folder.
 */
function dirFor(id: string): string {
  // resolveInside validates the id (a relative *.md path)
  return resolveInside(historyDir(), id)
}

/** Earlier versions kept history in .history/<stem>/ for top-level notes: move it once */
function migrateLegacy(id: string): void {
  if (id.includes('/')) return
  const legacy = path.join(historyDir(), id.replace(/\.md$/, ''))
  const dir = dirFor(id)
  try {
    if (!fs.existsSync(dir) && fs.existsSync(legacy) && fs.statSync(legacy).isDirectory()) {
      const files = fs.readdirSync(legacy)
      // Only a folder of snapshots (no sub-folders, which would belong to a notes folder of the same name)
      if (files.every((f) => STAMP_RE.test(f.replace(/\.md$/, '')))) fs.renameSync(legacy, dir)
    }
  } catch {
    /* best effort */
  }
}

async function stamps(dir: string): Promise<string[]> {
  try {
    return (await fsp.readdir(dir))
      .filter((f) => f.endsWith('.md') && STAMP_RE.test(f.slice(0, -3)))
      .map((f) => f.slice(0, -3))
      .sort()
  } catch {
    return []
  }
}

/** Per-note cache of the last snapshot so the throttle check doesn't hit the disk on every save */
const latest = new Map<string, { time: number; content: string }>()

async function latestFor(id: string): Promise<{ time: number; content: string } | null> {
  const cached = latest.get(id)
  if (cached) return cached
  migrateLegacy(id)
  const dir = dirFor(id)
  const list = await stamps(dir)
  const last = list[list.length - 1]
  if (!last) return null
  const entry = { time: parseStamp(last), content: await fsp.readFile(path.join(dir, `${last}.md`), 'utf8') }
  latest.set(id, entry)
  return entry
}

/**
 * Save a copy of a note. Skipped when nothing changed since the last copy, and (unless forced)
 * when the last copy is less than five minutes old.
 */
const queues = new Map<string, Promise<unknown>>()
/** Latest content skipped by the throttle, per note */
const pending = new Map<string, string>()

/** On quit: keep the edits made since each note's last snapshot. */
export function flushPendingSync(): void {
  for (const [id, content] of pending) {
    try {
      const dir = dirFor(id)
      fs.mkdirSync(dir, { recursive: true })
      let d = new Date()
      while (fs.existsSync(path.join(dir, `${versionStamp(d)}.md`))) d = new Date(d.getTime() + 1000)
      fs.writeFileSync(path.join(dir, `${versionStamp(d)}.md`), content, 'utf8')
    } catch (err) {
      console.error('flush history failed', err)
    }
  }
  pending.clear()
}

export function snapshot(id: string, content: string, opts: { force?: boolean } = {}): Promise<boolean> {
  // One snapshot at a time per note, so overlapping saves can't both pass the throttle check
  const run = (queues.get(id) ?? Promise.resolve()).then(() => takeSnapshot(id, content, opts))
  queues.set(id, run.catch(() => {}))
  return run
}

async function takeSnapshot(id: string, content: string, opts: { force?: boolean }): Promise<boolean> {
  try {
    if (!content.trim()) return false
    const prev = await latestFor(id)
    const now = Date.now()
    if (prev && prev.content === content) {
      pending.delete(id)
      return false
    }
    if (prev && !opts.force && now - prev.time < THROTTLE_MS) {
      pending.set(id, content) // written on quit if nothing newer gets snapshotted first
      return false
    }
    pending.delete(id)
    migrateLegacy(id)
    const dir = dirFor(id)
    await fsp.mkdir(dir, { recursive: true })
    let d = new Date(now)
    // Two snapshots in the same second: bump to the next free second
    while (fs.existsSync(path.join(dir, `${versionStamp(d)}.md`))) d = new Date(d.getTime() + 1000)
    await fsp.writeFile(path.join(dir, `${versionStamp(d)}.md`), content, 'utf8')
    latest.set(id, { time: d.getTime(), content })
    await prune(dir, now)
    return true
  } catch (err) {
    console.error('snapshot failed', err)
    return false
  }
}

async function prune(dir: string, now: number): Promise<void> {
  const list = await stamps(dir)
  const keep = new Set(pruneVersions(list.map(parseStamp), now))
  await Promise.all(list.filter((s) => !keep.has(parseStamp(s))).map((s) => fsp.rm(path.join(dir, `${s}.md`), { force: true })))
}

export async function listVersions(id: string): Promise<NoteVersion[]> {
  migrateLegacy(id)
  const dir = dirFor(id)
  const list = await stamps(dir)
  const out = await Promise.all(
    list.map(async (stamp) => {
      const st = await fsp.stat(path.join(dir, `${stamp}.md`)).catch(() => null)
      return { stamp, time: parseStamp(stamp), size: st?.size ?? 0 }
    })
  )
  return out.reverse()
}

export async function readVersion(id: string, stamp: string): Promise<string> {
  if (!STAMP_RE.test(stamp)) throw new Error(`Invalid version: ${stamp}`)
  return fsp.readFile(path.join(dirFor(id), `${stamp}.md`), 'utf8')
}

export async function renameHistory(fromId: string, toId: string): Promise<void> {
  const from = dirFor(fromId)
  const to = dirFor(toId)
  latest.delete(fromId)
  latest.delete(toId)
  const p = pending.get(fromId)
  pending.delete(fromId)
  if (p !== undefined) pending.set(toId, p)
  migrateLegacy(fromId)
  if (!fs.existsSync(from) || from === to) return
  try {
    await fsp.mkdir(path.dirname(to), { recursive: true })
    if (fs.existsSync(to)) {
      // Merge into an existing folder (e.g. a case-only rename on a case-sensitive disk)
      for (const f of await fsp.readdir(from)) await fsp.rename(path.join(from, f), path.join(to, f))
      await fsp.rm(from, { recursive: true, force: true })
    } else await fsp.rename(from, to)
  } catch (err) {
    console.error('rename history failed', err)
  }
}

/** A notes folder was renamed or moved: move its notes' histories along with it. */
export async function renameHistoryFolder(fromRel: string, toRel: string): Promise<void> {
  for (const map of [latest, pending] as Map<string, unknown>[]) {
    for (const key of [...map.keys()]) if (key.startsWith(`${fromRel}/`)) map.delete(key)
  }
  const from = path.join(historyDir(), fromRel)
  const to = path.join(historyDir(), toRel)
  if (!fs.existsSync(from) || from === to) return
  try {
    await fsp.mkdir(path.dirname(to), { recursive: true })
    await fsp.rename(from, to)
  } catch (err) {
    console.error('rename history folder failed', err)
  }
}
