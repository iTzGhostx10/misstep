import { parse, rationalize, type MathNode } from 'mathjs'

/** Numerical tolerance used when comparing roots and evaluations. */
export const EPS = 1e-7

export interface Equation {
  lhs: MathNode
  rhs: MathNode
  /** Normalised source text. */
  text: string
}

/** A line can be a disjunction such as "x = 2 or x = -3". */
export interface Line {
  equations: Equation[]
  text: string
}

export type SolutionSet =
  | { kind: 'finite'; roots: number[] }
  | { kind: 'all'; excluded: number[] }
  | { kind: 'unsupported'; reason: string }

export class InputError extends Error {}

/** Normalise what students type: unicode symbols, Spanish decimal commas, etc. */
export function normalizeInput(raw: string): string {
  let s = raw.trim()
  s = s.replace(/[−–—]/g, '-')
  s = s.replace(/[×·∙⋅]/g, '*')
  s = s.replace(/÷/g, '/')
  s = s.replace(/²/g, '^2').replace(/³/g, '^3')
  s = s.replace(/(\d),(\d)/g, '$1.$2')
  s = s.replace(/\s+/g, ' ')
  s = s.replace(/[.;]\s*$/, '')
  return s
}

function parseSide(src: string): MathNode {
  if (!src.trim()) throw new InputError('empty-side')
  let node: MathNode
  try {
    node = parse(src)
  } catch {
    throw new InputError('syntax')
  }
  const vars = new Set<string>()
  node.traverse((n) => {
    if ((n as MathNode & { isSymbolNode?: boolean }).isSymbolNode) {
      const name = (n as unknown as { name: string }).name
      vars.add(name)
    }
  })
  for (const v of vars) {
    if (v !== 'x') throw new InputError('variable')
  }
  return node
}

export function parseEquation(raw: string): Equation {
  const text = normalizeInput(raw)
  const parts = text.split('=')
  if (parts.length !== 2) throw new InputError(parts.length < 2 ? 'no-equals' : 'many-equals')
  return { lhs: parseSide(parts[0]), rhs: parseSide(parts[1]), text }
}

/** Parse a line that may contain several alternatives: "x = 2 or x = 3", "x = ±3", "x=1, x=2". */
export function parseLine(raw: string): Line {
  const text = normalizeInput(raw)
  if (!text) throw new InputError('empty')
  const pieces = text
    .split(/\s+(?:or|o|ó|u)\s+|\s*[,;|]\s*/i)
    .map((p) => p.trim())
    .filter(Boolean)
  const equations: Equation[] = []
  for (const piece of pieces) {
    if (piece.includes('±') || piece.includes('+-')) {
      const plus = piece.replace(/±|\+-/g, '+')
      const minus = piece.replace(/±|\+-/g, '-')
      equations.push(parseEquation(plus), parseEquation(minus))
    } else {
      equations.push(parseEquation(piece))
    }
  }
  return { equations, text }
}

export function evalNode(node: MathNode, x: number): number {
  const v = node.evaluate({ x })
  return typeof v === 'number' ? v : Number(v)
}

interface Poly {
  /** Coefficients by increasing degree, trailing zeros trimmed. */
  coeffs: number[]
  /** Values where the original expression is undefined (denominator roots). */
  excluded: number[]
}

function trim(c: number[]): number[] {
  const out = [...c]
  while (out.length > 0 && Math.abs(out[out.length - 1]) < 1e-12) out.pop()
  return out
}

function coeffsOf(node: MathNode): number[] {
  const r = rationalize(node, {}, true) as unknown as {
    coefficients?: number[]
    variables: string[]
    expression: MathNode
  }
  if (r.variables.length === 0) {
    return trim([evalNode(r.expression, 0)])
  }
  if (!r.coefficients) throw new InputError('unsupported')
  return trim(r.coefficients.map(Number))
}

function toPoly(eq: Equation): Poly {
  const diff = parse(`(${eq.lhs.toString()}) - (${eq.rhs.toString()})`)
  let r: { numerator?: MathNode; denominator?: MathNode; variables: string[]; expression: MathNode }
  try {
    r = rationalize(diff, {}, true) as unknown as typeof r
  } catch {
    throw new InputError('unsupported')
  }
  const excluded: number[] = []
  if (r.denominator && r.variables.length > 0) {
    const den = coeffsOf(r.denominator)
    if (den.length > 1) excluded.push(...realRoots(den))
  }
  const num = r.numerator ?? r.expression
  return { coeffs: coeffsOf(num), excluded }
}

/** Real roots of a polynomial (coefficients by increasing degree). */
export function realRoots(c: number[]): number[] {
  const coeffs = trim(c)
  const deg = coeffs.length - 1
  if (deg < 1) return []
  if (deg === 1) return [-coeffs[0] / coeffs[1]]
  if (deg === 2) {
    const [cc, b, a] = coeffs
    const d = b * b - 4 * a * cc
    if (d < -1e-12) return []
    if (Math.abs(d) <= 1e-12) return [-b / (2 * a)]
    const s = Math.sqrt(d)
    return [(-b - s) / (2 * a), (-b + s) / (2 * a)].sort((p, q) => p - q)
  }
  return durandKerner(coeffs)
}

/** Durand–Kerner iteration for higher degrees; returns the real roots only. */
function durandKerner(c: number[]): number[] {
  const n = c.length - 1
  const lead = c[n]
  const a = c.map((v) => v / lead)
  type C = [number, number]
  const mul = (p: C, q: C): C => [p[0] * q[0] - p[1] * q[1], p[0] * q[1] + p[1] * q[0]]
  const sub = (p: C, q: C): C => [p[0] - q[0], p[1] - q[1]]
  const div = (p: C, q: C): C => {
    const d = q[0] * q[0] + q[1] * q[1] || 1e-300
    return [(p[0] * q[0] + p[1] * q[1]) / d, (p[1] * q[0] - p[0] * q[1]) / d]
  }
  const evalP = (z: C): C => {
    let acc: C = [1, 0]
    for (let k = n - 1; k >= 0; k--) acc = [mul(acc, z)[0] + a[k], mul(acc, z)[1]]
    return acc
  }
  let roots: C[] = Array.from({ length: n }, (_, k) => {
    const ang = (2 * Math.PI * k) / n + 0.4
    return [Math.cos(ang) * 1.3, Math.sin(ang) * 1.3]
  })
  for (let it = 0; it < 500; it++) {
    roots = roots.map((r, i) => {
      let den: C = [1, 0]
      roots.forEach((s, j) => {
        if (i !== j) den = mul(den, sub(r, s))
      })
      return sub(r, div(evalP(r), den))
    })
  }
  const real = roots.filter((r) => Math.abs(r[1]) < 1e-6).map((r) => r[0])
  return dedupe(real)
}

export function dedupe(xs: number[]): number[] {
  const out: number[] = []
  for (const x of [...xs].sort((p, q) => p - q)) {
    if (!out.some((y) => close(x, y))) out.push(x)
  }
  return out
}

export function close(a: number, b: number): boolean {
  return Math.abs(a - b) <= EPS * Math.max(1, Math.abs(a), Math.abs(b))
}

export function solveEquation(eq: Equation): SolutionSet {
  let poly: Poly
  try {
    poly = toPoly(eq)
  } catch (e) {
    return { kind: 'unsupported', reason: e instanceof Error ? e.message : 'unsupported' }
  }
  if (poly.coeffs.length === 0) return { kind: 'all', excluded: dedupe(poly.excluded) }
  const roots = realRoots(poly.coeffs).filter((r) => !poly.excluded.some((e) => close(e, r)))
  return { kind: 'finite', roots: dedupe(roots) }
}

export function solveLine(line: Line): SolutionSet {
  const sets = line.equations.map(solveEquation)
  const bad = sets.find((s) => s.kind === 'unsupported')
  if (bad) return bad
  const all = sets.find((s) => s.kind === 'all')
  if (all) return all
  const roots = sets.flatMap((s) => (s.kind === 'finite' ? s.roots : []))
  return { kind: 'finite', roots: dedupe(roots) }
}

export type SetRelation = 'equal' | 'lost' | 'gained' | 'different'

/** How does `b` relate to `a`? ('lost' = b is a strict subset of a). */
export function compareSets(a: SolutionSet, b: SolutionSet): SetRelation {
  if (a.kind === 'unsupported' || b.kind === 'unsupported') return 'different'
  if (a.kind === 'all' && b.kind === 'all') {
    const same =
      a.excluded.length === b.excluded.length && a.excluded.every((x) => b.excluded.some((y) => close(x, y)))
    return same ? 'equal' : 'different'
  }
  if (a.kind === 'all') return 'lost'
  if (b.kind === 'all') return 'gained'
  const aInB = a.roots.every((x) => b.roots.some((y) => close(x, y)))
  const bInA = b.roots.every((x) => a.roots.some((y) => close(x, y)))
  if (aInB && bInA) return 'equal'
  if (bInA) return 'lost'
  if (aInB) return 'gained'
  return 'different'
}

/** True when the line is an explicit answer: every equation is `x = number`. */
export function isExplicitAnswer(line: Line): boolean {
  return line.equations.every((eq) => {
    const l = eq.lhs as MathNode & { isSymbolNode?: boolean; name?: string }
    let rhsHasX = false
    eq.rhs.traverse((n) => {
      if ((n as MathNode & { isSymbolNode?: boolean }).isSymbolNode) rhsHasX = true
    })
    return Boolean(l.isSymbolNode) && l.name === 'x' && !rhsHasX
  })
}
