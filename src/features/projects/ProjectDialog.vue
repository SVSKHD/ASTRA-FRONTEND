<script setup lang="ts">
/**
 * One project: name, status and summary; write a progress update for a day; and its timeline,
 * tasks, notes (Markdown files too) and links (GitHub repos, pull requests, issues, pages).
 * Commits on linked GitHub repos come through Aureon and appear on the timeline.
 */
import { computed, ref, watch } from 'vue'
import GlassDialog from '@/components/ui/GlassDialog.vue'
import SegPills from '@/features/integrations/SegPills.vue'
import { useActions } from '@/features/actions'
import { toggleTask } from '@/features/todo/tasks'
import { useUi } from '@/stores/ui'
import { useTheme } from '@/stores/theme'
import { useWorkspace } from '@/stores/workspace'
import { TODAY, addDays, fmtDate, fmtStamp, fmtTime, relDate } from '@/lib/date'
import { tagColor, tagSoft } from '@/lib/util'
import type { ProjectStatus } from '@/types'
import { LINK_ICON } from './links'
import { STATUS, useProjects } from './store'
import { activityStrip, buildTimeline, taskProgress, type TlFilter, type TlItem } from './timeline'

const props = defineProps<{ id: string }>()
const ui = useUi()
const ws = useWorkspace()
const theme = useTheme()
const pr = useProjects()
const act = useActions()

const p = computed(() => ws.project(props.id))
const c = computed(() => (p.value ? tagColor(p.value.h, theme.dark) : 'var(--accent)'))
const bg = computed(() => (p.value ? tagSoft(p.value.h, theme.dark) : 'var(--accent-soft)'))

type Pane = 'timeline' | 'tasks' | 'notes' | 'links'
const pane = ref<Pane>('timeline')
const PANES = computed(() => [
  { k: 'timeline' as const, l: 'Timeline' },
  { k: 'tasks' as const, l: `Tasks${p.value?.taskIds.length ? ' ' + p.value.taskIds.length : ''}` },
  { k: 'notes' as const, l: `Notes${p.value?.noteIds.length ? ' ' + p.value.noteIds.length : ''}` },
  { k: 'links' as const, l: `Links${p.value?.links.length ? ' ' + p.value.links.length : ''}` },
])

// commits on linked repos (Aureon → GitHub), refreshed when the sheet opens or repos change
watch(
  () => (p.value ? pr.reposOf(p.value).join(',') : ''),
  (r) => r && void pr.loadCommits(r.split(',')),
  { immediate: true },
)
const repoState = computed(() => (p.value ? pr.reposOf(p.value).map((r) => ({ r, s: pr.commits[r] })) : []))

/* ---------- summary ---------- */
const tp = computed(() => (p.value ? taskProgress(p.value, ws.tasks) : { done: 0, total: 0, pct: 0 }))
const allDays = computed(() => (p.value ? buildTimeline(p.value, ws.tasks, ws.notes, pr.commitsOf(p.value)) : []))
const strip = computed(() => activityStrip(allDays.value, TODAY, 21))
const since = computed(() => {
  if (!p.value) return ''
  const d0 = p.value.created.slice(0, 10)
  const n = Math.max(0, Math.round((Date.parse(TODAY) - Date.parse(d0)) / 864e5))
  return `Started ${fmtDate(d0)}${n ? ` · ${n} day${n === 1 ? '' : 's'}` : ''}`
})

/* ---------- header ---------- */
function setTitle(e: Event) {
  ws.updProject(props.id, { title: (e.target as HTMLInputElement).value })
}
function fixTitle() {
  if (!p.value) return
  if (!p.value.title.trim()) ws.updProject(props.id, { title: 'Untitled project' })
  // the "Project created" entry in Activity follows the name
  const title = p.value.title
  if (ws.log.some((l) => l.type === 'project_created' && l.ref?.id === props.id && l.title !== title))
    ws.log = ws.log.map((l) => (l.type === 'project_created' && l.ref?.id === props.id ? { ...l, title } : l))
}
function statusMenu(e: MouseEvent) {
  ui.openMenu(
    e,
    (Object.keys(STATUS) as ProjectStatus[]).map((k) => ({ icon: STATUS[k].i, label: STATUS[k].l, check: p.value?.status === k, run: () => pr.setStatus(props.id, k) })),
  )
}
function moreMenu(e: MouseEvent) {
  ui.openMenu(e, [
    { icon: 'add_task', label: 'New task in this project', run: () => pr.newTask(props.id) },
    { icon: 'upload_file', label: 'Import Markdown files', run: () => pr.importMd(props.id) },
    { sep: true },
    { icon: 'delete', label: 'Delete project', danger: true, run: () => pr.remove(props.id) },
  ])
}

/* ---------- progress ---------- */
const upd = ref('')
const updDate = ref(TODAY)
const QUICK = [
  { k: TODAY, l: 'Today' },
  { k: addDays(TODAY, -1), l: 'Yesterday' },
]
function post() {
  if (!upd.value.trim()) return
  pr.addUpdate(props.id, upd.value, updDate.value || TODAY)
  upd.value = ''
  updDate.value = TODAY
  pane.value = 'timeline'
  tlFilter.value = 'all'
}
function onUpdKey(e: KeyboardEvent) {
  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
    e.preventDefault()
    post()
  }
}

/* ---------- timeline ---------- */
const tlFilter = ref<TlFilter>('all')
const TLF = [
  { k: 'all' as const, l: 'All' },
  { k: 'progress' as const, l: 'Progress' },
  { k: 'tasks' as const, l: 'Tasks' },
  { k: 'notes' as const, l: 'Notes' },
  { k: 'github' as const, l: 'GitHub' },
]
const days = computed(() => (p.value ? buildTimeline(p.value, ws.tasks, ws.notes, pr.commitsOf(p.value), tlFilter.value) : []))
const KIND_C: Record<TlItem['kind'], string> = {
  update: '', start: 'var(--text2)', task_add: 'var(--accent)', task_done: 'var(--ok)', note_add: 'oklch(.7 .13 75)', note_edit: 'oklch(.7 .13 75)', link: 'var(--text2)', commit: 'var(--text2)',
}
function openItem(it: TlItem) {
  if (it.ref) act.openRef(it.ref)
  else if (it.url) window.open(it.url, '_blank', 'noopener,noreferrer')
}
// editing a progress update in place
const editing = ref<{ id: string; text: string; date: string } | null>(null)
function updMenu(e: MouseEvent, it: TlItem) {
  const u = p.value?.updates.find((x) => x.id === it.updId)
  if (!u) return
  ui.openMenu(e, [
    { icon: 'edit', label: 'Edit', run: () => (editing.value = { id: u.id, text: u.text, date: u.date }) },
    { icon: 'delete', label: 'Delete', danger: true, run: () => pr.removeUpdate(props.id, u.id) },
  ])
}
function saveEdit() {
  const e = editing.value
  if (!e) return
  if (e.text.trim()) pr.editUpdate(props.id, e.id, { text: e.text.trim(), date: e.date || TODAY })
  editing.value = null
}

/* ---------- tasks / notes ---------- */
const tasks = computed(() =>
  (p.value?.taskIds ?? [])
    .map((id) => ws.task(id))
    .filter((t) => !!t)
    .sort((a, b) => Number(a!.done) - Number(b!.done) || a!.scheduled.localeCompare(b!.scheduled)),
)
const notes = computed(() =>
  (p.value?.noteIds ?? [])
    .map((id) => ws.note(id))
    .filter((n) => !!n)
    .sort((a, b) => b!.updated.localeCompare(a!.updated)),
)
const missing = computed(() => ({
  tasks: (p.value?.taskIds.length ?? 0) - tasks.value.length,
  notes: (p.value?.noteIds.length ?? 0) - notes.value.length,
}))

/* ---------- links ---------- */
const linkIn = ref('')
const linkErr = ref('')
function addLink() {
  const err = pr.addLink(props.id, linkIn.value)
  linkErr.value = err
  if (!err) linkIn.value = ''
}
function repoMenu(e: MouseEvent) {
  const list = ws.repos.filter((r) => r.owner)
  if (!list.length) return ui.toast('No GitHub repositories from Aureon yet · paste a link instead', 'info')
  ui.openMenu(
    e,
    list.slice(0, 30).map((r) => {
      const full = `${r.owner}/${r.name}`
      const on = !!p.value?.links.some((l) => l.repo === full && l.kind === 'repo')
      return { icon: 'book', label: full, check: on, run: () => (on ? undefined : (linkErr.value = pr.addLink(props.id, full))) }
    }),
  )
}
const host = (u: string) => {
  try {
    return new URL(u).hostname.replace(/^www\./, '')
  } catch {
    return u
  }
}
</script>

<template>
  <GlassDialog v-swipe-tabs="'Project'" name="project" :label="p ? 'Project ' + p.title : 'Project'" size="L" tall :scroll="!!p" body-class="flex flex-col gap-4 px-4 pb-6 pt-3 [&>*]:flex-none">
    <template #header="{ close }">
      <div class="flex flex-none items-center gap-2 pb-2 pl-4 pr-3 pt-3">
        <span class="grid h-9 w-9 flex-none place-items-center rounded-xl" :style="{ background: bg, color: c }"><span class="ms text-[20px]">folder_special</span></span>
        <input
          v-if="p"
          :value="p.title"
          aria-label="Project name"
          v-writing="{ id: `project:${p.id}:title` }"
          class="min-w-0 flex-1 border-0 bg-transparent p-0 text-[1.15em] font-[680]"
          @input="setTitle"
          @blur="fixTitle"
        />
        <span v-else class="flex-1 text-text3">Project not found</span>
        <button v-if="p" class="pj-hbtn" :aria-label="'Status: ' + STATUS[p.status].l" data-tip="Status" :style="{ color: STATUS[p.status].c }" @click="statusMenu">
          <span class="ms text-[18px]">{{ STATUS[p.status].i }}</span><span class="max-sm:hidden">{{ STATUS[p.status].l }}</span>
        </button>
        <button v-if="p" aria-label="Project options" data-tip="Options" class="pj-icon" @click="moreMenu"><span class="ms text-[20px]">more_horiz</span></button>
        <button aria-label="Close" data-tip="Close" class="pj-icon !bg-fill" @click="close"><span class="ms text-[20px]">close</span></button>
      </div>
    </template>

    <template v-if="p">
      <textarea
        :value="p.desc"
        aria-label="Project description"
        v-writing="{ id: `project:${p.id}:desc` }"
        placeholder="What is this project about?"
        rows="2"
        class="-mt-1 w-full resize-none border-0 bg-transparent p-0 leading-normal text-text2"
        @input="ws.updProject(p.id, { desc: ($event.target as HTMLTextAreaElement).value })"
      />

      <!-- summary -->
      <div class="flex flex-col gap-2.5 rounded-r2 bg-fill px-3.5 py-3">
        <div class="flex items-center gap-2.5">
          <div class="pj-bar" role="progressbar" :aria-valuenow="tp.pct" aria-valuemin="0" aria-valuemax="100" aria-label="Tasks done">
            <span :style="{ transform: `scaleX(${tp.pct / 100})`, background: c }" />
          </div>
          <span class="flex-none text-[.8em] font-[600] tabular-nums">{{ tp.total ? `${tp.done}/${tp.total} tasks · ${tp.pct}%` : 'No tasks yet' }}</span>
        </div>
        <div class="flex items-end gap-[3px]" role="img" :aria-label="'Activity over the last 3 weeks'">
          <span
            v-for="d in strip"
            :key="d.date"
            class="pj-day"
            :data-tip="fmtDate(d.date) + (d.level === 2 ? ' · progress' : d.level === 1 ? ' · activity' : '')"
            :style="{ background: d.level === 2 ? c : d.level === 1 ? bg : 'var(--sep)', height: d.level === 2 ? '18px' : d.level === 1 ? '12px' : '6px' }"
          />
        </div>
        <div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[.76em] text-text3">
          <span>{{ since }}</span>
          <span>Last 3 weeks · <span :style="{ color: c }">■</span> progress <span :style="{ color: bg }">■</span> activity</span>
        </div>
      </div>

      <!-- write progress -->
      <div class="flex flex-col gap-2">
        <textarea
          v-model="upd"
          aria-label="Progress update"
          v-writing="{ id: `project:${p.id}:progress` }"
          placeholder="What moved forward?"
          rows="2"
          class="w-full resize-none rounded-r3 border border-sep bg-fill px-3 py-2.5 leading-normal"
          @keydown="onUpdKey"
        />
        <div class="flex flex-wrap items-center gap-2">
          <div class="flex rounded-[10px] bg-fill p-0.5">
            <button
              v-for="o in QUICK"
              :key="o.k"
              class="h-8 cursor-pointer rounded-lg border-0 px-3 text-[.82em] font-[550]"
              :style="{ background: updDate === o.k ? 'var(--glass-strong)' : 'transparent', boxShadow: updDate === o.k ? 'var(--sh-sm), var(--hl)' : 'none', color: updDate === o.k ? 'var(--text)' : 'var(--text2)' }"
              @click="updDate = o.k"
            >
              {{ o.l }}
            </button>
          </div>
          <input v-model="updDate" type="date" :max="TODAY" aria-label="Day of this progress" class="pj-field" />
          <span class="flex-1" />
          <button class="h-9 cursor-pointer rounded-[18px] border-0 bg-accent px-4 font-[650] text-on-accent disabled:opacity-45" :disabled="!upd.trim()" @click="post">Add progress</button>
        </div>
      </div>

      <SegPills v-model="pane" :options="PANES" label="Project" track-class="self-start max-w-full overflow-x-auto [scrollbar-width:none]" btn-class="flex-none px-3 text-[.84em]" />

      <!-- timeline -->
      <div v-if="pane === 'timeline'" class="flex flex-col">
        <div class="mb-1 flex max-w-full gap-1 overflow-x-auto [scrollbar-width:none]">
          <button
            v-for="f in TLF"
            :key="f.k"
            class="h-7 flex-none cursor-pointer rounded-[14px] border px-2.5 text-[.78em] font-[600]"
            :style="{ borderColor: tlFilter === f.k ? c : 'var(--sep)', background: tlFilter === f.k ? bg : 'transparent', color: tlFilter === f.k ? 'var(--text)' : 'var(--text2)' }"
            @click="tlFilter = f.k"
          >
            {{ f.l }}
          </button>
        </div>
        <div v-for="r in repoState" :key="r.r" class="text-[.74em] text-text3">
          <template v-if="r.s?.busy">Reading commits on {{ r.r }}…</template>
          <template v-else-if="r.s?.err">Couldn’t read commits on {{ r.r }} · {{ r.s.err }}</template>
        </div>
        <div v-if="!days.length" class="px-4 py-10 text-center text-[.9em] text-text3">Nothing here yet · add progress, tasks, notes or links</div>
        <div v-for="d in days" :key="d.date" class="flex flex-col">
          <div class="sticky top-0 z-[1] flex items-baseline gap-2 py-2 pl-1">
            <span class="font-[650]">{{ relDate(d.date) }}</span>
            <span v-if="relDate(d.date) !== fmtDate(d.date)" class="text-[.78em] text-text3">{{ fmtDate(d.date) }}</span>
            <span v-if="d.progress" class="pj-dot" :style="{ background: c }" aria-label="Progress this day" />
          </div>
          <div v-for="(it, i) in d.items" :key="it.key" class="relative flex min-w-0 gap-3 pb-2 pl-1">
            <span v-if="i < d.items.length - 1" class="absolute bottom-0 left-[20px] top-9 w-[1.5px] bg-sep" />
            <span
              class="relative grid h-8 w-8 flex-none place-items-center rounded-full"
              :style="it.kind === 'update' ? { background: c, color: 'var(--on-accent, #fff)' } : { background: 'var(--fill)', color: KIND_C[it.kind] }"
            >
              <span class="ms text-[17px]">{{ it.icon }}</span>
            </span>

            <!-- a progress update -->
            <div v-if="it.kind === 'update'" class="min-w-0 flex-1 rounded-r3 px-3 py-2" :style="{ background: bg }">
              <template v-if="editing && editing.id === it.updId">
                <textarea v-model="editing.text" v-writing="{ id: `project:${p.id}:progress:${editing.id}` }" aria-label="Edit progress" rows="3" class="w-full resize-none rounded-lg border border-sep bg-fill px-2.5 py-2 leading-normal" />
                <div class="mt-1.5 flex flex-wrap items-center gap-2">
                  <input v-model="editing.date" type="date" :max="TODAY" aria-label="Day of this progress" class="pj-field" />
                  <span class="flex-1" />
                  <button class="h-8 cursor-pointer rounded-2xl border-0 bg-fill px-3 text-[.84em]" @click="editing = null">Cancel</button>
                  <button class="h-8 cursor-pointer rounded-2xl border-0 bg-accent px-3 text-[.84em] font-[650] text-on-accent" @click="saveEdit">Save</button>
                </div>
              </template>
              <template v-else>
                <div class="flex items-start gap-2">
                  <p class="m-0 min-w-0 flex-1 whitespace-pre-wrap leading-normal [overflow-wrap:anywhere]">{{ it.text }}</p>
                  <button aria-label="Progress options" class="pj-mini" @click="updMenu($event, it)"><span class="ms text-[18px]">more_horiz</span></button>
                </div>
                <span v-if="it.time" class="text-[.74em] text-text3">{{ fmtTime(it.time) }}</span>
              </template>
            </div>

            <!-- everything else -->
            <button v-else class="pj-ev" :disabled="!it.ref && !it.url" @click="openItem(it)">
              <span class="flex min-w-0 items-center gap-1.5">
                <span class="flex-none text-[.78em] font-semibold text-text2">{{ it.verb }}</span>
                <span class="truncate text-[.92em]">{{ it.title }}</span>
                <span v-if="it.url" class="ms flex-none text-[14px] text-text3">open_in_new</span>
              </span>
              <span v-if="it.meta" class="truncate text-[.78em] text-text3">{{ it.meta }}</span>
            </button>
            <span v-if="it.kind !== 'update' && it.time" class="flex-none pt-1.5 text-[.74em] tabular-nums text-text3">{{ fmtTime(it.time) }}</span>
          </div>
        </div>
      </div>

      <!-- tasks -->
      <div v-else-if="pane === 'tasks'" class="flex flex-col gap-2">
        <div class="flex flex-wrap gap-2">
          <button class="pj-act" @click="ui.open('projPick', { id: p.id, k: 'task' })"><span class="ms text-[18px]">link</span>Add existing tasks</button>
          <button class="pj-act" @click="pr.newTask(p.id)"><span class="ms text-[18px]">add_task</span>New task</button>
        </div>
        <div v-if="!tasks.length" class="px-4 py-8 text-center text-[.9em] text-text3">No tasks in this project yet</div>
        <ul v-else class="pj-list">
          <li v-for="t in tasks" :key="t!.id" class="pj-row">
            <button
              class="pj-check"
              role="checkbox"
              :aria-checked="t!.done"
              :aria-label="(t!.done ? 'Reopen ' : 'Complete ') + t!.title"
              :style="{ borderColor: t!.done ? c : 'var(--text3)', background: t!.done ? c : 'transparent' }"
              @click="toggleTask(t!.id)"
            >
              <span v-if="t!.done" class="ms text-[14px] text-on-accent">check</span>
            </button>
            <button class="flex min-w-0 flex-1 cursor-pointer flex-col items-start border-0 bg-transparent p-0 text-left" @click="act.openTask(t!.id)">
              <span class="w-full truncate" :class="{ 'text-text3 line-through': t!.done }">{{ t!.title }}</span>
              <span class="text-[.76em] text-text3">{{ t!.done && t!.end ? 'Done ' + fmtStamp(t!.end) : relDate(t!.scheduled) }}<template v-if="t!.checklist?.length"> · {{ t!.checklist.filter((x) => x.d).length }}/{{ t!.checklist.length }}</template></span>
            </button>
            <button class="pj-mini" :aria-label="'Remove ' + t!.title + ' from the project'" data-tip="Remove from project" @click="pr.detach(p.id, 'task', t!.id)"><span class="ms text-[17px]">link_off</span></button>
          </li>
        </ul>
        <span v-if="missing.tasks > 0" class="text-[.76em] text-text3">{{ missing.tasks }} deleted task{{ missing.tasks === 1 ? '' : 's' }} not shown</span>
      </div>

      <!-- notes and Markdown files -->
      <div v-else-if="pane === 'notes'" class="flex flex-col gap-2">
        <div class="flex flex-wrap gap-2">
          <button class="pj-act" @click="ui.open('projPick', { id: p.id, k: 'note' })"><span class="ms text-[18px]">link</span>Add existing notes</button>
          <button class="pj-act" @click="pr.newNote(p.id)"><span class="ms text-[18px]">note_add</span>New note</button>
          <button class="pj-act" @click="pr.importMd(p.id)"><span class="ms text-[18px]">upload_file</span>Import .md files</button>
        </div>
        <div v-if="!notes.length" class="px-4 py-8 text-center text-[.9em] text-text3">No notes or Markdown files yet</div>
        <ul v-else class="pj-list">
          <li v-for="n in notes" :key="n!.id" class="pj-row">
            <span class="grid h-8 w-8 flex-none place-items-center rounded-lg bg-fill text-text2"><span class="ms text-[18px]">{{ (n!.kind ?? 'md') === 'md' ? 'markdown' : 'sticky_note_2' }}</span></span>
            <button class="flex min-w-0 flex-1 cursor-pointer flex-col items-start border-0 bg-transparent p-0 text-left" @click="act.openNote(n!.id)">
              <span class="w-full truncate">{{ n!.title || 'Untitled note' }}</span>
              <span class="text-[.76em] text-text3">{{ (n!.kind ?? 'md') === 'md' ? 'Markdown · ' : '' }}Edited {{ fmtStamp(n!.updated) }}</span>
            </button>
            <button class="pj-mini" :aria-label="'Remove ' + (n!.title || 'note') + ' from the project'" data-tip="Remove from project" @click="pr.detach(p.id, 'note', n!.id)"><span class="ms text-[17px]">link_off</span></button>
          </li>
        </ul>
        <span v-if="missing.notes > 0" class="text-[.76em] text-text3">{{ missing.notes }} deleted note{{ missing.notes === 1 ? '' : 's' }} not shown</span>
      </div>

      <!-- links -->
      <div v-else class="flex flex-col gap-2">
        <!-- novalidate: the app reads "github.com/owner/repo" and explains a bad link itself -->
        <form class="flex gap-2" novalidate @submit.prevent="addLink">
          <input
            v-model="linkIn"
            type="text"
            inputmode="url"
            enterkeyhint="go"
            aria-label="Link"
            placeholder="Paste a GitHub or web link"
            autocomplete="off"
            autocapitalize="off"
            spellcheck="false"
            class="pj-field min-w-0 flex-1"
            @input="linkErr = ''"
          />
          <button type="submit" class="h-9 flex-none cursor-pointer rounded-[18px] border-0 bg-accent px-4 font-[650] text-on-accent disabled:opacity-45" :disabled="!linkIn.trim()">Add</button>
        </form>
        <div class="flex flex-wrap items-center gap-2">
          <button class="pj-act" @click="repoMenu"><span class="ms text-[18px]">book</span>Pick a repository</button>
          <span v-if="linkErr" role="alert" class="text-[.8em] text-bad">{{ linkErr }}</span>
        </div>
        <div v-if="!p.links.length" class="px-4 py-8 text-center text-[.9em] text-text3">Add a repository, pull request, issue or any page</div>
        <ul v-else class="pj-list">
          <li v-for="l in p.links" :key="l.id" class="pj-row">
            <span class="grid h-8 w-8 flex-none place-items-center rounded-lg bg-fill text-text2"><span class="ms text-[18px]">{{ LINK_ICON[l.kind] }}</span></span>
            <a :href="l.url" target="_blank" rel="noopener noreferrer" class="flex min-w-0 flex-1 flex-col text-inherit no-underline">
              <span class="truncate">{{ l.title }}</span>
              <span class="truncate text-[.76em] text-text3">
                {{ l.kind === 'repo' ? 'Repository' : l.kind === 'pr' ? 'Pull request' : l.kind === 'issue' ? 'Issue' : l.kind === 'commit' ? 'Commit' : host(l.url) }}
                <template v-if="l.kind === 'repo' && pr.commits[l.repo!]?.list.length"> · {{ pr.commits[l.repo!].list.length }} recent commits on the timeline</template>
              </span>
            </a>
            <button class="pj-mini" :aria-label="'Remove link ' + l.title" data-tip="Remove" @click="pr.removeLink(p.id, l.id)"><span class="ms text-[17px]">close</span></button>
          </li>
        </ul>
      </div>
    </template>
    <div v-else class="px-6 py-16 text-center text-text3">This project was deleted.</div>
  </GlassDialog>
</template>

<style scoped>
.pj-icon {
  width: 34px;
  height: 34px;
  flex: none;
  display: grid;
  place-items: center;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--text2);
  cursor: pointer;
}
.pj-hbtn {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 4px;
  height: 32px;
  padding: 0 10px;
  border: 0;
  border-radius: 16px;
  background: var(--fill);
  font-size: 0.8em;
  font-weight: 650;
  cursor: pointer;
}
.pj-bar {
  flex: 1;
  height: 6px;
  border-radius: 3px;
  background: var(--sep);
  overflow: hidden;
}
.pj-bar > span {
  display: block;
  height: 100%;
  transform-origin: left;
  transition: transform 0.4s var(--ease-soft, ease);
}
.pj-day {
  flex: 1;
  max-width: 16px;
  border-radius: 3px;
  transition: height 0.3s var(--ease-soft, ease);
}
.pj-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  align-self: center;
}
.pj-field {
  height: 36px;
  padding: 0 10px;
  border-radius: var(--r3);
  border: 1px solid var(--sep);
  background: var(--fill);
}
.pj-act {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 34px;
  padding: 0 12px 0 10px;
  border: 0;
  border-radius: 17px;
  background: var(--fill);
  color: var(--text);
  font-size: 0.86em;
  font-weight: 550;
  cursor: pointer;
}
.pj-list {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
  border-radius: var(--r2);
  background: var(--fill);
  overflow: hidden;
}
.pj-row {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 52px;
  padding: 6px 8px 6px 12px;
  border-bottom: 1px solid var(--sep);
}
.pj-row:last-child {
  border-bottom: 0;
}
.pj-check {
  width: 20px;
  height: 20px;
  flex: none;
  display: grid;
  place-items: center;
  padding: 0;
  border: 1.5px solid;
  border-radius: 50%;
  cursor: pointer;
}
.pj-mini {
  width: 30px;
  height: 30px;
  flex: none;
  display: grid;
  place-items: center;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--text3);
  cursor: pointer;
}
.pj-ev {
  display: flex;
  min-width: 0;
  flex: 1;
  flex-direction: column;
  gap: 1px;
  padding: 5px 6px;
  margin: -1px 0 0 -6px;
  border: 0;
  border-radius: 10px;
  background: transparent;
  color: inherit;
  text-align: left;
  cursor: pointer;
}
.pj-ev:disabled {
  cursor: default;
}
@media (hover: hover) {
  .pj-ev:not(:disabled):hover,
  .pj-mini:hover {
    background: var(--hover);
  }
}
@media (pointer: coarse) {
  textarea,
  .pj-field {
    font-size: 16px;
  }
}
</style>
