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

test('a callout draws as a box with a tinted title bar', async ($, on) => {
  engineDraws(on)
  const ui = await mount($, '> [!IMPORTANT] Needs your decision\n> Merge now or wait for CI?')

  const title = await ui.find({ type: 'Text', text: /^NEEDS YOUR DECISION$/ })
  expect(title?.props.color).toBe('#d670d6')
  const boxes = await ui.findAll({ type: 'Box' })
  expect(boxes.some(b => b.props.borderStyle === 'single')).toBe(true)
  await ui.unmount()
})

test('a disagree callout without a title gets "I disagree"', async ($, on) => {
  engineDraws(on)
  const ui = await mount($, '> [!DISAGREE]\n> I think the retry hides the bug.')

  expect((await ui.find({ type: 'Text', text: /^⚑ I DISAGREE$/ }))?.props.color).toBe('#ff8f40')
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

test('a decision draws as a tinted card, the recommended choice filled', async ($, on) => {
  engineDraws(on)
  const ui = await mount($, '> [!DECISION]\n> Where should it go?\n> - **A** here\n> - **B** there ★')

  const boxes = await ui.findAll({ type: 'Box' })
  expect(boxes.some(b => b.props.backgroundColor)).toBe(true)
  expect((await ui.find({ type: 'Text', text: /^┃\n/ }))?.props.color).toBe('#d670d6')
  expect(await ui.find({ type: 'Text', text: /^◆ Needs your decision$/ })).toBeDefined()
  expect((await ui.findAll({ type: 'Text', text: /^Where should it go\?$/ })).some(t => t.props.bold)).toBe(true)
  expect(await ui.find({ type: 'Text', text: /^○ $/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^● $/ })).toBeDefined()
  await ui.unmount()
})

test('headings: a band, a chip, then colored text', async ($, on) => {
  engineDraws(on)
  const ui = await mount($, '# Top\n\n## Mid\n\n### Low')

  const fills = (await ui.findAll({ type: 'Box' })).filter(b => b.props.backgroundColor)
  expect(fills.map(b => b.text)).toEqual(['TOP', 'Mid'])
  expect(fills[0]!.props.backgroundColor).toBe('#7aa2f7')
  expect((await ui.find({ type: 'Text', text: /^Low$/ }))?.props.color).toBe('#89b4fa')
  await ui.unmount()
})

test('each labeled finding gets its own bar, in a list or on plain lines', async ($, on) => {
  engineDraws(on)
  for (const md of ['- **Verified:** a\n- **Inferred:** b', '**Verified:** a\n**Inferred:** b']) {
    const ui = await mount($, md)
    const bars = await ui.findAll({ type: 'Text', text: /^┃\n/ })
    expect(bars.map(b => b.props.color)).toEqual(['#4ec96b', '#e8a33d'])
    expect(await ui.find({ type: 'Text', text: /^Inferred: b$/ })).toBeDefined()
    await ui.unmount()
  }
})

// Stands in for the engine's /config: records each change the mod makes.
const configStandIn = (on: On) => {
  const set: Record<string, unknown> = {}
  on('config.list', () => ({ value: [] }))
  on('config.set', (_, e) => {
    set[e.key] = e.value
    return { value: e.value }
  })
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  return set
}

test('/colors off and on write the Enabled row in /config', async ($, on) => {
  engineDraws(on)
  const set = configStandIn(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  expect((await $.command.run(cmd('off'))).text).toContain('Off')
  expect(set['claudecolors.enabled']).toBe(false)
  let ui = await mount($, '## Verified\n- a')
  expect((await ui.find({ type: 'Text', text: /engine/ }))?.text).toBe('engine')
  await ui.unmount()

  await $.command.run(cmd('on'))
  expect(set['claudecolors.enabled']).toBe(true)
  ui = await mount($, '## Verified\n- a')
  expect(await ui.find({ type: 'Text', text: /engine/ })).toBeUndefined()
  await ui.unmount()
})

test('/colors theme writes the Theme row and recolors', async ($, on) => {
  engineDraws(on)
  const set = configStandIn(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  expect((await $.command.run(cmd('theme nope'))).text).toContain('after-hours')
  await $.command.run(cmd('theme after-hours'))
  expect(set['claudecolors.theme']).toBe('after-hours')
  const ui = await mount($, '## Verified\n- a **b**')
  expect((await ui.find({ type: 'Text', text: /^Verified$/ }))?.props.color).toBe('#4ade80')
  await ui.unmount()
  await $.command.run(cmd('theme classic'))
})

test('the Theme option picks the palette at load', { options: { theme: 'after-hours' } }, async ($, on) => {
  engineDraws(on)
  const ui = await mount($, '## Verified\n- a')
  expect((await ui.find({ type: 'Text', text: /^Verified$/ }))?.props.color).toBe('#4ade80')
  await ui.unmount()
})

test('Enabled off in /config hands every reply back', { options: { enabled: false } }, async ($, on) => {
  engineDraws(on)
  const ui = await mount($, '## Verified\n- a')
  expect((await ui.find({ type: 'Text', text: /engine/ }))?.text).toBe('engine')
  await ui.unmount()
})

test('tables off: the table goes back to the normal renderer as written', { options: { tables: false } }, async ($, on) => {
  engineDraws(on)
  const ui = await mount($, '## Plan\n\n| A | B |\n|---|---|\n| x | Done |')
  expect(await ui.find({ type: 'Text', text: /^┌/ })).toBeUndefined()
  expect(String((await ui.find({ type: 'Markdown' }))?.props.text)).toContain('| x | Done |')
  await ui.unmount()
})

test('decisions off: the decision goes back as a plain quote', { options: { decisions: false } }, async ($, on) => {
  engineDraws(on)
  const ui = await mount($, '## Plan\n\n> [!DECISION]\n> Pick one')
  expect(await ui.find({ type: 'Text', text: /NEEDS YOUR DECISION/ })).toBeUndefined()
  expect(String((await ui.find({ type: 'Markdown' }))?.props.text)).toContain('> [!DECISION]')
  await ui.unmount()
})

test('status colors and the count line can each be switched off',
  { options: { statusColors: false, countLine: false } }, async ($, on) => {
  engineDraws(on)
  const ui = await mount($, '| Item | Status |\n|---|---|\n| a | Done |\n| b | failed |')
  expect(await ui.find({ type: 'Text', text: /^┌/ })).toBeDefined()
  expect((await ui.find({ type: 'Text', text: /^Done/ }))?.props.color).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /✓ 1/ })).toBeUndefined()
  await ui.unmount()
})

test('highlight off: a reply with only bold goes to the normal renderer', { options: { highlight: false } }, async ($, on) => {
  engineDraws(on)
  const ui = await mount($, 'Some **bold** and `code`.')
  expect((await ui.find({ type: 'Text', text: /engine/ }))?.text).toBe('engine')
  await ui.unmount()
})

test('task lists off: items read as written', { options: { taskLists: false } }, async ($, on) => {
  engineDraws(on)
  const ui = await mount($, '## Plan\n\n- [x] ship\n- [ ] test')
  expect(await ui.find({ type: 'Text', text: /^\[✓\] $/ })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /\[x\] ship/ })).toBeDefined()
  await ui.unmount()
})

test('labels off: a Verified heading takes the plain heading color', { options: { labels: false } }, async ($, on) => {
  engineDraws(on)
  const ui = await mount($, '## Verified\n- a')
  expect((await ui.find({ type: 'Text', text: /^Verified$/ }))?.props.color).toBe('#89b4fa')
  await ui.unmount()
})

// Records the transcript notices and prompt-box fills the mod makes.
const setupStandIns = (on: On, stored: Record<string, unknown> = {}) => {
  const logs: string[] = []
  const fills: string[] = []
  on('store.get', (_, e) => ({ value: stored[e.key] }))
  on('store.set', (_, e) => { stored[e.key] = e.value; return { value: undefined } })
  on('ui.log', (_, e) => { logs.push(e.text); return { value: undefined } })
  on('prompt.fill', (_, e) => { fills.push(e.text); return { isFilled: true, text: e.text, cursor: e.text.length } })
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  return { logs, fills, stored }
}

test('setup: a terminal session says how to make Claude use the markers', async ($, on) => {
  const { logs } = setupStandIns(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  expect(logs.some(l => l.includes('/colors setup'))).toBe(true)
})

test('setup: no note once setup is done', async ($, on) => {
  const { logs } = setupStandIns(on, { setupDone: true })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  expect(logs.length).toBe(0)
})

test('setup: /colors setup puts the CLAUDE.md request in the prompt box', async ($, on) => {
  const { fills, stored } = setupStandIns(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const out = await $.command.run(cmd('setup'))
  expect(out.text).toContain('prompt box')
  expect(stored.setupDone).toBe(true)
  expect(fills[0]).toContain('~/.claude/CLAUDE.md')
  expect(fills[0]).toContain('## Reply markup (claudecolors)')
  expect(fills[0]).toContain('[!DECISION]')
})

test('setup: skip stops the note without filling anything', async ($, on) => {
  const { fills, stored } = setupStandIns(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.command.run(cmd('setup skip'))
  expect(stored.setupDone).toBe(true)
  expect(fills.length).toBe(0)
})

test('setup: the line leaves out highlights that are off', { options: { callouts: false, taskLists: false } }, async ($, on) => {
  const { fills } = setupStandIns(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.command.run(cmd('setup'))
  expect(fills[0]).not.toContain('[!DISAGREE]')
  expect(fills[0]).not.toContain('- [ ]')
  expect(fills[0]).toContain('[!DECISION]')
})

test('light theme: fills are pale and band text is white', { options: { theme: 'light' } }, async ($, on) => {
  engineDraws(on)
  const ui = await mount($, '# Top\n\n> [!DECISION]\n> Which?')
  const fills = (await ui.findAll({ type: 'Box' })).map(b => b.props.backgroundColor).filter(Boolean)
  expect(fills).toEqual(['#1d4ed8', '#ecdaed'])
  expect((await ui.find({ type: 'Text', text: /^TOP$/ }))?.props.color).toBe('#ffffff')
  await ui.unmount()
})
