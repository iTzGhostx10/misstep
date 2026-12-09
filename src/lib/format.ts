import { parse } from 'mathjs'
import type { SolutionSet } from '../engine/core'
import { parseLine } from '../engine/core'
import type { MathNode } from 'mathjs'

/** Pretty number: integers, small fractions, otherwise 4 significant digits. */
export function fmtNum(v: number): string {
  if (!Number.isFinite(v)) return '—'
  const r = Math.round(v * 1e9) / 1e9
  if (Number.isInteger(r)) return String(r)
  for (let d = 2; d <= 100; d++) {
    const n = r * d
    if (Math.abs(n - Math.round(n)) < 1e-9) return `${Math.round(n)}/${d}`
  }
  return String(+r.toPrecision(4))
}

export function numTex(v: number): string {
  const s = fmtNum(v)
  if (s.includes('/')) {
    const [n, d] = s.split('/')
    const neg = n.startsWith('-')
    return `${neg ? '-' : ''}\\tfrac{${neg ? n.slice(1) : n}}{${d}}`
  }
  return s
}

const TEX_OPTS = { implicit: 'hide' as const, parenthesis: 'keep' as const }

export function nodeTex(n: MathNode): string {
  // mathjs marks hidden implicit multiplication with "~" (a visible space in KaTeX).
  return n
    .toTex(TEX_OPTS)
    .replace(/~\s*/g, '\\,')
    .replace(/(\d)\\,(?=[a-z])/g, '$1')
}

/** TeX for a typed line (equation or disjunction). Falls back to escaped text. */
export function lineTex(text: string, orWord: string): string | null {
  try {
    const line = parseLine(text)
    return line.equations
      .map((e) => `${nodeTex(e.lhs)} = ${nodeTex(e.rhs)}`)
      .join(`\\quad\\text{${orWord}}\\quad `)
  } catch {
    return null
  }
}

export function exprTex(src: string): string {
  try {
    return nodeTex(parse(src))
  } catch {
    return src
  }
}

export function setTex(s: SolutionSet, words: { noSolution: string; allReals: string; or: string }): string {
  if (s.kind === 'unsupported') return '?'
  if (s.kind === 'all') return `\\text{${words.allReals}}`
  if (s.roots.length === 0) return `\\text{${words.noSolution}}`
  return s.roots.map((r) => `x = ${numTex(r)}`).join(`\\;\\text{ ${words.or} }\\;`)
}

/** Plain-language version of a TeX-free equation for speech synthesis. */
export function speakable(text: string, lang: 'en' | 'es'): string {
  const w =
    lang === 'es'
      ? { minus: ' menos ', plus: ' más ', times: ' por ', over: ' entre ', eq: ' igual a ', sq: ' al cuadrado', open: ' abre paréntesis ', close: ' cierra paréntesis ' }
      : { minus: ' minus ', plus: ' plus ', times: ' times ', over: ' over ', eq: ' equals ', sq: ' squared', open: ' open bracket ', close: ' close bracket ' }
  return text
    .replace(/\^2/g, w.sq)
    .replace(/\(/g, w.open)
    .replace(/\)/g, w.close)
    .replace(/=/g, w.eq)
    .replace(/\+/g, w.plus)
    .replace(/(\d)\s*-/g, `$1${w.minus}`)
    .replace(/-/g, w.minus)
    .replace(/\*/g, w.times)
    .replace(/\//g, w.over)
    .replace(/\s+/g, ' ')
    .trim()
}
