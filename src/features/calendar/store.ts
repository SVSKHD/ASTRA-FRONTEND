import { defineStore } from 'pinia'
import { computed, ref, watch, watchEffect } from 'vue'
import { useUi } from '@/stores/ui'
import { useTheme } from '@/stores/theme'
import { useSettings } from '@/stores/settings'
import { tabHeader } from '@/components/shell/header'
import { DOW_LONG, MON, MON_LONG, TODAY, addDays, fmtDate, parseISO, toISO } from '@/lib/date'
import type { ISODate } from '@/types'

export type CalView = 'day' | 'week' | 'month' | 'year' | 'agenda'
export const CAL_VIEWS: CalView[] = ['day', 'week', 'month', 'year', 'agenda']

/** Calendar view state: which view, the anchor date it shows, the selected day and the slide direction. */
export const useCalendar = defineStore('calendar', () => {
  const ui = useUi()
  const theme = useTheme()
  const settings = useSettings()

  const view = ref<CalView>('month')
  const anchor = ref<ISODate>(TODAY)
  const sel = ref<ISODate>(TODAY)
  /** slide direction for the view change: ±1 = anchor moved, ±2 = view changed */
  const dir = ref(0)
  /** remembered scroll position of the day/week time grid (starts at 7:30) */
  const gridPos = ref(7.5 * 48)
  /** day cell/column under a drag */
  const dragOver = ref<ISODate | null>(null)
  /** item being dragged */
  let drag: { k: string; id: string } | null = null

  function set(p: { view?: CalView; anchor?: ISODate; sel?: ISODate }) {
    const nv = p.view ?? view.value
    const na = p.anchor ?? anchor.value
    if (nv !== view.value) dir.value = CAL_VIEWS.indexOf(nv) > CAL_VIEWS.indexOf(view.value) ? 2 : -2
    else if (na !== anchor.value) dir.value = na > anchor.value ? 1 : -1
    view.value = nv
    anchor.value = na
    if (p.sel) sel.value = p.sel
  }
  /** prev/next by one page of the current view */
  function step(d: 1 | -1) {
    let a = anchor.value
    const v = view.value
    if (v === 'day') a = addDays(a, d)
    else if (v === 'week') a = addDays(a, d * (ui.mobile ? 3 : 7))
    else if (v === 'month') {
      const x = parseISO(a)
      x.setDate(1)
      x.setMonth(x.getMonth() + d)
      a = toISO(x)
    } else if (v === 'year') {
      const x = parseISO(a)
      x.setFullYear(x.getFullYear() + d)
      a = toISO(x)
    } else a = addDays(a, d * 21)
    set({ anchor: a })
  }
  /** Show and select a date (used by the date picker). */
  const goTo = (date: ISODate) => set({ anchor: date, sel: date })
  const today = () => goTo(TODAY)

  const weekStart = computed(() => settings.s.weekStart)
  const startOfWeek = (x: ISODate) => addDays(x, -((parseISO(x).getDay() - weekStart.value + 7) % 7))
  /** Days shown in the day/week time grid (3 days on phones). */
  const gridDays = computed<ISODate[]>(() => {
    const a = anchor.value
    if (view.value === 'day') return [a]
    if (ui.mobile) return [a, addDays(a, 1), addDays(a, 2)]
    const s = startOfWeek(a)
    return [0, 1, 2, 3, 4, 5, 6].map((i) => addDays(s, i))
  })

  const title = computed(() => {
    const a = anchor.value
    const ad = parseISO(a)
    switch (view.value) {
      case 'month':
        return MON_LONG[ad.getMonth()] + ' ' + ad.getFullYear()
      case 'day':
        return DOW_LONG[ad.getDay()] + ', ' + ad.getDate() + ' ' + MON[ad.getMonth()]
      case 'week': {
        const ds = gridDays.value
        const x = parseISO(ds[0])
        const y = parseISO(ds[ds.length - 1])
        return x.getDate() + (x.getMonth() !== y.getMonth() ? ' ' + MON[x.getMonth()] : '') + ' – ' + y.getDate() + ' ' + MON[y.getMonth()] + ' ' + y.getFullYear()
      }
      case 'year':
        return String(ad.getFullYear())
      default:
        return 'From ' + fmtDate(a)
    }
  })
  watchEffect(() => {
    tabHeader.calendar.title = title.value
  })

  /** slide animation for the current view page (like the prototype's calAnim) */
  const anim = computed(() => {
    const m = theme.motion
    const d = dir.value
    if (!m || !d) return 'none'
    return `${Math.abs(d) === 2 ? 'scrInU' : d > 0 ? 'scrInR' : 'scrInL'} ${(0.42 * m).toFixed(2)}s cubic-bezier(.2,.9,.25,1) both`
  })

  /**
   * Full screen: the calendar fills the app (header, command bar and tab bar step aside).
   * On a computer it also asks the browser for real full screen; leaving it (Esc) leaves ours too.
   * Phones have no browser full screen for pages, so there it is the app's own.
   */
  const full = ref(false)
  let native = false
  function setFull(on: boolean) {
    if (on === full.value) return
    full.value = on
    const d = globalThis.document
    if (!d) return
    if (on && !ui.mobile && d.documentElement.requestFullscreen && !d.fullscreenElement) {
      native = true
      d.documentElement.requestFullscreen().catch(() => (native = false))
    } else if (!on && native) {
      native = false
      if (d.fullscreenElement) void d.exitFullscreen?.().catch(() => {})
    }
  }
  if (globalThis.document) {
    document.addEventListener('fullscreenchange', () => {
      if (!document.fullscreenElement && native) {
        native = false
        full.value = false
      }
    })
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && full.value && !ui.stack.length && !e.defaultPrevented) setFull(false)
    })
  }
  // leaving the Calendar tab leaves full screen
  watch(
    () => ui.tab,
    (t) => t !== 'calendar' && setFull(false),
  )

  const startDrag = (k: string, id: string) => (drag = { k, id })
  const takeDrag = () => {
    const d = drag
    drag = null
    dragOver.value = null
    return d
  }

  return { view, anchor, sel, dir, gridPos, dragOver, title, anim, gridDays, weekStart, full, setFull, set, step, goTo, today, startDrag, takeDrag }
})
