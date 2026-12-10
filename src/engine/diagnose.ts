import type { MathNode } from 'mathjs'
import {
  InputError,
  close,
  compareSets,
  evalNode,
  isExplicitAnswer,
  parseLine,
  relHolds,
  solveEquation,
  solveLine,
  type Equation,
  type Line,
  type SetRelation,
  type SolutionSet,
} from './core'
import { parse } from 'mathjs'
import { hasX, malCandidates, sameExpression, terms, type MalCandidate, type RuleId } from './malrules'

export type LineStatus =
  | 'ok' // equivalent to the original problem
  | 'error' // first line that changes the solution set relative to the previous line
  | 'follows' // equivalent to the previous (already wrong) line
  | 'parse-error'
  | 'unsupported'

export interface Diagnosis {
  rule: RuleId
  /** Every matching candidate for this rule, the first one is used for the explanation. */
  candidate?: MalCandidate
  relation: SetRelation
  /** Extra numbers for explanations: lost or gained solutions. */
  lost?: number[]
  gained?: number[]
  /** A value of x where the student's local rewrite gives a different number. */
  counterexample?: { x: number; before: number; after: number }
  /** Other rules that would explain the same step (ambiguity). */
  alternatives: RuleId[]
  /** 'low' when the student jumped several moves at once, so the cause is a best guess. */
  confidence?: 'high' | 'low'
}

export interface LineReport {
  index: number
  text: string
  status: LineStatus
  errorCode?: string
  set?: SolutionSet
  relationToPrevious?: SetRelation
  diagnosis?: Diagnosis
}

export interface TraceRow {
  index: number
  text: string
  /** Per true root: [lhs, rhs, holds] */
  values: { x: number; lhs: number; rhs: number; holds: boolean }[]
}

export interface Report {
  problem: { text: string; set: SolutionSet } | { error: string }
  lines: LineReport[]
  firstError: number | null
  finalCorrect: boolean
  finished: boolean
  trace: TraceRow[]
}

const RULE_PRIORITY: RuleId[] = [
  'neg-distribution',
  'partial-distribution',
  'square-of-sum',
  'fraction-add',
  'cancel-term',
  'lcd-partial',
  'divide-one-term',
  'drop-negative',
  'inverse-operation',
  'transpose-sign',
  'combine-unlike',
]

const ORIENTATION_SAFE = new Set<RuleId>([
  'neg-distribution',
  'partial-distribution',
  'square-of-sum',
  'fraction-add',
  'cancel-term',
  'lcd-partial',
  'transpose-sign',
  'combine-unlike',
])

function rank(r: RuleId): number {
  const i = RULE_PRIORITY.indexOf(r)
  return i === -1 ? 99 : i
}

/** Values of x to trace: the true solutions, or a clearly-inside point for an inequality. */
function samplePoints(s: SolutionSet): number[] {
  if (s.kind === 'finite') return s.roots.slice(0, 2)
  if (s.kind === 'interval') {
    if (Number.isFinite(s.lo) && Number.isFinite(s.hi)) return [(s.lo + s.hi) / 2]
    if (Number.isFinite(s.lo)) return [Math.floor(s.lo) + 1]
    if (Number.isFinite(s.hi)) return [Math.ceil(s.hi) - 1]
    return [0]
  }
  return []
}

function rootsOf(s: SolutionSet): number[] {
  return s.kind === 'finite' ? s.roots : []
}

function hasSquaredUnknownOnly(e: Equation): boolean {
  // Shapes like x^2 = 9, (x - 1)^2 = 4, 2x^2 = 18: one squared term on the x side, nothing else with x.
  const sides: [MathNode, MathNode][] = [
    [e.lhs, e.rhs],
    [e.rhs, e.lhs],
  ]
  return sides.some(([a, b]) => {
    if (hasX(b)) return false
    const xTerms = terms(a).filter((t) => hasX(t.node))
    if (xTerms.length !== 1) return false
    let square = false
    xTerms[0].node.traverse((n) => {
      const m = n as MathNode & { op?: string; args?: MathNode[] }
      if (m.op === '^' && m.args && hasX(m.args[0])) square = true
    })
    return square
  })
}

/** Find a small x where the two expressions differ, avoiding the real solutions so the answer is not hinted. */
function findCounterexample(before: MathNode, after: MathNode, avoid: number[]): Diagnosis['counterexample'] {
  const tries = [2, 3, 1, 4, 5, -1, -2, 10, 6, 7].filter((v) => !avoid.some((r) => close(r, v)))
  for (const x of tries) {
    try {
      const b = evalNode(before, x)
      const a = evalNode(after, x)
      if (Number.isFinite(a) && Number.isFinite(b) && !close(a, b)) return { x, before: b, after: a }
    } catch {
      // try the next value
    }
  }
  return undefined
}

/** Explain why `student` (solution set `sSet`) does not follow from `prev`. */
export function diagnoseStep(prev: Line, student: Line, prevSet: SolutionSet, sSet: SolutionSet): Diagnosis {
  const relation = compareSets(prevSet, sSet)
  const lost = rootsOf(prevSet).filter((r) => !rootsOf(sSet).some((s) => close(r, s)))
  const gained = rootsOf(sSet).filter((r) => !rootsOf(prevSet).some((s) => close(r, s)))

  // Inequalities: same boundary but the opposite direction means the sign was not flipped
  // (dividing/multiplying by a negative) or was flipped when it should not have been.
  if (prevSet.kind === 'interval' && sSet.kind === 'interval') {
    const pb = Number.isFinite(prevSet.lo) ? prevSet.lo : prevSet.hi
    const sb = Number.isFinite(sSet.lo) ? sSet.lo : sSet.hi
    const prevUp = Number.isFinite(prevSet.lo)
    const sUp = Number.isFinite(sSet.lo)
    if (Number.isFinite(pb) && Number.isFinite(sb) && close(pb, sb) && prevUp !== sUp) {
      return { rule: 'inequality-flip', relation, lost, gained, alternatives: [] }
    }
  }

  const studentEq = student.equations.length === 1 ? student.equations[0] : null
  const scored: { c: MalCandidate; score: number }[] = []
  for (const eqn of prev.equations) {
    const rel = eqn.rel ?? '='
    for (const raw of malCandidates(eqn)) {
      // For inequalities keep only rules that leave each side on its own side of the relation.
      if (rel !== '=' && !ORIENTATION_SAFE.has(raw.rule)) continue
      const c = rel === '=' ? raw : { ...raw, equation: { ...raw.equation, rel } }
      if (studentEq && !plausible(c, studentEq)) continue
      const cs = solveEquation(c.equation)
      if (cs.kind === 'unsupported') continue
      if (compareSets(cs, sSet) === 'equal') scored.push({ c, score: studentEq ? sideScore(c.equation, studentEq) : 0 })
    }
  }
  // Prefer the hypothesis whose sides look like what the student actually wrote, then the more specific rule.
  scored.sort((a, b) => b.score - a.score || rank(a.c.rule) - rank(b.c.rule))
  const matches = scored.map((s) => s.c)
  if (matches.length === 0) {
    // Set-relation fallbacks: solutions lost or gained by a legal-looking move.
    if (relation === 'lost' && prev.equations.length === 1 && rootsOf(sSet).length > 0) {
      const rule: RuleId = hasSquaredUnknownOnly(prev.equations[0]) ? 'sqrt-no-pm' : 'divide-by-variable'
      return { rule, relation, lost, gained, alternatives: [] }
    }
    if (relation === 'gained') {
      return { rule: 'extraneous', relation, lost, gained, alternatives: [] }
    }
    return { rule: 'slip', relation, lost, gained, alternatives: [] }
  }
  const best = matches[0]
  const alternatives = [...new Set(matches.map((m) => m.rule))].filter((r) => r !== best.rule)
  const counterexample =
    best.before && best.after ? findCounterexample(best.before, best.after, rootsOf(prevSet)) : undefined
  const confidence = isJump(prev, student) ? 'low' : 'high'
  return { rule: best.rule, candidate: best, relation, lost, gained, counterexample, alternatives, confidence }
}

/** How many sides of the candidate match the student's sides (0–2), allowing the sides to be swapped. */
function sideScore(c: Equation, s: Equation): number {
  const direct = Number(sameExpression(c.lhs, s.lhs)) + Number(sameExpression(c.rhs, s.rhs))
  const swapped = Number(sameExpression(c.lhs, s.rhs)) + Number(sameExpression(c.rhs, s.lhs))
  return Math.max(direct, swapped)
}

/** Reject hypotheses contradicted by what the student wrote. */
function plausible(c: MalCandidate, s: Equation): boolean {
  if (c.moved) {
    // A term that "moved without changing sign" cannot still be sitting on its original side.
    const stillThere = terms(s[c.moved.from]).some((t) =>
      sameExpression(parseSigned(t.sign, t.node), c.moved!.term),
    )
    if (stillThere) return false
  }
  return true
}

function parseSigned(sign: 1 | -1, node: MathNode): MathNode {
  return sign < 0 ? parse(`-(${node.toString()})`) : node
}

/**
 * A "jump" is a line that states the final answer straight after an equation that needed
 * more than one move. The evidence for a specific misconception is then weaker.
 */
function isJump(prev: Line, student: Line): boolean {
  if (!isExplicitAnswer(student)) return false
  return prev.equations.some((e) => {
    const xTerms = [...terms(e.lhs), ...terms(e.rhs)].filter((t) => hasX(t.node))
    const constTerms = [...terms(e.lhs), ...terms(e.rhs)].filter((t) => !hasX(t.node))
    return xTerms.length + constTerms.length > 2
  })
}

function safeParse(text: string): { line?: Line; error?: string } {
  try {
    return { line: parseLine(text) }
  } catch (e) {
    return { error: e instanceof InputError ? e.message : 'syntax' }
  }
}

function evalSide(n: MathNode, x: number): number {
  try {
    return evalNode(n, x)
  } catch {
    return Number.NaN
  }
}

/** Check a full worked solution, line by line. */
export function checkWork(problemText: string, lineTexts: string[]): Report {
  const p = safeParse(problemText)
  const texts = lineTexts.map((t) => t.trim()).filter(Boolean)
  if (!p.line) {
    return { problem: { error: p.error ?? 'syntax' }, lines: [], firstError: null, finalCorrect: false, finished: false, trace: [] }
  }
  const problemSet = solveLine(p.line)
  const lines: LineReport[] = []
  let prevLine: Line = p.line
  let prevSet: SolutionSet = problemSet
  let firstError: number | null = null
  let lastGood: Line | null = null
  let lastSet: SolutionSet | null = null

  texts.forEach((text, index) => {
    const parsed = safeParse(text)
    if (!parsed.line) {
      lines.push({ index, text, status: 'parse-error', errorCode: parsed.error })
      return
    }
    const set = solveLine(parsed.line)
    if (set.kind === 'unsupported') {
      lines.push({ index, text, status: 'unsupported', set })
      return
    }
    const relationToPrevious = compareSets(prevSet, set)
    const relationToProblem = compareSets(problemSet, set)
    let status: LineStatus
    let diagnosis: Diagnosis | undefined
    if (relationToPrevious === 'equal') {
      status = relationToProblem === 'equal' ? 'ok' : 'follows'
    } else {
      status = 'error'
      diagnosis = diagnoseStep(prevLine, parsed.line, prevSet, set)
      if (firstError === null) firstError = index
    }
    lines.push({ index, text, status, set, relationToPrevious, diagnosis })
    prevLine = parsed.line
    prevSet = set
    lastGood = parsed.line
    lastSet = set
  })

  const finished = lastGood !== null && isExplicitAnswer(lastGood)
  const finalCorrect = finished && lastSet !== null && compareSets(problemSet, lastSet) === 'equal'

  // Truth tracer: evaluate every line at each true solution of the problem.
  const trueRoots = samplePoints(problemSet)
  const trace: TraceRow[] = []
  const allLines = [{ text: p.line.text, line: p.line }, ...texts.map((t) => ({ text: t, line: safeParse(t).line }))]
  allLines.forEach((entry, i) => {
    if (!entry.line) return
    const eqn = entry.line.equations
    const values = trueRoots.map((x) => {
      // A disjunction holds if any of its equations holds.
      let best = { x, lhs: Number.NaN, rhs: Number.NaN, holds: false }
      for (const e of eqn) {
        const lhs = evalSide(e.lhs, x)
        const rhs = evalSide(e.rhs, x)
        const holds = relHolds(lhs, rhs, e.rel)
        if (holds || Number.isNaN(best.lhs)) best = { x, lhs, rhs, holds }
        if (holds) break
      }
      return best
    })
    trace.push({ index: i - 1, text: entry.text, values })
  })

  return {
    problem: { text: p.line.text, set: problemSet },
    lines,
    firstError,
    finalCorrect,
    finished,
    trace,
  }
}
