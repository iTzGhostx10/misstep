import { useState } from 'react'
import { RULES, type Lang } from '../engine/content'
import { practiceFor } from '../engine/practice'
import { rowsFromLog, sampleClass, summarize, type ClassRow } from '../lib/classview'
import { lineTex } from '../lib/format'
import { Tex } from './Tex'

const T = {
  en: {
    title: 'For teachers: class view',
    intro:
      'Ask students to press “Export CSV” in their misconception log and send you the file. Load all the files here to see which misconceptions are most common in your class and plan the next lesson. Nothing is uploaded: files are read in your browser.',
    load: 'Load student CSV files',
    sample: 'Show a sample class',
    sampleNote: 'Sample data, generated for illustration.',
    clear: 'Clear',
    students: (n: number) => `${n} student${n === 1 ? '' : 's'}`,
    mistakes: (n: number) => `${n} mistakes`,
    affected: (s: number, n: number) => `${s} of ${n} students`,
    lesson: 'Mini-lesson',
    examples: 'Seen in your class',
    practice: 'Warm-up for next class',
    empty: 'No valid rows found. Use the CSV exported from Misstep’s misconception log.',
  },
  es: {
    title: 'Para docentes: vista de clase',
    intro:
      'Pide a tus alumnos que pulsen «Exportar CSV» en su registro de errores y te envíen el archivo. Cárgalos todos aquí para ver qué errores son más frecuentes en tu clase y planificar la próxima sesión. No se sube nada: los archivos se leen en tu navegador.',
    load: 'Cargar archivos CSV de alumnos',
    sample: 'Ver una clase de ejemplo',
    sampleNote: 'Datos de ejemplo, generados para ilustrar.',
    clear: 'Borrar',
    students: (n: number) => `${n} alumno${n === 1 ? '' : 's'}`,
    mistakes: (n: number) => `${n} errores`,
    affected: (s: number, n: number) => `${s} de ${n} alumnos`,
    lesson: 'Miniclase',
    examples: 'Visto en tu clase',
    practice: 'Calentamiento para la próxima clase',
    empty: 'No hay filas válidas. Usa el CSV exportado del registro de errores de Misstep.',
  },
}

export function ClassView({ lang }: { lang: Lang }) {
  const t = T[lang]
  const [rows, setRows] = useState<ClassRow[] | null>(null)
  const [isSample, setIsSample] = useState(false)
  const [error, setError] = useState(false)

  const onFiles = async (files: FileList | null) => {
    if (!files?.length) return
    const all: ClassRow[] = []
    for (const f of Array.from(files).slice(0, 200)) {
      if (f.size > 2_000_000) continue
      const text = await f.text()
      all.push(...rowsFromLog(f.name.replace(/\.csv$/i, ''), text))
    }
    setIsSample(false)
    setError(all.length === 0)
    setRows(all.length ? all : null)
  }

  const summary = rows ? summarize(rows) : null
  const max = summary?.byRule[0]?.students ?? 1

  return (
    <details className="panel classview">
      <summary>{t.title}</summary>
      <p className="muted small">{t.intro}</p>
      <div className="actions actions--start">
        <label className="btn btn--ghost btn--sm file-btn">
          {t.load}
          <input type="file" accept=".csv,text/csv" multiple onChange={(e) => onFiles(e.target.files)} />
        </label>
        <button
          type="button"
          className="btn btn--ghost btn--sm"
          onClick={() => {
            setRows(sampleClass())
            setIsSample(true)
            setError(false)
          }}
        >
          {t.sample}
        </button>
        {rows && (
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => setRows(null)}>
            {t.clear}
          </button>
        )}
      </div>
      {error && <p className="note">{t.empty}</p>}
      {summary && (
        <div className="classview__body" aria-live="polite">
          {isSample && <p className="note">{t.sampleNote}</p>}
          <p className="small">
            <strong>{t.students(summary.students)}</strong> · {t.mistakes(summary.mistakes)}
          </p>
          <ol className="classview__list">
            {summary.byRule.slice(0, 6).map((r, i) => {
              const rule = RULES[lang][r.rule]
              return (
                <li key={r.rule} className="classview__item">
                  <div className="classview__row">
                    <span className="classview__title">{rule.title}</span>
                    <span className="bars__track" aria-hidden="true">
                      <span className="bars__fill" style={{ width: `${(100 * r.students) / max}%` }} />
                    </span>
                    <span className="classview__count">{t.affected(r.students, summary.students)}</span>
                  </div>
                  {i < 3 && (
                    <div className="classview__lesson">
                      <p>
                        <strong>{t.lesson}:</strong> {rule.principle}
                      </p>
                      {r.examples[0]?.step && (
                        <p className="small">
                          {t.examples}: <Tex tex={lineTex(r.examples[0].problem, 'or') ?? r.examples[0].problem} /> →{' '}
                          <Tex tex={lineTex(r.examples[0].step, 'or') ?? r.examples[0].step} />
                        </p>
                      )}
                      <p className="small">{t.practice}:</p>
                      <ol className="classview__warmup small">
                        {practiceFor(r.rule, 3, 1000 + i).map((p) => (
                          <li key={p}>
                            <Tex tex={lineTex(p, 'or') ?? p} />
                          </li>
                        ))}
                      </ol>
                    </div>
                  )}
                </li>
              )
            })}
          </ol>
        </div>
      )}
    </details>
  )
}
