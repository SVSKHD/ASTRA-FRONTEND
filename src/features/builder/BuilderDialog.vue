<script setup lang="ts">
/**
 * Agent Builder workspace (Phase 4): requirement → capability discovery → workflow proposal →
 * generated plugin (when a capability is missing) → run → AI use. A dialog, like the Phase 3
 * runtime, so the six tabs stay as they are. Every row comes from Aureon; approvals are decided
 * in the approvals inbox and runs live in the runtime workspace.
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import GlassDialog from '@/components/ui/GlassDialog.vue'
import { aiBlockText, fmtUsd } from './format'
import AiPane from './AiPane.vue'
import DesignerPane from './DesignerPane.vue'
import DiscoveryPane from './DiscoveryPane.vue'
import ExecutionPane from './ExecutionPane.vue'
import PluginPane from './PluginPane.vue'
import RequirementPane from './RequirementPane.vue'
import StateNote from './StateNote.vue'
import { SECTIONS, useBuilder, type BuilderSection } from './store'

const props = defineProps<{ requirementId?: string; section?: BuilderSection }>()
const b = useBuilder()
const panel = ref<HTMLElement | null>(null)

onMounted(() => {
  b.reset()
  b.init()
  if (props.requirementId) void b.openRequirement(props.requirementId)
  if (props.section && SECTIONS.some((s) => s.k === props.section)) b.section = props.section
})
onBeforeUnmount(() => b.reset())

async function choose(k: BuilderSection) {
  b.section = k
  await nextTick()
  panel.value?.scrollTo?.({ top: 0 })
}
const st = computed(() => b.stat)
const aiLine = computed(() => {
  const s = st.value
  if (!s) return null
  if (!s.ai_enabled) return 'Builder AI: off on this server'
  return s.ai_block ? `Builder AI: blocked (${aiBlockText(s.ai_block)})` : `Builder AI: available${s.ai_model ? ` · ${s.ai_model}` : ''}`
})
</script>

<template>
  <GlassDialog v-swipe-tabs="'Builder sections'" name="builder" label="Agent Builder" title="Agent Builder" subtitle="Describe it · reuse or compose · approve · run" icon="construction" size="L" tall :scroll="false">
    <div class="flex min-h-0 flex-1 flex-col">
      <p v-if="b.mock" class="m-0 border-b border-sep px-4 py-1.5 text-[.72em] font-semibold text-warn" role="note" data-test="mock-banner">Mock mode: sample data from the development mock adapter, not from Aureon.</p>

      <!-- builder status -->
      <div class="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-sep px-4 py-2 text-[.72em] text-text2" aria-live="polite" data-test="status">
        <template v-if="st">
          <span>{{ aiLine }}</span>
          <span>AI budget {{ fmtUsd(st.budget_usd) }} · spent {{ fmtUsd(st.budget_spent_usd) }}</span>
          <span>Sandbox: {{ st.sandbox.available ? 'available' : 'not available' }}</span>
          <span>Generated code: never executed</span>
        </template>
        <StateNote v-else :state="b.status" what="the builder status" @retry="b.loadStatus()" />
      </div>

      <!-- switched off -->
      <div v-if="b.disabled" class="flex flex-col gap-2 p-5" role="alert" data-test="disabled">
        <span class="ms text-[32px] text-text3">block</span>
        <span class="text-[1em] font-[680]">The Agent Builder is switched off on this Aureon server</span>
        <span class="text-[.84em] text-text2">Aureon answers <code>builder_disabled</code>: an admin turns it on with BUILDER_ENABLED. Nothing can be described, proposed or generated until then. Existing workflows still run from the runtime workspace.</span>
        <button type="button" class="chip self-start" @click="b.init()">Check again</button>
      </div>

      <template v-else>
        <nav v-roving role="tablist" aria-label="Builder sections" class="flex flex-none gap-1 overflow-x-auto border-b border-sep px-3 py-2 [scrollbar-width:none]">
          <button
            v-for="s in SECTIONS"
            :id="`bld-tab-${s.k}`"
            :key="s.k"
            type="button"
            role="tab"
            class="chip flex-none"
            :class="{ '!bg-accent-soft !text-accent': b.section === s.k }"
            :aria-selected="b.section === s.k"
            :aria-controls="`bld-panel-${s.k}`"
            :data-section="s.k"
            @click="choose(s.k)"
          >
            <span class="ms text-[16px]" aria-hidden="true">{{ s.i }}</span>{{ s.l }}
          </button>
        </nav>

        <!-- the last action's outcome -->
        <div v-if="b.busy" class="px-4 pt-2 text-[.78em] text-text2" role="status" aria-live="polite">Working…</div>
        <div v-if="b.notice" class="mx-4 mt-2 flex flex-wrap items-center gap-2 rounded-r2 bg-fill px-3 py-2 text-[.8em]" role="status" data-test="notice">
          <span class="min-w-0 flex-1">{{ b.notice }}</span>
          <button type="button" class="chip" @click="b.notice = null">Dismiss</button>
        </div>
        <div v-if="b.action?.error" class="mx-4 mt-2 flex flex-wrap items-center gap-2 rounded-r2 px-3 py-2 text-[.8em]" style="background: color-mix(in oklch, var(--bad) 12%, transparent)" role="alert" data-test="action-error">
          <span class="min-w-0 flex-1"><b class="capitalize">{{ b.action.label }}</b> didn’t go through: {{ b.action.error.message }}<template v-if="b.action.error.apiCode"> ({{ b.action.error.apiCode }})</template></span>
          <button v-if="b.action.error.retryable" type="button" class="chip" :disabled="b.busy" @click="b.resend()">Try again</button>
          <button type="button" class="chip" @click="b.dismissAction()">Dismiss</button>
        </div>

        <div :id="`bld-panel-${b.section}`" ref="panel" role="tabpanel" :aria-labelledby="`bld-tab-${b.section}`" class="min-h-0 flex-1 overflow-y-auto p-4 [scrollbar-width:thin]" tabindex="-1">
          <RequirementPane v-if="b.section === 'requirement'" />
          <DiscoveryPane v-else-if="b.section === 'discovery'" />
          <DesignerPane v-else-if="b.section === 'designer'" />
          <PluginPane v-else-if="b.section === 'plugin'" />
          <ExecutionPane v-else-if="b.section === 'execution'" />
          <AiPane v-else />
        </div>
      </template>
    </div>
  </GlassDialog>
</template>
