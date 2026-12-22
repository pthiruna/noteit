import Fuse from 'fuse.js'
import { FilePlus, FileText } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Picker, type PickerItem } from '../components/Picker'
import { Highlight, Kbd } from '../components/ui'
import { relativeTime } from '../lib/dates'
import { useApp } from '../store/app'
import { useNotes } from '../store/notes'
import { openNoteInWindow } from './openWindow'

export function QuickOpen() {
  const notes = useNotes((s) => s.notes)
  const [query, setQuery] = useState('')
  const close = () => useApp.getState().setOverlay(null)
  const fuse = useMemo(
    () => new Fuse(notes, { keys: [{ name: 'title', weight: 3 }, { name: 'folder', weight: 1 }, { name: 'excerpt', weight: 1 }], threshold: 0.4, includeMatches: true, ignoreLocation: true }),
    [notes]
  )

  const items: PickerItem[] = useMemo(() => {
    const q = query.trim()
    const results = q ? fuse.search(q, { limit: 50 }) : notes.slice(0, 50).map((item) => ({ item, matches: [] as const }))
    const list: PickerItem[] = results.map(({ item, matches }) => {
      const titleMatch = matches?.find((m) => m.key === 'title')
      const ranges = (titleMatch?.indices ?? []).map(([s, e]) => [s, e + 1] as [number, number])
      return {
        id: item.id,
        icon: <FileText size={15} />,
        label: (
          <>
            <Highlight text={item.title} ranges={ranges} />
            {item.folder && <span className="picker-path">{item.folder}</span>}
          </>
        ),
        sub: item.excerpt,
        right: relativeTime(item.mtime)
      }
    })
    if (q && !notes.some((n) => n.title.toLowerCase() === q.toLowerCase())) {
      list.push({ id: `create:${q}`, icon: <FilePlus size={15} />, label: `Create note “${q}”`, right: <Kbd keys={['↩']} /> })
    }
    return list
  }, [query, fuse, notes])

  return (
    <Picker
      placeholder="Open a note by title…"
      query={query}
      onQuery={setQuery}
      items={items}
      onClose={close}
      emptyText="No notes match"
      footer={
        <>
          <span><Kbd keys={['↑', '↓']} /> navigate</span>
          <span><Kbd keys={['↩']} /> open</span>
          <span><Kbd keys={['⌘', '↩']} /> new window</span>
          <span><Kbd keys={['⌘', '⇧', 'F']} /> search contents</span>
        </>
      }
      onSelect={async (item, mods) => {
        close()
        const store = useNotes.getState()
        // ⌘↩: open in a new window instead
        if (mods?.meta && !item.id.startsWith('create:')) return void openNoteInWindow(item.id)
        if (item.id.startsWith('create:')) {
          const meta = await window.api.createNote(item.id.slice(7))
          await store.refresh()
          await store.open(meta.id)
          document.dispatchEvent(new CustomEvent('noteit:focus-editor', { detail: { insertAtEnd: true } }))
          return
        }
        await store.open(item.id)
        document.dispatchEvent(new CustomEvent('noteit:focus-editor'))
      }}
    />
  )
}
