<script setup lang="ts">
/**
 * The owner's toolbar: what is saved and what is published, Undo and Redo, add a section,
 * see the page exactly as visitors get it (filtered by Aureon), and publish.
 */
import { computed } from 'vue'
import SwitchToggle from '@/components/ui/SwitchToggle.vue'
import { useUi } from '@/stores/ui'
import { SECTION_TEMPLATES } from './doc'
import { addSection } from './mutations'
import { useProfile } from './store'

const props = defineProps<{ touch: boolean }>()
const touchEdit = defineModel<boolean>('touchEdit', { required: true })
const emit = defineEmits<{ leave: [] }>()
const store = useProfile()
const ui = useUi()

const status = computed(() => {
  switch (store.save.state) {
    case 'saving': return { icon: 'progress_activity', text: 'Saving…', tone: '' }
    case 'saved': return { icon: 'cloud_done', text: 'Saved', tone: 'ok' }
    case 'failed': return { icon: 'cloud_off', text: 'Not saved', tone: 'bad' }
    case 'stale': return { icon: 'sync_problem', text: 'Changed elsewhere', tone: 'bad' }
    default: return { icon: 'cloud_done', text: 'All changes saved', tone: '' }
  }
})
const pub = computed(() => (!store.hasPublished ? 'Not published' : store.hasUnpublished ? 'Unpublished changes' : 'Published'))
const mac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)

function add(ev: MouseEvent) {
  ui.openMenu(ev, [
    { head: 'Add a section' },
    ...SECTION_TEMPLATES.map((t) => ({ icon: t.icon, label: t.title === 'New section' ? 'Custom section' : t.title, run: () => store.commit((d) => void addSection(d, t.kind)) })),
    { sep: true },
    { icon: 'commit', label: 'GitHub activity', disabled: true, hint: 'Needs an Aureon update' },
    { icon: 'school', label: 'Learning progress', disabled: true, hint: 'Needs an Aureon update' },
  ])
}
function more(ev: MouseEvent) {
  ui.openMenu(ev, [
    { icon: 'open_in_new', label: 'Open the public page', run: () => window.open('/profile', '_blank', 'noopener') },
    { icon: 'link', label: 'Copy the public link', run: () => void navigator.clipboard?.writeText(`${location.origin}/profile`).then(() => ui.toast('Link copied')) },
    { sep: true },
    { icon: 'public_off', label: 'Unpublish', danger: true, disabled: !store.hasPublished, run: () => ui.open('profileConfirm', { title: 'Unpublish your profile?', body: 'Visitors see “This profile isn’t published” until you publish again. Your draft stays.', action: 'Unpublish', run: store.unpublish }) },
  ])
}
async function publish() {
  if (await store.publish()) ui.toast('Published')
}
</script>

<template>
  <div class="pf-owner glass-strong flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-r2 px-2.5 py-2" role="toolbar" aria-label="Profile editor">
    <button type="button" class="icon-btn" aria-label="Back to the workspace" data-tip="Back to the workspace" @click="emit('leave')"><span class="ms text-[20px]">arrow_back</span></button>
    <span class="flex items-center gap-1.5 text-[.82em] font-[600]" :class="status.tone === 'bad' ? 'text-bad' : 'text-text2'" role="status" aria-live="polite">
      <span class="ms text-[18px]" :class="store.save.state === 'saving' ? 'pf-spin' : ''" aria-hidden="true">{{ status.icon }}</span>{{ status.text }}
    </span>
    <button v-if="store.save.state === 'failed'" type="button" class="btn btn-quiet !h-8" @click="store.persist()">Retry</button>
    <button v-if="store.save.state === 'stale'" type="button" class="btn btn-quiet !h-8" @click="store.load(true)">Reload</button>
    <span class="chip !h-7 !text-[.76em]" :title="store.publishedAt ? `Last published ${new Date(store.publishedAt).toLocaleString()}` : undefined">{{ pub }}</span>
    <span class="ml-auto" />
    <button type="button" class="icon-btn" :disabled="!store.undoStack.length || store.preview" :aria-label="`Undo (${mac ? '⌘' : 'Ctrl'}+Z)`" :data-tip="`Undo (${mac ? '⌘' : 'Ctrl'}+Z)`" @click="store.undo()"><span class="ms text-[20px]">undo</span></button>
    <button type="button" class="icon-btn" :disabled="!store.redoStack.length || store.preview" :aria-label="`Redo (${mac ? '⇧⌘Z' : 'Ctrl+Y'})`" :data-tip="`Redo (${mac ? '⇧⌘Z' : 'Ctrl+Y'})`" @click="store.redo()"><span class="ms text-[20px]">redo</span></button>
    <button type="button" class="btn btn-quiet" :disabled="store.preview" @click="add"><span class="ms text-[18px]">add</span>Section</button>
    <span v-if="props.touch" class="flex items-center gap-1.5 text-[.82em] font-[600] text-text2" aria-hidden="true">Edit buttons</span>
    <SwitchToggle v-if="props.touch" v-model="touchEdit" label="Edit buttons" :disabled="store.preview" />
    <span class="flex items-center gap-1.5 text-[.82em] font-[600] text-text2" aria-hidden="true">Visitor view</span>
    <SwitchToggle :model-value="store.preview" label="Visitor view" :disabled="store.busy === 'preview'" @update:model-value="(on) => store.setPreview(on)" />
    <button type="button" class="btn btn-primary" :disabled="!store.hasUnpublished || store.busy === 'publish' || store.save.state === 'saving' || store.save.state === 'failed'" @click="publish">
      {{ store.busy === 'publish' ? 'Publishing…' : 'Publish' }}
    </button>
    <button type="button" class="icon-btn" aria-label="More" @click="more"><span class="ms text-[20px]">more_vert</span></button>
    <p v-if="store.save.message && store.save.state !== 'saving'" class="m-0 w-full text-[.8em] text-bad" role="alert">{{ store.save.message }}</p>
  </div>
</template>
