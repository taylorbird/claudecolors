import type { Elements, EngineInterface, Register, RenderChildren } from 'claude-code'
import { parseBlocks, pushMarkdown, type Block, type FlowLine } from './blocks'
import { FEATURES, ON, setFeatures } from './features'
import { parseInline, plain, type Span } from './inline'
import {
  CALLOUT, DEFAULT_THEME, EPISTEMIC, HEADING, INLINE, STATUS, SURFACE, TABLE, THEMES, applyTheme, epistemicOf, isThemeName, tint,
  type ThemeName,
} from './palette'
import { layoutTable, statusSummary } from './table'
import { setupRequest } from './setup'

type Els = Pick<Elements['terminal'], 'Box' | 'Text' | 'Markdown'>

// Read from the plugin's /config options each time the module loads; a
// change in /config reloads the module with the new values.
let enabled = true
let theme: ThemeName = DEFAULT_THEME
const SETUP_KEY = 'setupDone'
const THEME_NAMES = Object.keys(THEMES).join(', ')

// Replacing the row replaces Claude Code's gutter too, so the mod draws it:
// "⏺ " on a reply's first block, two spaces on the rest, a blank row above.
const GUTTER = 2

const LABEL = /^(verified|inferred|unknown)(\s*(?:\([^)]*\))?\s*[:—–]|\s+-\s)/i

/** Bold labels anywhere, and a plain "Verified:" opening the line, by meaning. */
export function labelSpans(spans: Span[]): Span[] {
  if (!ON.labels) return spans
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
  const color = s.color ?? (!ON.highlight ? undefined : s.code ? INLINE.code : s.bold ? INLINE.bold : undefined)
  if (color) p.color = color
  if (s.bold) p.bold = true
  if (s.italic) p.italic = true
  if (s.strike) p.strikethrough = true
  if (s.underline) p.underline = true
  if (s.dim) p.dimColor = true
  return p
}

const spansOut = ({ Text }: Els, spans: Span[]) => spans.map(s => <Text {...styleOf(s)}>{s.text}</Text>)

/** Hands tables and callouts whose switch is off back as their markdown. */
export function applyFeatures(blocks: Block[]): Block[] {
  const out: Block[] = []
  for (const b of blocks) {
    const off =
      (b.kind === 'table' && !ON.tables) ||
      (b.kind === 'callout' && !(b.callout === 'decision' ? ON.decisions : ON.callouts))
    if (off) pushMarkdown(out, b.source)
    else if (b.kind === 'markdown') pushMarkdown(out, b.text)
    else out.push(b.kind === 'callout' ? { ...b, body: applyFeatures(b.body) } : b)
  }
  return out
}

/** Whether the reply holds anything the mod draws differently. */
export function hasOwnBlocks(blocks: Block[]): boolean {
  return blocks.some(b => {
    switch (b.kind) {
      case 'markdown':
        return false
      case 'heading':
        return ON.headings || (ON.labels && epistemicOf(b.text) !== undefined)
      case 'flow':
        return b.lines.some(l => {
          if (l.task && ON.taskLists) return true
          const spans = parseInline(l.text)
          if (ON.highlight && spans.some(s => s.bold || s.code)) return true
          return ON.labels && (LABEL.test(spans[0]?.text ?? '') || spans.some(s => s.bold && epistemicOf(s.text)))
        })
      default:
        return true
    }
  })
}

// A bar down the left of `content`, as tall as it is. The "quote" border style
// keeps a blank row above and below, so the bar is a column of its own: more
// rows than any finding needs, out of the flow, clipped to the content's height.
const BAR = Array(200).fill('┃').join('\n')
function barred({ Box, Text }: Els, color: string, content: RenderChildren, fill?: string) {
  return (
    <Box flexDirection="row" {...(fill ? { backgroundColor: fill } : {})}>
      <Box width={1} flexShrink={0} overflow="hidden">
        <Box position="absolute" top={0} left={0}>
          <Text color={color}>{BAR}</Text>
        </Box>
      </Box>
      <Box flexDirection="column" flexGrow={1} flexShrink={1} paddingLeft={1}>
        {content}
      </Box>
    </Box>
  )
}

/** Sets a recommendation's ★ apart in the active color. */
const starSpans = (s: Span): Span[] =>
  s.text.split(/(★)/).filter(t => t !== '').map(t => (t === '★' ? { text: t, color: STATUS.active } : { ...s, text: t }))

function flowLine(els: Els, line: FlowLine, choices = false) {
  const { Box, Text } = els
  // With task lists off, a task item reads as written: "[ ] ..." text.
  const l: FlowLine =
    line.task && !ON.taskLists
      ? { indent: line.indent, marker: line.marker, text: `${line.task === 'done' ? '[x]' : '[ ]'} ${line.text}` }
      : line
  let spans = labelSpans(parseInline(l.text))
  // A done task reads as finished: dimmed and struck through, colors kept off.
  if (l.task === 'done') spans = spans.map(s => ({ text: s.text, dim: true, strike: true }))
  // A finding carries a bar in its meaning color down its left side, wrapped
  // rows included. The bar stands in for a bullet; a number is kept.
  const first = spans[0]
  const ep = ON.labels && !l.task && first?.bold && !first.code ? epistemicOf(first.text) : undefined
  if (ep) {
    const number = /^\d/.test(l.marker) ? [{ text: l.marker + ' ' }] : []
    return (
      <Box marginLeft={l.indent}>
        {barred(els, EPISTEMIC[ep], <Text>{spansOut(els, [...number, ...spans])}</Text>)}
      </Box>
    )
  }
  if (!l.marker && l.indent === 0) return <Text>{spansOut(els, spans)}</Text>
  const picked = choices && l.text.includes('★')
  if (picked) spans = spans.flatMap(starSpans)
  const box =
    l.task === 'done' ? <Text color={STATUS.good} bold>[✓] </Text>
    : l.task === 'open' ? <Text color={STATUS.idle}>[ ] </Text>
    : choices && l.marker ? <Text color={CALLOUT.decision.color}>{picked ? '● ' : '○ '}</Text>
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

// Level 1 is a full-width band, level 2 a chip, deeper ones colored text. A
// Verified, Inferred or Unknown heading is filled in its meaning color.
function heading(els: Els, level: number, text: string) {
  const { Box, Text } = els
  const ep = ON.labels ? epistemicOf(text) : undefined
  const words = plain(parseInline(text))
  if (!ON.headings) return ep ? <Text bold color={EPISTEMIC[ep]}>{words}</Text> : <Text bold>{words}</Text>
  const major = ep ? EPISTEMIC[ep] : HEADING.major
  const minor = ep ? EPISTEMIC[ep] : HEADING.minor
  if (level === 1) {
    return (
      <Box backgroundColor={major} paddingX={1}>
        <Text bold color={SURFACE.onFill}>{words.toUpperCase()}</Text>
      </Box>
    )
  }
  if (level === 2) {
    return (
      <Box alignSelf="flex-start" backgroundColor={tint(major, 0.3)} paddingX={1}>
        <Text bold color={minor}>{words}</Text>
      </Box>
    )
  }
  return <Text bold color={minor}>{words}</Text>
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
        const summary = ON.countLine ? statusSummary(b) : undefined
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
        const flag = b.callout === 'disagree' ? '⚑ ' : ''
        return (
          <Box flexDirection="column" borderStyle="single" borderColor={tint(color, 0.5)}>
            <Box backgroundColor={tint(color, 0.22)} paddingX={1}>
              <Text bold color={color}>{flag + (b.title ?? title).toUpperCase()}</Text>
            </Box>
            {b.body.length > 0 && (
              <Box flexDirection="column" gap={1} paddingX={1}>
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

// A decision is a question waiting on the reader, not a note: a tinted card
// with an edge bar, its question in bold and its list items drawn as choices.
function decision(els: Els, b: Extract<Block, { kind: 'callout' }>, width: number) {
  const { Box, Text } = els
  const color = CALLOUT.decision.color
  const body = [...b.body]
  const head = body[0]
  let question: Span[] | undefined
  if (head?.kind === 'flow' && head.lines[0]?.marker === '') {
    question = parseInline(head.lines[0].text).map(s => ({ ...s, bold: true, color: s.bold || s.code ? undefined : 'text' }))
    if (head.lines.length > 1) body[0] = { ...head, lines: head.lines.slice(1) }
    else body.shift()
  }
  return barred(
    els,
    color,
    [
      <Text bold color={color}>{'◆ ' + (b.title ?? CALLOUT.decision.title)}</Text>,
      question && <Text>{spansOut(els, question)}</Text>,
      body.length > 0 && (
        <Box flexDirection="column" gap={1}>
          {renderBlocks(els, body, width - 3, true)}
        </Box>
      ),
    ],
    tint(color, 0.16),
  )
}

function tableSource(b: Extract<Block, { kind: 'table' }>): string {
  const row = (cells: string[]) => `| ${cells.map(c => c.replace(/\|/g, '\\|')).join(' | ')} |`
  const sep = b.align.map(a => (a === 'center' ? ':---:' : a === 'right' ? '---:' : '---'))
  return [row(b.header), `|${sep.join('|')}|`, ...b.rows.map(row)].join('\n')
}

// The /config row key of one of this plugin's options, as the engine names it.
async function configKey($: EngineInterface, field: string) {
  try {
    const rows = await $.config.list()
    const row = rows.find(r => r.key.startsWith('claudecolors') && r.key.endsWith(`.${field}`))
    if (row) return row.key
  } catch {}
  return `claudecolors.${field}`
}

export const register: Register = (on, options) => {
  setFeatures(options)
  enabled = options.enabled !== false
  theme = isThemeName(options.theme) ? options.theme : DEFAULT_THEME
  applyTheme(theme)

  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'colors',
      description: 'Colored replies: on, off, theme <name>, setup, or show what is on',
      argumentHint: '[on|off|theme <name>|setup]',
      isTerminalOnly: true,
    })
    // Until setup is done, say once a session what makes Claude use the markers.
    if (enabled && e.surface === 'terminal' && (await $.store.get(SETUP_KEY)) !== true) {
      $.ui.log(
        // Claude Code puts the plugin's name in front of the line.
        'Claude writes the markers this mod colors only if your CLAUDE.md asks it to. ' +
          'Run /colors setup to add that (you see the request before it is sent), or /colors setup skip to stop this note.',
      )
    }
    return next(e)
  })

  on('command.run', { command: 'colors' }, async ($, e) => {
    const arg = e.args.trim().toLowerCase()
    const set = async (field: string, value: boolean | string) => {
      await $.config.set({ key: await configKey($, field), value })
      $.ui.invalidate('ui.render')
    }
    if (arg === 'setup' || arg === 'setup skip') {
      await $.store.set(SETUP_KEY, true)
      if (arg === 'setup skip') return { text: 'Setup note off. /colors setup still adds the CLAUDE.md line.' }
      await $.prompt.fill({ text: setupRequest(), mode: 'replace' })
      return { text: 'The request is in your prompt box. Read it, then press Enter to send it.' }
    }
    const themeArg = /^theme(?:\s+(\S+))?$/.exec(arg)
    if (themeArg) {
      const name = themeArg[1]
      if (!name) return { text: `Theme: ${theme}. Available: ${THEME_NAMES}.` }
      if (!isThemeName(name)) return { text: `No theme "${name}". Available: ${THEME_NAMES}.` }
      theme = name
      applyTheme(theme)
      await set('theme', name)
      return { text: `Theme set to ${theme}.` }
    }
    if (arg === 'on' || arg === 'off') {
      enabled = arg === 'on'
      await set('enabled', enabled)
    } else if (arg !== '') {
      return { text: 'Usage: /colors [on|off|theme <name>|setup|setup skip]' }
    }
    if (!enabled) return { text: 'Off: replies use the normal look. /colors on to switch back.' }
    const off = FEATURES.filter(f => !ON[f])
    return {
      text:
        `On, theme ${theme}. ` +
        (off.length ? `Switched off: ${off.join(', ')}. ` : 'Every highlight is on. ') +
        'Turn highlights on or off in /config.',
    }
  })

  on('ui.render', { component: 'AssistantMessage' }, ($, e, next) => {
    if (!enabled || e.surface !== 'terminal' || e.props.isSummary) return next(e)

    const blocks = applyFeatures(parseBlocks(e.props.text))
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
