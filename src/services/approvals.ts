import { aureon, must, mockDelay, useMockAdapters, type Schemas } from '@/api/client'
import type { AureonApproval } from '@/types'

/**
 * Aureon approval engine (/api/v1/approvals). Decisions are admin-only and need
 * either the password or this session's fresh re-auth stamp
 * (POST /api/v1/approvals/reauth, which also unlocks settings reveal/edit).
 */
/**
 * What happened when an approval was decided. Aureon answers 200 even when the action itself
 * failed afterwards (GitHub refused it): `failed` then carries its reason. Never report a
 * `failed` outcome as done.
 */
export interface ApprovalOutcome {
  /**
   * executed: done · pending: needs more approvals · failed / invalidated: not done ·
   * unconfirmed: Aureon answered with a status that doesn't say the action ran (for example
   * `approved` without an execution result); never shown as done, re-read from Aureon instead.
   */
  status: 'executed' | 'pending' | 'failed' | 'invalidated' | 'unconfirmed'
  /** why it wasn't done, readable */
  reason: string
}
/** Where a request stands now (GET /api/v1/approvals/{id}). */
export interface ApprovalState {
  status: 'pending' | 'approved' | 'executed' | 'failed' | 'denied' | 'expired' | 'invalidated' | 'unknown'
  reason: string
  expiresAt: string
}

export interface ApprovalsService {
  inbox(): Promise<AureonApproval[]>
  /** password: re-verify now; otherwise use this session's re-auth stamp */
  approve(id: string, auth: { password?: string }): Promise<ApprovalOutcome>
  /** one request's current status (engine approvals only) */
  get(id: string): Promise<ApprovalState>
  deny(id: string, reason?: string): Promise<void>
  reauth(password: string): Promise<{ expiresAt: string }>
}

type InboxItem = Schemas['InboxItem']
const RISKS = ['low', 'medium', 'high'] as const
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' })

export function toUiApproval(x: InboxItem): AureonApproval {
  const risk = (RISKS as readonly string[]).includes(x.risk_level) ? (x.risk_level as AureonApproval['risk']) : x.risk_level === 'critical' ? 'high' : 'medium'
  const reauth = x.reauth === 'password' ? 'password' : x.reauth === 'none' || !x.reauth ? null : 'session_stamp'
  const status = x.status === 'approved' || x.status === 'executed' ? 'approved' : x.status === 'denied' || x.status === 'rejected' ? 'denied' : 'pending'
  return { id: x.id, kind: x.kind, target: x.target, summary: x.summary || x.kind, risk, reauth, at: when(x.created_at), status }
}

type AiApproval = Schemas['app__api__v1__ai__ApprovalOut']
type EngineApproval = Schemas['app__schemas__approvals__ApprovalOut']

const unconfirmed = (status: string): ApprovalOutcome => ({
  status: 'unconfirmed',
  reason: `Aureon recorded the approval but reports it as “${status || 'unknown'}”, not done. Check its status again before relying on it.`,
})
/** The engine's answer to POST …/approve, exactly as reported (only `executed` is done). */
export function engineOutcome(out: Pick<EngineApproval, 'status' | 'result' | 'received_approvals' | 'required_approvals'>): ApprovalOutcome {
  if (out.status === 'executed') return { status: 'executed', reason: '' }
  if (out.status === 'failed') return { status: 'failed', reason: resultReason(out.result) }
  if (out.status === 'pending') return { status: 'pending', reason: `${out.received_approvals} of ${out.required_approvals} approvals so far` }
  if (out.status === 'invalidated') return { status: 'invalidated', reason: 'It changed since the request was made, so Aureon did nothing. Ask again.' }
  return unconfirmed(out.status)
}
/** A Claude tool-call approval after the decision (app/ai/approvals.py: executed | failed | …). */
export function aiOutcome(x: Pick<AiApproval, 'status' | 'error'>): ApprovalOutcome {
  if (x.status === 'executed') return { status: 'executed', reason: '' }
  if (x.status === 'failed') return { status: 'failed', reason: x.error || 'Aureon recorded a failure without a reason.' }
  return unconfirmed(x.status)
}
/** Claude tool-call approvals share the inbox; their ids are prefixed so decisions route back. */
const AI = 'ai:'
export function toUiAiApproval(x: AiApproval): AureonApproval {
  return {
    id: AI + x.id,
    kind: 'ai.' + x.action,
    target: x.agent,
    summary: x.summary || x.action,
    // a write Claude asked to make: always re-verified with the password
    risk: 'high',
    reauth: 'password',
    at: when(x.created_at),
    status: x.status === 'pending' ? 'pending' : x.status === 'rejected' || x.status === 'expired' ? 'denied' : 'approved',
  }
}

const live: ApprovalsService = {
  async inbox() {
    const [engine, ai] = await Promise.all([
      aureon.GET('/api/v1/approvals/inbox').then(must),
      // admin-only; a non-admin simply has none
      aureon.GET('/api/ai/approvals', { params: { query: { status: 'pending', limit: 50 } } }).then((r) => (r.response.ok ? (r.data ?? []) : [])),
    ])
    return [...engine.items.map(toUiApproval), ...ai.map(toUiAiApproval)]
  },
  async approve(id, auth) {
    if (id.startsWith(AI)) {
      return aiOutcome(must(await aureon.POST('/api/ai/approvals/{approval_id}', { params: { path: { approval_id: id.slice(AI.length) } }, body: { action: 'approve', password: auth.password ?? null } })))
    }
    const r = await aureon.POST('/api/v1/approvals/{approval_id}/approve', {
      params: { path: { approval_id: id } },
      body: auth.password ? { password: auth.password, use_reauth: false } : { password: null, use_reauth: true },
    })
    // the target changed since the request (e.g. new commits on the branch): nothing was done
    if (r.response.status === 409 && errCode(r.error) === 'approval_invalidated')
      return { status: 'invalidated', reason: 'It changed since the request was made, so Aureon did nothing. Ask again.' }
    return engineOutcome(must(r))
  },
  async get(id) {
    const x = must(await aureon.GET('/api/v1/approvals/{approval_id}', { params: { path: { approval_id: id } } }))
    const known = ['pending', 'approved', 'executed', 'failed', 'denied', 'expired', 'invalidated'] as const
    const status = (known as readonly string[]).includes(x.status) ? (x.status as ApprovalState['status']) : x.status === 'rejected' ? 'denied' : 'unknown'
    return { status, reason: status === 'failed' ? resultReason(x.result) : '', expiresAt: x.expires_at }
  },
  async deny(id, reason) {
    if (id.startsWith(AI)) {
      must(await aureon.POST('/api/ai/approvals/{approval_id}', { params: { path: { approval_id: id.slice(AI.length) } }, body: { action: 'reject', password: null } }))
      return
    }
    must(await aureon.POST('/api/v1/approvals/{approval_id}/deny', { params: { path: { approval_id: id } }, body: { reason: reason ?? null } }))
  },
  reauth: async (password) => ({ expiresAt: must(await aureon.POST('/api/v1/approvals/reauth', { body: { password } })).expires_at }),
}

const mock: ApprovalsService = {
  inbox: async () => [],
  approve: async () => {
    await mockDelay(600)
    return { status: 'executed', reason: '' }
  },
  get: async () => ({ status: 'pending', reason: '', expiresAt: new Date(Date.now() + 864e5).toISOString() }),
  deny: async () => void (await mockDelay(300)),
  reauth: async (password) => {
    await mockDelay(600)
    if (password.length < 4) throw new Error('reauth_failed')
    return { expiresAt: new Date(Date.now() + 5 * 6e4).toISOString() }
  },
}
export const approvalsService: ApprovalsService = useMockAdapters() ? mock : live

const errCode = (e: unknown): string => {
  const d = (e as { detail?: unknown } | undefined)?.detail
  if (d && typeof d === 'object' && typeof (d as { code?: unknown }).code === 'string') return (d as { code: string }).code
  return typeof (e as { code?: unknown } | undefined)?.code === 'string' ? (e as { code: string }).code : ''
}
/** Aureon's recorded reason for a failed action, in words (the raw text is already redacted). */
export function resultReason(result: unknown): string {
  const r = (result ?? {}) as { error?: unknown; code?: unknown; http_status?: unknown }
  const st = typeof r.http_status === 'number' ? r.http_status : 0
  const raw = typeof r.error === 'string' ? r.error.replace(/^[a-z_]+:\s*/, '') : ''
  if (st === 403) return 'GitHub refused: the GitHub App Aureon uses has no permission for this (it needs Contents: write).' + (raw ? ` (${raw})` : '')
  if (st === 404 || st === 422) return 'GitHub says it no longer exists or can’t be changed.' + (raw ? ` (${raw})` : '')
  return raw || 'Aureon recorded a failure without a reason.'
}

/** Readable text for Aureon's refusal codes (from ASTRA dev01). */
export const REFUSALS: Record<string, string> = {
  reauth_failed: 'That password was not accepted.',
  too_many_reauth_failures: 'Too many wrong passwords. Wait 15 minutes and try again.',
  rate_limited: 'Too many changes in a short time. Try again in a few minutes.',
  not_pending: 'This request was already decided.',
  approval_not_pending: 'This request was already decided.',
  approval_already_used: 'This request was already decided.',
  approval_expired: 'This request expired. Ask again.',
  self_approval_not_allowed: 'Another admin has to approve this one.',
  already_approved_by_you: 'You approved it already; another admin has to add the next approval.',
  reauth_required: 'Confirm your password first · the re-auth window has expired.',
  settings_key_missing: 'The server has no SETTINGS_MASTER_KEY, so nothing can be stored yet.',
  settings_key_invalid: 'The server’s SETTINGS_MASTER_KEY is not valid.',
  bootstrap_key: 'That key can only be set in the server’s .env.',
  not_in_db: 'It already comes from .env.',
  unknown_key: 'Aureon has no setting with that name. It only saves the keys in its own list; a new key name has to be added on the server first.',
  managed_key: 'Aureon sets this key through its own flow (for example Log in to Dhan), not by hand.',
}
export const refusal = (e: unknown, fallback: string) => {
  const x = e as { code?: string; message?: string }
  if (x?.code && REFUSALS[x.code]) return REFUSALS[x.code]
  // Aureon saves only the settings it knows (GET /api/v1/settings lists them)
  if (x?.message && /not (an )?editable/i.test(x.message))
    return 'Aureon has no setting with that name. It only saves the keys in its own list; a new key name has to be added on the server first.'
  return x?.message || fallback
}
