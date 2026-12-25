<script setup lang="ts">
/**
 * One exercise. The answer is checked by the app (exact comparison, or the lesson's tests run in
 * the sandbox) and recorded on Aureon; in an assessment nothing is checked until you submit.
 */
import { computed } from 'vue'
import CodePane from '../viz/CodePane.vue'
import type { Answer } from './store'
import type { Exercise } from './types'

const props = defineProps<{ e: Exercise; n: number; exam: boolean; result: Answer | null; busy: boolean; shown: boolean }>()
const value = defineModel<string | number | null>({ required: true })
const emit = defineEmits<{ check: []; reveal: [] }>()
const KIND: Record<Exercise['kind'], string> = {
  predict_output: 'Predict the output',
  fill_missing: 'Fill in the missing piece',
  fix_bug: 'Fix the bug',
  write_from_memory: 'Write it from memory',
  concept_check: 'Check your understanding',
  concept_compare: 'Compare languages',
}
const codeAnswer = computed(() => props.e.kind === 'fix_bug' || props.e.kind === 'write_from_memory')
const filled = computed(() => value.value !== null && value.value !== '')
const solution = computed(() => {
  const e = props.e
  if (e.kind === 'concept_check' || e.kind === 'concept_compare') return e.options[e.correct ?? 0]
  if (e.kind === 'predict_output' || e.kind === 'fill_missing') return e.answer
  return e.solution
})
</script>

<template>
  <section class="ex" :data-exercise="e.id" :data-kind="e.kind">
    <div class="flex items-center gap-2">
      <span class="text-[.72em] font-[650] text-text3">{{ n }}. {{ KIND[e.kind] }}</span>
      <span v-if="result" class="ms ml-auto text-[18px]" :class="result.ok ? 'text-ok' : 'text-bad'" :aria-label="result.ok ? 'Correct' : 'Not correct'">{{ result.ok ? 'check_circle' : 'cancel' }}</span>
    </div>
    <p class="m-0 text-[.9em] [text-wrap:pretty]">{{ e.prompt }}</p>

    <template v-if="e.kind === 'concept_compare'">
      <div class="grid gap-2 sm:grid-cols-2">
        <div class="flex flex-col gap-1"><span class="text-[.72em] text-text3">{{ e.language }}</span><CodePane :code="e.code" :line="null" :label="`${e.language} code`" /></div>
        <div class="flex flex-col gap-1"><span class="text-[.72em] text-text3">{{ e.compare_language }}</span><CodePane :code="e.compare_code" :line="null" :label="`${e.compare_language} code`" /></div>
      </div>
    </template>
    <CodePane v-else-if="e.code && !codeAnswer" :code="e.code" :line="null" label="Exercise code" />

    <div v-if="e.kind === 'concept_check' || e.kind === 'concept_compare'" class="flex flex-col gap-1.5" role="group" :aria-label="`Options for exercise ${n}`">
      <button v-for="(o, i) in e.options" :key="i" class="opt" :aria-pressed="value === i" :disabled="!!result && !exam" @click="value = i">{{ o }}</button>
    </div>
    <textarea
      v-else-if="codeAnswer"
      v-model="value as string"
      class="field code min-h-[120px] resize-y"
      spellcheck="false"
      autocapitalize="off"
      autocomplete="off"
      data-no-writing
      :aria-label="`Your code for exercise ${n}`"
      :disabled="!!result?.ok && !exam"
    />
    <textarea v-else-if="e.kind === 'predict_output'" v-model="value as string" class="field code min-h-[60px]" spellcheck="false" data-no-writing placeholder="What it prints, line by line" :aria-label="`Your predicted output for exercise ${n}`" />
    <input v-else v-model="value as string" class="field code" spellcheck="false" autocomplete="off" data-no-writing placeholder="The missing piece" :aria-label="`The missing piece for exercise ${n}`" />

    <div v-if="!exam" class="flex flex-wrap items-center gap-2">
      <button class="btn btn-quiet" :disabled="!filled || busy || !!result?.ok" data-check @click="emit('check')">{{ codeAnswer ? 'Run the tests' : 'Check' }}</button>
      <button v-if="result && !result.ok && !shown" class="btn btn-quiet" @click="emit('reveal')">Show the answer</button>
    </div>
    <p v-if="result" class="m-0 text-[.84em]" :class="result.ok ? 'text-ok' : 'text-bad'" role="status">{{ result.detail }}</p>
    <p v-if="result && !result.ok && e.kind === 'predict_output'" class="m-0 text-[.8em] text-text2">It prints: <code class="whitespace-pre-wrap">{{ e.answer }}</code></p>
    <div v-if="shown || (result && exam)" class="flex flex-col gap-1">
      <span class="text-[.74em] text-text3">Answer{{ shown && !exam ? ' (shown: this attempt counts less)' : '' }}</span>
      <CodePane v-if="codeAnswer" :code="solution" :line="null" label="Solution" />
      <code v-else class="whitespace-pre-wrap text-[.84em]">{{ solution }}</code>
      <p v-if="e.explanation" class="m-0 text-[.82em] text-text2">{{ e.explanation }}</p>
    </div>
  </section>
</template>

<style scoped>
.ex {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px 14px;
  border: 1px solid var(--sep);
  border-radius: var(--r2);
}
.code {
  font-family: 'Geist Mono Variable', ui-monospace, monospace;
  font-size: 0.84em;
}
.opt {
  padding: 8px 12px;
  text-align: left;
  border: 1px solid var(--sep);
  border-radius: var(--r3);
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 0.88em;
  cursor: pointer;
}
.opt[aria-pressed='true'] {
  border-color: var(--accent);
  background: var(--accent-soft);
}
.opt:disabled {
  cursor: default;
}
</style>
