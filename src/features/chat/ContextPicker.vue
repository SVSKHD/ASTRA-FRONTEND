<script setup lang="ts">
/**
 * Choose what Claude may see: projects, tasks and notes from the workspace. Only what's ticked is
 * sent (with the next message, shown as chips), nothing else leaves the browser.
 */
import { computed, ref } from 'vue'
import { useWorkspace } from '@/stores/workspace'
import { NT } from '@/features/notes/markdown'
import { useChat, type ContextItem } from './store'

const emit = defineEmits<{ close: [] }>()
const ws = useWorkspace()
const chat = useChat()
const q = ref('')
const tab = ref<'task' | 'note' | 'project'>('task')
const picked = ref(new Set(chat.context.map((c) => c.key)))

function body(kind: ContextItem['kind'], id: string): string {
  if (kind === 'task') {
    const t = ws.task(id)
    if (!t) return ''
    const lines = [t.desc, t.scheduled ? `Scheduled: ${t.scheduled}${t.time ? ' ' + t.time : ''}` : '', t.done ? 'Status: done' : 'Status: open', t.tags.length ? 'Tags: ' + t.tags.join(', ') : '']
    if (Array.isArray(t.checklist) && t.checklist.length) lines.push('Checklist:\n' + (t.checklist as { t: string; d: boolean }[]).map((c) => `- [${c.d ? 'x' : ' '}] ${c.t}`).join('\n'))
    return lines.filter(Boolean).join('\n')
  }
  if (kind === 'note') {
    const n = ws.notes.find((x) => x.id === id)
    return n ? NT(n).slice(0, 6000) : ''
  }
  const p = ws.project(id)
  if (!p) return ''
  const tasks = p.taskIds.map((x) => ws.task(x)).filter(Boolean).map((t) => `- ${t!.done ? '[done] ' : ''}${t!.title}`)
  const notes = p.noteIds.map((x) => ws.notes.find((n) => n.id === x)?.title).filter(Boolean).map((t) => `- ${t}`)
  return [p.desc, tasks.length ? 'Tasks:\n' + tasks.join('\n') : '', notes.length ? 'Notes:\n' + notes.join('\n') : ''].filter(Boolean).join('\n')
}
const rows = computed(() => {
  const s = q.value.trim().toLowerCase()
  const src =
    tab.value === 'task'
      ? ws.tasks.map((t) => ({ id: t.id, label: t.title, sub: t.done ? 'Done' : t.scheduled }))
      : tab.value === 'note'
        ? ws.notes.filter((n) => !n.archived).map((n) => ({ id: n.id, label: n.title || 'Untitled note', sub: NT(n).slice(0, 60) }))
        : ws.projects.map((p) => ({ id: p.id, label: p.title, sub: `${p.taskIds.length} tasks · ${p.noteIds.length} notes` }))
  return src.filter((r) => !s || r.label.toLowerCase().includes(s)).slice(0, 200)
})
const key = (kind: string, id: string) => kind + ':' + id
function toggle(id: string) {
  const k = key(tab.value, id)
  const n = new Set(picked.value)
  if (n.has(k)) n.delete(k)
  else n.add(k)
  picked.value = n
}
function done() {
  const items: ContextItem[] = []
  for (const k of picked.value) {
    const [kind, id] = k.split(':') as [ContextItem['kind'], string]
    const label = kind === 'task' ? ws.task(id)?.title : kind === 'note' ? ws.notes.find((n) => n.id === id)?.title || 'Untitled note' : ws.project(id)?.title
    if (label) items.push({ key: k, kind, id, label, body: body(kind, id) })
  }
  chat.context = items
  emit('close')
}
</script>

<template>
  <div class="scrim" @click.self="emit('close')">
    <section class="cpk glass-strong" role="dialog" aria-label="Share context" @keydown.esc="emit('close')">
      <header class="flex items-center gap-2">
        <span class="flex-1 font-[650]">Share with the AI</span>
        <button class="x" aria-label="Close" @click="emit('close')"><span class="ms text-[19px]">close</span></button>
      </header>
      <p class="m-0 text-[.8em] leading-snug text-text3">Only what you tick is sent, with your next message.</p>
      <div class="flex gap-1" role="tablist">
        <button v-for="t in (['task', 'note', 'project'] as const)" :key="t" role="tab" :aria-selected="tab === t" class="tb" :class="{ on: tab === t }" @click="tab = t">{{ t === 'task' ? 'Tasks' : t === 'note' ? 'Notes' : 'Projects' }}</button>
      </div>
      <input v-model="q" type="search" aria-label="Find" placeholder="Find" autocomplete="off" data-1p-ignore data-form-type="other" class="h-9 rounded-xl border-0 bg-fill px-3 text-[.9em] outline-none" />
      <ul class="m-0 flex min-h-0 flex-1 list-none flex-col overflow-y-auto p-0">
        <li v-for="r in rows" :key="r.id">
          <label class="pr">
            <input type="checkbox" :checked="picked.has(key(tab, r.id))" @change="toggle(r.id)" />
            <span class="flex min-w-0 flex-1 flex-col">
              <span class="truncate">{{ r.label }}</span>
              <span v-if="r.sub" class="truncate text-[.8em] text-text3">{{ r.sub }}</span>
            </span>
          </label>
        </li>
        <li v-if="!rows.length" class="py-6 text-center text-[.84em] text-text3">Nothing here</li>
      </ul>
      <footer class="flex items-center gap-2">
        <span class="flex-1 text-[.8em] text-text3">{{ picked.size }} selected</span>
        <button class="btn" @click="emit('close')">Cancel</button>
        <button class="btn strong" @click="done">Share</button>
      </footer>
    </section>
  </div>
</template>

<style scoped>
.scrim {
  position: absolute;
  inset: 0;
  z-index: 30;
  display: grid;
  place-items: center;
  padding: 16px;
  background: color-mix(in oklch, var(--bg) 40%, transparent);
}
.cpk {
  display: flex;
  width: min(440px, 100%);
  height: min(560px, 100%);
  flex-direction: column;
  gap: 10px;
  padding: 14px;
  border-radius: var(--r1);
  box-shadow: var(--edge), var(--shadow);
  background: var(--spec), linear-gradient(var(--glass-strong), var(--glass-strong)), var(--bg);
}
.tb {
  height: 32px;
  padding: 0 12px;
  border: 0;
  border-radius: 16px;
  background: var(--fill);
  color: var(--text2);
  font-size: 0.84em;
  font-weight: 600;
  cursor: pointer;
}
.tb.on {
  background: var(--accent-soft);
  color: var(--accent);
}
.pr {
  display: flex;
  min-height: 44px;
  align-items: center;
  gap: 10px;
  padding: 4px 6px;
  border-bottom: 1px solid var(--sep);
  font-size: 0.9em;
  cursor: pointer;
}
.pr input {
  width: 18px;
  height: 18px;
  accent-color: var(--accent);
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
  height: 36px;
  padding: 0 16px;
  border: 0;
  border-radius: 18px;
  background: var(--fill);
  color: var(--text);
  font-weight: 600;
  cursor: pointer;
}
.btn.strong {
  background: var(--accent);
  color: var(--on-accent);
}
</style>
