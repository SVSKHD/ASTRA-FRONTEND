<script setup lang="ts">
/**
 * A paged list of stored items for one query, with multi-select. Used by the library and by the
 * cleanup lists. Changing the query clears the selection, so nothing hidden stays ticked; paging
 * keeps it. Every action goes through the review dialog.
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { isEmptyList, idle, load, loading, type LoadState } from '@/features/observatory/contracts'
import { storageService } from '@/services/storage'
import type { StorageItem, StorageItemsPage, StorageItemsQuery } from '@/services/storage.types'
import { useUi } from '@/stores/ui'
import ItemRow from './ItemRow.vue'
import SelectionBar from './SelectionBar.vue'
import StateBox from './StateBox.vue'
import { commonActions, fmtBytes, selectable } from './format'
import { useStorage } from './store'

const PAGE = 50
const props = withDefaults(defineProps<{ query: StorageItemsQuery; empty?: string }>(), { empty: 'Nothing matches.' })
const emit = defineEmits<{ loaded: [page: StorageItemsPage] }>()
const ui = useUi()
const st = useStorage()

const state = ref<LoadState<StorageItemsPage>>(idle())
const offset = ref(0)
const selected = ref(new Map<string, StorageItem>())
const page = computed(() => (state.value.status === 'ready' ? state.value.data : null))
const refreshing = ref(false)
let ctl: AbortController | undefined

async function read() {
  ctl?.abort()
  const mine = (ctl = new AbortController())
  if (state.value.status !== 'ready') state.value = loading()
  refreshing.value = true
  const next = await load(
    async () => {
      const p = await storageService.items({ ...props.query, limit: PAGE, offset: offset.value }, mine.signal)
      if (mine === ctl) emit('loaded', p)
      return p
    },
    isEmptyList,
  )
  if (mine !== ctl) return
  refreshing.value = false
  // the last page can empty out after a cleanup
  if (next.status === 'empty' && offset.value > 0) {
    offset.value = Math.max(0, offset.value - PAGE)
    return void read()
  }
  state.value = next
}
onMounted(read)
onBeforeUnmount(() => {
  ctl?.abort()
  ctl = undefined
})
watch(
  () => JSON.stringify(props.query),
  () => {
    offset.value = 0
    selected.value = new Map()
    void read()
  },
)
watch(
  () => st.rev,
  () => {
    selected.value = new Map()
    void read()
  },
)
function go(by: number) {
  offset.value = Math.max(0, offset.value + by * PAGE)
  void read()
}

function toggle(i: StorageItem) {
  const m = new Map(selected.value)
  if (!m.delete(i.id)) m.set(i.id, i)
  selected.value = m
}
const pickable = computed(() => (page.value?.items ?? []).filter(selectable))
const pageOn = computed(() => pickable.value.length > 0 && pickable.value.every((i) => selected.value.has(i.id)))
function togglePage() {
  const m = new Map(selected.value)
  const on = !pageOn.value
  pickable.value.forEach((i) => (on ? m.set(i.id, i) : m.delete(i.id)))
  selected.value = m
}
const picked = computed(() => [...selected.value.values()])
const pickedSize = computed(() => {
  const known = picked.value.filter((i) => i.bytes != null)
  const sum = fmtBytes(known.length ? known.reduce((n, i) => n + i.bytes!, 0) : null)
  return known.length && known.length < picked.value.length ? `at least ${sum}` : sum
})
</script>

<template>
  <div class="flex flex-col gap-2">
    <StateBox :state="state" what="items" :empty="empty" @retry="read">
      <template v-if="page">
        <p v-if="page.truncated" class="m-0 rounded-r3 bg-fill px-3 py-2 text-[.8em]" role="note" data-test="truncated">The scan reached its file limit, so some files are missing from this list.</p>
        <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-text2">
          <button v-if="pickable.length" type="button" class="chip" :aria-pressed="pageOn" data-test="select-page" @click="togglePage">{{ pageOn ? 'Unselect this page' : 'Select this page' }}</button>
          <span class="text-[.8em]" data-test="total">{{ page.total.toLocaleString('en-US') }} {{ page.total === 1 ? 'item' : 'items' }} · {{ fmtBytes(page.total_bytes) }}</span>
          <span v-if="refreshing" class="text-[.8em]" role="status">Updating…</span>
        </div>
        <ul class="m-0 flex list-none flex-col p-0" aria-label="Items">
          <ItemRow v-for="i in page.items" :key="i.id" :item="i" :selected="selected.has(i.id)" @toggle="toggle(i)" @open="ui.open('storageItem', { item: i })" />
        </ul>
        <nav v-if="page.total > PAGE" class="flex items-center justify-center gap-3 text-[.82em] text-text2" aria-label="Pages">
          <button type="button" class="icon-btn" aria-label="Previous page" :disabled="offset === 0 || refreshing" @click="go(-1)"><span class="ms text-[20px]">chevron_left</span></button>
          <span data-test="range">{{ offset + 1 }}–{{ offset + page.items.length }} of {{ page.total.toLocaleString('en-US') }}</span>
          <button type="button" class="icon-btn" aria-label="Next page" :disabled="offset + page.items.length >= page.total || refreshing" @click="go(1)"><span class="ms text-[20px]">chevron_right</span></button>
        </nav>
      </template>
    </StateBox>
    <SelectionBar :count="picked.length" :actions="commonActions(picked)" :size="pickedSize" @act="(a) => st.request(a, [...selected.keys()])" @clear="selected = new Map()" />
  </div>
</template>
