<script setup lang="ts">
/**
 * Bubbles suggestions for one task: word diff of the proposed title/description,
 * pickable spelling/grammar changes, suggested tags, likely duplicates and a
 * break-down into subtasks. Nothing changes until you accept; accepted edits keep
 * the original so they can be undone.
 */
import { computed, onBeforeUnmount, reactive } from 'vue'
import GlassDialog from '@/components/ui/GlassDialog.vue'
import ScrollArea from '@/components/ui/ScrollArea.vue'
import { useActions } from '@/features/actions'
import { useUi } from '@/stores/ui'
import { useWorkspace } from '@/stores/workspace'
import { useSettings } from '@/stores/settings'
import { hm, nowStamp, relDate } from '@/lib/date'
import { uid } from '@/lib/util'
import type { Task } from '@/types'
import BubblesMascot from './BubblesMascot.vue'
import { acceptEdits, analyze, applyChanges, dismissAi, undoAi, wordDiff } from './suggestions'
import type { BubbleState } from './types'

const props = defineProps<{ taskId?: string }>()
const ui = useUi()
const ws = useWorkspace()
const settings = useSettings()
const act = useActions()

const task = computed(() => ws.task(props.taskId))
const an = computed(() => (task.value ? analyze(task.value, ws.tasks) : null))

const x = reactive({ sel: {} as Record<string, boolean>, tg: {} as Record<string, boolean>, edit: false, et: '', ed: '', st: 'analyzing' as 'analyzing' | 'done' })
if (an.value) {
  an.value.ch.forEach((c) => (x.sel[c.id] = true))
  an.value.tags.forEach((g) => (x.tg[g] = true))
}
const timer = setTimeout(() => (x.st = 'done'), 750)
onBeforeUnmount(() => clearTimeout(timer))

const off = computed(() => !settings.s.aiOn)
const proposed = computed(() => (task.value && an.value ? applyChanges(task.value, an.value, x.sel) : { title: '', desc: '' }))
const mood = computed<BubbleState>(() =>
  off.value ? 'disconnected' : x.st === 'analyzing' ? 'analyzing' : an.value && (an.value.ch.length || an.value.tags.length) ? 'suggestion' : 'happy',
)
const tDiff = computed(() => wordDiff(task.value?.title || '', proposed.value.title))
const dDiff = computed(() => wordDiff(task.value?.desc || '', proposed.value.desc || ''))
const none = computed(() => !!an.value && !an.value.ch.length && !an.value.tags.length && !an.value.dups.length && !an.value.brk.length)
/** Accept / Edit only mean something while there are changes to review */
const reviewable = computed(() => !off.value && x.st === 'done' && !!an.value && (an.value.ch.length > 0 || an.value.tags.length > 0))
const canUndo = computed(() => !!((task.value?.aiHist as unknown[] | undefined) || []).length)
const model = computed(() => settings.s.mSpell + ' via ' + settings.s.provider)

function toggleEdit() {
  if (!x.edit) {
    x.et = proposed.value.title
    x.ed = proposed.value.desc
  }
  x.edit = !x.edit
}

function accept(all: boolean) {
  const t = task.value
  const a = an.value
  if (!t || !a) return
  const sel = all ? Object.fromEntries(a.ch.map((c) => [c.id, true])) : x.sel
  let p = applyChanges(t, a, sel)
  if (x.edit) p = { title: x.et, desc: x.ed }
  const tags = [...t.tags, ...a.tags.filter((g) => all || x.tg[g])]
  const n = a.ch.filter((c) => sel[c.id]).length + (tags.length - t.tags.length)
  if (!n && !x.edit) {
    ui.toast('Nothing selected', 'info')
    return
  }
  acceptEdits(t.id, { title: p.title, desc: p.desc, tags }, (x.edit ? 'Your edited version accepted' : n + ' change' + (n > 1 ? 's' : '') + ' accepted') + ' · original kept')
  ui.close('ai')
  ui.toast('Changes applied', 'spellcheck', () => undo(t.id))
}
function undo(id: string) {
  if (undoAi(id)) ui.toast('Original restored', 'undo')
}
function reject() {
  if (task.value) dismissAi(task.value.id)
  ui.close('ai')
  ui.toast('Kept your original', 'check')
}
function makeSubtasks() {
  const t = task.value
  const a = an.value
  if (!t || !a) return
  const now = nowStamp()
  a.brk.forEach((title) => {
    const id = uid('t')
    const nt: Task = {
      id, title, desc: 'Part of “' + t.title + '”', tags: t.tags, created: now, start: t.scheduled + 'T' + hm(), scheduled: t.scheduled, time: null,
      dur: Math.round(t.dur / 3), done: false, end: null, history: [], rollovers: [], noteIds: [], remId: null, keep: null,
    }
    ws.tasks = [...ws.tasks, nt]
    ws.addLog('task_created', title, { k: 'task', id }, relDate(t.scheduled))
  })
  ws.updTask(t.id, { aiSeen: a.key })
  ui.close('ai')
  ui.toast(a.brk.length + ' subtasks added', 'account_tree')
}
</script>

<template>
  <GlassDialog name="ai" label="Bubbles suggestions" size="M" :scroll="false">
    <template #header="{ close }">
      <div class="flex flex-none items-center gap-2.5 border-b border-sep pb-3 pl-4 pr-3 pt-3.5">
        <BubblesMascot :size="64" :state="mood" />
        <div class="flex min-w-0 flex-1 flex-col">
          <span class="text-[1.05em] font-[680]">Bubbles suggestions</span>
          <span class="truncate text-[.74em] text-text3">{{ model }} · nothing changes until you accept</span>
        </div>
        <button aria-label="Close" data-tip="Close" class="grid h-[34px] w-[34px] flex-none cursor-pointer place-items-center rounded-full border-0 bg-fill text-text2 hover:bg-hover" @click="close">
          <span class="ms text-[20px]">close</span>
        </button>
      </div>
    </template>

    <ScrollArea content-class="px-[18px] pb-[18px] pt-3.5">
      <div v-if="off" class="flex flex-col items-center gap-2.5 px-2.5 py-[30px] text-center">
        <div class="font-[650]">Bubbles is offline</div>
        <div class="max-w-[320px] text-[.86em] text-text2">AI assistance is turned off or the provider can’t be reached. Your task is unchanged and everything else keeps working.</div>
        <button class="h-10 cursor-pointer whitespace-nowrap rounded-[20px] border-0 bg-accent px-[18px] font-[650] text-on-accent" @click="settings.set('aiOn', true)">Turn AI assistance on</button>
      </div>
      <div v-else-if="x.st === 'analyzing'" class="px-2.5 py-10 text-center text-text2">Reading the title and description…</div>
      <template v-else-if="task && an">
        <div v-if="none" class="px-2.5 py-[30px] text-center text-text2">This task reads well. Nothing to suggest.</div>
        <div v-else-if="!x.edit" class="flex flex-col gap-2">
          <span class="lbl">Title · original vs proposed</span>
          <div class="rounded-r3 bg-fill px-3 py-2.5 font-[550] leading-[1.6]">
            <span v-for="w in tDiff" :key="w.key" class="whitespace-pre-wrap rounded-[3px]" :style="{ background: w.bg, textDecoration: w.dec, color: w.c }">{{ w.t }}</span>
          </div>
          <template v-if="task.desc || proposed.desc">
            <span class="lbl">Description</span>
            <div class="rounded-r3 bg-fill px-3 py-2.5 text-[.92em] leading-[1.6]">
              <span v-for="w in dDiff" :key="w.key" class="whitespace-pre-wrap rounded-[3px]" :style="{ background: w.bg, textDecoration: w.dec, color: w.c }">{{ w.t }}</span>
            </div>
          </template>
        </div>
        <div v-else class="flex flex-col gap-2">
          <span class="lbl">Edit the proposed title</span>
          <input v-model="x.et" type="text" aria-label="Proposed title" autocomplete="off" class="h-10 w-full rounded-r3 border border-sep bg-fill px-3" />
          <span class="lbl">Edit the proposed description</span>
          <textarea v-model="x.ed" aria-label="Proposed description" rows="3" class="resize-none rounded-r3 border border-sep bg-fill px-3 py-2.5 leading-normal" />
        </div>

        <div v-if="an.ch.length" class="mt-3.5 flex flex-col gap-1">
          <span class="lbl">Changes · pick the ones to keep</span>
          <button
            v-for="c in an.ch"
            :key="c.id"
            class="flex cursor-pointer items-start gap-2.5 rounded-r3 border-0 bg-transparent px-2.5 py-[9px] text-left hover:bg-hover"
            @click="x.sel[c.id] = !x.sel[c.id]"
          >
            <span class="ms text-[20px] text-accent">{{ x.sel[c.id] ? 'check_box' : 'check_box_outline_blank' }}</span>
            <span class="flex min-w-0 flex-1 flex-col gap-0.5">
              <span class="flex flex-wrap items-center gap-2">
                <span class="rounded-lg bg-fill px-[7px] py-0.5 text-[.7em] font-[650] text-text2">{{ c.kind }}</span>
                <span class="whitespace-pre text-bad line-through">{{ c.from }}</span>
                <span class="ms text-[14px] text-text3">arrow_forward</span>
                <span class="whitespace-pre font-semibold text-ok">{{ c.to }}</span>
              </span>
              <span class="text-[.78em] text-text3">{{ c.why }}</span>
            </span>
          </button>
        </div>

        <div v-if="an.tags.length" class="mt-3.5 flex flex-col gap-1.5">
          <span class="lbl">Suggested tags</span>
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="g in an.tags"
              :key="g"
              class="inline-flex h-7 cursor-pointer items-center gap-[5px] rounded-[14px] border border-sep px-2.5 text-[.8em] font-[550]"
              :style="{ background: x.tg[g] ? ws.tagBg(g) : 'transparent' }"
              @click="x.tg[g] = !x.tg[g]"
            >
              <span class="ms text-[14px]">{{ x.tg[g] ? 'check' : 'add' }}</span>
              <span class="h-[7px] w-[7px] rounded-full" :style="{ background: ws.tagCol(g) }" />{{ g }}
            </button>
          </div>
        </div>

        <div v-if="an.dups.length" class="mt-3.5 flex flex-col gap-1.5">
          <span class="lbl">Looks similar to</span>
          <button
            v-for="u in an.dups"
            :key="u.id"
            class="flex cursor-pointer items-center gap-2.5 rounded-r3 border-0 bg-fill px-2.5 py-2 text-left text-[.88em]"
            @click="act.openTask(u.id)"
          >
            <span class="ms text-[17px] text-warn">content_copy</span>
            <span class="flex-1">{{ u.title }}</span>
            <span class="text-[.9em] text-text3">{{ relDate(u.scheduled) }}</span>
          </button>
        </div>

        <div v-if="an.brk.length" class="mt-3.5 flex flex-col gap-1.5">
          <span class="lbl">Break it down</span>
          <div v-for="(k, i) in an.brk" :key="i" class="flex items-center gap-2 px-1 py-0.5 text-[.86em]">
            <span class="ms text-[16px] text-text3">subdirectory_arrow_right</span>{{ k }}
          </div>
          <button class="h-[30px] cursor-pointer self-start rounded-[15px] border-0 bg-fill px-3 text-[.8em] font-semibold" @click="makeSubtasks">Add as subtasks</button>
        </div>
      </template>
    </ScrollArea>

    <div class="flex flex-none flex-wrap justify-end gap-2 border-t border-sep px-4 pb-4 pt-3">
      <button v-if="canUndo && task" class="mr-auto h-10 cursor-pointer rounded-[20px] border-0 bg-transparent px-3.5 text-text2" @click="undo(task.id)">Undo last accepted</button>
      <template v-if="reviewable">
        <button class="fbtn bg-fill font-[550] text-text" @click="reject">Keep original</button>
        <button class="fbtn bg-fill font-[550] text-text" @click="toggleEdit">{{ x.edit ? 'Back to suggestions' : 'Edit the proposal' }}</button>
        <button class="fbtn bg-fill font-[550] text-text" @click="accept(false)">Accept selected</button>
        <button class="fbtn bg-accent font-[650] text-on-accent" @click="accept(true)">Accept all</button>
      </template>
      <button v-else class="fbtn bg-fill font-[550] text-text" @click="ui.close('ai')">Done</button>
    </div>
  </GlassDialog>
</template>

<style scoped>
.lbl {
  font-size: 0.76em;
  color: var(--text2);
  font-weight: 550;
}
.fbtn {
  height: 40px;
  padding: 0 18px;
  border-radius: 20px;
  border: 0;
  cursor: pointer;
  white-space: nowrap;
}
</style>
