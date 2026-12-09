import { useState } from 'react'
import type { Diagnosis, LineReport, Report } from '../engine/diagnose'
import { RULES, type Lang, type UIText } from '../engine/content'
import { fmtNum, lineTex, nodeTex, numTex, speakable } from '../lib/format'
import { Tex } from './Tex'

function speak(text: string, lang: Lang) {
  if (!('speechSynthesis' in window)) return
  window.speechSynthesis.cancel()
  const u = new SpeechSynthesisUtterance(text)
  u.lang = lang === 'es' ? 'es-ES' : 'en-US'
  u.rate = 0.95
  window.speechSynthesis.speak(u)
}

export function DiagnosisCard({
  d,
  line,
  stepNumber,
  prevText,
  lang,
  t,
  onPractice,
}: {
  d: Diagnosis
  line: LineReport
  stepNumber: number
  prevText: string
  lang: Lang
  t: UIText
  onPractice: () => void
}) {
  const [showCorrect, setShowCorrect] = useState(false)
  const rule = RULES[lang][d.rule]
  const c = d.candidate
  const orWord = lang === 'es' ? 'o' : 'or'
  const prevTex = lineTex(prevText, orWord)
  const lineTexStr = lineTex(line.text, orWord)
  const low = d.confidence === 'low' && d.rule !== 'slip'

  const spoken = [rule.title, rule.what, `${t.askYourself}: ${rule.hint}`].join('. ')

  return (
    <article className={`diagnosis ${low ? 'is-low' : ''}`} aria-labelledby="diag-title">
      <header className="diagnosis__head">
        <p className="eyebrow">
          {t.firstErrorAt(stepNumber)}
          {low && <span className="pill pill--soft">{lang === 'es' ? 'causa probable' : 'likely cause'}</span>}
        </p>
        <h3 id="diag-title">{rule.title}</h3>
        <button type="button" className="btn btn--ghost btn--sm" onClick={() => speak(speakable(spoken, lang), lang)}>
          {t.readAloud}
        </button>
      </header>

      <section>
        <h4>{t.whatHappened}</h4>
        <p>{rule.what}</p>
        {low && (
          <p className="note">
            {lang === 'es'
              ? 'Has hecho varios pasos a la vez, así que esto es una suposición. Escribe los pasos intermedios y Misstep te dirá exactamente cuál falla.'
              : 'You did several moves at once, so this is a best guess. Write the in-between steps and Misstep will point to the exact one.'}
          </p>
        )}
        <div className="moves">
          {prevTex && (
            <div className="move">
              <span className="move__label">{lang === 'es' ? 'Antes' : 'Before'}</span>
              <Tex tex={prevTex} />
            </div>
          )}
          {lineTexStr && (
            <div className="move move--wrong">
              <span className="move__label">{t.yourMove}</span>
              <Tex tex={lineTexStr} />
            </div>
          )}
          {c?.before && c?.after && (
            <div className="move move--zoom">
              <span className="move__label">{lang === 'es' ? 'El detalle' : 'The detail'}</span>
              <Tex tex={`${nodeTex(c.before)} \\;\\longrightarrow\\; ${nodeTex(c.after)}`} />
            </div>
          )}
        </div>
      </section>

      {d.counterexample && c?.before && c?.after && (
        <section>
          <h4>{t.whyWrong}</h4>
          <p className="counter">
            {t.counterexample(fmtNum(d.counterexample.x))}{' '}
            <Tex tex={`${nodeTex(c.before)} = ${numTex(d.counterexample.before)}`} />, {t.butYouWrote}{' '}
            <Tex tex={`${nodeTex(c.after)} = ${numTex(d.counterexample.after)}`} />.
          </p>
        </section>
      )}

      {(d.lost?.length || d.gained?.length) && (d.rule === 'sqrt-no-pm' || d.rule === 'divide-by-variable' || d.rule === 'extraneous') ? (
        <section>
          <h4>{t.whyWrong}</h4>
          {d.lost?.length ? <p>{t.lost(d.lost.map(fmtNum).join(', '))}</p> : null}
          {d.gained?.length ? <p>{t.gained(d.gained.map(fmtNum).join(', '))}</p> : null}
        </section>
      ) : null}

      <section className="principle">
        <h4>{t.principle}</h4>
        <p>{rule.principle}</p>
        {rule.principleTex && <Tex tex={rule.principleTex} display />}
      </section>

      <section className="hint">
        <h4>{t.askYourself}</h4>
        <p>{rule.hint}</p>
      </section>

      {c?.correct && (
        <section>
          <button type="button" className="btn btn--ghost btn--sm" aria-expanded={showCorrect} onClick={() => setShowCorrect((v) => !v)}>
            {showCorrect ? t.hideCorrect : t.showCorrect}
          </button>
          {showCorrect && (
            <div className="move move--right">
              <span className="move__label">{t.correctMove}</span>
              <Tex tex={`${nodeTex(c.correct.lhs)} = ${nodeTex(c.correct.rhs)}`} />
            </div>
          )}
        </section>
      )}

      {d.alternatives.length > 0 && (
        <p className="alternatives">
          {t.alsoPossible}{' '}
          {d.alternatives.map((a) => RULES[lang][a].title.toLowerCase()).join('; ')}
        </p>
      )}

      <footer>
        <button type="button" className="btn btn--accent" onClick={onPractice}>
          {t.practice}
        </button>
      </footer>
    </article>
  )
}

export function TraceTable({ report, t, lang }: { report: Report; t: UIText; lang: Lang }) {
  const roots = report.trace[0]?.values.map((v) => v.x) ?? []
  const [which, setWhich] = useState(0)
  if (roots.length === 0) return <p className="muted">{t.traceNoRoot}</p>
  const k = Math.min(which, roots.length - 1)
  const orWord = lang === 'es' ? 'o' : 'or'
  const firstBreak = report.trace.findIndex((row) => row.values[k] && !row.values[k].holds)
  return (
    <div className="trace">
      <p className="muted">{t.traceExplain(fmtNum(roots[k]))}</p>
      {roots.length > 1 && (
        <div className="chips" role="group" aria-label="x">
          {roots.map((r, i) => (
            <button key={i} type="button" className={`chip ${i === k ? 'is-on' : ''}`} aria-pressed={i === k} onClick={() => setWhich(i)}>
              x = {fmtNum(r)}
            </button>
          ))}
        </div>
      )}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th scope="col">{t.line}</th>
              <th scope="col">{t.left}</th>
              <th scope="col">{t.right}</th>
              <th scope="col">{t.holds}</th>
            </tr>
          </thead>
          <tbody>
            {report.trace.map((row, i) => {
              const v = row.values[k]
              const tex = lineTex(row.text, orWord)
              const cls = !v ? '' : v.holds ? 'ok' : i === firstBreak ? 'break' : 'bad'
              return (
                <tr key={i} className={cls}>
                  <th scope="row">
                    <span className="trace__n">{i === 0 ? t.original : i}</span>
                    {tex ? <Tex tex={tex} /> : <code>{row.text}</code>}
                  </th>
                  <td>{v ? fmtNum(v.lhs) : '—'}</td>
                  <td>{v ? fmtNum(v.rhs) : '—'}</td>
                  <td>{v ? (v.holds ? `✓ ${t.yes}` : `✗ ${t.no}`) : '—'}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

export function Practice({ items, t, onLoad }: { items: string[]; t: UIText; onLoad: (p: string) => void }) {
  return (
    <section className="practice" aria-labelledby="practice-title">
      <h3 id="practice-title">{t.practiceTitle}</h3>
      <ol>
        {items.map((p) => (
          <li key={p} data-problem={p}>
            <Tex tex={lineTex(p, 'or') ?? p} />
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => onLoad(p)}>
              {t.load}
            </button>
          </li>
        ))}
      </ol>
    </section>
  )
}
