import type { RuleId } from '../engine/malrules'

const KEY = 'misstep.log.v1'

export interface LogEntry {
  at: string
  rule: RuleId
  problem: string
  step: string
}

export function readLog(): LogEntry[] {
  try {
    const raw = localStorage.getItem(KEY)
    return raw ? (JSON.parse(raw) as LogEntry[]) : []
  } catch {
    return []
  }
}

export function appendLog(entry: LogEntry): LogEntry[] {
  const log = readLog()
  // Do not double-count the same mistake checked twice in a row.
  const last = log[log.length - 1]
  if (last && last.problem === entry.problem && last.step === entry.step && last.rule === entry.rule) return log
  const next = [...log, entry].slice(-500)
  try {
    localStorage.setItem(KEY, JSON.stringify(next))
  } catch {
    // Storage full or disabled: keep working without persistence.
  }
  return next
}

export function clearLog(): void {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // ignore
  }
}

export function toCsv(log: LogEntry[]): string {
  const esc = (s: string) => `"${s.replace(/"/g, '""')}"`
  return ['date,misconception,problem,step', ...log.map((e) => [e.at, e.rule, esc(e.problem), esc(e.step)].join(','))].join('\n')
}

/** Encode the current work in the URL hash so it can be shared without a server. */
export function encodeShare(problem: string, steps: string[]): string {
  const json = JSON.stringify({ p: problem, s: steps })
  const b64 = btoa(unescape(encodeURIComponent(json))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  return `#w=${b64}`
}

export function decodeShare(hash: string): { problem: string; steps: string[] } | null {
  const m = hash.match(/w=([A-Za-z0-9_-]+)/)
  if (!m) return null
  try {
    const b64 = m[1].replace(/-/g, '+').replace(/_/g, '/')
    const json = decodeURIComponent(escape(atob(b64)))
    const v = JSON.parse(json) as { p: unknown; s: unknown }
    if (typeof v.p !== 'string' || !Array.isArray(v.s)) return null
    return { problem: v.p.slice(0, 200), steps: v.s.filter((x): x is string => typeof x === 'string').slice(0, 30).map((x) => x.slice(0, 200)) }
  } catch {
    return null
  }
}
