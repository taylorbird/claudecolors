// Splits a reply's markdown into the blocks the mod draws itself and the
// runs of markdown it hands back to Claude Code's own renderer.

import type { CalloutKind } from './palette'

export type Align = 'left' | 'center' | 'right'
export type FlowLine = { indent: number; marker: string; text: string; task?: 'open' | 'done' }

export type Block =
  | { kind: 'markdown'; text: string }
  | { kind: 'heading'; level: number; text: string }
  | { kind: 'callout'; callout: CalloutKind; title?: string; body: Block[]; source: string }
  | { kind: 'table'; align: Align[]; header: string[]; rows: string[][]; source: string }
  | { kind: 'flow'; lines: FlowLine[] }
  | { kind: 'rule' }

const FENCE = /^\s{0,3}(```+|~~~+)/
const HEADING = /^\s{0,3}(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/
const RULE = /^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/
const TABLE_SEP = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/
const LIST_ITEM = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/
const TASK = /^\[([ xX✓])\]\s+(.*)$/
const ALERT = /^\[!([\w-]+)\]\s*(.*)$/
// A line opening with a label starts a finding of its own, not a continuation.
const LABEL_LINE = /^(?:\*\*|__)?(?:verified|inferred|unknown)(?:\*\*|__)?\s*(?:\([^)]*\))?\s*(?:\*\*|__)?\s*[:—–]/i
const QUOTE = /^\s{0,3}>\s?/

const CALLOUTS: Record<string, CalloutKind> = {
  DECISION: 'decision',
  DISAGREE: 'disagree',
  IMPORTANT: 'important',
  WARNING: 'warning',
  CAUTION: 'caution',
  NOTE: 'note',
  TIP: 'tip',
}

// What the mod leaves to the normal renderer inside running text.
const FOREIGN = /<\/?[a-zA-Z][^>]*>|!\[[^\]]*\]\(|^\s{4,}\S|^\s*\[[^\]]+\]:\s/

export function splitRow(line: string): string[] {
  let s = line.trim()
  if (s.startsWith('|')) s = s.slice(1)
  if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1)
  const cells: string[] = []
  let cur = ''
  let inCode = false
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!
    if (c === '\\' && s[i + 1] === '|') { cur += '|'; i++; continue }
    if (c === '`') inCode = !inCode
    if (c === '|' && !inCode) { cells.push(cur.trim()); cur = ''; continue }
    cur += c
  }
  cells.push(cur.trim())
  return cells
}

function alignOf(cell: string): Align {
  const l = cell.startsWith(':')
  const r = cell.endsWith(':')
  return l && r ? 'center' : r ? 'right' : 'left'
}

export function parseBlocks(source: string): Block[] {
  const lines = source.split('\n')
  const blocks: Block[] = []
  let i = 0

  const isBreak = (line: string, next: string | undefined) =>
    line.trim() === '' || FENCE.test(line) || HEADING.test(line) || RULE.test(line) ||
    QUOTE.test(line) || (line.includes('|') && next !== undefined && TABLE_SEP.test(next) && next.includes('-'))

  while (i < lines.length) {
    const line = lines[i]!
    const next = lines[i + 1]

    if (line.trim() === '') { i++; continue }

    const fence = FENCE.exec(line)?.[1]
    if (fence) {
      const start = i++
      while (i < lines.length && !lines[i]!.trimStart().startsWith(fence[0]!.repeat(fence.length))) i++
      i++
      pushMarkdown(blocks, lines.slice(start, i).join('\n'))
      continue
    }

    const h = HEADING.exec(line)
    if (h) {
      blocks.push({ kind: 'heading', level: h[1]!.length, text: h[2] ?? '' })
      i++
      continue
    }

    if (RULE.test(line)) { blocks.push({ kind: 'rule' }); i++; continue }

    if (line.includes('|') && next !== undefined && TABLE_SEP.test(next) && next.includes('-')) {
      const tableStart = i
      const header = splitRow(line)
      const align = splitRow(next).map(alignOf)
      const rows: string[][] = []
      i += 2
      while (i < lines.length && lines[i]!.trim() !== '' && lines[i]!.includes('|')) {
        rows.push(splitRow(lines[i]!))
        i++
      }
      const n = header.length
      blocks.push({
        kind: 'table',
        header,
        align: Array.from({ length: n }, (_, k) => align[k] ?? 'left'),
        rows: rows.map(r => Array.from({ length: n }, (_, k) => r[k] ?? '')),
        source: lines.slice(tableStart, i).join('\n'),
      })
      continue
    }

    if (QUOTE.test(line)) {
      const start = i
      const inner: string[] = []
      while (i < lines.length && QUOTE.test(lines[i]!)) {
        inner.push(lines[i]!.replace(QUOTE, ''))
        i++
      }
      const alert = ALERT.exec(inner[0]?.trim() ?? '')
      const name = alert?.[1]!.toUpperCase() ?? ''
      const callout = CALLOUTS[name]
      if (callout) {
        const title = alert![2]!.trim() || undefined
        blocks.push({
          kind: 'callout',
          callout,
          title,
          body: parseBlocks(inner.slice(1).join('\n')),
          source: lines.slice(start, i).join('\n'),
        })
      } else {
        pushMarkdown(blocks, lines.slice(start, i).join('\n'))
      }
      continue
    }

    // Running text: paragraphs and lists, up to the next blank line or block.
    const start = i
    const flow: FlowLine[] = []
    while (i < lines.length && (i === start || !isBreak(lines[i]!, lines[i + 1]))) {
      const l = lines[i]!
      const item = LIST_ITEM.exec(l)
      const last = flow[flow.length - 1]
      if (item) {
        const task = TASK.exec(item[3]!)
        flow.push(
          task
            ? { indent: item[1]!.length, marker: item[2]!, text: task[2]!, task: task[1] === ' ' ? 'open' : 'done' }
            : { indent: item[1]!.length, marker: item[2]!, text: item[3]! },
        )
      } else if (last && !(last.marker === '' && LABEL_LINE.test(l.trim()))) {
        last.text += (last.text.endsWith('  ') ? '\n' : ' ') + l.trim()
      } else {
        flow.push({ indent: 0, marker: '', text: l.trim() })
      }
      i++
    }
    const raw = lines.slice(start, i)
    if (raw.some(l => FOREIGN.test(l))) pushMarkdown(blocks, raw.join('\n'))
    else blocks.push({ kind: 'flow', lines: flow })
  }

  return blocks
}

export function pushMarkdown(blocks: Block[], text: string) {
  const last = blocks[blocks.length - 1]
  if (last?.kind === 'markdown') last.text += '\n\n' + text
  else blocks.push({ kind: 'markdown', text })
}
