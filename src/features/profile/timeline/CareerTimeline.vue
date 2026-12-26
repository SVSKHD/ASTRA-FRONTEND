<script setup lang="ts">
/**
 * The career timeline: one track per kind of work (employment, businesses, projects, education…),
 * every entry placed by its own dates, overlapping entries side by side in their track, related
 * entries joined by branching connectors. Built only from the profile's entries: an entry without
 * a start date is listed under "Not dated yet", never placed on a guess.
 *
 * Horizontal mode scrolls sideways (the one place the page may), vertical mode runs time
 * downwards in columns, and narrow screens get a compact vertical list. Filters, order, zoom,
 * year navigation, collapsing tracks, jump to now and full screen are in the toolbar.
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import SegmentedControl from '@/components/ui/SegmentedControl.vue'
import { useUi } from '@/stores/ui'
import MilestoneDetail from './MilestoneDetail.vue'
import { useReveal } from './reveal'
import { useProfileCtx } from '../context'
import { TRACKS, fmtRange, layoutTimeline, relations, trackOf, type Bar } from '../doc'
import { addEntry } from '../mutations'
import { useProfile } from '../store'
import type { EntryKind } from '../types'

const store = useProfile()
const ui = useUi()
const ctx = useProfileCtx()
const root = ref<HTMLElement | null>(null)
const scroller = ref<HTMLElement | null>(null)

const entries = computed(() => store.shown?.entries ?? [])
const present = computed(() => TRACKS.filter((t) => entries.value.some((e) => e.kind === t.kind)))
const hidden = ref(new Set<EntryKind>())
const kinds = computed(() => new Set(present.value.map((t) => t.kind).filter((k) => !hidden.value.has(k))))
const order = ref<'old' | 'new'>('old')
const reverse = computed(() => order.value === 'new')
const orient = ref<'horizontal' | 'vertical'>('horizontal')
const compact = computed(() => ui.width < 720)
const mode = computed(() => (compact.value ? 'compact' : orient.value))
const collapsed = ref(new Set<EntryKind>())
const selected = ref<string | null>(null)
const now = new Date()
const L = computed(() => layoutTimeline(entries.value, now, { kinds: kinds.value }))
const links = computed(() => relations(L.value))
const selectedEntry = computed(() => entries.value.find((e) => e.id === selected.value) ?? null)
const dated = computed(() => L.value.tracks.reduce((n, t) => n + t.bars.length, 0))

// --- geometry -------------------------------------------------------------------------------
const GUTTER = 148
const AXIS = 40
const LANE = 44
const PAD = 12
const COLLAPSED = 22
const years = computed(() => (L.value.max - L.value.min) / 12)
const viewport = ref(900)
const fitYear = computed(() => Math.max(72, (viewport.value - GUTTER - 24) / Math.max(1, years.value)))
const zoom = ref(1)
const pxYear = computed(() => Math.round(fitYear.value * zoom.value))
const width = computed(() => GUTTER + years.value * pxYear.value + 24)
const xOf = (m: number) => GUTTER + ((reverse.value ? L.value.max - m : m - L.value.min) / 12) * pxYear.value
const trackH = (k: EntryKind, lanes: number) => (collapsed.value.has(k) ? COLLAPSED : PAD * 2 + lanes * LANE)
const tops = computed(() => {
  let y = AXIS
  return L.value.tracks.map((t) => {
    const top = y
    y += trackH(t.kind, t.lanes)
    return top
  })
})
const height = computed(() => (tops.value.length ? tops.value[tops.value.length - 1] + trackH(L.value.tracks.at(-1)!.kind, L.value.tracks.at(-1)!.lanes) : AXIS) + 8)
function barBox(b: Bar, ti: number) {
  const a = xOf(b.s)
  const z = xOf(b.e)
  const left = Math.min(a, z)
  const w = Math.max(Math.abs(z - a), b.point ? 0 : 6)
  const k = L.value.tracks[ti].kind
  const top = collapsed.value.has(k) ? tops.value[ti] + COLLAPSED / 2 - 3 : tops.value[ti] + PAD + b.lane * LANE
  return { left, w, top, cy: collapsed.value.has(k) ? top + 3 : top + (LANE - 8) / 2 }
}
const trackIndex = computed(() => new Map(L.value.tracks.flatMap((t, ti) => t.bars.map((b) => [b.entry.id, { b, ti }] as const))))
const connectors = computed(() =>
  links.value.map(([a, b]) => {
    const A = trackIndex.value.get(a.entry.id)!
    const B = trackIndex.value.get(b.entry.id)!
    const pa = barBox(A.b, A.ti)
    const pb = barBox(B.b, B.ti)
    const ax = (reverse.value ? pa.left + pa.w : pa.left) + (reverse.value ? -10 : 10)
    const bx = (reverse.value ? pb.left + pb.w : pb.left) + (reverse.value ? -10 : 10)
    const my = (pa.cy + pb.cy) / 2
    return { key: `${a.entry.id}|${b.entry.id}`, d: `M${ax},${pa.cy} C${ax},${my} ${bx},${my} ${bx},${pb.cy}`, on: selected.value === a.entry.id || selected.value === b.entry.id }
  }),
)
const nowX = computed(() => xOf(L.value.now))
const yearMarks = computed(() => L.value.years.slice(0, -1).map((y) => ({ y, x: xOf(y * 12 + (reverse.value ? 12 : 0)) })))

// vertical mode: time runs down
const vYear = computed(() => Math.round(120 * zoom.value))
const yOf = (m: number) => AXIS + ((reverse.value ? L.value.max - m : m - L.value.min) / 12) * vYear.value
const vHeight = computed(() => AXIS + years.value * vYear.value + 16)
function vBox(b: Bar, lanes: number) {
  const a = yOf(b.s)
  const z = yOf(b.e)
  return { top: Math.min(a, z), h: Math.max(Math.abs(z - a), 30), left: `${(b.lane / lanes) * 100}%`, w: `${100 / lanes}%` }
}

// compact: one list in time order
const flat = computed(() => {
  const bars = L.value.tracks.flatMap((t) => t.bars)
  bars.sort((a, b) => (reverse.value ? b.s - a.s || b.e - a.e : a.s - b.s || a.e - b.e))
  const out: { year: number; bars: Bar[] }[] = []
  for (const b of bars) {
    const y = Math.floor(b.s / 12)
    if (!out.length || out[out.length - 1].year !== y) out.push({ year: y, bars: [] })
    out[out.length - 1].bars.push(b)
  }
  return out
})
const overlaps = (b: Bar) => L.value.tracks.flatMap((t) => t.bars).filter((o) => o !== b && o.s < b.e && b.s < o.e).length

// --- interaction ----------------------------------------------------------------------------
const reveal = useReveal(root, ctx.still)
const vtBar = ref<string | null>(null)
async function select(id: string | null) {
  const doc = document as Document & { startViewTransition?: (cb: () => Promise<void> | void) => unknown }
  if (!id || ctx.still.value || !doc.startViewTransition || selected.value) {
    selected.value = id
    return
  }
  vtBar.value = id
  await nextTick()
  doc.startViewTransition(async () => {
    vtBar.value = null
    selected.value = id
    await nextTick()
  })
}
const edit = (id: string) => ctx.editable.value && ui.open('profileEntry', { entryId: id })
function toggleTrack(k: EntryKind) {
  const s = new Set(hidden.value)
  if (s.has(k)) s.delete(k)
  else s.add(k)
  hidden.value = s
}
function toggleCollapse(k: EntryKind) {
  const s = new Set(collapsed.value)
  if (s.has(k)) s.delete(k)
  else s.add(k)
  collapsed.value = s
}
const allCollapsed = computed(() => L.value.tracks.length > 0 && L.value.tracks.every((t) => collapsed.value.has(t.kind)))
const collapseAll = () => (collapsed.value = allCollapsed.value ? new Set() : new Set(L.value.tracks.map((t) => t.kind)))

function centreOn(m: number) {
  if (mode.value === 'horizontal' && scroller.value) {
    scroller.value.scrollTo({ left: Math.max(0, xOf(m) - scroller.value.clientWidth / 2), behavior: ctx.still.value ? 'auto' : 'smooth' })
  } else {
    const el = root.value?.querySelector<HTMLElement>(mode.value === 'vertical' ? '.pf-tl-v' : '.pf-tl-list')
    if (!el) return
    if (mode.value === 'vertical') {
      const y = el.getBoundingClientRect().top + window.scrollY + yOf(m) - innerHeight / 2
      scrollContainer()?.scrollTo({ top: y, behavior: ctx.still.value ? 'auto' : 'smooth' })
    } else {
      const head = root.value?.querySelector<HTMLElement>(`[data-year="${Math.floor(m / 12)}"]`)
      head?.scrollIntoView({ behavior: ctx.still.value ? 'auto' : 'smooth', block: 'start' })
    }
  }
}
const scrollContainer = () => root.value?.closest<HTMLElement>('[data-pf-scroll]') ?? null
const goYear = (y: number) => centreOn(y * 12 + 6)
const goNow = () => centreOn(L.value.now)

async function setZoom(z: number) {
  const s = scroller.value
  const mid = s && mode.value === 'horizontal' ? s.scrollLeft + s.clientWidth / 2 : 0
  const m = s ? L.value.min + ((mid - GUTTER) / pxYear.value) * 12 : 0
  zoom.value = Math.min(6, Math.max(0.6, z))
  await nextTick()
  if (s && mode.value === 'horizontal' && !reverse.value) s.scrollLeft = xOf(m) - s.clientWidth / 2
}

// parallax: the faint year numerals move slower than the tracks
const parallax = ref(0)
function onScroll() {
  if (!ctx.still.value && scroller.value) parallax.value = scroller.value.scrollLeft * 0.35
}

// full screen (the browser's, or a full-window panel where that isn't available)
const full = ref(false)
async function toggleFull() {
  const el = root.value
  if (!el) return
  if (document.fullscreenElement) return void document.exitFullscreen()
  if (full.value) return void (full.value = false)
  if (el.requestFullscreen) {
    try {
      await el.requestFullscreen()
      return
    } catch {
      /* fall through */
    }
  }
  full.value = true
}
const onFs = () => (full.value = document.fullscreenElement === root.value)

function addMilestone(ev: MouseEvent) {
  ui.openMenu(ev, TRACKS.map((t) => ({
    icon: t.icon,
    label: t.label,
    run: async () => {
      let id = ''
      await store.commit((d) => {
        id = addEntry(d, t.kind, `New ${t.label.toLowerCase().replace(/s$/, '')}`)
      })
      ui.open('profileEntry', { entryId: id })
    },
  })))
}

let ro: ResizeObserver | undefined
onMounted(() => {
  viewport.value = root.value?.clientWidth || 900
  if (typeof ResizeObserver !== 'undefined' && root.value) {
    ro = new ResizeObserver(() => (viewport.value = root.value?.clientWidth || viewport.value))
    ro.observe(root.value)
  }
  document.addEventListener('fullscreenchange', onFs)
  void nextTick(() => {
    reveal.scan()
    // open on the present, where the parallel work is
    if (mode.value === 'horizontal' && scroller.value && scroller.value.scrollWidth > scroller.value.clientWidth) goNowInstant()
  })
})
function goNowInstant() {
  const s = scroller.value
  if (s) s.scrollLeft = Math.max(0, nowX.value - s.clientWidth * 0.7)
}
onBeforeUnmount(() => {
  ro?.disconnect()
  document.removeEventListener('fullscreenchange', onFs)
})
watch([L, mode, zoom, collapsed, reverse], () => void nextTick(reveal.scan))
watch(entries, () => {
  if (selected.value && !entries.value.some((e) => e.id === selected.value)) selected.value = null
})
const barLabel = (b: Bar) => `${b.entry.title}${b.entry.org ? `, ${b.entry.org}` : ''}. ${trackOf(b.entry.kind).label}. ${fmtRange(b.entry)}${b.entry.ongoing ? ', ongoing' : ''}.`
</script>

<template>
  <section ref="root" class="pf-tl flex min-w-0 flex-col gap-3" :class="full ? 'pf-tl-full glass-strong' : ''" aria-label="Career timeline">
    <!-- toolbar -->
    <div v-if="dated" class="pf-tl-bar glass flex flex-wrap items-center gap-2 rounded-r2 p-2">
      <div class="flex flex-wrap items-center gap-1" role="group" aria-label="Tracks">
        <button
          v-for="t in present"
          :key="t.kind"
          type="button"
          class="pf-track-chip"
          :style="{ '--h': `var(--pf-${t.kind})` }"
          :aria-pressed="!hidden.has(t.kind)"
          @click="toggleTrack(t.kind)"
        >
          <span class="ms text-[16px]" aria-hidden="true">{{ t.icon }}</span>{{ t.label }}
        </button>
      </div>
      <span class="ml-auto" />
      <SegmentedControl v-if="!compact" v-model="orient" small label="Direction" :options="[{ k: 'horizontal', i: 'view_timeline', tip: 'Horizontal' }, { k: 'vertical', i: 'view_agenda', tip: 'Vertical' }]" />
      <SegmentedControl v-model="order" small label="Order" :options="[{ k: 'old', l: 'Oldest first' }, { k: 'new', l: 'Newest first' }]" />
      <div class="flex items-center" role="group" aria-label="Zoom">
        <button type="button" class="icon-btn" aria-label="Zoom out" :disabled="zoom <= 0.6 || mode === 'compact'" @click="setZoom(zoom / 1.4)"><span class="ms text-[20px]">zoom_out</span></button>
        <button type="button" class="icon-btn" aria-label="Zoom in" :disabled="zoom >= 6 || mode === 'compact'" @click="setZoom(zoom * 1.4)"><span class="ms text-[20px]">zoom_in</span></button>
      </div>
      <button v-if="mode !== 'compact'" type="button" class="icon-btn" :aria-label="allCollapsed ? 'Expand all tracks' : 'Collapse all tracks'" :data-tip="allCollapsed ? 'Expand all tracks' : 'Collapse all tracks'" @click="collapseAll"><span class="ms text-[20px]">{{ allCollapsed ? 'unfold_more' : 'unfold_less' }}</span></button>
      <button type="button" class="btn btn-quiet" :disabled="!dated" @click="goNow"><span class="ms text-[18px]">today</span>Now</button>
      <button type="button" class="icon-btn" :aria-label="full ? 'Leave full screen' : 'Full screen'" :data-tip="full ? 'Leave full screen' : 'Full screen'" @click="toggleFull"><span class="ms text-[20px]">{{ full ? 'close_fullscreen' : 'open_in_full' }}</span></button>
      <button v-if="ctx.editable.value" type="button" class="btn btn-quiet" @click="addMilestone"><span class="ms text-[18px]">add</span>Milestone</button>
    </div>

    <nav v-if="dated" class="flex flex-wrap gap-1" aria-label="Go to year">
      <button v-for="y in L.years.slice(0, -1)" :key="y" type="button" class="pf-year-chip tabular-nums" @click="goYear(y)">{{ y }}</button>
    </nav>

    <!-- screen readers get the whole timeline as a list -->
    <ol class="sr-only">
      <li v-for="b in L.tracks.flatMap((t) => t.bars)" :key="b.entry.id">{{ barLabel(b) }}</li>
    </ol>

    <div v-if="!dated" class="pf-tl-empty glass flex flex-col gap-2 rounded-r2 p-5" aria-hidden="false">
      <p class="m-0 text-[1.05em] font-[650]">Nothing is on the timeline yet</p>
      <p class="m-0 max-w-[60ch] text-[.92em] leading-relaxed text-text2">
        {{ ctx.editable.value ? 'The timeline is drawn from the dates on each entry. Add when a role, business or project started (a year is enough) and it appears here, beside everything that ran at the same time.' : 'No dated work has been published yet.' }}
      </p>
      <button v-if="ctx.editable.value" type="button" class="btn btn-quiet self-start" @click="addMilestone"><span class="ms text-[18px]">add</span>Add a milestone</button>
    </div>

    <!-- horizontal -->
    <div v-else-if="mode === 'horizontal'" ref="scroller" class="pf-tl-scroll glass rounded-r2" tabindex="0" aria-label="Timeline, scroll sideways" @scroll.passive="onScroll">
      <div class="pf-tl-canvas relative" :style="{ width: `${width}px`, height: `${height}px` }" aria-hidden="false">
        <div class="pf-tl-ghosts" aria-hidden="true" :style="{ transform: `translateX(${parallax}px)` }">
          <span v-for="m in yearMarks" :key="m.y" class="pf-tl-ghost" :style="{ left: `${m.x}px`, fontSize: `${Math.max(28, Math.min(72, pxYear / 4.2))}px` }">{{ m.y }}</span>
        </div>
        <div class="pf-tl-axis" aria-hidden="true">
          <span v-for="m in yearMarks" :key="m.y" class="pf-tl-tick tabular-nums" :style="{ left: `${m.x}px` }">{{ m.y }}</span>
        </div>
        <div v-for="m in yearMarks" :key="`g${m.y}`" class="pf-tl-grid" :style="{ left: `${m.x}px` }" aria-hidden="true" />
        <div class="pf-tl-now" :style="{ left: `${nowX}px` }" aria-hidden="true"><span>Now</span></div>

        <div v-for="(t, ti) in L.tracks" :key="t.kind" class="pf-tl-track" :style="{ top: `${tops[ti]}px`, height: `${trackH(t.kind, t.lanes)}px`, '--h': `var(--pf-${t.kind})` }">
          <button type="button" class="pf-tl-label" :aria-expanded="!collapsed.has(t.kind)" :aria-label="`${t.label}, ${t.bars.length} ${t.bars.length === 1 ? 'entry' : 'entries'}. ${collapsed.has(t.kind) ? 'Expand' : 'Collapse'} track.`" @click="toggleCollapse(t.kind)">
            <span class="ms text-[18px]" aria-hidden="true">{{ t.icon }}</span>
            <span class="truncate">{{ t.label }}</span>
          </button>
        </div>

        <svg class="pf-tl-links pointer-events-none absolute inset-0" :width="width" :height="height" aria-hidden="true">
          <path v-for="c in connectors" :key="c.key" :d="c.d" pathLength="1" data-reveal class="pf-tl-link" :data-on="c.on || undefined" />
        </svg>

        <template v-for="(t, ti) in L.tracks" :key="`b${t.kind}`">
          <div
            class="pf-tl-spine"
            data-reveal
            :style="{ top: `${tops[ti] + trackH(t.kind, t.lanes) / 2}px`, left: `${Math.min(...t.bars.map((b) => barBox(b, ti).left))}px`, width: `${Math.max(...t.bars.map((b) => barBox(b, ti).left + barBox(b, ti).w)) - Math.min(...t.bars.map((b) => barBox(b, ti).left))}px`, '--h': `var(--pf-${t.kind})`, transformOrigin: reverse ? 'right' : 'left' }"
            aria-hidden="true"
          />
          <button
            v-for="(b, bi) in t.bars"
            :key="b.entry.id"
            type="button"
            data-reveal
            class="pf-bar"
            :class="[b.point ? 'pf-bar-point' : '', b.entry.ongoing ? 'pf-bar-live' : '', collapsed.has(t.kind) ? 'pf-bar-thin' : '', !b.point && barBox(b, ti).w < 96 ? 'pf-bar-short' : '', b.entry.visibility === 'private' ? 'pf-private' : '']"
            :title="b.entry.title"
            :data-sel="selected === b.entry.id || undefined"
            :style="{ left: `${barBox(b, ti).left}px`, width: b.point ? undefined : `${barBox(b, ti).w}px`, top: `${barBox(b, ti).top}px`, '--h': `var(--pf-${t.kind})`, '--d': `${Math.min(bi, 8) * 45}ms`, viewTransitionName: vtBar === b.entry.id ? 'pf-detail' : undefined }"
            :aria-label="barLabel(b)"
            :aria-pressed="selected === b.entry.id"
            :tabindex="collapsed.has(t.kind) ? -1 : 0"
            @click="select(selected === b.entry.id ? null : b.entry.id)"
            @dblclick="edit(b.entry.id)"
          >
            <img v-if="b.entry.logo && !collapsed.has(t.kind)" :src="store.img(b.entry.logo)" alt="" class="h-5 w-5 flex-none rounded-[6px] object-cover" />
            <span v-if="!collapsed.has(t.kind)" class="pf-bar-text" :style="{ viewTransitionName: vtBar === b.entry.id || selected === b.entry.id ? undefined : `pf-e-${b.entry.id}` }">{{ b.entry.title }}</span>
          </button>
        </template>
      </div>
    </div>

    <!-- vertical -->
    <div v-else-if="mode === 'vertical'" class="pf-tl-v glass relative rounded-r2" :style="{ height: `${vHeight}px` }">
      <div class="pf-tl-vaxis" aria-hidden="true">
        <span v-for="y in L.years.slice(0, -1)" :key="y" class="pf-tl-vtick tabular-nums" :style="{ top: `${yOf(y * 12 + (reverse ? 12 : 0))}px` }">{{ y }}</span>
        <span class="pf-tl-vnow" :style="{ top: `${yOf(L.now)}px` }"><span>Now</span></span>
      </div>
      <div class="pf-tl-vcols" :style="{ gridTemplateColumns: `repeat(${L.tracks.length}, minmax(0, 1fr))` }">
        <div v-for="t in L.tracks" :key="t.kind" class="pf-tl-vcol relative" :style="{ '--h': `var(--pf-${t.kind})` }">
          <div class="pf-tl-vhead"><span class="ms text-[18px]" aria-hidden="true">{{ t.icon }}</span><span class="truncate">{{ t.label }}</span></div>
          <button
            v-for="(b, bi) in t.bars"
            :key="b.entry.id"
            type="button"
            data-reveal
            class="pf-vbar"
            :class="[b.entry.ongoing ? 'pf-bar-live' : '', b.entry.visibility === 'private' ? 'pf-private' : '']"
            :data-sel="selected === b.entry.id || undefined"
            :style="{ top: `${vBox(b, t.lanes).top}px`, height: `${vBox(b, t.lanes).h}px`, left: vBox(b, t.lanes).left, width: vBox(b, t.lanes).w, '--d': `${Math.min(bi, 8) * 45}ms`, viewTransitionName: vtBar === b.entry.id ? 'pf-detail' : undefined }"
            :aria-label="barLabel(b)"
            :aria-pressed="selected === b.entry.id"
            @click="select(selected === b.entry.id ? null : b.entry.id)"
            @dblclick="edit(b.entry.id)"
          >
            <span class="pf-bar-text" :style="{ viewTransitionName: vtBar === b.entry.id || selected === b.entry.id ? undefined : `pf-e-${b.entry.id}` }">{{ b.entry.title }}</span>
            <span class="text-[.74em] tabular-nums opacity-75">{{ fmtRange(b.entry) }}</span>
          </button>
        </div>
      </div>
    </div>

    <!-- compact (phones) -->
    <ol v-else class="pf-tl-list m-0 list-none p-0">
      <li v-for="g in flat" :key="g.year" class="flex flex-col gap-2">
        <h3 class="pf-tl-year m-0 tabular-nums" :data-year="g.year">{{ g.year }}</h3>
        <ol class="m-0 flex list-none flex-col gap-2 p-0">
          <li v-for="b in g.bars" :key="b.entry.id" data-reveal class="pf-tl-item" :style="{ '--h': `var(--pf-${b.entry.kind})` }">
            <button
              type="button"
              class="pf-tl-card glass"
              :data-sel="selected === b.entry.id || undefined"
              :class="b.entry.visibility === 'private' ? 'pf-private' : ''"
              :aria-pressed="selected === b.entry.id"
              @click="select(selected === b.entry.id ? null : b.entry.id)"
            >
              <span class="flex items-center gap-1.5 text-[.74em] font-[620] text-text2"><span class="ms text-[15px]" aria-hidden="true">{{ trackOf(b.entry.kind).icon }}</span>{{ trackOf(b.entry.kind).label }}</span>
              <span class="pf-bar-text text-left font-[660]" :style="{ viewTransitionName: selected === b.entry.id ? undefined : `pf-e-${b.entry.id}` }">{{ b.entry.title }}</span>
              <span v-if="b.entry.org || b.entry.role" class="text-left text-[.84em] text-text2">{{ [b.entry.role, b.entry.org].filter(Boolean).join(', ') }}</span>
              <span class="flex flex-wrap items-center gap-1.5 text-[.8em] tabular-nums text-text2">
                <span v-if="b.entry.ongoing" class="pf-live" aria-hidden="true" />{{ fmtRange(b.entry) }}
                <span v-if="overlaps(b)" class="chip !h-5 !text-[.86em]">alongside {{ overlaps(b) }} more</span>
              </span>
            </button>
            <MilestoneDetail v-if="selectedEntry && selected === b.entry.id" class="mt-2" :entry="selectedEntry" @close="select(null)" @select="(id) => select(id)" />
          </li>
        </ol>
      </li>
    </ol>

    <MilestoneDetail v-if="selectedEntry && mode !== 'compact'" :entry="selectedEntry" @close="select(null)" @select="(id) => select(id)" />

    <section v-if="L.undated.length && (ctx.editable.value || dated)" class="flex flex-col gap-2" aria-labelledby="pf-undated">
      <h3 id="pf-undated" class="m-0 text-[.92em] font-[680]">Not dated yet</h3>
      <p class="m-0 text-[.84em] text-text2">{{ ctx.editable.value ? 'These entries have no start date, so they aren’t placed on the timeline. Add one to place them.' : 'These have no dates yet.' }}</p>
      <ul class="m-0 flex list-none flex-wrap gap-1.5 p-0">
        <li v-for="e in L.undated" :key="e.id">
          <button v-if="ctx.editable.value" type="button" class="chip" :style="{ '--h': `var(--pf-${e.kind})` }" @click="ui.open('profileEntry', { entryId: e.id })">
            <span class="ms text-[16px]" aria-hidden="true">event</span>{{ e.title }}<span class="text-text3">, add dates</span>
          </button>
          <span v-else class="chip">{{ e.title }}</span>
        </li>
      </ul>
    </section>
  </section>
</template>
