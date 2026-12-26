<script setup lang="ts">
/** The selected milestone, expanded from its bar: everything the entry holds, and its relations. */
import { computed } from 'vue'
import { useUi } from '@/stores/ui'
import { useProfileCtx } from '../context'
import { fmtRange, trackOf } from '../doc'
import { putEntry, removeEntry } from '../mutations'
import { useProfile } from '../store'
import type { Entry } from '../types'

const props = defineProps<{ entry: Entry }>()
const emit = defineEmits<{ close: []; select: [id: string] }>()
const store = useProfile()
const ui = useUi()
const ctx = useProfileCtx()
const e = computed(() => props.entry)
const related = computed(() => e.value.related.map((id) => store.shown?.entries.find((x) => x.id === id)).filter((x): x is Entry => !!x))
const edit = () => ui.open('profileEntry', { entryId: e.value.id })
function del() {
  ui.open('profileConfirm', {
    title: `Delete ${e.value.title}?`,
    body: 'It’s removed from the timeline and the portfolio.',
    action: 'Delete',
    run: async () => {
      await store.commit((d) => removeEntry(d, e.value.id))
      emit('close')
    },
  })
}
</script>

<template>
  <article class="pf-detail glass-strong relative flex flex-col gap-3 rounded-r2" :style="{ '--h': `var(--pf-${e.kind})`, viewTransitionName: 'pf-detail' }" :aria-labelledby="`pf-d-${e.id}`">
    <header class="flex items-start gap-3">
      <img v-if="e.logo" :src="store.img(e.logo)" alt="" class="h-12 w-12 flex-none rounded-[14px] object-cover" />
      <span v-else class="pf-mono flex h-12 w-12 flex-none items-center justify-center rounded-[14px]" aria-hidden="true"><span class="ms text-[22px]">{{ trackOf(e.kind).icon }}</span></span>
      <div class="min-w-0 flex-1">
        <p class="m-0 flex items-center gap-1.5 text-[.78em] font-[620] text-text2"><span class="pf-dot" aria-hidden="true" />{{ trackOf(e.kind).label }}<span v-if="e.visibility === 'private'" class="chip !h-5 !text-[.9em]">Private</span></p>
        <h3 :id="`pf-d-${e.id}`" class="pf-entry-title m-0 mt-0.5 text-[1.25em]">{{ e.title }}</h3>
        <p v-if="e.role || e.org" class="m-0 mt-0.5 text-[.9em] text-text2">{{ [e.role, e.org].filter(Boolean).join(', ') }}</p>
        <p class="m-0 mt-1 flex items-center gap-1.5 text-[.84em] tabular-nums text-text2">
          <span v-if="e.ongoing" class="pf-live" aria-hidden="true" />{{ fmtRange(e) || 'No dates yet' }}<span v-if="e.ongoing" class="text-text3">(ongoing)</span>
        </p>
      </div>
      <div class="flex flex-none gap-0.5">
        <template v-if="ctx.editable.value">
          <button type="button" class="icon-btn" :aria-label="`Edit ${e.title}`" @click="edit"><span class="ms text-[20px]">edit</span></button>
          <button type="button" class="icon-btn" :aria-label="e.visibility === 'public' ? 'Hide from the public' : 'Show on the public profile'" @click="store.commit((d) => putEntry(d, { ...e, visibility: e.visibility === 'public' ? 'private' : 'public' }))">
            <span class="ms text-[20px]">{{ e.visibility === 'public' ? 'visibility' : 'visibility_off' }}</span>
          </button>
          <button type="button" class="icon-btn" :aria-label="`Delete ${e.title}`" @click="del"><span class="ms text-[20px]">delete</span></button>
        </template>
        <button type="button" class="icon-btn" aria-label="Close details" @click="emit('close')"><span class="ms text-[20px]">close</span></button>
      </div>
    </header>
    <p v-if="e.summary" class="m-0 max-w-[70ch] leading-relaxed">{{ e.summary }}</p>
    <ul v-if="e.bullets.length" class="m-0 flex max-w-[72ch] flex-col gap-1 pl-4 text-[.92em] leading-relaxed">
      <li v-for="(b, i) in e.bullets" :key="i">{{ b }}</li>
    </ul>
    <div v-if="e.tech.length" class="flex flex-wrap gap-1.5"><span v-for="t in e.tech" :key="t" class="pf-tag">{{ t }}</span></div>
    <div v-if="e.images.length" class="flex gap-2 overflow-x-auto pb-1"><img v-for="id in e.images" :key="id" :src="store.img(id)" alt="" loading="lazy" class="h-32 flex-none rounded-r2 object-cover" /></div>
    <div v-if="e.links.length || related.length" class="flex flex-wrap gap-1.5">
      <a v-for="l in e.links" :key="l.id" :href="l.url" target="_blank" rel="noopener noreferrer" class="chip no-underline"><span class="ms text-[16px]" aria-hidden="true">open_in_new</span>{{ l.label }}</a>
      <button v-for="r in related" :key="r.id" type="button" class="chip" @click="emit('select', r.id)"><span class="ms text-[16px]" aria-hidden="true">link</span>{{ r.title }}</button>
    </div>
  </article>
</template>
