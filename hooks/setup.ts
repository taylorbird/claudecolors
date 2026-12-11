// Claude writes the markers only if the person's CLAUDE.md asks it to; a
// plugin cannot add that to the system prompt. This builds the section to add,
// from the highlights that are on, and the request that adds it.

import { ON } from './features'

export const HEADING = '## Reply markup (claudecolors)'

export function claudeMdSection(): string {
  const asks: string[] = []
  if (ON.labels) asks.push('label findings **Verified:**, **Inferred:** or **Unknown:**, or use those words as headings.')
  if (ON.decisions) {
    asks.push('Put anything that needs my decision in a `> [!DECISION]` callout, with the options as a list and your recommendation marked ★.')
  }
  if (ON.callouts) asks.push('Put any point where you disagree with me in a `> [!DISAGREE]` callout.')
  if (ON.tables && (ON.statusColors || ON.countLine)) {
    asks.push('In status tables, start each status cell with a status word (Done, In Progress, Backlog, failed, ✓).')
  }
  if (ON.taskLists) asks.push('Use `- [ ]` and `- [x]` for task lists.')
  const body = asks.length
    ? 'My terminal draws these, so use them where they fit: ' + asks.join(' ').replace(/^./, c => c.toUpperCase())
    : 'My terminal colors replies with the claudecolors mod; no markers are needed.'
  return `${HEADING}\n${body}`
}

/** What /colors setup puts in the prompt box, for the person to read and send. */
export function setupRequest(): string {
  return [
    'Add this section to my ~/.claude/CLAUDE.md, creating the file if it is missing.',
    `If a section headed "${HEADING.slice(3)}" is already there, replace it. Show me the change.`,
    '',
    claudeMdSection(),
  ].join('\n')
}
