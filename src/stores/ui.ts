import { defineStore } from 'pinia'
import { computed, reactive, ref, shallowRef } from 'vue'
import { TODAY } from '@/lib/date'

/** Every dialog/sheet in the app. The DialogHost renders the stack in order. */
export type DialogName =
  // todo
  | 'task' | 'newTask' | 'roll' | 'agenda' | 'dp'
  // notes
  | 'note' | 'notePick' | 'ver' | 'merge'
  // reminders
  | 'rem' | 'remEdit' | 'scope'
  // calendar
  | 'evt'
  // trade journal
  | 'tradeEdit'
  // projects (Timeline tab)
  | 'project' | 'projPick'
  // integrations
  | 'agents' | 'agF' | 'gh' | 'ghDel' | 'ghRen' | 'ghNew' | 'keys' | 'reauth' | 'kEdit' | 'kDel' | 'kImp' | 'trade'
  | 'mKeys' | 'mClient' | 'mKey' | 'mConfirm' | 'mReveal'
  // shell
  | 'theme' | 'settings' | 'search'
  // bubbles
  | 'ai' | 'voice'
  // AI workspace (Chat tab)
  | 'aiContext' | 'aiVoice' | 'aiExtract' | 'aiChatDel'
  // fitness
  // learning
  | 'learnActivity' | 'learnSettings' | 'learnDeleteAll' | 'learnCreateCourse' | 'learnCourseActivity'
  | 'fitExercise' | 'fitRoutine' | 'fitProgram' | 'fitSchedule' | 'fitSession' | 'fitBody' | 'fitSettings' | 'fitDeleteAll' | 'fitPick' | 'fitCustom'
  // places & trips (Timeline tab)
  | 'placeAdd' | 'place' | 'trip' | 'tripEdit' | 'tripAddPlaces' | 'placeToTrip' | 'placeCollections' | 'placesSettings' | 'placesDeleteAll' | 'placesConfirm'
  // v4
  | 'acct' | 'mail' | 'inbox' | 'sync' | 'orch' | 'syncLog'
  // workflow runtime (Phase 3)
  | 'runtime' | 'rtConfirm'
  // agent builder (Phase 4)
  | 'builder'
  // storage manager (/storage)
  | 'storageAction' | 'storageItem'
  // profile (/profile)
  | 'profileEntry' | 'profileConfirm'

export type TabId = 'todo' | 'calendar' | 'notes' | 'timeline' | 'chat' | 'fitness' | 'learning' | 'journal'
export const TABS: { id: TabId; i: string; l: string }[] = [
  { id: 'todo', i: 'checklist', l: 'Todo' },
  { id: 'calendar', i: 'calendar_month', l: 'Calendar' },
  { id: 'notes', i: 'sticky_note_2', l: 'Notes' },
  { id: 'timeline', i: 'timeline', l: 'Timeline' },
  { id: 'chat', i: 'forum', l: 'Chat' },
  { id: 'fitness', i: 'fitness_center', l: 'Fitness' },
  { id: 'learning', i: 'school', l: 'Learning' },
  { id: 'journal', i: 'candlestick_chart', l: 'Trade journal' },
]

/** A tab id this build knows (stored ids from older or newer builds are not trusted). */
export const isTabId = (x: unknown): x is TabId => typeof x === 'string' && TABS.some((t) => t.id === x)

export interface MenuItem {
  icon?: string
  label?: string
  hint?: string
  check?: boolean
  danger?: boolean
  disabled?: boolean
  sep?: boolean
  /** a small group heading (not clickable), e.g. a provider above its models */
  head?: string
  run?: () => void
}
interface MenuState {
  x: number
  y: number
  items: MenuItem[]
}
interface ToastState {
  msg: string
  icon: string
  undo: (() => void) | null
}

const load = (k: string) => {
  try {
    return localStorage.getItem(k)
  } catch {
    return null
  }
}

export const useUi = defineStore('ui', () => {
  const stored = load('pw-tab')
  const tab = ref<TabId>(isTabId(stored) ? stored : 'todo')
  /** previous tab, for the slide direction */
  const tabDir = ref(0)
  const selDate = ref(TODAY)
  const dayDir = ref(0)

  /** Open dialogs, bottom → top, and per-dialog props. */
  const stack = ref<DialogName[]>([])
  const props = reactive<Partial<Record<DialogName, Record<string, unknown>>>>({})

  const menu = shallowRef<MenuState | null>(null)
  const toastState = shallowRef<ToastState | null>(null)
  let toastTimer: ReturnType<typeof setTimeout> | undefined

  /** Root element of the app frame; menus and tooltips position against it. */
  const root = shallowRef<HTMLElement | null>(null)
  const width = ref(typeof window === 'undefined' ? 1200 : window.innerWidth)
  const height = ref(typeof window === 'undefined' ? 800 : window.innerHeight)
  const mobile = computed(() => width.value < 720)
  const now = ref(Date.now())

  const prefersReducedMotion = ref(
    typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
  )

  function setTab(t: TabId) {
    if (!isTabId(t)) return
    const ord = TABS.map((x) => x.id)
    tabDir.value = ord.indexOf(t) > ord.indexOf(tab.value) ? 1 : -1
    tab.value = t
    menu.value = null
    try {
      localStorage.setItem('pw-tab', t)
    } catch {
      /* storage blocked */
    }
  }
  function setDate(d: string) {
    if (d === selDate.value) return
    dayDir.value = d > selDate.value ? 1 : -1
    selDate.value = d
  }

  const isOpen = (n: DialogName) => stack.value.includes(n)
  /** z-index for a dialog: later dialogs sit above earlier ones. */
  const zOf = (n: DialogName) => 100 + stack.value.indexOf(n) * 2

  const closeHooks: Partial<Record<DialogName, () => void>> = {}
  /** Run something when a dialog closes (e.g. snapshot a note). */
  function onClose(n: DialogName, fn: () => void) {
    closeHooks[n] = fn
  }

  function open(n: DialogName, p?: Record<string, unknown>) {
    props[n] = p || {}
    stack.value = [...stack.value.filter((x) => x !== n), n]
    menu.value = null
  }
  function close(n: DialogName) {
    closeHooks[n]?.()
    stack.value = stack.value.filter((x) => x !== n)
  }
  function closeTop() {
    const s = stack.value
    if (s.length) close(s[s.length - 1])
  }
  function closeAll() {
    stack.value = []
    menu.value = null
  }

  function toast(msg: string, icon = 'check_circle', undo?: () => void) {
    clearTimeout(toastTimer)
    toastState.value = {
      msg,
      icon,
      undo: undo
        ? () => {
            clearTimeout(toastTimer)
            toastState.value = null
            undo()
          }
        : null,
    }
    toastTimer = setTimeout(() => (toastState.value = null), undo ? 5000 : 2800)
  }

  /**
   * Open a context menu next to the clicked element (or at the pointer with point:true),
   * flipped to stay inside the app frame.
   */
  function openMenu(e: MouseEvent, items: MenuItem[], o: { point?: boolean } = {}) {
    e.stopPropagation()
    const rr = root.value?.getBoundingClientRect() || new DOMRect(0, 0, window.innerWidth, window.innerHeight)
    const rect = o.point
      ? { left: e.clientX, right: e.clientX, top: e.clientY, bottom: e.clientY }
      : (e.currentTarget as HTMLElement).getBoundingClientRect()
    const W = rr.width
    const H = rr.height
    const mw = 240
    const mh = Math.min(items.length * 37 + 12, H - 16)
    let x = rect.left - rr.left
    let y = rect.bottom - rr.top + 6
    if (x + mw > W - 8) x = rect.right - rr.left - mw
    x = Math.max(8, Math.min(x, W - mw - 8))
    if (y + mh > H - 8) y = rect.top - rr.top - mh - 6
    y = Math.max(8, y)
    menu.value = { x, y, items }
  }
  const closeMenu = () => (menu.value = null)

  return {
    tab, tabDir, selDate, dayDir, stack, props, menu, toastState, root, width, height, mobile, now, prefersReducedMotion,
    setTab, setDate, isOpen, zOf, onClose, open, close, closeTop, closeAll, toast, openMenu, closeMenu,
  }
})
