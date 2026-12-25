<script setup lang="ts">
/**
 * 3. Workflow designer: the open proposal's graph (levels from Aureon's compiled plan), its
 * revisions, step mappings and editable step parameters (an edit is a new revision, validated by
 * Aureon), compile problems, blocked steps, and the approval checkpoint: submitting files a
 * builder.workflow approval that is decided in the existing approvals inbox, never here.
 */
import { computed, ref, watch } from 'vue'
import { useActions } from '@/features/actions'
import CodeViewer from './CodeViewer.vue'
import { approvalText, configPatch, definitionSteps, fmtTime, layoutProposal, paramsToRows, proposalMeta, rowsToParams, textOr, type ParamRow } from './format'
import ParamsEditor from './ParamsEditor.vue'
import ProposalDag from './ProposalDag.vue'
import StateNote from './StateNote.vue'
import { useBuilder } from './store'

const b = useBuilder()
const act = useActions()
const p = computed(() => b.prop)
const layout = computed(() => (p.value ? layoutProposal(p.value.nodes, p.value.edges, p.value.compile.levels) : null))
const steps = computed(() => definitionSteps(p.value?.definition))
const selected = ref<string | null>(null)
const node = computed(() => p.value?.nodes.find((n) => n.key === selected.value) ?? null)
const defStep = computed(() => steps.value.find((s) => s.key === selected.value) ?? null)
const editable = computed(() => !!p.value && ['valid', 'invalid', 'blocked'].includes(p.value.status))
const canSubmit = computed(() => !!p.value && p.value.status === 'valid' && p.value.origin !== 'reuse')
const confirming = ref(false)

const rows = ref<ParamRow[]>([])
const note = ref('')
watch(
  defStep,
  (s) => {
    rows.value = s ? paramsToRows(s.config) : []
    if (!rows.value.length) rows.value = [{ key: '', value: '' }]
    note.value = ''
  },
  { immediate: true },
)
watch(
  () => p.value?.id,
  () => {
    selected.value = null
    confirming.value = false
  },
)
const edited = computed(() => rowsToParams(rows.value))
const patch = computed(() => (defStep.value ? configPatch(defStep.value.key, defStep.value.config, edited.value.params) : []))
const saveRevision = () => b.revise({ set: patch.value }, note.value)
async function submit() {
  if (await b.submit()) confirming.value = false
}
const pretty = (v: unknown) => JSON.stringify(v, null, 2)
</script>

<template>
  <div class="flex flex-col gap-4">
    <!-- revisions -->
    <section v-if="b.req?.proposals.length" class="flex flex-col gap-1.5" aria-label="Revisions">
      <span class="label">Revisions</span>
      <div class="flex flex-wrap gap-1.5" data-test="revisions">
        <button
          v-for="r in b.req.proposals"
          :key="r.id"
          type="button"
          class="chip"
          :class="{ '!bg-accent-soft !text-accent': p?.id === r.id }"
          :aria-current="p?.id === r.id || undefined"
          @click="b.openProposal(r.id)"
        >
          <span class="ms text-[16px]" :style="{ color: proposalMeta(r.status).c }">{{ proposalMeta(r.status).i }}</span>r{{ r.revision }} · {{ r.origin }} · {{ proposalMeta(r.status).l }}
        </button>
      </div>
    </section>

    <StateNote :state="b.proposal" what="the proposal" :idle-text="b.req ? 'No workflow proposal yet. Choose reuse, compose or AI design in Discovery.' : 'Resolve a requirement first.'" @retry="p && b.openProposal(p.id)">
      <template v-if="p && layout">
        <!-- header -->
        <div class="flex flex-col gap-1.5" data-test="proposal">
          <div class="flex flex-wrap items-center gap-2">
            <span class="ms text-[22px]" :style="{ color: proposalMeta(p.status).c }">{{ proposalMeta(p.status).i }}</span>
            <span class="min-w-0 flex-1 truncate text-[1.02em] font-[680]">{{ String(p.definition.title ?? p.definition.id ?? 'Workflow proposal') }}</span>
            <span class="text-[.82em] font-semibold" :style="{ color: proposalMeta(p.status).c }" data-test="proposal-status">{{ proposalMeta(p.status).l }}</span>
          </div>
          <div class="flex flex-wrap gap-x-3 gap-y-0.5 text-[.74em] text-text2">
            <span>Revision {{ p.revision }} · {{ p.origin }}</span>
            <span v-if="p.reused_workflow_id">Reuses {{ p.reused_workflow_id }} v{{ p.reused_version ?? 'unknown' }}</span>
            <span>Created {{ fmtTime(p.created_at) }}</span>
            <span>{{ p.compile.python_only === true ? 'Python only' : p.compile.python_only === false ? 'AI-assisted steps' : 'AI use unknown' }}</span>
            <span v-if="p.note">Note: {{ p.note }}</span>
          </div>
          <span class="font-mono text-[.66em] text-text3">definition {{ p.definition_sha256 }} · plan {{ textOr(p.compile.plan_sha256) }}</span>
        </div>

        <!-- compile report -->
        <section class="flex flex-col gap-1" aria-label="Compile report" data-test="compile">
          <span class="label">Compile {{ p.compile.ok ? 'ok' : 'failed' }}</span>
          <span v-if="!p.compile.problems?.length" class="text-[.8em] text-text2">No problems reported.</span>
          <ul v-else class="m-0 flex list-none flex-col overflow-hidden rounded-r2 bg-fill p-0 text-[.78em]" role="list">
            <li v-for="(x, i) in p.compile.problems" :key="i" class="flex flex-wrap gap-x-2 border-b border-sep px-2.5 py-1 last:border-b-0" data-test="problem">
              <span class="font-mono text-bad">{{ x.code }}</span><span class="min-w-0 flex-1">{{ x.message }}</span><span v-if="x.step" class="text-text2">step {{ x.step }}</span>
            </li>
          </ul>
          <span v-if="p.compile.blocked_steps?.length" class="text-[.8em] text-warn" data-test="blocked-steps">Blocked steps (plugin not active yet): {{ p.compile.blocked_steps.join(', ') }}</span>
          <span class="text-[.74em] text-text2">Permissions: {{ p.compile.permissions?.length ? p.compile.permissions.join(', ') : 'none' }}</span>
        </section>

        <!-- graph -->
        <section class="flex flex-col gap-1.5" aria-label="Steps">
          <div class="flex flex-wrap items-center gap-2">
            <span class="label">Steps</span>
            <span class="text-[.7em] text-text3">{{ layout.levels.length }} levels · same row = parallel · top to bottom = sequence<template v-if="layout.source === 'plan'"> · compiled plan</template></span>
          </div>
          <span v-if="layout.cyclic" class="text-[.78em] text-warn" role="alert">The proposal’s dependencies contain a cycle; the remaining steps are drawn on the last row.</span>
          <span v-if="!p.nodes.length" class="text-[.8em] text-text2">This proposal has no steps.</span>
          <ProposalDag v-else :layout="layout" :selected="selected" @select="(k) => (selected = selected === k ? null : k)" />
          <span v-if="p.nodes.length && !node" class="text-[.76em] text-text2">Select a step to see its plugin, mapping and parameters.</span>
        </section>

        <!-- step mapping and parameters -->
        <section v-if="node" class="flex flex-col gap-2 rounded-r2 border border-sep p-3" :aria-label="`Step ${node.key}`" data-test="step">
          <dl class="m-0 grid grid-cols-[max-content_minmax(0,1fr)] gap-x-3 gap-y-0.5 text-[.8em]">
            <dt class="text-text2">Step</dt><dd class="m-0 font-mono">{{ node.key }} · {{ node.name }}</dd>
            <dt class="text-text2">Plugin</dt><dd class="m-0 font-mono">{{ node.plugin || 'unknown' }}</dd>
            <dt class="text-text2">Depends on</dt><dd class="m-0">{{ node.depends_on.length ? node.depends_on.join(', ') : 'nothing (first level)' }}</dd>
            <dt class="text-text2">Side effect</dt><dd class="m-0">{{ p.compile.side_effects?.[node.key] ?? 'unknown' }}</dd>
            <dt class="text-text2">Level</dt><dd class="m-0">{{ node.level }}</dd>
            <dt class="text-text2">Flags</dt><dd class="m-0">{{ [node.blocked && 'blocked', node.foreach && 'for each', node.has_condition && 'conditional'].filter(Boolean).join(', ') || 'none' }}</dd>
          </dl>
          <template v-if="editable && defStep">
            <ParamsEditor v-model="rows" :label="`Parameters of ${node.key} (config)`" :id-prefix="`bld-s-${node.key}`" :disabled="b.busy" />
            <label class="flex flex-col gap-1" :for="`bld-note-${node.key}`"><span class="label">Revision note</span></label>
            <input :id="`bld-note-${node.key}`" v-model="note" class="field" maxlength="500" placeholder="Why this change (optional)" autocomplete="off" @keydown.enter.prevent="patch.length && saveRevision()" />
            <button type="button" class="btn btn-quiet self-start" :disabled="!patch.length || b.busy" data-test="save-revision" @click="saveRevision">
              <span class="ms text-[18px]">save</span>Save as revision {{ p.revision + 1 }}
            </button>
            <span class="text-[.7em] text-text3">Aureon validates every revision; nothing is changed in place.</span>
          </template>
          <span v-else class="text-[.74em] text-text2">A {{ proposalMeta(p.status).l.toLowerCase() }} revision is final; parameters can’t be edited.</span>
          <details class="text-[.8em]">
            <summary class="cursor-pointer text-text2">Step definition (read-only)</summary>
            <CodeViewer class="mt-1.5" :code="pretty(defStep?.raw ?? {})" :label="`Definition of step ${node.key}`" max-height="220px" />
          </details>
        </section>

        <!-- approval checkpoint -->
        <section class="flex flex-col gap-2 rounded-r2 bg-fill p-3" aria-label="Approval" data-test="approval">
          <span class="label">Approval checkpoint</span>
          <template v-if="p.origin === 'reuse'">
            <span class="text-[.82em]">A reused workflow version is already approved: no new approval is needed. Run it from Run.</span>
          </template>
          <template v-else>
            <span class="text-[.82em]" role="status" data-test="approval-status">{{ approvalText(p.approval_status) }}<template v-if="p.approval_request_id"> · request {{ p.approval_request_id }}</template></span>
            <span v-if="p.status === 'blocked'" class="text-[.78em] text-warn">Blocked: a step uses a capability that isn’t active, so this can’t be submitted.</span>
            <span v-if="p.status === 'invalid'" class="text-[.78em] text-bad">Invalid: fix the compile problems with a revision first.</span>
            <span v-if="p.status === 'invalidated'" class="text-[.78em] text-bad">The approval was invalidated because the content or plugin pins changed. Submit a new revision.</span>
            <span v-if="p.status === 'rejected'" class="text-[.78em] text-bad">The approval was denied or expired.</span>
            <span v-if="p.published_workflow_id" class="text-[.82em] text-ok" data-test="published">Published as {{ p.published_workflow_id }} v{{ p.published_version ?? 'unknown' }}</span>
            <span v-if="b.lastSubmit && b.lastSubmit.proposal_id === p.id" class="text-[.76em] text-text2">Will publish as {{ b.lastSubmit.workflow_id_to_publish }} once someone other than you approves it in the approvals inbox.</span>
            <div class="flex flex-wrap gap-2">
              <template v-if="canSubmit && !confirming">
                <button type="button" class="btn btn-primary" :disabled="b.busy" data-test="submit" @click="confirming = true"><span class="ms text-[18px]">verified_user</span>Request approval…</button>
              </template>
              <div v-if="confirming" class="flex flex-wrap items-center gap-2" role="group" aria-label="Confirm approval request">
                <span class="text-[.8em]">Request approval of revision {{ p.revision }}? It binds to this exact definition, plan, pins and permissions.</span>
                <button type="button" class="btn btn-quiet" @click="confirming = false">Cancel</button>
                <button type="button" class="btn btn-primary" :disabled="b.busy" data-test="submit-confirm" @click="submit">Request approval</button>
              </div>
              <button v-if="p.approval_request_id" type="button" class="btn btn-quiet" data-test="open-approvals" @click="act.openInbox()"><span class="ms text-[18px]">inbox</span>Open approvals</button>
              <button v-if="p.approval_request_id" type="button" class="btn btn-quiet" :disabled="b.proposal.status === 'loading'" @click="b.recheckApproval()"><span class="ms text-[18px]">refresh</span>Check again</button>
              <button v-if="p.published_workflow_id" type="button" class="btn btn-quiet" @click="b.section = 'execution'"><span class="ms text-[18px]">play_circle</span>Run it</button>
            </div>
          </template>
        </section>

        <details class="text-[.8em]">
          <summary class="cursor-pointer text-text2">Whole definition (read-only)</summary>
          <CodeViewer class="mt-1.5" :code="pretty(p.definition)" label="Workflow definition" />
        </details>
      </template>
    </StateNote>
  </div>
</template>
