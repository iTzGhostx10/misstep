import { describe, expect, it } from 'vitest'
import { diagnose, explainMisconception, listMisconceptions, practiceProblems } from './api'
import { parseLine, solveLine } from '../engine/core'

const roots = (problem: string): number[] => {
  const s = solveLine(parseLine(problem))
  return s.kind === 'finite' ? s.roots : []
}

describe('agent API', () => {
  it('locates and names the misconception', () => {
    const r = diagnose('3 - (x - 2) = 7', ['3 - x - 2 = 7', '1 - x = 7', 'x = -6'])
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.firstErrorStep).toBe(1)
    expect(r.misconception?.id).toBe('neg-distribution')
    expect(r.finalAnswerCorrect).toBe(false)
  })

  it('never contains the true solutions', () => {
    const cases: [string, string[]][] = [
      ['3 - (x - 2) = 7', ['3 - x - 2 = 7', '1 - x = 7', 'x = -6']],
      ['2x + 5 = 11', ['2x = 11 + 5', 'x = 8']],
      ['x^2 = 9', ['x = 3']],
      ['x/2 + 3 = 7', ['x + 3 = 14', 'x = 11']],
    ]
    for (const [problem, steps] of cases) {
      const r = diagnose(problem, steps)
      expect(r.ok, problem).toBe(true)
      const json = JSON.stringify(r)
      for (const x of roots(problem)) {
        // The value may appear only inside the student's own text, never as a field of its own.
        const withoutStudentText = json.replace(JSON.stringify(steps).slice(1, -1), '')
        expect(withoutStudentText, `${problem} leaks ${x}`).not.toMatch(new RegExp(`"(x|value|solution|answer)"\\s*:\\s*${x}(?![0-9.])`))
        expect(json, problem).not.toMatch(/"(lost|gained|roots|solutions|correct)"/)
      }
    }
  })

  it('accepts a correct solution without false alarms', () => {
    const r = diagnose('2x + 5 = 11', ['2x = 6', 'x = 3'])
    expect(r).toMatchObject({ ok: true, firstErrorStep: null, finalAnswerCorrect: true, misconception: null })
  })

  it('refuses bad input with a reason and no exception', () => {
    expect(diagnose('', ['x = 1'])).toMatchObject({ ok: false })
    expect(diagnose('2x = 4', [])).toMatchObject({ ok: false })
    expect(diagnose('2y = 4', ['y = 2'])).toMatchObject({ ok: false })
    expect(diagnose('2x = 4', ['x = = 2'])).toMatchObject({ ok: false })
    expect(diagnose('2x = 4', Array(25).fill('x = 2'))).toMatchObject({ ok: false })
  })

  it('explains misconceptions and generates practice without solutions', () => {
    expect(explainMisconception('transpose-sign')).toMatchObject({ ok: true, id: 'transpose-sign' })
    expect(explainMisconception('nope')).toMatchObject({ ok: false })
    const p = practiceProblems('neg-distribution', 9, 42)
    expect(p.ok && p.problems.length).toBe(5)
    expect(listMisconceptions()).toHaveLength(16)
  })
})
