// Which highlights are on, from the plugin's /config options. A highlight
// that is off hands its part of the reply back to Claude Code's own look.

export const FEATURES = [
  'labels',
  'decisions',
  'callouts',
  'tables',
  'statusColors',
  'countLine',
  'taskLists',
  'headings',
  'highlight',
] as const

export type Feature = (typeof FEATURES)[number]

export const ON: Record<Feature, boolean> = Object.fromEntries(FEATURES.map(f => [f, true])) as Record<
  Feature,
  boolean
>

/** Reads the switches from the plugin's options; a missing one stays on. */
export function setFeatures(options: Readonly<Record<string, unknown>>) {
  for (const f of FEATURES) ON[f] = options[f] !== false
}
