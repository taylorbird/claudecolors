// Every color the mod draws, and the words that pick them. Tune here.

export type Epistemic = 'verified' | 'inferred' | 'unknown'
export type CalloutKind = 'decision' | 'disagree' | 'important' | 'warning' | 'caution' | 'note' | 'tip'
export type Status = 'good' | 'active' | 'idle' | 'bad'

export type Theme = {
  epistemic: Record<Epistemic, string>
  heading: { major: string; minor: string }
  inline: { bold: string; code: string }
  table: { border: string; header: string }
  callout: Record<CalloutKind, string>
  status: Record<Status, string>
}

export const THEMES = {
  classic: {
    epistemic: { verified: '#4ec96b', inferred: '#e8a33d', unknown: '#8a8f98' },
    heading: { major: '#7aa2f7', minor: '#89b4fa' },
    inline: { bold: '#f5a6d8', code: '#b4befe' },
    table: { border: '#5c6370', header: '#7aa2f7' },
    callout: {
      decision: '#d670d6', disagree: '#ff8f40', important: '#d670d6', warning: '#ff8f40',
      caution: '#f2545b', note: '#58a6ff', tip: '#4ec96b',
    },
    status: { good: '#4ec96b', active: '#e8a33d', idle: '#8a8f98', bad: '#f2545b' },
  },
  // Warm and dark: soft accents for a near-black, brown-tinted ground.
  'after-hours': {
    epistemic: { verified: '#4ade80', inferred: '#f59e0b', unknown: '#8b7b6f' },
    heading: { major: '#60a5fa', minor: '#93c5fd' },
    inline: { bold: '#5eead4', code: '#d8b4fe' },
    table: { border: '#6b5b4f', header: '#60a5fa' },
    callout: {
      decision: '#c084fc', disagree: '#fbbf24', important: '#c084fc', warning: '#fbbf24',
      caution: '#ff6b6b', note: '#60a5fa', tip: '#4ade80',
    },
    status: { good: '#4ade80', active: '#f59e0b', idle: '#8b7b6f', bad: '#ff6b6b' },
  },
} satisfies Record<string, Theme>

export type ThemeName = keyof typeof THEMES
// The theme a session starts with until /colors theme picks another.
export const DEFAULT_THEME: ThemeName = 'classic'

export const isThemeName = (name: unknown): name is ThemeName =>
  typeof name === 'string' && Object.hasOwn(THEMES, name)

// The colors in use. Every module reads these objects, so switching the
// theme rewrites their fields in place.
export const EPISTEMIC = { ...THEMES[DEFAULT_THEME].epistemic }
export const HEADING = { ...THEMES[DEFAULT_THEME].heading }
export const INLINE = { ...THEMES[DEFAULT_THEME].inline }
export const TABLE = { ...THEMES[DEFAULT_THEME].table }
export const STATUS = { ...THEMES[DEFAULT_THEME].status }

const TITLES: Record<CalloutKind, string> = {
  decision: 'Needs your decision',
  disagree: 'I disagree',
  important: 'Important',
  warning: 'Warning',
  caution: 'Caution',
  note: 'Note',
  tip: 'Tip',
}

export const CALLOUT = Object.fromEntries(
  (Object.keys(TITLES) as CalloutKind[]).map(k => [k, { color: THEMES[DEFAULT_THEME].callout[k], title: TITLES[k] }]),
) as Record<CalloutKind, { color: string; title: string }>

// Dark text for a bright fill, and the ground a tint is mixed over.
export const ON_FILL = '#16101a'
const GROUND = '#14121a'

/** The color mixed over a dark ground: a quiet fill that keeps its hue. */
export function tint(color: string, amount: number): string {
  const at = (hex: string, i: number) => parseInt(hex.slice(i, i + 2), 16)
  const mix = (i: number) => Math.round(at(color, i) * amount + at(GROUND, i) * (1 - amount))
  return '#' + [1, 3, 5].map(i => mix(i).toString(16).padStart(2, '0')).join('')
}

export function applyTheme(name: ThemeName) {
  const t: Theme = THEMES[name]
  Object.assign(EPISTEMIC, t.epistemic)
  Object.assign(HEADING, t.heading)
  Object.assign(INLINE, t.inline)
  Object.assign(TABLE, t.table)
  Object.assign(STATUS, t.status)
  for (const k of Object.keys(CALLOUT) as CalloutKind[]) CALLOUT[k].color = t.callout[k]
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
