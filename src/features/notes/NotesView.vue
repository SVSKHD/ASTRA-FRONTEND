<script setup lang="ts">
import { useProjects } from '@/features/projects/store'
/** Notes tab: pinned + other notes as cards (grid) or rows (list). */
import { computed } from 'vue'
import { storeToRefs } from 'pinia'
import { useUi } from '@/stores/ui'
import { useWorkspace } from '@/stores/workspace'
import { useActions } from '@/features/actions'
import ScrollArea from '@/components/ui/ScrollArea.vue'
import { TODAY, fmtDate, fmtTime } from '@/lib/date'
import type { Note } from '@/types'
import { NT } from './markdown'
import { useNotes } from './store'

const ui = useUi()
const ws = useWorkspace()
const act = useActions()
const notes = useNotes()
const { q, tag, layout } = storeToRefs(notes)

function noteMenu(e: MouseEvent, n: Note) {
  e.stopPropagation()
  ui.openMenu(e, [
    { icon: 'open_in_full', label: 'Open', run: () => notes.openNote(n.id) },
    { icon: 'push_pin', label: n.pinned ? 'Unpin' : 'Pin', run: () => notes.updNote(n.id, { pinned: !n.pinned }) },
    { icon: 'add_task', label: 'Convert to task', run: () => notes.convertNote(n.id) },
    { icon: 'notification_add', label: 'Add reminder', run: () => act.newReminder({ title: n.title, link: { k: 'note', id: n.id } }) },
    { icon: 'folder_special', label: 'Add to project…', run: useProjects().menuFrom(e, 'note', n.id) },
    { sep: true },
    { icon: 'delete', label: 'Delete note', danger: true, run: () => notes.deleteNote(n.id) },
  ])
}

const filtered = computed(() => {
  const ql = q.value.toLowerCase()
  return ws.notes
    .filter(
      (n) =>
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
const cols = computed(() => (ui.mobile ? 'repeat(2,minmax(0,1fr))' : 'repeat(auto-fill,minmax(220px,1fr))'))
const onKey = (e: KeyboardEvent, id: string) => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault()
    notes.openNote(id)
  }
}
</script>

<template>
  <div class="relative flex h-full flex-col">
    <ScrollArea content-class="px-3 pt-3 pb-10 outline-none">
      <div v-if="!filtered.length" class="flex h-[80%] flex-col items-center justify-center gap-2 text-text3">
        <span class="ms text-[44px]">sticky_note_2</span>
        <div class="font-semibold text-text2">{{ q ? `No notes match “${q}”` : 'No notes yet' }}</div>
        <div class="text-[.86em]">Type /note to start one.</div>
      </div>
      <div v-for="sec in sections" :key="sec.key" class="mb-[18px] flex flex-col gap-2">
        <div v-if="sec.label" class="px-1 text-[.8em] font-[650] text-text2">{{ sec.label }}</div>

        <div v-if="layout === 'grid'" class="grid gap-2.5" :style="{ gridTemplateColumns: cols }">
          <div
            v-for="c in sec.items"
            :key="c.key"
            role="button"
            tabindex="0"
            class="note-card flex min-h-[150px] min-w-0 cursor-pointer flex-col gap-2 rounded-r2 border border-line bg-glass-strong p-3.5 transition-transform duration-200 hover:-translate-y-0.5"
            @click="notes.openNote(c.key)"
            @keydown="onKey($event, c.key)"
          >
            <div class="flex items-start gap-1.5">
              <span class="clamp-2 min-w-0 flex-1 font-[650] leading-[1.3]">{{ c.title }}</span>
              <span v-if="c.pinned" class="ms ms-fill text-[16px] text-accent" style="font-weight: 400">push_pin</span>
              <button
                aria-label="Note options"
                class="-mr-1.5 -mt-1 grid h-6 w-6 cursor-pointer place-items-center rounded-full border-0 bg-transparent text-text3 hover:bg-hover"
                @click="noteMenu($event, c.n)"
              >
                <span class="ms text-[18px]">more_horiz</span>
              </button>
            </div>
            <div v-if="c.snip" class="clamp-4 text-[.84em] leading-[1.45] text-text2" style="text-wrap: pretty">{{ c.snip }}</div>
            <div class="flex flex-col gap-[3px]">
              <span
                v-for="ck in c.checks"
                :key="ck.key"
                class="flex items-center gap-1.5 text-[.82em] text-text2"
                :style="{ textDecoration: ck.strike ? 'line-through' : 'none' }"
                ><span class="ms text-[15px] text-text3">{{ ck.i }}</span>{{ ck.t }}</span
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
          <div
            v-for="c in sec.items"
            :key="c.key"
            role="button"
            tabindex="0"
            class="flex min-w-0 cursor-pointer items-center gap-3 border-b border-sep py-[11px] pl-3.5 pr-3 hover:bg-hover"
            @click="notes.openNote(c.key)"
            @keydown="onKey($event, c.key)"
          >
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
              aria-label="Note options"
              class="grid h-7 w-7 cursor-pointer place-items-center rounded-full border-0 bg-transparent text-text3 hover:bg-hover"
              @click="noteMenu($event, c.n)"
            >
              <span class="ms text-[18px]">more_horiz</span>
            </button>
          </div>
        </div>
      </div>
    </ScrollArea>
  </div>
</template>

<style scoped>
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
