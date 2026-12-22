import fsp from 'node:fs/promises'
import path from 'node:path'

/**
 * Read a JSON file. A missing file gives `fallback()`; an unreadable one is kept as
 * <file>.corrupt-<time> (never silently overwritten) and also gives `fallback()`.
 */
export async function loadJson<T>(file: string, fallback: () => T): Promise<{ data: T; created: boolean }> {
  try {
    return { data: JSON.parse(await fsp.readFile(file, 'utf8')) as T, created: false }
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
      await fsp.copyFile(file, `${file}.corrupt-${Date.now()}`).catch(() => {})
    }
    return { data: fallback(), created: true }
  }
}

const queues = new Map<string, Promise<void>>()

/** Atomic write (temp file + rename), serialised per file so saves never interleave. */
export function saveJson(file: string, data: unknown): Promise<void> {
  const next = (queues.get(file) ?? Promise.resolve()).then(async () => {
    await fsp.mkdir(path.dirname(file), { recursive: true })
    const tmp = `${file}.tmp`
    await fsp.writeFile(tmp, JSON.stringify(data, null, 2), 'utf8')
    await fsp.rename(tmp, file)
  })
  queues.set(file, next.catch(() => {}))
  return next
}
