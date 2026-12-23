<script setup lang="ts">
/**
 * Collections: tick the ones a place belongs to (placeId), put several places into one
 * (placeIds), make a new one, or rename / delete one (collectionId).
 */
import { computed, ref } from 'vue'
import GlassDialog from '@/components/ui/GlassDialog.vue'
import CheckBox from '@/components/ui/CheckBox.vue'
import { useUi } from '@/stores/ui'
import { COLLECTION_ICONS } from '../labels'
import { usePlaces } from '../store'

const props = withDefaults(defineProps<{ placeId?: string; placeIds?: string[]; collectionId?: string }>(), { placeId: '', placeIds: () => [], collectionId: '' })
const ui = useUi()
const pl = usePlaces()
const p = computed(() => pl.place(props.placeId))
const editing = computed(() => (props.collectionId ? pl.collection(props.collectionId) : null))
const name = ref(editing.value?.name ?? '')
const icon = ref<string>(editing.value?.icon ?? 'bookmarks')
const busy = ref(false)
const err = ref('')

async function create() {
  if (!name.value.trim()) return void (err.value = 'Name the collection')
  busy.value = true
  const c = await pl.createCollection(name.value, icon.value)
  if (c && props.placeId) await pl.bulk('add_to_collection', [props.placeId], c.id)
  if (c && props.placeIds.length) await pl.bulk('add_to_collection', props.placeIds, c.id)
  busy.value = false
  if (c) {
    name.value = ''
    if (props.placeIds.length || !props.placeId) ui.close('placeCollections')
  }
}
async function rename() {
  if (!editing.value || !name.value.trim()) return
  await pl.patchCollection(editing.value, { name: name.value.trim(), icon: icon.value })
  ui.close('placeCollections')
}
function del() {
  if (editing.value) ui.open('placesConfirm', { kind: 'collection', id: editing.value.id })
}
</script>

<template>
  <GlassDialog name="placeCollections" :label="editing ? 'Edit collection' : 'Collections'" :subtitle="p?.name" icon="bookmarks" size="S">
    <template v-if="p && !editing">
      <p v-if="!pl.collections.length" class="m-0 text-text2">No collections yet. Make one below.</p>
      <CheckBox v-for="c in pl.collections" :key="c.id" :model-value="p.collection_ids.includes(c.id)" @update:model-value="(v: boolean) => pl.setInCollection(p!, c, v)">
        <span class="ms mr-1 align-middle text-[17px]">{{ c.icon ?? 'bookmarks' }}</span>{{ c.name }}
      </CheckBox>
    </template>
    <div class="flex flex-col gap-2" :class="{ 'border-t border-sep pt-3': p && !editing }">
      <label class="flex flex-col gap-1.5">
        <span class="label">{{ editing ? 'Name' : 'New collection' }}</span>
        <input v-model="name" class="field" placeholder="Temples, Weekend getaways…" autocomplete="off" @keydown.enter="editing ? rename() : create()" />
      </label>
      <div class="flex flex-wrap gap-1" role="radiogroup" aria-label="Icon">
        <button v-for="i in COLLECTION_ICONS" :key="i" class="icon-btn" role="radio" :aria-checked="icon === i" :aria-label="i.replace(/_/g, ' ')" :class="{ on: icon === i }" @click="icon = i"><span class="ms text-[19px]">{{ i }}</span></button>
      </div>
      <p v-if="err" role="alert" class="m-0 text-[.86em] text-bad">{{ err }}</p>
    </div>
    <template #footer="{ close }">
      <button v-if="editing" class="btn btn-danger" @click="del"><span class="ms text-[18px]">delete</span>Delete</button>
      <span v-else />
      <span class="flex gap-2">
        <button class="btn btn-quiet" @click="close">Done</button>
        <button v-if="editing" class="btn btn-primary" @click="rename">Save</button>
        <button v-else class="btn btn-primary" :disabled="busy || !name.trim()" @click="create">Create</button>
      </span>
    </template>
  </GlassDialog>
</template>

<style scoped>
.on {
  background: var(--accent-soft);
  color: var(--accent);
}
</style>
