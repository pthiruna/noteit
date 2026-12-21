import { describe, expect, it } from 'vitest'
import { descendantIds, filterTodos, sortTodos, categoryPath } from '../src/shared/todos'
import type { Todo, TodoData } from '../src/shared/types'

const t = (id: string, o: Partial<Todo> = {}): Todo => ({ id, title: id, categoryId: 'inbox', priority: 0, createdAt: 0, ...o })

describe('sortTodos', () => {
  const todos = [
    t('a', { createdAt: 1, priority: 2, due: '2026-12-25' }),
    t('b', { createdAt: 3, priority: 4 }),
    t('c', { createdAt: 2, priority: 0, due: '2026-12-21' })
  ]
  it('sorts by priority, highest first when descending', () => {
    expect(sortTodos(todos, { key: 'priority', dir: 'desc' }).map((x) => x.id)).toEqual(['b', 'a', 'c'])
  })
  it('sorts by due date and keeps undated tasks last in both directions', () => {
    expect(sortTodos(todos, { key: 'due', dir: 'asc' }).map((x) => x.id)).toEqual(['c', 'a', 'b'])
    expect(sortTodos(todos, { key: 'due', dir: 'desc' }).map((x) => x.id)).toEqual(['a', 'c', 'b'])
  })
  it('sorts by creation date', () => {
    expect(sortTodos(todos, { key: 'created', dir: 'desc' }).map((x) => x.id)).toEqual(['b', 'c', 'a'])
    expect(sortTodos(todos, { key: 'created', dir: 'asc' }).map((x) => x.id)).toEqual(['a', 'c', 'b'])
  })
  it('sorts by title case-insensitively', () => {
    const list = [t('x', { title: 'banana' }), t('y', { title: 'Apple' })]
    expect(sortTodos(list, { key: 'title', dir: 'asc' }).map((x) => x.id)).toEqual(['y', 'x'])
  })
})

describe('filterTodos', () => {
  const data: TodoData = {
    version: 1,
    categories: [
      { id: 'inbox', name: 'Inbox' },
      { id: 'work', name: 'Work' },
      { id: 'proj', name: 'Project X', parentId: 'work' }
    ],
    todos: [
      t('overdue', { due: '2026-12-19' }),
      t('today', { due: '2026-12-20', categoryId: 'work' }),
      t('later', { due: '2026-12-30', categoryId: 'proj' }),
      t('nodate', { title: 'Buy milk' }),
      t('done', { due: '2026-12-20', completedAt: 5 })
    ]
  }
  const ids = (view: Parameters<typeof filterTodos>[1], showCompleted = false, text?: string) =>
    filterTodos(data, view, { today: '2026-12-20', showCompleted, text }).map((x) => x.id)

  it('smart views', () => {
    expect(ids('all')).toEqual(['overdue', 'today', 'later', 'nodate'])
    expect(ids('today')).toEqual(['overdue', 'today'])
    expect(ids('upcoming')).toEqual(['later'])
    expect(ids('overdue')).toEqual(['overdue'])
    expect(ids('completed')).toEqual(['done'])
    expect(ids('today', true)).toEqual(['overdue', 'today', 'done'])
  })
  it('category views include sub-categories', () => {
    expect(ids('cat:work')).toEqual(['today', 'later'])
    expect(ids('cat:proj')).toEqual(['later'])
  })
  it('text filter', () => {
    expect(ids('all', false, 'milk')).toEqual(['nodate'])
  })
  it('category helpers', () => {
    expect([...descendantIds(data.categories, 'work')].sort()).toEqual(['proj', 'work'])
    expect(categoryPath(data.categories, 'proj')).toBe('Work › Project X')
  })
})

import { moveCategory } from '../src/shared/todos'

describe('moveCategory', () => {
  const cats = [
    { id: 'inbox', name: 'Inbox' },
    { id: 'a', name: 'A' },
    { id: 'b', name: 'B' },
    { id: 'a1', name: 'A1', parentId: 'a' }
  ]
  const shape = (c: typeof cats | null) => c && c.map((x) => `${x.id}:${x.parentId ?? '-'}`).join(' ')
  it('reparents into another folder', () => {
    expect(shape(moveCategory(cats, 'b', { parentId: 'a1' }))).toBe('inbox:- a:- a1:a b:a1')
  })
  it('moves to top level and reorders siblings', () => {
    expect(shape(moveCategory(cats, 'a1', { beforeId: 'a' }))).toBe('inbox:- a1:- a:- b:-')
    expect(shape(moveCategory(cats, 'a', { afterId: 'b' }))).toBe('inbox:- b:- a:- a1:a')
  })
  it('refuses cycles, the inbox and unknown ids', () => {
    expect(moveCategory(cats, 'a', { parentId: 'a1' })).toBeNull()
    expect(moveCategory(cats, 'a', { parentId: 'a' })).toBeNull()
    expect(moveCategory(cats, 'inbox', { parentId: 'a' })).toBeNull()
    expect(moveCategory(cats, 'zzz', {})).toBeNull()
  })
})
