<script setup lang="ts">
/** Library: every scanned item, by category, with search, filters and sorting done by Aureon. */
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import MenuSelect from '@/components/ui/MenuSelect.vue'
import type { DiskId, StorageCategory, StorageItemsPage, StorageItemsQuery } from '@/services/storage.types'
import ItemBrowser from './ItemBrowser.vue'
import { CATEGORIES, fmtBytes } from './format'
import { useStorage } from './store'

const st = useStorage()
const f = reactive({ q: '', category: '', disk: '', service: st.presetService, state: '', unused: '', min: '', sort: 'size:desc' })
st.presetService = ''

// typing waits for a pause; everything else applies at once
const q = ref('')
let t: ReturnType<typeof setTimeout> | undefined
watch(
  () => f.q,
  (v) => {
    clearTimeout(t)
    t = setTimeout(() => (q.value = v.trim()), 300)
  },
)
onBeforeUnmount(() => clearTimeout(t))

const MB = 1024 ** 2
const query = computed<StorageItemsQuery>(() => {
  const [sort, order] = f.sort.split(':') as ['size' | 'modified' | 'name', 'asc' | 'desc']
  return {
    q: q.value || undefined,
    category: f.category || undefined,
    disk: (f.disk || undefined) as DiskId | undefined,
    service: f.service || undefined,
    state: (f.state || undefined) as 'eligible' | 'protected' | undefined,
    unused_days: f.unused ? Number(f.unused) : undefined,
    min_bytes: f.min ? Number(f.min) : undefined,
    sort,
    order,
  }
})

const reported = ref<StorageCategory[]>([])
const extraServices = ref<string[]>([])
function onLoaded(p: StorageItemsPage) {
  reported.value = p.categories
  extraServices.value = [...new Set([...extraServices.value, ...p.items.map((i) => i.service).filter((s): s is string => !!s)])]
}
/** the contract's categories, plus any this build doesn't know yet */
const cats = computed(() => {
  const by = new Map(reported.value.map((c) => [c.id, c]))
  const known = CATEGORIES.map((c) => ({ ...c, label: by.get(c.id)?.label ?? c.label, got: by.get(c.id) }))
  const extra = reported.value.filter((c) => !CATEGORIES.some((k) => k.id === c.id)).map((c) => ({ id: c.id, label: c.label, icon: 'folder', got: c }))
  return [...known, ...extra]
})

const DISKS = [{ value: '', label: 'Both disks' }, { value: 'ssd', label: 'SSD' }, { value: 'hdd', label: 'HDD' }]
const STATES = [{ value: '', label: 'All items' }, { value: 'eligible', label: 'Can be cleaned' }, { value: 'protected', label: 'Protected' }]
const UNUSED = [{ value: '', label: 'Any age' }, ...[30, 90, 180, 365].map((d) => ({ value: String(d), label: `Unused ${d} days` }))]
const SIZES = [
  { value: '', label: 'Any size' },
  { value: String(10 * MB), label: 'Over 10 MiB' },
  { value: String(100 * MB), label: 'Over 100 MiB' },
  { value: String(1024 * MB), label: 'Over 1 GiB' },
  { value: String(10 * 1024 * MB), label: 'Over 10 GiB' },
]
const SORTS = [
  { value: 'size:desc', label: 'Largest first' },
  { value: 'size:asc', label: 'Smallest first' },
  { value: 'modified:asc', label: 'Oldest first' },
  { value: 'modified:desc', label: 'Newest first' },
  { value: 'name:asc', label: 'Name' },
]
const serviceOptions = computed(() => [
  { value: '', label: 'All services' },
  ...[...new Set([...st.services, ...extraServices.value, ...(f.service ? [f.service] : [])])].sort().map((s) => ({ value: s, label: s })),
])
const filtered = computed(() => !!(f.q || f.category || f.disk || f.service || f.state || f.unused || f.min))
function clear() {
  Object.assign(f, { q: '', category: '', disk: '', service: '', state: '', unused: '', min: '' })
  q.value = ''
}
</script>

<template>
  <div class="flex flex-col gap-3">
    <label class="flex h-11 items-center gap-2 rounded-xl bg-fill px-3">
      <span class="ms text-[19px] text-text3" aria-hidden="true">search</span>
      <input v-model="f.q" type="search" aria-label="Search files" placeholder="Search by name or path" autocomplete="off" spellcheck="false" class="min-w-0 flex-1 border-0 bg-transparent text-[16px]" />
    </label>

    <div v-roving role="radiogroup" aria-label="Category" class="flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
      <button type="button" role="radio" class="chip flex-none" :class="{ '!bg-accent-soft !text-accent': !f.category }" :aria-checked="!f.category" @click="f.category = ''">All</button>
      <button
        v-for="c in cats"
        :key="c.id"
        type="button"
        role="radio"
        class="chip flex-none"
        :class="{ '!bg-accent-soft !text-accent': f.category === c.id }"
        :aria-checked="f.category === c.id"
        :data-category="c.id"
        @click="f.category = c.id"
      >
        <span class="ms text-[16px]" aria-hidden="true">{{ c.icon }}</span>{{ c.label }}<span v-if="c.got" class="font-normal">{{ c.got.count.toLocaleString('en-US') }} · {{ fmtBytes(c.got.bytes) }}</span>
      </button>
    </div>

    <div class="flex flex-wrap gap-1.5">
      <MenuSelect v-model="f.disk" variant="chip" label="Disk" :options="DISKS" />
      <MenuSelect v-model="f.service" variant="chip" label="Service" :options="serviceOptions" />
      <MenuSelect v-model="f.state" variant="chip" label="State" :options="STATES" />
      <MenuSelect v-model="f.unused" variant="chip" label="Age" :options="UNUSED" />
      <MenuSelect v-model="f.min" variant="chip" label="Size" :options="SIZES" />
      <MenuSelect v-model="f.sort" variant="chip" label="Sort" :options="SORTS" />
      <button v-if="filtered" type="button" class="chip" data-test="clear-filters" @click="clear"><span class="ms text-[16px]" aria-hidden="true">close</span>Clear filters</button>
    </div>

    <ItemBrowser :query="query" :empty="filtered ? 'Nothing matches these filters.' : 'The scan found no items.'" @loaded="onLoaded" />
  </div>
</template>
