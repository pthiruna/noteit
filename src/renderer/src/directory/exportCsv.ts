import { exportCsv } from '@shared/csvImport'
import { localDate } from '@shared/todos'
import type { Project } from '@shared/types'
import { toast } from '../store/app'

/** Export projects' plans as CSV (the import format), asking where to save */
export async function exportProjectsCsv(projects: Project[], label: string): Promise<void> {
  const { csv, projects: n, tasks, skipped } = exportCsv(projects)
  if (!n) {
    toast(projects.length ? `Nothing to export: ${projects.length === 1 ? 'this project has' : 'these projects have'} no plan yet` : 'No projects to export')
    return
  }
  const name = `${label.replace(/[^\w .-]+/g, ' ').trim() || 'projects'} plan ${localDate()}.csv`
  try {
    const res = await window.api.saveTextFile(name, csv)
    if (!res.saved || !res.path) return
    const file = res.path
    const extra = skipped.length ? ` · ${skipped.length} without a plan left out` : ''
    toast(`Exported ${n} project${n === 1 ? '' : 's'}, ${tasks} task${tasks === 1 ? '' : 's'}${extra}`, { label: 'Show in Finder', run: () => window.api.revealFile(file) })
  } catch (err) {
    toast(`Could not export: ${(err as Error).message}`)
  }
}
