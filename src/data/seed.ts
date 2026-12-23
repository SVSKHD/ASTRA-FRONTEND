/**
 * Typed access to the prototype fixture data. Only the mock adapters and the
 * initial store state read from here; nothing in the UI imports fixtures directly.
 */
import * as F from './fixtures'
import type {
  Agent, AureonApproval, CalEvent, EnvKey, Holiday, LogEntry, LogType, MailSuggestion, Note, Reminder, Repo, SessionInfo, Tag, Task,
} from '@/types'

export interface WorkspaceSeed {
  tasks: Task[]
  notes: Note[]
  reminders: Reminder[]
  events: CalEvent[]
  tags: Tag[]
  log: LogEntry[]
  agents: Agent[]
  repos: Repo[]
  keys: EnvKey[]
}

export const seedWorkspace = (): WorkspaceSeed => F.seed() as WorkspaceSeed
export const seedMailSuggestions = (): MailSuggestion[] => F.MSUG() as MailSuggestion[]
/** Follow-up email on the same thread that moves a deadline (supersedes an approved reminder). */
export const mailDeadlineChange = (approved: MailSuggestion, reminderId: string): MailSuggestion =>
  F.MSUG4(approved, reminderId) as MailSuggestion
export const makeReminder = F.mkRem as (id: string, title: string, o?: Omit<Partial<Reminder>, 'rec'> & { rec?: Partial<Reminder['rec']> }) => Reminder

export const HOLIDAYS = F.HOL as Holiday[]
export const HOLIDAY_ICON = F.HOLI as Record<Holiday['k'], string>
export const PERM_RANK = F.RANK as Record<Repo['perm'], number>
export const KEY_CATEGORIES = F.KCAT as unknown as Record<string, [label: string, icon: string]>
export const KEY_SOURCES = F.KSRC as Record<EnvKey['src'], [label: string, color: string]>

export interface SlashCommand {
  c: string
  i: string
  d: string
}
export const COMMANDS = F.CMDS as SlashCommand[]

export interface TimelineType {
  i: string
  c: 'projects' | 'tasks' | 'notes' | 'calendar' | 'reminders' | 'agents' | 'github' | 'ai' | 'keys' | 'places'
  v: string
}
export const TIMELINE_TYPES = F.TLT as Record<LogType, TimelineType>

export const seedSessions = (): SessionInfo[] => [
  { id: 's1', ua: 'Chrome on macOS', i: 'laptop_mac', ip: '100.84.12.7 · Tailscale', created: 'Today, 8:02am', exp: 'Expires in 11h', cur: true },
  { id: 's2', ua: 'Safari on iPhone', i: 'smartphone', ip: '49.37.180.22', created: 'Yesterday, 9:41pm', exp: 'Expires in 4h', cur: false },
  { id: 's3', ua: 'Firefox on Windows', i: 'desktop_windows', ip: '100.84.12.31 · Tailscale', created: 'Mon, 10:15am', exp: 'Expires in 2h', cur: false },
]

export const seedApprovals = (): AureonApproval[] => [
  { id: 'ap1', kind: 'github.pr.merge', target: 'dev-sample/astra-workspace #142', summary: 'Merge “Glass tokens cleanup” into main', risk: 'high', reauth: 'password', at: 'Today, 9:12am', status: 'pending' },
  { id: 'ap2', kind: 'settings.secret.rotate', target: 'OPENROUTER_API_KEY · production', summary: 'Rotate the OpenRouter key', risk: 'medium', reauth: 'session_stamp', at: 'Yesterday, 6:40pm', status: 'pending' },
]
