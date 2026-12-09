import type { ChatCompletionMessageParam, InitProgressReport, MLCEngineInterface } from '@mlc-ai/web-llm'
import { rationalize, type MathNode } from 'mathjs'
import { RULES, type Lang } from '../engine/content'
import type { Report } from '../engine/diagnose'
import { fmtNum } from '../lib/format'

/** Small multilingual open models that run in the browser through WebGPU. */
// Smaller models (Qwen3 1.7B, Qwen2.5 1.5B) were tested and rejected: they contradicted the
// verified diagnosis or solved the whole equation. Qwen3 4B stayed grounded in our tests.
const MODELS: Record<string, string> = {
  'Qwen3-4B-q4f16_1-MLC': 'Qwen3 4B (Apache-2.0)',
}
const requested = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('model') : null
export const MODEL_ID = requested && requested in MODELS ? requested : 'Qwen3-4B-q4f16_1-MLC'
export const MODEL_LABEL = MODELS[MODEL_ID]
const IS_QWEN3 = MODEL_ID.startsWith('Qwen3')

let enginePromise: Promise<MLCEngineInterface> | null = null

export async function webgpuSupported(): Promise<boolean> {
  const gpu = (navigator as Navigator & { gpu?: { requestAdapter: () => Promise<unknown> } }).gpu
  if (!gpu) return false
  try {
    return (await gpu.requestAdapter()) !== null
  } catch {
    return false
  }
}

/** The pending or finished load, if one was started (used to pick up a preloaded engine). */
export function tutorLoading(): Promise<MLCEngineInterface> | null {
  return enginePromise
}

/** Loads the model once; later calls reuse it. The library itself is loaded only on demand. */
export function loadTutor(onProgress: (r: InitProgressReport) => void): Promise<MLCEngineInterface> {
  if (!enginePromise) {
    enginePromise = import('@mlc-ai/web-llm').then((w) => w.CreateMLCEngine(MODEL_ID, { initProgressCallback: onProgress }))
    enginePromise.catch(() => {
      enginePromise = null
    })
  }
  return enginePromise
}

/** Everything the tutor is allowed to know comes from the exact engine's report. */
export function buildSystemPrompt(report: Report, steps: string[], lang: Lang): string {
  const language = lang === 'es' ? 'Spanish (Spain)' : 'English'
  const lines = report.lines
    .map((l) => {
      const status =
        l.status === 'ok'
          ? 'correct'
          : l.status === 'error'
            ? 'FIRST WRONG STEP: the solution changes here'
            : l.status === 'follows'
              ? 'follows correctly from the earlier mistake'
              : 'could not be read'
      return `  Step ${l.index + 1}: ${l.text}   [${status}]`
    })
    .join('\n')
  const problem = 'text' in report.problem ? report.problem.text : steps[0] ?? ''

  let finding = 'All steps keep the same solutions as the original equation. The work is correct so far.'
  if (report.firstError !== null) {
    const line = report.lines[report.firstError]
    const d = line.diagnosis
    const prev = report.firstError === 0 ? problem : report.lines[report.firstError - 1].text
    if (d) {
      const rule = RULES.en[d.rule]
      const parts = [
        `The first wrong step is step ${line.index + 1}: "${line.text}" (it came from "${prev}"). Every step before it is correct.`,
        `Likely misconception: ${rule.title}. ${rule.what}`,
        `The correct rule: ${rule.principle}${rule.principleTex ? ` (${rule.principleTex.replace(/\\[a-z]+/g, ' ').replace(/[{}]/g, '').replace(/\s+/g, ' ').trim()})` : ''}`,
      ]
      if (d.candidate?.before && d.candidate?.after) {
        const correctLocal = expandSafely(d.candidate.before)
        parts.push(
          `Exactly what went wrong: the student rewrote ${d.candidate.before.toString()} as ${d.candidate.after.toString()}${correctLocal ? `, but ${d.candidate.before.toString()} actually equals ${correctLocal}` : ''}.`,
        )
      }
      if (d.counterexample && d.candidate?.before && d.candidate?.after) {
        parts.push(
          `Counterexample: with x = ${fmtNum(d.counterexample.x)}, ${d.candidate.before.toString()} equals ${fmtNum(d.counterexample.before)}, but the student's version ${d.candidate.after.toString()} equals ${fmtNum(d.counterexample.after)}.`,
        )
      }
      if (d.candidate?.correct) {
        parts.push(`A correct version of this step would be: ${d.candidate.correct.text}. Do not quote it; guide the student to find it.`)
      }
      const later = report.lines.filter((l) => l.status === 'follows').map((l) => l.index + 1)
      if (later.length) parts.push(`Steps ${later.join(', ')} follow correctly from the mistake; they are not new errors.`)
      if (d.confidence === 'low') parts.push('The student skipped several moves, so this cause is a best guess. Encourage writing intermediate steps.')
      finding = parts.join('\n')
    }
  }

  return [
    "You are Misstep's algebra tutor, talking directly to the student (say \"you\"). An exact symbolic engine has already checked the student's work. Its findings below are verified facts: rely on them and never contradict them.",
    'Rules:',
    '1. Never state the final solution of the equation and never solve the whole equation for the student.',
    '2. Explain briefly, then ask at most one guiding question.',
    "3. Refer to the student's own expressions.",
    '4. At most 90 words, plain text, no LaTeX, no headings, no lists. Write maths inline, like 2x - 5.',
    `5. Always answer in ${language}.`,
    '6. If the student asks for the answer, kindly decline and give a smaller hint instead.',
    '',
    'Example of the style wanted (for a different problem):',
    'Student: Why is my step wrong?',
    'Tutor: In step 1 you moved +3 to the right side but it stayed +3. Removing +3 from the left means subtracting 3 from both sides, so the right side changes too. What do you get on the right if you subtract 3 from 11?',
    '',
    `Equation: ${problem}`,
    "Student's steps:",
    lines || '  (no steps yet)',
    '',
    'Verified findings:',
    finding,
  ].join('\n')
}

/** Requests for the solution are answered by policy, without calling the model. */
export function wantsAnswer(q: string): boolean {
  return /\b(final answer|the answer|solution|solve (it|this|for me)|what is x|tell me x)\b|cu[aá]l es (la )?(respuesta|soluci[oó]n)|dime (la )?(respuesta|soluci[oó]n|x)|resu[eé]lve(lo|la|me)?\b|cu[aá]nto (vale|es) x/i.test(q)
}

export function refusal(report: Report, lang: Lang): string {
  const line = report.firstError !== null ? report.lines[report.firstError] : null
  const hint = line?.diagnosis ? RULES[lang][line.diagnosis.rule].hint : null
  if (lang === 'es') {
    return hint
      ? `No te voy a dar la solución: aprenderás más si llegas tú. Vuelve al paso ${line!.index + 1}. Pista: ${hint}`
      : 'No te voy a dar la solución: aprenderás más si llegas tú. Sigue paso a paso y comprueba cada línea con «Revisar mis pasos».'
  }
  return hint
    ? `I won't give you the solution: you'll learn more by reaching it yourself. Go back to step ${line!.index + 1}. Hint: ${hint}`
    : "I won't give you the solution: you'll learn more by reaching it yourself. Keep going one step at a time and check each line."
}

/** Turn LaTeX-ish model output into readable plain text. */
export function sanitize(text: string): string {
  return text
    .replace(/<think>[\s\S]*?(<\/think>|$)/g, '')
    .replace(/\\d?frac\{([^{}]*)\}\{([^{}]*)\}/g, '($1)/($2)')
    .replace(/\\(left|right)/g, '')
    .replace(/\\(cdot|times)/g, '·')
    .replace(/\\text\{([^{}]*)\}/g, '$1')
    .replace(/\\\[|\\\]|\\\(|\\\)|\$\$?/g, '')
    .replace(/\\[a-zA-Z]+/g, '')
    .replace(/\(([-−]?\d+(?:[.,]\d+)?)\)/g, '$1')
    .replace(/\*\*/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

const NUM = String.raw`([-−]?\d+(?:[.,]\d+)?(?:\s*/\s*[-−]?\d+)?)`

function parseNum(s: string): number {
  const t = s.replace(/\s+/g, '').replace(',', '.').replace(/−/g, '-')
  if (t.includes('/')) {
    const [a, b] = t.split('/').map(Number)
    return a / b
  }
  return Number(t)
}

/**
 * Responsible-use guard: the model must not leak the final answer.
 * Any "x = <true solution>" (or "x es/is <true solution>") is masked before it is shown.
 */
export function guardAnswer(text: string, roots: number[], lang: Lang): { text: string; redacted: boolean } {
  if (roots.length === 0) return { text, redacted: false }
  let redacted = false
  const re = new RegExp(String.raw`\bx\s*(=|is|es|equals|vale|es igual a)\s*${NUM}`, 'gi')
  const out = text.replace(re, (m, verb: string, num: string) => {
    const v = parseNum(num.replace('−', '-'))
    if (roots.some((r) => Math.abs(r - v) < 1e-6)) {
      redacted = true
      return `x ${verb} …`
    }
    return m
  })
  if (!redacted) return { text, redacted }
  const note =
    lang === 'es'
      ? '\n\n(Misstep ha ocultado la solución final: intenta llegar tú.)'
      : '\n\n(Misstep hid the final answer: try to reach it yourself.)'
  return { text: out + note, redacted }
}

export async function* askTutor(
  engine: MLCEngineInterface,
  messages: ChatCompletionMessageParam[],
): AsyncGenerator<string> {
  const stream = await engine.chat.completions.create({
    messages,
    stream: true,
    temperature: 0.3,
    max_tokens: 220,
    ...(IS_QWEN3 ? { extra_body: { enable_thinking: false } } : {}),
  })
  for await (const chunk of stream) {
    const delta = chunk.choices[0]?.delta?.content
    if (delta) yield delta
  }
}

function expandSafely(n: MathNode): string | null {
  try {
    return rationalize(n).toString().replace(/\s*\*\s*/g, '').replace(/\s+/g, ' ')
  } catch {
    return null
  }
}
