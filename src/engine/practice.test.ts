import { describe, expect, it } from 'vitest'
import { parseLine, solveLine } from './core'
import { checkWork } from './diagnose'
import type { RuleId } from './malrules'
import { EXAMPLES, practiceFor } from './practice'

const RULES: RuleId[] = [
  'neg-distribution',
  'partial-distribution',
  'transpose-sign',
  'inverse-operation',
  'drop-negative',
  'divide-one-term',
  'square-of-sum',
  'combine-unlike',
  'fraction-add',
  'lcd-partial',
  'cancel-term',
  'sqrt-no-pm',
  'divide-by-variable',
  'extraneous',
  'inequality-flip',
  'slip',
]

describe('practice generator', () => {
  for (const rule of RULES) {
    it(`produces solvable problems for ${rule}`, () => {
      for (let seed = 1; seed <= 40; seed++) {
        for (const p of practiceFor(rule, 3, seed)) {
          const set = solveLine(parseLine(p))
          if (rule === 'inequality-flip') {
            expect(set.kind, p).toBe('interval')
            continue
          }
          expect(set.kind, p).toBe('finite')
          if (set.kind === 'finite') expect(set.roots.length, p).toBeGreaterThan(0)
        }
      }
    })
  }
})

describe('demo examples', () => {
  const expected: Record<string, [number | null, RuleId | undefined]> = {
    neg: [0, 'neg-distribution'],
    transpose: [1, 'transpose-sign'],
    fractions: [0, 'lcd-partial'],
    square: [0, 'square-of-sum'],
    divx: [0, 'divide-by-variable'],
    inequality: [1, 'inequality-flip'],
    correct: [null, undefined],
  }
  for (const ex of EXAMPLES) {
    it(ex.id, () => {
      const r = checkWork(ex.problem, ex.steps)
      const [idx, rule] = expected[ex.id]
      expect(r.firstError).toBe(idx)
      if (idx !== null) expect(r.lines[idx].diagnosis?.rule).toBe(rule)
      else expect(r.finalCorrect).toBe(true)
    })
  }
})
