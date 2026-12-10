import { parse, rationalize, type MathNode } from 'mathjs'
import { parseEquation, solveEquation, type Equation } from '../engine/core'
import { checkWork } from '../engine/diagnose'
import { malCandidates, type RuleId } from '../engine/malrules'
import { practiceFor, rng } from '../engine/practice'

export interface Case {
  source: 'generated' | 'hand-written' | 'correct'
  variant: string
  problem: string
  steps: string[]
  expectedLine: number | null
  expectedRule: RuleId | null
}

export interface CaseResult extends Case {
  gotLine: number | null
  gotRule: RuleId | null
  alternatives: RuleId[]
  located: boolean
  attributed: boolean
  attributedOrAlternative: boolean
}

const fmtNum = (v: number) => {
  const r = Math.round(v * 1e9) / 1e9
  if (Number.isInteger(r)) return String(r)
  // Small-denominator fractions read like student work.
  for (let d = 2; d <= 40; d++) {
    const n = r * d
    if (Math.abs(n - Math.round(n)) < 1e-9) return `${Math.round(n)}/${d}`
  }
  return String(r)
}

/** Expand both sides into polynomial form, like a student who simplifies inside a step. */
function expanded(e: Equation): string {
  const side = (n: MathNode) => {
    try {
      return rationalize(n).toString()
    } catch {
      return n.toString()
    }
  }
  return `${side(e.lhs)} = ${side(e.rhs)}`
}

function answerLine(e: Equation): string | null {
  const s = solveEquation(e)
  if (s.kind !== 'finite' || s.roots.length === 0) return s.kind === 'finite' ? null : null
  return s.roots.map((r) => `x = ${fmtNum(r)}`).join(' or ')
}

const MAL_RULES: RuleId[] = [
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
]

/** Generated cases: inject one misconception into a fresh problem in several presentation styles. */
export function generatedCases(perRule = 20, seed = 7): Case[] {
  const r = rng(seed)
  const cases: Case[] = []
  for (const rule of MAL_RULES) {
    let made = 0
    let guard = 0
    while (made < perRule && guard++ < perRule * 10) {
      const problem = practiceFor(rule, 1, Math.floor(r() * 1e9))[0]
      const eq = parseEquation(problem)
      const cands = malCandidates(eq).filter((c) => c.rule === rule)
      if (cands.length === 0) continue
      const c = cands[Math.floor(r() * cands.length)]
      const wrongSet = solveEquation(c.equation)
      const rightSet = solveEquation(eq)
      if (wrongSet.kind !== 'finite' || rightSet.kind !== 'finite') continue
      if (wrongSet.roots.length === rightSet.roots.length && wrongSet.roots.every((v, i) => Math.abs(v - rightSet.roots[i]) < 1e-9)) continue
      const answer = answerLine(c.equation)
      const variant = made % 3
      if (variant === 0) {
        // The misconception exactly as written, then the (wrong) answer.
        cases.push({ source: 'generated', variant: 'literal', problem, steps: answer ? [c.equation.text, answer] : [c.equation.text], expectedLine: 0, expectedRule: rule })
      } else if (variant === 1) {
        // The student simplifies in the same line as the mistake.
        cases.push({ source: 'generated', variant: 'compressed', problem, steps: answer ? [expanded(c.equation), answer] : [expanded(c.equation)], expectedLine: 0, expectedRule: rule })
      } else {
        // A correct rewrite first, then the misconception applied to the rewritten line.
        const first = parseEquation(problem)
        const step1 = { ...first, text: problem }
        const cands2 = malCandidates(step1).filter((x) => x.rule === rule)
        const c2 = cands2[Math.floor(r() * cands2.length)]
        const rewritten = `${problem.split('=')[1].trim()} = ${problem.split('=')[0].trim()}`
        // Swapping sides is a correct step; the mistake comes next.
        const swapped = parseEquation(rewritten)
        const cands3 = malCandidates(swapped).filter((x) => x.rule === rule)
        const pickC = cands3.length ? cands3[Math.floor(r() * cands3.length)] : c2
        const ans = answerLine(pickC.equation)
        const sw = solveEquation(pickC.equation)
        if (sw.kind !== 'finite') continue
        // Some rewrites are harmless (e.g. dividing 0 by k); those are not mistakes.
        if (sw.roots.length === rightSet.roots.length && sw.roots.every((v, i) => Math.abs(v - rightSet.roots[i]) < 1e-9)) continue
        cases.push({ source: 'generated', variant: 'after-correct-step', problem, steps: ans ? [rewritten, pickC.equation.text, ans] : [rewritten, pickC.equation.text], expectedLine: 1, expectedRule: rule })
      }
      made++
    }
  }
  return cases
}

/** Arithmetic slips: a correct expanded step with one constant nudged by ±1 or ±2. */
export function slipCases(n = 30, seed = 11): Case[] {
  const r = rng(seed)
  const out: Case[] = []
  let guard = 0
  while (out.length < n && guard++ < n * 20) {
    const problem = practiceFor('slip', 1, Math.floor(r() * 1e9))[0]
    const eq = parseEquation(problem)
    const correct = expanded(eq)
    const nums = [...correct.matchAll(/\d+/g)]
    if (nums.length === 0) continue
    const target = nums[Math.floor(r() * nums.length)]
    const delta = r() < 0.5 ? 1 : 2
    const changed = correct.slice(0, target.index) + String(Number(target[0]) + delta) + correct.slice(target.index! + target[0].length)
    let wrong: Equation
    try {
      wrong = parseEquation(changed)
    } catch {
      continue
    }
    const ws = solveEquation(wrong)
    const cs = solveEquation(eq)
    if (ws.kind !== 'finite' || cs.kind !== 'finite' || ws.roots.length === 0) continue
    if (Math.abs(ws.roots[0] - cs.roots[0]) < 1e-9) continue
    const ans = answerLine(wrong)
    out.push({ source: 'generated', variant: 'arithmetic-slip', problem, steps: ans ? [changed, ans] : [changed], expectedLine: 0, expectedRule: 'slip' })
  }
  return out
}

/** Correct solutions: expanded step + answer. Any reported error is a false alarm. */
export function correctCases(n = 60, seed = 3): Case[] {
  const r = rng(seed)
  const rules: RuleId[] = [...MAL_RULES, 'sqrt-no-pm', 'divide-by-variable']
  const out: Case[] = []
  for (let i = 0; i < n; i++) {
    const rule = rules[i % rules.length]
    const problem = practiceFor(rule, 1, Math.floor(r() * 1e9))[0]
    const eq = parseEquation(problem)
    const ans = answerLine(eq)
    const steps = [expanded(eq)]
    if (ans) steps.push(ans)
    out.push({ source: 'correct', variant: 'correct', problem, steps, expectedLine: null, expectedRule: null })
  }
  return out
}

/** Hand-written mistakes modelled on classic algebra error catalogues, written independently of the generators. */
export const HAND_WRITTEN: Case[] = [
  ['10 - (x + 4) = 3', ['10 - x + 4 = 3', '14 - x = 3', 'x = 11'], 0, 'neg-distribution'],
  ['12 - 3(x - 2) = 0', ['12 - 3x - 6 = 0', '6 - 3x = 0', 'x = 2'], 0, 'neg-distribution'],
  ['-(3x - 1) = 7', ['-3x - 1 = 7', '-3x = 8', 'x = -8/3'], 0, 'neg-distribution'],
  ['2 - (5 - x) = 9', ['2 - 5 - x = 9', '-3 - x = 9', 'x = -12'], 0, 'neg-distribution'],
  ['4(x + 3) = 20', ['4x + 3 = 20', '4x = 17', 'x = 17/4'], 0, 'partial-distribution'],
  ['5(2x - 1) = 25', ['10x - 1 = 25', '10x = 26', 'x = 2.6'], 0, 'partial-distribution'],
  ['3(x - 4) + 2 = 11', ['3x - 4 + 2 = 11', '3x - 2 = 11', 'x = 13/3'], 0, 'partial-distribution'],
  ['x + 7 = 15', ['x = 15 + 7', 'x = 22'], 0, 'transpose-sign'],
  ['3x - 4 = 11', ['3x = 11 - 4', '3x = 7', 'x = 7/3'], 0, 'transpose-sign'],
  ['5x = 2x + 12', ['5x + 2x = 12', '7x = 12', 'x = 12/7'], 0, 'transpose-sign'],
  ['6x + 1 = 4x + 9', ['6x - 4x = 9 + 1', '2x = 10', 'x = 5'], 0, 'transpose-sign'],
  ['2(x + 1) = x + 8', ['2x + 2 = x + 8', '2x + x = 8 - 2', '3x = 6', 'x = 2'], 1, 'transpose-sign'],
  ['4x = 20', ['x = 20 - 4', 'x = 16'], 0, 'inverse-operation'],
  ['5x = 15', ['x = 5/15', 'x = 1/3'], 0, 'inverse-operation'],
  ['x/4 = 3', ['x = 3/4'], 0, 'inverse-operation'],
  ['7x = 21', ['x = 21 * 7'], 0, 'inverse-operation'],
  ['-x = 8', ['x = 8'], 0, 'drop-negative'],
  ['-4x = 12', ['x = 3'], 0, 'drop-negative'],
  ['3x + 9 = 21', ['x + 9 = 7', 'x = -2'], 0, 'divide-one-term'],
  ['4x - 8 = 12', ['x - 8 = 3', 'x = 11'], 0, 'divide-one-term'],
  ['2x + 10 = 30', ['x + 10 = 15', 'x = 5'], 0, 'divide-one-term'],
  ['(x - 2)^2 = x^2 - 8', ['x^2 - 4 = x^2 - 8'], 0, 'square-of-sum'],
  ['(x + 5)^2 = x^2 + 45', ['x^2 + 25 = x^2 + 45'], 0, 'square-of-sum'],
  ['(2x + 1)^2 = 4x^2 + 9', ['4x^2 + 1 = 4x^2 + 9'], 0, 'square-of-sum'],
  ['3x + 4 = 21', ['7x = 21', 'x = 3'], 0, 'combine-unlike'],
  ['5x - 2 = 18', ['3x = 18', 'x = 6'], 0, 'combine-unlike'],
  ['x/2 + x/4 = 6', ['2x/6 = 6', 'x = 18'], 0, 'fraction-add'],
  ['x/3 + x/5 = 8', ['2x/8 = 8', 'x = 32'], 0, 'fraction-add'],
  ['x/4 + 1 = 3', ['x + 1 = 12', 'x = 11'], 0, 'lcd-partial'],
  ['x/2 - 5 = 1', ['x - 5 = 2', 'x = 7'], 0, 'lcd-partial'],
  ['x/3 + x/6 = 4', ['2x + x = 4', '3x = 4', 'x = 4/3'], 0, 'lcd-partial'],
  ['(3x + 6)/3 = 7', ['x + 6 = 7', 'x = 1'], 0, 'cancel-term'],
  ['(5x - 10)/5 = 4', ['x - 10 = 4', 'x = 14'], 0, 'cancel-term'],
  ['x^2 = 16', ['x = 4'], 0, 'sqrt-no-pm'],
  ['(x - 1)^2 = 25', ['x - 1 = 5', 'x = 6'], 0, 'sqrt-no-pm'],
  ['2x^2 = 50', ['x^2 = 25', 'x = 5'], 1, 'sqrt-no-pm'],
  ['x^2 = 3x', ['x = 3'], 0, 'divide-by-variable'],
  ['4x^2 = 8x', ['4x = 8', 'x = 2'], 0, 'divide-by-variable'],
  ['x^2 - 7x = 0', ['x - 7 = 0', 'x = 7'], 0, 'divide-by-variable'],
  ['x = 5', ['x^2 = 25'], 0, 'extraneous'],
  ['6x - 7 = 17', ['6x = 23', 'x = 23/6'], 0, 'slip'],
  ['3(x + 4) = 2x + 1', ['3x + 12 = 2x + 1', 'x = -10'], 1, 'slip'],
  ['9x = 54', ['x = 7'], 0, 'slip'],
].map(([problem, steps, line, rule]) => ({
  source: 'hand-written' as const,
  variant: 'hand-written',
  problem: problem as string,
  steps: steps as string[],
  expectedLine: line as number,
  expectedRule: rule as RuleId,
}))

/** Hand-written inequality mistakes, reported separately so the equation figures stay comparable. */
export const HAND_WRITTEN_INEQUALITIES: Case[] = [
  ['5 - 2x < 11', ['-2x < 6', 'x < -3'], 1, 'inequality-flip'],
  ['-3x >= 12', ['x >= -4'], 0, 'inequality-flip'],
  ['4 - x > 1', ['-x > -3', 'x > 3'], 1, 'inequality-flip'],
  ['-x/2 <= 5', ['x <= -10'], 0, 'inequality-flip'],
  ['2x + 4 > 10', ['2x > 6', 'x < 3'], 1, 'inequality-flip'],
  ['7 - (x + 2) < 1', ['7 - x + 2 < 1', '9 - x < 1', 'x > 8'], 0, 'neg-distribution'],
  ['3(x - 1) >= 9', ['3x - 1 >= 9', 'x >= 10/3'], 0, 'partial-distribution'],
  ['2x + 5 < 13', ['2x < 13 + 5', 'x < 9'], 0, 'transpose-sign'],
  ['x/3 + 1 > 2', ['x + 1 > 6', 'x > 5'], 0, 'lcd-partial'],
  ['6 - 3x <= 0', ['-3x <= -6', 'x >= 2'], null, null],
  ['2(x + 1) > x + 5', ['2x + 2 > x + 5', 'x > 3'], null, null],
  ['10 - 4x < 2', ['-4x < -8', 'x > 2'], null, null],
].map(([problem, steps, line, rule]) => ({
  source: (line === null ? 'correct' : 'hand-written') as Case['source'],
  variant: line === null ? 'inequality-correct' : 'inequality',
  problem: problem as string,
  steps: steps as string[],
  expectedLine: line as number | null,
  expectedRule: rule as RuleId | null,
}))

export function runCase(c: Case): CaseResult {
  const r = checkWork(c.problem, c.steps)
  const gotLine = r.firstError
  const err = gotLine === null ? undefined : r.lines[gotLine]
  const gotRule = err?.diagnosis?.rule ?? null
  const alternatives = err?.diagnosis?.alternatives ?? []
  const located = gotLine === c.expectedLine
  const attributed = located && gotRule === c.expectedRule
  const attributedOrAlternative = located && (attributed || (c.expectedRule !== null && alternatives.includes(c.expectedRule)))
  return { ...c, gotLine, gotRule, alternatives, located, attributed, attributedOrAlternative }
}

export interface Summary {
  group: string
  n: number
  located: number
  attributed: number
  attributedOrAlternative: number
}

export function summarize(results: CaseResult[], key: (c: CaseResult) => string): Summary[] {
  const groups = new Map<string, CaseResult[]>()
  for (const r of results) {
    const k = key(r)
    groups.set(k, [...(groups.get(k) ?? []), r])
  }
  return [...groups.entries()].map(([group, rs]) => ({
    group,
    n: rs.length,
    located: rs.filter((r) => r.located).length,
    attributed: rs.filter((r) => r.attributed).length,
    attributedOrAlternative: rs.filter((r) => r.attributedOrAlternative).length,
  }))
}

export function runEvaluation() {
  const cases = [...generatedCases(), ...slipCases(), ...HAND_WRITTEN, ...correctCases()]
  const results = cases.map(runCase)
  const inequalities = HAND_WRITTEN_INEQUALITIES.map(runCase)
  return {
    results,
    inequalities: summarize(inequalities, (r) => r.variant),
    inequalityMisses: inequalities.filter((r) => !r.attributed && !(r.expectedRule === null && r.located)),
    bySource: summarize(results, (r) => r.source),
    byVariant: summarize(results, (r) => r.variant),
    byRule: summarize(
      results.filter((r) => r.expectedRule),
      (r) => r.expectedRule!,
    ),
  }
}

// Keep the parser import used for type-checking helpers above.
void parse
