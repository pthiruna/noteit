import DOMPurify from 'dompurify'
import hljs from 'highlight.js/lib/common'
import MarkdownIt, { type StateCore, type StateInline } from 'markdown-it'
import taskLists from 'markdown-it-task-lists'
import { parseWikiLink, type WikiLink } from '@shared/links'
import { resolveFromFolder } from '@shared/noteTree'

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export interface RenderEnv {
  /** Whether a [[link]] target names an existing note */
  noteExists?: (target: string) => boolean
  /** Folder of the note being rendered, for relative image paths ('' = top level) */
  baseDir?: string
}

/** Set while rendering so the sanitizer hook can resolve relative image paths */
let currentBaseDir = ''

const md = new MarkdownIt({
  html: true,
  linkify: true,
  typographer: true,
  highlight(code, lang) {
    if (lang && hljs.getLanguage(lang)) {
      try {
        return `<pre class="hljs"><code>${hljs.highlight(code, { language: lang, ignoreIllegals: true }).value}</code></pre>`
      } catch {
        /* fall through */
      }
    }
    return `<pre class="hljs"><code>${escapeHtml(code)}</code></pre>`
  }
}).use(taskLists, { enabled: false, label: true })

// Tag top-level blocks with their source line so the preview can follow the editor.
md.core.ruler.push('source_lines', (state: StateCore) => {
  for (const token of state.tokens) {
    if (token.map && token.level === 0 && token.nesting !== -1) token.attrSet('data-line', String(token.map[0] + 1))
  }
})

// [](url) — a link without a name shows the URL itself
md.core.ruler.push('empty_link_text', (state: StateCore) => {
  for (const block of state.tokens) {
    const kids = block.children
    if (!kids) continue
    for (let i = 0; i < kids.length - 1; i++) {
      if (kids[i].type === 'link_open' && kids[i + 1].type === 'link_close') {
        const href = String(kids[i].attrGet('href') ?? '')
        const text = new state.Token('text', '', 0)
        let shown = href
        try {
          shown = decodeURI(href)
        } catch {
          /* keep as written */
        }
        text.content = shown.replace(/^mailto:/i, '')
        kids.splice(i + 1, 0, text)
      }
    }
  }
})

// ```mermaid fences become placeholders; the preview draws them (see lib/mermaid.ts)
const defaultFence = md.renderer.rules.fence!
md.renderer.rules.fence = (tokens, idx, options, env, self) => {
  const t = tokens[idx]
  if (t.info.trim().toLowerCase() !== 'mermaid') return defaultFence(tokens, idx, options, env, self)
  const line = t.attrGet('data-line')
  // The diagram source stays as the block's text (the sanitizer strips attribute values containing "-->")
  return `<div class="mermaid-block"${line ? ` data-line="${line}"` : ''}><pre class="mermaid-source">${escapeHtml(t.content)}</pre></div>\n`
}

// [[Note title]], [[Note title|shown text]], [[Note title#Heading]]
md.inline.ruler.before('link', 'wikilink', (state: StateInline, silent: boolean) => {
  const { src, pos } = state
  if (src.charCodeAt(pos) !== 0x5b || src.charCodeAt(pos + 1) !== 0x5b) return false
  const end = src.indexOf(']]', pos + 2)
  if (end < 0) return false
  const inner = src.slice(pos + 2, end)
  if (!inner.trim() || /[[\]\n]/.test(inner)) return false
  if (!silent) {
    const token = state.push('wikilink', '', 0)
    token.meta = { ...parseWikiLink(inner) }
  }
  state.pos = end + 2
  return true
})

md.renderer.rules.wikilink = (tokens, idx, _opts, env) => {
  const { target, heading, alias } = tokens[idx].meta as unknown as WikiLink
  const noteExists = (env as RenderEnv | undefined)?.noteExists
  const exists = noteExists ? noteExists(target) : true
  const label = alias ?? (heading ? `${target} › ${heading}` : target)
  const title = exists ? `Open “${target}”` : `Create note “${target}”`
  return `<a href="#" class="wikilink${exists ? '' : ' missing'}" data-note="${escapeHtml(target)}"${
    heading ? ` data-heading="${escapeHtml(heading)}"` : ''
  } title="${escapeHtml(title)}">${escapeHtml(label)}</a>`
}

/** Relative image paths (attachments/x.png) are served from the notes folder by the noteit-file protocol. */
const isRelative = (src: string) => !!src && !/^[a-z][a-z0-9+.-]*:/i.test(src) && !src.startsWith('/') && !src.startsWith('#')

DOMPurify.addHook('afterSanitizeAttributes', (node) => {
  if (node.tagName === 'IMG') {
    const src = node.getAttribute('src') ?? ''
    if (isRelative(src)) {
      let path = src
      try {
        path = decodeURI(src)
      } catch {
        /* keep as written */
      }
      const rel = resolveFromFolder(currentBaseDir, path.replace(/[?#].*$/, ''))
      if (rel) node.setAttribute('src', `noteit-file://notes/${rel.split('/').map(encodeURIComponent).join('/')}`)
      else node.removeAttribute('src')
    }
    node.setAttribute('loading', 'lazy')
  }
})

export function renderMarkdown(source: string, env: RenderEnv = {}): string {
  currentBaseDir = env.baseDir ?? ''
  return DOMPurify.sanitize(md.render(source, { ...env }), { ADD_ATTR: ['data-line', 'target', 'data-note', 'data-heading'] })
}
