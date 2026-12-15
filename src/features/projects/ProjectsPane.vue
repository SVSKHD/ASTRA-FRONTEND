<script setup lang="ts">
/**
 * Timeline → Projects: one card per project with its task progress, what's attached, and the
 * last 14 days of activity (dark dot = a progress update that day). Tap a card for its timeline.
 */
import { computed } from 'vue'
import ScrollArea from '@/components/ui/ScrollArea.vue'
import { useTheme } from '@/stores/theme'
import { useWorkspace } from '@/stores/workspace'
import { TODAY, fmtDate, relDate } from '@/lib/date'
import { tagColor, tagSoft } from '@/lib/util'
import { STATUS, useProjects } from './store'
import { activityStrip, buildTimeline, taskProgress } from './timeline'

const ws = useWorkspace()
const theme = useTheme()
const pr = useProjects()

const cards = computed(() => {
  const q = pr.q.trim().toLowerCase()
  return ws.projects
    .filter((p) => (pr.show === 'all' ? true : pr.show === 'done' ? p.status === 'done' : p.status !== 'done'))
    .filter((p) => !q || p.title.toLowerCase().includes(q) || p.desc.toLowerCase().includes(q))
    .map((p) => {
      const days = buildTimeline(p, ws.tasks, ws.notes, pr.commitsOf(p))
      const tp = taskProgress(p, ws.tasks)
      const notes = p.noteIds.map((id) => ws.note(id)).filter((n) => !!n)
      const md = notes.filter((n) => (n!.kind ?? 'md') === 'md').length
      const gh = p.links.filter((l) => l.kind !== 'link').length
      const lastUpd = p.updates.map((u) => u.date).sort().pop()
      return {
        p,
        c: tagColor(p.h, theme.dark),
        bg: tagSoft(p.h, theme.dark),
        st: STATUS[p.status],
        tp,
        notes: notes.length,
        md,
        links: p.links.length,
        gh,
        strip: activityStrip(days, TODAY, 14),
        last: lastUpd ? 'Progress · ' + relDate(lastUpd) : 'No progress yet',
        lastAt: days[0]?.date ?? p.created.slice(0, 10),
      }
    })
    .sort((a, b) => (a.p.status === 'done' ? 1 : 0) - (b.p.status === 'done' ? 1 : 0) || b.lastAt.localeCompare(a.lastAt))
})
</script>

<template>
  <div class="relative flex h-full flex-col">
    <ScrollArea content-class="outline-none px-3 pt-3 pb-10">
      <!-- nothing yet -->
      <div v-if="!ws.projects.length" class="mx-auto flex max-w-[420px] flex-col items-center gap-2.5 px-6 py-16 text-center">
        <span class="grid h-14 w-14 place-items-center rounded-2xl bg-accent-soft text-accent"><span class="ms text-[30px]">folder_special</span></span>
        <div class="text-[1.05em] font-[650]">Track a project over time</div>
        <p class="m-0 text-[.88em] leading-normal text-text2">
          A project keeps its tasks, notes, Markdown files and GitHub links together, with a timeline of the days you moved it forward.
        </p>
        <button class="mt-1 inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-[20px] border-0 bg-accent px-4 font-[650] text-on-accent" @click="pr.open(pr.create())">
          <span class="ms text-[19px]">create_new_folder</span>New project
        </button>
      </div>
      <div v-else-if="!cards.length" class="px-5 py-16 text-center text-text3">No projects match</div>

      <div v-else class="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
        <button v-for="x in cards" :key="x.p.id" class="pj-card" :aria-label="'Open project ' + x.p.title" @click="pr.open(x.p.id)">
          <div class="flex min-w-0 items-center gap-2.5">
            <span class="grid h-9 w-9 flex-none place-items-center rounded-xl" :style="{ background: x.bg, color: x.c }">
              <span class="ms text-[20px]">folder_special</span>
            </span>
            <div class="flex min-w-0 flex-1 flex-col">
              <span class="truncate font-[650]">{{ x.p.title }}</span>
              <span class="truncate text-[.8em] text-text3">{{ x.p.desc || 'Started ' + fmtDate(x.p.created.slice(0, 10)) }}</span>
            </div>
            <span class="pj-status" :style="{ color: x.st.c }"><span class="ms text-[15px]">{{ x.st.i }}</span>{{ x.st.l }}</span>
          </div>

          <div class="flex items-center gap-2.5">
            <div class="pj-bar" role="progressbar" :aria-valuenow="x.tp.pct" aria-valuemin="0" aria-valuemax="100" aria-label="Tasks done">
              <span :style="{ transform: `scaleX(${x.tp.pct / 100})`, background: x.c }" />
            </div>
            <span class="flex-none text-[.78em] tabular-nums text-text2">{{ x.tp.total ? `${x.tp.done}/${x.tp.total} tasks` : 'No tasks' }}</span>
          </div>

          <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-[.78em] text-text2">
            <span class="inline-flex items-center gap-1"><span class="ms text-[15px]">sticky_note_2</span>{{ x.notes }}<template v-if="x.md"> · {{ x.md }} MD</template></span>
            <span class="inline-flex items-center gap-1"><span class="ms text-[15px]">{{ x.gh ? 'code' : 'link' }}</span>{{ x.links }}</span>
            <span class="inline-flex items-center gap-1"><span class="ms text-[15px]">trending_up</span>{{ x.p.updates.length }}</span>
          </div>

          <div class="flex items-center gap-2.5">
            <div class="flex flex-1 gap-[3px]" aria-hidden="true">
              <span
                v-for="d in x.strip"
                :key="d.date"
                class="pj-day"
                :style="{ background: d.level === 2 ? x.c : d.level === 1 ? x.bg : 'var(--fill)', outline: d.date === TODAY ? '1px solid var(--sep)' : undefined }"
              />
            </div>
            <span class="flex-none text-[.74em] text-text3">{{ x.last }}</span>
          </div>
        </button>
      </div>
    </ScrollArea>
  </div>
</template>

<style scoped>
.pj-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
  padding: 12px 14px;
  border: 1px solid var(--sep);
  border-radius: var(--r2);
  background: var(--fill);
  color: inherit;
  text-align: left;
  cursor: pointer;
}
@media (hover: hover) {
  .pj-card:hover {
    background: var(--hover);
  }
}
.pj-status {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 3px;
  font-size: 0.76em;
  font-weight: 600;
}
.pj-bar {
  flex: 1;
  height: 5px;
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
  max-width: 14px;
  aspect-ratio: 1;
  border-radius: 3px;
}
</style>
