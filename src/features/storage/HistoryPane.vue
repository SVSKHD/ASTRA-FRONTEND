<script setup lang="ts">
/** Past operations: what was expected and what was actually freed. */
import { onMounted, ref, watch } from 'vue'
import OperationItems from './OperationItems.vue'
import StateBox from './StateBox.vue'
import { ACTION, OP_STATE, actualText, fmtAt, fmtBytes } from './format'
import { useStorage } from './store'

const st = useStorage()
onMounted(st.loadOperations)
watch(() => st.rev, st.loadOperations)
const open = ref<string | null>(null)
</script>

<template>
  <div class="flex flex-col gap-2">
    <button type="button" class="chip self-end" @click="st.loadOperations"><span class="ms text-[16px]" aria-hidden="true">refresh</span>Refresh</button>
    <StateBox :state="st.operations" what="the history" empty="Nothing has been cleaned up yet." @retry="st.loadOperations">
      <ul v-if="st.operations.status === 'ready'" class="m-0 flex list-none flex-col p-0" aria-label="Operations">
        <li v-for="o in st.operations.data" :key="o.id" class="border-b border-sep last:border-0" :data-operation="o.id">
          <button type="button" class="flex w-full cursor-pointer items-start gap-3 rounded-r3 border-0 bg-transparent px-1 py-2.5 text-left hover:bg-hover" :aria-expanded="open === o.id" @click="open = open === o.id ? null : o.id">
            <span class="ms text-[20px]" :style="{ color: OP_STATE[o.state].color }" aria-hidden="true">{{ OP_STATE[o.state].icon }}</span>
            <span class="flex min-w-0 flex-1 flex-col gap-0.5">
              <span class="text-[.92em] font-[600]">{{ ACTION[o.action].label }} · {{ o.items.length }} {{ o.items.length === 1 ? 'item' : 'items' }} · {{ OP_STATE[o.state].label }}</span>
              <span class="text-[.76em] text-text2">{{ fmtAt(o.created_at) }} · {{ o.requested_by ?? 'unknown' }}</span>
              <span class="text-[.8em]" data-test="freed"><span class="text-text2">Estimated {{ fmtBytes(o.estimated_bytes) }} · Freed</span> <b class="font-[640]">{{ actualText(o) }}</b></span>
            </span>
            <span class="ms text-[20px] text-text3" aria-hidden="true">{{ open === o.id ? 'expand_less' : 'expand_more' }}</span>
          </button>
          <OperationItems v-if="open === o.id" class="mb-2" :items="o.items" />
        </li>
      </ul>
    </StateBox>
  </div>
</template>
