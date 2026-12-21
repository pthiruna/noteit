import { app } from 'electron'
import path from 'node:path'

export const dataDir = () => path.join(app.getPath('documents'), 'noteit')
export const notesDir = () => path.join(dataDir(), 'notes')
export const todosFile = () => path.join(dataDir(), 'todos.json')
export const historyDir = () => path.join(dataDir(), '.history')
export const attachmentsDir = () => path.join(notesDir(), 'attachments')
