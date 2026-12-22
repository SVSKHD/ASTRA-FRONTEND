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
const emit = defineEmits<{ close: [] }>()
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
  emit('close')
}
const SRC: Record<string, string> = { message: 'this answer', conversation: 'this conversation', voice: 'your recording', audio: 'the audio', document: 'the document', selection: 'the selection', artifact: 'the artifact' }
</script>

<template>
  <div class="scrim" @click.self="emit('close')">
    <section class="xr glass-strong" role="dialog" aria-label="Review tasks and notes" @keydown.esc="emit('close')">
      <header class="flex items-center gap-2">
        <span class="ms text-[20px] text-accent">add_task</span>
        <span class="flex-1 font-[650]">Tasks &amp; notes from {{ SRC[source] || 'the text' }}</span>
        <button class="x" aria-label="Close" @click="emit('close')"><span class="ms text-[19px]">close</span></button>
      </header>

      <div class="body">
        <p v-if="state.loading" class="m-0 py-8 text-center text-[.86em] text-text3" aria-live="polite"><span class="ms spin align-middle">progress_activity</span> Reading it…</p>
        <p v-else-if="state.error" role="alert" class="m-0 rounded-r3 bg-fill px-3 py-2 text-[.86em]">{{ state.error }}</p>
        <template v-else>
          <p v-if="!tasks.length && !noteRows.length" class="m-0 py-6 text-center text-[.86em] text-text3">Nothing to make here.</p>
          <ul v-if="questions.length" class="m-0 flex list-none flex-col gap-1 rounded-r3 p-2 text-[.82em]" style="background: color-mix(in oklch, var(--warn) 12%, transparent)">
            <li v-for="q in questions" :key="q" class="flex gap-1.5"><span class="ms text-[15px] text-warn">help</span>{{ q }}</li>
          </ul>

          <article v-for="t in tasks" :key="t.key" class="item" :class="{ off: !t.keep }">
            <label class="flex items-center gap-2">
              <input v-model="t.keep" type="checkbox" :aria-label="`Keep task ${t.title}`" />
              <span class="ms text-[17px] text-accent">task_alt</span>
              <input v-model="t.title" class="title" aria-label="Task title" maxlength="300" />
            </label>
            <template v-if="t.keep">
              <p v-if="t.quote" class="m-0 truncate text-[.76em] italic text-text3">“{{ t.quote }}”</p>
              <textarea v-model="t.description" rows="2" class="fld" aria-label="Description" placeholder="Description" />
              <div class="grid grid-cols-2 gap-2 max-[420px]:grid-cols-1">
                <label class="lb">Day
                  <input v-model="t.date" type="date" class="fld" :class="{ need: !t.date }" aria-label="Day" />
                </label>
                <label class="lb">Time
                  <input v-model="t.time" type="time" class="fld" aria-label="Time" />
                </label>
              </div>
              <div v-if="!t.date" class="flex flex-wrap items-center gap-1.5 text-[.78em]">
                <span class="text-warn">{{ t.question || 'No day was mentioned · choose one' }}</span>
                <button class="chip" @click="t.date = TODAY">Today</button>
                <button class="chip" @click="t.date = addDays(TODAY, 1)">Tomorrow</button>
              </div>
              <div class="grid grid-cols-2 gap-2 max-[420px]:grid-cols-1">
                <label class="lb">Project
                  <select v-model="t.projectId" class="fld" aria-label="Project">
                    <option value="">None</option>
                    <option v-for="p in ws.projects" :key="p.id" :value="p.id">{{ p.title }}</option>
                  </select>
                </label>
                <label class="lb">Tags
                  <input v-model="t.tags" class="fld" aria-label="Tags" placeholder="work, astra" />
                </label>
              </div>
              <label class="lb">Checklist (one per line)
                <textarea v-model="t.checklist" rows="2" class="fld" aria-label="Checklist" />
              </label>
              <label class="flex items-center gap-2 text-[.82em]">
                <input v-model="t.remind" type="checkbox" :disabled="!t.date" />
                Reminder {{ t.date ? 'on ' + relDate(t.date) + ' at' : '(choose a day first)' }}
                <input v-if="t.remind" v-model="t.remTime" type="time" class="fld w-auto" aria-label="Reminder time" />
              </label>
            </template>
          </article>

          <article v-for="n in noteRows" :key="n.key" class="item" :class="{ off: !n.keep }">
            <label class="flex items-center gap-2">
              <input v-model="n.keep" type="checkbox" :aria-label="`Keep note ${n.title}`" />
              <span class="ms text-[17px] text-accent">sticky_note_2</span>
              <input v-model="n.title" class="title" aria-label="Note title" maxlength="300" />
            </label>
            <textarea v-if="n.keep" v-model="n.markdown" rows="6" class="fld font-mono text-[.8em]" aria-label="Note (Markdown)" />
          </article>
        </template>
      </div>

      <footer class="flex items-center gap-2">
        <span class="min-w-0 flex-1 truncate text-[.78em] text-text3">{{ missingDay.length ? `${missingDay.length} task${missingDay.length === 1 ? ' needs' : 's need'} a day` : state.cost ? 'Extraction cost ' + state.cost : '' }}</span>
        <button class="btn" @click="emit('close')">Cancel</button>
        <button class="btn strong" :disabled="!canSave" @click="save">Save {{ keepTasks.length + keepNotes.length || '' }}</button>
      </footer>
    </section>
  </div>
</template>

<style scoped>
.scrim {
  position: absolute;
  inset: 0;
  z-index: 35;
  display: grid;
  place-items: center;
  padding: 12px;
  background: color-mix(in oklch, var(--bg) 40%, transparent);
}
.xr {
  display: flex;
  width: min(620px, 100%);
  max-height: 100%;
  flex-direction: column;
  gap: 10px;
  padding: 14px;
  border-radius: var(--r1);
  box-shadow: var(--edge), var(--shadow);
  background: var(--spec), linear-gradient(var(--glass-strong), var(--glass-strong)), var(--bg);
}
.body {
  display: flex;
  min-height: 0;
  flex: 1;
  flex-direction: column;
  gap: 10px;
  overflow-y: auto;
}
.item {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px;
  border: 1px solid var(--sep);
  border-radius: var(--r2);
}
.item.off {
  opacity: 0.55;
}
.title {
  min-width: 0;
  flex: 1;
  border: 0;
  border-bottom: 1px solid transparent;
  background: transparent;
  color: var(--text);
  font: inherit;
  font-weight: 650;
}
.title:focus {
  border-bottom-color: var(--accent);
  outline: none;
}
.fld {
  width: 100%;
  min-width: 0;
  padding: 6px 8px;
  border: 1px solid var(--sep);
  border-radius: 8px;
  background: var(--fill);
  color: var(--text);
  font: inherit;
  font-size: 0.86em;
}
.fld.need {
  border-color: var(--warn);
}
.lb {
  display: flex;
  flex-direction: column;
  gap: 3px;
  font-size: 0.76em;
  color: var(--text3);
}
.chip {
  height: 26px;
  padding: 0 10px;
  border: 0;
  border-radius: 13px;
  background: var(--fill);
  color: var(--text);
  font-size: 1em;
  font-weight: 600;
  cursor: pointer;
}
.x {
  display: grid;
  width: 32px;
  height: 32px;
  place-items: center;
  border: 0;
  border-radius: 10px;
  background: transparent;
  color: var(--text2);
  cursor: pointer;
}
.btn {
  height: 38px;
  padding: 0 16px;
  border: 0;
  border-radius: 19px;
  background: var(--fill);
  color: var(--text);
  font-weight: 600;
  cursor: pointer;
}
.btn.strong {
  background: var(--accent);
  color: var(--on-accent);
}
.btn:disabled {
  opacity: 0.45;
  cursor: default;
}
.spin {
  animation: spin 1s linear infinite;
}
</style>
