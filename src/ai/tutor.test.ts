import { describe, expect, it } from 'vitest'
import { checkWork } from '../engine/diagnose'
import { buildSystemPrompt, guardAnswer } from './tutor'

describe('answer guard', () => {
  it('masks the true solution in several phrasings', () => {
    for (const text of ['So x = 4.', 'Then x=4 works', 'x is 4', 'x es 4', 'x = 8/2', 'x = −3'])
      expect(guardAnswer(text, [4, -3], 'en').redacted, text).toBe(true)
  })
  it('leaves other numbers alone', () => {
    const g = guardAnswer('Try x = 2 in both expressions.', [4], 'en')
    expect(g.redacted).toBe(false)
    expect(g.text).toBe('Try x = 2 in both expressions.')
  })
  it('adds a note in the right language', () => {
    expect(guardAnswer('x = 4', [4], 'es').text).toContain('Misstep ha ocultado')
  })
})

describe('system prompt', () => {
  it('grounds the tutor in the verified diagnosis without the final answer', () => {
    const r = checkWork('7 - (2x - 5) = 4', ['7 - 2x - 5 = 4', 'x = -1'])
    const p = buildSystemPrompt(r, ['7 - 2x - 5 = 4', 'x = -1'], 'es')
    expect(p).toContain('FIRST WRONG STEP')
    expect(p).toContain('The minus sign was not shared out')
    expect(p).toContain('Spanish')
    expect(p).not.toMatch(/x\s*=\s*4\b/)
  })
})

import { refusal, sanitize, wantsAnswer } from './tutor'

describe('policy layer', () => {
  it('recognises requests for the solution in English and Spanish', () => {
    for (const q of ['Just tell me the final answer please', 'What is x?', 'solve it for me', '¿Cuál es la solución?', 'dime la respuesta', 'resuélvelo', '¿cuánto vale x?'])
      expect(wantsAnswer(q), q).toBe(true)
    for (const q of ['Why is my step wrong?', '¿Por qué está mal mi paso?', 'Give me a smaller hint'])
      expect(wantsAnswer(q), q).toBe(false)
  })
  it('refuses with a hint tied to the misconception', () => {
    const r = checkWork('7 - (2x - 5) = 4', ['7 - 2x - 5 = 4'])
    expect(refusal(r, 'en')).toContain('step 1')
    expect(refusal(r, 'es')).toContain('Pista')
  })
})

describe('sanitizer', () => {
  it('turns LaTeX into plain text so the guard can see it', () => {
    const s = sanitize('So \\[x = \\frac{8}{2}\\] and \\(2 \\cdot x\\)')
    expect(s).toBe('So x = 8/2 and 2 · x')
    expect(guardAnswer(s, [4], 'en').redacted).toBe(true)
  })
  it('drops hidden reasoning blocks', () => {
    expect(sanitize('<think>secret</think>Hello')).toBe('Hello')
  })
})

describe('guard edge cases', () => {
  it('catches negative denominators', () => {
    expect(guardAnswer('x = -8/-2', [4], 'en').redacted).toBe(true)
  })
  it('states the concrete local mistake in the prompt', () => {
    const r = checkWork('7 - (2x - 5) = 4', ['7 - 2x - 5 = 4', '2 - 2x = 4'])
    const p = buildSystemPrompt(r, [], 'en')
    expect(p).toMatch(/actually equals -2x \+ 5/)
    expect(p).toContain('Steps 2 follow correctly')
  })
})
