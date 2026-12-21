import Fuse from 'fuse.js'
import { useMemo, useState } from 'react'
import { commands } from '../lib/commands'
import { bindingKeys } from '../lib/keys'
import { useApp } from '../store/app'
import { Picker } from './Picker'
import { Kbd } from './ui'

export function CommandPalette() {
  const [query, setQuery] = useState('')
  const close = () => useApp.getState().setOverlay(null)

  const available = useMemo(() => commands.filter((c) => c.when?.() ?? true), [])
  const fuse = useMemo(() => new Fuse(available, { keys: ['title', 'group'], threshold: 0.4 }), [available])
  const results = query.trim() ? fuse.search(query).map((r) => r.item) : available

  return (
    <Picker
      placeholder="Type a command…"
      query={query}
      onQuery={setQuery}
      onClose={close}
      items={results.map((c) => ({
        id: c.id,
        label: c.title,
        group: query.trim() ? undefined : c.group,
        right: c.binding ? <Kbd keys={bindingKeys(c.binding)} /> : c.hint ? <Kbd keys={c.hint} /> : undefined
      }))}
      onSelect={(item) => {
        close()
        // Let the palette unmount before running so focus lands in the right place
        requestAnimationFrame(() => commands.find((c) => c.id === item.id)?.run())
      }}
    />
  )
}
