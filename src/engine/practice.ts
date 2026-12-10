import type { RuleId } from './malrules'

/** Small seeded PRNG so practice sets are reproducible in tests. */
export function rng(seed: number) {
  let s = seed >>> 0 || 1
  return () => {
    s ^= s << 13
    s ^= s >>> 17
    s ^= s << 5
    return ((s >>> 0) % 1_000_000) / 1_000_000
  }
}

type R = () => number

const int = (r: R, lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1))
const nz = (r: R, lo: number, hi: number) => {
  let v = 0
  while (v === 0) v = int(r, lo, hi)
  return v
}
const pick = <T,>(r: R, xs: T[]) => xs[Math.floor(r() * xs.length)]

/** Format "a + b" with a clean sign. */
const plus = (b: number) => (b < 0 ? `- ${-b}` : `+ ${b}`)
const coef = (k: number) => (k === 1 ? '' : k === -1 ? '-' : String(k))

type Gen = (r: R) => string

const generators: Record<RuleId, Gen[]> = {
  'neg-distribution': [
    (r) => {
      const s = int(r, -6, 9)
      const a = int(r, 2, 12)
      const b = int(r, 2, 5)
      const c = int(r, 1, 9)
      return `${a} - (${coef(b)}x - ${c}) = ${a - (b * s - c)}`
    },
    (r) => {
      const s = int(r, -5, 8)
      const a = int(r, 3, 15)
      const k = int(r, 2, 5)
      const c = int(r, 1, 6)
      return `${a} - ${k}(x - ${c}) = ${a - k * (s - c)}`
    },
  ],
  'partial-distribution': [
    (r) => {
      const s = int(r, -5, 9)
      const k = int(r, 2, 7)
      const c = nz(r, -6, 6)
      return `${k}(x ${plus(c)}) = ${k * (s + c)}`
    },
    (r) => {
      const s = int(r, -4, 8)
      const k = int(r, 2, 5)
      const c = nz(r, -5, 5)
      const m = int(r, 1, 3)
      return `${k}(${m === 1 ? '' : m}x ${plus(c)}) = ${k * (m * s + c)}`
    },
  ],
  'transpose-sign': [
    (r) => {
      const s = int(r, -8, 9)
      const a = int(r, 2, 9)
      const b = nz(r, -12, 12)
      return `${a}x ${plus(b)} = ${a * s + b}`
    },
    (r) => {
      const s = int(r, -6, 9)
      const a = int(r, 4, 9)
      const c = int(r, 1, 3)
      const b = nz(r, -9, 9)
      return `${a}x ${plus(b)} = ${coef(c)}x ${plus((a - c) * s + b)}`
    },
  ],
  'inverse-operation': [
    (r) => {
      const s = nz(r, -9, 12)
      const a = int(r, 2, 9)
      return `${a}x = ${a * s}`
    },
    (r) => {
      const c = nz(r, -8, 9)
      const a = int(r, 2, 6)
      return `x/${a} = ${c}`
    },
  ],
  'drop-negative': [
    (r) => {
      const s = nz(r, -9, 9)
      const b = int(r, 1, 9)
      return `-x + ${b} = ${-s + b}`
    },
    (r) => {
      const s = nz(r, -8, 8)
      const k = int(r, 2, 6)
      return `-${k}x = ${-k * s}`
    },
  ],
  'divide-one-term': [
    (r) => {
      const s = int(r, -6, 9)
      const a = int(r, 2, 6)
      const b = a * nz(r, -4, 4)
      return `${a}x ${plus(b)} = ${a * s + b}`
    },
  ],
  'square-of-sum': [
    (r) => {
      const s = nz(r, -6, 6)
      const a = nz(r, -5, 5)
      return `(x ${plus(a)})^2 = x^2 ${plus(2 * a * s + a * a)}`
    },
  ],
  'combine-unlike': [
    (r) => {
      const s = int(r, -6, 9)
      const a = int(r, 2, 8)
      const b = int(r, 1, 9)
      return `${a}x + ${b} = ${a * s + b}`
    },
  ],
  'fraction-add': [
    (r) => {
      const [a, b] = pick(r, [
        [2, 3],
        [3, 4],
        [2, 5],
        [4, 6],
        [3, 6],
      ])
      const l = (a * b) / gcd(a, b)
      const s = l * nz(r, -3, 3)
      return `x/${a} + x/${b} = ${s / a + s / b}`
    },
  ],
  'lcd-partial': [
    (r) => {
      const a = int(r, 2, 5)
      const s = a * nz(r, -4, 5)
      const b = nz(r, -9, 9)
      return `x/${a} ${plus(b)} = ${s / a + b}`
    },
    (r) => {
      const a = pick(r, [2, 3, 4])
      const s = a * nz(r, -4, 4)
      const b = int(r, 1, 5)
      return `(x ${plus(b)})/${a} = ${(s + b) / a === Math.round((s + b) / a) ? (s + b) / a : `${s + b}/${a}`}`
    },
  ],
  'cancel-term': [
    (r) => {
      const a = int(r, 2, 5)
      const s = nz(r, -6, 8)
      const b = a * nz(r, -4, 4)
      return `(${a}x ${plus(b)})/${a} = ${s + b / a}`
    },
  ],
  'sqrt-no-pm': [
    (r) => {
      const a = int(r, 2, 9)
      return `x^2 = ${a * a}`
    },
    (r) => {
      const a = int(r, 1, 6)
      const b = nz(r, -5, 5)
      return `(x ${plus(b)})^2 = ${a * a}`
    },
  ],
  'divide-by-variable': [
    (r) => {
      const a = nz(r, -7, 9)
      return `x^2 = ${coef(a)}x`
    },
    (r) => {
      const a = int(r, 2, 5)
      const b = nz(r, -6, 6)
      return `${a}x^2 = ${a * b}x`
    },
  ],
  extraneous: [
    (r) => {
      const a = int(r, 2, 9)
      return `x^2 = ${a * a}`
    },
  ],
  'inequality-flip': [
    (r) => {
      const s = int(r, -6, 8)
      const k = int(r, 2, 6)
      const b = nz(r, -9, 9)
      const op = pick(r, ['<', '>', '<=', '>='])
      return `${b} - ${k}x ${op} ${b - k * s}`
    },
    (r) => {
      const s = int(r, -5, 7)
      const k = int(r, 2, 5)
      const op = pick(r, ['<', '>'])
      return `-${k}x ${op} ${-k * s}`
    },
  ],
  slip: [
    (r) => {
      const s = int(r, -6, 9)
      const a = int(r, 2, 6)
      const b = nz(r, -6, 6)
      const c = int(r, 1, a - 1 || 1)
      const d = a * (s + b) - c * s
      return `${a}(x ${plus(b)}) = ${coef(c)}x ${plus(d)}`
    },
  ],
}

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b)
}

export function practiceFor(rule: RuleId, count = 3, seed = Date.now()): string[] {
  const r = rng(seed)
  const gens = generators[rule] ?? generators.slip
  const out = new Set<string>()
  let guard = 0
  while (out.size < count && guard++ < 50) out.add(pick(r, gens)(r))
  return [...out]
}

export interface Example {
  id: string
  label: { en: string; es: string }
  problem: string
  steps: string[]
}

/** Worked solutions with one typical mistake each, for the demo picker. */
export const EXAMPLES: Example[] = [
  {
    id: 'neg',
    label: { en: 'Minus before brackets', es: 'Menos delante del paréntesis' },
    problem: '7 - (2x - 5) = 4',
    steps: ['7 - 2x - 5 = 4', '2 - 2x = 4', '-2x = 2', 'x = -1'],
  },
  {
    id: 'transpose',
    label: { en: 'Moving a term across', es: 'Pasar un término al otro lado' },
    problem: '4(x - 2) = 2x + 6',
    steps: ['4x - 8 = 2x + 6', '4x - 2x = 6 - 8', '2x = -2', 'x = -1'],
  },
  {
    id: 'fractions',
    label: { en: 'Clearing fractions', es: 'Quitar denominadores' },
    problem: 'x/3 + 2 = 5',
    steps: ['x + 2 = 15', 'x = 13'],
  },
  {
    id: 'square',
    label: { en: 'Square of a sum', es: 'Cuadrado de una suma' },
    problem: '(x + 4)^2 = x^2 + 40',
    steps: ['x^2 + 16 = x^2 + 40', '16 = 40'],
  },
  {
    id: 'divx',
    label: { en: 'Dividing by x', es: 'Dividir entre x' },
    problem: 'x^2 = 6x',
    steps: ['x = 6'],
  },
  {
    id: 'inequality',
    label: { en: 'Dividing an inequality by a negative', es: 'Dividir una inecuación entre un negativo' },
    problem: '5 - 2x < 11',
    steps: ['-2x < 6', 'x < -3'],
  },
  {
    id: 'correct',
    label: { en: 'A correct solution', es: 'Una solución correcta' },
    problem: '3(x + 2) = x + 14',
    steps: ['3x + 6 = x + 14', '2x = 8', 'x = 4'],
  },
]
