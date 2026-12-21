<script setup lang="ts">
/** Task details: status, title/description, tags, Bubbles, dates, metadata, reminder, notes and history. */
import { computed, ref, watchEffect } from 'vue'
import GlassDialog from '@/components/ui/GlassDialog.vue'
import ScrollArea from '@/components/ui/ScrollArea.vue'
import BubblesMascot from '@/features/bubbles/BubblesMascot.vue'
import { useActions } from '@/features/actions'
import { aiPending, analyze } from '@/features/bubbles/suggestions'
import { recurrenceLabel } from '@/features/reminders/recurrence'
import { useUi } from '@/stores/ui'
import { useSettings } from '@/stores/settings'
import { useWorkspace } from '@/stores/workspace'
import { TODAY, diffMinutes, fmtDate, fmtDuration, fmtStamp, fmtTime, hm, relDate, toISO } from '@/lib/date'
import type { Note } from '@/types'
import TagCreate from '@/components/ui/TagCreate.vue'
import { useProjects } from '@/features/projects/store'
import ChecklistEditor from './ChecklistEditor.vue'
import { bubblesDuplicate } from '@/features/writing-assistant/bubbles'
import {
  createNoteFor, deleteTask, genSummary, moveTask, noteText, openMerge, openNotePicker, openTaskReminder, tagMenu, taskMenu, toggleTask, unlinkNote,
} from './tasks'

const props = defineProps<{ id?: string }>()
const ui = useUi()
const ws = useWorkspace()
const settings = useSettings()
const act = useActions()

const t = computed(() => ws.task(props.id))
// a deleted task closes its dialog
watchEffect(() => {
  if (!t.value) ui.close('task')
})

const sc = ref<InstanceType<typeof ScrollArea> | null>(null)

const v = computed(() => {
  const x = t.value
  if (!x) return null
  const r = x.remId ? ws.reminder(x.remId) : undefined
  const pe = new Date(new Date(x.start).getTime() + x.dur * 6e4)
  const peS = toISO(pe) + 'T' + hm(pe)
  const hist = [
    { at: x.created, icon: 'add_task', text: 'Created' },
    ...x.rollovers.map((o) => ({ at: o.at, icon: 'event_repeat', text: 'Rolled over ' + fmtDate(o.from) + ' → ' + fmtDate(o.to) })),
    ...x.history.map((h) =>
      h.type === 'done'
        ? { at: h.at, icon: 'check_circle', text: 'Completed' + (h.dur && h.dur > 0 ? ' · took ' + fmtDuration(h.dur) : '') }
        : { at: h.at, icon: 'replay', text: 'Reopened' },
    ),
  ]
    .sort((a, b) => b.at.localeCompare(a.at))
    .map((h) => ({ ...h, when: fmtStamp(h.at) }))
  const notes = x.noteIds
    .map((id) => ws.note(id))
    .filter((n): n is Note => !!n)
    .map((n) => {
      const oth = ws.tasks.filter((o) => o.id !== x.id && o.noteIds.includes(n.id)).length
      return {
        id: n.id,
        title: n.title || 'Untitled note',
        snip: noteText(n).slice(0, 140) || n.check.map((c) => c.t).join(' · ') || 'Empty note',
        upd: 'Edited ' + fmtStamp(n.updated),
        others: oth ? `Also on ${oth} other task${oth > 1 ? 's' : ''}` : '',
        kind: n.kind === 'md' ? 'Markdown' : 'Rich text',
        kindI: n.kind === 'md' ? 'markdown' : 'sticky_note_2',
      }
    })
  const a = analyze(x, ws.tasks)
  const pend = aiPending(x)
  const n = a.ch.length + a.tags.length + a.dups.length + a.brk.length
  const summary = (x.aiSummary as string | undefined) || ''
  return {
    status: x.done ? 'Completed' : x.scheduled < TODAY ? 'Overdue' : 'Open',
    stC: x.done ? 'var(--ok)' : x.scheduled < TODAY ? 'var(--bad)' : 'var(--accent)',
    doneL: x.done ? 'Reopen task' : 'Mark complete',
    doneI: x.done ? 'replay' : 'check_circle',
    tags: x.tags.map((g) => ({ name: g, c: ws.tagCol(g), bg: ws.tagBg(g) })),
    meta: [
      { k: 'Created', v: fmtStamp(x.created) },
      { k: 'Start', v: fmtStamp(x.start) },
      { k: 'Planned end', v: fmtStamp(peS) },
      { k: 'Completed', v: x.done ? fmtStamp(x.end) : '—' },
      { k: 'Duration', v: x.done && x.end ? fmtDuration(diffMinutes(x.start, x.end)) : '—' },
      { k: 'Rollovers', v: String(x.rollovers.length) },
    ],
    rem: r
      ? {
          id: r.id,
          title: r.title,
          when: r.rec.freq !== 'none' ? recurrenceLabel(r) + ' · ' + fmtTime(r.time) : relDate(r.date) + ', ' + fmtTime(r.time),
          icon: r.rec.freq !== 'none' ? 'repeat' : 'notifications',
        }
      : null,
    notes,
    hist,
    bubState: (!settings.s.aiOn ? 'disconnected' : pend ? 'suggestion' : 'idle') as 'disconnected' | 'suggestion' | 'idle',
    aiL: !settings.s.aiOn ? 'Bubbles is offline' : pend ? `${n} suggestion${n > 1 ? 's' : ''} ready to review` : 'No suggestions right now',
    canMerge: x.noteIds.filter((i) => {
      const nn = ws.note(i)
      return nn && !nn.consolidated
    }).length >= 2,
    summary,
    canSum: x.done && !summary,
  }
})

const inputVal = (e: Event) => (e.target as HTMLInputElement).value
function setTitle(e: Event) {
  if (t.value) ws.updTask(t.value.id, { title: inputVal(e) })
}
function setDesc(e: Event) {
  if (t.value) ws.updTask(t.value.id, { desc: inputVal(e) })
}
function setDate(e: Event) {
  const d = inputVal(e)
  if (t.value && d) moveTask(t.value.id, d)
}
function setTime(e: Event) {
  if (t.value) ws.updTask(t.value.id, { time: inputVal(e) || null })
}
function setStart(e: Event) {
  const s = inputVal(e)
  if (t.value && s) ws.updTask(t.value.id, { start: s })
}
function setDur(e: Event) {
  if (t.value) ws.updTask(t.value.id, { dur: Math.max(5, +inputVal(e) || 30) })
}
const projects = useProjects()
const projOf = computed(() => (t.value ? projects.projectsOf('task', t.value.id) : []))
/** a tag typed in "New tag": added to the workspace and applied to this task */
function newTag(name: string) {
  const x = t.value
  if (!x) return
  ws.ensureTag(name)
  if (!x.tags.includes(name)) ws.updTask(x.id, { tags: [...x.tags, name] })
}
function addTag(e: MouseEvent) {
  const x = t.value
  if (x) tagMenu(e, x.tags, (tags) => ws.updTask(x.id, { tags }))
}
</script>

<template>
  <GlassDialog name="task" label="Task details" :scroll="false">
    <template #header="{ close }">
      <div class="flex flex-none items-center gap-2 pb-1.5 pl-4 pr-3 pt-3">
        <button
          v-if="t && v"
          :aria-label="v.doneL"
          :data-tip="v.doneL"
          class="flex h-[30px] cursor-pointer items-center gap-1.5 rounded-[15px] border-0 bg-fill px-2.5 text-[.8em] font-[650]"
          :style="{ color: v.stC }"
          @click="toggleTask(t.id)"
        >
          <span class="ms text-[17px]">{{ v.doneI }}</span>{{ v.status }}
        </button>
        <div class="flex-1" />
        <button v-if="t" aria-label="Task options" data-tip="Options" class="hdr-icon" @click="taskMenu($event, t)">
          <span class="ms text-[20px]">more_horiz</span>
        </button>
        <button v-if="t" aria-label="Delete task" data-tip="Delete (notes are kept)" class="hdr-icon hover:!text-bad" @click="deleteTask(t.id)">
          <span class="ms text-[20px]">delete</span>
        </button>
        <button aria-label="Close" data-tip="Close" class="hdr-icon !bg-fill" @click="close">
          <span class="ms text-[20px]">close</span>
        </button>
      </div>
    </template>

    <ScrollArea v-if="t && v" ref="sc" content-class="flex flex-col gap-4 px-[18px] pb-5 pt-1 [&>*]:flex-none">
      <input
        :value="t.title"
        aria-label="Title"
        v-writing="{ id: `task:${t.id}:title`, suppress: bubblesDuplicate(t.id, 'title') }"
        class="w-full border-0 bg-transparent p-0 text-[1.35em] font-[680] tracking-[-.015em]"
        @input="setTitle"
      />
      <textarea
        :value="t.desc"
        aria-label="Description"
        v-writing="{ id: `task:${t.id}:desc`, suppress: bubblesDuplicate(t.id, 'desc') }"
        placeholder="Add a description"
        rows="2"
        class="-mt-2 w-full resize-none border-0 bg-transparent p-0 leading-normal text-text2"
        @input="setDesc"
      />
      <div class="flex flex-wrap items-center gap-1.5">
        <span
          v-for="tg in v.tags"
          :key="tg.name"
          class="inline-flex h-[26px] items-center gap-[5px] rounded-[13px] pl-[9px] pr-1 text-[.8em] font-[550]"
          :style="{ background: tg.bg }"
        >
          <span class="h-[7px] w-[7px] rounded-full" :style="{ background: tg.c }" />{{ tg.name }}
          <button
            aria-label="Remove tag"
            class="grid h-[18px] w-[18px] cursor-pointer place-items-center rounded-full border-0 bg-transparent p-0 text-text3"
            @click="ws.updTask(t.id, { tags: t.tags.filter((x) => x !== tg.name) })"
          >
            <span class="ms text-[14px]">close</span>
          </button>
        </span>
        <button
          aria-label="Add tag"
          data-tip="Tags"
          class="grid h-[26px] w-[26px] cursor-pointer place-items-center rounded-[13px] border border-dashed border-text3 bg-transparent text-text2"
          @click="addTag"
        >
          <span class="ms text-[16px]">sell</span>
        </button>
        <TagCreate :existing="ws.tags.map((g) => g.id)" @create="newTag" />
      </div>
      <div v-if="projOf.length" class="-mt-2 flex flex-wrap items-center gap-1.5">
        <button
          v-for="pj in projOf"
          :key="pj.id"
          class="inline-flex h-[26px] cursor-pointer items-center gap-1 rounded-[13px] border border-sep bg-transparent pl-1.5 pr-2.5 text-[.8em] font-[550] text-text2"
          :aria-label="'Open project ' + pj.title"
          @click="projects.open(pj.id)"
        >
          <span class="ms text-[15px]">folder_special</span>{{ pj.title }}
        </button>
      </div>
      <ChecklistEditor :writing="`task:${t.id}:check`" :model-value="t.checklist || []" @update:model-value="(v) => ws.updTask(t!.id, { checklist: v })" />

      <button
        class="flex cursor-pointer items-center gap-3 rounded-r2 border border-sep bg-fill px-3 py-2 text-left hover:bg-hover"
        @click="act.openAi(t.id)"
      >
        <BubblesMascot :size="34" :state="v.bubState" />
        <span class="flex flex-1 flex-col">
          <span class="text-[.9em] font-semibold">Bubbles</span>
          <span class="text-[.8em] text-text2">{{ v.aiL }}</span>
        </span>
        <span class="ms text-[18px] text-text3">chevron_right</span>
      </button>

      <div v-if="v.summary" class="rounded-r2 bg-accent-soft px-3 py-2.5 text-[.86em] leading-normal">
        <b>Completion summary · </b>{{ v.summary }}
      </div>
      <button
        v-if="v.canSum"
        class="flex h-8 cursor-pointer items-center gap-1.5 self-start rounded-2xl border-0 bg-fill px-3 text-[.82em] font-[550]"
        @click="genSummary(t.id)"
      >
        <span class="ms text-[17px]">summarize</span>Generate completion summary
      </button>

      <div class="grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-2.5">
        <label class="flex flex-col gap-[5px]">
          <span class="text-[.76em] font-[550] text-text2">Scheduled</span>
          <input type="date" :value="t.scheduled" class="td-field" @change="setDate" />
        </label>
        <label class="flex flex-col gap-[5px]">
          <span class="text-[.76em] font-[550] text-text2">Time (empty = all day)</span>
          <input type="time" :value="t.time || ''" class="td-field" @change="setTime" />
        </label>
        <!-- date + time needs the whole row on a phone, or iOS wraps it out of the box -->
        <label class="flex flex-col gap-[5px]" :class="ui.mobile ? 'col-span-full' : ''">
          <span class="text-[.76em] font-[550] text-text2">Start</span>
          <input type="datetime-local" :value="t.start" class="td-field" @change="setStart" />
        </label>
        <label class="flex flex-col gap-[5px]">
          <span class="text-[.76em] font-[550] text-text2">Duration (min)</span>
          <input type="number" min="5" step="5" :value="String(t.dur)" class="td-field" @change="setDur" />
        </label>
      </div>

      <div class="grid grid-cols-[repeat(auto-fit,minmax(140px,1fr))] gap-px overflow-hidden rounded-r2 bg-sep">
        <div v-for="m in v.meta" :key="m.k" class="flex flex-col gap-0.5 bg-glass-strong px-3 py-[9px]">
          <span class="text-[.72em] text-text3">{{ m.k }}</span>
          <span class="text-[.86em] font-[550] tabular-nums">{{ m.v }}</span>
        </div>
      </div>

      <div class="flex flex-col gap-2">
        <div class="flex items-center gap-1.5"><span class="text-[.92em] font-[650]">Reminder</span></div>
        <button
          v-if="v.rem"
          class="flex cursor-pointer items-center gap-2.5 rounded-r2 border border-sep bg-transparent px-3 py-2.5 text-left hover:bg-hover"
          @click="act.openReminder(v.rem.id, null)"
        >
          <span class="ms text-[20px] text-accent">{{ v.rem.icon }}</span>
          <span class="flex flex-1 flex-col">
            <span class="text-[.9em] font-[550]">{{ v.rem.title }}</span>
            <span class="text-[.8em] text-text2">{{ v.rem.when }}</span>
          </span>
          <span class="ms text-[18px] text-text3">chevron_right</span>
        </button>
        <button
          v-else
          class="flex h-8 cursor-pointer items-center gap-1.5 self-start rounded-2xl border-0 bg-fill px-3 text-[.84em] font-[550]"
          @click="openTaskReminder(t)"
        >
          <span class="ms text-[17px]">notification_add</span>Add reminder
        </button>
      </div>

      <div class="flex flex-col gap-2">
        <div class="flex items-center gap-1.5">
          <span class="text-[.92em] font-[650]">Notes</span>
          <span class="text-[.8em] text-text3">{{ v.notes.length }}</span>
          <span class="flex-1" />
          <button
            v-if="v.canMerge"
            aria-label="Consolidate notes with Bubbles"
            data-tip="Consolidate with Bubbles"
            class="flex h-8 cursor-pointer items-center gap-1.5 rounded-2xl border-0 bg-accent-soft px-3 text-[.8em] font-semibold text-accent"
            @click="openMerge(t.id)"
          >
            <span class="ms text-[17px]">merge_type</span>Consolidate
          </button>
          <button aria-label="Attach existing note" data-tip="Attach existing note" class="note-btn" @click="openNotePicker(t.id)">
            <span class="ms text-[18px]">link</span>
          </button>
          <button aria-label="Create and attach a new note" data-tip="Create and attach note" class="note-btn" @click="createNoteFor(t.id)">
            <span class="ms text-[18px]">note_add</span>
          </button>
        </div>
        <div v-if="v.notes.length" class="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-2">
          <div
            v-for="n in v.notes"
            :key="n.id"
            role="button"
            tabindex="0"
            class="flex min-w-0 cursor-pointer flex-col gap-[5px] rounded-r2 bg-fill px-3 py-[11px] hover:bg-hover"
            @click="act.openNote(n.id)"
          >
            <div class="flex items-center gap-1.5">
              <span class="ms text-[16px] text-accent">{{ n.kindI }}</span>
              <span class="flex-1 truncate text-[.88em] font-semibold">{{ n.title }}</span>
              <button
                aria-label="Unlink note"
                data-tip="Unlink (keeps the note)"
                class="grid h-6 w-6 cursor-pointer place-items-center rounded-full border-0 bg-transparent text-text3 hover:text-bad"
                @click.stop="unlinkNote(t.id, n.id)"
              >
                <span class="ms text-[16px]">link_off</span>
              </button>
            </div>
            <span class="line-clamp-2 text-[.8em] leading-[1.4] text-text2">{{ n.snip }}</span>
            <span class="text-[.72em] text-text3">{{ n.kind }} · {{ n.upd }} {{ n.others }}</span>
          </div>
        </div>
      </div>

      <div class="flex flex-col gap-1.5">
        <span class="text-[.92em] font-[650]">History</span>
        <div v-for="(h, i) in v.hist" :key="i" class="flex items-center gap-2.5 text-[.84em] text-text2">
          <span class="ms text-[16px] text-text3">{{ h.icon }}</span>
          <span class="flex-1">{{ h.text }}</span>
          <span class="tabular-nums text-text3">{{ h.when }}</span>
        </div>
      </div>
    </ScrollArea>
  </GlassDialog>
</template>

<style scoped>
.hdr-icon {
  width: 34px;
  height: 34px;
  border-radius: 50%;
  border: 0;
  background: transparent;
  color: var(--text2);
  display: grid;
  place-items: center;
  cursor: pointer;
  flex: none;
}
.hdr-icon:hover {
  background: var(--hover);
}
.note-btn {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  border: 0;
  background: var(--fill);
  display: grid;
  place-items: center;
  cursor: pointer;
}
.td-field {
  height: 38px;
  padding: 0 10px;
  border-radius: var(--r3);
  border: 1px solid var(--sep);
  background: var(--fill);
}
</style>
