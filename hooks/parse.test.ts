import { expect, test } from 'claude-code/testing'
import { parseBlocks } from './blocks'
import { cellWidth, parseInline, plain, wrapSpans } from './inline'
import { leadingStatus } from './palette'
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
  expect(done?.color).toBe('#4ade80')
  expect(lines[3]!.find(s => s.text.includes('(PR 3)'))?.color).toBeUndefined()
  expect(lines[4]!.find(s => s.text === 'failed')?.color).toBe('#ff6b6b')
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
  expect(summary[0]?.color).toBe('#4ade80')
  expect(statusSummary({ rows: [['a', 'Done'], ['b', 'nope']] })).toBeUndefined()
})
