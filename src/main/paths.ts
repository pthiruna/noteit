import { app } from 'electron'
import path from 'node:path'

export const dataDir = () => path.join(app.getPath('documents'), 'noteit')
export const notesDir = () => path.join(dataDir(), 'notes')
export const todosFile = () => path.join(dataDir(), 'todos.json')
export const contactsFile = () => path.join(dataDir(), 'contacts.json')
export const projectsFile = () => path.join(dataDir(), 'projects.json')
export const applicationsFile = () => path.join(dataDir(), 'applications.json')
export const domainsFile = () => path.join(dataDir(), 'domains.json')
export const issuesFile = () => path.join(dataDir(), 'issues.json')
export const tagsFile = () => path.join(dataDir(), 'tags.json')
export const historyDir = () => path.join(dataDir(), '.history')
export const attachmentsDir = () => path.join(notesDir(), 'attachments')
