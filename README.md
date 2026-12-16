# claudecolors

A Claude Code mod that redraws Claude's replies in the terminal with color that
carries meaning, so long structured replies are quicker to scan. Rendering is
local: no network calls and no model calls. Anything the mod does not draw
falls back to Claude Code's normal look.

## What it colors

- **Verified / Inferred / Unknown**: headings and labels (`**Verified:**`,
  `Inferred:` at the start of a line) in green, amber and grey, with a bar
  in that color beside each labeled finding.
- **Decisions**: `> [!DECISION]` draws as a tinted card, "◆ Needs your
  decision", with its list items as `○` choices (`●` for one marked ★), so a question waiting on you
  looks different from a note.
- **Callouts** as boxes with a colored title bar, using GitHub alert syntax:
  - `> [!DISAGREE]`: Claude disagrees (orange)
  - `> [!IMPORTANT]`, `> [!WARNING]`, `> [!CAUTION]`, `> [!NOTE]`, `> [!TIP]`
  - Text after the marker becomes the box title: `> [!NOTE] Before you merge`
- **Tables** drawn boxed and fitted to the terminal width, with status words
  colored by meaning: Done / ✓ green, In Progress amber, Backlog grey,
  failed / ✗ red. A table too wide to fit goes back to the normal renderer.
- **Headings**: level 1 as a filled band, level 2 as a chip, deeper ones in
  color. **Bold** in a highlight color.
- **Task lists** as `[ ]` and `[✓]`, done items dimmed and struck through.
- A **count line** under a status table, like `✓ 2 · ● 1 · ✗ 1`.
- Three themes, `classic` (the default) and `after-hours` (warm) for dark
  terminals and `light` for light ones, and
  a switch for each highlight: see Settings.

Code blocks, plain quotes, HTML and anything else are left to Claude Code.
Colors and the status-word list are in `hooks/palette.ts`.

## Setup: tell Claude to use the markers

The mod colors markers; it cannot make Claude write them. A plugin cannot
change Claude's instructions, so Claude uses the markers only if your
`CLAUDE.md` asks it to. Until that is set up, each new terminal session shows
a one-line note saying so.

Run `/colors setup`. It puts a request in your prompt box asking Claude to add
a "Reply markup (claudecolors)" section to `~/.claude/CLAUDE.md`. Read it,
then press Enter to send it. The section names only the highlights you have
on. `/colors setup skip` stops the note without adding anything.

## Install

At the prompt of a Claude Code terminal session:

```
/plugin install claudecolors --marketplace taylorbird/claudecolors
```

Answer `y` to add the marketplace, then pick a scope. The install also
offers the settings below; every one starts on.

From a shell:

```
claude plugin install claudecolors --marketplace taylorbird/claudecolors
```

## Settings

Everything is a row in `/config` (search for `claudecolors`):

| Row | What it does |
|---|---|
| Enabled | The whole mod. Off hands every reply back to Claude Code's own look. |
| Theme | `classic` (default), `after-hours`, or `light` for a light background. |
| Verified / Inferred / Unknown | Put a colored bar beside each finding and color those headings. |
| Decision card | Draw `[!DECISION]` as a tinted card with choices. |
| Callout boxes | Draw the other `[!…]` callouts as boxes with a title bar. |
| Boxed tables | Draw tables boxed and fitted to the width. |
| Status colors in tables | Color status words at the start of cells. |
| Status count line | Add the `✓ 2 · ● 1 · ✗ 1` line under status tables. |
| Task lists | Draw `- [ ]` and `- [x]` items as boxes. |
| Heading fills | Draw headings as a band, a chip or colored text. |
| Bold and code highlight | Draw `**bold**` and `` `code` `` in highlight colors. |

A highlight that is off falls back to Claude Code's normal look for that part
of the reply. Changes apply at once.

Shortcuts: `/colors setup` (see Setup), `/colors` says what is on, `/colors off` and `/colors on` flip
Enabled, and `/colors theme classic`, `after-hours` or `light` sets the
theme. `/plugin` can disable or uninstall the mod.

## Known limit

A reply taller than the terminal when it finishes keeps Claude Code's own
look: the terminal cannot redraw rows that have already scrolled away. Shorter
replies, and the parts of a reply still on screen, are drawn in color.

## Developing

```
claude --plugin-dir /path/to/claudecolors   # run from a working copy, hot-reloads on save
claude plugin test /path/to/claudecolors    # run the tests
claude plugin validate /path/to/claudecolors
```

## License

MIT
