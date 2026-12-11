# claudecolors

A Claude Code mod that redraws Claude's replies in the terminal with color that
carries meaning, so long structured replies are quicker to scan. Rendering is
local: no network calls and no model calls. Anything the mod does not draw
falls back to Claude Code's normal look.

## What it colors

- **Verified / Inferred / Unknown**: headings and labels (`**Verified:**`,
  `Inferred:` at the start of a line) in green, amber and grey.
- **Callouts** as colored boxes, using GitHub alert syntax:
  - `> [!DECISION]`: needs your decision (magenta)
  - `> [!DISAGREE]`: Claude disagrees (orange)
  - `> [!IMPORTANT]`, `> [!WARNING]`, `> [!CAUTION]`, `> [!NOTE]`, `> [!TIP]`
  - Text after the marker becomes the box title: `> [!IMPORTANT] Needs your decision`
- **Tables** drawn boxed and fitted to the terminal width, with status words
  colored by meaning: Done / ✓ green, In Progress amber, Backlog grey,
  failed / ✗ red. A table too wide to fit goes back to the normal renderer.
- **Headings** in a heading color, and **bold** in a highlight color.

Code blocks, plain quotes, HTML and anything else are left to Claude Code.
Colors and the status-word list are in `hooks/palette.ts`.

Claude will only use the markers if told to. A line like this in your
`CLAUDE.md` works:

> Label findings **Verified:**, **Inferred:** or **Unknown:**, or use those
> words as headings. Put anything that needs my decision in a `> [!DECISION]`
> callout and any point where you disagree with me in a `> [!DISAGREE]`
> callout. In status tables, start each status cell with a status word
> (Done, In Progress, Backlog, failed, ✓).

## Install

At the prompt of a Claude Code terminal session:

```
/plugin install claudecolors --marketplace taylorbird/claudecolors
```

Answer `y` to add the marketplace, then pick a scope.

From a shell:

```
claude plugin install claudecolors --marketplace taylorbird/claudecolors
```

## Switching it off

- `/colors off` hands every reply back to the normal renderer, and stays off
  in new sessions until `/colors on`.
- `/plugin` can disable or uninstall the mod entirely.

## Developing

```
claude --plugin-dir /path/to/claudecolors   # run from a working copy, hot-reloads on save
claude plugin test /path/to/claudecolors    # run the tests
claude plugin validate /path/to/claudecolors
```

## License

MIT
