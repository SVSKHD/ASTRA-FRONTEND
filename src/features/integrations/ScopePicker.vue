<script setup lang="ts">
/** Toggle chips for music scopes; `allowed` limits the choice (a key within its client's scopes). */
import { computed } from 'vue'
import { MUSIC_SCOPES, scopeLabel } from './musicKeys'

const props = defineProps<{ allowed?: string[]; label: string }>()
const model = defineModel<string[]>({ required: true })
const opts = computed(() =>
  (props.allowed ?? MUSIC_SCOPES.map((s) => s.scope)).map((s) => ({ s, l: scopeLabel(s), hint: MUSIC_SCOPES.find((x) => x.scope === s)?.hint ?? '' })),
)
function toggle(s: string) {
  model.value = model.value.includes(s) ? model.value.filter((x) => x !== s) : [...model.value, s]
}
</script>

<template>
  <div role="group" :aria-label="label" class="flex flex-wrap gap-1.5">
    <button
      v-for="o in opts"
      :key="o.s"
      type="button"
      :aria-pressed="model.includes(o.s)"
      :data-tip="o.hint"
      :data-scope="o.s"
      class="flex h-[30px] cursor-pointer items-center gap-1 rounded-[15px] border-0 px-2.5 text-[.8em] font-[550]"
      :style="{ background: model.includes(o.s) ? 'var(--accent-soft)' : 'var(--fill)', color: model.includes(o.s) ? 'var(--accent)' : 'var(--text2)' }"
      @click="toggle(o.s)"
    >
      <span class="ms text-[15px]">{{ model.includes(o.s) ? 'check' : 'add' }}</span>{{ o.l }}
    </button>
  </div>
</template>
