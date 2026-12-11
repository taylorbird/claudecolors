// Inline markdown as styled spans, terminal cell widths, and wrapping.

export type Span = {
  text: string
  bold?: boolean
  italic?: boolean
  strike?: boolean
  code?: boolean
  underline?: boolean
  dim?: boolean
  color?: string
}

const sameStyle = (a: Span, b: Span) =>
  a.bold === b.bold && a.italic === b.italic && a.strike === b.strike && a.code === b.code &&
  a.underline === b.underline && a.dim === b.dim && a.color === b.color

export function merge(spans: Span[]): Span[] {
  const out: Span[] = []
  for (const s of spans) {
    if (s.text === '') continue
    const last = out[out.length - 1]
    if (last && sameStyle(last, s)) last.text += s.text
    else out.push({ ...s })
  }
  return out
}

export const plain = (spans: Span[]) => spans.map(s => s.text).join('')

/**
 * Parses `code`, **bold**, __bold__, *italic*, _italic_, ~~strike~~ and
 * [text](url) (drawn as its text, underlined, with the address dim after).
 */
export function parseInline(src: string, base: Omit<Span, 'text'> = {}): Span[] {
  const out: Span[] = []
  let buf = ''
  const push = () => {
    if (buf) out.push({ ...base, text: buf })
    buf = ''
  }
  let i = 0
  while (i < src.length) {
    const c = src[i]!
    if (c === '\\' && i + 1 < src.length && /[\\`*_~[\]()#|>!-]/.test(src[i + 1]!)) {
      buf += src[i + 1]
      i += 2
      continue
    }
    if (c === '`') {
      const ticks = /^`+/.exec(src.slice(i))![0]
      const end = src.indexOf(ticks, i + ticks.length)
      if (end > 0) {
        push()
        out.push({ ...base, text: src.slice(i + ticks.length, end).replace(/^ (.*) $/, '$1'), code: true })
        i = end + ticks.length
        continue
      }
    }
    const pair = /^(\*\*|__|~~)/.exec(src.slice(i))?.[1]
    if (pair) {
      const end = src.indexOf(pair, i + 2)
      if (end > i + 2 && (pair !== '__' || !/\w/.test(src[end + 2] ?? ''))) {
        push()
        const style = pair === '~~' ? { strike: true } : { bold: true }
        out.push(...parseInline(src.slice(i + 2, end), { ...base, ...style }))
        i = end + 2
        continue
      }
    }
    if ((c === '*' || c === '_') && src[i + 1] !== ' ' && src[i + 1] !== c) {
      const leftOk = c === '*' || !/\w/.test(src[i - 1] ?? '')
      const end = findClose(src, c, i + 1)
      if (leftOk && end > i + 1) {
        push()
        out.push(...parseInline(src.slice(i + 1, end), { ...base, italic: true }))
        i = end + 1
        continue
      }
    }
    if (c === '[') {
      const m = /^\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/.exec(src.slice(i))
      if (m) {
        push()
        out.push(...parseInline(m[1]!, { ...base, underline: true }))
        if (m[2] !== m[1]) out.push({ ...base, text: ` (${m[2]})`, dim: true })
        i += m[0].length
        continue
      }
    }
    buf += c
    i++
  }
  push()
  return merge(out)
}

function findClose(src: string, c: string, from: number): number {
  for (let j = from; j < src.length; j++) {
    if (src[j] === '\\') { j++; continue }
    if (src[j] === c && src[j - 1] !== ' ' && src[j + 1] !== c) {
      if (c === '_' && /\w/.test(src[j + 1] ?? '')) continue
      return j
    }
  }
  return -1
}

// ---- cell widths --------------------------------------------------------

const WIDE: [number, number][] = [
  [0x1100, 0x115f], [0x231a, 0x231b], [0x23e9, 0x23ec], [0x23f0, 0x23f0], [0x23f3, 0x23f3],
  [0x25fd, 0x25fe], [0x2614, 0x2615], [0x2648, 0x2653], [0x267f, 0x267f], [0x2693, 0x2693],
  [0x26a1, 0x26a1], [0x26aa, 0x26ab], [0x26bd, 0x26be], [0x26c4, 0x26c5], [0x26ce, 0x26ce],
  [0x26d4, 0x26d4], [0x26ea, 0x26ea], [0x26f2, 0x26f3], [0x26f5, 0x26f5], [0x26fa, 0x26fa],
  [0x26fd, 0x26fd], [0x2705, 0x2705], [0x270a, 0x270b], [0x2728, 0x2728], [0x274c, 0x274c],
  [0x274e, 0x274e], [0x2753, 0x2755], [0x2757, 0x2757], [0x2795, 0x2797], [0x27b0, 0x27b0],
  [0x27bf, 0x27bf], [0x2b1b, 0x2b1c], [0x2b50, 0x2b50], [0x2b55, 0x2b55], [0x2e80, 0x303e],
  [0x3041, 0x33ff], [0x3400, 0x4dbf], [0x4e00, 0x9fff], [0xa000, 0xa4cf], [0xac00, 0xd7a3],
  [0xf900, 0xfaff], [0xfe30, 0xfe4f], [0xff00, 0xff60], [0xffe0, 0xffe6], [0x1f300, 0x1f64f],
  [0x1f680, 0x1f6ff], [0x1f900, 0x1faff], [0x20000, 0x3fffd],
]

function codeWidth(cp: number): number {
  if (cp === 0x200d || (cp >= 0xfe00 && cp <= 0xfe0f) || (cp >= 0x300 && cp <= 0x36f)) return 0
  if (cp < 0x1100) return 1
  for (const [lo, hi] of WIDE) if (cp >= lo && cp <= hi) return 2
  return 1
}

export function cellWidth(s: string): number {
  let w = 0
  for (const ch of s) w += codeWidth(ch.codePointAt(0)!)
  return w
}

// ---- wrapping -----------------------------------------------------------

/** Breaks spans into lines no wider than `width`, at spaces where it can. */
export function wrapSpans(spans: Span[], width: number): Span[][] {
  const w = Math.max(1, width)
  const lines: Span[][] = [[]]
  let used = 0
  const line = () => lines[lines.length - 1]!

  // Words carry their style; a space between words is dropped at a break.
  const words: { span: Span; space: boolean }[] = []
  for (const s of spans) {
    for (const part of s.text.split(/( +)/)) {
      if (part === '') continue
      words.push({ span: { ...s, text: part }, space: /^ +$/.test(part) })
    }
  }

  for (const { span, space } of words) {
    const sw = cellWidth(span.text)
    if (space) {
      if (used > 0 && used + sw <= w) { line().push(span); used += sw }
      continue
    }
    if (used + sw <= w) { line().push(span); used += sw; continue }
    if (used > 0) {
      while (line().length && /^ +$/.test(line()[line().length - 1]!.text)) {
        used -= cellWidth(line().pop()!.text)
      }
      lines.push([]); used = 0
    }
    if (sw <= w) { line().push(span); used = sw; continue }
    // A word wider than the line: cut it by characters.
    let chunk = ''
    for (const ch of span.text) {
      const cw = codeWidth(ch.codePointAt(0)!)
      if (used + cw > w) {
        line().push({ ...span, text: chunk }); lines.push([]); used = 0; chunk = ''
      }
      chunk += ch; used += cw
    }
    if (chunk) line().push({ ...span, text: chunk })
  }
  return lines.map(merge)
}
