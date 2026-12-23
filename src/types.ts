/** Domain model for the workspace. Mirrors the Workspace v4 prototype's data. */

export type ISODate = string // 'YYYY-MM-DD'
export type HM = string // 'HH:MM'
export type Stamp = string // 'YYYY-MM-DDTHH:MM'

export interface Tag {
  id: string
  /** hue 0..360 */
  h: number
}

export interface TaskHistory {
  type: 'done' | 'reopened' | 'moved' | 'rolled' | string
  at: Stamp
  dur?: number
  from?: ISODate
  to?: ISODate
}
export interface Rollover {
  from: ISODate
  to: ISODate
  at: Stamp
}
/** One checklist item on a task */
export interface TaskCheck {
  id: string
  t: string
  d: boolean
}

export interface Task {
  id: string
  title: string
  desc: string
  tags: string[]
  /** day the task is planned for */
  scheduled: ISODate
  time: HM | null
  /** planned minutes */
  dur: number
  created: Stamp
  start: Stamp
  done: boolean
  end: Stamp | null
  history: TaskHistory[]
  rollovers: Rollover[]
  noteIds: string[]
  remId: string | null
  /** kept on a date despite carry-over */
  keep: ISODate | null
  /** Bubbles suggestions state (typo fixes etc.) */
  ai?: unknown
  /** steps for this task, ticked off one by one */
  checklist?: TaskCheck[]
  [k: string]: unknown
}

export interface NoteCheck {
  t: string
  d: boolean
}
export interface NoteFile {
  name: string
  size: string
  i: string
}
export interface NoteVersion {
  at: Stamp
  v: string
}
export interface Note {
  id: string
  /** 'md' notes store Markdown in `md`; rich notes store HTML in `body` */
  kind?: 'md' | 'rich'
  title: string
  body: string
  md?: string
  check: NoteCheck[]
  tags: string[]
  pinned: boolean
  files: NoteFile[]
  created: Stamp
  updated: Stamp
  versions?: NoteVersion[]
  /** archived: out of the notes list, in the Archived view (kept, synced) */
  archived?: boolean
  [k: string]: unknown
}

export type RecFreq = 'none' | 'hourly' | 'daily' | 'weekdays' | 'weekly' | 'monthly' | 'yearly' | 'custom'
export interface Recurrence {
  freq: RecFreq
  interval: number
  /** weekdays 0=Sun..6=Sat for weekly */
  days: number[]
  monthDay: number | null
  unit: 'day' | 'week' | 'month'
  end: { type: 'never' | 'on' | 'after'; date: ISODate | ''; count: number }
}
export type LinkKind = 'task' | 'note' | 'event'
export interface ItemLink {
  k: LinkKind
  id: string
}
export interface Reminder {
  id: string
  title: string
  desc: string
  /** first occurrence */
  date: ISODate
  time: HM
  priority: 'low' | 'medium' | 'high'
  notify: string[]
  paused: boolean
  done: boolean
  doneAt: Stamp | null
  /** completed occurrences of recurring reminders */
  doneOcc: ISODate[]
  /** skipped (deleted) occurrences */
  skip: ISODate[]
  /** per-occurrence overrides (snooze, edit-this-one) */
  over: Record<ISODate, { time?: HM; title?: string; date?: ISODate }>
  link: ItemLink | null
  created: Stamp
  rec: Recurrence
}

export interface CalEvent {
  id: string
  title: string
  date: ISODate
  start: HM | null
  end: HM | null
  /** hue */
  h: number
  allDay: boolean
  src: 'google' | 'local'
  [k: string]: unknown
}

export interface Holiday {
  d: ISODate
  t: string
  k: 'gov' | 'hindu' | 'pournami' | 'sankata'
}

/** A link on a project: a GitHub repo / pull request / issue / commit, or any web page */
export interface ProjectLink {
  id: string
  url: string
  title: string
  kind: 'repo' | 'pr' | 'issue' | 'commit' | 'github' | 'link'
  /** "owner/name" for GitHub links */
  repo?: string
  at: Stamp
}
/** A progress update written on a project, for the day it happened */
export interface ProjectUpdate {
  id: string
  /** the day the progress belongs to */
  date: ISODate
  text: string
  /** when it was written */
  at: Stamp
}
export type ProjectStatus = 'active' | 'paused' | 'done'
/** A project: its tasks, notes (Markdown files included), links and a dated progress log */
export interface Project {
  id: string
  title: string
  desc: string
  /** colour hue */
  h: number
  status: ProjectStatus
  created: Stamp
  updated: Stamp
  taskIds: string[]
  noteIds: string[]
  links: ProjectLink[]
  updates: ProjectUpdate[]
  [k: string]: unknown
}

export type LogType =
  | 'project_created' | 'project_update'
  | 'task_created' | 'task_started' | 'task_done' | 'task_reopened' | 'task_rolled' | 'task_moved'
  | 'note_created' | 'note_edited' | 'note_linked' | 'note_unlinked' | 'event'
  | 'rem_created' | 'rem_done' | 'rem_snoozed' | 'rem_rec'
  | 'agent_run' | 'agent_fail' | 'gh_push' | 'gh_pr' | 'gh_ci'
  | 'ai_accept' | 'ai_merge' | 'voice' | 'key_change'
  | 'place_saved' | 'place_visited' | 'trip_created' | 'trip_updated' | 'trip_completed' | 'trip_place_added'
export interface LogEntry {
  id: string
  type: LogType
  at: Stamp
  title: string
  ref: { k: string; id: string } | null
  meta: string
}

export type AgentStatus = 'running' | 'idle' | 'scheduled' | 'failed' | 'paused' | 'stopped' | 'disconnected'
export interface Agent {
  id: string
  name: string
  icon: string
  status: AgentStatus
  type?: string
  desc: string
  progress: number
  startedAt: number | null
  last: string
  next: string
  err: string | null
  schedule: string
  cmd: string
  [k: string]: unknown
}

export type RepoPerm = 'read' | 'write' | 'admin'
export interface Repo {
  id: string
  name: string
  owner?: string
  vis: 'private' | 'public'
  branch: string
  /** minutes since last update (for sorting) */
  mins: number
  upd: string
  status: 'passing' | 'failing' | 'running' | 'none'
  perm: RepoPerm
  archived: boolean
  desc: string
  lang: string
  [k: string]: unknown
}

export interface EnvKey {
  id: string
  key: string
  cat: string
  env: 'production' | 'staging' | 'development'
  proj: string
  kind: 'secret' | 'text' | 'url' | string
  mask: string
  /** where the value comes from: saved in Aureon, .env, default, or not set */
  src: 'db' | 'env' | 'default' | 'unset'
  upd: string
  test: 'ok' | 'fail' | null | string
  rot: boolean
  exp: string
  desc: string
  /** Aureon: changing it needs the password or a fresh re-auth stamp */
  reauth?: boolean
  /** Aureon: set by its own flow (e.g. Log in to Dhan), never by hand */
  managed?: boolean
}

export interface MailSuggestion {
  id: string
  kind: string
  i: string
  act: 'reminder' | 'task' | 'update'
  title: string
  desc: string
  tags: string[]
  date: ISODate
  time: HM | null
  prio: 'High' | 'Medium' | 'Low'
  acct: string
  from: string
  addr: string
  subj: string
  thread: string
  ex: string
  why: string
  conf: 'High' | 'Medium' | 'Low'
  dd: { ok: boolean; t: string }
  at: string
  status: 'pending' | 'approved' | 'rejected' | 'later' | 'linked' | 'merged' | 'noted' | string
  note?: boolean
  upd?: { k: 'rem' | 'task'; id: string; from: ISODate; to: ISODate }
  res?: unknown
  rec?: unknown
  [k: string]: unknown
}

export interface AureonApproval {
  id: string
  kind: string
  target: string
  summary: string
  risk: 'low' | 'medium' | 'high'
  reauth: 'password' | 'session_stamp' | null
  at: string
  status: 'pending' | 'approved' | 'denied'
}

export interface SessionInfo {
  id: string
  ua: string
  i: string
  ip: string
  created: string
  exp: string
  cur: boolean
}

export interface UserInfo {
  /** Aureon user id (dev01 keyed its workspace document by it) */
  id?: string
  email: string
  role: 'admin' | 'user'
  last: string
}
