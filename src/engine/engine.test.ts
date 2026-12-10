import { describe, expect, it } from 'vitest'
import { compareSets, parseLine, solveLine } from './core'
import { checkWork } from './diagnose'

function firstErrorRule(problem: string, lines: string[]) {
  const r = checkWork(problem, lines)
  const err = r.lines.find((l) => l.status === 'error')
  return { report: r, rule: err?.diagnosis?.rule, index: r.firstError }
}

describe('solution sets', () => {
  it('solves linear and quadratic equations', () => {
    expect(solveLine(parseLine('2(x-3)=4x+2'))).toEqual({ kind: 'finite', roots: [-4] })
    const q = solveLine(parseLine('x^2-5x+6=0'))
    expect(q.kind === 'finite' && q.roots.map((r) => Math.round(r * 1e6) / 1e6)).toEqual([2, 3])
  })
  it('handles identities and contradictions', () => {
    expect(solveLine(parseLine('3x+2=3x+2')).kind).toBe('all')
    expect(solveLine(parseLine('2x+1=2x+5'))).toEqual({ kind: 'finite', roots: [] })
  })
  it('accepts disjunctions, ± and Spanish decimal commas', () => {
    const a = solveLine(parseLine('x = 2 o x = 3'))
    const b = solveLine(parseLine('x^2-5x+6=0'))
    expect(compareSets(a, b)).toBe('equal')
    expect(compareSets(solveLine(parseLine('x = ±3')), solveLine(parseLine('x^2 = 9')))).toBe('equal')
    expect(solveLine(parseLine('x = 2,5'))).toEqual({ kind: 'finite', roots: [2.5] })
  })
  it('excludes values that make a denominator zero', () => {
    expect(solveLine(parseLine('x/(x-1) = 1/(x-1)'))).toEqual({ kind: 'finite', roots: [] })
  })
})

describe('checkWork on correct solutions', () => {
  it('accepts a correct linear solution', () => {
    const r = checkWork('2(x-3)=4x+2', ['2x-6=4x+2', '-2x=8', 'x=-4'])
    expect(r.firstError).toBeNull()
    expect(r.lines.every((l) => l.status === 'ok')).toBe(true)
    expect(r.finalCorrect).toBe(true)
  })
  it('accepts a factored quadratic', () => {
    const r = checkWork('x^2-5x+6=0', ['(x-2)(x-3)=0', 'x=2 or x=3'])
    expect(r.finalCorrect).toBe(true)
  })
  it('marks an unfinished solution as not finished', () => {
    const r = checkWork('2x+5=11', ['2x=6'])
    expect(r.finished).toBe(false)
    expect(r.firstError).toBeNull()
  })
})

describe('misconception diagnosis', () => {
  const cases: [string, string, string[], string][] = [
    ['minus before parentheses', '5 - (x - 3) = 2', ['5 - x - 3 = 2', 'x = 0'], 'neg-distribution'],
    ['negative coefficient distribution', '5 - 2(x - 1) = 1', ['5 - 2x - 2 = 1', 'x = 1'], 'neg-distribution'],
    ['multiply only the first term', '3(x + 2) = 15', ['3x + 2 = 15'], 'partial-distribution'],
    ['move a term without changing its sign', '2x + 5 = 11', ['2x = 11 + 5', 'x = 8'], 'transpose-sign'],
    ['subtract instead of divide', '3x = 12', ['x = 12 - 3'], 'inverse-operation'],
    ['divide the wrong way round', '3x = 12', ['x = 3/12'], 'inverse-operation'],
    ['divide only one term', '2x + 6 = 10', ['x + 6 = 5'], 'divide-one-term'],
    ['square of a sum', '(x + 3)^2 = x^2 + 15', ['x^2 + 9 = x^2 + 15'], 'square-of-sum'],
    ['combine unlike terms', '2x + 3 = 13', ['5x = 13'], 'combine-unlike'],
    ['add fractions straight across', 'x/2 + x/3 = 5', ['2x/5 = 5'], 'fraction-add'],
    ['clear fractions but skip a term', 'x/2 + 3 = 7', ['x + 3 = 14'], 'lcd-partial'],
    ['cancel a term, not a factor', '(2x + 4)/2 = 5', ['x + 4 = 5'], 'cancel-term'],
    ['square root without ±', 'x^2 = 9', ['x = 3'], 'sqrt-no-pm'],
    ['divide by the unknown', 'x^2 = 5x', ['x = 5'], 'divide-by-variable'],
    ['squaring adds a solution', 'x = 3', ['x^2 = 9'], 'extraneous'],
    ['drop a negative sign', '-x = 5', ['x = 5'], 'drop-negative'],
  ]
  for (const [name, problem, lines, rule] of cases) {
    it(name, () => {
      const { rule: got, index } = firstErrorRule(problem, lines)
      expect(index).toBe(0)
      expect(got).toBe(rule)
    })
  }

  it('locates an error in the middle and marks later lines as following', () => {
    const r = checkWork('4(x - 2) = 2x + 6', ['4x - 8 = 2x + 6', '4x - 2x = 6 - 8', '2x = -2', 'x = -1'])
    expect(r.firstError).toBe(1)
    expect(r.lines[1].diagnosis?.rule).toBe('transpose-sign')
    expect(r.lines[2].status).toBe('follows')
    expect(r.lines[3].status).toBe('follows')
    expect(r.finalCorrect).toBe(false)
  })

  it('falls back to a slip for an arithmetic mistake', () => {
    const { rule } = firstErrorRule('7x + 4 = 39', ['7x = 36', 'x = 36/7'])
    expect(rule).toBe('slip')
  })

  it('gives a numeric counterexample for expression-level misconceptions', () => {
    const r = checkWork('5 - (x - 3) = 2', ['5 - x - 3 = 2'])
    const ce = r.lines[0].diagnosis?.counterexample
    expect(ce).toBeDefined()
    expect(ce!.before).not.toBe(ce!.after)
  })

  it('builds a truth trace at the real solution', () => {
    const r = checkWork('2x + 5 = 11', ['2x = 11 + 5', 'x = 8'])
    expect(r.trace[0].values[0].holds).toBe(true)
    expect(r.trace[1].values[0].holds).toBe(false)
  })

  it('reports parse errors without crashing', () => {
    const r = checkWork('2x + 5 = 11', ['2x = = 6', 'y = 3'])
    expect(r.lines[0].status).toBe('parse-error')
    expect(r.lines[1].status).toBe('parse-error')
  })
})

describe('inequalities', () => {
  it('solves linear inequalities as intervals', () => {
    expect(solveLine(parseLine('2x + 1 < 7'))).toEqual({ kind: 'interval', lo: -Infinity, hi: 3, loIncl: false, hiIncl: false })
    expect(solveLine(parseLine('-2x ≤ 6'))).toEqual({ kind: 'interval', lo: -3, hi: Infinity, loIncl: true, hiIncl: false })
    expect(solveLine(parseLine('5 >= x'))).toEqual({ kind: 'interval', lo: -Infinity, hi: 5, loIncl: false, hiIncl: true })
  })
  it('accepts a correct solution', () => {
    const r = checkWork('5 - 2x < 11', ['-2x < 6', 'x > -3'])
    expect(r.firstError).toBeNull()
    expect(r.finalCorrect).toBe(true)
  })
  it('catches the missing flip when dividing by a negative', () => {
    const { rule, index } = firstErrorRule('5 - 2x < 11', ['-2x < 6', 'x < -3'])
    expect(index).toBe(1)
    expect(rule).toBe('inequality-flip')
  })
  it('catches a flip that should not happen', () => {
    const { rule } = firstErrorRule('2x + 4 > 10', ['2x > 6', 'x < 3'])
    expect(rule).toBe('inequality-flip')
  })
  it('reuses equation misconceptions inside inequalities', () => {
    expect(firstErrorRule('3 - (x - 2) < 7', ['3 - x - 2 < 7']).rule).toBe('neg-distribution')
    expect(firstErrorRule('2x + 5 >= 11', ['2x >= 11 + 5']).rule).toBe('transpose-sign')
  })
  it('traces a point inside the solution set', () => {
    const r = checkWork('5 - 2x < 11', ['-2x < 6', 'x < -3'])
    expect(r.trace[0].values[0].holds).toBe(true)
    expect(r.trace[2].values[0].holds).toBe(false)
  })
  it('reports quadratic inequalities as unsupported instead of guessing', () => {
    expect(solveLine(parseLine('x^2 < 4')).kind).toBe('unsupported')
  })
})
