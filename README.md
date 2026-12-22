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
- Issues: `~/Documents/noteit/issues.json`; each issue's note is `notes/Issues/<name>_issue.md` (project reference notes are `notes/Project Reference/<name>_project.md`)
- App settings (theme, layout, last note): `~/Library/Application Support/noteit/settings.json`

## Notes: saving, history, links and images

- **Saving:** notes save automatically half a second after you stop typing. `:w` or ⌘S saves right away.
- **Vim:** `jj` (typed quickly in insert mode) goes back to normal mode, like Esc. Scrolling in normal mode: `Ctrl-F`/`Ctrl-B` page down/up, `Ctrl-D`/`Ctrl-U` half a page, `gg`/`G` top/bottom, `zz` centre the line. Without vim (or in insert mode): `fn ↓`/`fn ↑` (Page Down/Up), `⌘↓`/`⌘↑` end/start.
- **Version history:** a copy of a note is kept at most every 5 minutes while you edit, whenever you switch notes, before a restore, before a delete, and when the app quits. Copies live in `~/Documents/noteit/.history/<note>/`, with older ones thinned to one per day after a day and one per week after a month. ⌘⇧H (or the clock button) shows a diff and lets you restore a version.
- **Links:** `[[Note title]]`, `[[Note title|shown text]]` and `[[Note title#Heading]]`. Typing `[[` suggests titles. Click a link in the preview, ⌘-click it in the editor, or press `gf` in vim to open it; a link to a missing note creates the note. Renaming a note updates links to it. Plain `[text](Other%20Note.md)` links work too.
- **Slash commands:** type `/` at the start of a line (or after a space) in a note: `/table 3x4` (a blank table, 3 rows × 4 columns; Tab moves from cell to cell), `/code js`, `/todo`, `/h1`–`/h3`, `/bullet`, `/numbered`, `/quote`, `/hr`, `/date`, `/time`, `/now`, `/link`, `/image`, `/details`. Pick from the menu with Tab or ↩ (⌃J/⌃K or ↑↓ move). **Format a table:** with the cursor in a table — or several tables selected — press ⌃K to line up the columns (outside a table ⌃K still deletes to the end of the line); `:--`, `--:` and `:-:` alignment is kept.
- **Mermaid diagrams:** ```` ```mermaid ```` blocks render as diagrams in the preview. Sample commands: `/flowchart`, `/sequence`, `/class`, `/state`, `/er`, `/gantt`, `/pie`, `/mindmap`, `/timeline`, `/journey`.
- **Linked from:** a bar under the note title lists the notes that link to it.
- **Pasting links:** paste (⌘V) a URL and it becomes `[](url)` with the cursor in the brackets: type a name, or leave it empty and the preview shows the full URL. With text selected, the text becomes the link name. ⌘Z right after gives back the plain URL; URLs pasted in code or after `](` stay plain. ⌘⌥V and `/url` always paste the copied URL as a link.
- **Note windows:** ⌘⇧O (or the window button in the note header) opens the current note in its own window, filling the screen; open as many as you like to see several notes at once, and ⌃⌘F makes one full screen. ⌘↩ in Quick open (⌘P) or ⌥↩ in the note list also open a note in a new window. Each window has its own layout (⌘E, ⌘⌥1–3), ⌘P switches its note, ⌘W closes it (saving first), and edits sync between windows showing the same note.
- **Layout:** ⌘E cycles editor → split → preview while you type; ⌘⌥1 / ⌘⌥2 / ⌘⌥3 jump straight to editor, split or preview. In split view drag the divider between editor and preview to resize them (double-click it for half and half; ←/→ when it's focused); the width is remembered.
- **Images:** paste (⌘V) or drop an image into the editor. It is saved to `notes/attachments/` and inserted as `![](attachments/…png)`, which shows in the preview and in other markdown apps.

## Issues

⌘3 opens the issue tracker. **n** raises an issue: a name, description, **severity** (Critical / High / Medium / Low), **raised by** (a contact; type a new name to add one), and references picked from what already exists — an **application**, a **project** and one of that project's plan **initiatives**. Each issue gets a key (`ISS-1`, `ISS-2`…).

- **Status:** Open, In progress or Resolved — click it on the issue, or press `1` / `2` / `3` in the list. Resolving asks for the **resolution** (what fixed it, markdown; who and when), which is shown on the issue and added to its note under `## Resolution`. Reopening keeps it, marked "(reopened)".
- **Notes:** every issue has a markdown note, `Notes › Issues/<name>_issue.md`, created with the issue (a table of its details, then Details and Notes sections). The issue page shows it fully rendered — tables, Mermaid diagrams, links, images; **Edit in Notes** (or ⌘⇧R, or `o` in the list) opens it with the full editor, and **Window** opens it in its own window. Renaming the issue renames its note; **deleting the issue moves the note to `Archive`** (Undo brings both back).
- The list shows all issues (worst and most active first; resolved ones dimmed at the end) and filters to Active, Open, In progress or Resolved; the search box matches keys, names, descriptions and the linked people, apps and projects.
- Projects, applications and contacts show their linked issues ("Issues raised" for a contact).

## Projects, Applications and Contacts

- **Domains** group projects. In the Projects tab use **+ → New domain** (or `⇧D`), then drag projects onto a domain (or press `m`). Click a domain for a Gantt chart of all its projects and their initiatives, scaled automatically to fit (or pick Weeks / Months / Quarters; `A` `W` `M` `Q` in the chart), and a summary of every initiative: dates, progress, next milestone and status (Not started, In progress, Finished, or At risk when it runs past the release date).
- **Import from CSV:** on a domain, **Import CSV** (or "Import projects from CSV…" in the command palette) reads a file with the columns `Project, Initiative, Task, Start Date, End Date, Milestones, Initiative link, Task link` — one row per task. Milestones are written `[{"Beta":"2027-03-15"},{"GA":"2027-04-30"}]` and go on that row's task (on an initiative-only row, on the initiative's last task). A blank Project or Initiative cell means "same as the row above"; dates can be `2027-03-01`, `3/1/2027` or `Mar 1 2027`; links without `https://` get it added. You see a preview first (what's new, what's updated, and any rows with problems). New projects go into the chosen domain and get a reference note; existing projects, initiatives, tasks and milestones are matched by name and updated — nothing is deleted. Undo is in the message afterwards.
- **Export to CSV:** **Export CSV** on a domain saves all its projects; **Export CSV** in a project's Planning saves just that plan (also "Export projects to CSV…" / "Export this project's plan to CSV…" in the command palette). The file uses the same columns as the import — one row per task, milestones as `[{"Name":"date"}]`, each initiative's link on its first row — so it can be edited in a spreadsheet and imported back. Projects without a plan are left out. Cells starting with `=`, `+`, `-` or `@` get a leading `'` so spreadsheets don't treat them as formulas (the import removes it).
- **Projects** (⌘4) open in two sections (⌘⌥1/2):
  - **Summary** (default): release date, timeline strip, key milestones, contacts, applications, description, and a link to the project's reference note (`Notes › Project Reference/<Project>_project.md`, created with the project; renaming the project renames it, deleting the project moves it to `Archive/`).
  - **Planning**: a Gantt chart (default range: a year from today; type dates like `Mar 1 2027`, `2027-03-01`, `21dec` or `+30`) with Weeks / Months / Quarters resolution. Work is grouped into **initiatives**, each with its own colour: create the plan (⌘E), add an initiative (⌘I), add tasks to it (⌘T), and put milestones on tasks (⌘⇧M; ⌥1–⌥5 picks one of five milestone colours). ⌘S saves. **Edit plan** to add tasks, rename them, change dates, drag bars to move them or drag their ends to resize. Milestones sit on a task's row: add one with ◆+ on the row, click a ◆ to rename it, change its date or move it to another task, or drag it. Then **Save plan** (⌘S) or Cancel (Esc).
    - **Initiative reference docs:** the document icon next to an initiative (on the chart, the Summary's initiative list and the domain view) opens its reference doc in Notes, creating it the first time as `Notes › Initiatives/<Name>_initiative.md` — special characters are removed from the name (`Q1: Build!` → `Q1 Build_initiative.md`), and if another project already has an initiative with that name the project name is added. It starts with a link to the project's reference note and the initiative's tasks. Renaming the initiative renames the doc; deleting the initiative (or its project) moves it to `Archive`.
    - **Tags & links:** while editing, each initiative and task row has a tag button (⌘⇧T) and a link button (⌘⇧U). Tags are shared by all projects — type a new name in the tag picker to create one (or add them in Settings › Tags, where you can also rename, recolour or delete them). An initiative's tags apply to all its tasks (shown faded on the tasks). A link (`jira.example.com/ABC-1` becomes `https://…`) shows as a link icon next to the name that opens it. The **Tags** chips above the chart highlight matching initiatives and tasks and dim the rest.
- **Applications** (⌘5) have a name, **App id**, description and release date, and can be linked to projects. In Settings → Applications set a link such as `https://apps.example.com/{appid}` to make App ids clickable.
- **Contacts** (⌘6) have a name, A-number, role, team, email, phone and notes, and link to projects and applications. In Settings → Contacts set a profile link such as `https://people.example.com/profile/{anumber}`.
- When linking a contact to a project, choose **Core team** or **Dependent team** and add a note on how the project depends on them; both can be changed later on the project's Summary.
- **New contact** (or ⌘⇧C) on a project or application creates a contact and links it straight away (with Core/Dependent and a note for projects); the link picker also offers “Create contact …” for a name that doesn't exist yet.
- Each project's Summary lists its todos (add more there directly).
- Links can be made from either side and show on both. Search matches every field, including linked names.
- Data: `~/Documents/noteit/projects.json`, `domains.json`, `applications.json` and `contacts.json`.

## Tools › Calendar

⌘7 opens Tools. The Calendar shows milestones from every project plan, todos with due dates, and project release dates, in a month grid or an agenda (`v` switches). Toggle each source with the chips or `1` `2` `3`; `h`/`l` move, `t` jumps to today. Click an item to open the todo or the project.

## Tools › Calculator

⌘⇧= opens it from anywhere (⌘⇧K opens the Calendar; `j`/`k` in the Tools list switch tools). Type an expression and press ↩ to keep it on the tape: `+ − × ÷ ^ ( )`, `%` (`200 + 15%` = 230, `50%` = 0.5), `3x4`, `1_000`, `sqrt round abs min max floor ceil log ln sin cos tan`, `pi`, `e`. Start a line with an operator (`*2`) to continue from the last answer, or use `ans`. ↑/↓ recall earlier lines, Tab inserts the last answer, ⌘C copies the result, Esc clears, ⌘⌫ clears the tape.

## Tools › VS Code

⌘⇧E opens the notes folder (`~/Documents/noteit/notes`) in Visual Studio Code from anywhere. The Tools › VS Code panel can also open it with the current note in front (⌘↩) or show the folder in Finder (`F`). Edits made in VS Code appear in noteit live.

**Tool shortcuts:** ⌘⇧K Calendar, ⌘⇧= Calculator, ⌘⇧E VS Code, ⌘⇧P Pomodoro, ⌘⇧A Reminders from anywhere; inside the Tools tab ⌥1/⌥2/⌥3 switch tools, and in the Tools list `1`–`3` or `j`/`k` pick one and ↩ jumps into it.

## Tools › Pomodoro

⌘⇧P opens it. Type a duration and press ↩ — `25`, `50m`, `1h30`, `90s`, `1:30`, or `45 write report` to label it — or press `F` (25-minute focus), `S` (5-minute break), `L` (15-minute break). Space starts and pauses, `+` adds a minute, `R` restarts, `⌫` deletes.

While a timer runs a small floating timer stays on top of every app and Space (including full-screen apps). Click it, then `H` hides it, `⌫` deletes the timer, Space pauses; double-click opens the Pomodoro tool; drag it by its grip. When time is up a short tone plays (and a notification shows). Pick the tone — Chime, Bell, Marimba, Rising arpeggio, Soft beeps, Digital alarm or none — plus volume, notifications and the floating timer in Settings › Pomodoro.

## Tools › Reminders

⌘⇧A opens it. Type when and what and press ↩: `in 20 min stretch`, `5pm call mom`, `tomorrow 9am standup`, `fri 14:30 review deck`, `24dec 10am dentist`, `every weekday 9:15 standup`, `every fri 4pm weekly review`. A time that has already passed today means tomorrow; a date without a time means 9:00.

When a reminder is due, a sound plays and an always-on-top alert appears (Done ↩, snooze 5 min / 10 min / 1 hour with 1 / 2 / 3, or S to type a time). **It works even when noteit is closed:** each reminder is registered with macOS (a launchd agent in `~/Library/LaunchAgents/dev.noteit.reminder.*.plist`) which plays the sound and shows a macOS dialog with Snooze / Done; noteit catches up the next time it opens. Pick the sound (macOS system sounds), whether it keeps ringing, and the snooze length in Settings › Reminders. Reminders also show on the Calendar.

## Note folders

Notes can live in nested folders (real folders under `notes/`). Create one with the folder button or `a` in the list, rename with F2, and drag notes or folders to move them (drop on empty space for the top level). Moving a note keeps its images and relative links working, and `[[Title]]` links still find it.

## Settings

⌘, or the gear icon. General (theme), Todos (show completed, default sort), Notes (vim mode, `jj` to leave insert mode, layout), Projects (default section, default Gantt resolution), Applications (App id link) and Contacts (profile link).

## Shortcuts

Press **⌘/** in the app for the full list, or **⌘K** for the command palette.

| | |
| --- | --- |
| ⌘1 … ⌘7, ⌃Tab / ⌃⇧Tab | Todos, Notes, Issues, Projects, Applications, Contacts, Tools |
| ⌘, | Settings |
| ⌘N | New note (Notes) / new task (Todos) |
| ⌘P | Quick open note by title |
| ⌘⇧F | Search all notes (titles + contents) |
| ⌘F / ⌘⌥F | Find / replace in note |
| ⌘E | Cycle editor / split / preview |
| ⌘\\ | Hide / show the left sidebar (or the ‹ › button on its edge) |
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
| `Send the deck >jane @fri` | Assigned to Jane, in Followup, due Friday |

Dates: `@today @tmr @yesterday @mon…@sun @nextfri @nextweek @weekend @eow @eom @0 @2 @3d @2w @1m @1st @21dec @21dec2027 @12/21 @2026-12-21 @nodate`.
Priority: `@urgent @high @medium @low` or `!1`–`!4`. Lists: `#name` or `#parent/child`. Projects: `+atlas` or `+atlas/launch` (project, or project and plan initiative); the todo then shows in that project's Summary. Contacts: `>jane`, `>doe` or `>jane-doe` — type `>` for a list of contacts; the task is assigned to them and goes in the **Followup** list (a default list, next to Inbox), unless you type a `#list` or are adding inside another list. It shows the person on the task, and the contact's page lists their **Follow-ups** (add more right there). Unknown words like `@bob` stay in the title.

### Task list

**Sorting:** the Sort button (or `s`) sorts each list by due date, priority, date created, title, list, project, assigned to, or date completed, ascending or descending (`⇧S`), with an optional **Then by** tie-breaker (e.g. Assigned to, then priority). Tasks with nothing to sort by (no date, no project, nobody assigned) always go last. Sorting by list, project, assigned to or priority shows a heading for each group. Each list remembers its own sort; Settings › Todos sets the default.

Multi-select with ⌘-click, ⇧-click, `⇧J`/`⇧K`, `v` or ⌘A, then `x`, `0–4`, `d`, `c` or ⌫ apply to all selected tasks. Drag tasks onto a folder to move them; drag folders onto folders to nest them (or onto the top/bottom edge to reorder). `m` moves the current folder from the keyboard.

Task list: `j/k` move, `x` complete, `e` edit, `d` due date (`t`/`m`/`w`/`x` in the picker), `c` move to list, `0–4` priority, `s`/`⇧S` sort (cycle the key / flip the direction), `n` new, `/` filter, `⇧H` show completed, `h/l` sidebar/list.

## License

MIT. See [LICENSE](LICENSE).
