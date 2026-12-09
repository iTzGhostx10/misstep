import { useEffect, useRef, useState } from 'react'
import type { ChatCompletionMessageParam, MLCEngineInterface } from '@mlc-ai/web-llm'
import type { Lang } from '../engine/content'
import type { Report } from '../engine/diagnose'
import { MODEL_LABEL, askTutor, buildSystemPrompt, guardAnswer, loadTutor, refusal, sanitize, tutorLoading, wantsAnswer, webgpuSupported } from '../ai/tutor'

type Phase = 'checking' | 'unsupported' | 'idle' | 'loading' | 'ready' | 'error'
interface Msg {
  role: 'user' | 'assistant'
  text: string
  redacted?: boolean
}

const T = {
  en: {
    title: 'Ask the AI tutor',
    badge: 'optional · on-device',
    intro:
      'Ask follow-up questions in your own words. A small open model runs privately in your browser with WebGPU: nothing you type leaves your device. It only explains. The step check above comes from Misstep’s exact engine, and the tutor will not give you the final answer.',
    load: 'Load the AI tutor (about 2.3 GB, downloaded once)',
    loading: 'Downloading and starting the model…',
    unsupported: 'Your browser does not support WebGPU, so the AI tutor is not available here. Everything else in Misstep works normally.',
    needs: 'Needs a recent browser with WebGPU and a GPU with about 4 GB of memory.',
    error: 'The AI tutor could not start on this device.',
    retry: 'Try again',
    chipsError: ['Why is my step wrong?', 'Give me a smaller hint', 'Explain it with a different example'],
    chipsOk: ['Why is each of my steps valid?', 'What should I check before the final answer?'],
    placeholder: 'Ask a question…',
    send: 'Ask',
    you: 'You',
    tutor: 'Tutor',
    note: 'AI answers can be wrong. Misstep checks them so they never reveal the final answer.',
    model: 'Model',
    thinking: '…',
  },
  es: {
    title: 'Pregunta al tutor de IA',
    badge: 'opcional · en tu equipo',
    intro:
      'Haz preguntas con tus palabras. Un modelo abierto pequeño funciona en privado en tu navegador con WebGPU: nada de lo que escribes sale de tu equipo. Solo explica. La revisión de los pasos la hace el motor exacto de Misstep, y el tutor no te dará la respuesta final.',
    load: 'Cargar el tutor de IA (≈2,3 GB, se descarga una vez)',
    loading: 'Descargando e iniciando el modelo…',
    unsupported: 'Tu navegador no es compatible con WebGPU, así que el tutor de IA no está disponible aquí. El resto de Misstep funciona con normalidad.',
    needs: 'Necesita un navegador reciente con WebGPU y una GPU con unos 4 GB de memoria.',
    error: 'El tutor de IA no se ha podido iniciar en este equipo.',
    retry: 'Reintentar',
    chipsError: ['¿Por qué está mal mi paso?', 'Dame una pista más pequeña', 'Explícamelo con otro ejemplo'],
    chipsOk: ['¿Por qué es válido cada paso?', '¿Qué debo comprobar antes de la respuesta final?'],
    placeholder: 'Escribe una pregunta…',
    send: 'Preguntar',
    you: 'Tú',
    tutor: 'Tutor',
    note: 'La IA puede equivocarse. Misstep revisa sus respuestas para que nunca revelen la solución final.',
    model: 'Modelo',
    thinking: '…',
  },
}

export function Tutor({ report, steps, lang }: { report: Report; steps: string[]; lang: Lang }) {
  const t = T[lang]
  const [phase, setPhase] = useState<Phase>('checking')
  const [progress, setProgress] = useState<{ text: string; value: number }>({ text: '', value: 0 })
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const engine = useRef<MLCEngineInterface | null>(null)
  const listRef = useRef<HTMLOListElement>(null)

  // The conversation belongs to one piece of work: reset it when the work changes.
  const workKey = `${'text' in report.problem ? report.problem.text : ''}|${report.lines.map((l) => l.text).join('|')}|${lang}`
  useEffect(() => {
    setMsgs([])
  }, [workKey])

  useEffect(() => {
    let alive = true
    const pending = tutorLoading()
    if (pending) {
      // A load is already running or finished (for example a preload): just wait for it.
      setPhase('loading')
      pending
        .then((e) => {
          engine.current = e
          if (alive) setPhase('ready')
        })
        .catch(() => alive && setPhase('error'))
    } else {
      webgpuSupported().then((ok) => {
        if (alive) setPhase((p) => (p === 'checking' ? (ok ? 'idle' : 'unsupported') : p))
      })
    }
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    listRef.current?.lastElementChild?.scrollIntoView({ block: 'nearest' })
  }, [msgs])

  const start = async () => {
    setPhase('loading')
    try {
      engine.current = await loadTutor((r) => setProgress({ text: r.text, value: r.progress }))
      setPhase('ready')
    } catch (e) {
      console.error(e)
      setPhase('error')
    }
  }

  const roots = 'set' in report.problem && report.problem.set.kind === 'finite' ? report.problem.set.roots : []

  const ask = async (q: string) => {
    const question = q.trim()
    if (!question || !engine.current || busy) return
    setInput('')
    setBusy(true)
    const history: ChatCompletionMessageParam[] = [
      { role: 'system', content: buildSystemPrompt(report, steps, lang) },
      ...msgs.map((m) => ({ role: m.role, content: m.text }) as ChatCompletionMessageParam),
      { role: 'user', content: question },
    ]
    if (wantsAnswer(question)) {
      // Policy layer: the model is never asked to produce the solution.
      setMsgs((m) => [...m, { role: 'user', text: question }, { role: 'assistant', text: refusal(report, lang) }])
      setBusy(false)
      return
    }
    setMsgs((m) => [...m, { role: 'user', text: question }, { role: 'assistant', text: '' }])
    let raw = ''
    try {
      for await (const delta of askTutor(engine.current, history)) {
        raw += delta
        const g = guardAnswer(sanitize(raw), roots, lang)
        setMsgs((m) => [...m.slice(0, -1), { role: 'assistant', text: g.text, redacted: g.redacted }])
      }
    } catch (e) {
      console.error(e)
      setMsgs((m) => [...m.slice(0, -1), { role: 'assistant', text: t.error }])
    } finally {
      setBusy(false)
    }
  }

  const chips = report.firstError !== null ? t.chipsError : t.chipsOk

  return (
    <section className="tutor" aria-labelledby="tutor-title">
      <header className="tutor__head">
        <h3 id="tutor-title">{t.title}</h3>
        <span className="pill pill--accent">{t.badge}</span>
      </header>
      <p className="muted small">{t.intro}</p>

      {phase === 'unsupported' && <p className="note">{t.unsupported}</p>}
      {phase === 'idle' && (
        <div className="tutor__start">
          <button type="button" className="btn btn--accent" onClick={start}>
            {t.load}
          </button>
          <span className="muted small">{t.needs}</span>
        </div>
      )}
      {phase === 'loading' && (
        <div className="tutor__progress" role="status">
          <span>{t.loading}</span>
          <progress max={1} value={progress.value} aria-label={t.loading} />
          <span className="muted small">{progress.text}</span>
        </div>
      )}
      {phase === 'error' && (
        <p className="note">
          {t.error}{' '}
          <button type="button" className="btn btn--ghost btn--sm" onClick={start}>
            {t.retry}
          </button>
        </p>
      )}

      {phase === 'ready' && (
        <>
          {msgs.length > 0 && (
            <ol className="chat" ref={listRef} aria-live="polite">
              {msgs.map((m, i) => (
                <li key={i} className={`chat__msg chat__msg--${m.role}`}>
                  <span className="chat__who">{m.role === 'user' ? t.you : t.tutor}</span>
                  <p>{m.text || t.thinking}</p>
                </li>
              ))}
            </ol>
          )}
          <div className="chips">
            {chips.map((c) => (
              <button key={c} type="button" className="chip" disabled={busy} onClick={() => ask(c)}>
                {c}
              </button>
            ))}
          </div>
          <form
            className="tutor__form"
            onSubmit={(e) => {
              e.preventDefault()
              ask(input)
            }}
          >
            <input value={input} onChange={(e) => setInput(e.target.value)} placeholder={t.placeholder} aria-label={t.placeholder} disabled={busy} />
            <button type="submit" className="btn btn--primary btn--sm" disabled={busy || !input.trim()}>
              {t.send}
            </button>
          </form>
          <p className="muted small">
            {t.note} {t.model}: {MODEL_LABEL}.
          </p>
        </>
      )}
    </section>
  )
}
