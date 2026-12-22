/** Draws ```mermaid blocks in rendered markdown. Mermaid is large, so it's loaded only when a diagram appears. */
type MermaidModule = typeof import('mermaid')
let loading: Promise<MermaidModule> | null = null
const cache = new Map<string, string>()
let counter = 0

const isDark = () => window.matchMedia('(prefers-color-scheme: dark)').matches

/** Render every not-yet-drawn diagram placeholder inside `root` */
export async function renderMermaid(root: HTMLElement | null): Promise<void> {
  if (!root) return
  const blocks = [...root.querySelectorAll<HTMLElement>('.mermaid-block:not([data-rendered])')]
  if (!blocks.length) return
  const dark = isDark()
  // The source is the placeholder's text until the diagram replaces it
  for (const el of blocks) if (el.dataset.src === undefined) el.dataset.src = el.querySelector('.mermaid-source')?.textContent ?? ''
  // Draw cached diagrams straight away (no flicker while typing elsewhere in the note)
  const todo = blocks.filter((el) => {
    const svg = cache.get(`${dark}:${el.dataset.src}`)
    if (svg) {
      el.innerHTML = svg
      el.dataset.rendered = '1'
    }
    return !svg
  })
  if (!todo.length) return
  const mermaid = (await (loading ??= import('mermaid'))).default
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    theme: dark ? 'dark' : 'default',
    fontFamily: 'Inter Variable, -apple-system, system-ui, sans-serif'
  })
  for (const el of todo) {
    if (!el.isConnected) continue
    const code = el.dataset.src ?? ''
    const id = `mmd-${++counter}`
    try {
      const { svg } = await mermaid.render(id, code)
      cache.set(`${dark}:${code}`, svg)
      if (cache.size > 200) cache.delete(cache.keys().next().value!)
      el.innerHTML = svg
    } catch (err) {
      const msg = (err as Error).message?.split('\n').slice(0, 3).join('\n') ?? 'Invalid diagram'
      el.innerHTML = ''
      const pre = document.createElement('pre')
      pre.className = 'mermaid-error'
      pre.textContent = `Mermaid: ${msg}`
      el.appendChild(pre)
      // A failed render can leave its scratch element behind
      document.getElementById(`d${id}`)?.remove()
    }
    el.dataset.rendered = '1'
  }
}
