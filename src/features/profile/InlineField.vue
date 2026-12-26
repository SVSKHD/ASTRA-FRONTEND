<script setup lang="ts">
/**
 * One editable value shown in place. The owner double-clicks it (or presses Enter on it, or taps
 * its edit button on a touch screen) and it turns into its own editor. Saving reports the real
 * outcome from Aureon next to the field: Saving, Saved, or Not saved.
 */
import { computed, ref, watch } from 'vue'
import EditFrame from './EditFrame.vue'
import { useProfileCtx } from './context'
import { useProfile } from './store'

const props = withDefaults(
  defineProps<{
    value: string
    label: string
    editKey: string
    multiline?: boolean
    /** one value per line (roles, bullets...) */
    list?: boolean
    placeholder?: string
    validate?: (v: string) => string
    max?: number
    inline?: boolean
  }>(),
  { multiline: false, list: false, placeholder: '', validate: () => '', max: 4000, inline: false },
)
const emit = defineEmits<{ save: [value: string] }>()
const ctx = useProfileCtx()
const store = useProfile()
const editing = ref(false)
const draft = ref('')
const outcome = ref<'' | 'saving' | 'saved' | 'failed'>('')
const error = computed(() => (draft.value.length > props.max ? `Keep it under ${props.max} characters.` : props.validate(draft.value)))
const dirty = computed(() => editing.value && draft.value !== props.value)
const empty = computed(() => !props.value.trim())

function start() {
  if (!ctx.editable.value || editing.value) return
  draft.value = props.value
  editing.value = true
}
async function save() {
  if (error.value) return
  editing.value = false
  if (draft.value === props.value) return
  outcome.value = 'saving'
  emit('save', props.list ? draft.value.split('\n').map((s) => s.trim()).filter(Boolean).join('\n') : draft.value.trim())
  await Promise.resolve()
  await store.settled()
  outcome.value = store.save.state === 'saved' ? 'saved' : 'failed'
  if (outcome.value === 'saved') setTimeout(() => outcome.value === 'saved' && (outcome.value = ''), 1800)
}
function onKey(e: KeyboardEvent) {
  if (e.key === 'Enter' && !props.multiline && !props.list) {
    e.preventDefault()
    void save()
  }
}
// a failed save that later goes through (Retry, or the next change) clears this field's warning
watch(
  () => store.save.state,
  (st) => {
    if (outcome.value !== 'failed' || st !== 'saved') return
    outcome.value = 'saved'
    setTimeout(() => outcome.value === 'saved' && (outcome.value = ''), 1800)
  },
)
defineExpose({ start })
</script>

<template>
  <EditFrame v-if="editing" :edit-key="editKey" :dirty="dirty" :error="error" :label="`Edit ${label}`" compact @save="save" @cancel="editing = false">
    <label class="label" :for="editKey">{{ label }}</label>
    <textarea
      v-if="multiline || list"
      :id="editKey"
      v-model="draft"
      class="field min-h-[96px] resize-y"
      :rows="list ? Math.max(3, draft.split('\n').length + 1) : 4"
      :placeholder="placeholder"
      :aria-invalid="!!error || undefined"
    />
    <input v-else :id="editKey" v-model="draft" class="field" :placeholder="placeholder" :aria-invalid="!!error || undefined" @keydown="onKey" />
    <span v-if="list" class="text-[.76em] text-text3">One per line.</span>
  </EditFrame>
  <component
    :is="inline ? 'span' : 'div'"
    v-else-if="!empty || ctx.editable.value"
    class="pf-field group/f relative"
    :class="[ctx.editable.value ? 'pf-field-on' : '', inline ? 'inline' : 'block']"
    :tabindex="ctx.editable.value ? 0 : undefined"
    :role="ctx.editable.value ? 'button' : undefined"
    :aria-label="ctx.editable.value ? `${label}: ${value || 'empty'}. Press Enter to edit.` : undefined"
    :data-touch="ctx.touchEdit.value || undefined"
    @dblclick="start"
    @keydown.enter.self.prevent="start"
  >
    <slot v-if="!empty" />
    <span v-else class="pf-empty">{{ placeholder || `Add ${label.toLowerCase()}` }}</span>
    <button
      v-if="ctx.editable.value"
      type="button"
      class="pf-pencil icon-btn"
      :aria-label="`Edit ${label}`"
      tabindex="-1"
      @click.stop="start"
    >
      <span class="ms text-[16px]">edit</span>
    </button>
    <span v-if="outcome" class="pf-outcome" :data-o="outcome" role="status">
      {{ outcome === 'saving' ? 'Saving…' : outcome === 'saved' ? 'Saved' : 'Not saved' }}
    </span>
  </component>
</template>
