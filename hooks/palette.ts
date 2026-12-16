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
  // The background fills are mixed over, and the text on a full-strength fill.
  surface: { ground: string; onFill: string }
}

const DARK = { ground: '#14121a', onFill: '#16101a' }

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
    surface: DARK,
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
    surface: DARK,
  },
  // For light terminals: dark text colors over pale fills.
  light: {
    epistemic: { verified: '#14532d', inferred: '#7c3a00', unknown: '#4b5563' },
    heading: { major: '#1d4ed8', minor: '#1e3a8a' },
    inline: { bold: '#be185d', code: '#6d28d9' },
    table: { border: '#9ca3af', header: '#1d4ed8' },
    callout: {
      decision: '#86198f', disagree: '#9a3412', important: '#86198f', warning: '#9a3412',
      caution: '#991b1b', note: '#1d4ed8', tip: '#166534',
    },
    status: { good: '#166534', active: '#92400e', idle: '#4b5563', bad: '#b91c1c' },
    surface: { ground: '#ffffff', onFill: '#ffffff' },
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
export const SURFACE: Theme['surface'] = { ...THEMES[DEFAULT_THEME].surface }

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

/** The color mixed over the theme's ground: a quiet fill that keeps its hue. */
export function tint(color: string, amount: number, ground = SURFACE.ground): string {
  const at = (hex: string, i: number) => parseInt(hex.slice(i, i + 2), 16)
  const mix = (i: number) => Math.round(at(color, i) * amount + at(ground, i) * (1 - amount))
  return '#' + [1, 3, 5].map(i => mix(i).toString(16).padStart(2, '0')).join('')
}

export function applyTheme(name: ThemeName) {
  const t: Theme = THEMES[name]
  Object.assign(EPISTEMIC, t.epistemic)
  Object.assign(HEADING, t.heading)
  Object.assign(INLINE, t.inline)
  Object.assign(TABLE, t.table)
  Object.assign(STATUS, t.status)
  Object.assign(SURFACE, t.surface)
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
