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
  [['@nodate'], 'No due date']
]

const LINKS: [string[], string][] = [
  [['[['], 'Link a note (suggests titles)'],
  [['[[Note|text]]'], 'Link with custom text'],
  [['[[Note#Heading]]'], 'Link to a heading'],
  [['⌘', 'click'], 'Open link in the editor'],
  [['⌘', 'V'], 'Paste an image → attachments/']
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
  [['u', '⌃R'], 'Undo / redo']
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
          <Section title="Links & images" rows={LINKS} />
          <Section title="Note list" rows={[[['j', '/', 'k'], 'Move'], [['↩'], 'Open in editor'], [['⌫'], 'Delete note']]} />
        </div>
      </div>
    </Modal>
  )
}
