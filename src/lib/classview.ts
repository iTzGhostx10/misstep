import type { RuleId } from '../engine/malrules'

export interface ClassRow {
  student: string
  rule: RuleId
  problem: string
  step: string
}

export interface RuleSummary {
  rule: RuleId
  mistakes: number
  students: number
  examples: { problem: string; step: string }[]
}

const KNOWN: RuleId[] = [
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
  'slip',
]

/** Minimal CSV parser for the file Misstep exports (quoted fields, commas, newlines). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"'
        i++
      } else if (c === '"') quoted = false
      else field += c
    } else if (c === '"') quoted = true
    else if (c === ',') {
      row.push(field)
      field = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else field += c
  }
  if (field || row.length) {
    row.push(field)
    rows.push(row)
  }
  return rows.filter((r) => r.some((x) => x.trim()))
}

/** Rows from one student's exported log. Unknown or malformed lines are skipped. */
export function rowsFromLog(student: string, csv: string): ClassRow[] {
  const rows = parseCsv(csv)
  const header = rows[0]?.map((h) => h.trim().toLowerCase()) ?? []
  const start = header[1] === 'misconception' ? 1 : 0
  return rows.slice(start).flatMap((r) => {
    const rule = r[1]?.trim() as RuleId
    if (!KNOWN.includes(rule)) return []
    return [{ student, rule, problem: (r[2] ?? '').slice(0, 200), step: (r[3] ?? '').slice(0, 200) }]
  })
}

export function summarize(rows: ClassRow[]): { students: number; mistakes: number; byRule: RuleSummary[] } {
  const by = new Map<RuleId, { mistakes: number; students: Set<string>; examples: { problem: string; step: string }[] }>()
  for (const r of rows) {
    const e = by.get(r.rule) ?? { mistakes: 0, students: new Set<string>(), examples: [] }
    e.mistakes++
    e.students.add(r.student)
    if (e.examples.length < 2 && !e.examples.some((x) => x.step === r.step)) e.examples.push({ problem: r.problem, step: r.step })
    by.set(r.rule, e)
  }
  const byRule = [...by.entries()]
    .map(([rule, e]) => ({ rule, mistakes: e.mistakes, students: e.students.size, examples: e.examples }))
    .sort((a, b) => b.students - a.students || b.mistakes - a.mistakes)
  return { students: new Set(rows.map((r) => r.student)).size, mistakes: rows.length, byRule }
}

/** A small, clearly labelled sample class so teachers can see the view before collecting real logs. */
export function sampleClass(): ClassRow[] {
  const plan: [RuleId, number, string, string][] = [
    ['neg-distribution', 11, '7 - (2x - 5) = 4', '7 - 2x - 5 = 4'],
    ['transpose-sign', 8, '4(x - 2) = 2x + 6', '4x - 2x = 6 - 8'],
    ['lcd-partial', 6, 'x/3 + 2 = 5', 'x + 2 = 15'],
    ['sqrt-no-pm', 5, 'x^2 = 16', 'x = 4'],
    ['square-of-sum', 3, '(x + 4)^2 = x^2 + 40', 'x^2 + 16 = x^2 + 40'],
    ['slip', 4, '6x - 7 = 17', '6x = 23'],
  ]
  const rows: ClassRow[] = []
  plan.forEach(([rule, students, problem, step]) => {
    for (let s = 0; s < students; s++) {
      const repeats = (s % 3) + 1
      for (let k = 0; k < repeats; k++) rows.push({ student: `Student ${((s * 7 + rule.length) % 24) + 1}`, rule, problem, step })
    }
  })
  return rows
}
