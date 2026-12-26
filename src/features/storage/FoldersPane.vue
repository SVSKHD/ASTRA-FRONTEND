<script setup lang="ts">
/**
 * Folders: the scanned libraries, one level at a time. Files open a preview; a folder can be
 * trashed only when the server says everything in it can be. Every action goes through the
 * review dialog.
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { idle, load, loading, type LoadState } from '@/features/observatory/contracts'
import { storageService } from '@/services/storage'
import type { StorageFolderPage, StorageItem } from '@/services/storage.types'
import { useUi } from '@/stores/ui'
import ItemRow from './ItemRow.vue'
import SelectionBar from './SelectionBar.vue'
import StateBox from './StateBox.vue'
import { commonActions, fmtBytes, selectable } from './format'
import { useStorage } from './store'

const PAGE = 100
const ui = useUi()
const st = useStorage()
const state = ref<LoadState<StorageFolderPage>>(idle())
const offset = ref(0)
const selected = ref(new Map<string, StorageItem>())
const page = computed(() => (state.value.status === 'ready' ? state.value.data : null))
let ctl: AbortController | undefined

async function read() {
  ctl?.abort()
  const mine = (ctl = new AbortController())
  selected.value = new Map()
  if (state.value.status !== 'ready') state.value = loading()
  const at = st.folder
  const next = await load(() => storageService.folder(at?.root, at?.path, { limit: PAGE, offset: offset.value }, mine.signal))
  if (mine !== ctl) return
  // the last page can empty out after a cleanup
  if (next.status === 'ready' && offset.value > 0 && !next.data.items.length) {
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
  () => st.folder,
  () => {
    offset.value = 0
    state.value = loading()
    void read()
  },
)
watch(() => st.rev, read)

function open(i: StorageItem) {
  if (i.kind === 'dir' && i.folder != null) st.folder = { root: i.root, path: i.folder }
  else ui.open('storageItem', { item: i })
}
/** Library, then each folder on the way down */
const crumbs = computed(() => {
  const at = st.folder
  if (!at) return []
  const parts = at.path ? at.path.split('/') : []
  // `aquakart:some-project` is one project of a library that has several
  const top = at.path === '' && page.value?.current ? page.value.current.name : at.root.split(':').pop()!
  return [{ name: top, path: '' }, ...parts.map((name, n) => ({ name, path: parts.slice(0, n + 1).join('/') }))]
})
function up() {
  const at = st.folder
  if (!at) return
  st.folder = at.path ? { root: at.root, path: at.path.split('/').slice(0, -1).join('/') } : null
}
function go(by: number) {
  offset.value = Math.max(0, offset.value + by * PAGE)
  void read()
}

function toggle(i: StorageItem) {
  const m = new Map(selected.value)
  if (!m.delete(i.id)) m.set(i.id, i)
  selected.value = m
}
const rows = computed(() => [...(page.value?.folders ?? []), ...(page.value?.items ?? [])])
const pickable = computed(() => (st.folder ? rows.value.filter(selectable) : []))
const allOn = computed(() => pickable.value.length > 0 && pickable.value.every((i) => selected.value.has(i.id)))
function toggleAll() {
  selected.value = allOn.value ? new Map() : new Map(pickable.value.map((i) => [i.id, i]))
}
const picked = computed(() => [...selected.value.values()])
const pickedSize = computed(() => {
  const known = picked.value.filter((i) => i.bytes != null)
  const sum = fmtBytes(known.length ? known.reduce((n, i) => n + i.bytes!, 0) : null)
  return known.length && known.length < picked.value.length ? `at least ${sum}` : sum
})
/** an open folder that is protected explains itself once, above its files */
const lock = computed(() => (st.folder?.path && page.value?.current?.protected ? page.value.current.protect_reason : null))
</script>

<template>
  <div class="flex flex-col gap-3">
    <nav v-if="st.folder" class="flex items-center gap-1" aria-label="Folder path">
      <button type="button" class="icon-btn flex-none" aria-label="Up one folder" data-tip="Up" data-test="up" @click="up"><span class="ms text-[20px]" aria-hidden="true">arrow_upward</span></button>
      <ol class="m-0 flex min-w-0 flex-1 list-none flex-wrap items-center gap-x-0.5 p-0 text-[.88em]">
        <li><button type="button" class="chip" data-test="crumb-all" @click="st.folder = null">All libraries</button></li>
        <li v-for="(c, n) in crumbs" :key="c.path" class="flex min-w-0 items-center">
          <span class="ms text-[16px] text-text3" aria-hidden="true">chevron_right</span>
          <b v-if="n === crumbs.length - 1" class="break-all px-1.5 font-[620]" aria-current="page">{{ c.name }}</b>
          <button v-else type="button" class="chip max-w-[220px]" :data-crumb="c.path" @click="st.folder = { root: st.folder!.root, path: c.path }"><span class="truncate">{{ c.name }}</span></button>
        </li>
      </ol>
    </nav>

    <StateBox :state="state" what="this folder" empty="Nothing here." @retry="read">
      <template v-if="page">
        <div v-if="page.shortcuts.length" class="flex flex-wrap gap-1.5" role="group" aria-label="Shortcuts">
          <button v-for="s in page.shortcuts" :key="`${s.root}/${s.path}`" type="button" class="chip" :data-shortcut="s.path" @click="st.folder = { root: s.root, path: s.path }">
            <span class="ms text-[16px]" aria-hidden="true">folder_special</span>{{ s.label }}
          </button>
        </div>
        <p v-if="page.truncated" class="m-0 rounded-r3 bg-fill px-3 py-2 text-[.8em]" role="note">The scan reached its file limit, so some files are missing here.</p>
        <p v-if="lock" class="m-0 flex gap-2 rounded-r3 bg-fill px-3 py-2 text-[.8em]" role="note" data-test="folder-lock"><span class="ms text-[16px] text-text2" aria-hidden="true">lock</span><span>This folder can’t be moved to the trash as a whole. {{ lock }}</span></p>
        <div v-if="page.current" class="flex flex-wrap items-center gap-x-3 gap-y-1 text-text2">
          <button v-if="pickable.length" type="button" class="chip" :aria-pressed="allOn" data-test="select-all" @click="toggleAll">{{ allOn ? 'Unselect all' : 'Select all' }}</button>
          <span class="text-[.8em]" data-test="folder-total">{{ (page.current.files ?? 0).toLocaleString('en-US') }} {{ page.current.files === 1 ? 'file' : 'files' }} · {{ fmtBytes(page.current.bytes) }}</span>
        </div>
        <ul v-if="rows.length" class="m-0 flex list-none flex-col p-0" aria-label="Folder contents">
          <ItemRow v-for="i in rows" :key="i.id" :item="i" :selected="selected.has(i.id)" @toggle="toggle(i)" @open="open(i)" />
        </ul>
        <p v-else class="m-0 py-6 text-center text-[.86em] text-text2" data-test="folder-empty">{{ st.folder ? 'No files are listed here.' : 'The scan found no libraries.' }}</p>
        <nav v-if="page.total > PAGE" class="flex items-center justify-center gap-3 text-[.82em] text-text2" aria-label="Pages">
          <button type="button" class="icon-btn" aria-label="Previous page" :disabled="offset === 0" @click="go(-1)"><span class="ms text-[20px]">chevron_left</span></button>
          <span>{{ offset + 1 }}–{{ offset + page.items.length }} of {{ page.total.toLocaleString('en-US') }} files</span>
          <button type="button" class="icon-btn" aria-label="Next page" :disabled="offset + page.items.length >= page.total" @click="go(1)"><span class="ms text-[20px]">chevron_right</span></button>
        </nav>
      </template>
    </StateBox>
    <SelectionBar :count="picked.length" :actions="commonActions(picked)" :size="pickedSize" @act="(a) => st.request(a, [...selected.keys()])" @clear="selected = new Map()" />
  </div>
</template>
