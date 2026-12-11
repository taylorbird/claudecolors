import { expect, test, type TestBody } from 'claude-code/testing'

type Engine = Parameters<TestBody>[0]
type On = Parameters<TestBody>[1]

const REPLY = {
  plugin: 'claudecolors',
  component: 'AssistantMessage',
  requestId: 'reply-1',
} as const

// The engine stamps origin and presentation; a test leaves them out.
const cmd = (args: string) =>
  ({ command: 'colors', args }) as unknown as Parameters<Engine['command']['run']>[0]

// Stands in for the engine's own reply renderer beneath the mod.
const engineDraws = (on: On) =>
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text>
  })

const mount = ($: Engine, text: string, surface: 'terminal' | 'desktop' = 'terminal', columns = 100) =>
  $.ui.mount({
    ...REPLY,
    surface,
    viewport: { columns, rows: 40 },
    props: { text, isFirstOfReply: true },
  } as Parameters<Engine['ui']['mount']>[0])

test('Verified / Inferred / Unknown headings draw in green, amber, grey', async ($, on) => {
  engineDraws(on)
  const ui = await mount($, '## Verified\n- a\n\n## Inferred\n- b\n\n### Unknown: who owns it\n- c')

  expect((await ui.find({ type: 'Text', text: /^Verified$/ }))?.props.color).toBe('#4ec96b')
  expect((await ui.find({ type: 'Text', text: /^Inferred$/ }))?.props.color).toBe('#e8a33d')
  expect((await ui.find({ type: 'Text', text: /^Unknown/ }))?.props.color).toBe('#8a8f98')
  expect(await ui.find({ type: 'Text', text: /engine/ })).toBeUndefined()
  await ui.unmount()
})

test('labels inside running text take their meaning color', async ($, on) => {
  engineDraws(on)
  const ui = await mount($, '- **Inferred:** the cache is stale\n- Verified: the log shows it\n- plain **bold**')

  expect((await ui.find({ type: 'Text', text: /^Inferred:$/ }))?.props.color).toBe('#e8a33d')
  expect((await ui.find({ type: 'Text', text: /^Verified:$/ }))?.props.color).toBe('#4ec96b')
  expect((await ui.find({ type: 'Text', text: /^bold$/ }))?.props.color).toBe('#f5a6d8')
  await ui.unmount()
})

test('a decision callout draws as a colored box with its title', async ($, on) => {
  engineDraws(on)
  const ui = await mount($, '> [!IMPORTANT] Needs your decision\n> Merge now or wait for CI?')

  const title = await ui.find({ type: 'Text', text: /^Needs your decision$/ })
  expect(title?.props.color).toBe('#d670d6')
  const boxes = await ui.findAll({ type: 'Box' })
  expect(boxes.some(b => b.props.borderStyle === 'round' && b.props.borderColor === '#d670d6')).toBe(true)
  await ui.unmount()
})

test('a disagree callout without a title gets "I disagree"', async ($, on) => {
  engineDraws(on)
  const ui = await mount($, '> [!DISAGREE]\n> I think the retry hides the bug.')

  expect((await ui.find({ type: 'Text', text: /^I disagree$/ }))?.props.color).toBe('#ff8f40')
  await ui.unmount()
})

test('a table draws boxed, sized to the viewport, status words colored', async ($, on) => {
  engineDraws(on)
  const md = '| Item | Status |\n|---|---|\n| parser | Done |\n| tables | In Progress |\n| deploy | failed |'
  const ui = await mount($, md, 'terminal', 60)

  expect((await ui.find({ type: 'Text', text: /^┌─/ }))).toBeDefined()
  expect((await ui.find({ type: 'Text', text: /^Done$/ }))?.props.color).toBe('#4ec96b')
  expect((await ui.find({ type: 'Text', text: /^In Progress$/ }))?.props.color).toBe('#e8a33d')
  expect((await ui.find({ type: 'Text', text: /^failed$/ }))?.props.color).toBe('#f2545b')
  await ui.unmount()
})

test('a table too wide for the viewport goes back to the normal renderer', async ($, on) => {
  engineDraws(on)
  const cols = Array.from({ length: 10 }, (_, k) => `col${k}`)
  const md = `| ${cols.join(' | ')} |\n|${cols.map(() => '---').join('|')}|\n| ${cols.join(' | ')} |`
  const ui = await mount($, md, 'terminal', 40)

  const markdown = await ui.find({ type: 'Markdown' })
  expect(String(markdown?.props.text)).toContain('| col0 |')
  await ui.unmount()
})

test('code fences stay with the normal renderer beside drawn blocks', async ($, on) => {
  engineDraws(on)
  const ui = await mount($, '## Plan\n\n```ts\nconst x = 1\n```')

  expect(String((await ui.find({ type: 'Markdown' }))?.props.text)).toContain('const x = 1')
  await ui.unmount()
})

test('a reply with nothing of ours goes to the normal renderer', async ($, on) => {
  engineDraws(on)
  const ui = await mount($, 'Just a plain answer.\n\n- a list\n- of things\n\n```\n## Verified inside code\n```')

  expect((await ui.find({ type: 'Text', text: /engine/ }))?.text).toBe('engine')
  await ui.unmount()
})

test('other surfaces keep the normal renderer', async ($, on) => {
  engineDraws(on)
  const ui = await mount($, '## Verified\n- a', 'desktop')

  expect((await ui.find({ type: 'Text', text: /engine/ }))?.text).toBe('engine')
  await ui.unmount()
})

test('/colors off hands every reply back, /colors on takes them again', async ($, on) => {
  engineDraws(on)
  const stored: Record<string, unknown> = {}
  on('store.get', (_, e) => ({ value: stored[e.key] }))
  on('store.set', (_, e) => { stored[e.key] = e.value; return { value: undefined } })
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const off = await $.command.run(cmd('off'))
  expect(off.text).toContain('off')
  expect(stored.enabled).toBe(false)
  let ui = await mount($, '## Verified\n- a')
  expect((await ui.find({ type: 'Text', text: /engine/ }))?.text).toBe('engine')
  await ui.unmount()

  await $.command.run(cmd('on'))
  ui = await mount($, '## Verified\n- a')
  expect(await ui.find({ type: 'Text', text: /engine/ })).toBeUndefined()
  await ui.unmount()
})

test('the mod draws the reply bullet on the first block only', async ($, on) => {
  engineDraws(on)
  let ui = await mount($, '## Verified\n- a')
  expect((await ui.find({ type: 'Text', text: /^⏺$/ }))).toBeDefined()
  await ui.unmount()

  ui = await $.ui.mount({
    ...REPLY,
    surface: 'terminal',
    viewport: { columns: 100, rows: 40 },
    props: { text: '## Verified\n- a', isFirstOfReply: false },
  } as Parameters<Engine['ui']['mount']>[0])
  expect(await ui.find({ type: 'Text', text: /⏺/ })).toBeUndefined()
  await ui.unmount()
})

test('task lists: open boxes grey, done boxes green with the text struck through', async ($, on) => {
  engineDraws(on)
  const ui = await mount($, '- [ ] write tests\n- [x] ship **v1**')

  const colorsOf = async (text: RegExp) => (await ui.findAll({ type: 'Text', text })).map(t => t.props.color)
  expect(await colorsOf(/^\[ \] $/)).toContain('#8a8f98')
  expect(await colorsOf(/^\[✓\] $/)).toContain('#4ec96b')
  const done = await ui.find({ type: 'Text', text: /^v1$/ })
  expect(done?.props.strikethrough).toBe(true)
  expect(done?.props.color).toBeUndefined()
  await ui.unmount()
})

test('a status table gets a count line under it', async ($, on) => {
  engineDraws(on)
  const md = '| Item | Status |\n|---|---|\n| a | Done |\n| b | Done |\n| c | failed |'
  const ui = await mount($, md)

  expect((await ui.find({ type: 'Text', text: /^✓ 2$/ }))?.props.color).toBe('#4ec96b')
  expect((await ui.find({ type: 'Text', text: /^✗ 1$/ }))?.props.color).toBe('#f2545b')
  await ui.unmount()
})

test('/colors theme after-hours recolors replies and is remembered', async ($, on) => {
  engineDraws(on)
  const stored: Record<string, unknown> = {}
  on('store.get', (_, e) => ({ value: stored[e.key] }))
  on('store.set', (_, e) => { stored[e.key] = e.value; return { value: undefined } })
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const bad = await $.command.run(cmd('theme nope'))
  expect(bad.text).toContain('after-hours')

  await $.command.run(cmd('theme after-hours'))
  expect(stored.theme).toBe('after-hours')
  let ui = await mount($, '## Verified\n- a **b**')
  expect((await ui.find({ type: 'Text', text: /^Verified$/ }))?.props.color).toBe('#4ade80')
  expect((await ui.find({ type: 'Text', text: /^b$/ }))?.props.color).toBe('#5eead4')
  await ui.unmount()

  await $.command.run(cmd('theme default'))
  ui = await mount($, '## Verified\n- a')
  expect((await ui.find({ type: 'Text', text: /^Verified$/ }))?.props.color).toBe('#4ec96b')
  await ui.unmount()
})

test('a decision draws as a filled band with its options as choices', async ($, on) => {
  engineDraws(on)
  const ui = await mount($, '> [!DECISION]\n> Where should it go?\n> - **A** here\n> - **B** there')

  const boxes = await ui.findAll({ type: 'Box' })
  expect(boxes.some(b => b.props.backgroundColor === '#d670d6')).toBe(true)
  expect(boxes.some(b => b.props.borderStyle !== undefined)).toBe(false)
  expect(await ui.find({ type: 'Text', text: /^◆ NEEDS YOUR DECISION$/ })).toBeDefined()
  expect((await ui.findAll({ type: 'Text', text: /^○ $/ })).length).toBeGreaterThanOrEqual(2)
  await ui.unmount()
})
