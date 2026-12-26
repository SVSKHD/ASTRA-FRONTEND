<script setup lang="ts">
/** The profile's links as a card (the same links as the hero). */
import { ref } from 'vue'
import LinksEditor from '../LinksEditor.vue'
import { useProfileCtx } from '../context'
import { setHero } from '../mutations'
import { useProfile } from '../store'
import { LINK_ICON } from '../doc'

const store = useProfile()
const ctx = useProfileCtx()
const editing = ref(false)
const start = () => ctx.editable.value && (editing.value = true)
</script>

<template>
  <LinksEditor v-if="editing" :links="store.shown?.hero.links ?? []" @save="(l) => { editing = false; store.commit((d) => setHero(d, { links: l })) }" @cancel="editing = false" />
  <div
    v-else
    class="pf-field relative flex flex-col gap-1"
    :class="ctx.editable.value ? 'pf-field-on' : ''"
    :tabindex="ctx.editable.value ? 0 : undefined"
    :aria-label="ctx.editable.value ? 'Links. Press Enter to edit.' : undefined"
    :data-touch="ctx.touchEdit.value || undefined"
    @dblclick="start"
    @keydown.enter.self.prevent="start"
  >
    <a v-for="l in store.shown?.hero.links ?? []" :key="l.id" :href="l.url" target="_blank" rel="noopener noreferrer" class="pf-link-row" :class="l.visibility === 'private' ? 'pf-private' : ''">
      <span class="ms text-[18px] text-text2" aria-hidden="true">{{ LINK_ICON[l.kind] }}</span>
      <span class="min-w-0 flex-1 truncate">{{ l.label }}</span>
      <span class="ms text-[16px] text-text3" aria-hidden="true">north_east</span>
    </a>
    <span v-if="!(store.shown?.hero.links.length)" class="pf-empty">{{ ctx.editable.value ? 'Add links' : '' }}</span>
    <button v-if="ctx.editable.value" type="button" class="pf-pencil icon-btn" aria-label="Edit links" tabindex="-1" @click.stop="start"><span class="ms text-[16px]">edit</span></button>
  </div>
</template>
