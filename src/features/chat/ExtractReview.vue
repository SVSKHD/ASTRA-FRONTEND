<script setup lang="ts">
/**
 * Make tasks and notes from a message, a conversation, a transcript or selected text: Aureon's fast
 * model extracts them (/api/ai/extract), you review and edit everything here, and only what you
 * keep is saved, through the app's own task and note services (activity log, projects, sync).
 *
 * Never invented: a day, time or reminder appears only if the text says it; otherwise the field
 * stays empty with the model's question, and you choose. Saving the same item twice from the same
 * text is refused (idempotency), so a double tap or a second review can't duplicate it.
 */
import { computed, onMounted, reactive, ref } from 'vue'
import GlassDialog from '@/components/ui/GlassDialog.vue'
import MenuSelect from '@/components/ui/MenuSelect.vue'
import CheckBox from '@/components/ui/CheckBox.vue'
import { useWorkspace } from '@/stores/workspace'
import { useUi } from '@/stores/ui'
import { useNotes } from '@/features/notes/store'
import { createTask, newTaskForm } from '@/features/todo/tasks'
import { TODAY, addDays, relDate } from '@/lib/date'
import { aiWorkspace, type ExtractSource } from '@/services/aiWorkspace'
import { vocabulary } from '@/features/audio/vocabulary'
import { hash } from '@/features/writing-assistant/text'
import type { Suggestion } from './store'

const props = defineProps<{ text: string; source: ExtractSource; preset?: Suggestion[] }>()
const ws = useWorkspace()
const ui = useUi()
const notes = useNotes()

interface TaskRow {
  key: string
  keep: boolean
  title: string
  description: string
  projectId: string
  date: string
  time: string
  tags: string
  checklist: string
  remind: boolean
  remTime: string
  question: string
  quote: string
}
interface NoteRow {
  key: string
  keep: boolean
  title: string
  markdown: string
}
const tasks = ref<TaskRow[]>([])
const noteRows = ref<NoteRow[]>([])
const questions = ref<string[]>([])
const state = reactive({ loading: false, error: '', saving: false, cost: '' })

const SAVED = 'astra-extract-saved'
const savedKeys = (): Record<string, number> => {
  try {
    const all = JSON.parse(localStorage.getItem(SAVED) || '{}') as Record<string, number>
    const cut = Date.now() - 30 * 864e5
    return Object.fromEntries(Object.entries(all).filter(([, t]) => t > cut))
  } catch {
    return {}
  }
}
const idem = (kind: string, title: string) => hash(kind + '|' + (props.text || JSON.stringify(props.preset)) + '|' + title.trim().toLowerCase())

const isoOk = (d: unknown) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)
const timeOk = (t: unknown) => typeof t === 'string' && /^\d{2}:\d{2}$/.test(t)
function taskRow(t: { title: string; description?: string; projectId?: string | null; date?: string | null; time?: string | null; tags?: string[]; checklist?: string[]; reminder?: { date: string; time: string } | null; sourceQuote?: string }, question = ''): TaskRow {
  return {
    key: Math.random().toString(36).slice(2),
    keep: true,
    title: t.title,
    description: t.description ?? '',
    projectId: t.projectId && ws.project(t.projectId) ? t.projectId : '',
    date: isoOk(t.date) ? t.date! : '',
    time: timeOk(t.time) ? t.time! : '',
    tags: (t.tags ?? []).join(', '),
    checklist: (t.checklist ?? []).join('\n'),
    remind: !!t.reminder && isoOk(t.reminder.date) && timeOk(t.reminder.time),
    remTime: t.reminder && timeOk(t.reminder.time) ? t.reminder.time : t.time && timeOk(t.time) ? t.time : '09:00',
    question,
    quote: t.sourceQuote ?? '',
  }
}

onMounted(async () => {
  if (props.preset?.length) {
    // suggestions Claude already made in the chat: no second request
    for (const s of props.preset) {
      const f = s.fields
      const title = String(f.title ?? f.text ?? '').trim()
      if (!title) continue
      if (s.kind === 'note') noteRows.value.push({ key: title, keep: true, title, markdown: String(f.markdown ?? f.body ?? f.content ?? '') })
      else tasks.value.push(taskRow({ title, description: String(f.description ?? f.desc ?? ''), date: f.date as string, time: f.time as string, tags: Array.isArray(f.tags) ? (f.tags as string[]) : [] }))
    }
    return
  }
  state.loading = true
  try {
    const r = await aiWorkspace.extract({
      text: props.text,
      source: props.source,
      today: TODAY,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
      projects: ws.projects.map((p) => ({ id: p.id, name: p.title })),
      vocabulary: vocabulary.value,
    })
    tasks.value = r.tasks.map((t) => taskRow(t, t.date ? '' : (r.questions.find((q) => q.includes(t.title)) ?? 'No day was mentioned · choose one')))
    noteRows.value = r.notes.map((n) => ({ key: n.title, keep: true, title: n.title, markdown: n.markdown }))
    questions.value = r.questions.filter((q) => !tasks.value.some((t) => q.includes(t.title)))
    if (r.costUsd) state.cost = '$' + (+r.costUsd).toFixed(4)
  } catch (e) {
    state.error = (e as Error).message
  } finally {
    state.loading = false
  }
})

const keepTasks = computed(() => tasks.value.filter((t) => t.keep))
const keepNotes = computed(() => noteRows.value.filter((n) => n.keep))
const missingDay = computed(() => keepTasks.value.filter((t) => !t.date))
const canSave = computed(() => !state.saving && (keepTasks.value.length || keepNotes.value.length) && !missingDay.value.length && keepTasks.value.every((t) => t.title.trim()))

function save() {
  if (!canSave.value) return
  state.saving = true
  const done = savedKeys()
  let made = 0
  let skipped = 0
  for (const t of keepTasks.value) {
    const k = idem('task', t.title)
    if (done[k]) {
      skipped++
      continue
    }
    const f = newTaskForm({ title: t.title.trim(), date: t.date, time: t.time || undefined, projectId: t.projectId || undefined })
    f.desc = t.description.trim()
    f.tags = t.tags.split(',').map((x) => x.trim().replace(/^#/, '')).filter(Boolean)
    f.checklist = t.checklist.split('\n').map((x) => x.replace(/^[-*]\s*(\[.\]\s*)?/, '').trim()).filter(Boolean).map((x, i) => ({ id: 'c' + i + Math.random().toString(36).slice(2, 6), t: x, d: false }))
    f.remind = t.remind && !!t.date
    f.remTime = t.remTime
    if (createTask(f)) {
      done[k] = Date.now()
      made++
    }
  }
  for (const n of keepNotes.value) {
    const k = idem('note', n.title)
    if (done[k]) {
      skipped++
      continue
    }
    notes.newNote({ title: n.title.trim() || 'Note', md: n.markdown, open: false })
    done[k] = Date.now()
    made++
  }
  try {
    localStorage.setItem(SAVED, JSON.stringify(done))
  } catch {
    /* the in-memory guard still held for this save */
  }
  state.saving = false
  ui.toast(`Saved ${made} item${made === 1 ? '' : 's'}${skipped ? ` · ${skipped} already saved before` : ''}`, 'add_task')
  ui.close('aiExtract')
}
const projectOptions = computed(() => [{ value: '', label: 'None', icon: 'block' }, ...ws.projects.map((p) => ({ value: p.id, label: p.title, icon: 'folder_special' }))])
const SRC: Record<string, string> = { message: 'this answer', conversation: 'this conversation', voice: 'your recording', audio: 'the audio', document: 'the document', selection: 'the selection', artifact: 'the artifact' }
</script>

<template>
  <GlassDialog name="aiExtract" label="Review tasks and notes" :title="`Tasks & notes from ${SRC[source] || 'the text'}`" icon="add_task" subtitle="Nothing is saved until you choose Save" size="M">
    <p v-if="state.loading" class="m-0 py-8 text-center text-[.86em] text-text3" aria-live="polite"><span class="ms spin align-middle">progress_activity</span> Reading it…</p>
    <p v-else-if="state.error" role="alert" class="m-0 rounded-r3 bg-fill px-3 py-2 text-[.86em]">{{ state.error }}</p>
    <template v-else>
      <p v-if="!tasks.length && !noteRows.length" class="m-0 py-6 text-center text-[.86em] text-text3">Nothing to make here.</p>
      <ul v-if="questions.length" class="m-0 flex list-none flex-col gap-1 rounded-r3 p-2.5 text-[.84em]" style="background: color-mix(in oklch, var(--warn) 12%, transparent)">
        <li v-for="q in questions" :key="q" class="flex gap-1.5"><span class="ms text-[16px] text-warn">help</span>{{ q }}</li>
      </ul>

      <article v-for="t in tasks" :key="t.key" class="item" :class="{ off: !t.keep }">
        <div class="flex items-center gap-2.5">
          <CheckBox v-model="t.keep" :label="`Keep task ${t.title}`" />
          <span class="ms text-[18px] text-accent">task_alt</span>
          <input v-model="t.title" class="field flex-1 font-[650]" aria-label="Task title" maxlength="300" autocomplete="off" />
        </div>
        <template v-if="t.keep">
          <p v-if="t.quote" class="m-0 truncate text-[.78em] italic text-text3">“{{ t.quote }}”</p>
          <label class="flex flex-col gap-1.5">
            <span class="label">Description</span>
            <textarea v-model="t.description" rows="2" class="field area" aria-label="Description" />
          </label>
          <div class="grid grid-cols-2 gap-3 max-[420px]:grid-cols-1">
            <label class="flex min-w-0 flex-col gap-1.5">
              <span class="label">Day</span>
              <input v-model="t.date" type="date" class="field" :class="{ need: !t.date }" aria-label="Day" />
            </label>
            <label class="flex min-w-0 flex-col gap-1.5">
              <span class="label">Time</span>
              <input v-model="t.time" type="time" class="field" aria-label="Time" />
            </label>
          </div>
          <div v-if="!t.date" class="flex flex-wrap items-center gap-1.5 text-[.84em]">
            <span class="text-warn">{{ t.question || 'No day was mentioned · choose one' }}</span>
            <button class="chip" @click="t.date = TODAY">Today</button>
            <button class="chip" @click="t.date = addDays(TODAY, 1)">Tomorrow</button>
          </div>
          <div class="grid grid-cols-2 gap-3 max-[420px]:grid-cols-1">
            <div class="flex min-w-0 flex-col gap-1.5">
              <span class="label">Project</span>
              <MenuSelect v-model="t.projectId" label="Project" :options="projectOptions" placeholder="None" />
            </div>
            <label class="flex min-w-0 flex-col gap-1.5">
              <span class="label">Tags</span>
              <input v-model="t.tags" class="field" aria-label="Tags" placeholder="work, astra" autocomplete="off" />
            </label>
          </div>
          <label class="flex flex-col gap-1.5">
            <span class="label">Checklist (one per line)</span>
            <textarea v-model="t.checklist" rows="2" class="field area" aria-label="Checklist" />
          </label>
          <div class="flex flex-wrap items-center gap-2.5 text-[.88em]">
            <CheckBox v-model="t.remind" :disabled="!t.date">Reminder {{ t.date ? 'on ' + relDate(t.date) + (t.remind ? ' at' : '') : '(choose a day first)' }}</CheckBox>
            <input v-if="t.remind" v-model="t.remTime" type="time" class="field !w-auto" aria-label="Reminder time" />
          </div>
        </template>
      </article>

      <article v-for="n in noteRows" :key="n.key" class="item" :class="{ off: !n.keep }">
        <div class="flex items-center gap-2.5">
          <CheckBox v-model="n.keep" :label="`Keep note ${n.title}`" />
          <span class="ms text-[18px] text-accent">sticky_note_2</span>
          <input v-model="n.title" class="field flex-1 font-[650]" aria-label="Note title" maxlength="300" autocomplete="off" />
        </div>
        <textarea v-if="n.keep" v-model="n.markdown" rows="6" class="field area font-mono text-[.82em]" aria-label="Note (Markdown)" />
      </article>
    </template>

    <template #footer="{ close }">
      <span class="min-w-0 flex-1 truncate text-[.84em] text-text2">{{ missingDay.length ? `${missingDay.length} task${missingDay.length === 1 ? ' needs' : 's need'} a day` : state.cost ? 'Extraction cost ' + state.cost : '' }}</span>
      <div class="flex gap-2">
        <button class="btn btn-quiet" @click="close">Cancel</button>
        <button class="btn btn-primary" :disabled="!canSave" @click="save">Save {{ keepTasks.length + keepNotes.length || '' }}</button>
      </div>
    </template>
  </GlassDialog>
</template>

<style scoped>
.item {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px;
  border: 1px solid var(--sep);
  border-radius: var(--r2);
}
.item.off {
  opacity: 0.55;
}
.area {
  height: auto;
  padding-top: 10px;
  padding-bottom: 10px;
  resize: vertical;
  line-height: 1.5;
}
.field {
  min-width: 0;
}
.need {
  border-color: var(--warn);
}
.spin {
  animation: spin 1s linear infinite;
}
@media (pointer: coarse) {
  textarea,
  input {
    font-size: 16px;
  }
}
</style>
