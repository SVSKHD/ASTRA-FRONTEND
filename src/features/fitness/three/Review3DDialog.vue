<script setup lang="ts">
/**
 * Review the 3D movement drafts. Each clip plays here (marked draft) next to the exercise's
 * written technique and catalogue muscles. Approving records the clip's content hash: only
 * approved clips appear in the app, and a rebuilt clip needs a new review. "Needs changes"
 * keeps it hidden and records what to fix.
 */
import { computed, defineAsyncComponent, onMounted, ref, watch } from 'vue'
import GlassDialog from '@/components/ui/GlassDialog.vue'
import CheckBox from '@/components/ui/CheckBox.vue'
import { useSettings } from '@/stores/settings'
import { useUi } from '@/stores/ui'
import { fmtDate } from '@/lib/date'
import { useFitness } from '../store'
import { loadInstructions, MUSCLE_LABEL } from '../catalogue'
import type { Muscle } from '../types'
import { coverage, loadManifest, MOVEMENTS, reviewMatches, type Manifest, type Movement } from './registry'

const Exercise3DViewer = defineAsyncComponent(() => import('./Exercise3DViewer.vue'))
const s = useSettings()
const ui = useUi()
const fit = useFitness()
const manifest = ref<Manifest | null>(null)
const loadError = ref('')
onMounted(async () => {
  try {
    manifest.value = await loadManifest()
  } catch (e) {
    loadError.value = (e as Error).message
  }
})
const reviews = computed(() => s.s.fitness3dReview ?? {})
const cov = computed(() => coverage(fit.items.filter((i) => !i.custom).length || 897, reviews.value, manifest.value))

type Status = 'reviewed' | 'changes' | 'changed' | 'draft'
function status(m: Movement): Status {
  const r = reviews.value[m.clip]
  const hash = manifest.value?.clips[m.clip]?.hash
  if (!r) return 'draft'
  if (hash && r.hash !== hash) return 'changed'
  return r.ok ? 'reviewed' : 'changes'
}
const STATUS: Record<Status, { l: string; c: string }> = {
  reviewed: { l: 'Reviewed', c: 'ok' },
  changes: { l: 'Needs changes', c: 'bad' },
  changed: { l: 'Changed since review', c: 'warn' },
  draft: { l: 'Draft', c: 'warn' },
}

const current = ref<Movement | null>(null)
const ex = computed(() => (current.value ? fit.item('cat:' + current.value.exercises[0]) : null))
const steps = ref<string[] | null>(null)
const checks = ref({ technique: false, muscles: false })
const note = ref('')
watch(current, async (m) => {
  checks.value = { technique: false, muscles: false }
  note.value = m ? (reviews.value[m.clip]?.note ?? '') : ''
  steps.value = null
  if (m) steps.value = await loadInstructions('cat:' + m.exercises[0])
})

function record(ok: boolean) {
  const m = current.value
  const hash = m && manifest.value?.clips[m.clip]?.hash
  if (!m || !hash) return
  s.set('fitness3dReview', { ...reviews.value, [m.clip]: { hash, at: new Date().toISOString(), ok, ...(ok ? {} : { note: note.value.trim() }) } })
  ui.toast(ok ? `${ex.value?.name ?? m.clip}: reviewed, now shown in the app` : `${ex.value?.name ?? m.clip}: marked as needing changes`, ok ? 'check_circle' : 'edit_note')
  current.value = null
}
function clear(m: Movement) {
  const next = { ...reviews.value }
  delete next[m.clip]
  s.set('fitness3dReview', next)
}
const label = (mu: string) => MUSCLE_LABEL[mu as Muscle] ?? mu
</script>

<template>
  <GlassDialog name="fit3dReview" label="3D movements" :title="current ? (ex?.name ?? current.clip) : '3D movements'" :subtitle="current ? 'Draft review' : `${cov.reviewed} of ${cov.catalogue} exercises reviewed · ${cov.draft} drafts`" icon="view_in_ar" size="L" tall>
    <template v-if="current" #actions>
      <button class="icon-btn" aria-label="Back to the list" @click="current = null"><span class="ms text-[21px]">arrow_back</span></button>
    </template>

    <p v-if="loadError" class="m-0 rounded-r3 bg-fill px-3 py-2 text-[.86em] text-text2">{{ loadError }}</p>

    <!-- the list -->
    <template v-if="!current">
      <p class="m-0 text-[.86em] leading-relaxed text-text2">
        Astra’s own figure and movements, built in Blender. Each one stays a draft, and the exercise keeps its muscle map, until you check it here against the written technique.
        {{ cov.withClip }} of {{ cov.catalogue }} exercises have a movement so far; the rest show the muscle map.
      </p>
      <ul class="m-0 flex list-none flex-col gap-1.5 p-0">
        <li v-for="m in MOVEMENTS" :key="m.clip">
          <button class="row" @click="current = m">
            <span class="ms text-[22px] text-text2">view_in_ar</span>
            <span class="flex min-w-0 flex-1 flex-col text-left">
              <span class="truncate font-[600]">{{ fit.nameOf('cat:' + m.exercises[0]) }}</span>
              <span class="truncate text-[.76em] text-text2">
                {{ manifest?.clips[m.clip]?.title ?? m.clip }}{{ reviews[m.clip] ? ' · ' + fmtDate(reviews[m.clip].at.slice(0, 10)) : '' }}{{ reviews[m.clip]?.note ? ' · ' + reviews[m.clip].note : '' }}
              </span>
            </span>
            <span class="st" :class="STATUS[status(m)].c">{{ STATUS[status(m)].l }}</span>
          </button>
        </li>
      </ul>
    </template>

    <!-- one movement -->
    <template v-else-if="ex">
      <Exercise3DViewer :key="current.clip" :ex-ref="ex.ref" :primary="ex.primary" :secondary="ex.secondary" :name="ex.name" review :height="320" />
      <section class="flex flex-col gap-1.5">
        <h3 class="label m-0">Written technique</h3>
        <p v-if="steps === null" class="m-0 text-[.86em] text-text3">Loading…</p>
        <ol v-else class="m-0 flex flex-col gap-1 pl-5 text-[.88em] leading-relaxed">
          <li v-for="(st, i) in steps" :key="i">{{ st }}</li>
        </ol>
        <p class="m-0 text-[.82em] text-text2">
          Catalogue muscles · primary: {{ ex.primary.map(label).join(', ') || 'none' }} · secondary: {{ ex.secondary.map(label).join(', ') || 'none' }}
        </p>
      </section>
      <section class="flex flex-col gap-2">
        <h3 class="label m-0">Check</h3>
        <CheckBox v-model="checks.technique">The movement matches the written technique (path, depth, grip, feet)</CheckBox>
        <CheckBox v-model="checks.muscles">The highlighted muscles match the exercise</CheckBox>
        <label class="flex flex-col gap-1">
          <span class="label">What needs changing (for “Needs changes”)</span>
          <textarea v-model="note" class="field !h-auto min-h-[64px] py-2" rows="2" maxlength="300" />
        </label>
        <p v-if="status(current) === 'changed'" class="m-0 text-[.82em] text-text2">This clip was rebuilt after its last review.</p>
      </section>
    </template>

    <template v-if="current" #footer>
      <button v-if="reviews[current.clip]" class="btn btn-quiet" @click="(clear(current), (current = null))">Clear review</button>
      <span v-else />
      <div class="flex gap-2">
        <button class="btn btn-quiet" :disabled="!note.trim() || !manifest" @click="record(false)">Needs changes</button>
        <button class="btn btn-primary" :disabled="!checks.technique || !checks.muscles || !manifest" @click="record(true)"><span class="ms text-[18px]">check</span>Mark reviewed</button>
      </div>
    </template>
  </GlassDialog>
</template>

<style scoped>
.row {
  display: flex;
  width: 100%;
  min-height: 56px;
  align-items: center;
  gap: 12px;
  padding: 8px 12px;
  border: 1px solid var(--sep);
  border-radius: var(--r2);
  background: transparent;
  color: inherit;
  cursor: pointer;
}
.row:hover {
  background: var(--hover);
}
.st {
  flex: none;
  padding: 2px 9px;
  border-radius: 999px;
  font-size: 0.74em;
  font-weight: 650;
}
.st.ok {
  background: color-mix(in oklch, var(--ok) 20%, transparent);
}
.st.bad {
  background: color-mix(in oklch, var(--bad) 20%, transparent);
}
.st.warn {
  background: color-mix(in oklch, var(--warn) 24%, transparent);
}
</style>
