# Win-RoboCopy-GUI

A small, portable Electron GUI wrapper around Windows `robocopy`. Browse to a source and destination folder, save them as a named profile, and run one profile or a checked sequence of profiles back-to-back.

## Features

- Native folder-browse dialogs for source and destination
- Save/load/delete named source→destination profiles (stored in `profiles.json` next to the app)
- Check multiple profiles and run them in sequence, top-to-bottom
- Live progress bar (based on an initial `/L` dry-run file count)
- Per-job result summary: source file count, copied, skipped
- Stop button halts the queue; running again resumes, since robocopy skips files that already match at the destination

Copies only — the underlying command is always
`robocopy "<source>" "<destination>" /E /R:2 /W:2 /NP /V`
with no `/MIR`, `/PURGE`, or `/MOV`. Source data is never altered or deleted.

## Requirements

- Windows (robocopy is built in)
- [Electron](https://www.electronjs.org/) — install globally (`npm install -g electron`) or add it as a local devDependency

## Running

```
npm install    # if using a local Electron dependency
npx electron .
```

or double-click `Run RobocopyGUI.bat`.

## License

GPL-3.0 — see [LICENSE](LICENSE).

A Windows compiled installer is available on my web site. Assembled with C++


https://webgoodies.site/index.php/robocopy-gui

