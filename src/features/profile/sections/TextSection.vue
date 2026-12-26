<script setup lang="ts">
/**
 * Sections of written content: About (intro + focus areas), At a glance (label and value),
 * Learning goals, Interests and custom sections. Each line is edited where it is.
 */
import { computed } from 'vue'
import { useUi } from '@/stores/ui'
import InlineField from '../InlineField.vue'
import { useProfileCtx } from '../context'
import { addItem, moveItem, patchItem, patchSection, removeItem } from '../mutations'
import { useProfile } from '../store'
import type { Item, Section } from '../types'

const props = defineProps<{ section: Section }>()
const store = useProfile()
const ui = useUi()
const ctx = useProfileCtx()
const glance = computed(() => props.section.kind === 'glance')
const hasBody = computed(() => props.section.kind !== 'glance')
const itemNoun = computed(() => ({ about: 'focus area', glance: 'fact', learning: 'goal', interests: 'interest' } as Record<string, string>)[props.section.kind] ?? 'item')
const sid = () => props.section.id

function itemMenu(ev: MouseEvent, it: Item, i: number) {
  ui.openMenu(ev, [
    { icon: it.visibility === 'public' ? 'visibility_off' : 'visibility', label: it.visibility === 'public' ? 'Hide from the public' : 'Show on the public profile', run: () => store.commit((d) => patchItem(d, sid(), it.id, { visibility: it.visibility === 'public' ? 'private' : 'public' })) },
    { icon: 'arrow_upward', label: 'Move up', disabled: i === 0, run: () => store.commit((d) => moveItem(d, sid(), it.id, -1)) },
    { icon: 'arrow_downward', label: 'Move down', disabled: i === props.section.items.length - 1, run: () => store.commit((d) => moveItem(d, sid(), it.id, 1)) },
    { sep: true },
    { icon: 'delete', label: 'Delete', danger: true, run: () => ui.open('profileConfirm', { title: `Delete this ${itemNoun.value}?`, body: it.title || it.body.slice(0, 80), action: 'Delete', run: () => store.commit((d) => removeItem(d, sid(), it.id)) }) },
  ])
}
const add = () => store.commit((d) => addItem(d, sid(), glance.value ? 'label' : `New ${itemNoun.value}`))
</script>

<template>
  <div class="flex flex-col gap-3">
    <InlineField
      v-if="hasBody"
      :value="section.body"
      label="Text"
      :edit-key="`body-${section.id}`"
      multiline
      :placeholder="section.kind === 'about' ? 'Introduce yourself' : 'Write something'"
      @save="(v) => store.commit((d) => patchSection(d, section.id, { body: v }))"
    >
      <p class="m-0 max-w-[68ch] whitespace-pre-line leading-relaxed" :class="section.kind === 'about' ? 'pf-lede' : ''">{{ section.body }}</p>
    </InlineField>

    <dl v-if="glance" class="pf-glance m-0 grid gap-x-4 gap-y-2.5">
      <div v-for="(it, i) in section.items" :key="it.id" class="pf-glance-row group/i relative contents" :class="it.visibility === 'private' ? 'pf-private' : ''">
        <dt class="text-[.8em] text-text2">
          <InlineField :value="it.title" label="Label" :edit-key="`it-k-${it.id}`" inline @save="(v) => store.commit((d) => patchItem(d, section.id, it.id, { title: v }))">{{ it.title }}</InlineField>
        </dt>
        <dd class="m-0 flex min-w-0 items-start gap-1 font-[560]">
          <InlineField class="min-w-0 flex-1" :value="it.body" label="Value" :edit-key="`it-v-${it.id}`" @save="(v) => store.commit((d) => patchItem(d, section.id, it.id, { body: v }))">{{ it.body }}</InlineField>
          <button v-if="ctx.editable.value" type="button" class="icon-btn pf-pencil-static -my-1 !h-7 !w-7" :aria-label="`Actions for ${it.title}`" @click="itemMenu($event, it, i)"><span class="ms text-[18px]">more_horiz</span></button>
        </dd>
      </div>
    </dl>

    <ul v-else-if="section.items.length" class="m-0 grid list-none gap-2 p-0" :class="section.kind === 'about' ? 'sm:grid-cols-3' : section.kind === 'interests' ? 'flex flex-wrap' : ''">
      <li v-for="(it, i) in section.items" :key="it.id" class="pf-item group/i relative flex flex-col gap-1 rounded-r2" :class="[section.kind === 'interests' ? 'pf-item-chip' : '', it.visibility === 'private' ? 'pf-private' : '']">
        <div class="flex items-start gap-1">
          <InlineField class="min-w-0 flex-1" :value="it.title" label="Title" :edit-key="`it-t-${it.id}`" @save="(v) => store.commit((d) => patchItem(d, section.id, it.id, { title: v }))">
            <span class="font-[640]">{{ it.title }}</span>
          </InlineField>
          <button v-if="ctx.editable.value" type="button" class="icon-btn pf-pencil-static -my-1 !h-7 !w-7" :aria-label="`Actions for ${it.title || itemNoun}`" @click="itemMenu($event, it, i)"><span class="ms text-[18px]">more_horiz</span></button>
        </div>
        <InlineField v-if="section.kind !== 'interests'" :value="it.body" label="Description" :edit-key="`it-b-${it.id}`" multiline @save="(v) => store.commit((d) => patchItem(d, section.id, it.id, { body: v }))">
          <span class="text-[.88em] leading-relaxed text-text2">{{ it.body }}</span>
        </InlineField>
        <InlineField v-if="section.kind === 'about'" :value="it.tag" label="Tags" :edit-key="`it-g-${it.id}`" placeholder="Add tags" @save="(v) => store.commit((d) => patchItem(d, section.id, it.id, { tag: v }))">
          <span class="text-[.76em] text-text3">{{ it.tag }}</span>
        </InlineField>
      </li>
    </ul>
    <button v-if="ctx.editable.value" type="button" class="btn btn-quiet self-start" @click="add"><span class="ms text-[18px]">add</span>Add {{ itemNoun }}</button>
  </div>
</template>
