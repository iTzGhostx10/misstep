import { parse, type MathNode } from 'mathjs'
import { evalNode, type Equation } from './core'

export type RuleId =
  | 'neg-distribution'
  | 'partial-distribution'
  | 'transpose-sign'
  | 'inverse-operation'
  | 'drop-negative'
  | 'divide-one-term'
  | 'square-of-sum'
  | 'combine-unlike'
  | 'fraction-add'
  | 'lcd-partial'
  | 'cancel-term'
  | 'sqrt-no-pm'
  | 'divide-by-variable'
  | 'extraneous'
  | 'inequality-flip'
  | 'slip'

export interface MalCandidate {
  rule: RuleId
  equation: Equation
  /** The local piece the misconception changed (expression-level rules). */
  before?: MathNode
  after?: MathNode
  /** For equation-level rules: what the correct move would have produced. */
  correct?: Equation
  /** For transpositions: the signed term that changed sides, and the side it left. */
  moved?: { term: MathNode; from: 'lhs' | 'rhs' }
}

const SAMPLE_POINTS = [0.37, 1.91, -2.3, 4.7, -0.83]

/** Numerical equivalence of two expressions in x. */
export function sameExpression(a: MathNode, b: MathNode): boolean {
  try {
    return SAMPLE_POINTS.every((x) => {
      const va = evalNode(a, x)
      const vb = evalNode(b, x)
      return Math.abs(va - vb) <= 1e-7 * Math.max(1, Math.abs(va), Math.abs(vb))
    })
  } catch {
    return false
  }
}

interface Term {
  sign: 1 | -1
  node: MathNode
}

type N = MathNode & {
  isOperatorNode?: boolean
  isParenthesisNode?: boolean
  isConstantNode?: boolean
  isSymbolNode?: boolean
  op?: string
  fn?: string
  args?: MathNode[]
  content?: MathNode
  value?: unknown
  name?: string
}

const asN = (n: MathNode) => n as N

function unwrap(n: MathNode): MathNode {
  let cur = asN(n)
  while (cur.isParenthesisNode && cur.content) cur = asN(cur.content)
  return cur
}

export function hasX(n: MathNode): boolean {
  let found = false
  n.traverse((m) => {
    if (asN(m).isSymbolNode && asN(m).name === 'x') found = true
  })
  return found
}

function isConst(n: MathNode): boolean {
  return !hasX(n)
}

function constValue(n: MathNode): number | null {
  if (!isConst(n)) return null
  try {
    return evalNode(n, 0)
  } catch {
    return null
  }
}

/** Flatten a sum into signed terms. Parenthesised sums are kept as single terms. */
export function terms(node: MathNode, sign: 1 | -1 = 1): Term[] {
  const n = asN(node)
  if (n.isOperatorNode && n.args?.length === 2 && (n.op === '+' || n.op === '-')) {
    const right = terms(n.args[1], n.op === '-' ? ((-sign) as 1 | -1) : sign)
    return [...terms(n.args[0], sign), ...right]
  }
  if (n.isOperatorNode && n.fn === 'unaryMinus' && n.args) {
    // A parenthesised argument stays a single term, carrying the flipped sign.
    return terms(n.args[0], (-sign) as 1 | -1)
  }
  if (n.isOperatorNode && n.fn === 'unaryPlus' && n.args) return terms(n.args[0], sign)
  return [{ sign, node }]
}

function wrap(s: string): string {
  return `(${s})`
}

/** Wrap a term only when its sign could leak into it (sums, unary signs). */
function termString(n: MathNode): string {
  const a = asN(n)
  if (a.isParenthesisNode || a.isSymbolNode || a.isConstantNode) return n.toString()
  if (a.isOperatorNode && (a.op === '+' || a.op === '-')) return wrap(n.toString())
  if (a.isOperatorNode && (a.op === '*' || a.op === '/' || a.op === '^')) {
    // A leading negative factor would read as a sign; keep those wrapped.
    const first = a.args?.[0] ? asN(a.args[0]) : null
    if (first?.isOperatorNode && first.fn === 'unaryMinus') return wrap(n.toString())
    return n.toString()
  }
  return wrap(n.toString())
}

export function termsToString(ts: Term[]): string {
  if (ts.length === 0) return '0'
  return ts.map((t, i) => `${t.sign < 0 ? '-' : i === 0 ? '' : '+'} ${termString(t.node)}`).join(' ')
}

function sumNode(ts: Term[]): MathNode {
  return tidy(parse(termsToString(ts)))
}

/** Remove redundant parentheses around single symbols/constants and products for nicer display. */
export function tidy(node: MathNode): MathNode {
  return node.transform((m) => {
    const n = asN(m)
    if (n.isParenthesisNode && n.content) {
      const c = asN(n.content)
      if (c.isSymbolNode || c.isConstantNode) return c
      if (c.isOperatorNode && (c.op === '*' || c.op === '/' || c.op === '^') && !isNegConst(c)) return tidy(c)
      if (c.isParenthesisNode) return tidy(c)
    }
    return m
  })
}

function isNegConst(n: N): boolean {
  return Boolean(n.isOperatorNode && n.fn === 'unaryMinus')
}

function eq(lhs: MathNode, rhs: MathNode): Equation {
  const l = tidy(lhs)
  const r = tidy(rhs)
  return { lhs: l, rhs: r, text: `${l.toString()} = ${r.toString()}` }
}

/** Split a product `k * E` (k numeric constant) into its parts. */
function constFactor(node: MathNode): { k: number; rest: MathNode } | null {
  const n = asN(unwrap(node))
  if (n.isOperatorNode && n.op === '*' && n.args?.length === 2) {
    const a = constValue(n.args[0])
    if (a !== null && hasX(n.args[1])) return { k: a, rest: n.args[1] }
    const b = constValue(n.args[1])
    if (b !== null && hasX(n.args[0])) return { k: b, rest: n.args[0] }
  }
  if (n.isOperatorNode && n.fn === 'unaryMinus' && n.args) {
    const inner = constFactor(n.args[0])
    if (inner) return { k: -inner.k, rest: inner.rest }
    if (hasX(n.args[0])) return { k: -1, rest: n.args[0] }
  }
  return null
}

/** `k * (a + b + ...)` or `(a + b ...)` → multiplier and inner terms. */
function distributable(t: Term): { m: number; inner: Term[] } | null {
  const n = asN(t.node)
  if (n.isParenthesisNode && n.content) {
    const inner = terms(n.content)
    if (inner.length >= 2) return { m: t.sign, inner }
  }
  if (n.isOperatorNode && n.op === '*' && n.args?.length === 2) {
    for (const [ci, pi] of [
      [0, 1],
      [1, 0],
    ]) {
      const k = constValue(n.args[ci])
      const p = asN(n.args[pi])
      if (k !== null && p.isParenthesisNode && p.content) {
        const inner = terms(p.content)
        if (inner.length >= 2) return { m: t.sign * k, inner }
      }
    }
  }
  return null
}

function scaleTerm(t: Term, factor: number): Term {
  const sign = (t.sign * Math.sign(factor || 1)) as 1 | -1
  const a = Math.abs(factor)
  return { sign, node: a === 1 ? t.node : parse(`${fmt(a)} * ${wrap(t.node.toString())}`) }
}

function fmt(v: number): string {
  return Number.isInteger(v) ? String(v) : String(+v.toFixed(10))
}

function signedString(t: Term): string {
  return `${t.sign < 0 ? '-' : ''}${termString(t.node)}`
}

type Side = 'lhs' | 'rhs'

function withSide(e: Equation, side: Side, node: MathNode): Equation {
  return side === 'lhs' ? eq(node, e.rhs) : eq(e.lhs, node)
}

// ---------------------------------------------------------------------------
// Expression-level rules applied to every term of every side.
// ---------------------------------------------------------------------------

function distributionRules(e: Equation): MalCandidate[] {
  const out: MalCandidate[] = []
  for (const side of ['lhs', 'rhs'] as Side[]) {
    const ts = terms(e[side])
    ts.forEach((t, i) => {
      const d = distributable(t)
      if (!d) return
      const [first, ...rest] = d.inner
      const replace = (rep: Term[]) => {
        const all = [...ts.slice(0, i), ...rep, ...ts.slice(i + 1)]
        return withSide(e, side, sumNode(all))
      }
      const before = parse(signedString(t))
      if (d.m < 0) {
        // Sign applied to the first term only.
        const rep = [scaleTerm(first, d.m), ...rest.map((r) => scaleTerm(r, Math.abs(d.m)))]
        out.push({ rule: 'neg-distribution', equation: replace(rep), before, after: sumNode(rep) })
      }
      if (Math.abs(d.m) !== 1) {
        // Multiplier applied to the first term only.
        const rep = [scaleTerm(first, d.m), ...rest]
        out.push({ rule: 'partial-distribution', equation: replace(rep), before, after: sumNode(rep) })
      }
    })
  }
  return out
}

function squareOfSum(e: Equation): MalCandidate[] {
  const out: MalCandidate[] = []
  for (const side of ['lhs', 'rhs'] as Side[]) {
    const root = e[side]
    const targets: MathNode[] = []
    root.traverse((m) => {
      const n = asN(m)
      if (n.isOperatorNode && n.op === '^' && n.args && constValue(n.args[1]) === 2) {
        const base = asN(n.args[0])
        if (base.isParenthesisNode && base.content && terms(base.content).length >= 2) targets.push(m)
      }
    })
    for (const target of targets) {
      const base = asN(asN(target).args![0]).content!
      const ts = terms(base)
      const variants: Term[][] = [
        ts.map((t) => ({ sign: t.sign, node: parse(`${wrap(t.node.toString())}^2`) })),
        ts.map((t) => ({ sign: 1 as const, node: parse(`${wrap(t.node.toString())}^2`) })),
      ]
      const seen = new Set<string>()
      for (const v of variants) {
        const after = sumNode(v)
        const key = after.toString()
        if (seen.has(key)) continue
        seen.add(key)
        const replaced = root.transform((m) => (m === target ? parse(wrap(after.toString())) : m))
        out.push({ rule: 'square-of-sum', equation: withSide(e, side, replaced), before: target, after })
      }
    }
  }
  return out
}

function linearCoeff(n: MathNode): number | null {
  const u = asN(unwrap(n))
  if (u.isSymbolNode && u.name === 'x') return 1
  const cf = constFactor(n)
  if (cf && asN(unwrap(cf.rest)).isSymbolNode) return cf.k
  return null
}

function combineUnlike(e: Equation): MalCandidate[] {
  const out: MalCandidate[] = []
  for (const side of ['lhs', 'rhs'] as Side[]) {
    const ts = terms(e[side])
    ts.forEach((tx, i) => {
      const k = linearCoeff(tx.node)
      if (k === null) return
      ts.forEach((tc, j) => {
        if (j === i) return
        const c = constValue(tc.node)
        if (c === null || c === 0) return
        const merged: Term = { sign: 1, node: parse(`${fmt(tx.sign * k + tc.sign * c)} * x`) }
        const rest = ts.filter((_, idx) => idx !== i && idx !== j)
        const all = [...rest.slice(0, Math.min(i, j)), merged, ...rest.slice(Math.min(i, j))]
        out.push({
          rule: 'combine-unlike',
          equation: withSide(e, side, sumNode(all)),
          before: sumNode([tx, tc]),
          after: tidy(merged.node),
        })
      })
    })
  }
  return out
}

function fractionAdd(e: Equation): MalCandidate[] {
  const out: MalCandidate[] = []
  for (const side of ['lhs', 'rhs'] as Side[]) {
    const ts = terms(e[side])
    for (let i = 0; i < ts.length; i++) {
      for (let j = i + 1; j < ts.length; j++) {
        const a = asN(unwrap(ts[i].node))
        const b = asN(unwrap(ts[j].node))
        if (!(a.isOperatorNode && a.op === '/' && b.isOperatorNode && b.op === '/')) continue
        if (ts[i].sign < 0 || ts[j].sign < 0) continue
        const after = parse(
          `(${a.args![0].toString()} + ${b.args![0].toString()}) / (${a.args![1].toString()} + ${b.args![1].toString()})`,
        )
        const rest = ts.filter((_, idx) => idx !== i && idx !== j)
        const all = [{ sign: 1 as const, node: after }, ...rest]
        out.push({ rule: 'fraction-add', equation: withSide(e, side, sumNode(all)), before: sumNode([ts[i], ts[j]]), after })
      }
    }
  }
  return out
}

function cancelTerm(e: Equation): MalCandidate[] {
  const out: MalCandidate[] = []
  for (const side of ['lhs', 'rhs'] as Side[]) {
    const ts = terms(e[side])
    ts.forEach((t, i) => {
      const n = asN(unwrap(t.node))
      if (!(n.isOperatorNode && n.op === '/' && n.args)) return
      const d = constValue(n.args[1])
      if (d === null || d === 0 || d === 1) return
      const num = terms(unwrap(n.args[0]))
      if (num.length < 2) return
      num.forEach((nt, k) => {
        const rep: Term[] = num.map((x, idx) =>
          idx === k ? { sign: x.sign, node: parse(`${wrap(x.node.toString())} / ${fmt(d)}`) } : x,
        )
        const signed = rep.map((r) => ({ sign: (r.sign * t.sign) as 1 | -1, node: r.node }))
        const all = [...ts.slice(0, i), ...signed, ...ts.slice(i + 1)]
        out.push({
          rule: 'cancel-term',
          equation: withSide(e, side, sumNode(all)),
          before: parse(signedString(t)),
          after: sumNode(signed),
        })
        void nt
      })
    })
  }
  return out
}

// ---------------------------------------------------------------------------
// Equation-level rules.
// ---------------------------------------------------------------------------

function transposeSign(e: Equation): MalCandidate[] {
  const out: MalCandidate[] = []
  const L = terms(e.lhs)
  const R = terms(e.rhs)
  const flip = (t: Term): Term => ({ sign: (-t.sign) as 1 | -1, node: t.node })
  if (L.length >= 2) {
    L.forEach((t, i) => {
      const left = L.filter((_, k) => k !== i)
      out.push({
        rule: 'transpose-sign',
        equation: eq(sumNode(left), sumNode([...R, t])),
        correct: eq(sumNode(left), sumNode([...R, flip(t)])),
        before: parse(signedString(t)),
        moved: { term: parse(signedString(t)), from: 'lhs' },
      })
    })
  }
  if (R.length >= 1 && (R.length >= 2 || hasX(e.rhs))) {
    R.forEach((t, i) => {
      const right = R.filter((_, k) => k !== i)
      out.push({
        rule: 'transpose-sign',
        equation: eq(sumNode([...L, t]), sumNode(right)),
        correct: eq(sumNode([...L, flip(t)]), sumNode(right)),
        before: parse(signedString(t)),
        moved: { term: parse(signedString(t)), from: 'rhs' },
      })
    })
  }
  return out
}

function inverseOperation(e: Equation): MalCandidate[] {
  const out: MalCandidate[] = []
  const pairs: [MathNode, MathNode][] = [
    [e.lhs, e.rhs],
    [e.rhs, e.lhs],
  ]
  for (const [withX, other] of pairs) {
    if (!hasX(withX) || hasX(other)) continue
    const n = asN(unwrap(withX))
    const o = other.toString()
    const cf = constFactor(withX)
    if (cf && cf.k !== 0 && cf.k !== 1) {
      const E = cf.rest
      const k = fmt(cf.k)
      if (cf.k === -1) {
        out.push({ rule: 'drop-negative', equation: eq(E, other), correct: eq(E, parse(`-(${o})`)) })
        continue
      }
      const correct = eq(E, parse(`(${o}) / ${wrap(k)}`))
      out.push({ rule: 'inverse-operation', equation: eq(E, parse(`(${o}) - ${wrap(k)}`)), correct })
      out.push({ rule: 'inverse-operation', equation: eq(E, parse(`${wrap(k)} / (${o})`)), correct })
      out.push({ rule: 'inverse-operation', equation: eq(E, parse(`(${o}) * ${wrap(k)}`)), correct })
      if (cf.k < 0) {
        out.push({ rule: 'drop-negative', equation: eq(E, parse(`(${o}) / ${wrap(fmt(-cf.k))}`)), correct })
      }
    }
    if (n.isOperatorNode && n.op === '/' && n.args && hasX(n.args[0]) && constValue(n.args[1]) !== null) {
      const E = n.args[0]
      const d = n.args[1].toString()
      const correct = eq(E, parse(`(${o}) * (${d})`))
      out.push({ rule: 'inverse-operation', equation: eq(E, parse(`(${o}) / (${d})`)), correct })
      out.push({ rule: 'inverse-operation', equation: eq(E, parse(`(${o}) - (${d})`)), correct })
    }
  }
  return out
}

function divideOneTerm(e: Equation): MalCandidate[] {
  const out: MalCandidate[] = []
  for (const side of ['lhs', 'rhs'] as Side[]) {
    const other: Side = side === 'lhs' ? 'rhs' : 'lhs'
    const ts = terms(e[side])
    if (ts.length < 2) continue
    ts.forEach((t, i) => {
      const k = linearCoeff(t.node)
      if (k === null) return
      const kk = t.sign * k
      if (kk === 1 || kk === -1 || kk === 0) return
      const xTerm: Term = { sign: 1, node: parse('x') }
      const others = ts.filter((_, idx) => idx !== i)
      const divided = others.map((o) => ({ sign: o.sign, node: parse(`${wrap(o.node.toString())} / ${wrap(fmt(kk))}`) }))
      const otherSide = e[other]
      const otherDivided = parse(`(${otherSide.toString()}) / ${wrap(fmt(kk))}`)
      const correctSide = sumNode([xTerm, ...divided])
      const correct = side === 'lhs' ? eq(correctSide, otherDivided) : eq(otherDivided, correctSide)
      const mk = (a: MathNode, b: MathNode) => (side === 'lhs' ? eq(a, b) : eq(b, a))
      out.push({ rule: 'divide-one-term', equation: mk(sumNode([xTerm, ...others]), otherDivided), correct })
      out.push({ rule: 'divide-one-term', equation: mk(correctSide, otherSide), correct })
      out.push({ rule: 'divide-one-term', equation: mk(sumNode([xTerm, ...others]), otherSide), correct })
    })
  }
  return out
}

function denominators(n: MathNode): number[] {
  const ds: number[] = []
  n.traverse((m) => {
    const a = asN(m)
    if (a.isOperatorNode && a.op === '/' && a.args) {
      const d = constValue(a.args[1])
      if (d !== null && Number.isInteger(d) && Math.abs(d) > 1) ds.push(Math.abs(d))
    }
  })
  return ds
}

function lcm(a: number, b: number): number {
  const g = (x: number, y: number): number => (y === 0 ? x : g(y, x % y))
  return (a * b) / g(a, b)
}

function lcdPartial(e: Equation): MalCandidate[] {
  const ds = [...denominators(e.lhs), ...denominators(e.rhs)]
  if (ds.length === 0) return []
  const d = ds.reduce(lcm, 1)
  const L = terms(e.lhs)
  const R = terms(e.rhs)
  const all = [...L.map((t) => ({ t, side: 'lhs' as Side })), ...R.map((t) => ({ t, side: 'rhs' as Side }))]
  if (all.length < 3) return []
  const scale = (t: Term) => ({ sign: t.sign, node: parse(`${d} * ${wrap(t.node.toString())}`) })
  const correct = eq(sumNode(L.map(scale)), sumNode(R.map(scale)))
  const out: MalCandidate[] = []
  all.forEach((skip, idx) => {
    const l: Term[] = []
    const r: Term[] = []
    all.forEach((x, j) => {
      const term = j === idx ? x.t : scale(x.t)
      ;(x.side === 'lhs' ? l : r).push(term)
    })
    out.push({ rule: 'lcd-partial', equation: eq(sumNode(l), sumNode(r)), correct, before: parse(signedString(skip.t)) })
  })
  return out
}

/** All candidate erroneous next steps for an equation, most specific rules first. */
export function malCandidates(e: Equation): MalCandidate[] {
  const gens = [
    distributionRules,
    squareOfSum,
    fractionAdd,
    cancelTerm,
    lcdPartial,
    divideOneTerm,
    inverseOperation,
    transposeSign,
    combineUnlike,
  ]
  const out: MalCandidate[] = []
  for (const g of gens) {
    try {
      out.push(...g(e))
    } catch {
      // A rule that cannot handle this shape simply contributes nothing.
    }
  }
  return out
}
