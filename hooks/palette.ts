// Every color the mod draws, and the words that pick them. Tune here.

export type Epistemic = 'verified' | 'inferred' | 'unknown'

export const EPISTEMIC: Record<Epistemic, string> = {
  verified: '#4ec96b', // green
  inferred: '#e8a33d', // amber
  unknown: '#8a8f98', // grey
}

export const HEADING = { major: '#7aa2f7', minor: '#89b4fa' }
export const BOLD = '#f5a6d8' // highlight for **bold**
export const CODE = '#b4befe' // inline `code`
export const TABLE = { border: '#5c6370', header: '#7aa2f7' }

export type CalloutKind = 'decision' | 'disagree' | 'important' | 'warning' | 'caution' | 'note' | 'tip'

export const CALLOUT: Record<CalloutKind, { color: string; title: string }> = {
  decision: { color: '#d670d6', title: 'Needs your decision' },
  disagree: { color: '#ff8f40', title: 'I disagree' },
  important: { color: '#d670d6', title: 'Important' },
  warning: { color: '#ff8f40', title: 'Warning' },
  caution: { color: '#f2545b', title: 'Caution' },
  note: { color: '#58a6ff', title: 'Note' },
  tip: { color: '#4ec96b', title: 'Tip' },
}

export type Status = 'good' | 'active' | 'idle' | 'bad'

export const STATUS: Record<Status, string> = {
  good: '#4ec96b',
  active: '#e8a33d',
  idle: '#8a8f98',
  bad: '#f2545b',
}

// Longest phrases first, so "in progress" wins over "in".
const STATUS_WORDS: [string, Status][] = (
  [
    ['done', 'good'], ['complete', 'good'], ['completed', 'good'], ['pass', 'good'],
    ['passed', 'good'], ['passing', 'good'], ['ok', 'good'], ['merged', 'good'],
    ['shipped', 'good'], ['fixed', 'good'], ['resolved', 'good'], ['yes', 'good'],
    ['success', 'good'], ['succeeded', 'good'], ['live', 'good'], ['verified', 'good'],
    ['approved', 'good'], ['✓', 'good'], ['✔', 'good'], ['✅', 'good'], ['☑', 'good'],
    ['in progress', 'active'], ['in review', 'active'], ['needs review', 'active'],
    ['review', 'active'], ['pending', 'active'], ['wip', 'active'], ['partial', 'active'],
    ['partially', 'active'], ['running', 'active'], ['draft', 'active'], ['waiting', 'active'],
    ['inferred', 'active'], ['open', 'active'],
    ['backlog', 'idle'], ['todo', 'idle'], ['to do', 'idle'], ['not started', 'idle'],
    ['skipped', 'idle'], ['n/a', 'idle'], ['none', 'idle'], ['unknown', 'idle'],
    ['deferred', 'idle'], ['—', 'idle'],
    ['failed', 'bad'], ['fail', 'bad'], ['failing', 'bad'], ['error', 'bad'],
    ['broken', 'bad'], ['blocked', 'bad'], ['rejected', 'bad'], ['missing', 'bad'],
    ['no', 'bad'], ['✗', 'bad'], ['✘', 'bad'], ['❌', 'bad'],
  ] as [string, Status][]
).sort((a, b) => b[0].length - a[0].length)

/**
 * The status a table cell opens with, and how many characters of it name it:
 * "Done (PR #12)" → good, 4. A word only counts whole: "Donegal" is none.
 */
export function leadingStatus(text: string): { status: Status; length: number } | undefined {
  const lower = text.toLowerCase()
  for (const [word, status] of STATUS_WORDS) {
    if (!lower.startsWith(word)) continue
    const after = lower.charAt(word.length)
    if (/^[\p{L}\p{N}]$/u.test(word.charAt(word.length - 1)) && /[\p{L}\p{N}]/u.test(after)) continue
    return { status, length: word.length }
  }
  return undefined
}

export function epistemicOf(text: string): Epistemic | undefined {
  const m = /^[^\p{L}]*(verified|inferred|unknown)\b/iu.exec(text)
  return m?.[1] ? (m[1].toLowerCase() as Epistemic) : undefined
}
