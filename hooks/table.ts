// Lays a markdown table out as boxed lines of styled spans that fit a width.

import type { Align } from './blocks'
import { cellWidth, merge, parseInline, plain, wrapSpans, type Span } from './inline'
import { ON } from './features'
import { STATUS, TABLE, leadingStatus, type Status } from './palette'

const OVERHEAD = (n: number) => 3 * n + 1
const MIN_COL = 3
const MIN_WORD_COL = 14 // a column is not squeezed below its longest word, up to this

/** Colors the first `n` characters of the spans, splitting a span if needed. */
function colorPrefix(spans: Span[], n: number, color: string): Span[] {
  const out: Span[] = []
  let left = n
  for (const s of spans) {
    if (left <= 0) { out.push(s); continue }
    const len = [...s.text].length
    if (len <= left) {
      out.push({ ...s, color, bold: true })
      left -= len
    } else {
      const chars = [...s.text]
      out.push({ ...s, text: chars.slice(0, left).join(''), color, bold: true })
      out.push({ ...s, text: chars.slice(left).join('') })
      left = 0
    }
  }
  return merge(out)
}

export function cellSpans(cell: string, isHeader: boolean): Span[] {
  const spans = parseInline(cell)
  if (isHeader) return spans.map(s => ({ ...s, bold: true, color: s.code ? s.color : TABLE.header }))
  const st = ON.statusColors ? leadingStatus(plain(spans).trimStart()) : undefined
  if (!st) return spans
  const lead = plain(spans).length - plain(spans).trimStart().length
  return colorPrefix(spans, lead + st.length, STATUS[st.status])
}

/** Column widths that fit `width`, or undefined when no layout reads well. */
export function columnWidths(cells: Span[][][], width: number): number[] | undefined {
  const n = cells[0]?.length ?? 0
  if (n === 0) return undefined
  const natural = Array<number>(n).fill(1)
  const floor = Array<number>(n).fill(MIN_COL)
  for (const row of cells) {
    row.forEach((c, k) => {
      const text = plain(c)
      natural[k] = Math.max(natural[k]!, cellWidth(text))
      const longest = Math.max(0, ...text.split(/\s+/).map(cellWidth))
      floor[k] = Math.max(floor[k]!, Math.min(longest, MIN_WORD_COL))
    })
  }
  const room = width - OVERHEAD(n)
  const sum = (a: number[]) => a.reduce((x, y) => x + y, 0)
  if (sum(natural) <= room) return natural
  const widths = natural.map((w, k) => Math.min(w, floor[k]!))
  if (sum(widths) > room) return undefined
  // Hand the remaining room, a cell at a time, to the column missing most.
  let extra = room - sum(widths)
  while (extra > 0) {
    let best = -1
    let gap = 0
    widths.forEach((w, k) => {
      if (natural[k]! - w > gap) { gap = natural[k]! - w; best = k }
    })
    if (best < 0) break
    widths[best]!++
    extra--
  }
  return widths
}

function pad(spans: Span[], width: number, align: Align): Span[] {
  const space = width - cellWidth(plain(spans))
  const left = align === 'right' ? space : align === 'center' ? Math.floor(space / 2) : 0
  return [{ text: ' '.repeat(left) }, ...spans, { text: ' '.repeat(space - left) }]
}

/** The table as lines of spans, borders included, or undefined if it cannot fit. */
export function layoutTable(
  table: { align: Align[]; header: string[]; rows: string[][] },
  width: number,
): Span[][] | undefined {
  const cells = [table.header.map(c => cellSpans(c, true)), ...table.rows.map(r => r.map(c => cellSpans(c, false)))]
  const widths = columnWidths(cells, width)
  if (!widths) return undefined

  const b = (text: string): Span => ({ text, color: TABLE.border })
  const rule = (l: string, m: string, r: string) => [b(l + widths.map(w => '─'.repeat(w + 2)).join(m) + r)]

  const wrapped = cells.map(row => row.map((c, k) => wrapSpans(c, widths[k]!)))
  const multiLine = wrapped.slice(1).some(row => row.some(c => c.length > 1))

  const out: Span[][] = [rule('┌', '┬', '┐')]
  wrapped.forEach((row, r) => {
    if (r === 1) out.push(rule('├', '┼', '┤'))
    else if (r > 1 && multiLine) out.push(rule('├', '┼', '┤'))
    const height = Math.max(...row.map(c => c.length))
    for (let line = 0; line < height; line++) {
      const spans: Span[] = [b('│')]
      row.forEach((c, k) => {
        spans.push({ text: ' ' }, ...pad(c[line] ?? [], widths[k]!, table.align[k] ?? 'left'), { text: ' ' }, b('│'))
      })
      out.push(merge(spans))
    }
  })
  out.push(rule('└', '┴', '┘'))
  return out
}

const SUMMARY_ORDER: { status: Status; glyph: string }[] = [
  { status: 'good', glyph: '✓' },
  { status: 'active', glyph: '●' },
  { status: 'idle', glyph: '○' },
  { status: 'bad', glyph: '✗' },
]

/**
 * A count line for the table's status column: the column whose body cells
 * open with a status word most often, once at least two do. Undefined where
 * no column reads as one.
 */
export function statusSummary(table: { rows: string[][] }): Span[] | undefined {
  const n = table.rows[0]?.length ?? 0
  let best: Status[] = []
  for (let k = 0; k < n; k++) {
    const found = table.rows
      .map(r => leadingStatus(plain(parseInline(r[k] ?? '')).trimStart())?.status)
      .filter((s): s is Status => s !== undefined)
    if (found.length > best.length) best = found
  }
  if (best.length < 2) return undefined
  const parts: Span[] = []
  for (const { status, glyph } of SUMMARY_ORDER) {
    const count = best.filter(s => s === status).length
    if (count === 0) continue
    if (parts.length) parts.push({ text: ' · ', dim: true })
    parts.push({ text: `${glyph} ${count}`, color: STATUS[status], bold: true })
  }
  return parts
}
