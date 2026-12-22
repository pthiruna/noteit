import { X } from 'lucide-react'
import { useEffect } from 'react'
import { commands, type CommandGroup } from '../lib/commands'
import { bindingKeys } from '../lib/keys'
import { useApp } from '../store/app'
import { Kbd, Modal } from './ui'

const TODO_KEYS: [string[], string][] = [
  [['j', '/', 'k'], 'Move down / up'],
  [['g', '/', 'G'], 'Jump to top / bottom'],
  [['x'], 'Complete / reopen (or Space)'],
  [['e'], 'Edit details (or ↩)'],
  [['d'], 'Set due date'],
  [['c'], 'Move to another list'],
  [['0', '–', '4'], 'Priority: none → urgent'],
  [['s'], 'Cycle sort field'],
  [['⇧', 'S'], 'Flip sort direction'],
  [['n'], 'New task'],
  [['/'], 'Filter tasks'],
  [['⇧', 'H'], 'Show / hide completed'],
  [['⌫'], 'Delete task'],
  [['h', '/', 'l'], 'Focus lists sidebar / tasks'],
  [['⇧', 'J', '/', 'K'], 'Extend selection down / up'],
  [['v'], 'Add / remove task from selection'],
  [['⌘', 'A'], 'Select all tasks'],
  [['⌘', 'click'], 'Toggle a task in the selection'],
  [['⇧', 'click'], 'Select a range'],
  [['Esc'], 'Clear selection'],
  [['drag'], 'Drag task(s) onto a folder to move']
]

const SIDEBAR_KEYS: [string[], string][] = [
  [['j', '/', 'k'], 'Move between lists'],
  [['↩'], 'Open list (or l)'],
  [['Space'], 'Expand / collapse'],
  [['a'], 'New list'],
  [['⇧', 'A'], 'New sub-list'],
  [['F2'], 'Rename list'],
  [['m'], 'Move folder (or drag it)'],
  [['⌫'], 'Delete list']
]

const DATE_KEYS: [string[], string][] = [
  [['t'], 'Today'],
  [['m'], 'Tomorrow'],
  [['w'], 'Next week'],
  [['x'], 'Clear date'],
  [['←↑→↓'], 'Move around the calendar']
]

const QUICK_ADD: [string[], string][] = [
  [['@fri'], 'Upcoming Friday'],
  [['@2'], 'Two days from now'],
  [['@21dec'], '21 December (also @dec21, @12/21)'],
  [['@tmr'], 'Tomorrow (@today, @nextweek, @eom…)'],
  [['@1st'], 'Next 1st of the month'],
  [['@2w'], 'In two weeks (@3d, @1m)'],
  [['@high'], 'Priority (@urgent @medium @low)'],
  [['!1', '–', '!4'], 'Priority low → urgent'],
  [['#work/proj'], 'Put in a list'],
  [['+atlas/launch'], 'Link to a project / initiative'],
  [['>jane'], 'Assign to a contact (goes in Followup)'],
  [['@nodate'], 'No due date']
]

const NOTE_TREE: [string[], string][] = [
  [['h', '/', 'l'], 'Collapse / expand folder'],
  [['a'], 'New folder'],
  [['F2'], 'Rename note or folder'],
  [['drag'], 'Move notes and folders']
]

const LINKS: [string[], string][] = [
  [['[['], 'Link a note (suggests titles)'],
  [['[[Note|text]]'], 'Link with custom text'],
  [['[[Note#Heading]]'], 'Link to a heading'],
  [['⌘', 'click'], 'Open link in the editor'],
  [['⌘', 'V'], 'Paste an image → attachments/; a URL → [name](url)'],
  [['⌘', '⌥', 'V'], 'Paste the copied URL as a link'],
  [['⌘', '⌥', '1', '–', '3'], 'Notes layout: editor / split / preview (⌘E cycles)'],
  [['drag', '|'], 'Split view: resize editor / preview (double-click: half and half)'],
  [['⌘', '⇧', 'O'], 'Open the note in a new window (⌘↩ in ⌘P, ⌥↩ in the list)'],
  [['⌃', '⌘', 'F'], 'Full screen (in a note window)']
]

const RECORD_KEYS: [string[], string][] = [
  [['⌘', '3'], 'Issues (n new, 1/2/3 status, o open its note, ⌘⇧R note)'],
  [['⌘', '4', '/', '5', '/', '6'], 'Projects / Applications / Contacts'],
  [['j', '/', 'k'], 'Move in the list'],
  [['n'], 'New (or ⌘N)'],
  [['e'], 'Edit (or ↩, double-click)'],
  [['⌘', '↩'], 'Save the form (Esc cancels)'],
  [['/'], 'Search (or ⌘F)'],
  [['⌫'], 'Delete (with Undo)'],
  [['↩'], 'Link / unlink in the link picker'],
  [['⇧', 'D'], 'New domain (Projects)'],
  [['m'], 'Move project to a domain (or drag)'],
  [['⌘', '⌥', '1', '/', '2'], 'Project: Summary / Planning'],
  [['⌘', 'E'], 'Plan: edit (creates one if needed)'],
  [['⌘', 'I'], 'Plan: new initiative'],
  [['⌘', 'T'], 'Plan: new task in the selected initiative'],
  [['⌘', '⇧', 'M'], 'Plan: new milestone on the selected task'],
  [['⌥', '1', '–', '5'], 'Plan: milestone colour (in its editor)'],
  [['⌘', 'S'], 'Plan: save (Esc cancels)'],
  [['⌘', '⇧', 'T'], 'Plan: tags of the selected initiative / task (editing)'],
  [['⌘', '⇧', 'U'], 'Plan: link of the selected initiative / task (editing)'],
  [['⌥', '↑', '/', '↓'], 'Plan: reorder the selected row'],
  [['⌘', '⇧', 'C'], 'New contact for this project / application'],
  [['⌘', '⇧', 'R'], 'Open the project reference note'],
  [['⌘', '7'], 'Tools'],
  [['⌘', '⇧', 'K'], 'Calendar'],
  [['⌘', '⇧', '='], 'Calculator (↩ keep, ↑↓ history, Tab last answer)'],
  [['⌘', '⇧', 'E'], 'Open the notes folder in VS Code'],
  [['⌘', '⇧', 'P'], 'Pomodoro (type 25, 1h30, 90s; Space start/pause)'],
  [['⌘', '⇧', 'A'], 'Reminders (type “5pm call mom”, “in 20 min stretch”)'],
  [['⌥', '1', '–', '5'], 'Switch tools (in Tools; or 1–5 in the list)'],
  [['h', '/', 'l'], 'Calendar: previous / next'],
  [['v'], 'Calendar: month / agenda'],
  [['1', '2', '3'], 'Calendar: show / hide todos, milestones, releases']
]

const SLASH: [string[], string][] = [
  [['Tab', '↩'], 'Insert the highlighted suggestion'],
  [['⌃J', '⌃K'], 'Move down / up in the list (also ↑↓, ⌃N/⌃P)'],
  [['/table 3x4'], 'Blank table: 3 rows × 4 columns (Tab moves cell to cell)'],
  [['⌃K'], 'In (or with) a table selected: line up its columns'],
  [['/code js'], 'Code block'],
  [['/todo', '/h2', '/quote'], 'Checklist, heading, quote'],
  [['/date', '/now'], 'Today’s date / date and time'],
  [['/link'], 'Link another note ([[…]])'],
  [['/url'], 'Link from the copied URL'],
  [['/flowchart', '/sequence'], 'Mermaid diagram samples'],
  [['/gantt', '/pie', '/er'], '…also /state /class /mindmap /timeline /journey']
]

const VIM_KEYS: [string[], string][] = [
  [['i', 'a', 'o'], 'Insert / append / open line'],
  [['Esc'], 'Back to normal mode'],
  [['jj'], 'Back to normal mode (in insert)'],
  [['gf'], 'Open the [[link]] under the cursor'],
  [['v', 'V'], 'Visual / visual line'],
  [['dd', 'yy', 'p'], 'Delete / yank / paste line'],
  [['ciw', 'dap'], 'Text objects'],
  [['/', 'n', 'N'], 'Search in note'],
  [[':w'], 'Save'],
  [['u', '⌃R'], 'Undo / redo'],
  [['⌃F', '⌃B'], 'Page down / up'],
  [['⌃D', '⌃U'], 'Half page down / up'],
  [['gg', 'G'], 'Top / bottom of the note'],
  [['zz'], 'Centre the cursor line'],
  [['fn↓', 'fn↑'], 'Page down / up (without vim)']
]

function Section({ title, rows }: { title: string; rows: [string[], string][] }) {
  return (
    <section className="help-section">
      <h3>{title}</h3>
      {rows.map(([keys, label]) => (
        <div className="help-row" key={label}>
          <span>{label}</span>
          <Kbd keys={keys} />
        </div>
      ))}
    </section>
  )
}

export function ShortcutHelp() {
  const close = () => useApp.getState().setOverlay(null)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const group = (g: CommandGroup): [string[], string][] =>
    commands.filter((c) => c.group === g && c.binding).map((c) => [bindingKeys(c.binding!), c.title])

  return (
    <Modal onClose={close} className="help">
      <div className="help-header">
        <h2>Keyboard shortcuts</h2>
        <button className="icon-btn" onClick={close} title="Close (Esc)">
          <X size={16} />
        </button>
      </div>
      <div className="help-grid">
        <div>
          <Section title="General" rows={group('General')} />
          <Section title="Notes" rows={group('Notes')} />
        </div>
        <div>
          <Section title="Task list" rows={TODO_KEYS} />
          <Section title="Lists sidebar" rows={SIDEBAR_KEYS} />
        </div>
        <div>
          <Section title="Quick add (type in the task)" rows={QUICK_ADD} />
          <Section title="Date picker" rows={DATE_KEYS} />
          <Section title="Vim (in the editor)" rows={VIM_KEYS} />
          <Section title="Projects, Applications, Contacts" rows={RECORD_KEYS} />
          <Section title="Links & images" rows={LINKS} />
          <Section title="Slash commands (in a note)" rows={SLASH} />
          <Section title="Note list" rows={[[['j', '/', 'k'], 'Move'], [['↩'], 'Open in editor'], [['⌫'], 'Delete note'], ...NOTE_TREE]} />
        </div>
      </div>
    </Modal>
  )
}
