<script setup lang="ts">
/** Confirm a destructive profile change (never window.confirm). */
import { ref } from 'vue'
import MiniDialog from '@/features/integrations/MiniDialog.vue'
import { useUi } from '@/stores/ui'

const props = defineProps<{ title: string; body?: string; action?: string; run: () => unknown }>()
const ui = useUi()
const busy = ref(false)
async function go() {
  busy.value = true
  try {
    await props.run()
  } finally {
    busy.value = false
    ui.close('profileConfirm')
  }
}
</script>

<template>
  <MiniDialog name="profileConfirm" :label="title" role="alertdialog" :scroll="false">
    <span class="text-[1.05em] font-[680]">{{ title }}</span>
    <span v-if="body" class="text-[.88em] leading-normal text-text2">{{ body }}</span>
    <div class="flex justify-end gap-2">
      <button class="btn btn-quiet" @click="ui.close('profileConfirm')">Cancel</button>
      <button class="btn btn-danger" :disabled="busy" @click="go">{{ action || 'Delete' }}</button>
    </div>
  </MiniDialog>
</template>
