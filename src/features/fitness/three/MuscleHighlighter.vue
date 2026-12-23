<script setup lang="ts">
/**
 * Colours the figure's muscle regions from the exercise's catalogue entry (verified metadata):
 * primary in the theme accent, secondary in a lighter accent, everything else neutral. No
 * activation intensities: the catalogue says which muscles work, not how hard. Shows a legend
 * with each muscle's name and body region; a muscle can be selected here or by tapping it.
 */
import { computed, inject, watch } from 'vue'
import { MUSCLE_LABEL } from '../catalogue'
import type { Muscle } from '../types'
import { VIEWER_3D } from './context'
import { MUSCLE_REGION } from './registry'

const props = defineProps<{ primary: string[]; secondary: string[] }>()
const v = inject(VIEWER_3D)!
const rows = computed(() => [
  ...props.primary.map((m) => ({ m, role: 'Primary' as const })),
  ...props.secondary.filter((m) => !props.primary.includes(m)).map((m) => ({ m, role: 'Secondary' as const })),
])
const label = (m: string) => MUSCLE_LABEL[m as Muscle] ?? m
const region = (m: string) => MUSCLE_REGION[m as Muscle] ?? ''
const sel = computed(() => {
  const m = v.selected.value
  if (!m) return null
  const role = props.primary.includes(m) ? 'primary muscle' : props.secondary.includes(m) ? 'secondary muscle' : 'not worked in this exercise'
  return { m, text: `${label(m)} · ${region(m)} · ${role}` }
})

watch(
  () => [v.engine.value, props.primary, props.secondary, v.highlight.value, v.selected.value] as const,
  ([e, primary, secondary, on, selected]) => e?.setHighlight({ primary: [...primary], secondary: [...secondary], on, selected }),
  { immediate: true, deep: true },
)
const pick = (m: string) => (v.selected.value = v.selected.value === m ? null : m)
</script>

<template>
  <div class="flex flex-col gap-1.5">
    <div class="flex flex-wrap items-center gap-1.5" role="group" aria-label="Muscles worked">
      <button class="chip" :aria-pressed="v.highlight.value" @click="v.highlight.value = !v.highlight.value">
        <span class="ms text-[17px]">{{ v.highlight.value ? 'visibility' : 'visibility_off' }}</span>Muscles
      </button>
      <button
        v-for="r in rows"
        :key="r.m"
        class="chip mu"
        :class="{ sel: v.selected.value === r.m }"
        :aria-pressed="v.selected.value === r.m"
        :aria-label="`${label(r.m)}, ${region(r.m)}, ${r.role.toLowerCase()}`"
        :disabled="!v.highlight.value"
        @click="pick(r.m)"
      >
        <i class="dot" :class="r.role === 'Primary' ? 'p' : 's'" />{{ label(r.m) }}<span class="rg">{{ region(r.m) }}</span>
      </button>
    </div>
    <p class="m-0 min-h-[1.3em] text-[.78em] text-text2" aria-live="polite">
      <template v-if="sel">{{ sel.text }}</template>
      <template v-else-if="v.highlight.value"><i class="dot p" /> primary <i class="dot s ml-2" /> secondary · tap a muscle for its name</template>
    </p>
  </div>
</template>

<style scoped>
.dot {
  display: inline-block;
  width: 9px;
  height: 9px;
  margin-right: 5px;
  border-radius: 50%;
  vertical-align: 0;
}
.dot.p {
  background: var(--accent);
}
.dot.s {
  background: color-mix(in oklch, var(--accent) 42%, var(--bg));
}
.rg {
  margin-left: 5px;
  color: var(--text3);
  font-size: 0.86em;
}
.mu.sel {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}
.mu:disabled {
  opacity: 0.45;
}
</style>
