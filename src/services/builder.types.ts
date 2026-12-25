/**
 * Aureon Agent Builder API (/api/v1/builder, Phase 4 architecture 1.5): request and response shapes.
 *
 * Every type here is an alias of the generated OpenAPI types (src/api/openapi.json →
 * `npm run api:gen` → src/api/schema.d.ts). Nothing is hand-typed: when Aureon changes a field,
 * regenerate and let vue-tsc point at every place that reads it.
 *
 * Facts the schema can't express (aureon app/builder/contracts.py, app/schemas/builder.py):
 * - An unmeasured value is `null` and is shown as "unknown", never 0 (tokens, cost, duration,
 *   budget spent).
 * - `cost_usd` and budget amounts are decimal text, not numbers.
 * - `CapabilitySpec.permissions` is always empty: generated plugins get no network, filesystem,
 *   secrets or side effects.
 * - Generated source (`files`) is data. Astra shows it read-only and never runs it.
 * - `StaticReport.executable_tests` is "blocked" until approved gVisor isolation exists.
 */
import type { paths, Schemas } from '@/api/client'

// --- responses --------------------------------------------------------------------------------

export type BuilderStatus = Schemas['BuilderStatusOut']
export type BuilderSandboxStatus = Schemas['BuilderSandboxStatusOut']
export type BuilderRequirement = Schemas['BuilderRequirementOut']
export type BuilderRequirementSummary = Schemas['BuilderRequirementSummaryOut']
export type BuilderRequirementsPage = Schemas['Page_BuilderRequirementSummaryOut_']
export type BuilderProposal = Schemas['BuilderProposalOut']
export type BuilderProposalBrief = Schemas['BuilderProposalBrief']
export type BuilderGraphNode = Schemas['BuilderGraphNodeOut']
export type BuilderSubmit = Schemas['BuilderSubmitOut']
export type BuilderPluginProposal = Schemas['BuilderPluginProposalOut']
export type BuilderPluginProposalBrief = Schemas['BuilderPluginProposalBrief']
export type BuilderAiCall = Schemas['BuilderAiCallOut']
export type BuilderAiUsageSummary = Schemas['BuilderAiUsageSummaryOut']
export type BuilderUsage = Schemas['BuilderUsageOut']
export type BuilderCapabilitySearch = Schemas['BuilderCapabilitySearchOut']

export type Resolution = Schemas['Resolution']
export type WorkflowMatch = Schemas['WorkflowMatch']
export type CapabilityNeed = Schemas['CapabilityNeed']
export type CapabilityGap = Schemas['CapabilityGap']
export type PluginMatch = Schemas['PluginMatch']
export type ParamNeed = Schemas['ParamNeed']
export type ParamValue = Schemas['ParamValue']
export type Ambiguity = Schemas['Ambiguity']
export type AiDecision = Schemas['AiDecision']
export type CompileReport = Schemas['CompileReport']
export type CompileProblem = Schemas['CompileProblem']
export type CapabilitySpec = Schemas['CapabilitySpec']
export type ExampleCase = Schemas['ExampleCase']
export type StaticReport = Schemas['StaticReport']
export type StaticCheck = Schemas['StaticCheck']
export type StaticProblem = Schemas['StaticProblem']

// --- vocabularies -----------------------------------------------------------------------------

export type Outcome = Schemas['Outcome']
export type AiMode = Schemas['AiMode']
export type AiBlock = Schemas['AiBlock']
export type AiReason = Schemas['AiReason']
export type ProposalOrigin = Schemas['ProposalOrigin']
export type ProposalStatus = Schemas['ProposalStatus']
export type PluginStage = Schemas['PluginStage']
export type CheckStatus = Schemas['CheckStatus']

// --- requests ---------------------------------------------------------------------------------

type Query<P extends keyof paths> = paths[P] extends { get: { parameters: { query?: infer Q } } } ? NonNullable<Q> : never

/** `limit` 1..200 (default 50) */
export type BuilderRequirementsQuery = Query<'/api/v1/builder/requirements'>
export type BuilderRequirementIn = Schemas['BuilderRequirementIn']
export type BuilderProposalCreateIn = Schemas['BuilderProposalCreateIn']
export type ProposalMode = BuilderProposalCreateIn['mode']
export type BuilderProposalRevisionIn = Schemas['BuilderProposalRevisionIn']
export type BuilderSpecIn = Schemas['BuilderSpecIn']
