import { defineStore } from 'pinia'
import type { FitnessRecord } from '@/features/fitness/model'
import { ref } from 'vue'
import { seedWorkspace, type WorkspaceSeed } from '@/data/seed'
import { useMockAdapters } from '@/api/client'
import { nowStamp } from '@/lib/date'
import { tagColor, tagSoft, uid } from '@/lib/util'
import { useTheme } from './theme'
import type { Agent, CalEvent, EnvKey, LogEntry, LogType, Note, Project, Reminder, Repo, Tag, Task } from '@/types'

/**
 * Workspace data: tasks, notes, reminders, events, tags and the activity log,
 * plus the integration fixtures (agents, repos, keys) used by the mock adapters.
 *
 * Aureon has no workspace data API yet (Integration Report §5.1), so this store
 * is the WorkspaceAdapter: in-memory, seeded from the prototype. Feature
 * modules (src/features/*) hold the behaviour and call the generic updaters here.
 */
export const useWorkspace = defineStore('workspace', () => {
  // Prototype fixtures only in explicit mock mode; production starts empty and loads from Aureon.
  // The tag palette is the only default (colours, not records).
  const s: WorkspaceSeed = useMockAdapters()
    ? seedWorkspace()
    : { tasks: [], notes: [], reminders: [], events: [], tags: seedWorkspace().tags, log: [], agents: [], repos: [], keys: [] }
  const tasks = ref<Task[]>(s.tasks)
  const notes = ref<Note[]>(s.notes)
  const reminders = ref<Reminder[]>(s.reminders)
  const events = ref<CalEvent[]>(s.events)
  const tags = ref<Tag[]>(s.tags)
  const log = ref<LogEntry[]>(s.log)
  /** projects start empty in every mode (no fixtures) */
  const projects = ref<Project[]>([])
  const fitness = ref<FitnessRecord[]>([])
  const agents = ref<Agent[]>(s.agents)
  const repos = ref<Repo[]>(s.repos)
  const keys = ref<EnvKey[]>(s.keys)

  const theme = useTheme()

  function addLog(type: LogType, title: string, ref: LogEntry['ref'] = null, meta = '') {
    log.value = [{ id: uid('l'), type, at: nowStamp(), title, ref, meta }, ...log.value]
  }

  const tagHue = (g: string) => tags.value.find((x) => x.id === g)?.h ?? 240
  const tagCol = (g: string) => tagColor(tagHue(g), theme.dark)
  const tagBg = (g: string) => tagSoft(tagHue(g), theme.dark)
  function ensureTag(g: string) {
    if (tags.value.some((x) => x.id === g)) return
    tags.value = [...tags.value, { id: g, h: [200, 320, 110, 50, 0, 260][tags.value.length % 6] + 7 }]
  }

  const task = (id: string | null | undefined) => tasks.value.find((t) => t.id === id)
  const note = (id: string | null | undefined) => notes.value.find((n) => n.id === id)
  const reminder = (id: string | null | undefined) => reminders.value.find((r) => r.id === id)
  const event = (id: string | null | undefined) => events.value.find((e) => e.id === id)
  const noteTitle = (id: string) => note(id)?.title || 'Untitled note'

  function updTask(id: string, p: Partial<Task> | ((t: Task) => Partial<Task>)) {
    tasks.value = tasks.value.map((t) => (t.id === id ? { ...t, ...(typeof p === 'function' ? p(t) : p) } : t))
  }
  function updNote(id: string, p: Partial<Note> | ((n: Note) => Partial<Note>)) {
    notes.value = notes.value.map((n) => (n.id === id ? { ...n, ...(typeof p === 'function' ? p(n) : p) } : n))
  }
  function updRem(id: string, p: Partial<Reminder> | ((r: Reminder) => Partial<Reminder>)) {
    reminders.value = reminders.value.map((r) => (r.id === id ? { ...r, ...(typeof p === 'function' ? p(r) : p) } : r))
  }
  function updEvent(id: string, p: Partial<CalEvent>) {
    events.value = events.value.map((e) => (e.id === id ? { ...e, ...p } : e))
  }
  function updAgent(id: string, p: Partial<Agent>) {
    agents.value = agents.value.map((a) => (a.id === id ? { ...a, ...p } : a))
  }
  function updRepo(id: string, p: Partial<Repo>) {
    repos.value = repos.value.map((r) => (r.id === id ? { ...r, ...p } : r))
  }
  const project = (id: string | null | undefined) => projects.value.find((p) => p.id === id)
  function updProject(id: string, p: Partial<Project> | ((x: Project) => Partial<Project>)) {
    projects.value = projects.value.map((x) => (x.id === id ? { ...x, ...(typeof p === 'function' ? p(x) : p), updated: nowStamp() } : x))
  }
  function updKey(id: string, p: Partial<EnvKey>) {
    keys.value = keys.value.map((k) => (k.id === id ? { ...k, ...p } : k))
  }

  return {
    tasks, notes, reminders, events, tags, log, agents, repos, keys, projects, fitness,
    addLog, tagHue, tagCol, tagBg, ensureTag, task, note, reminder, event, noteTitle, project,
    updTask, updNote, updRem, updEvent, updAgent, updRepo, updKey, updProject,
  }
})
