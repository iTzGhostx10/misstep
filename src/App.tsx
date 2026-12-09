import { useEffect, useMemo, useRef, useState } from 'react'
import 'katex/dist/katex.min.css'
import './App.css'
import { RULES, UI, type Lang } from './engine/content'
import { checkWork, type Report } from './engine/diagnose'
import type { RuleId } from './engine/malrules'
import { EXAMPLES, practiceFor } from './engine/practice'
import { DiagnosisCard, Practice, TraceTable } from './components/Feedback'
import { Tex } from './components/Tex'
import { Tutor } from './components/Tutor'
import { ClassView } from './components/ClassView'
import { loadTutor } from './ai/tutor'
import { lineTex, setTex } from './lib/format'
import { appendLog, clearLog, decodeShare, encodeShare, readLog, toCsv, type LogEntry } from './lib/storage'

const initialLang: Lang = navigator.language?.toLowerCase().startsWith('es') ? 'es' : 'en'

// `?preloadTutor` starts loading the on-device model immediately (used for demos and classrooms).
if (new URLSearchParams(window.location.search).has('preloadTutor')) {
  loadTutor(() => {}).catch(() => {})
}

function useInitialWork() {
  const shared = decodeShare(window.location.hash)
  if (shared) return { problem: shared.problem, steps: shared.steps.length ? shared.steps : [''] }
  const ex = EXAMPLES[0]
  return { problem: ex.problem, steps: [...ex.steps] }
}

export default function App() {
  const init = useMemo(useInitialWork, [])
  const [lang, setLang] = useState<Lang>(initialLang)
  const [problem, setProblem] = useState(init.problem)
  const [steps, setSteps] = useState<string[]>(init.steps)
  const [checked, setChecked] = useState(false)
  const [largeText, setLargeText] = useState(false)
  const [practice, setPractice] = useState<string[] | null>(null)
  const [log, setLog] = useState<LogEntry[]>(readLog)
  const [toast, setToast] = useState<string | null>(null)
  const inputs = useRef<(HTMLInputElement | null)[]>([])
  const feedbackRef = useRef<HTMLDivElement>(null)
  const t = UI[lang]
  const orWord = lang === 'es' ? 'o' : 'or'

  useEffect(() => {
    document.documentElement.lang = lang
  }, [lang])
  useEffect(() => {
    document.documentElement.classList.toggle('large-text', largeText)
  }, [largeText])

  const report: Report | null = useMemo(() => (checked ? checkWork(problem, steps) : null), [checked, problem, steps])

  const runCheck = () => {
    setChecked(true)
    setPractice(null)
    const r = checkWork(problem, steps)
    if (r.firstError !== null) {
      const line = r.lines[r.firstError]
      if (line.diagnosis) {
        setLog(appendLog({ at: new Date().toISOString(), rule: line.diagnosis.rule, problem, step: line.text }))
      }
    }
    requestAnimationFrame(() => feedbackRef.current?.focus({ preventScroll: false }))
  }

  const loadWork = (p: string, s: string[]) => {
    setProblem(p)
    setSteps(s.length ? s : [''])
    setChecked(false)
    setPractice(null)
    history.replaceState(null, '', window.location.pathname)
    requestAnimationFrame(() => inputs.current[0]?.focus())
  }

  const updateStep = (i: number, v: string) => setSteps((s) => s.map((x, k) => (k === i ? v : x)))
  const addStep = (after?: number) => {
    setSteps((s) => {
      const at = after === undefined ? s.length : after + 1
      return [...s.slice(0, at), '', ...s.slice(at)]
    })
    requestAnimationFrame(() => inputs.current[after === undefined ? steps.length : after + 1]?.focus())
  }
  const removeStep = (i: number) => setSteps((s) => (s.length === 1 ? [''] : s.filter((_, k) => k !== i)))

  const onStepKey = (i: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault()
      runCheck()
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (i === steps.length - 1) addStep(i)
      else inputs.current[i + 1]?.focus()
    } else if (e.key === 'Backspace' && steps[i] === '' && steps.length > 1) {
      e.preventDefault()
      removeStep(i)
      requestAnimationFrame(() => inputs.current[Math.max(0, i - 1)]?.focus())
    } else if (e.key === 'ArrowUp' && i > 0) {
      inputs.current[i - 1]?.focus()
    } else if (e.key === 'ArrowDown' && i < steps.length - 1) {
      inputs.current[i + 1]?.focus()
    }
  }

  const share = async () => {
    const url = `${window.location.origin}${window.location.pathname}${encodeShare(problem, steps.filter(Boolean))}`
    try {
      await navigator.clipboard.writeText(url)
      setToast(t.copied)
    } catch {
      window.prompt(t.share, url)
    }
    setTimeout(() => setToast(null), 1800)
  }

  const exportCsv = () => {
    const blob = new Blob([toCsv(log)], { type: 'text/csv' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = 'misstep-log.csv'
    a.click()
    URL.revokeObjectURL(a.href)
  }

  const counts = useMemo(() => {
    const m = new Map<RuleId, number>()
    for (const e of log) m.set(e.rule, (m.get(e.rule) ?? 0) + 1)
    return [...m.entries()].sort((a, b) => b[1] - a[1])
  }, [log])
  const maxCount = counts[0]?.[1] ?? 1

  // checkWork skips empty lines; map visual step positions to report lines and back.
  const reportIndexOf: (number | undefined)[] = []
  const visualIndexOf: number[] = []
  steps.forEach((s, i) => {
    if (s.trim()) {
      reportIndexOf[i] = visualIndexOf.length
      visualIndexOf.push(i)
    }
  })
  const stepNumber = (reportIdx: number) => (visualIndexOf[reportIdx] ?? reportIdx) + 1

  const problemTex = lineTex(problem, orWord)
  const problemSet = report && 'set' in report.problem ? report.problem.set : null
  const errLine = report?.firstError != null ? report.lines[report.firstError] : null
  const errPrev = report && report.firstError != null ? (report.firstError === 0 ? problem : report.lines[report.firstError - 1].text) : ''

  return (
    <div className="app">
      <a className="skip" href="#feedback">
        {lang === 'es' ? 'Saltar a la revisión' : 'Skip to feedback'}
      </a>
      <header className="topbar">
        <div className="brand">
          <svg viewBox="0 0 64 64" aria-hidden="true" className="brand__mark">
            <path d="M8 48 L22 34 L32 41 L52 14" fill="none" stroke="currentColor" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="32" cy="41" r="7" className="brand__dot" />
          </svg>
          <span className="brand__name">Misstep</span>
        </div>
        <div className="topbar__tools">
          <button type="button" className="btn btn--ghost btn--sm" aria-pressed={largeText} onClick={() => setLargeText((v) => !v)}>
            {t.largeText}
          </button>
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => setLang(lang === 'es' ? 'en' : 'es')} lang={lang === 'es' ? 'en' : 'es'}>
            {t.language}
          </button>
        </div>
      </header>

      <section className="hero">
        <h1>{lang === 'es' ? 'Encuentra el paso en el que se torció.' : 'Find the step where it went wrong.'}</h1>
        <p className="lead">{t.tagline}</p>
      </section>

      <main className="grid">
        <section className="notebook" aria-labelledby="work-title">
          <div className="notebook__head">
            <h2 id="work-title">{lang === 'es' ? 'Tu trabajo' : 'Your work'}</h2>
            <label className="examples">
              <span>{t.examples}</span>
              <select
                value=""
                onChange={(e) => {
                  const ex = EXAMPLES.find((x) => x.id === e.target.value)
                  if (ex) loadWork(ex.problem, ex.steps)
                }}
              >
                <option value="" disabled>
                  —
                </option>
                {EXAMPLES.map((ex) => (
                  <option key={ex.id} value={ex.id}>
                    {ex.label[lang]}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="field field--problem">
            <label htmlFor="problem">{t.problem}</label>
            <input
              id="problem"
              value={problem}
              onChange={(e) => {
                setProblem(e.target.value)
                setPractice(null)
              }}
              autoComplete="off"
              spellCheck={false}
              inputMode="text"
            />
            <div className="preview" aria-hidden="true">
              {problemTex ? <Tex tex={problemTex} /> : <span className="muted">{problem ? t.errors.syntax : ''}</span>}
            </div>
          </div>

          <ol className="steps" aria-label={t.steps}>
            {steps.map((s, i) => {
              const k = reportIndexOf[i]
              const st = report && k !== undefined ? report.lines[k] : undefined
              const tex = lineTex(s, orWord)
              const stateClass = st ? `is-${st.status}` : ''
              const stateLabel =
                st?.status === 'ok'
                  ? `✓ ${t.statusOk}`
                  : st?.status === 'error'
                    ? `✗ ${t.statusError}`
                    : st?.status === 'follows'
                      ? `↳ ${t.statusFollows}`
                      : st?.status === 'parse-error'
                        ? `? ${t.statusParse}`
                        : st?.status === 'unsupported'
                          ? `? ${t.statusUnsupported}`
                          : ''
              return (
                <li key={i} className={`step ${stateClass}`}>
                  <span className="step__n" aria-hidden="true">
                    {i + 1}
                  </span>
                  <div className="step__body">
                    <input
                      ref={(el) => {
                        inputs.current[i] = el
                      }}
                      value={s}
                      onChange={(e) => updateStep(i, e.target.value)}
                      onKeyDown={(e) => onStepKey(i, e)}
                      placeholder={t.stepPlaceholder}
                      aria-label={`${lang === 'es' ? 'Paso' : 'Step'} ${i + 1}`}
                      aria-describedby={stateLabel ? `st-${i}` : undefined}
                      autoComplete="off"
                      spellCheck={false}
                    />
                    <div className="step__meta">
                      <span className="preview">{tex && s.trim() ? <Tex tex={tex} /> : null}</span>
                      {stateLabel && (
                        <span id={`st-${i}`} className="step__state">
                          {stateLabel}
                          {st?.status === 'parse-error' && st.errorCode ? ` · ${t.errors[st.errorCode] ?? ''}` : ''}
                        </span>
                      )}
                    </div>
                  </div>
                  <button type="button" className="step__del" aria-label={`${lang === 'es' ? 'Quitar paso' : 'Remove step'} ${i + 1}`} onClick={() => removeStep(i)}>
                    ×
                  </button>
                </li>
              )
            })}
          </ol>

          <div className="actions">
            <button type="button" className="btn btn--ghost" onClick={() => addStep()}>
              + {t.addStep}
            </button>
            <button type="button" className="btn btn--primary" onClick={runCheck}>
              {t.check}
            </button>
          </div>
          <p className="help">{t.syntaxHelp}</p>
          <p className="help help--keys">
            {lang === 'es' ? 'Intro: siguiente paso · Ctrl+Intro: revisar' : 'Enter: next step · Ctrl+Enter: check'}
          </p>
        </section>

        <section className="feedback" id="feedback" aria-labelledby="fb-title" tabIndex={-1} ref={feedbackRef}>
          <h2 id="fb-title">{t.resultTitle}</h2>
          <div aria-live="polite">
            {!report && (
              <div className="empty">
                <p>
                  {lang === 'es'
                    ? 'Escribe una ecuación y tus pasos, uno por línea, y pulsa «Revisar mis pasos». Misstep no te da la respuesta: te dice dónde mirar y por qué.'
                    : 'Type an equation and your steps, one per line, then press “Check my steps”. Misstep will not hand you the answer: it tells you where to look, and why.'}
                </p>
              </div>
            )}

            {report && 'error' in report.problem && <p className="banner banner--bad">{t.errors[report.problem.error] ?? t.errors.syntax}</p>}

            {report && problemSet && (
              <>
                {report.firstError === null ? (
                  <p className={`banner ${report.finished ? 'banner--ok' : 'banner--soft'}`}>
                    {report.finished && report.finalCorrect ? t.allGood : report.lines.length ? t.allGoodUnfinished : t.stepPlaceholder}
                  </p>
                ) : (
                  <p className="banner banner--bad">
                    {t.firstErrorAt(stepNumber(report.firstError))} {report.finished && !report.finalCorrect ? t.finalWrong : ''}
                  </p>
                )}

                {errLine?.diagnosis && (
                  <DiagnosisCard
                    d={errLine.diagnosis}
                    line={errLine}
                    stepNumber={stepNumber(errLine.index)}
                    prevText={errPrev}
                    lang={lang}
                    t={t}
                    onPractice={() => setPractice(practiceFor(errLine.diagnosis!.rule, 3))}
                  />
                )}

                <Tutor report={report} steps={steps} lang={lang} />

                {practice && (
                  <Practice
                    items={practice}
                    t={t}
                    onLoad={(p) => loadWork(p, [''])}
                  />
                )}

                <details className="panel">
                  <summary>{t.traceTitle}</summary>
                  <TraceTable report={report} t={t} lang={lang} />
                  <p className="muted small">
                    {t.solutionIs}:{' '}
                    <Tex tex={setTex(problemSet, { noSolution: t.noSolution, allReals: t.allReals, or: orWord })} />
                  </p>
                </details>

              </>
            )}
          </div>

          <details className="panel log">
            <summary>
              {t.log} {log.length ? <span className="pill">{log.length}</span> : null}
            </summary>
            {counts.length === 0 ? (
              <p className="muted">{t.logEmpty}</p>
            ) : (
              <>
                <ul className="bars">
                  {counts.map(([rule, n]) => (
                    <li key={rule}>
                      <span className="bars__label">{RULES[lang][rule].title}</span>
                      <span className="bars__track" aria-hidden="true">
                        <span className="bars__fill" style={{ width: `${(100 * n) / maxCount}%` }} />
                      </span>
                      <span className="bars__n">{n}</span>
                    </li>
                  ))}
                </ul>
                <div className="actions actions--start">
                  <button type="button" className="btn btn--ghost btn--sm" onClick={exportCsv}>
                    {t.exportCsv}
                  </button>
                  <button
                    type="button"
                    className="btn btn--ghost btn--sm"
                    onClick={() => {
                      clearLog()
                      setLog([])
                    }}
                  >
                    {t.logClear}
                  </button>
                </div>
              </>
            )}
          </details>

          <ClassView lang={lang} />

          <div className="actions actions--start">
            <button type="button" className="btn btn--ghost btn--sm" onClick={share}>
              {t.share}
            </button>
            {toast && (
              <span className="toast" role="status">
                {toast}
              </span>
            )}
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <p>{t.footer}</p>
        <p>
          <a href="https://github.com/iTzGhostx10/misstep" rel="noreferrer">
            {lang === 'es' ? 'Código abierto en GitHub' : 'Open source on GitHub'}
          </a>
          {' · '}
          <a href="https://github.com/iTzGhostx10/misstep/blob/main/docs/EVALUATION.md" rel="noreferrer">
            {lang === 'es' ? 'Evaluación' : 'Evaluation'}
          </a>
        </p>
      </footer>
    </div>
  )
}
