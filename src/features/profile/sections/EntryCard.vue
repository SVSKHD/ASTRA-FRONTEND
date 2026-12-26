<script setup lang="ts">
/**
 * One entry in a portfolio card. Collapsed it reads as title, org, role and dates; expanded it
 * shows highlights, facts, how it works, links, images and related entries. The owner
 * double-clicks (or presses Enter, or uses its menu) to edit it in place.
 */
import { computed, ref } from 'vue'
import { useUi } from '@/stores/ui'
import EntryEditor from '../EntryEditor.vue'
import { useProfileCtx } from '../context'
import { fmtRange, trackOf } from '../doc'
import { moveEntry, putEntry, removeEntry } from '../mutations'
import { useProfile } from '../store'
import type { Entry } from '../types'

const props = withDefaults(defineProps<{ entry: Entry; sectionId: string; showcase?: boolean; index: number; count: number; vt?: boolean }>(), { showcase: false, vt: false })
const store = useProfile()
const ui = useUi()
const ctx = useProfileCtx()
const open = ref(props.showcase)
const editing = ref(false)
const range = computed(() => fmtRange(props.entry))
const related = computed(() => props.entry.related.map((id) => store.shown?.entries.find((e) => e.id === id)).filter((e): e is Entry => !!e))
const hasMore = computed(() => {
  const e = props.entry
  return !!(e.summary || e.bullets.length || e.facts.length || e.flow.length || e.links.length || e.images.length || related.value.length)
})
/** shared with the timeline bar of the same entry, so switching views morphs one into the other */
const vtName = computed(() => (props.vt ? `pf-e-${props.entry.id}` : undefined))

function startEdit() {
  if (ctx.editable.value) editing.value = true
}
function save(e: Entry) {
  editing.value = false
  void store.commit((d) => putEntry(d, e))
}
function menu(ev: MouseEvent) {
  const e = props.entry
  ui.openMenu(ev, [
    { icon: 'edit', label: 'Edit', run: startEdit },
    { icon: e.visibility === 'public' ? 'visibility_off' : 'visibility', label: e.visibility === 'public' ? 'Hide from the public' : 'Show on the public profile', run: () => store.commit((d) => putEntry(d, { ...e, visibility: e.visibility === 'public' ? 'private' : 'public' })) },
    { icon: 'arrow_upward', label: 'Move up', disabled: props.index === 0, run: () => store.commit((d) => moveEntry(d, props.sectionId, e.id, -1)) },
    { icon: 'arrow_downward', label: 'Move down', disabled: props.index >= props.count - 1, run: () => store.commit((d) => moveEntry(d, props.sectionId, e.id, 1)) },
    { sep: true },
    { icon: 'delete', label: 'Delete', danger: true, run: () => ui.open('profileConfirm', { title: `Delete ${e.title}?`, body: 'It’s removed from the portfolio and the timeline, and from entries related to it.', action: 'Delete', run: () => store.commit((d) => removeEntry(d, e.id)) }) },
  ])
}
function jump(id: string) {
  const el = document.getElementById(`pf-entry-${id}`)
  el?.scrollIntoView({ behavior: ctx.still.value ? 'auto' : 'smooth', block: 'center' })
  el?.focus({ preventScroll: true })
}
</script>

<template>
  <EntryEditor v-if="editing" :entry="entry" :edit-key="`entry-${entry.id}`" @save="save" @cancel="editing = false" />
  <article
    v-else
    :id="`pf-entry-${entry.id}`"
    class="pf-entry group/e relative rounded-r2"
    :class="[showcase ? 'pf-entry-show' : '', ctx.editable.value ? 'pf-field-on' : '', entry.visibility === 'private' ? 'pf-private' : '']"
    :tabindex="ctx.editable.value ? 0 : -1"
    :aria-label="ctx.editable.value ? `${entry.title}. Press Enter to edit.` : undefined"
    :data-touch="ctx.touchEdit.value || undefined"
    @dblclick="startEdit"
    @keydown.enter.self.prevent="startEdit"
  >
    <div class="flex items-start gap-3">
      <img v-if="entry.logo" :src="store.img(entry.logo)" alt="" class="mt-0.5 h-10 w-10 flex-none rounded-[12px] object-cover" loading="lazy" />
      <span v-else class="pf-mono mt-0.5 flex h-10 w-10 flex-none items-center justify-center rounded-[12px]" :style="{ '--h': `var(--pf-${entry.kind})` }" aria-hidden="true">
        <span class="ms text-[20px]">{{ trackOf(entry.kind).icon }}</span>
      </span>
      <div class="min-w-0 flex-1">
        <h4 class="pf-entry-title m-0" :style="{ viewTransitionName: vtName }">{{ entry.title }}</h4>
        <p v-if="entry.org || entry.role" class="m-0 mt-0.5 text-[.86em] text-text2">
          <span v-if="entry.role">{{ entry.role }}</span><span v-if="entry.role && entry.org">, </span><span v-if="entry.org">{{ entry.org }}</span>
        </p>
        <p v-if="range" class="m-0 mt-0.5 flex items-center gap-1.5 text-[.8em] tabular-nums text-text3">
          <span v-if="entry.ongoing" class="pf-live" aria-hidden="true" />{{ range }}
        </p>
      </div>
      <div class="flex flex-none items-center gap-0.5">
        <span v-if="entry.visibility === 'private'" class="chip !h-6 !text-[.72em]" title="Only you see this">Private</span>
        <button v-if="hasMore && !showcase" type="button" class="icon-btn" :aria-expanded="open" :aria-label="open ? `Show less about ${entry.title}` : `Show more about ${entry.title}`" @click="open = !open">
          <span class="ms text-[20px] transition-transform duration-300" :style="{ transform: open ? 'rotate(180deg)' : 'none' }">expand_more</span>
        </button>
        <button v-if="ctx.editable.value" type="button" class="icon-btn pf-pencil-static" :aria-label="`Actions for ${entry.title}`" @click="menu"><span class="ms text-[20px]">more_horiz</span></button>
      </div>
    </div>

    <div class="pf-reveal" :data-open="open || undefined">
      <div class="min-h-0 overflow-hidden">
        <div class="pf-show-grid pt-3">
          <div class="pf-show-col">
            <p v-if="entry.summary" class="m-0 max-w-[68ch] text-[.94em] leading-relaxed">{{ entry.summary }}</p>
            <ul v-if="entry.bullets.length" class="m-0 flex max-w-[72ch] flex-col gap-1.5 pl-4 text-[.92em] leading-relaxed marker:text-text3">
              <li v-for="(b, i) in entry.bullets" :key="i">{{ b }}</li>
            </ul>
            <div v-if="entry.links.length || related.length" class="flex flex-wrap items-center gap-1.5">
              <a v-for="l in entry.links" :key="l.id" :href="l.url" target="_blank" rel="noopener noreferrer" class="chip no-underline">
                <span class="ms text-[16px]" aria-hidden="true">open_in_new</span>{{ l.label }}
              </a>
              <button v-for="r in related" :key="r.id" type="button" class="chip" :aria-label="`Related: ${r.title}`" @click="jump(r.id)">
                <span class="ms text-[16px]" aria-hidden="true">link</span>{{ r.title }}
              </button>
            </div>
          </div>
          <div v-if="entry.facts.length || entry.flow.length || entry.tech.length || entry.images.length" class="pf-show-col">
            <div v-if="entry.facts.length" class="flex flex-wrap gap-x-6 gap-y-3">
              <div v-for="f in entry.facts" :key="f.k + f.v" class="flex min-w-0 flex-col" :class="f.v.length > 12 ? 'basis-full' : ''">
                <span class="pf-fact-v tabular-nums" :class="f.v.length > 12 ? 'pf-fact-long' : ''">{{ f.v }}</span>
                <span class="text-[.76em] text-text2">{{ f.k }}</span>
              </div>
            </div>
            <figure v-if="entry.flow.length" class="m-0">
              <figcaption class="mb-2 text-[.78em] font-[620] text-text2">{{ entry.flow_label || 'How it works' }}</figcaption>
              <ol class="pf-flow m-0 flex list-none flex-wrap items-stretch gap-y-2 p-0">
                <li v-for="(s, i) in entry.flow" :key="i" class="pf-flow-step" :style="{ '--i': i }">
                  <span class="block text-[.84em] font-[620]">{{ s.label }}</span>
                  <span v-if="s.tech" class="block text-[.74em] text-text2">{{ s.tech }}</span>
                </li>
              </ol>
            </figure>
            <div v-if="entry.tech.length" class="flex flex-wrap gap-1.5">
              <span v-for="t in entry.tech" :key="t" class="pf-tag">{{ t }}</span>
            </div>
            <div v-if="entry.images.length" class="flex gap-2 overflow-x-auto pb-1" role="list" aria-label="Images">
              <img v-for="id in entry.images" :key="id" role="listitem" :src="store.img(id)" alt="" loading="lazy" class="h-36 flex-none rounded-r2 object-cover" />
            </div>
          </div>
        </div>
      </div>
    </div>
  </article>
</template>
