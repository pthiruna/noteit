import { FileText, TextSearch } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import type { SearchHit } from '@shared/types'
import { Picker, type PickerItem } from '../components/Picker'
import { Highlight, Kbd } from '../components/ui'
import { useApp } from '../store/app'
import { useNotes } from '../store/notes'

export function SearchPanel() {
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<SearchHit[]>([])
  const close = () => useApp.getState().setOverlay(null)

  useEffect(() => {
    const q = query.trim()
    if (!q) {
      setHits([])
      return
    }
    let cancelled = false
    const t = setTimeout(async () => {
      const res = await window.api.searchNotes(q)
      if (!cancelled) setHits(res)
    }, 90)
    return () => {
      cancelled = true
      clearTimeout(t)
    }
  }, [query])

  const items: PickerItem[] = useMemo(() => {
    const out: PickerItem[] = []
    for (const hit of hits) {
      const group = `${hit.id.replace(/\.md$/, '')}${hit.totalMatches ? ` · ${hit.totalMatches} match${hit.totalMatches === 1 ? '' : 'es'}` : ''}`
      if (hit.matches.length === 0 || hit.titleRanges.length > 0) {
        out.push({
          id: `${hit.id}\n1`,
          group,
          icon: <FileText size={15} />,
          label: <Highlight text={hit.title} ranges={hit.titleRanges} />,
          sub: hit.titleRanges.length ? 'Title match' : undefined
        })
      }
      for (const m of hit.matches) {
        out.push({
          id: `${hit.id}\n${m.line}`,
          group,
          icon: <TextSearch size={15} />,
          label: <span className="mono-snippet"><Highlight text={m.text.trim() ? m.text : ' '} ranges={m.ranges} /></span>,
          right: `L${m.line}`
        })
      }
    }
    return out
  }, [hits])

  return (
    <Picker
      className="wide"
      placeholder="Search titles and contents of all notes…"
      query={query}
      onQuery={setQuery}
      items={items}
      onClose={close}
      emptyText={query.trim() ? 'No matches' : 'Type to search across every note'}
      footer={
        <>
          <span><Kbd keys={['↑', '↓']} /> navigate</span>
          <span><Kbd keys={['↩']} /> open at line</span>
          <span><Kbd keys={['Esc']} /> close</span>
        </>
      }
      onSelect={(item) => {
        const [id, line] = item.id.split('\n')
        close()
        const firstTerm = query.trim().split(/\s+/)[0]
        useNotes.getState().open(id, { jump: { line: Number(line), term: firstTerm } })
      }}
    />
  )
}
