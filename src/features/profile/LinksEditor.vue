<script setup lang="ts">
/** The profile's own links (GitHub, LinkedIn, email...), each public or private, in order. */
import { computed, ref } from 'vue'
import MenuSelect from '@/components/ui/MenuSelect.vue'
import SwitchToggle from '@/components/ui/SwitchToggle.vue'
import EditFrame from './EditFrame.vue'
import { allIds, clone, newId, urlError } from './doc'
import { useProfile } from './store'
import type { Link, LinkKind } from './types'

const props = defineProps<{ links: Link[] }>()
const emit = defineEmits<{ save: [links: Link[]]; cancel: [] }>()
const store = useProfile()
const rows = ref<Link[]>(clone(props.links))
const original = JSON.stringify(props.links)
const KINDS: { value: LinkKind; label: string; icon: string }[] = [
  { value: 'github', label: 'GitHub', icon: 'code' }, { value: 'linkedin', label: 'LinkedIn', icon: 'work' },
  { value: 'website', label: 'Website', icon: 'language' }, { value: 'email', label: 'Email', icon: 'mail' },
  { value: 'phone', label: 'Phone', icon: 'call' }, { value: 'x', label: 'X', icon: 'tag' },
  { value: 'youtube', label: 'YouTube', icon: 'smart_display' }, { value: 'other', label: 'Other', icon: 'link' },
]
const errs = computed(() => rows.value.map((l) => (l.url.trim() ? urlError(l.url) : 'Add the address.')))
const error = computed(() => (errs.value.some(Boolean) ? 'Check the links.' : ''))
const dirty = computed(() => JSON.stringify(rows.value) !== original)
function add() {
  const taken = [...(store.doc ? allIds(store.doc) : []), ...rows.value.map((r) => r.id)]
  rows.value.push({ id: newId('link', taken, 'link'), label: '', url: 'https://', kind: 'website', visibility: 'public' })
}
function move(i: number, by: -1 | 1) {
  const j = i + by
  if (j < 0 || j >= rows.value.length) return
  ;[rows.value[i], rows.value[j]] = [rows.value[j], rows.value[i]]
}
const save = () => !error.value && emit('save', rows.value.map((l) => ({ ...l, url: l.url.trim(), label: l.label.trim() || l.url.trim().replace(/^(https:\/\/|mailto:|tel:)/, '') })))
</script>

<template>
  <EditFrame edit-key="hero-links" :dirty="dirty" :error="error" label="Edit links" @save="save" @cancel="emit('cancel')">
    <div v-for="(l, i) in rows" :key="l.id" class="flex flex-col gap-2 border-b border-sep pb-2.5 last:border-0">
      <div class="grid grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] gap-2">
        <input v-model="l.label" class="field" placeholder="Label" :aria-label="`Link ${i + 1} label`" />
        <input v-model="l.url" class="field" placeholder="https://…" :aria-label="`Link ${i + 1} address`" :aria-invalid="!!errs[i] || undefined" />
      </div>
      <span v-if="errs[i]" class="text-[.78em] text-bad">{{ errs[i] }}</span>
      <div class="flex flex-wrap items-center gap-2">
        <MenuSelect :model-value="l.kind" :options="KINDS" :label="`Link ${i + 1} kind`" variant="chip" @update:model-value="(v) => (l.kind = v as LinkKind)" />
        <SwitchToggle :model-value="l.visibility === 'public'" label="Public" @update:model-value="(on) => (l.visibility = on ? 'public' : 'private')" />
        <span class="ml-auto flex">
          <button type="button" class="icon-btn" :disabled="i === 0" :aria-label="`Move ${l.label || 'link'} up`" @click="move(i, -1)"><span class="ms text-[18px]">arrow_upward</span></button>
          <button type="button" class="icon-btn" :disabled="i === rows.length - 1" :aria-label="`Move ${l.label || 'link'} down`" @click="move(i, 1)"><span class="ms text-[18px]">arrow_downward</span></button>
          <button type="button" class="icon-btn" :aria-label="`Remove ${l.label || 'link'}`" @click="rows.splice(i, 1)"><span class="ms text-[18px]">delete</span></button>
        </span>
      </div>
    </div>
    <button type="button" class="btn btn-quiet self-start" @click="add"><span class="ms text-[18px]">add_link</span>Add link</button>
  </EditFrame>
</template>
