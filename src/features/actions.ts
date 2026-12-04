/**
 * Cross-feature actions. The shell (header, command bar, search, timeline links)
 * calls these; each feature module provides its implementation with
 * `provideActions({...})` when it loads (see src/features/index.ts).
 * The defaults just open the matching dialog, so nothing breaks while a feature
 * is missing.
 */
import { useUi, type DialogName } from '@/stores/ui'
import type { ISODate } from '@/types'

export interface NewTaskInit {
  title?: string
  date?: ISODate
  time?: string
  tags?: string[]
  noteIds?: string[]
}

export interface AppActions {
  // todo
  newTask(o?: NewTaskInit): void
  quickAdd(text: string): void
  openTask(id: string): void
  toggleTask(id: string): void
  openRollover(): void
  openAgenda(date: ISODate): void
  /** date picker for the todo strip ('todo') or the calendar */
  openDatePicker(kind?: 'todo' | 'calendar'): void
  // calendar
  newEvent(o?: { title?: string; date?: ISODate; start?: string }): void
  openEvent(id: string): void
  // notes
  newNote(o?: { title?: string; md?: boolean }): void
  openNote(id: string): void
  importMarkdown(): void
  mergeNotes(): void
  // reminders
  openReminders(): void
  newReminder(o?: { title?: string; date?: ISODate; time?: string; link?: { k: 'task' | 'note' | 'event'; id: string } }): void
  openReminder(id: string, occurrence?: ISODate | null): void
  // integrations
  openAgents(): void
  openGithub(): void
  openKeys(): void
  openTrade(): void
  // bubbles
  openVoice(mode?: 'expanded' | 'mini', listen?: boolean): void
  openAi(taskId?: string): void
  // v4
  openAccount(): void
  openMail(): void
  openInbox(): void
  openConnections(): void
  openOrchestration(): void
  // shell
  openSearch(q?: string): void
  openTheme(): void
  openSettings(section?: string | null): void
  /** open whatever a timeline/search reference points at */
  openRef(ref: { k: string; id: string }): void
}

const actions = {} as AppActions

function defaults(): AppActions {
  const ui = useUi()
  const o = (n: DialogName, p?: Record<string, unknown>) => () => ui.open(n, p)
  return {
    newTask: (init) => ui.open('newTask', { init }),
    quickAdd: (text) => ui.open('newTask', { init: { title: text } }),
    openTask: (id) => ui.open('task', { id }),
    toggleTask: () => {},
    openRollover: o('roll'),
    openAgenda: (date) => ui.open('agenda', { date }),
    openDatePicker: (kind) => ui.open('dp', { kind: kind || 'calendar' }),
    newEvent: (init) => ui.open('evt', { init }),
    openEvent: (id) => ui.open('evt', { id }),
    newNote: () => ui.open('note', {}),
    openNote: (id) => ui.open('note', { id }),
    importMarkdown: () => {},
    mergeNotes: o('merge'),
    openReminders: o('rem'),
    newReminder: (init) => ui.open('remEdit', { init }),
    openReminder: (id, occ) => ui.open('remEdit', { id, occ }),
    openAgents: o('agents'),
    openGithub: o('gh'),
    openKeys: o('keys'),
    openTrade: o('trade'),
    openVoice: (mode = 'expanded', listen = true) => ui.open('voice', { mode, listen }),
    openAi: (taskId) => ui.open('ai', { taskId }),
    openAccount: o('acct'),
    openMail: o('mail'),
    openInbox: o('inbox'),
    openConnections: o('sync'),
    openOrchestration: o('orch'),
    openSearch: (q = '') => ui.open('search', { q }),
    openTheme: o('theme'),
    openSettings: (section = null) => ui.open('settings', { section }),
    openRef: (ref) => {
      const a = useActions()
      if (ref.k === 'task') a.openTask(ref.id)
      else if (ref.k === 'note') a.openNote(ref.id)
      else if (ref.k === 'rem') a.openReminder(ref.id)
      else if (ref.k === 'event') a.openEvent(ref.id)
      else if (ref.k === 'agent') a.openAgents()
      else if (ref.k === 'repo') a.openGithub()
      else if (ref.k === 'key') a.openKeys()
    },
  }
}

let ready = false
/** All app actions. Call inside setup or after Pinia is installed. */
export function useActions(): AppActions {
  if (!ready) {
    Object.assign(actions, defaults(), actions)
    ready = true
  }
  return actions
}

/** Features register their implementations here. Later calls override earlier ones. */
export function provideActions(impl: Partial<AppActions>) {
  useActions()
  Object.assign(actions, impl)
}
