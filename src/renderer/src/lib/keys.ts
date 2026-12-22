export interface Binding {
  code: string
  mod?: boolean
  shift?: boolean
  alt?: boolean
  ctrl?: boolean
}

/** Parse "mod+shift+KeyF" style strings. The last segment is a KeyboardEvent.code. */
export function bind(spec: string): Binding {
  const parts = spec.split('+')
  const code = parts.pop()!
  return {
    code,
    mod: parts.includes('mod'),
    shift: parts.includes('shift'),
    alt: parts.includes('alt'),
    ctrl: parts.includes('ctrl')
  }
}

export function matches(e: KeyboardEvent, b: Binding): boolean {
  return (
    e.code === b.code &&
    e.metaKey === !!b.mod &&
    e.shiftKey === !!b.shift &&
    e.altKey === !!b.alt &&
    e.ctrlKey === !!b.ctrl
  )
}

const KEY_LABELS: Record<string, string> = {
  BracketLeft: '[',
  BracketRight: ']',
  Slash: '/',
  Backspace: '⌫',
  Enter: '↩',
  Tab: 'Tab',
  Escape: 'Esc',
  Space: 'Space',
  Comma: ',',
  Equal: '=',
  Period: '.',
  Backslash: '\\'
}

export function keyLabel(code: string): string {
  if (code.startsWith('Key')) return code.slice(3)
  if (code.startsWith('Digit')) return code.slice(5)
  return KEY_LABELS[code] ?? code
}

/** Split into individual key caps, e.g. ["⌘", "⇧", "F"]. */
export function bindingKeys(b: Binding): string[] {
  const keys: string[] = []
  if (b.ctrl) keys.push('⌃')
  if (b.alt) keys.push('⌥')
  if (b.shift) keys.push('⇧')
  if (b.mod) keys.push('⌘')
  keys.push(keyLabel(b.code))
  return keys
}

/** True when the event target is somewhere the user types text. */
export function isTypingTarget(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false
  return el.isContentEditable || el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT'
}
