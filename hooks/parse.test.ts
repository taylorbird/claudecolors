import { expect, test } from 'claude-code/testing'
import { parseBlocks } from './blocks'
import { cellWidth, parseInline, plain, wrapSpans } from './inline'
import { THEMES, leadingStatus, tint, type Theme } from './palette'
import { columnWidths, layoutTable, statusSummary } from './table'

test('blocks: headings, callouts, tables, flow, fences', async () => {
  const blocks = parseBlocks(
    [
      '## Verified',
      '- one **two**',
      '',
      '> [!IMPORTANT] Needs your decision',
      '> Pick **A** or B.',
      '',
      '| Task | Status |',
      '|---|:---:|',
      '| a | Done |',
      '',
      '```ts',
      '| not | a table |',
      '|---|---|',
      '```',
      '> just a quote',
    ].join('\n'),
  )
  expect(blocks.map(b => b.kind)).toEqual(['heading', 'flow', 'callout', 'table', 'markdown'])
  const callout = blocks[2] as Extract<(typeof blocks)[number], { kind: 'callout' }>
  expect(callout.callout).toBe('important')
  expect(callout.title).toBe('Needs your decision')
  expect(callout.body.map(b => b.kind)).toEqual(['flow'])
  const table = blocks[3] as Extract<(typeof blocks)[number], { kind: 'table' }>
  expect(table.align).toEqual(['left', 'center'])
  expect(table.rows).toEqual([['a', 'Done']])
  // The fence and the plain quote go to the normal renderer together.
  expect((blocks[4] as { text: string }).text).toContain('> just a quote')
})

test('blocks: custom DECISION and DISAGREE callouts', async () => {
  const [d, x] = parseBlocks('> [!DECISION]\n> ship it?\n\n> [!disagree]\n> no')
  expect(d).toMatchObject({ kind: 'callout', callout: 'decision', title: undefined })
  expect(x).toMatchObject({ kind: 'callout', callout: 'disagree' })
})

test('blocks: list continuation and html fall back', async () => {
  const [flow] = parseBlocks('- item\n  continues here\n- next')
  expect(flow).toEqual({
    kind: 'flow',
    lines: [
      { indent: 0, marker: '-', text: 'item continues here' },
      { indent: 0, marker: '-', text: 'next' },
    ],
  })
  expect(parseBlocks('see <details>x</details>')[0]?.kind).toBe('markdown')
})

test('inline: bold, code, italic, links, escapes', async () => {
  expect(parseInline('a **b `c`** _d_ [e](https://x.io) \\*f\\* snake_case_name')).toEqual([
    { text: 'a ' },
    { text: 'b ', bold: true },
    { text: 'c', bold: true, code: true },
    { text: ' ' },
    { text: 'd', italic: true },
    { text: ' ' },
    { text: 'e', underline: true },
    { text: ' (https://x.io)', dim: true },
    { text: ' *f* snake_case_name' },
  ])
})

test('widths: emoji and CJK take two cells', async () => {
  expect(cellWidth('ok')).toBe(2)
  expect(cellWidth('✅')).toBe(2)
  expect(cellWidth('✓')).toBe(1)
  expect(cellWidth('漢字')).toBe(4)
})

test('wrap: breaks at spaces, cuts long words, keeps styles', async () => {
  const lines = wrapSpans([{ text: 'aaa ' }, { text: 'bbb ccc', bold: true }, { text: ' dddddddddd' }], 7)
  expect(lines.map(plain)).toEqual(['aaa bbb', 'ccc', 'ddddddd', 'ddd'])
  expect(lines[0]).toEqual([{ text: 'aaa ' }, { text: 'bbb', bold: true }])
})

test('status words: whole words only, longest first', async () => {
  expect(leadingStatus('In Progress (2/3)')).toEqual({ status: 'active', length: 11 })
  expect(leadingStatus('Done')?.status).toBe('good')
  expect(leadingStatus('failed: timeout')?.status).toBe('bad')
  expect(leadingStatus('✅ merged')?.status).toBe('good')
  expect(leadingStatus('Backlog')?.status).toBe('idle')
  expect(leadingStatus('Donegal')).toBeUndefined()
  expect(leadingStatus('nothing')).toBeUndefined()
})

const T = {
  align: ['left', 'left'] as ('left' | 'center' | 'right')[],
  header: ['Task', 'Status'],
  rows: [
    ['Write the parser and the inline renderer for every block kind', 'Done'],
    ['Tables', 'In Progress'],
  ],
}

test('table: every line is exactly the width it was laid out for', async () => {
  for (const width of [30, 40, 60, 120]) {
    const lines = layoutTable(T, width)!
    const widths = new Set(lines.map(l => cellWidth(plain(l))))
    expect(widths.size).toBe(1)
    expect([...widths][0]!).toBeLessThanOrEqual(width)
  }
})

test('table: natural widths when it fits, wraps when it does not', async () => {
  const wide = layoutTable(T, 120)!
  expect(wide.length).toBe(6) // top, header, rule, 2 rows, bottom
  const narrow = layoutTable(T, 40)!
  expect(narrow.length).toBeGreaterThan(6)
  // Wrapped rows get a rule between them so each row reads as one.
  expect(narrow.filter(l => plain(l).startsWith('├')).length).toBe(2)
})

test('table: too many columns for the width falls back', async () => {
  const cells = [Array.from({ length: 12 }, () => [{ text: 'column' }])]
  expect(columnWidths(cells, 40)).toBeUndefined()
})

test('table: status cells are colored, the rest of the cell is not', async () => {
  const lines = layoutTable({ align: ['left'], header: ['S'], rows: [['Done (PR 3)'], ['failed']] }, 60)!
  const done = lines[3]!.find(s => s.text === 'Done')
  expect(done?.color).toBe('#4ec96b')
  expect(lines[3]!.find(s => s.text.includes('(PR 3)'))?.color).toBeUndefined()
  expect(lines[4]!.find(s => s.text === 'failed')?.color).toBe('#f2545b')
})

test('blocks: task list items are marked open or done', async () => {
  const [flow] = parseBlocks('- [ ] write tests\n- [x] ship v1\n- plain item')
  expect(flow).toEqual({
    kind: 'flow',
    lines: [
      { indent: 0, marker: '-', text: 'write tests', task: 'open' },
      { indent: 0, marker: '-', text: 'ship v1', task: 'done' },
      { indent: 0, marker: '-', text: 'plain item' },
    ],
  })
})

test('status summary: counts the column with the most status words', async () => {
  const summary = statusSummary({
    rows: [
      ['a', 'Done', 'good'],
      ['b', 'Done', 'good'],
      ['c', 'In Progress', 'x'],
      ['d', 'failed', 'x'],
      ['e', 'whatever', 'x'],
    ],
  })!
  expect(plain(summary)).toBe('✓ 2 · ● 1 · ✗ 1')
  expect(summary[0]?.color).toBe('#4ec96b')
  expect(statusSummary({ rows: [['a', 'Done'], ['b', 'nope']] })).toBeUndefined()
})

// WCAG contrast ratio between two hex colors.
const contrast = (a: string, b: string) => {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map(i => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * bl!
  }
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x)
  return (hi! + 0.05) / (lo! + 0.05)
}

test('light theme: every text color reads on white and on its own fill', async () => {
  const t: Theme = THEMES.light
  const { ground, onFill } = t.surface
  const low: string[] = []
  const check = (name: string, fg: string, bg: string) => {
    const c = contrast(fg, bg)
    if (c < 4.5) low.push(`${name} ${c.toFixed(2)}`)
  }
  const onGround = { ...t.epistemic, ...t.inline, ...t.callout, ...t.status, ...t.heading, header: t.table.header }
  for (const [k, v] of Object.entries(onGround)) check(k, v, ground)
  for (const [k, v] of Object.entries(t.callout)) check(`${k} title`, v, tint(v, 0.22, ground))
  for (const [k, v] of Object.entries(t.epistemic)) {
    check(`${k} chip`, v, tint(v, 0.3, ground))
    check(`${k} band`, onFill, v)
  }
  check('chip', t.heading.minor, tint(t.heading.major, 0.3, ground))
  check('band', onFill, t.heading.major)
  // Text inside a decision card sits on its tint.
  const card = tint(t.callout.decision, 0.16, ground)
  for (const [k, v] of Object.entries({ ...t.inline, ...t.status, ...t.epistemic, decision: t.callout.decision })) check(`${k} in card`, v, card)
  expect(low).toEqual([])
})
