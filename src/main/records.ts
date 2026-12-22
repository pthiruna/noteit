import fs from 'node:fs'
import type { AnyRecord, RecordFile, RecordKind } from '../shared/types'
import { loadJson, saveJson } from './jsonStore'
import { applicationsFile, contactsFile, dataDir, domainsFile, issuesFile, projectsFile, tagsFile } from './paths'
import path from 'node:path'

const FILES: Record<RecordKind, () => string> = {
  contacts: contactsFile,
  projects: projectsFile,
  applications: applicationsFile,
  domains: domainsFile,
  issues: issuesFile,
  tags: tagsFile
}

function fileFor(kind: RecordKind): string {
  if (!Object.prototype.hasOwnProperty.call(FILES, kind)) throw new Error(`Unknown record kind: ${kind}`)
  return FILES[kind]()
}

/** Domains used to be called initiatives: move the old file once */
function migrateDomainsFile(): void {
  const old = path.join(dataDir(), 'initiatives.json')
  if (!fs.existsSync(domainsFile()) && fs.existsSync(old)) {
    try {
      fs.renameSync(old, domainsFile())
    } catch (err) {
      console.error('Could not migrate initiatives.json', err)
    }
  }
}

export async function loadRecords(kind: RecordKind): Promise<RecordFile<AnyRecord>> {
  if (kind === 'domains') migrateDomainsFile()
  const { data } = await loadJson<RecordFile<AnyRecord>>(fileFor(kind), () => ({ version: 1, items: [] }))
  if (!Array.isArray(data.items)) data.items = []
  if (kind === 'projects') {
    // Projects used to point at an "initiative"; that grouping is now a domain
    for (const p of data.items as (AnyRecord & { initiativeId?: string; domainId?: string })[]) {
      if (p.initiativeId && !p.domainId) p.domainId = p.initiativeId
      delete p.initiativeId
    }
  }
  return data
}

export function saveRecords(kind: RecordKind, data: RecordFile<AnyRecord>): Promise<void> {
  if (!data || !Array.isArray(data.items)) throw new Error('Invalid records data')
  return saveJson(fileFor(kind), { version: 1, items: data.items })
}
