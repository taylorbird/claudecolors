import type { Elements, Register, RenderChildren } from 'claude-code'
import { parseBlocks, type Block, type FlowLine } from './blocks'
import { parseInline, plain, type Span } from './inline'
import {
  CALLOUT, DEFAULT_THEME, EPISTEMIC, HEADING, INLINE, STATUS, TABLE, THEMES, applyTheme, epistemicOf, isThemeName, type ThemeName,
} from './palette'
import { layoutTable, statusSummary } from './table'

type Els = Pick<Elements['terminal'], 'Box' | 'Text' | 'Markdown'>

// On unless /colors off was run; kept across sessions in $.store.
let enabled = true
let theme: ThemeName = DEFAULT_THEME
const STORE_KEY = 'enabled'
const THEME_KEY = 'theme'
const THEME_NAMES = Object.keys(THEMES).join(', ')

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
  const color = s.color ?? (s.code ? INLINE.code : s.bold ? INLINE.bold : undefined)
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
      if (l.task) return true
      const spans = parseInline(l.text)
      return spans.some(s => s.bold || s.code) || LABEL.test(spans[0]?.text ?? '')
    })
  })
}

function flowLine(els: Els, l: FlowLine, choices = false) {
  const { Box, Text } = els
  let spans = labelSpans(parseInline(l.text))
  // A done task reads as finished: dimmed and struck through, colors kept off.
  if (l.task === 'done') spans = spans.map(s => ({ text: s.text, dim: true, strike: true }))
  if (!l.marker && l.indent === 0) return <Text>{spansOut(els, spans)}</Text>
  const box =
    l.task === 'done' ? <Text color={STATUS.good} bold>[✓] </Text>
    : l.task === 'open' ? <Text color={STATUS.idle}>[ ] </Text>
    : choices && l.marker ? <Text color={CALLOUT.decision.color}>○ </Text>
    : undefined
  return (
    <Box flexDirection="row">
      <Box flexShrink={0}>
        <Text>
          {' '.repeat(l.indent) + (box ? '' : l.marker + ' ')}
          {box}
        </Text>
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

export function renderBlocks(els: Els, blocks: Block[], width: number, choices = false): RenderChildren[] {
  const { Box, Text, Markdown } = els
  return blocks.map(b => {
    switch (b.kind) {
      case 'heading':
        return heading(els, b.level, b.text)
      case 'rule':
        return <Text color={TABLE.border}>{'─'.repeat(Math.max(3, Math.min(width, 60)))}</Text>
      case 'flow':
        return <Box flexDirection="column">{b.lines.map(l => flowLine(els, l, choices))}</Box>
      case 'table': {
        const lines = layoutTable(b, width)
        if (!lines) return <Markdown text={tableSource(b)} />
        const summary = statusSummary(b)
        return (
          <Box flexDirection="column">
            {lines.map(spans => <Text wrap="truncate-end">{spansOut(els, spans)}</Text>)}
            {summary && <Text>{spansOut(els, [{ text: ' ' }, ...summary])}</Text>}
          </Box>
        )
      }
      case 'callout': {
        if (b.callout === 'decision') return decision(els, b, width)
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

// A decision is a question waiting on the reader, not a note: a filled
// band in place of an outline, and its list items drawn as choices.
function decision(els: Els, b: Extract<Block, { kind: 'callout' }>, width: number) {
  const { Box, Text } = els
  const color = CALLOUT.decision.color
  const title = b.title ?? CALLOUT.decision.title
  return (
    <Box flexDirection="column">
      <Box backgroundColor={color} paddingX={1}>
        <Text color="#16101a" bold>
          {'◆ ' + title.toUpperCase()}
        </Text>
      </Box>
      {b.body.length > 0 && (
        <Box flexDirection="column" gap={1} paddingLeft={2} paddingTop={1}>
          {renderBlocks(els, b.body, width - 2, true)}
        </Box>
      )}
    </Box>
  )
}

function tableSource(b: Extract<Block, { kind: 'table' }>): string {
  const row = (cells: string[]) => `| ${cells.map(c => c.replace(/\|/g, '\\|')).join(' | ')} |`
  const sep = b.align.map(a => (a === 'center' ? ':---:' : a === 'right' ? '---:' : '---'))
  return [row(b.header), `|${sep.join('|')}|`, ...b.rows.map(row)].join('\n')
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    enabled = (await $.store.get(STORE_KEY)) !== false
    const stored = await $.store.get(THEME_KEY)
    theme = isThemeName(stored) ? stored : DEFAULT_THEME
    applyTheme(theme)
    await $.command.register({
      name: 'colors',
      description: 'Colored replies: on, off, theme <name>, or show the current state',
      argumentHint: '[on|off|theme <name>]',
      isTerminalOnly: true,
    })
    return next(e)
  })

  on('command.run', { command: 'colors' }, async ($, e) => {
    const arg = e.args.trim().toLowerCase()
    const themeArg = /^theme(?:\s+(\S+))?$/.exec(arg)
    if (themeArg) {
      const name = themeArg[1]
      if (!name) return { text: `Theme: ${theme}. Available: ${THEME_NAMES}.` }
      if (!isThemeName(name)) return { text: `No theme "${name}". Available: ${THEME_NAMES}.` }
      theme = name
      applyTheme(theme)
      await $.store.set(THEME_KEY, theme)
      $.ui.invalidate('ui.render')
      return { text: `claudecolors theme: ${theme}.` }
    }
    if (arg === 'on' || arg === 'off') {
      enabled = arg === 'on'
      await $.store.set(STORE_KEY, enabled)
      $.ui.invalidate('ui.render')
    } else if (arg !== '') {
      return { text: 'Usage: /colors [on|off|theme <name>]' }
    }
    return {
      text: enabled
        ? `claudecolors is on (theme: ${theme}). /colors off for the normal look.`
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
