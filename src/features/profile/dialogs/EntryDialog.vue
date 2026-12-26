<script setup lang="ts">
/** Edit a timeline milestone: the same editor (and the same entry) as in the portfolio. */
import { computed } from 'vue'
import GlassDialog from '@/components/ui/GlassDialog.vue'
import { useUi } from '@/stores/ui'
import EntryEditor from '../EntryEditor.vue'
import { putEntry } from '../mutations'
import { useProfile } from '../store'
import type { Entry } from '../types'

const props = defineProps<{ entryId: string }>()
const ui = useUi()
const store = useProfile()
const entry = computed(() => store.doc?.entries.find((e) => e.id === props.entryId) ?? null)
function save(e: Entry) {
  void store.commit((d) => putEntry(d, e))
  ui.close('profileEntry')
}
function cancel() {
  ui.close('profileEntry')
}
</script>

<template>
  <GlassDialog name="profileEntry" :label="entry ? `Edit ${entry.title}` : 'Edit entry'" :title="entry?.title || 'Entry'" icon="edit_calendar" size="M" @close="store.editor(`dlg-${entryId}`, null)">
    <EntryEditor v-if="entry" :entry="entry" :edit-key="`dlg-${entryId}`" @save="save" @cancel="cancel" />
    <p v-else class="m-0 text-text2">This entry no longer exists.</p>
  </GlassDialog>
</template>
