/**
 * A small, safe calculator (no eval). Supports + - * / ^ (power), parentheses, unary minus,
 * postfix % (50% = 0.5; "200 + 10%" = 220), "x" or "×" for multiply, "÷" for divide,
 * thousands separators written as 1_000 or 1 000, constants pi/e, `ans` (the previous result),
 * and functions sqrt abs round floor ceil min max log ln sin cos tan.
 */

export type CalcResult = { ok: true; value: number } | { ok: false; error: string }

type Tok = { t: 'num'; v: number } | { t: 'op'; v: string } | { t: 'id'; v: string } | { t: '('; v: '(' } | { t: ')'; v: ')' } | { t: ','; v: ',' }

const FUNCS: Record<string, (...a: number[]) => number> = {
  sqrt: Math.sqrt,
  abs: Math.abs,
  round: (x, d = 0) => Math.round(x * 10 ** d) / 10 ** d,
  floor: Math.floor,
  ceil: Math.ceil,
  min: Math.min,
  max: Math.max,
  log: Math.log10,
  ln: Math.log,
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan
}
const CONSTS: Record<string, number> = { pi: Math.PI, π: Math.PI, e: Math.E }

function tokenize(src: string): Tok[] {
  const s = src.replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-')
  const out: Tok[] = []
  let i = 0
  while (i < s.length) {
    const c = s[i]
    if (c === ' ' || c === '\t') {
      i++
      continue
    }
    if (/[0-9.]/.test(c)) {
      // Digits with optional _ or single-space thousands groups: 1_000, 1 000 000
      let j = i
      let raw = ''
      while (j < s.length && (/[0-9._]/.test(s[j]) || (s[j] === ' ' && /\d/.test(s[j - 1] ?? '') && /^\d{3}(?!\d)/.test(s.slice(j + 1))))) {
        if (s[j] !== '_' && s[j] !== ' ') raw += s[j]
        j++
      }
      if (/[eE]/.test(s[j] ?? '') && /^[eE][+-]?\d/.test(s.slice(j))) {
        const m = /^[eE][+-]?\d+/.exec(s.slice(j))!
        raw += m[0]
        j += m[0].length
      }
      if (!/^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(raw)) throw new Error(`Bad number “${raw}”`)
      out.push({ t: 'num', v: parseFloat(raw) })
      i = j
      continue
    }
    // "x" right after a number or ")" means multiply: 3x4, (2)x5
    const prev = out[out.length - 1]
    if ((c === 'x' || c === 'X') && prev && (prev.t === 'num' || prev.t === ')')) {
      out.push({ t: 'op', v: '*' })
      i++
      continue
    }
    if (/[a-zπ]/i.test(c)) {
      let j = i
      while (j < s.length && /[a-zπ0-9]/i.test(s[j])) j++
      const word = s.slice(i, j).toLowerCase()
      out.push({ t: 'id', v: word })
      i = j
      continue
    }
    if ('+-*/^%'.includes(c)) {
      out.push({ t: 'op', v: c === '*' && s[i + 1] === '*' ? '^' : c })
      i += c === '*' && s[i + 1] === '*' ? 2 : 1
      continue
    }
    if (c === '(' || c === ')' || c === ',') {
      out.push({ t: c, v: c } as Tok)
      i++
      continue
    }
    throw new Error(`Unexpected “${c}”`)
  }
  return out
}

/** Recursive-descent parser: expr → term (+|- term)*, term → power ((*|/) power)*, power → unary (^ power)?, unary → -unary | postfix */
export function evaluate(src: string, ans = 0): CalcResult {
  try {
    const toks = tokenize(src)
    if (!toks.length) return { ok: false, error: 'Empty' }
    let pos = 0
    const peek = () => toks[pos]
    const take = () => toks[pos++]
    const expect = (t: Tok['t']) => {
      if (peek()?.t !== t) throw new Error(t === ')' ? 'Missing “)”' : `Expected ${t}`)
      return take()
    }

    const expr = (): number => {
      let v = term()
      while (peek()?.t === 'op' && (peek().v === '+' || peek().v === '-')) {
        const op = take().v
        // "200 + 10%" adds 10% of 200
        const start = pos
        let r = term()
        if (toks[pos - 1]?.t === 'op' && toks[pos - 1].v === '%' && pos - 1 > start && isPercentOf(start)) r = (v * r) / 1
        v = op === '+' ? v + r : v - r
      }
      return v
    }
    // A trailing % right after a plain number/paren in a +/- term: treat as "percent of the left side"
    const isPercentOf = (start: number) => {
      for (let k = start; k < pos - 1; k++) if (toks[k].t === 'op' && toks[k].v !== '-') return false
      return true
    }
    const term = (): number => {
      let v = power()
      for (;;) {
        const p = peek()
        if (p?.t === 'op' && (p.v === '*' || p.v === '/')) {
          take()
          const r = power()
          if (p.v === '/' && r === 0) throw new Error('Division by zero')
          v = p.v === '*' ? v * r : v / r
        } else if (p && (p.t === 'num' || p.t === '(' || p.t === 'id')) {
          // Implicit multiplication: 2(3+4), 2pi
          v *= power()
        } else return v
      }
    }
    const power = (): number => {
      const base = unary()
      if (peek()?.t === 'op' && peek().v === '^') {
        take()
        return base ** power()
      }
      return base
    }
    const unary = (): number => {
      if (peek()?.t === 'op' && (peek().v === '-' || peek().v === '+')) {
        const op = take().v
        const v = unary()
        return op === '-' ? -v : v
      }
      return postfix()
    }
    const postfix = (): number => {
      let v = primary()
      while (peek()?.t === 'op' && peek().v === '%') {
        take()
        v = v / 100
      }
      return v
    }
    const primary = (): number => {
      const tk = take()
      if (!tk) throw new Error('Incomplete expression')
      if (tk.t === 'num') return tk.v
      if (tk.t === '(') {
        const v = expr()
        expect(')')
        return v
      }
      if (tk.t === 'id') {
        if (tk.v === 'ans') return ans
        if (tk.v in CONSTS) return CONSTS[tk.v]
        const fn = FUNCS[tk.v]
        if (!fn) throw new Error(`Unknown “${tk.v}”`)
        expect('(')
        const args = [expr()]
        while (peek()?.t === ',') {
          take()
          args.push(expr())
        }
        expect(')')
        return fn(...args)
      }
      throw new Error(`Unexpected “${tk.v}”`)
    }

    const value = expr()
    if (pos < toks.length) throw new Error(`Unexpected “${toks[pos].v}”`)
    if (!Number.isFinite(value)) return { ok: false, error: 'Not a finite number' }
    return { ok: true, value: tidy(value) }
  } catch (err) {
    return { ok: false, error: (err as Error).message }
  }
}

/** Round away floating-point noise (0.1 + 0.2 → 0.3) */
export function tidy(v: number): number {
  return Number.isInteger(v) ? v : parseFloat(v.toPrecision(12))
}

/** An expression that starts with an operator continues from the previous answer: "*2" → "ans*2" */
export function withAns(src: string): string {
  return /^\s*[*/^%+]/.test(src) || /^\s*-\s/.test(src) ? `ans ${src}` : src
}

/** Display with thousands separators, up to 10 decimals */
export function formatNumber(v: number): string {
  if (Math.abs(v) >= 1e15 || (Math.abs(v) < 1e-6 && v !== 0)) return v.toExponential(6).replace(/\.?0+e/, 'e')
  return v.toLocaleString('en-US', { maximumFractionDigits: 10 })
}
