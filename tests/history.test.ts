import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { resolveAsset } from '../src/main/attachments'
import { attachmentName, parseStamp, pruneVersions, versionStamp } from '../src/shared/history'

const HOUR = 3600_000
const DAY = 24 * HOUR

describe('version stamps', () => {
  it('round-trips local time', () => {
    const d = new Date(2026, 11, 20, 14, 5, 1)
    expect(versionStamp(d)).toBe('20261220-140501')
    expect(parseStamp('20261220-140501')).toBe(d.getTime())
    expect(parseStamp('bad')).toBeNaN()
  })
})

describe('pruneVersions', () => {
  const now = new Date(2026, 11, 20, 12).getTime()
  it('keeps everything from the last day', () => {
    const times = [1, 2, 3, 20].map((h) => now - h * HOUR)
    expect(pruneVersions(times, now)).toHaveLength(4)
  })
  it('keeps one per day for a month, then one per week', () => {
    const times: number[] = []
    for (let d = 1; d < 90; d++) for (const h of [1, 5, 9]) times.push(now - d * DAY - h * HOUR)
    const kept = pruneVersions(times, now)
    const daily = kept.filter((t) => now - t < 30 * DAY)
    const weekly = kept.filter((t) => now - t >= 30 * DAY)
    expect(daily.length).toBeLessThanOrEqual(30)
    expect(daily.length).toBeGreaterThanOrEqual(28)
    expect(weekly.length).toBeLessThanOrEqual(10)
    // newest of each bucket survives
    expect(kept).toContain(now - 1 * DAY - 1 * HOUR)
  })
  it('caps the total', () => {
    const times = Array.from({ length: 500 }, (_, i) => now - i * 60_000)
    expect(pruneVersions(times, now)).toHaveLength(200)
  })
})

describe('attachments', () => {
  it('builds safe, unique names', () => {
    const d = new Date(2026, 11, 20, 14, 5, 1)
    expect(attachmentName('My Note: Ideas!', 'png', d, () => false)).toBe('my-note-ideas-20261220-140501.png')
    const taken = new Set(['x-20261220-140501.png', 'x-20261220-140501-2.png'])
    expect(attachmentName('x', 'png', d, (n) => taken.has(n))).toBe('x-20261220-140501-3.png')
    expect(attachmentName('日本', 'jpg', d, () => false)).toMatch(/-20261220-140501\.jpg$/)
  })
  it('refuses paths outside the notes folder', () => {
    const root = '/tmp/notes'
    expect(resolveAsset(root, 'attachments/a.png')).toBe(path.join(root, 'attachments/a.png'))
    expect(resolveAsset(root, '../todos.json')).toBeNull()
    expect(resolveAsset(root, 'attachments/../../x')).toBeNull()
    expect(resolveAsset(root, '/etc/passwd')).toBeNull()
    expect(resolveAsset(root, '')).toBeNull()
  })
})
