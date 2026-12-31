/**
 * Cross-feature actions. The shell (header, command bar, search, timeline links)
 * calls these; each feature module provides its implementation with
 * `provideActions({...})` when it loads (see src/features/index.ts).
 * The defaults just open the matching dialog, so nothing breaks while a feature
 * is missing.
 */
import { useUi, type DialogName } from '@/stores/ui'
import { useWorkspace } from '@/stores/workspace'
import { useStorageRoute } from '@/features/storage/route'
import type { ISODate } from '@/types'

export interface NewTaskInit {
  title?: string
  date?: ISODate
  time?: string
  tags?: string[]
  noteIds?: string[]
  /** the new task goes into this project */
  projectId?: string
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
  // trade journal
  newTrade(o?: { date?: ISODate; time?: string }): void
  openTradeEntry(id: string): void
  // notes
  /** md: true for an empty Markdown note, or Markdown content */
  newNote(o?: { title?: string; md?: string | boolean; body?: string; tags?: string[]; attachTo?: string; onCreated?: (id: string) => void; open?: boolean }): void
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
  /** Music API clients and keys (Aureon Music) */
  openMusicKeys(): void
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
  // places & trips (Timeline tab)
  openPlaces(): void
  /** open a trip by name or id; a new trip when empty */
  openTrip(q?: string): void
  newTrip(o?: { placeIds?: string[] }): void
  /** workflow runtime workspace (Phase 3), optionally on one run or workflow */
  openRuntime(o?: { runId?: string; workflowId?: string }): void
  /** Agent Builder workspace (Phase 4), optionally on one requirement */
  openBuilder(o?: { requirementId?: string }): void
  /** Storage Manager (/storage, admins only) */
  openStorage(): void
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
    newTrade: (init) => ui.open('tradeEdit', { init: init ?? {} }),
    openTradeEntry: (id) => ui.open('tradeEdit', { id }),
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
    openMusicKeys: o('mKeys'),
    openTrade: o('trade'),
    openVoice: (mode = 'expanded', listen = true) => ui.open('voice', { mode, listen }),
    openAi: (taskId) => ui.open('ai', { taskId }),
    openAccount: o('acct'),
    openMail: o('mail'),
    openInbox: o('inbox'),
    openConnections: o('sync'),
    openOrchestration: o('orch'),
    openPlaces: () => ui.setTab('timeline'),
    openTrip: () => ui.open('tripEdit', {}),
    newTrip: (init) => ui.open('tripEdit', { placeIds: init?.placeIds ?? [] }),
    openRuntime: (p) => ui.open('runtime', { ...(p?.runId ? { runId: p.runId } : {}), ...(p?.workflowId ? { workflowId: p.workflowId } : {}) }),
    openBuilder: (p) => ui.open('builder', p?.requirementId ? { requirementId: p.requirementId } : {}),
    openStorage: () => useStorageRoute().enter(),
    openSearch: (q = '') => ui.open('search', { q }),
    openTheme: o('theme'),
    openSettings: (section = null) => ui.open('settings', { section }),
    openRef: (ref) => {
      const a = useActions()
      const ws = useWorkspace()
      if (ref.k === 'task') ws.task(ref.id) ? a.openTask(ref.id) : ui.toast('This task was deleted · history kept', 'history')
      else if (ref.k === 'note') ws.note(ref.id) ? a.openNote(ref.id) : ui.toast('This note was deleted', 'history')
      else if (ref.k === 'rem') ws.reminder(ref.id) ? a.openReminder(ref.id, null) : ui.toast('This reminder was deleted', 'history')
      else if (ref.k === 'event') a.openEvent(ref.id)
      else if (ref.k === 'agent') ui.open('agents', { sel: ref.id, detail: true, pane: 'activity' })
      else if (ref.k === 'repo') ui.open('gh', { sel: ref.id, detail: true, pane: 'activity' })
      else if (ref.k === 'key' || ref.k === 'keys') a.openKeys()
      else if (ref.k === 'place') ui.open('place', { id: ref.id })
      else if (ref.k === 'trip') ui.open('trip', { id: ref.id })
      else if (ref.k === 'project') ws.project(ref.id) ? ui.open('project', { id: ref.id }) : ui.toast('This project was deleted', 'history')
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
