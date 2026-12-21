# noteit

Todos and markdown notes for macOS, built for the keyboard (Electron + React + TypeScript, CodeMirror 6 with vim mode).

## Install on a Mac

1. Download `noteit-<version>-mac-universal.dmg` from the [Releases](../../releases) page (runs on Apple silicon and Intel).
2. Open it and drag **noteit** to **Applications**.
3. The app isn't signed with an Apple Developer ID, so the first launch is blocked. Either:
   - open **System Settings → Privacy & Security**, scroll down and click **Open Anyway** next to the noteit message; or
   - run `xattr -dr com.apple.quarantine /Applications/noteit.app` in Terminal.

Your notes and todos live in `~/Documents/noteit`, so copy that folder (or sync it with iCloud Drive / Dropbox) to bring them to another Mac.

## Build a release

```sh
npm run dist:mac   # → dist/noteit-<version>-mac-universal.dmg and .zip
```

Bump `version` in `package.json` first, then attach the .dmg to a new GitHub release.

## Run

```sh
npm install
npm run dev        # development with hot reload
npm test           # unit tests (search, todo sort/filter, path safety)
npm run typecheck
npm run build:mac  # → dist/mac-arm64/noteit.app (drag to /Applications)
```

## Data

- Notes: `~/Documents/noteit/notes/*.md` (plain markdown; edits made in other editors show up live)
- Todos: `~/Documents/noteit/todos.json`
- App settings (theme, layout, last note): `~/Library/Application Support/noteit/settings.json`

## Notes: saving, history, links and images

- **Saving:** notes save automatically half a second after you stop typing. `:w` or ⌘S saves right away.
- **Vim:** `jj` (typed quickly in insert mode) goes back to normal mode, like Esc.
- **Version history:** a copy of a note is kept at most every 5 minutes while you edit, whenever you switch notes, before a restore, before a delete, and when the app quits. Copies live in `~/Documents/noteit/.history/<note>/`, with older ones thinned to one per day after a day and one per week after a month. ⌘⇧H (or the clock button) shows a diff and lets you restore a version.
- **Links:** `[[Note title]]`, `[[Note title|shown text]]` and `[[Note title#Heading]]`. Typing `[[` suggests titles. Click a link in the preview, ⌘-click it in the editor, or press `gf` in vim to open it; a link to a missing note creates the note. Renaming a note updates links to it. Plain `[text](Other%20Note.md)` links work too.
- **Images:** paste (⌘V) or drop an image into the editor. It is saved to `notes/attachments/` and inserted as `![](attachments/…png)`, which shows in the preview and in other markdown apps.

## Shortcuts

Press **⌘/** in the app for the full list, or **⌘K** for the command palette.

| | |
| --- | --- |
| ⌘1 / ⌘2, ⌃Tab | Todos / Notes |
| ⌘N | New note (Notes) / new task (Todos) |
| ⌘P | Quick open note by title |
| ⌘⇧F | Search all notes (titles + contents) |
| ⌘F / ⌘⌥F | Find / replace in note |
| ⌘E | Cycle editor / split / preview |
| ⌘⇧V | Toggle vim mode |
| ⌘⇧H | Version history of the note |
| ⌘⇧L | Cycle theme (system / light / dark) |

### Quick add

Type the date, priority and list right in the task:

| You type | Result |
| --- | --- |
| `Ship release notes @fri !4` | Due upcoming Friday, Urgent |
| `Call dentist @tomorrow @high` | Due tomorrow, High |
| `Water plants @2` | Due in two days |
| `Party @21dec` | Due 21 December (also `@dec21`, `@12/21`, `@21/12`, `@2026-12-21`) |
| `Pay rent @1st !3` | Due on the next 1st, High |
| `Pick up prescription #errands/pharmacy @today` | In Errands › Pharmacy, due today |

Dates: `@today @tmr @yesterday @mon…@sun @nextfri @nextweek @weekend @eow @eom @0 @2 @3d @2w @1m @1st @21dec @21dec2027 @12/21 @2026-12-21 @nodate`.
Priority: `@urgent @high @medium @low` or `!1`–`!4`. Lists: `#name` or `#parent/child`. Unknown words like `@bob` stay in the title.

### Task list

Multi-select with ⌘-click, ⇧-click, `⇧J`/`⇧K`, `v` or ⌘A, then `x`, `0–4`, `d`, `c` or ⌫ apply to all selected tasks. Drag tasks onto a folder to move them; drag folders onto folders to nest them (or onto the top/bottom edge to reorder). `m` moves the current folder from the keyboard.

Task list: `j/k` move, `x` complete, `e` edit, `d` due date (`t`/`m`/`w`/`x` in the picker), `c` move to list, `0–4` priority, `s`/`⇧S` sort, `n` new, `/` filter, `⇧H` show completed, `h/l` sidebar/list.

## License

MIT. See [LICENSE](LICENSE).
