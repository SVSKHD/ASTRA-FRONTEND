/**
 * Pure display rules for the Agent Builder workspace. Every value shown comes from an Aureon
 * response; a missing or null measurement reads "unknown" (never 0, never a placeholder).
 */
import { computeLevels, GAP_X, GAP_Y, NODE_H, NODE_W, PAD } from '@/features/runtime/dag'
import { fmtInt, fmtMs, fmtTime, textOr, UNKNOWN } from '@/features/runtime/format'
import type {
  AiBlock,
  AiReason,
  BuilderAiUsageSummary,
  BuilderGraphNode,
  BuilderProposal,
  CheckStatus,
  Outcome,
  PluginStage,
  ProposalStatus,
  Resolution,
} from '@/services/builder.types'

export { fmtInt, fmtMs, fmtTime, textOr, UNKNOWN }

/** Decimal text from Aureon ("0.0214") → "$0.0214"; null → unknown. Never parsed into 0. */
export function fmtUsd(s: string | null | undefined): string {
  if (s == null || s === '') return UNKNOWN
  const n = Number(s)
  if (!Number.isFinite(n)) return UNKNOWN
  return `$${n < 1 && n > 0 ? n.toFixed(4) : n.toFixed(2)}`
}

/** Cost of a usage summary: known, partly known ("unknown, N calls without a cost") or unknown. */
export function usageCost(u: Pick<BuilderAiUsageSummary, 'cost_usd' | 'unknown_cost_calls'>): string {
  if (u.cost_usd != null) return fmtUsd(u.cost_usd)
  return u.unknown_cost_calls > 0 ? `${UNKNOWN} (${u.unknown_cost_calls} call${u.unknown_cost_calls === 1 ? '' : 's'} without a recorded cost)` : UNKNOWN
}

export const tokensText = (input: number | null | undefined, output: number | null | undefined) =>
  input == null && output == null ? UNKNOWN : `${fmtInt(input)} in · ${fmtInt(output)} out`

// --- vocabularies -----------------------------------------------------------------------------

interface Meta {
  l: string
  i: string
  c: string
}
const fallback = (s: string): Meta => ({ l: s.replaceAll('_', ' '), i: 'radio_button_unchecked', c: 'var(--text3)' })

const OUTCOME: Record<Outcome, Meta & { hint: string }> = {
  reuse_workflow: { l: 'Reuse a workflow', i: 'recycling', c: 'var(--ok)', hint: 'An approved workflow fits and every input is known.' },
  needs_parameters: { l: 'Needs parameters', i: 'tune', c: 'var(--warn)', hint: 'A workflow fits, but required inputs are missing.' },
  compose: { l: 'Compose plugins', i: 'account_tree', c: 'var(--ok)', hint: 'Active plugins cover every need: a deterministic proposal is possible.' },
  ambiguous: { l: 'Ambiguous', i: 'help', c: 'var(--warn)', hint: 'Several readings tie: choose one, or allow AI.' },
  needs_ai_design: { l: 'Needs AI design', i: 'auto_awesome', c: 'var(--accent)', hint: 'A novel structure: an AI-designed proposal is needed.' },
  capability_gap: { l: 'Capability gap', i: 'extension_off', c: 'var(--bad)', hint: 'At least one need has no active plugin.' },
}
export const outcomeMeta = (o: string) => OUTCOME[o as Outcome] ?? { ...fallback(o), hint: '' }

const AI_REASON: Record<AiReason, string> = {
  no_known_pattern: 'nothing in the vocabulary matched',
  ambiguous_requirement: 'the requirement is ambiguous',
  novel_composition: 'no deterministic recipe wires the needs',
  missing_capability: 'a plugin must be generated',
}
export const aiReasonText = (r: string) => AI_REASON[r as AiReason] ?? r.replaceAll('_', ' ')

const AI_BLOCK: Record<AiBlock, string> = {
  request_ai_off: 'AI is off for this request',
  builder_ai_disabled: 'builder AI is disabled on this server',
  ai_paused: 'AI is paused',
  ai_not_configured: 'no AI provider is configured',
  budget_exhausted: 'the builder AI budget is used up',
  daily_limit: 'the daily limit of builder AI calls is reached',
}
export const aiBlockText = (b: string | null | undefined) => (b ? AI_BLOCK[b as AiBlock] ?? b.replaceAll('_', ' ') : null)

/**
 * The AI decision in one plain line, e.g. "AI needed: no — reuse mock.products_compare" or
 * "AI needed: yes (a plugin must be generated) — blocked: AI is off for this request".
 */
export function aiDecisionLine(res: Pick<Resolution, 'ai' | 'outcome' | 'workflows'>): string {
  const ai = res.ai
  if (!ai.needed) {
    const top = res.workflows?.[0]
    if ((res.outcome === 'reuse_workflow' || res.outcome === 'needs_parameters') && top) return `AI needed: no — reuse ${top.workflow_id}`
    if (res.outcome === 'compose') return 'AI needed: no — compose active plugins deterministically'
    return 'AI needed: no'
  }
  const why = (ai.reasons ?? []).map(aiReasonText).join(', ')
  const head = `AI needed: yes${why ? ` (${why})` : ''}`
  if (ai.allowed) return `${head} — allowed`
  return `${head} — blocked: ${aiBlockText(ai.blocked_by) ?? 'not allowed'}`
}

const PROPOSAL: Record<ProposalStatus, Meta> = {
  invalid: { l: 'Invalid', i: 'error', c: 'var(--bad)' },
  valid: { l: 'Valid', i: 'check_circle', c: 'var(--ok)' },
  blocked: { l: 'Blocked', i: 'block', c: 'var(--warn)' },
  submitted: { l: 'Approval pending', i: 'pending', c: 'var(--accent)' },
  published: { l: 'Published', i: 'verified', c: 'var(--ok)' },
  rejected: { l: 'Rejected', i: 'cancel', c: 'var(--bad)' },
  invalidated: { l: 'Approval invalidated', i: 'gpp_bad', c: 'var(--bad)' },
  superseded: { l: 'Superseded', i: 'history', c: 'var(--text3)' },
}
export const proposalMeta = (s: string) => PROPOSAL[s as ProposalStatus] ?? fallback(s)

const STAGE: Record<PluginStage, string> = {
  spec_ready: 'Specification ready',
  generation_failed: 'Generation failed',
  generated: 'Generated',
  static_failed: 'Static validation failed',
  static_passed: 'Static validation passed',
  draft_registered: 'Registered as draft',
  sandbox_validation_pending: 'Sandbox validation pending (blocked)',
  sandbox_validation_passed: 'Sandbox validation passed',
  approval_pending: 'Approval pending',
  approved: 'Approved',
  active: 'Active',
  rejected: 'Rejected',
  superseded: 'Superseded',
  disabled: 'Disabled',
  deprecated: 'Deprecated',
  revoked: 'Revoked',
}
export const stageText = (s: string) => STAGE[s as PluginStage] ?? s.replaceAll('_', ' ')
const BAD_STAGE = new Set(['generation_failed', 'static_failed', 'rejected', 'revoked', 'disabled'])
export const stageColor = (s: string) => (BAD_STAGE.has(s) ? 'var(--bad)' : s === 'active' || s === 'static_passed' ? 'var(--ok)' : 'var(--text2)')

const CHECK: Record<CheckStatus, Meta> = {
  pass: { l: 'Pass', i: 'check_circle', c: 'var(--ok)' },
  fail: { l: 'Fail', i: 'cancel', c: 'var(--bad)' },
  blocked: { l: 'Blocked', i: 'block', c: 'var(--warn)' },
}
export const checkMeta = (s: string) => CHECK[s as CheckStatus] ?? fallback(s)

/** Aureon's approval request status (audit.approval_requests) in words. */
export function approvalText(s: string | null | undefined): string {
  if (!s) return 'No approval requested'
  const t: Record<string, string> = {
    pending: 'Approval pending',
    approved: 'Approved',
    executed: 'Approved and published',
    denied: 'Denied',
    rejected: 'Rejected',
    expired: 'Expired',
    invalidated: 'Invalidated (content or pins changed)',
    failed: 'Approved, but publishing failed',
    withdrawn: 'Withdrawn',
  }
  return t[s] ?? s.replaceAll('_', ' ')
}

// --- parameters -------------------------------------------------------------------------------

export interface ParamRow {
  key: string
  value: string
}

/** A typed value: JSON when it parses (42, true, [1,2], {"a":1}, "text"), otherwise the text itself. */
export function parseParamValue(s: string): unknown {
  const t = s.trim()
  if (t === '') return ''
  try {
    return JSON.parse(t)
  } catch {
    return s
  }
}
export const showParamValue = (v: unknown) => (typeof v === 'string' ? v : JSON.stringify(v))

export function rowsToParams(rows: ParamRow[]): { params: Record<string, unknown>; problems: string[] } {
  const params: Record<string, unknown> = {}
  const problems: string[] = []
  for (const r of rows) {
    const k = r.key.trim()
    if (!k && !r.value.trim()) continue
    if (!k) {
      problems.push('A parameter has a value but no name.')
      continue
    }
    if (k in params) problems.push(`“${k}” is given twice; the last value is used.`)
    params[k] = parseParamValue(r.value)
  }
  return { params, problems }
}
export const paramsToRows = (p: Record<string, unknown> | null | undefined): ParamRow[] => Object.entries(p ?? {}).map(([key, v]) => ({ key, value: showParamValue(v) }))

// --- proposal graph ---------------------------------------------------------------------------

export interface ProposalDagNode {
  node: BuilderGraphNode
  level: number
  x: number
  y: number
}
export interface ProposalDagLayout {
  levels: string[][]
  nodes: ProposalDagNode[]
  edges: { from: string; to: string; d: string }[]
  width: number
  height: number
  cyclic: boolean
  source: 'plan' | 'edges'
}

/**
 * Layout of a proposal's graph with the runtime DAG's rules and sizes: the compiled plan's
 * `levels` when they name every node exactly once, otherwise longest-path levels from
 * `depends_on` and `edges` (runtime/dag.ts › computeLevels). An edge to an unknown key is dropped.
 */
export function layoutProposal(nodes: BuilderGraphNode[], edges: { [k: string]: string }[], planned?: string[][] | null): ProposalDagLayout {
  const keys = nodes.map((n) => n.key)
  const known = new Set(keys)
  const deps = new Map<string, Set<string>>(keys.map((k) => [k, new Set<string>()]))
  for (const n of nodes) for (const d of n.depends_on) if (known.has(d) && d !== n.key) deps.get(n.key)!.add(d)
  for (const e of edges) if (known.has(e.from) && known.has(e.to) && e.from !== e.to) deps.get(e.to)!.add(e.from)

  let fromPlan: string[][] | null = null
  if (planned?.length) {
    const seen = new Set<string>()
    const out = planned.map((l) => l.filter((k) => known.has(k)))
    let ok = true
    for (const l of out) for (const k of l) {
      if (seen.has(k)) ok = false
      seen.add(k)
    }
    if (ok && seen.size === known.size) fromPlan = out.filter((l) => l.length)
  }
  const { levels, cyclic } = fromPlan ? { levels: fromPlan, cyclic: false } : computeLevels(keys, deps)

  const byKey = new Map(nodes.map((n) => [n.key, n]))
  const widest = Math.max(0, ...levels.map((l) => l.length))
  const rowW = (n: number) => n * NODE_W + Math.max(0, n - 1) * GAP_X
  const width = PAD * 2 + rowW(widest)
  const placed: ProposalDagNode[] = []
  levels.forEach((l, level) => {
    const off = PAD + (rowW(widest) - rowW(l.length)) / 2
    l.forEach((k, col) => placed.push({ node: byKey.get(k)!, level, x: off + col * (NODE_W + GAP_X), y: PAD + level * (NODE_H + GAP_Y) }))
  })
  const height = levels.length ? PAD * 2 + levels.length * NODE_H + (levels.length - 1) * GAP_Y : 0
  const pos = new Map(placed.map((n) => [n.node.key, n]))
  const out: ProposalDagLayout['edges'] = []
  for (const [to, fs] of deps)
    for (const from of fs) {
      const a = pos.get(from)!
      const b = pos.get(to)!
      const x1 = a.x + NODE_W / 2
      const y1 = a.y + NODE_H
      const x2 = b.x + NODE_W / 2
      const y2 = b.y
      const my = (y1 + y2) / 2
      out.push({ from, to, d: `M${x1} ${y1} C${x1} ${my} ${x2} ${my} ${x2} ${y2}` })
    }
  out.sort((p, q) => (p.from + '>' + p.to).localeCompare(q.from + '>' + q.to))
  return { levels, nodes: placed, edges: out, width, height, cyclic, source: fromPlan ? 'plan' : 'edges' }
}

// --- definition steps -------------------------------------------------------------------------

export interface DefinitionStep {
  key: string
  raw: Record<string, unknown>
  config: Record<string, unknown>
}
/** The steps of a v1/v2 definition as Aureon stored it (display only; Aureon validates edits). */
export function definitionSteps(def: Record<string, unknown> | null | undefined): DefinitionStep[] {
  const steps = def?.steps
  if (!Array.isArray(steps)) return []
  return steps.flatMap((s, i) => {
    if (!s || typeof s !== 'object') return []
    const raw = s as Record<string, unknown>
    const cfg = raw.config
    return [{ key: String(raw.key ?? i), raw, config: cfg && typeof cfg === 'object' && !Array.isArray(cfg) ? (cfg as Record<string, unknown>) : {} }]
  })
}

/**
 * The patch for a step's edited config (composer.apply_edit): one `set` per changed or added key,
 * `remove` for a key that was taken out. Empty when nothing changed.
 */
export function configPatch(step: string, before: Record<string, unknown>, after: Record<string, unknown>) {
  const set: ({ step: string; path: string; value: unknown } | { step: string; path: string; remove: true })[] = []
  for (const [k, v] of Object.entries(after)) if (!(k in before) || JSON.stringify(before[k]) !== JSON.stringify(v)) set.push({ step, path: `config.${k}`, value: v })
  for (const k of Object.keys(before)) if (!(k in after)) set.push({ step, path: `config.${k}`, remove: true })
  return set
}

// --- execution --------------------------------------------------------------------------------

/** What can be run for a proposal: its published version, or the approved version it reuses. */
export function runTarget(p: Pick<BuilderProposal, 'status' | 'published_workflow_id' | 'published_version' | 'reused_workflow_id' | 'reused_version' | 'origin'>) {
  if (p.published_workflow_id && p.published_version != null) return { workflowId: p.published_workflow_id, version: p.published_version, how: 'published' as const }
  if (p.origin === 'reuse' && p.reused_workflow_id && p.reused_version != null && p.status !== 'invalid' && p.status !== 'superseded')
    return { workflowId: p.reused_workflow_id, version: p.reused_version, how: 'reused' as const }
  return null
}
