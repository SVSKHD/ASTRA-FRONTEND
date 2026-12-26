<script setup lang="ts">
/**
 * Every field of one entry (a job, business, project, degree...) in one editor. The same editor
 * opens in place in a portfolio card and from a timeline milestone, so both views edit the same
 * record. Dates are typed as written (2021, 2021-06 or 2021-06-14) and checked as you type.
 */
import { computed, ref } from 'vue'
import CheckBox from '@/components/ui/CheckBox.vue'
import MenuSelect from '@/components/ui/MenuSelect.vue'
import SwitchToggle from '@/components/ui/SwitchToggle.vue'
import EditFrame from './EditFrame.vue'
import ImagePicker from './ImagePicker.vue'
import { TRACKS, clone, dateErrors, newId, urlError } from './doc'
import { useProfile } from './store'
import type { Entry, EntryKind, LinkKind } from './types'

const props = defineProps<{ entry: Entry; editKey: string }>()
const emit = defineEmits<{ save: [entry: Entry]; cancel: [] }>()
const store = useProfile()
const e = ref<Entry>(clone(props.entry))
const original = JSON.stringify(props.entry)
const lines = (a: string[]) => a.join('\n')
const bullets = ref(lines(e.value.bullets))
const tech = ref(e.value.tech.join(', '))
const facts = ref(e.value.facts.map((f) => `${f.v} | ${f.k}`).join('\n'))
const flow = ref(e.value.flow.map((f) => (f.tech ? `${f.label} | ${f.tech}` : f.label)).join('\n'))

const kinds = TRACKS.map((t) => ({ value: t.kind, label: t.label, icon: t.icon }))
const LINK_KINDS: { value: LinkKind; label: string }[] = [
  { value: 'website', label: 'Website' }, { value: 'github', label: 'GitHub' }, { value: 'linkedin', label: 'LinkedIn' },
  { value: 'youtube', label: 'YouTube' }, { value: 'x', label: 'X' }, { value: 'email', label: 'Email' },
  { value: 'phone', label: 'Phone' }, { value: 'other', label: 'Other' },
]
const others = computed(() => (store.doc?.entries ?? []).filter((x) => x.id !== e.value.id))

function built(): Entry {
  const out = clone(e.value)
  out.title = out.title.trim()
  out.start = out.start?.trim() || null
  out.end = out.ongoing ? null : out.end?.trim() || null
  out.bullets = bullets.value.split('\n').map((s) => s.trim()).filter(Boolean)
  out.tech = tech.value.split(/[,\n]/).map((s) => s.trim()).filter(Boolean)
  out.facts = facts.value.split('\n').map((l) => l.split('|').map((s) => s.trim())).filter((p) => p[0] && p[1]).map(([v, k]) => ({ v, k }))
  out.flow = flow.value.split('\n').map((l) => l.split('|').map((s) => s.trim())).filter((p) => p[0]).map(([label, t]) => ({ label, tech: t ?? '' }))
  out.links = out.links.filter((l) => l.url.trim()).map((l) => ({ ...l, url: l.url.trim(), label: l.label.trim() || l.url.trim() }))
  return out
}
const dates = computed(() => dateErrors({ start: e.value.start?.trim() || null, end: e.value.ongoing ? null : e.value.end?.trim() || null, ongoing: e.value.ongoing }))
const linkErr = computed(() => e.value.links.map((l) => (l.url.trim() ? urlError(l.url) : '')))
const error = computed(() => {
  if (!e.value.title.trim()) return 'Give it a title.'
  if (dates.value.start || dates.value.end) return 'Check the dates.'
  if (linkErr.value.some(Boolean)) return 'Check the links.'
  return ''
})
const dirty = computed(() => JSON.stringify(built()) !== original)

function addLink() {
  const taken = [...(store.doc ? store.doc.entries.flatMap((x) => x.links.map((l) => l.id)) : []), ...e.value.links.map((l) => l.id), ...(store.doc?.hero.links.map((l) => l.id) ?? [])]
  e.value.links.push({ id: newId(`${e.value.id}-link`, taken, 'link'), label: '', url: '', kind: 'website', visibility: 'public' })
}
function toggleRelated(id: string, on: boolean) {
  e.value.related = on ? [...e.value.related, id] : e.value.related.filter((r) => r !== id)
}
const save = () => !error.value && emit('save', built())
</script>

<template>
  <EditFrame :edit-key="editKey" :dirty="dirty" :error="error" :label="`Edit ${entry.title || 'entry'}`" @save="save" @cancel="emit('cancel')">
    <div class="grid gap-3 sm:grid-cols-2">
      <div class="flex flex-col gap-1 sm:col-span-2">
        <label class="label" :for="`${editKey}-t`">Title</label>
        <input :id="`${editKey}-t`" v-model="e.title" class="field" maxlength="160" :aria-invalid="!e.title.trim() || undefined" />
      </div>
      <div class="flex flex-col gap-1">
        <label class="label" :for="`${editKey}-o`">Organisation or project</label>
        <input :id="`${editKey}-o`" v-model="e.org" class="field" maxlength="160" />
      </div>
      <div class="flex flex-col gap-1">
        <label class="label" :for="`${editKey}-r`">Role</label>
        <input :id="`${editKey}-r`" v-model="e.role" class="field" maxlength="160" />
      </div>
      <div class="flex flex-col gap-1">
        <span class="label">Track</span>
        <MenuSelect :model-value="e.kind" :options="kinds" label="Track" @update:model-value="(v) => (e.kind = v as EntryKind)" />
      </div>
      <div class="flex flex-col gap-1">
        <label class="label" :for="`${editKey}-l`">Location</label>
        <input :id="`${editKey}-l`" v-model="e.location" class="field" maxlength="160" />
      </div>
      <div class="flex flex-col gap-1">
        <label class="label" :for="`${editKey}-s`">Started</label>
        <input :id="`${editKey}-s`" :value="e.start ?? ''" class="field tabular-nums" placeholder="2021 or 2021-06" inputmode="numeric" :aria-invalid="!!dates.start || undefined" :aria-describedby="dates.start ? `${editKey}-se` : undefined" @input="e.start = ($event.target as HTMLInputElement).value" />
        <span v-if="dates.start" :id="`${editKey}-se`" class="text-[.78em] text-bad">{{ dates.start }}</span>
      </div>
      <div class="flex flex-col gap-1">
        <label class="label" :for="`${editKey}-e`">Ended</label>
        <input :id="`${editKey}-e`" :value="e.ongoing ? '' : (e.end ?? '')" class="field tabular-nums" :placeholder="e.ongoing ? 'Ongoing' : '2023 or 2023-02'" inputmode="numeric" :disabled="e.ongoing" :aria-invalid="!!dates.end || undefined" :aria-describedby="dates.end ? `${editKey}-ee` : undefined" @input="e.end = ($event.target as HTMLInputElement).value" />
        <span v-if="dates.end" :id="`${editKey}-ee`" class="text-[.78em] text-bad">{{ dates.end }}</span>
      </div>
      <div class="flex flex-wrap items-center gap-x-5 gap-y-2 sm:col-span-2">
        <CheckBox v-model="e.ongoing" label="Ongoing" />
        <CheckBox v-model="e.featured" label="Feature it" />
        <SwitchToggle :model-value="e.visibility === 'public'" label="Show on the public profile" @update:model-value="(on) => (e.visibility = on ? 'public' : 'private')" />
      </div>
      <p v-if="!e.start && e.dates_text" class="m-0 text-[.8em] text-text2 sm:col-span-2">The old profile said “{{ e.dates_text }}”. Add the dates above to place it on the timeline.</p>
      <div class="flex flex-col gap-1 sm:col-span-2">
        <label class="label" :for="`${editKey}-su`">Summary</label>
        <textarea :id="`${editKey}-su`" v-model="e.summary" class="field min-h-[72px] resize-y" rows="3" maxlength="4000" />
      </div>
      <div class="flex flex-col gap-1 sm:col-span-2">
        <label class="label" :for="`${editKey}-b`">Highlights, one per line</label>
        <textarea :id="`${editKey}-b`" v-model="bullets" class="field min-h-[88px] resize-y" rows="4" />
      </div>
      <div class="flex flex-col gap-1 sm:col-span-2">
        <label class="label" :for="`${editKey}-te`">Technologies, separated by commas</label>
        <input :id="`${editKey}-te`" v-model="tech" class="field" />
      </div>
      <div class="flex flex-col gap-1">
        <label class="label" :for="`${editKey}-f`">Facts, “value | label” per line</label>
        <textarea :id="`${editKey}-f`" v-model="facts" class="field min-h-[72px] resize-y" rows="3" placeholder="4 | timeframes" />
      </div>
      <div class="flex flex-col gap-1">
        <label class="label" :for="`${editKey}-fl`">How it works, “step | tech” per line</label>
        <textarea :id="`${editKey}-fl`" v-model="flow" class="field min-h-[72px] resize-y" rows="3" placeholder="Market feed | MT5 API" />
      </div>
    </div>

    <fieldset class="m-0 flex flex-col gap-2 border-0 p-0">
      <legend class="label mb-1">Links</legend>
      <div v-for="(l, i) in e.links" :key="l.id" class="grid grid-cols-[1fr_auto] gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)_auto_auto]">
        <input v-model="l.label" class="field" placeholder="Label" :aria-label="`Link ${i + 1} label`" />
        <input v-model="l.url" class="field order-3 col-span-2 sm:order-none sm:col-span-1" placeholder="https://…" :aria-label="`Link ${i + 1} address`" :aria-invalid="!!linkErr[i] || undefined" />
        <MenuSelect class="order-4 sm:order-none" :model-value="l.kind" :options="LINK_KINDS" :label="`Link ${i + 1} kind`" @update:model-value="(v) => (l.kind = v as LinkKind)" />
        <button type="button" class="icon-btn" :aria-label="`Remove link ${l.label || i + 1}`" @click="e.links.splice(i, 1)"><span class="ms text-[18px]">close</span></button>
        <span v-if="linkErr[i]" class="col-span-full text-[.78em] text-bad">{{ linkErr[i] }}</span>
      </div>
      <button type="button" class="btn btn-quiet self-start" @click="addLink"><span class="ms text-[18px]">add_link</span>Add link</button>
    </fieldset>

    <fieldset v-if="others.length" class="m-0 flex flex-col gap-1.5 border-0 p-0">
      <legend class="label mb-1">Related to</legend>
      <div class="flex flex-wrap gap-x-4 gap-y-1.5">
        <CheckBox v-for="o in others" :key="o.id" :model-value="e.related.includes(o.id)" :label="o.title" @update:model-value="(on) => toggleRelated(o.id, on)" />
      </div>
    </fieldset>

    <ImagePicker v-model:logo="e.logo" v-model:images="e.images" />
  </EditFrame>
</template>
