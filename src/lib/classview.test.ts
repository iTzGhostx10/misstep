import { describe, expect, it } from 'vitest'
import { parseCsv, rowsFromLog, sampleClass, summarize } from './classview'
import { toCsv, type LogEntry } from './storage'

describe('class view', () => {
  it('reads the CSV that Misstep exports', () => {
    const log: LogEntry[] = [
      { at: '2026-12-09T10:00:00Z', rule: 'neg-distribution', problem: '7 - (2x - 5) = 4', step: '7 - 2x - 5 = 4' },
      { at: '2026-12-09T10:05:00Z', rule: 'transpose-sign', problem: 'x + 7 = 15', step: 'x = 15 + 7' },
    ]
    const rows = rowsFromLog('ana', toCsv(log))
    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({ student: 'ana', rule: 'neg-distribution', step: '7 - 2x - 5 = 4' })
  })
  it('handles quotes and commas inside fields', () => {
    expect(parseCsv('a,"b, ""c""",d\n1,2,3')).toEqual([
      ['a', 'b, "c"', 'd'],
      ['1', '2', '3'],
    ])
  })
  it('skips unknown misconceptions and junk', () => {
    expect(rowsFromLog('x', 'date,misconception,problem,step\n2026,not-a-rule,a,b\nhello')).toHaveLength(0)
  })
  it('ranks misconceptions by how many students have them', () => {
    const s = summarize(sampleClass())
    expect(s.byRule[0].rule).toBe('neg-distribution')
    expect(s.byRule[0].students).toBeGreaterThan(s.byRule[1].students)
    expect(s.students).toBeGreaterThan(5)
  })
})
