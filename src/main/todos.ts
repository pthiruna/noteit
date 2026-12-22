import { defaultTodoData, FOLLOWUP_ID, INBOX_ID } from '../shared/todos'
import type { TodoData } from '../shared/types'
import { loadJson, saveJson } from './jsonStore'
import { todosFile } from './paths'

export async function loadTodos(): Promise<TodoData> {
  const { data, created } = await loadJson<TodoData>(todosFile(), defaultTodoData)
  if (!data.categories.some((c) => c.id === INBOX_ID)) data.categories.unshift({ id: INBOX_ID, name: 'Inbox' })
  // Followup became a default list later: add it once to existing data
  if (!data.seeded?.includes(FOLLOWUP_ID)) {
    if (!data.categories.some((c) => c.id === FOLLOWUP_ID || (!c.parentId && c.name.toLowerCase().replace(/[\s-]/g, '') === 'followup'))) {
      const at = data.categories.findIndex((c) => c.id === INBOX_ID) + 1
      data.categories.splice(at, 0, { id: FOLLOWUP_ID, name: 'Followup' })
    }
    data.seeded = [...(data.seeded ?? []), FOLLOWUP_ID]
    await saveTodos(data)
  } else if (created) await saveTodos(data)
  return data
}

export function saveTodos(data: TodoData): Promise<void> {
  return saveJson(todosFile(), data)
}
