import fsp from 'node:fs/promises'
import path from 'node:path'
import { defaultTodoData, INBOX_ID } from '../shared/todos'
import type { TodoData } from '../shared/types'
import { todosFile } from './paths'

export async function loadTodos(): Promise<TodoData> {
  try {
    const data = JSON.parse(await fsp.readFile(todosFile(), 'utf8')) as TodoData
    if (!data.categories.some((c) => c.id === INBOX_ID)) {
      data.categories.unshift({ id: INBOX_ID, name: 'Inbox' })
    }
    return data
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
      // Keep a copy of an unreadable file rather than silently overwriting it
      await fsp.copyFile(todosFile(), `${todosFile()}.corrupt-${Date.now()}`).catch(() => {})
    }
    const data = defaultTodoData()
    await saveTodos(data)
    return data
  }
}

let queue: Promise<void> = Promise.resolve()

/** Atomic write (temp file + rename), serialised so saves never interleave. */
export function saveTodos(data: TodoData): Promise<void> {
  queue = queue.then(async () => {
    const file = todosFile()
    await fsp.mkdir(path.dirname(file), { recursive: true })
    const tmp = `${file}.tmp`
    await fsp.writeFile(tmp, JSON.stringify(data, null, 2), 'utf8')
    await fsp.rename(tmp, file)
  })
  return queue
}
