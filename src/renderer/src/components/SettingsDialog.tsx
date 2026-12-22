import { AlarmClock, AppWindow, Check, CheckSquare, ExternalLink, FileText, FolderKanban, Play, SlidersHorizontal, Timer, Users, X, Tag as TagIcon } from 'lucide-react'
import { SOUNDS } from '@shared/pomodoro'
import { SYSTEM_SOUNDS } from '@shared/reminders'
import { TagSettings } from '../directory/TagSettings'
import { playSound } from '../lib/sounds'
import { useEffect, useState, type ReactNode } from 'react'
import { appUrl, contactUrl, isHttpUrl } from '@shared/directory'
import { RESOLUTION_LABELS, RESOLUTIONS } from '@shared/gantt'
import { SORT_LABELS } from '@shared/todos'
import type { PreviewMode, ProjectSection, Resolution, Settings, SortKey, ThemePref } from '@shared/types'
import { useApp } from '../store/app'
import { useDirectory } from '../store/directory'
import { Modal } from './ui'

type Section = 'general' | 'todos' | 'notes' | 'projects' | 'tags' | 'applications' | 'contacts' | 'pomodoro' | 'reminders'
const SECTIONS: { id: Section; label: string; icon: typeof Users }[] = [
  { id: 'general', label: 'General', icon: SlidersHorizontal },
  { id: 'todos', label: 'Todos', icon: CheckSquare },
  { id: 'notes', label: 'Notes', icon: FileText },
  { id: 'projects', label: 'Projects', icon: FolderKanban },
  { id: 'tags', label: 'Tags', icon: TagIcon },
  { id: 'applications', label: 'Applications', icon: AppWindow },
  { id: 'contacts', label: 'Contacts', icon: Users },
  { id: 'pomodoro', label: 'Pomodoro', icon: Timer },
  { id: 'reminders', label: 'Reminders', icon: AlarmClock }
]

function Row({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="settings-row">
      <div className="settings-row-text">
        <div className="settings-label">{label}</div>
        {hint && <div className="settings-hint">{hint}</div>}
      </div>
      <div className="settings-control">{children}</div>
    </div>
  )
}

function Toggle({ id, checked, onChange }: { id: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button id={id} role="switch" aria-checked={checked} className={`switch ${checked ? 'on' : ''}`} onClick={() => onChange(!checked)}>
      <span className="switch-knob" />
    </button>
  )
}

function Segmented<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="segmented text">
      {options.map(([v, label]) => (
        <button key={v} className={value === v ? 'active' : ''} onClick={() => onChange(v)}>
          {label}
        </button>
      ))}
    </div>
  )
}

export function SettingsDialog() {
  const settings = useApp((s) => s.settings)!
  const initial = useApp((s) => s.settingsSection)
  const [section, setSection] = useState<Section>((initial as Section) ?? 'general')
  const close = () => useApp.getState().setOverlay(null)
  const update = (patch: Partial<Settings>) => useApp.getState().updateSettings(patch)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) close()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <Modal onClose={close} className="settings">
      <nav className="settings-nav">
        <h2>Settings</h2>
        {SECTIONS.map(({ id, label, icon: Icon }) => (
          <button key={id} id={`settings-tab-${id}`} className={`settings-nav-item ${section === id ? 'active' : ''}`} onClick={() => setSection(id)}>
            <Icon size={15} /> {label}
          </button>
        ))}
      </nav>
      <div className="settings-body">
        <div className="settings-header">
          <h3>{SECTIONS.find((s) => s.id === section)!.label}</h3>
          <button className="icon-btn" title="Close (Esc)" onClick={close}>
            <X size={16} />
          </button>
        </div>

        {section === 'general' && (
          <Row label="Appearance" hint="Follow macOS, or always light or dark. Also ⌘⇧L.">
            <Segmented<ThemePref>
              value={settings.theme}
              options={[
                ['system', 'System'],
                ['light', 'Light'],
                ['dark', 'Dark']
              ]}
              onChange={(theme) => {
                useApp.setState((s) => ({ settings: s.settings && { ...s.settings, theme } }))
                window.api.setTheme(theme)
              }}
            />
          </Row>
        )}

        {section === 'todos' && (
          <>
            <Row label="Show completed tasks" hint="Completed tasks stay in their lists, struck through. Also ⇧H in the list.">
              <Toggle id="set-show-completed" checked={settings.showCompleted} onChange={(showCompleted) => update({ showCompleted })} />
            </Row>
            <Row label="Default sort" hint="Used by lists you haven't sorted yourself. Today, Upcoming and Overdue always sort by due date.">
              <div className="settings-inline">
                <select
                  className="select"
                  value={settings.defaultTodoSort.key}
                  onChange={(e) => update({ defaultTodoSort: { ...settings.defaultTodoSort, key: e.target.value as SortKey } })}
                >
                  {(Object.keys(SORT_LABELS) as SortKey[]).map((k) => (
                    <option key={k} value={k}>
                      {SORT_LABELS[k]}
                    </option>
                  ))}
                </select>
                <Segmented
                  value={settings.defaultTodoSort.dir}
                  options={[
                    ['asc', 'Ascending'],
                    ['desc', 'Descending']
                  ]}
                  onChange={(dir) => update({ defaultTodoSort: { ...settings.defaultTodoSort, dir } })}
                />
              </div>
            </Row>
            <Row label="Reset per-list sorting" hint={`${Object.keys(settings.todoSort).length} list(s) have their own sort.`}>
              <button className="btn" disabled={!Object.keys(settings.todoSort).length} onClick={() => update({ todoSort: {} })}>
                Reset
              </button>
            </Row>
          </>
        )}

        {section === 'notes' && (
          <>
            <Row label="Vim mode" hint="Edit notes with vim keys. Also ⌘⇧V.">
              <Toggle id="set-vim" checked={settings.vimMode} onChange={(vimMode) => update({ vimMode })} />
            </Row>
            <Row label="jj leaves insert mode" hint="Type jj quickly in insert mode to go back to normal mode (Esc always works).">
              <Toggle id="set-jj" checked={settings.jjEscape} onChange={(jjEscape) => update({ jjEscape })} />
            </Row>
            <Row label="Layout" hint="Editor, editor + preview, or preview only. Also ⌘E.">
              <Segmented<PreviewMode>
                value={settings.previewMode}
                options={[
                  ['editor', 'Editor'],
                  ['split', 'Split'],
                  ['preview', 'Preview']
                ]}
                onChange={(previewMode) => update({ previewMode })}
              />
            </Row>
          </>
        )}

        {section === 'projects' && (
          <>
            <Row label="Open projects at" hint="The section shown when you select a project. Also ⌘⌥1/2.">
              <Segmented<ProjectSection>
                value={settings.projectSection}
                options={[
                  ['summary', 'Summary'],
                  ['planning', 'Planning']
                ]}
                onChange={(projectSection) => update({ projectSection })}
              />
            </Row>
            <Row label="New plans use" hint="Resolution of a new Gantt chart; each plan can change its own.">
              <Segmented<Resolution> value={settings.defaultResolution} options={RESOLUTIONS.map((r) => [r, RESOLUTION_LABELS[r]])} onChange={(defaultResolution) => update({ defaultResolution })} />
            </Row>
          </>
        )}

        {section === 'applications' && <ApplicationSettings template={settings.appLinkTemplate} onChange={(appLinkTemplate) => update({ appLinkTemplate })} />}

        {section === 'tags' && <TagSettings />}

        {section === 'reminders' && (
          <>
            <div className="settings-block">
              <div className="settings-label">Reminder sound</div>
              <div className="settings-hint">macOS system sounds, so reminders sound the same whether or not noteit is open. Click to choose; ▶ plays it.</div>
              <div className="sound-list two-col" role="radiogroup" aria-label="Reminder sound">
                {[...SYSTEM_SOUNDS, 'none'].map((s) => (
                  <div key={s} className={`sound-item ${settings.reminders.sound === s ? 'on' : ''}`}>
                    <button
                      role="radio"
                      aria-checked={settings.reminders.sound === s}
                      className="sound-pick"
                      onClick={() => {
                        update({ reminders: { ...settings.reminders, sound: s } })
                        void window.api.reminders.playSound(s)
                      }}
                    >
                      <span className="sound-check">{settings.reminders.sound === s && <Check size={12} />}</span>
                      {s === 'none' ? 'No sound' : s}
                    </button>
                    {s !== 'none' && (
                      <button className="icon-btn tiny" title={`Play ${s}`} onClick={() => window.api.reminders.playSound(s)}>
                        <Play size={11} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
            <Row label="Keep ringing" hint="Repeat the sound every 5 seconds (up to a minute) until you dismiss or snooze.">
              <Toggle id="set-rem-repeat" checked={settings.reminders.repeatSound} onChange={(repeatSound) => update({ reminders: { ...settings.reminders, repeatSound } })} />
            </Row>
            <Row label="Snooze length" hint="Default for snoozing (the alert also offers 5 min, 10 min and 1 hour). When noteit is closed, the macOS dialog snoozes 10 minutes.">
              <Segmented
                value={String(settings.reminders.snoozeMinutes)}
                options={[
                  ['5', '5 min'],
                  ['10', '10 min'],
                  ['15', '15 min'],
                  ['30', '30 min']
                ]}
                onChange={(v) => update({ reminders: { ...settings.reminders, snoozeMinutes: Number(v) } })}
              />
            </Row>
          </>
        )}

        {section === 'pomodoro' && (
          <>
            <div className="settings-block">
              <div className="settings-label">Sound when a timer ends</div>
              <div className="settings-hint">↑/↓ to move, ↩ or click to choose; the ▶ button plays it.</div>
              <div className="sound-list" role="radiogroup" aria-label="Timer sound">
                {SOUNDS.map((s) => (
                  <div key={s.id} className={`sound-item ${settings.pomodoro.sound === s.id ? 'on' : ''}`}>
                    <button
                      role="radio"
                      aria-checked={settings.pomodoro.sound === s.id}
                      className="sound-pick"
                      onClick={() => {
                        update({ pomodoro: { ...settings.pomodoro, sound: s.id } })
                        playSound(s.id, settings.pomodoro.volume)
                      }}
                      onKeyDown={(e) => {
                        const i = SOUNDS.findIndex((x) => x.id === s.id)
                        const next = e.key === 'ArrowDown' ? SOUNDS[i + 1] : e.key === 'ArrowUp' ? SOUNDS[i - 1] : undefined
                        if (!next) return
                        e.preventDefault()
                        ;(e.currentTarget.parentElement?.[e.key === 'ArrowDown' ? 'nextElementSibling' : 'previousElementSibling']?.querySelector('button') as HTMLElement | null)?.focus()
                      }}
                    >
                      <span className="sound-check">{settings.pomodoro.sound === s.id && <Check size={12} />}</span>
                      {s.label}
                    </button>
                    {s.id !== 'none' && (
                      <button className="icon-btn tiny" title={`Play ${s.label}`} onClick={() => playSound(s.id, settings.pomodoro.volume)}>
                        <Play size={11} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
            <Row label="Volume" hint={`${Math.round(settings.pomodoro.volume * 100)}%`}>
              <input
                type="range"
                className="volume"
                min={0}
                max={1}
                step={0.05}
                value={settings.pomodoro.volume}
                onChange={(e) => update({ pomodoro: { ...settings.pomodoro, volume: Number(e.target.value) } })}
                onMouseUp={() => playSound(settings.pomodoro.sound, settings.pomodoro.volume)}
                onKeyUp={() => playSound(settings.pomodoro.sound, settings.pomodoro.volume)}
              />
            </Row>
            <Row label="Notification" hint="Also show a macOS notification when a timer ends.">
              <Toggle id="set-pomo-notify" checked={settings.pomodoro.notify} onChange={(notify) => update({ pomodoro: { ...settings.pomodoro, notify } })} />
            </Row>
            <Row label="Floating timer" hint="Show the always-on-top timer when a timer starts (H hides it, ⌫ deletes it).">
              <Toggle id="set-pomo-float" checked={settings.pomodoro.autoFloat} onChange={(autoFloat) => update({ pomodoro: { ...settings.pomodoro, autoFloat } })} />
            </Row>
          </>
        )}

        {section === 'contacts' && <ContactSettings template={settings.contactLinkTemplate} onChange={(contactLinkTemplate) => update({ contactLinkTemplate })} />}
      </div>
    </Modal>
  )
}

interface LinkTemplateProps {
  id: string
  label: string
  hint: React.ReactNode
  placeholder: string
  template: string
  onChange: (t: string) => void
  /** Build the link for a record (null when it can't) */
  build: (template: string, sample: Record<string, string | undefined>) => string | null
  /** A record with every field filled, to check the template can work at all */
  full: Record<string, string | undefined>
  /** A real record to preview with */
  sample: Record<string, string | undefined> & { name: string }
  emptyText: string
  mainPlaceholder: string
}

/** A URL template with placeholders, a live preview and a Test button (used for contacts and applications) */
function LinkTemplateSetting(p: LinkTemplateProps) {
  const [value, setValue] = useState(p.template)
  const url = p.build(value, p.sample)
  const literal = value.trim() && !/\{\w+\}/.test(value)

  // Saved as you type, but only when it's empty or builds a usable link
  const edit = (next: string) => {
    setValue(next)
    if (next.trim() !== p.template && (!next.trim() || p.build(next, p.full))) p.onChange(next.trim())
  }

  return (
    <div className="settings-block">
      <label className="settings-label" htmlFor={p.id}>
        {p.label}
      </label>
      <div className="settings-hint">{p.hint}</div>
      <input id={p.id} className="text-input mono" value={value} spellCheck={false} placeholder={p.placeholder} onChange={(e) => edit(e.target.value)} />
      <div className="link-preview">
        {!value.trim() ? (
          <span className="muted">{p.emptyText}</span>
        ) : url ? (
          <>
            <span className="muted">For {p.sample.name}:</span>
            <code>{url}</code>
            <button className="btn small" onClick={() => window.api.openExternal(url)}>
              <ExternalLink size={12} /> Test
            </button>
          </>
        ) : (
          <span className="warn">
            {p.build(value, p.full) || isHttpUrl(value.replace(/\{\w+\}/g, 'x'))
              ? `${p.sample.name} is missing a field this link needs.`
              : 'This needs to be a web address starting with https:// or http://'}
          </span>
        )}
      </div>
      {literal && url && <div className="settings-hint warn">There's no {p.mainPlaceholder} in the link, so every record opens the same page.</div>}
    </div>
  )
}

function ContactSettings({ template, onChange }: { template: string; onChange: (t: string) => void }) {
  const selectedId = useDirectory((s) => s.selected.contacts)
  const contacts = useDirectory((s) => s.contacts)
  const c = contacts.find((x) => x.id === selectedId && x.aNumber) ?? contacts.find((x) => x.aNumber)
  const toValues = (x: { name: string; aNumber?: string; email?: string }) => ({ name: x.name, anumber: x.aNumber, email: x.email })
  return (
    <LinkTemplateSetting
      id="set-contact-link"
      label="Profile link"
      hint={
        <>
          A contact's name becomes a link to this address. Use <code>{'{anumber}'}</code> where the A-number goes; <code>{'{email}'}</code> and{' '}
          <code>{'{name}'}</code> also work.
        </>
      }
      placeholder="https://people.example.com/profile/{anumber}"
      template={template}
      onChange={onChange}
      build={(t, v) => contactUrl(t, { name: v.name ?? '', aNumber: v.anumber, email: v.email })}
      full={{ name: 'Jane Doe', anumber: 'A12345', email: 'jane@example.com' }}
      sample={c ? toValues(c) : { name: 'Jane Doe', anumber: 'A12345', email: 'jane@example.com' }}
      emptyText="No profile link: contact names show as plain text."
      mainPlaceholder="{anumber}"
    />
  )
}

function ApplicationSettings({ template, onChange }: { template: string; onChange: (t: string) => void }) {
  const selectedId = useDirectory((s) => s.selected.applications)
  const apps = useDirectory((s) => s.applications)
  const a = apps.find((x) => x.id === selectedId && x.appId) ?? apps.find((x) => x.appId)
  return (
    <LinkTemplateSetting
      id="set-app-link"
      label="App id link"
      hint={
        <>
          An application's App id becomes a link to this address. Use <code>{'{appid}'}</code> where the App id goes; <code>{'{name}'}</code> also works.
        </>
      }
      placeholder="https://apps.example.com/catalog/{appid}"
      template={template}
      onChange={onChange}
      build={(t, v) => appUrl(t, { name: v.name ?? '', appId: v.appid })}
      full={{ name: 'Billing', appid: 'APP-1042' }}
      sample={a ? { name: a.name, appid: a.appId } : { name: 'Billing', appid: 'APP-1042' }}
      emptyText="No App id link: App ids show as plain text."
      mainPlaceholder="{appid}"
    />
  )
}
