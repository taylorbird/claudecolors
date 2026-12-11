import type { Elements, Register, RenderChildren } from 'claude-code'
import { parseBlocks, type Block, type FlowLine } from './blocks'
import { parseInline, plain, type Span } from './inline'
import { BOLD, CALLOUT, CODE, EPISTEMIC, HEADING, TABLE, epistemicOf } from './palette'
import { layoutTable } from './table'

type Els = Pick<Elements['terminal'], 'Box' | 'Text' | 'Markdown'>

// On unless /colors off was run; kept across sessions in $.store.
let enabled = true
const STORE_KEY = 'enabled'

// Replacing the row replaces Claude Code's gutter too, so the mod draws it:
// "⏺ " on a reply's first block, two spaces on the rest, a blank row above.
const GUTTER = 2

const LABEL = /^(verified|inferred|unknown)(\s*(?:\([^)]*\))?\s*[:—–]|\s+-\s)/i

/** Bold labels anywhere, and a plain "Verified:" opening the line, by meaning. */
export function labelSpans(spans: Span[]): Span[] {
  const out = spans.map(s => {
    const ep = s.bold && !s.code ? epistemicOf(s.text) : undefined
    return ep ? { ...s, color: EPISTEMIC[ep] } : s
  })
  const first = out[0]
  if (first && !first.bold && !first.code) {
    const m = LABEL.exec(first.text)
    if (m) {
      const ep = m[1]!.toLowerCase() as keyof typeof EPISTEMIC
      out.splice(0, 1,
        { ...first, text: m[0], bold: true, color: EPISTEMIC[ep] },
        { ...first, text: first.text.slice(m[0].length) })
    }
  }
  return out
}

function styleOf(s: Span) {
  const p: Record<string, unknown> = {}
  const color = s.color ?? (s.code ? CODE : s.bold ? BOLD : undefined)
  if (color) p.color = color
  if (s.bold) p.bold = true
  if (s.italic) p.italic = true
  if (s.strike) p.strikethrough = true
  if (s.underline) p.underline = true
  if (s.dim) p.dimColor = true
  return p
}

const spansOut = ({ Text }: Els, spans: Span[]) => spans.map(s => <Text {...styleOf(s)}>{s.text}</Text>)

/** Whether the reply holds anything the mod draws differently. */
export function hasOwnBlocks(blocks: Block[]): boolean {
  return blocks.some(b => {
    if (b.kind === 'markdown') return false
    if (b.kind !== 'flow') return true
    return b.lines.some(l => {
      const spans = parseInline(l.text)
      return spans.some(s => s.bold || s.code) || LABEL.test(spans[0]?.text ?? '')
    })
  })
}

function flowLine(els: Els, l: FlowLine) {
  const { Box, Text } = els
  const spans = labelSpans(parseInline(l.text))
  if (!l.marker && l.indent === 0) return <Text>{spansOut(els, spans)}</Text>
  return (
    <Box flexDirection="row">
      <Box flexShrink={0}>
        <Text>{' '.repeat(l.indent) + l.marker + ' '}</Text>
      </Box>
      <Box flexShrink={1}>
        <Text>{spansOut(els, spans)}</Text>
      </Box>
    </Box>
  )
}

function heading(els: Els, level: number, text: string) {
  const { Text } = els
  const ep = epistemicOf(text)
  const color = ep ? EPISTEMIC[ep] : level <= 2 ? HEADING.major : HEADING.minor
  const words = plain(parseInline(text))
  return (
    <Text bold color={color} underline={level === 1}>
      {words}
    </Text>
  )
}

export function renderBlocks(els: Els, blocks: Block[], width: number): RenderChildren[] {
  const { Box, Text, Markdown } = els
  return blocks.map(b => {
    switch (b.kind) {
      case 'heading':
        return heading(els, b.level, b.text)
      case 'rule':
        return <Text color={TABLE.border}>{'─'.repeat(Math.max(3, Math.min(width, 60)))}</Text>
      case 'flow':
        return <Box flexDirection="column">{b.lines.map(l => flowLine(els, l))}</Box>
      case 'table': {
        const lines = layoutTable(b, width)
        if (!lines) return <Markdown text={tableSource(b)} />
        return (
          <Box flexDirection="column">
            {lines.map(spans => <Text wrap="truncate-end">{spansOut(els, spans)}</Text>)}
          </Box>
        )
      }
      case 'callout': {
        const { color, title } = CALLOUT[b.callout]
        return (
          <Box flexDirection="column" borderStyle="round" borderColor={color} paddingX={1}>
            <Text bold color={color}>
              {b.title ?? title}
            </Text>
            {b.body.length > 0 && (
              <Box flexDirection="column" gap={1}>
                {renderBlocks(els, b.body, width - 4)}
              </Box>
            )}
          </Box>
        )
      }
      case 'markdown':
        return <Markdown text={b.text} />
    }
  })
}

function tableSource(b: Extract<Block, { kind: 'table' }>): string {
  const row = (cells: string[]) => `| ${cells.map(c => c.replace(/\|/g, '\\|')).join(' | ')} |`
  const sep = b.align.map(a => (a === 'center' ? ':---:' : a === 'right' ? '---:' : '---'))
  return [row(b.header), `|${sep.join('|')}|`, ...b.rows.map(row)].join('\n')
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    enabled = (await $.store.get(STORE_KEY)) !== false
    await $.command.register({
      name: 'colors',
      description: 'Colored replies: on, off, or show whether they are on',
      argumentHint: '[on|off]',
      isTerminalOnly: true,
    })
    return next(e)
  })

  on('command.run', { command: 'colors' }, async ($, e) => {
    const arg = e.args.trim().toLowerCase()
    if (arg === 'on' || arg === 'off') {
      enabled = arg === 'on'
      await $.store.set(STORE_KEY, enabled)
      $.ui.invalidate('ui.render')
    } else if (arg !== '') {
      return { text: 'Usage: /colors [on|off]' }
    }
    return {
      text: enabled
        ? 'claudecolors is on: replies are drawn in color. /colors off for the normal look.'
        : 'claudecolors is off: replies use the normal look. /colors on to switch back.',
    }
  })

  on('ui.render', { component: 'AssistantMessage' }, ($, e, next) => {
    if (!enabled || e.surface !== 'terminal' || e.props.isSummary) return next(e)

    const blocks = parseBlocks(e.props.text)
    if (!hasOwnBlocks(blocks)) return next(e)

    const els = $.ui.resolve(e)
    // One cell spare at the right edge, so a full-width line never wraps.
    const width = Math.max(20, (e.viewport?.columns ?? 80) - GUTTER - 1)
    const { Box, Text } = els

    return (
      <Box flexDirection="row" marginTop={1}>
        <Box width={GUTTER} flexShrink={0}>
          <Text color="text">{e.props.isFirstOfReply ? '⏺' : ' '}</Text>
        </Box>
        <Box flexDirection="column" gap={1} flexGrow={1} flexShrink={1}>
          {renderBlocks(els, blocks, width)}
        </Box>
      </Box>
    )
  })
}
