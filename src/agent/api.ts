/**
 * Misstep's engine as plain-JSON functions for agents (the /agent/ page and other agentic websites).
 *
 * Answer-safety by construction: results never contain the true solutions, the solutions a step
 * lost or gained, or the "correct" version of a wrong step. They contain only what a tutor may say:
 * where the work goes wrong, which misconception explains it, the student's own local rewrite, a
 * numeric counterexample at a value that is not a solution, and a Socratic hint.
 */
import { checkWork } from '../engine/diagnose'
import { practiceFor } from '../engine/practice'
import { RULES, type Lang } from '../engine/content'
import type { RuleId } from '../engine/malrules'

export const RULE_IDS = Object.keys(RULES.en) as RuleId[]

export interface Refusal {
  ok: false
  reason: string
}

export interface Diagnosis {
  ok: true
  stepsChecked: number
  /** 1-based number of the first step that changes the solutions, or null when every step is valid. */
  firstErrorStep: number | null
  firstErrorText: string | null
  /** True when the last step states an explicit answer. Its correctness is in finalAnswerCorrect. */
  finished: boolean
  finalAnswerCorrect: boolean
  misconception: null | {
    id: RuleId
    title: string
    whatHappened: string
    principle: string
    hint: string
    confidence: 'high' | 'low'
    otherPossibleMisconceptions: RuleId[]
  }
  /** The piece of the student's own work that the misconception changed. */
  studentRewrite: { before: string; after: string } | null
  /** A value of x (never a solution) where the student's rewrite changes the number. */
  counterexample: { x: number; before: number; after: number } | null
  note: string
}

const MAX_STEPS = 20
const MAX_LEN = 200

function clean(s: unknown): string {
  return String(s ?? '').slice(0, MAX_LEN).trim()
}

export function diagnose(problem: unknown, steps: unknown, lang: Lang = 'en'): Diagnosis | Refusal {
  const p = clean(problem)
  if (!p) return { ok: false, reason: 'Give the equation or inequality to solve, for example "2(x - 3) = 4x + 2".' }
  if (!Array.isArray(steps) || steps.length === 0) return { ok: false, reason: 'Give at least one step of the student\'s working, one line per step.' }
  if (steps.length > MAX_STEPS) return { ok: false, reason: `At most ${MAX_STEPS} steps can be checked at once.` }
  const lines = steps.map(clean).filter(Boolean)
  const r = checkWork(p, lines)
  if ('error' in r.problem) return { ok: false, reason: `The problem could not be read (${r.problem.error}). Use one "=" or one of <, >, <=, >=, and only the variable x.` }
  const bad = r.lines.find((l) => l.status === 'parse-error' || l.status === 'unsupported')
  if (bad) return { ok: false, reason: `Step ${bad.index + 1} ("${bad.text}") could not be read (${bad.errorCode ?? bad.status}).` }

  const line = r.firstError !== null ? r.lines[r.firstError] : null
  const d = line?.diagnosis
  const text = d ? RULES[lang][d.rule] : null
  const before = d?.candidate?.before?.toString()
  const after = d?.candidate?.after?.toString()
  return {
    ok: true,
    stepsChecked: lines.length,
    firstErrorStep: r.firstError === null ? null : r.firstError + 1,
    firstErrorText: line?.text ?? null,
    finished: r.finished,
    finalAnswerCorrect: r.finalCorrect,
    misconception:
      d && text
        ? {
            id: d.rule,
            title: text.title,
            whatHappened: text.what,
            principle: text.principle,
            hint: text.hint,
            confidence: d.confidence ?? 'high',
            otherPossibleMisconceptions: d.alternatives ?? [],
          }
        : null,
    studentRewrite: before && after ? { before, after } : null,
    counterexample: d?.counterexample ?? null,
    note: 'Solutions are deliberately left out. Guide the student to find and fix the step; do not give the answer.',
  }
}

export function explainMisconception(id: unknown, lang: Lang = 'en') {
  const rule = String(id) as RuleId
  if (!RULE_IDS.includes(rule)) return { ok: false, reason: `Unknown misconception. Use one of: ${RULE_IDS.join(', ')}.` } as Refusal
  const t = RULES[lang][rule]
  return { ok: true, id: rule, title: t.title, whatHappened: t.what, principle: t.principle, hint: t.hint }
}

export function practiceProblems(id: unknown, count: unknown = 3, seed?: number) {
  const rule = String(id) as RuleId
  if (!RULE_IDS.includes(rule)) return { ok: false, reason: `Unknown misconception. Use one of: ${RULE_IDS.join(', ')}.` } as Refusal
  const n = Math.max(1, Math.min(5, Math.floor(Number(count) || 3)))
  return {
    ok: true,
    misconception: rule,
    problems: practiceFor(rule, n, seed ?? Date.now()),
    note: 'Problems only. The student solves them and can check their working with check_work.',
  }
}

export function listMisconceptions(lang: Lang = 'en') {
  return RULE_IDS.map((id) => ({ id, title: RULES[lang][id].title }))
}
