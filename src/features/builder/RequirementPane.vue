<script setup lang="ts">
/**
 * 1. Requirement: natural-language text, structured parameters, the per-request AI switch (off by
 * default: ai_mode "off" means no model call, whatever the settings allow), the suggestions of the
 * open requirement's resolution, and the history (GET /requirements).
 */
import { computed } from 'vue'
import SwitchToggle from '@/components/ui/SwitchToggle.vue'
import { aiDecisionLine, fmtTime, outcomeMeta } from './format'
import ParamsEditor from './ParamsEditor.vue'
import StateNote from './StateNote.vue'
import { HISTORY_PAGE, useBuilder } from './store'

const b = useBuilder()
const canSend = computed(() => !!b.draft.text.trim() && !b.busy)
const res = computed(() => b.req?.resolution ?? null)
const pageInfo = computed(() => {
  const h = b.history
  if (h.status !== 'ready') return null
  const { total, offset, items } = h.data
  return { from: offset + 1, to: offset + items.length, total, prev: offset > 0, next: offset + HISTORY_PAGE < total }
})
function onKey(e: KeyboardEvent) {
  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
    e.preventDefault()
    if (canSend.value) void b.describe()
  }
}
function reuseDraft() {
  const r = b.req
  if (!r) return
  b.draft.text = r.text
  b.draft.aiAllowed = r.ai_mode === 'allowed'
  b.draft.rows = Object.keys(r.params).length ? Object.entries(r.params).map(([key, v]) => ({ key, value: typeof v === 'string' ? v : JSON.stringify(v) })) : [{ key: '', value: '' }]
}
</script>

<template>
  <div class="flex flex-col gap-4">
    <form class="flex flex-col gap-3" aria-label="Describe a requirement" @submit.prevent="canSend && b.describe()">
      <label class="flex flex-col gap-1.5" for="bld-text">
        <span class="label">What should the agent do?</span>
      </label>
      <textarea
        id="bld-text"
        v-model="b.draft.text"
        rows="4"
        maxlength="20000"
        class="field !h-auto py-2.5 leading-normal"
        placeholder="e.g. Compare these products by price and rating every Monday"
        aria-describedby="bld-text-hint"
        data-sheet-nodrag
        @keydown="onKey"
      />
      <span id="bld-text-hint" class="-mt-2 text-[.7em] text-text3">Ctrl/⌘ + Enter resolves it. Aureon matches it deterministically first; nothing runs yet.</span>
      <ParamsEditor v-model="b.draft.rows" id-prefix="bld-p" />
      <ul v-if="b.draftParams.problems.length" class="m-0 flex list-none flex-col gap-0.5 p-0 text-[.74em] text-warn" role="alert">
        <li v-for="p in b.draftParams.problems" :key="p">{{ p }}</li>
      </ul>
      <div class="flex items-start gap-3 rounded-r2 bg-fill px-3 py-2.5">
        <div class="flex min-w-0 flex-1 flex-col gap-0.5">
          <span id="bld-ai-l" class="text-[.86em] font-[620]">Allow AI for this request</span>
          <span id="bld-ai-d" class="text-[.74em] text-text2">
            {{ b.draft.aiAllowed ? 'AI may be used only where reuse and composition can’t answer, and only if Aureon’s gates allow it.' : 'Off: Aureon makes no model call for this request, whatever the settings allow.' }}
          </span>
        </div>
        <SwitchToggle v-model="b.draft.aiAllowed" type="button" label="Allow AI for this request" aria-describedby="bld-ai-d" data-test="ai-toggle" />
      </div>
      <div class="flex flex-wrap gap-2">
        <button type="submit" class="btn btn-primary" :disabled="!canSend" data-test="describe"><span class="ms text-[18px]">travel_explore</span>Resolve requirement</button>
        <button type="button" class="btn btn-quiet" :disabled="!b.draft.text.trim() || b.preview.status === 'loading'" data-test="preview" @click="b.previewDraft()">
          <span class="ms text-[18px]">search</span>Check capabilities
        </button>
        <button type="button" class="btn btn-quiet" :disabled="b.busy" @click="b.newDraft()">Clear</button>
      </div>
      <p v-if="b.preview.status !== 'idle'" class="m-0 text-[.74em] text-text2" aria-live="polite">
        <template v-if="b.preview.status === 'ready'">Preview (nothing saved): {{ outcomeMeta(b.preview.data.outcome).l }} · {{ aiDecisionLine(b.preview.data) }}. See Discovery.</template>
        <template v-else-if="b.preview.status === 'loading'">Checking capabilities…</template>
        <template v-else-if="b.preview.status === 'error'">Couldn’t check capabilities: {{ b.preview.message }}</template>
      </p>
    </form>

    <!-- suggestions from the open requirement's resolution -->
    <section v-if="b.req && res" class="flex flex-col gap-2" aria-label="Suggestions" data-test="suggestions">
      <div class="flex flex-wrap items-center gap-2">
        <span class="label">Suggestions for the open requirement</span>
        <span class="chip !cursor-default" :style="{ color: outcomeMeta(res.outcome).c }"><span class="ms text-[16px]">{{ outcomeMeta(res.outcome).i }}</span>{{ outcomeMeta(res.outcome).l }}</span>
        <button type="button" class="chip" @click="reuseDraft">Edit a copy</button>
      </div>
      <p class="m-0 text-[.82em]">{{ aiDecisionLine(res) }}</p>
      <ul v-if="res.explanation?.length" class="m-0 flex flex-col gap-0.5 pl-4 text-[.8em] text-text2">
        <li v-for="(x, i) in res.explanation" :key="i">{{ x }}</li>
      </ul>
      <div v-if="res.missing_params?.length" class="flex flex-wrap items-center gap-1.5">
        <span class="text-[.78em] text-text2">Missing parameters:</span>
        <button v-for="p in res.missing_params" :key="p.name" type="button" class="chip" :data-tip="p.description || undefined" @click="b.addParam(p.name)">
          <span class="ms text-[16px]">add</span>{{ p.name }} <span class="text-text3">({{ p.type }}{{ p.required ? ', required' : '' }})</span>
        </button>
        <span class="text-[.7em] text-text3">Add them, then resolve again.</span>
      </div>
      <div v-for="(a, i) in res.ambiguities ?? []" :key="'a' + i" class="text-[.8em]">
        <span class="text-warn">{{ a.message }}</span>
        <span class="text-text2"> Options: {{ a.options.join(', ') || 'none given' }}</span>
      </div>
      <button type="button" class="chip self-start" @click="b.section = 'discovery'">See the full resolution<span class="ms text-[16px]">arrow_forward</span></button>
    </section>

    <!-- history -->
    <section class="flex flex-col gap-1.5" aria-label="Requirement history">
      <div class="flex items-center gap-2">
        <span class="label flex-1">History</span>
        <button type="button" class="icon-btn" aria-label="Reload history" @click="b.loadHistory()"><span class="ms text-[18px]">refresh</span></button>
      </div>
      <StateNote :state="b.history" what="the history" empty="No requirements yet. Describe one above." @retry="b.loadHistory()">
        <ul v-if="b.history.status === 'ready'" class="m-0 flex list-none flex-col overflow-hidden rounded-r2 bg-fill p-0" data-test="history">
          <li v-for="h in b.history.data.items" :key="h.id" class="border-b border-sep last:border-b-0">
            <button
              type="button"
              class="flex w-full cursor-pointer flex-col gap-0.5 border-0 bg-transparent px-3 py-2 text-left text-text hover:bg-hover"
              :class="{ '!bg-accent-soft': b.req?.id === h.id }"
              :aria-current="b.req?.id === h.id || undefined"
              @click="b.openRequirement(h.id)"
            >
              <span class="line-clamp-2 text-[.84em] font-[600]">{{ h.text }}</span>
              <span class="flex flex-wrap gap-x-2 text-[.7em] text-text2">
                <span :style="{ color: outcomeMeta(h.outcome).c }">{{ outcomeMeta(h.outcome).l }}</span>
                <span>AI {{ h.ai_mode === 'allowed' ? 'allowed' : 'off' }}</span>
                <span>{{ fmtTime(h.created_at) }}</span>
              </span>
            </button>
          </li>
        </ul>
        <div v-if="pageInfo" class="flex items-center gap-2 text-[.74em] text-text2">
          <span class="flex-1">{{ pageInfo.from }}–{{ pageInfo.to }} of {{ pageInfo.total }}</span>
          <button type="button" class="icon-btn" aria-label="Newer requirements" :disabled="!pageInfo.prev" @click="b.pageHistory(-1)"><span class="ms text-[18px]">chevron_left</span></button>
          <button type="button" class="icon-btn" aria-label="Older requirements" :disabled="!pageInfo.next" @click="b.pageHistory(1)"><span class="ms text-[18px]">chevron_right</span></button>
        </div>
      </StateNote>
    </section>
  </div>
</template>
