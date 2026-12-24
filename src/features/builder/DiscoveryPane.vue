<script setup lang="ts">
/**
 * 2. Capability discovery: the deterministic Resolution of the open requirement (or of the
 * unsaved preview): outcome, matched workflows, needs with their plugin matches, gaps, missing
 * parameters, ambiguities, unmatched terms and the AI decision, said plainly. From here the person
 * picks the next step: reuse, compose, AI design (only when Aureon allows it), or specify a gap.
 */
import { computed } from 'vue'
import type { Resolution } from '@/services/builder.types'
import { aiBlockText, aiDecisionLine, aiReasonText, outcomeMeta } from './format'
import StateNote from './StateNote.vue'
import { useBuilder } from './store'

const b = useBuilder()
/** the saved requirement's resolution wins; the preview shows only while none is open */
const showing = computed<{ res: Resolution; saved: boolean } | null>(() => {
  if (b.req) return { res: b.req.resolution, saved: true }
  if (b.preview.status === 'ready') return { res: b.preview.data, saved: false }
  return null
})
const res = computed(() => showing.value?.res ?? null)
const pct = (n: number) => `${Math.round(n * 100)}%`
const canCompose = computed(() => res.value?.outcome === 'compose')
const aiAllowed = computed(() => !!res.value?.ai.allowed)
const needCls = (s: string) => (s === 'available' ? 'var(--ok)' : s === 'missing' ? 'var(--bad)' : 'var(--warn)')
</script>

<template>
  <div class="flex flex-col gap-4">
    <StateNote v-if="!showing" :state="b.requirement.status !== 'idle' ? b.requirement : b.preview" what="the resolution" idle-text="Resolve a requirement (or check capabilities) to see what Aureon can reuse, compose or is missing." @retry="b.requirement.status !== 'idle' ? b.retryRequirement() : b.previewDraft()" />
    <template v-if="res && showing">
      <div v-if="!showing.saved" class="rounded-r2 bg-fill px-3 py-2 text-[.78em] text-text2" role="note">Preview from GET /capabilities: nothing is saved. Resolve the requirement to act on it.</div>

      <!-- outcome and AI decision -->
      <div class="flex flex-col gap-1.5" data-test="outcome">
        <div class="flex flex-wrap items-center gap-2">
          <span class="ms text-[22px]" :style="{ color: outcomeMeta(res.outcome).c }">{{ outcomeMeta(res.outcome).i }}</span>
          <span class="text-[1.02em] font-[680]">{{ outcomeMeta(res.outcome).l }}</span>
          <span class="text-[.76em] text-text2">{{ outcomeMeta(res.outcome).hint }}</span>
        </div>
        <div class="flex flex-col gap-1 rounded-r2 bg-fill px-3 py-2.5 text-[.84em]" data-test="ai-decision">
          <span class="font-[640]">{{ aiDecisionLine(res) }}</span>
          <dl class="m-0 grid grid-cols-[max-content_minmax(0,1fr)] gap-x-3 gap-y-0.5 text-[.9em]">
            <dt class="text-text2">Needed</dt><dd class="m-0" data-field="needed">{{ res.ai.needed ? 'yes' : 'no' }}</dd>
            <dt class="text-text2">Reasons</dt><dd class="m-0" data-field="reasons">{{ res.ai.reasons?.length ? res.ai.reasons.map(aiReasonText).join('; ') : 'none' }}</dd>
            <dt class="text-text2">Allowed</dt><dd class="m-0" data-field="allowed">{{ res.ai.allowed ? 'yes' : 'no' }}</dd>
            <dt class="text-text2">Blocked by</dt><dd class="m-0" data-field="blocked_by">{{ aiBlockText(res.ai.blocked_by) ?? 'nothing' }}</dd>
            <template v-if="res.ai.explanation"><dt class="text-text2">Explanation</dt><dd class="m-0">{{ res.ai.explanation }}</dd></template>
          </dl>
        </div>
        <ul v-if="res.explanation?.length" class="m-0 flex flex-col gap-0.5 pl-4 text-[.8em] text-text2">
          <li v-for="(x, i) in res.explanation" :key="i">{{ x }}</li>
        </ul>
      </div>

      <!-- next steps -->
      <div v-if="showing.saved" class="flex flex-wrap gap-2" data-test="next-steps">
        <button v-if="canCompose" type="button" class="btn btn-primary" :disabled="b.busy" data-test="compose" @click="b.propose('compose')"><span class="ms text-[18px]">account_tree</span>Compose (no AI)</button>
        <button type="button" class="btn btn-quiet" :disabled="b.busy || !aiAllowed" :aria-describedby="aiAllowed ? undefined : 'bld-ai-why'" data-test="design-ai" @click="b.propose('ai')"><span class="ms text-[18px]">auto_awesome</span>Design with AI</button>
        <span v-if="!aiAllowed" id="bld-ai-why" class="self-center text-[.74em] text-text2">{{ res.ai.needed ? `AI design is blocked: ${aiBlockText(res.ai.blocked_by) ?? 'not allowed'}.` : 'AI design isn’t needed: reuse or compose answers this.' }}</span>
      </div>

      <!-- workflows -->
      <section class="flex flex-col gap-1.5" aria-label="Matched workflows">
        <span class="label">Matched workflows ({{ res.workflows?.length ?? 0 }})</span>
        <span v-if="!res.workflows?.length" class="text-[.8em] text-text2">No approved workflow matches.</span>
        <div v-for="w in res.workflows ?? []" :key="w.workflow_id + '@' + w.version" class="flex flex-col gap-1 rounded-r2 bg-fill px-3 py-2.5 text-[.82em]" data-test="workflow-match">
          <div class="flex flex-wrap items-center gap-2">
            <span class="min-w-0 flex-1 font-[640]">{{ w.title }} <span class="font-mono text-[.86em] text-text2">{{ w.workflow_id }} v{{ w.version }}</span></span>
            <span class="chip !cursor-default">via {{ w.via }}<template v-if="w.pattern_id"> · {{ w.pattern_id }}</template></span>
            <span class="chip !cursor-default">score {{ pct(w.score) }}</span>
            <span class="chip !cursor-default">{{ w.python_only ? 'Python only' : 'AI-assisted' }}</span>
          </div>
          <span class="text-text2">Inputs: {{ w.inputs?.length ? w.inputs.map((i) => i.name + (i.required ? '*' : '')).join(', ') : 'none' }}</span>
          <span :class="w.missing_inputs?.length ? 'text-warn' : 'text-text2'">Missing inputs: {{ w.missing_inputs?.length ? w.missing_inputs.join(', ') : 'none' }}</span>
          <span v-if="w.plugins?.length" class="font-mono text-[.86em] text-text3">{{ w.plugins.join(' · ') }}</span>
          <button v-if="showing.saved" type="button" class="btn btn-quiet self-start !h-9" :disabled="b.busy" data-test="reuse" @click="b.propose('reuse', { id: w.workflow_id, version: w.version })">
            <span class="ms text-[18px]">recycling</span>Reuse this workflow (no AI)
          </button>
        </div>
      </section>

      <!-- needs -->
      <section class="flex flex-col gap-1.5" aria-label="Capability needs">
        <span class="label">Needs ({{ res.needs?.length ?? 0 }})</span>
        <span v-if="!res.needs?.length" class="text-[.8em] text-text2">No capability needs were derived.</span>
        <div v-for="n in res.needs ?? []" :key="n.capability" class="flex flex-col gap-1 rounded-r2 bg-fill px-3 py-2 text-[.82em]" data-test="need">
          <div class="flex flex-wrap items-center gap-2">
            <span class="font-mono font-[620]">{{ n.capability }}</span>
            <span class="text-[.9em] font-semibold" :style="{ color: needCls(n.status) }">{{ n.status }}</span>
            <span class="text-text2">from “{{ n.terms.join('”, “') }}”</span>
          </div>
          <span v-if="n.note" class="text-text2">{{ n.note }}</span>
          <ul v-if="n.plugins?.length" class="m-0 flex list-none flex-col gap-0.5 p-0">
            <li v-for="p in n.plugins" :key="p.ref" class="flex flex-wrap gap-x-2 text-[.92em]">
              <span class="font-mono">{{ p.ref }}</span><span>{{ p.name }}</span>
              <span class="text-text2">{{ p.exact ? 'exact' : 'partial' }} · {{ pct(p.score) }} · {{ p.lifecycle }} · {{ p.execution_mode }} · side effect {{ p.side_effect }} · AI {{ p.ai_usage }}</span>
            </li>
          </ul>
        </div>
      </section>

      <!-- gaps -->
      <section class="flex flex-col gap-1.5" aria-label="Capability gaps">
        <span class="label">Gaps ({{ res.gaps?.length ?? 0 }})</span>
        <span v-if="!res.gaps?.length" class="text-[.8em] text-text2">No missing capability.</span>
        <div v-for="g in res.gaps ?? []" :key="g.key" class="flex flex-col gap-1 rounded-r2 bg-fill px-3 py-2.5 text-[.82em]" data-test="gap">
          <div class="flex flex-wrap items-center gap-2">
            <span class="font-[640]">{{ g.title }}</span><span class="font-mono text-text2">{{ g.capability }}</span>
            <span class="chip !cursor-default" :style="{ color: g.generation_allowed ? 'var(--text2)' : 'var(--bad)' }">{{ g.generation_allowed ? 'generation allowed' : 'generation refused' }}</span>
          </div>
          <span>{{ g.description }}</span>
          <span class="text-text2">Why: {{ g.reason }}</span>
          <span v-if="!g.generation_allowed" class="text-bad">Refused: {{ g.refusal || 'out of scope for generation' }}</span>
          <button v-if="showing.saved && g.generation_allowed" type="button" class="btn btn-quiet self-start !h-9" :disabled="b.busy" data-test="specify" @click="b.specify(g.key)">
            <span class="ms text-[18px]">description</span>Write the specification (no AI)
          </button>
        </div>
      </section>

      <!-- params, ambiguities, unmatched -->
      <div class="grid gap-3 sm:grid-cols-2">
        <section class="flex flex-col gap-1" aria-label="Parameters">
          <span class="label">Parameters found</span>
          <span v-if="!res.params?.length" class="text-[.8em] text-text2">None.</span>
          <ul v-else class="m-0 flex list-none flex-col gap-0.5 p-0 font-mono text-[.76em]">
            <li v-for="p in res.params" :key="p.name">{{ p.name }} = {{ JSON.stringify(p.value) }} <span class="text-text3">({{ p.source }})</span></li>
          </ul>
          <span class="label mt-2">Missing parameters</span>
          <span v-if="!res.missing_params?.length" class="text-[.8em] text-text2">None.</span>
          <ul v-else class="m-0 flex list-none flex-col gap-0.5 p-0 text-[.8em] text-warn">
            <li v-for="p in res.missing_params" :key="p.name">{{ p.name }} ({{ p.type }}{{ p.required ? ', required' : '' }}){{ p.description ? ': ' + p.description : '' }}</li>
          </ul>
        </section>
        <section class="flex flex-col gap-1" aria-label="Ambiguities and unmatched terms">
          <span class="label">Ambiguities</span>
          <span v-if="!res.ambiguities?.length" class="text-[.8em] text-text2">None.</span>
          <ul v-else class="m-0 flex list-none flex-col gap-1 p-0 text-[.8em]">
            <li v-for="(a, i) in res.ambiguities" :key="i"><span class="text-warn">{{ a.kind }}: {{ a.message }}</span> <span class="text-text2">Options: {{ a.options.join(', ') || 'none given' }}</span></li>
          </ul>
          <span class="label mt-2">Unmatched terms</span>
          <span class="text-[.8em]" :class="res.unmatched_terms?.length ? '' : 'text-text2'">{{ res.unmatched_terms?.length ? res.unmatched_terms.join(', ') : 'None.' }}</span>
          <span class="label mt-2">Permissions (chosen plugins)</span>
          <span class="text-[.8em] text-text2">{{ res.permissions?.length ? res.permissions.join(', ') : 'None.' }}</span>
        </section>
      </div>
      <span class="font-mono text-[.66em] text-text3">resolver v{{ res.resolver_version }} · key {{ res.requirement_key }}</span>
    </template>
  </div>
</template>
