<script setup lang="ts">
/**
 * One bento card: a section of the portfolio. The owner renames it in place (double-click the
 * title), and its toolbar drags, resizes, hides, collapses, duplicates and deletes it.
 */
import { computed, ref } from 'vue'
import { useUi } from '@/stores/ui'
import InlineField from './InlineField.vue'
import EntrySection from './sections/EntrySection.vue'
import LinksSection from './sections/LinksSection.vue'
import SkillConstellation from './sections/SkillConstellation.vue'
import TextSection from './sections/TextSection.vue'
import { useProfileCtx } from './context'
import { SECTION_ENTRIES, sectionIcon } from './doc'
import { duplicateSection, moveSection, patchSection, removeSection } from './mutations'
import { useProfile } from './store'
import type { Section, Size } from './types'

const props = defineProps<{ section: Section; index: number; count: number; dragging: boolean }>()
const emit = defineEmits<{ grab: [e: PointerEvent] }>()
const store = useProfile()
const ui = useUi()
const ctx = useProfileCtx()
const s = computed(() => props.section)
const body = computed(() => (SECTION_ENTRIES[s.value.kind] ? EntrySection : s.value.kind === 'skills' ? SkillConstellation : s.value.kind === 'links' ? LinksSection : TextSection))
const SIZES: { k: Size; l: string }[] = [
  { k: 's', l: 'Small' }, { k: 'm', l: 'Medium' }, { k: 'l', l: 'Large' }, { k: 'w', l: 'Full width' },
]
/** a visitor can open a section the owner collapsed, for themselves */
const peek = ref(false)
const open = computed(() => !s.value.collapsed || peek.value)
const set = (patch: Partial<Section>) => store.commit((d) => patchSection(d, s.value.id, patch))

function menu(ev: MouseEvent) {
  ui.openMenu(ev, [
    { head: 'Size' },
    ...SIZES.map((z) => ({ label: z.l, check: s.value.size === z.k, run: () => set({ size: z.k }) })),
    { sep: true },
    { icon: s.value.visibility === 'public' ? 'visibility_off' : 'visibility', label: s.value.visibility === 'public' ? 'Hide from the public' : 'Show on the public profile', run: () => set({ visibility: s.value.visibility === 'public' ? 'private' : 'public' }) },
    { icon: s.value.collapsed ? 'unfold_more' : 'unfold_less', label: s.value.collapsed ? 'Expand' : 'Collapse', run: () => set({ collapsed: !s.value.collapsed }) },
    { icon: 'arrow_back', label: 'Move earlier', disabled: props.index === 0, run: () => store.commit((d) => moveSection(d, s.value.id, -1)) },
    { icon: 'arrow_forward', label: 'Move later', disabled: props.index === props.count - 1, run: () => store.commit((d) => moveSection(d, s.value.id, 1)) },
    { icon: 'content_copy', label: 'Duplicate', run: () => store.commit((d) => void duplicateSection(d, s.value.id)) },
    { sep: true },
    {
      icon: 'delete', label: 'Delete section', danger: true,
      run: () => ui.open('profileConfirm', {
        title: `Delete the ${s.value.title} section?`,
        body: SECTION_ENTRIES[s.value.kind] ? 'Only the card goes; its entries stay on the timeline and in other sections.' : 'Its text and items are removed.',
        action: 'Delete',
        run: () => store.commit((d) => removeSection(d, s.value.id)),
      }),
    },
  ])
}
</script>

<template>
  <section
    class="pf-card glass relative flex min-w-0 flex-col gap-3 rounded-r1"
    :class="[`pf-size-${s.size}`, dragging ? 'pf-dragging' : '', s.visibility === 'private' ? 'pf-private-card' : '']"
    :data-card="s.id"
    :aria-labelledby="`pf-h-${s.id}`"
  >
    <header class="flex min-h-8 items-center gap-2">
      <span class="ms flex-none text-[20px] text-text3" aria-hidden="true">{{ sectionIcon(s.kind) }}</span>
      <InlineField class="min-w-0 flex-1" :value="s.title" label="Section title" :edit-key="`title-${s.id}`" @save="(v) => v && set({ title: v })">
        <h2 :id="`pf-h-${s.id}`" class="pf-card-title m-0 truncate">{{ s.title }}</h2>
      </InlineField>
      <span v-if="s.visibility === 'private'" class="chip !h-6 flex-none !text-[.72em]" title="Only you see this section">Private</span>
      <template v-if="ctx.editable.value">
        <button
          type="button"
          class="icon-btn pf-grip flex-none"
          :aria-label="`Drag to move ${s.title}. Use its menu to move with the keyboard.`"
          @pointerdown="emit('grab', $event)"
        >
          <span class="ms text-[20px]">drag_indicator</span>
        </button>
        <button type="button" class="icon-btn flex-none" :aria-label="`${s.title} options`" @click="menu"><span class="ms text-[20px]">more_horiz</span></button>
      </template>
      <button
        v-else-if="s.collapsed"
        type="button"
        class="icon-btn flex-none"
        :aria-expanded="open"
        :aria-label="open ? `Collapse ${s.title}` : `Show ${s.title}`"
        @click="peek = !peek"
      >
        <span class="ms text-[20px]">{{ open ? 'unfold_less' : 'unfold_more' }}</span>
      </button>
    </header>
    <div class="pf-reveal" :data-open="open || undefined">
      <div class="min-h-0 overflow-hidden">
        <component :is="body" :section="s" />
      </div>
    </div>
  </section>
</template>
