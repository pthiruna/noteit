import { app, shell } from 'electron'
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { notesDir } from './paths'
import { resolveInside } from './safe-path'

const BUNDLES = [
  { id: 'com.microsoft.VSCode', app: 'Visual Studio Code.app' },
  { id: 'com.microsoft.VSCodeInsiders', app: 'Visual Studio Code - Insiders.app' }
]

/** Which VS Code is installed (stable preferred), or null */
function findVSCode(): string | null {
  const dirs = ['/Applications', path.join(os.homedir(), 'Applications')]
  for (const b of BUNDLES) if (dirs.some((d) => fs.existsSync(path.join(d, b.app)))) return b.id
  // Installed somewhere else: it still registers the vscode:// URL scheme
  if (app.getApplicationNameForProtocol('vscode://')) return BUNDLES[0].id
  if (app.getApplicationNameForProtocol('vscode-insiders://')) return BUNDLES[1].id
  return null
}

export function vscodeStatus(): { installed: boolean; folder: string } {
  return { installed: findVSCode() !== null, folder: notesDir() }
}

export type OpenResult = { ok: true } | { ok: false; reason: 'not-installed' | 'failed'; message?: string }

/** Open the notes folder in VS Code, optionally with one note in front. No shell: arguments are passed as-is. */
export function openInVSCode(noteId?: string): Promise<OpenResult> {
  const bundle = findVSCode()
  if (!bundle) return Promise.resolve({ ok: false, reason: 'not-installed' })
  const args = ['-b', bundle, notesDir()]
  if (noteId) args.push(resolveInside(notesDir(), noteId))
  return new Promise((resolve) => {
    execFile('open', args, (err) => resolve(err ? { ok: false, reason: 'failed', message: err.message } : { ok: true }))
  })
}

export function revealNotesFolder(): void {
  void shell.openPath(notesDir())
}
