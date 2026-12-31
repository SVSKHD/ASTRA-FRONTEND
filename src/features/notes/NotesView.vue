<script setup lang="ts">
import { useProjects } from '@/features/projects/store'
/** Notes tab: pinned + other notes as cards (grid) or rows (list). */
import { computed, onBeforeUnmount, onMounted, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { useUi } from '@/stores/ui'
import { useWorkspace } from '@/stores/workspace'
import { useActions } from '@/features/actions'
import ScrollArea from '@/components/ui/ScrollArea.vue'
import { TODAY, fmtDate, fmtTime } from '@/lib/date'
import type { Note } from '@/types'
import { NT } from './markdown'
import { useNotes } from './store'
import { useNotesSelect } from './selection'
import { longPress } from '@/interaction/longPress'
import SwipeRow, { type SwipeAction } from '@/components/ui/SwipeRow.vue'

const ui = useUi()
const ws = useWorkspace()
const act = useActions()
const notes = useNotes()
const { q, tag, layout, showArchived } = storeToRefs(notes)
const sel = useNotesSelect()
const lp = longPress((id) => sel.enter(id))

/** a tap: select while selecting (Shift: a range), ⌘/Ctrl-click starts selecting, else open */
function tap(e: MouseEvent, id: string) {
  if (lp.clicked()) return
  if (sel.active) return e.shiftKey ? sel.range(id) : sel.toggle(id)
  if (e.metaKey || e.ctrlKey) return sel.enter(id)
  if (e.shiftKey) {
    sel.enter()
    return sel.range(id)
  }
  notes.openNote(id)
}
/** phones, list rows: swipe left to archive (unarchive in the Archived view), right to delete */
function swipes(id: string): { left: SwipeAction; right: SwipeAction } {
  return {
    left: showArchived.value
      ? { icon: 'unarchive', label: 'Unarchive', color: 'color-mix(in oklch, var(--accent) 62%, black)', away: true, run: () => sel.archiveIds([id], false) }
      : { icon: 'archive', label: 'Archive', color: 'color-mix(in oklch, var(--accent) 62%, black)', away: true, run: () => sel.archiveIds([id], true) },
    right: { icon: 'delete', label: 'Delete', color: 'var(--bad)', away: true, run: () => sel.removeIds([id]) },
  }
}
function onSelKey(e: KeyboardEvent) {
  if (!sel.active || ui.tab !== 'notes' || ui.stack.length || ui.menu) return
  const tg = e.target as HTMLElement | null
  if (tg && (tg.tagName === 'INPUT' || tg.tagName === 'TEXTAREA' || tg.isContentEditable)) return
  if (e.key === 'Escape') sel.exit()
  else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'a') {
    e.preventDefault()
    sel.selectAll()
  }
}
onMounted(() => window.addEventListener('keydown', onSelKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onSelKey))

function noteMenu(e: MouseEvent, n: Note) {
  e.stopPropagation()
  ui.openMenu(e, [
    { icon: 'open_in_full', label: 'Open', run: () => notes.openNote(n.id) },
    { icon: 'push_pin', label: n.pinned ? 'Unpin' : 'Pin', run: () => notes.updNote(n.id, { pinned: !n.pinned }) },
    { icon: 'add_task', label: 'Convert to task', run: () => notes.convertNote(n.id) },
    { icon: 'notification_add', label: 'Add reminder', run: () => act.newReminder({ title: n.title, link: { k: 'note', id: n.id } }) },
    { icon: 'folder_special', label: 'Add to project…', run: useProjects().menuFrom(e, 'note', n.id) },
    { icon: n.archived ? 'unarchive' : 'archive', label: n.archived ? 'Unarchive' : 'Archive', run: () => sel.archiveIds([n.id], !n.archived) },
    { sep: true },
    { icon: 'delete', label: 'Delete note', danger: true, run: () => notes.deleteNote(n.id) },
  ])
}

const filtered = computed(() => {
  const ql = q.value.toLowerCase()
  return ws.notes
    .filter(
      (n) =>
        !!n.archived === showArchived.value &&
        (!tag.value || n.tags.includes(tag.value)) &&
        (!ql || (n.title + ' ' + NT(n) + ' ' + n.check.map((c) => c.t).join(' ')).toLowerCase().includes(ql)),
    )
    .sort((a, b) => b.updated.localeCompare(a.updated))
})

function card(n: Note) {
  const linked = ws.tasks.filter((t) => t.noteIds.includes(n.id)).length
  const dn = n.check.filter((c) => c.d).length
  const day = n.updated.slice(0, 10)
  return {
    n,
    key: n.id,
    title: n.title || 'Untitled note',
    snip: NT(n).slice(0, 180),
    checks: n.check.slice(0, 4).map((c, i) => ({ key: i, t: c.t, i: c.d ? 'check_box' : 'check_box_outline_blank', strike: c.d })),
    upd: day === TODAY ? fmtTime(n.updated.slice(11, 16)) : fmtDate(day),
    tags: n.tags.map((g) => ({ key: g, c: ws.tagCol(g) })),
    linked: linked ? String(linked) : '',
    files: n.files.length ? String(n.files.length) : '',
    prog: n.check.length ? dn + '/' + n.check.length : '',
    pinned: n.pinned,
    rem: ws.reminders.some((r) => r.link && r.link.k === 'note' && r.link.id === n.id),
  }
}

const sections = computed(() => {
  const ns = filtered.value
  const pin = ns.filter((n) => n.pinned)
  const rest = ns.filter((n) => !n.pinned)
  const s =
    pin.length && !q.value
      ? [
          { key: 'p', label: 'Pinned', items: pin.map(card) },
          { key: 'o', label: 'Notes', items: rest.map(card) },
        ]
      : [{ key: 'a', label: q.value ? ns.length + ' result' + (ns.length === 1 ? '' : 's') : '', items: ns.map(card) }]
  return s.filter((x) => x.items.length)
})
watch(
  () => sections.value.flatMap((x) => x.items.map((c) => c.key)),
  (v) => (sel.visible = v),
  { immediate: true },
)
const cols = computed(() => (ui.mobile ? 'repeat(2,minmax(0,1fr))' : 'repeat(auto-fill,minmax(220px,1fr))'))
const onKey = (e: KeyboardEvent, id: string) => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault()
    if (sel.active) sel.toggle(id)
    else notes.openNote(id)
  }
}
</script>

<template>
  <div class="relative flex h-full flex-col">
    <div v-if="sel.active" class="sel-head flex flex-none items-center gap-2 px-2.5 pb-0.5 pt-2">
      <button class="sel-pill" @click="sel.exit()">Cancel</button>
      <span class="min-w-0 flex-1 truncate text-center font-[650]" aria-live="polite">{{ sel.count ? `${sel.count} selected` : 'Select notes' }}</span>
      <button class="sel-pill" :disabled="!sel.visible.length" @click="sel.selectAll()">{{ sel.allSelected ? 'Deselect all' : 'Select all' }}</button>
    </div>
    <ScrollArea content-class="px-3 pt-3 outline-none" :content-style="{ paddingBottom: sel.active ? '92px' : '40px' }">
      <div v-if="!filtered.length" class="flex h-[80%] flex-col items-center justify-center gap-2 text-text3">
        <span class="ms text-[44px]">sticky_note_2</span>
        <div class="font-semibold text-text2">{{ q ? `No notes match “${q}”` : showArchived ? 'No archived notes' : 'No notes yet' }}</div>
        <div class="text-[.86em]">{{ showArchived ? 'Swipe a note left, or use its menu, to archive it.' : 'Type /note to start one.' }}</div>
      </div>
      <div v-for="sec in sections" :key="sec.key" class="mb-[18px] flex flex-col gap-2">
        <div v-if="sec.label" class="px-1 text-[.8em] font-[650] text-text2">{{ sec.label }}</div>

        <div v-if="layout === 'grid'" class="grid gap-2.5" :style="{ gridTemplateColumns: cols }">
          <div
            v-for="c in sec.items"
            :key="c.key"
            role="button"
            tabindex="0"
            class="note-card flex min-h-[150px] min-w-0 overflow-hidden [overflow-wrap:anywhere] cursor-pointer select-none flex-col gap-2 rounded-r2 border border-line bg-glass-strong p-3.5 transition-transform duration-200 hover:-translate-y-0.5"
            :class="{ picked: sel.active && sel.has(c.key) }"
            :aria-pressed="sel.active ? sel.has(c.key) : undefined"
            v-bind="lp.bind(c.key)"
            @click="tap($event, c.key)"
            @keydown="onKey($event, c.key)"
          >
            <div class="flex items-start gap-1.5">
              <span v-if="sel.active" class="n-check" :class="{ on: sel.has(c.key) }" aria-hidden="true"><span class="ms">check</span></span>
              <span class="clamp-2 min-w-0 flex-1 font-[650] leading-[1.3]">{{ c.title }}</span>
              <span v-if="c.pinned" class="ms ms-fill text-[16px] text-accent" style="font-weight: 400">push_pin</span>
              <button
                v-if="!sel.active"
                aria-label="Note options"
                class="-mr-1.5 -mt-1 grid h-6 w-6 cursor-pointer place-items-center rounded-full border-0 bg-transparent text-text3 hover:bg-hover"
                @click="noteMenu($event, c.n)"
              >
                <span class="ms text-[18px]">more_horiz</span>
              </button>
            </div>
            <div v-if="c.snip" class="clamp-4 text-[.84em] leading-[1.45] text-text2" style="text-wrap: pretty">{{ c.snip }}</div>
            <div class="flex min-w-0 flex-col gap-[3px]">
              <span
                v-for="ck in c.checks"
                :key="ck.key"
                class="flex min-w-0 items-center gap-1.5 text-[.82em] text-text2"
                :style="{ textDecoration: ck.strike ? 'line-through' : 'none' }"
                ><span class="ms flex-none text-[15px] text-text3">{{ ck.i }}</span><span class="clamp-2 min-w-0">{{ ck.t }}</span></span
              >
            </div>
            <div class="mt-auto flex items-center gap-2 text-[.74em] text-text3">
              <span>{{ c.upd }}</span>
              <span v-for="tg in c.tags" :key="tg.key" class="h-[7px] w-[7px] rounded-full" :style="{ background: tg.c }" />
              <span class="flex-1" />
              <span v-if="c.rem" class="ms text-[14px]">notifications</span>
              <span v-if="c.files" class="flex items-center gap-0.5"><span class="ms text-[14px]">attach_file</span>{{ c.files }}</span>
              <span v-if="c.linked" class="flex items-center gap-0.5" aria-label="Linked tasks"
                ><span class="ms text-[14px]">task_alt</span>{{ c.linked }}</span
              >
            </div>
          </div>
        </div>

        <div v-else class="flex flex-col overflow-hidden rounded-r2 border border-line bg-glass-strong">
          <SwipeRow v-for="c in sec.items" :key="c.key" v-bind="swipes(c.key)" :disabled="sel.active">
          <div
            role="button"
            tabindex="0"
            class="n-row flex min-w-0 cursor-pointer select-none items-center gap-3 border-b border-sep py-[11px] pl-3.5 pr-3 hover:bg-hover"
            :class="{ picked: sel.active && sel.has(c.key) }"
            :aria-pressed="sel.active ? sel.has(c.key) : undefined"
            v-bind="lp.bind(c.key)"
            @click="tap($event, c.key)"
            @keydown="onKey($event, c.key)"
          >
            <span v-if="sel.active" class="n-check" :class="{ on: sel.has(c.key) }" aria-hidden="true"><span class="ms">check</span></span>
            <div class="flex min-w-0 flex-1 flex-col gap-0.5">
              <div class="flex min-w-0 items-center gap-1.5">
                <span class="truncate font-semibold">{{ c.title }}</span>
                <span v-if="c.pinned" class="ms ms-fill text-[14px] text-accent" style="font-weight: 400">push_pin</span>
              </div>
              <div class="flex min-w-0 gap-2 text-[.82em] text-text3">
                <span class="flex-none">{{ c.upd }}</span><span class="truncate">{{ c.snip }}</span>
              </div>
            </div>
            <div class="flex flex-none items-center gap-2 text-[.76em] text-text3">
              <span v-for="tg in c.tags" :key="tg.key" class="h-[7px] w-[7px] rounded-full" :style="{ background: tg.c }" />
              <span v-if="c.prog" class="flex items-center gap-0.5"><span class="ms text-[14px]">checklist</span>{{ c.prog }}</span>
              <span v-if="c.linked" class="flex items-center gap-0.5"><span class="ms text-[14px]">task_alt</span>{{ c.linked }}</span>
            </div>
            <button
              v-if="!sel.active"
              aria-label="Note options"
              class="grid h-7 w-7 cursor-pointer place-items-center rounded-full border-0 bg-transparent text-text3 hover:bg-hover"
              @click="noteMenu($event, c.n)"
            >
              <span class="ms text-[18px]">more_horiz</span>
            </button>
          </div>
          </SwipeRow>
        </div>
      </div>
    </ScrollArea>

    <!-- bulk actions: the same floating glass bar as the todo list -->
    <Transition name="selbar">
      <div v-if="sel.active" role="toolbar" aria-label="Selected notes" class="sel-bar glass-strong">
        <button class="sel-act" :disabled="!sel.count" @click="sel.pin()">
          <span class="ms">push_pin</span>{{ sel.allPinned ? 'Unpin' : 'Pin' }}
        </button>
        <button class="sel-act" :disabled="!sel.count" @click="sel.archive(!showArchived)">
          <span class="ms">{{ showArchived ? 'unarchive' : 'archive' }}</span>{{ showArchived ? 'Unarchive' : 'Archive' }}
        </button>
        <button class="sel-act danger" :disabled="!sel.count" @click="sel.remove()"><span class="ms">delete</span>Delete{{ sel.count ? ' ' + sel.count : '' }}</button>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.sel-head {
  min-height: 44px;
  animation: fadeIn 0.2s;
}
.sel-pill {
  height: 32px;
  padding: 0 12px;
  border: 0;
  border-radius: 16px;
  background: var(--fill);
  color: var(--accent);
  font: inherit;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
}
.sel-pill:disabled {
  opacity: 0.45;
}
.sel-bar {
  /* a floating bar over the list needs its own blur (nested glass is flattened elsewhere) */
  backdrop-filter: var(--glass-filter) !important;
  -webkit-backdrop-filter: var(--glass-filter) !important;
  box-shadow: var(--edge), var(--shadow);
  /* opaque base under the glass: labels stay readable over the list even where blur is unavailable */
  background: var(--spec), linear-gradient(var(--glass-strong), var(--glass-strong)), var(--bg) !important;
  position: absolute;
  left: 50%;
  bottom: 10px;
  z-index: 4;
  display: flex;
  gap: 2px;
  padding: 5px;
  width: min(440px, calc(100% - 16px));
  border-radius: 24px;
  transform: translateX(-50%);
}
.sel-act {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1px;
  padding: 6px 2px 5px;
  border: 0;
  border-radius: 19px;
  background: transparent;
  color: var(--text);
  font: inherit;
  font-size: 0.72em;
  font-weight: 600;
  cursor: pointer;
}
.sel-act .ms {
  font-size: 23px;
  color: var(--accent);
}
.sel-act.danger,
.sel-act.danger .ms {
  color: var(--bad);
}
.sel-act:disabled {
  opacity: 0.38;
  cursor: default;
}
.sel-act:not(:disabled):hover {
  background: var(--hover);
}
.selbar-enter-active {
  transition:
    transform 0.5s var(--ease-spring, ease),
    opacity 0.2s;
}
.selbar-leave-active {
  transition:
    transform 0.22s ease-in,
    opacity 0.2s;
}
.selbar-enter-from,
.selbar-leave-to {
  opacity: 0;
  transform: translate(-50%, 120%);
}
.picked {
  background-color: var(--accent-soft) !important;
  border-color: var(--accent) !important;
}
.n-check {
  display: grid;
  width: 22px;
  height: 22px;
  flex: none;
  place-items: center;
  border: 2px solid var(--text3);
  border-radius: 50%;
  color: transparent;
  transition:
    background 0.15s,
    border-color 0.15s,
    transform 0.2s cubic-bezier(0.2, 0.9, 0.25, 1.3);
}
.n-check .ms {
  font-size: 15px;
  font-weight: 700;
}
.n-check.on {
  border-color: var(--accent);
  background: var(--accent);
  color: var(--on-accent, #fff);
  transform: scale(1.06);
}
@media (prefers-reduced-motion: reduce) {
  .n-check {
    transition: none;
  }
}
.note-card {
  background-image: var(--sheen);
  box-shadow: var(--hl), var(--elev);
}
.clamp-2,
.clamp-4 {
  overflow: hidden;
  text-overflow: ellipsis;
  display: -webkit-box;
  -webkit-box-orient: vertical;
}
.clamp-2 {
  -webkit-line-clamp: 2;
}
.clamp-4 {
  -webkit-line-clamp: 4;
}
</style>
