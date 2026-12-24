import { ApiError, aureon, must, useMockAdapters } from '@/api/client'
import type {
  BuilderCapabilitySearch,
  BuilderPluginProposal,
  BuilderProposal,
  BuilderProposalCreateIn,
  BuilderProposalRevisionIn,
  BuilderRequirement,
  BuilderRequirementIn,
  BuilderRequirementsPage,
  BuilderRequirementsQuery,
  BuilderStatus,
  BuilderSubmit,
  BuilderUsage,
} from './builder.types'

export type * from './builder.types'

/**
 * Aureon Agent Builder (/api/v1/builder, Phase 4). Every row is the caller's own: another
 * account's id answers 404 (admins included). `BUILDER_ENABLED=false` answers 503
 * `builder_disabled` on every route but /status. Errors are `{detail: {code, message, ...}}`.
 *
 * Reads are plain GETs. Every write is a POST that carries CSRF (added by the shared client's
 * middleware) and an Idempotency-Key. One user action = one key, as in workflows.ts and
 * runtime.ts: `prepare*` mints the key when the person acts, and re-sending that same action (a
 * timeout, a 5xx) reuses it, so Aureon creates at most one row. A replay answers 200 with
 * `created: false`: a success (`replayed: true`), not a second action.
 *
 * AI designs, Python executes, humans control: only `prepareProposal(…, {mode: 'ai'})` and
 * `prepareGenerate` may lead to a model call, and only when the requirement allowed AI and
 * every gate passes; Aureon decides and records refusals. Generated code is data: Astra shows it
 * read-only and never executes it. Approvals are decided in the existing approvals inbox.
 *
 * Mock mode answers clearly labelled mock data from builder.mock.ts (loaded on demand, never in
 * a production build's path) so the workspace can be developed and screenshotted without Aureon.
 */

export interface Sent<T> {
  data: T
  /** Aureon had already done this exact request (same key): nothing was done again */
  replayed: boolean
}

export interface Prepared<T> {
  /** the Idempotency-Key for this user action; reused by every send() */
  readonly idempotencyKey: string
  send(): Promise<Sent<T>>
}

export interface BuilderService {
  /** true when this is the mock adapter (development only); the UI labels everything as mock */
  readonly mock: boolean
  /** GET /status: flags, AI gate, budget, sandbox (answers even when the builder is off) */
  status(signal?: AbortSignal): Promise<BuilderStatus | null>
  /** GET /capabilities?q=: deterministic discovery, nothing saved, no model call */
  capabilities(q: string, signal?: AbortSignal): Promise<BuilderCapabilitySearch | null>
  /** GET /requirements (limit ≤ 200) */
  requirements(query?: BuilderRequirementsQuery, signal?: AbortSignal): Promise<BuilderRequirementsPage | null>
  /** GET /requirements/{id} */
  requirement(id: string, signal?: AbortSignal): Promise<BuilderRequirement | null>
  /** GET /proposals/{id} */
  proposal(id: string, signal?: AbortSignal): Promise<BuilderProposal | null>
  /** GET /plugin-proposals/{id} */
  pluginProposal(id: string, signal?: AbortSignal): Promise<BuilderPluginProposal | null>
  /** GET /usage: creation cost (builder AI calls) vs execution cost (runs of builder workflows) */
  usage(signal?: AbortSignal): Promise<BuilderUsage | null>
  /** POST /requirements {text, params, ai_mode} */
  prepareRequirement(body: BuilderRequirementIn): Prepared<BuilderRequirement>
  /** POST /requirements/{id}/proposals {mode, workflow_id?, workflow_version?, params} */
  prepareProposal(requirementId: string, body: BuilderProposalCreateIn): Prepared<BuilderProposal>
  /** POST /proposals/{id}/revisions {definition} | {patch, note} */
  prepareRevision(proposalId: string, body: BuilderProposalRevisionIn): Prepared<BuilderProposal>
  /** POST /proposals/{id}/submit: files a builder.workflow approval */
  prepareSubmit(proposalId: string): Prepared<BuilderSubmit>
  /** POST /requirements/{id}/gaps/{gap_key}/spec {overrides} */
  prepareSpec(requirementId: string, gapKey: string, overrides?: Record<string, unknown>): Prepared<BuilderPluginProposal>
  /** POST /plugin-proposals/{id}/generate (AI, when allowed) → static validation */
  prepareGenerate(pluginProposalId: string): Prepared<BuilderPluginProposal>
  /** POST /plugin-proposals/{id}/register (admin only): import as an untrusted registry draft */
  prepareRegister(pluginProposalId: string): Prepared<BuilderPluginProposal>
}

/** A fresh Idempotency-Key (Aureon accepts 8–128 chars). Never derived from data or reused across actions. */
export const newBuilderKey = (): string => `astra-bld-${crypto.randomUUID()}`

const MAX_REQUIREMENTS = 200
const clamp = (n: number | undefined, max: number) => (n == null ? n : Math.max(1, Math.min(max, Math.floor(n))))

/** What Aureon's refusal codes mean to the person who pressed the button. */
const ERROR_TEXT: Record<string, string> = {
  builder_disabled: 'The Agent Builder is switched off on this Aureon server.',
  ai_refused: 'AI was not used for this step.',
  design_failed: 'The AI design did not produce a workflow that compiles. Nothing was saved as valid.',
  admin_required: 'Only an admin can do this.',
  idempotency_key_reused: 'Aureon has already seen this action key on a different request. Start the action again.',
  idempotency_key_in_use: 'Aureon is still handling this exact request. Try again in a moment.',
  proposal_not_editable: 'This revision is final (submitted, published, rejected or superseded), so it can’t be edited.',
  reuse_needs_no_approval: 'A reused workflow version is already approved: run it, no approval needed.',
  no_reusable_workflow: 'No approved workflow matches this requirement to reuse.',
  workflow_version_missing: 'That workflow version no longer exists in Aureon.',
  not_generatable: 'This plugin proposal is past the generation stage.',
  invalid_edit: 'Aureon refused the edit as malformed.',
  spec_field_not_editable: 'Only the description, acceptance criteria and examples of a specification can be edited.',
  spec_invalid: 'The edited specification is invalid.',
  requirement_empty: 'Describe what the agent should do.',
  params_too_large: 'The parameters are too large.',
  proposal_blocked: 'This proposal uses a capability that isn’t active yet, so it can’t be submitted.',
  proposal_not_submittable: 'Only a valid proposal can be submitted for approval.',
  newer_revision_pending: 'A newer revision is already waiting for approval.',
  not_static_passed: 'Only a package that passed static validation can be registered.',
  not_found: 'Not found. It may belong to another account or have been removed.',
}

/**
 * Plain-language text for a builder refusal code, or null for a code this build doesn't know.
 * Aureon's own message is kept next to it where it carries the reason (an AI refusal names the
 * gate that blocked it).
 */
export const builderErrorText = (code: string | undefined): string | null => (code ? ERROR_TEXT[code] ?? null : null)
const KEEP_MESSAGE = new Set(['ai_refused', 'design_failed', 'invalid_edit', 'spec_invalid', 'admin_required'])

type Answer<T> = { data?: T; error?: unknown; response: Response }

async function sent<T>(call: () => Promise<Answer<T>>): Promise<Sent<T>> {
  const r = await call()
  try {
    const data = must(r)
    const created = (data as { created?: unknown } | null)?.created
    return { data, replayed: created === false || r.response.headers.get('Idempotent-Replayed') === 'true' }
  } catch (e) {
    if (!(e instanceof ApiError)) throw e
    const text = builderErrorText(e.code)
    if (!text) throw e
    const message = KEEP_MESSAGE.has(e.code ?? '') && e.message && e.message !== text ? `${text} Aureon: ${e.message}` : text
    throw new ApiError(e.status, message, e.code, e.retryAfter)
  }
}

export const preparedWith = <T>(call: (key: string) => Promise<Answer<T>>): Prepared<T> => {
  const idempotencyKey = newBuilderKey()
  return { idempotencyKey, send: () => sent(() => call(idempotencyKey)) }
}

/** Reads keep the status and code; a known code gets the plain text. */
async function read<T>(call: () => Promise<Answer<T>>): Promise<T> {
  try {
    return must(await call())
  } catch (e) {
    const text = e instanceof ApiError ? builderErrorText(e.code) : null
    if (!text || !(e instanceof ApiError)) throw e
    throw new ApiError(e.status, text, e.code, e.retryAfter)
  }
}

const key = (k: string) => ({ 'Idempotency-Key': k })

const live: BuilderService = {
  mock: false,
  status: (signal) => read(() => aureon.GET('/api/v1/builder/status', { signal })),
  capabilities: (q, signal) => read(() => aureon.GET('/api/v1/builder/capabilities', { params: { query: { q } }, signal })),
  requirements: (query, signal) =>
    read(() => aureon.GET('/api/v1/builder/requirements', { params: { query: query && { ...query, limit: clamp(query.limit, MAX_REQUIREMENTS) } }, signal })),
  requirement: (id, signal) => read(() => aureon.GET('/api/v1/builder/requirements/{requirement_id}', { params: { path: { requirement_id: id } }, signal })),
  proposal: (id, signal) => read(() => aureon.GET('/api/v1/builder/proposals/{proposal_id}', { params: { path: { proposal_id: id } }, signal })),
  pluginProposal: (id, signal) =>
    read(() => aureon.GET('/api/v1/builder/plugin-proposals/{plugin_proposal_id}', { params: { path: { plugin_proposal_id: id } }, signal })),
  usage: (signal) => read(() => aureon.GET('/api/v1/builder/usage', { signal })),
  prepareRequirement: (body) => preparedWith((k) => aureon.POST('/api/v1/builder/requirements', { params: { header: key(k) }, body })),
  prepareProposal: (requirementId, body) =>
    preparedWith((k) =>
      aureon.POST('/api/v1/builder/requirements/{requirement_id}/proposals', { params: { path: { requirement_id: requirementId }, header: key(k) }, body }),
    ),
  prepareRevision: (proposalId, body) =>
    preparedWith((k) => aureon.POST('/api/v1/builder/proposals/{proposal_id}/revisions', { params: { path: { proposal_id: proposalId }, header: key(k) }, body })),
  prepareSubmit: (proposalId) =>
    preparedWith((k) => aureon.POST('/api/v1/builder/proposals/{proposal_id}/submit', { params: { path: { proposal_id: proposalId }, header: key(k) } })),
  prepareSpec: (requirementId, gapKey, overrides = {}) =>
    preparedWith((k) =>
      aureon.POST('/api/v1/builder/requirements/{requirement_id}/gaps/{gap_key}/spec', {
        params: { path: { requirement_id: requirementId, gap_key: gapKey }, header: key(k) },
        body: { overrides },
      }),
    ),
  prepareGenerate: (id) =>
    preparedWith((k) =>
      aureon.POST('/api/v1/builder/plugin-proposals/{plugin_proposal_id}/generate', { params: { path: { plugin_proposal_id: id }, header: key(k) } }),
    ),
  prepareRegister: (id) =>
    preparedWith((k) =>
      aureon.POST('/api/v1/builder/plugin-proposals/{plugin_proposal_id}/register', { params: { path: { plugin_proposal_id: id }, header: key(k) } }),
    ),
}

// --- mock (development only) ------------------------------------------------------------------

type MockModule = typeof import('./builder.mock')
let mockModule: Promise<MockModule> | null = null
const m = () => (mockModule ??= import('./builder.mock'))
const mockPrepared = <T>(run: (mod: MockModule) => Promise<T>): Prepared<T> => ({
  idempotencyKey: newBuilderKey(),
  send: async () => ({ data: await run(await m()), replayed: false }),
})

const mock: BuilderService = {
  mock: true,
  status: async () => (await m()).mockStatus(),
  capabilities: async (q) => (await m()).mockCapabilities(q),
  requirements: async (q) => (await m()).mockRequirements(q),
  requirement: async (id) => (await m()).mockRequirement(id),
  proposal: async (id) => (await m()).mockProposal(id),
  pluginProposal: async (id) => (await m()).mockPluginProposal(id),
  usage: async () => (await m()).mockUsage(),
  prepareRequirement: (body) => mockPrepared((x) => x.mockCreateRequirement(body)),
  prepareProposal: (rid, body) => mockPrepared((x) => x.mockCreateProposal(rid, body)),
  prepareRevision: (pid, body) => mockPrepared((x) => x.mockRevise(pid, body)),
  prepareSubmit: (pid) => mockPrepared((x) => x.mockSubmit(pid)),
  prepareSpec: (rid, gap, overrides) => mockPrepared((x) => x.mockSpec(rid, gap, overrides ?? {})),
  prepareGenerate: (id) => mockPrepared((x) => x.mockGenerate(id)),
  prepareRegister: (id) => mockPrepared((x) => x.mockRegister(id)),
}

export const builderService: BuilderService = useMockAdapters() ? mock : live
