/**
 * Gmail Intelligence behaviour (MockGmailAdapter until Aureon has a Gmail agent).
 * Nothing changes until the user approves; approving creates the task or reminder
 * through the workspace store and logs it. Email text is data only.
 */
import { useActions } from '@/features/actions'
import { mailDeadlineChange, makeReminder } from '@/data/seed'
import { fmtDate, fmtTime, nowStamp, relDate, TODAY } from '@/lib/date'
import { uid } from '@/lib/util'
import { gmailService, type MailDecision } from '@/services/gmail'
import { useMail } from '@/stores/mail'
import { useUi } from '@/stores/ui'
import { useWorkspace } from '@/stores/workspace'
import type { MailSuggestion, Note, Reminder, Task } from '@/types'

/** Tell the (mock) Gmail adapter about a decision. Fire-and-forget: the UI is already updated. */
function decide(id: string, action: MailDecision, o?: Parameters<typeof gmailService.decide>[2]) {
  gmailService.decide(id, action, o).catch(() => {})
}

export function mailSet(p: Partial<ReturnType<typeof useMail>['mail']>) {
  Object.assign(useMail().mail, p)
}

export function mailUpdate(id: string, p: Partial<MailSuggestion>) {
  useMail().update(id, p)
}

export function mailReject(id: string) {
  mailUpdate(id, { status: 'rejected' })
  decide(id, 'reject')
}
export function mailLater(id: string) {
  mailUpdate(id, { status: 'later' })
  decide(id, 'later')
}

/** Approve a suggestion: create the task/reminder, or apply a deadline change to the existing reminder. */
export function mailApprove(id: string, quiet = false) {
  const m = useMail()
  const ws = useWorkspace()
  const ui = useUi()
  const x = m.suggestions.find((s) => s.id === id)
  if (!x || (x.status !== 'pending' && x.status !== 'later')) return
  const src = 'From Gmail · ' + x.subj
  decide(id, 'approve')
  if (x.act === 'update' && x.upd) {
    const u = x.upd
    ws.updRem(u.id, (r) => {
      const prev = ((r as Reminder & { prev?: unknown[] }).prev || []) as unknown[]
      return { date: u.to, prev: [...prev, { date: r.date, at: nowStamp(), why: x.subj }] } as Partial<Reminder>
    })
    ws.addLog('rem_rec', x.title, { k: 'rem', id: u.id }, 'Due ' + fmtDate(u.from) + ' → ' + fmtDate(u.to) + ' · from email, you approved · previous date kept')
    mailUpdate(id, { status: 'approved', res: 'Reminder moved to ' + fmtDate(u.to) + ' · previous date kept' })
    if (!quiet) ui.toast('Reminder updated · previous date kept', 'edit_calendar')
    return
  }
  if (x.act === 'task') {
    const tid = uid('t')
    const t: Task = {
      id: tid, title: x.title, desc: x.desc, tags: x.tags, created: nowStamp(), start: x.date + 'T09:00', scheduled: x.date, time: x.time, dur: 60,
      done: false, end: null, history: [], rollovers: [], noteIds: [], remId: null, keep: null,
      src: { k: 'gmail', thread: x.thread, acct: x.acct, subj: x.subj },
    }
    ws.tasks = [...ws.tasks, t]
    ws.addLog('task_created', x.title, { k: 'task', id: tid }, src + ' · you approved')
    mailUpdate(id, { status: 'approved', rec: { k: 'task', id: tid }, res: 'Task added to ' + relDate(x.date) })
  } else {
    const rid = uid('r')
    const r = makeReminder(rid, x.title, { date: x.date, time: x.time || '09:00', desc: x.desc, created: nowStamp(), src: { k: 'gmail', thread: x.thread } } as Partial<Reminder>)
    ws.reminders = [...ws.reminders, r]
    ws.addLog('rem_created', x.title, { k: 'rem', id: rid }, src + ' · you approved')
    mailUpdate(id, { status: 'approved', rec: { k: 'rem', id: rid }, res: 'Reminder set for ' + relDate(x.date) + ', ' + fmtTime(x.time || '09:00') })
    // The supplier writes again on the same thread and moves the deadline: Bubbles
    // proposes updating the reminder just created rather than adding a second one.
    if (id === 'm1')
      setTimeout(() => {
        if (!m.suggestions.some((s) => s.id === 'm4')) m.suggestions = [mailDeadlineChange(x, rid), ...m.suggestions]
      }, 6000)
  }
  if (!quiet) ui.toast(x.act === 'task' ? 'Task created from email' : 'Reminder created from email', 'mark_email_read')
}

export function mailEditStart(x: MailSuggestion) {
  useMail().editing = { ...x, time: x.time || '' }
}
export function mailEditSave() {
  const m = useMail()
  const e = m.editing
  if (!e || !e.title.trim()) return
  mailUpdate(e.id, { title: e.title.trim(), date: e.date || TODAY, time: e.time || null, edited: true })
  m.editing = null
  setTimeout(() => mailApprove(e.id), 0)
}

export function mailMenu(ev: MouseEvent, id: string) {
  const ui = useUi()
  ui.openMenu(ev, [
    { icon: 'link', label: 'Link to an existing task', run: () => mailUpdate(id, { linking: 'link' }) },
    { icon: 'merge', label: 'Merge into an existing task', run: () => mailUpdate(id, { linking: 'merge' }) },
    { icon: 'schedule', label: 'Review later', run: () => mailLater(id) },
    { icon: 'visibility_off', label: 'Ignore this thread', run: () => (mailUpdate(id, { status: 'ignored' }), decide(id, 'ignore')) },
    { sep: true },
    { icon: 'open_in_new', label: 'Open original email', run: () => ui.toast('Opens the thread in Gmail · fictional in this prototype', 'open_in_new') },
  ])
}

export function mailLink(id: string, tid: string, mode: 'link' | 'merge') {
  const m = useMail()
  const ws = useWorkspace()
  const ui = useUi()
  const x = m.suggestions.find((s) => s.id === id)
  const t = ws.task(tid)
  if (!x || !t) return
  decide(id, mode, { target_id: tid })
  if (mode === 'merge') {
    ws.updTask(tid, { desc: (t.desc ? t.desc + '\n\n' : '') + 'From email (' + x.from + ', “' + x.subj + '”): ' + x.ex, src: { k: 'gmail', thread: x.thread } })
    ws.addLog('ai_accept', t.title, { k: 'task', id: tid }, 'Email details appended · you approved · original text kept')
    mailUpdate(id, { status: 'merged', linking: null, res: 'Merged into “' + t.title + '”' })
    ui.toast('Merged into the task · your text kept', 'merge')
  } else {
    ws.updTask(tid, { src: { k: 'gmail', thread: x.thread } })
    ws.addLog('ai_accept', t.title, { k: 'task', id: tid }, 'Linked to email thread ' + x.thread)
    mailUpdate(id, { status: 'linked', linking: null, res: 'Linked to “' + t.title + '”' })
    ui.toast('Thread linked · future changes update this task', 'link')
  }
}

/** Save the email's summary and action items as a Markdown note, then open it. */
export function mailNote(id: string) {
  const m = useMail()
  const ws = useWorkspace()
  const x = m.suggestions.find((s) => s.id === id)
  if (!x) return
  const md =
    '# ' + x.subj + '\n\n_From ' + x.from + ' · ' + x.acct + ' · thread ' + x.thread + '_\n\n## Summary\n' + x.why +
    '\n\n## Action items\n' + x.desc.split('\n').map((l) => l.replace(/^- /, '- [ ] ')).join('\n') + '\n\n## Source\n> ' + x.ex + '\n'
  mailUpdate(id, { noted: true })
  useUi().close('mail')
  const nid = uid('n')
  const now = nowStamp()
  const n: Note = { id: nid, kind: 'md', md, versions: [], consolidated: null, title: x.title, body: '', check: [], tags: [], pinned: false, files: [], created: now, updated: now }
  ws.notes = [n, ...ws.notes]
  ws.addLog('note_created', n.title || 'Untitled note', { k: 'note', id: nid })
  useActions().openNote(nid)
}

export function mailSync() {
  const m = useMail()
  const ui = useUi()
  if (m.mail.paused) {
    ui.toast('Sync is paused for this account', 'pause_circle')
    return
  }
  if (m.mail.syncing) return
  mailSet({ syncing: true })
  setTimeout(() => {
    mailSet({ syncing: false, last: Date.now() })
    ui.toast('Gmail checked · nothing new to act on', 'mark_email_read')
  }, 1500)
}
