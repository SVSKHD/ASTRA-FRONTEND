<script setup lang="ts">
/** A section that lists entries (experience, projects, businesses...). Projects lead with the featured one. */
import { computed, nextTick } from 'vue'
import EntryCard from './EntryCard.vue'
import { useProfileCtx } from '../context'
import { SECTION_ENTRIES, sectionEntries } from '../doc'
import { addEntry } from '../mutations'
import { useProfile } from '../store'
import type { Section } from '../types'

const props = defineProps<{ section: Section }>()
const store = useProfile()
const ctx = useProfileCtx()
const entries = computed(() => (store.shown ? sectionEntries(store.shown, props.section) : []))
/** only the first section of a kind names its entries for view transitions (names must be unique) */
const vt = computed(() => store.shown?.sections.find((x) => x.kind === props.section.kind)?.id === props.section.id)
const showcase = computed(() => props.section.kind === 'projects' || props.section.kind === 'businesses')
const lead = computed(() => (showcase.value ? entries.value.find((e) => e.featured) : undefined))
const rest = computed(() => entries.value.filter((e) => e !== lead.value))
const NEW: Record<string, string> = { work: 'New role', business: 'New business', project: 'New project', education: 'New course of study', certification: 'New certification', achievement: 'New achievement', research: 'New research' }

async function add() {
  const kind = SECTION_ENTRIES[props.section.kind]!
  let id = ''
  await store.commit((d) => {
    id = addEntry(d, kind, NEW[kind] ?? 'New entry')
  })
  await nextTick()
  const el = document.getElementById(`pf-entry-${id}`)
  el?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
}
</script>

<template>
  <div class="flex flex-col gap-2">
    <EntryCard v-if="lead" :key="lead.id" :entry="lead" :section-id="section.id" showcase :index="0" :count="entries.length" :vt="vt" />
    <div :class="showcase && rest.length > 1 ? 'pf-entry-grid' : 'flex flex-col gap-1'">
      <EntryCard v-for="e in rest" :key="e.id" :entry="e" :section-id="section.id" :index="entries.indexOf(e)" :count="entries.length" :vt="vt" />
    </div>
    <p v-if="!entries.length" class="m-0 text-[.9em] text-text2">{{ ctx.editable.value ? 'Nothing here yet.' : '' }}</p>
    <button v-if="ctx.editable.value" type="button" class="btn btn-quiet self-start" @click="add"><span class="ms text-[18px]">add</span>Add {{ section.title.toLowerCase() === 'experience' ? 'a role' : 'an entry' }}</button>
  </div>
</template>
