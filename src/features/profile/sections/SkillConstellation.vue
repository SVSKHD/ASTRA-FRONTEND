<script setup lang="ts">
/**
 * Skills as a constellation: each group is a cluster of skills joined to its name. A skill that
 * entries list in their technologies shows how many, and pointing at it (or focusing it) draws
 * lines to the other skills used in the same entries and names those entries. Every line and
 * count comes from the profile's own entries; nothing is scored or estimated.
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useUi } from '@/stores/ui'
import EditFrame from '../EditFrame.vue'
import SwitchToggle from '@/components/ui/SwitchToggle.vue'
import { useProfileCtx } from '../context'
import { allIds, newId } from '../doc'
import { useProfile } from '../store'
import type { SkillGroup } from '../types'

const store = useProfile()
const ui = useUi()
const ctx = useProfileCtx()
const groups = computed(() => store.shown?.skills ?? [])
const norm = (s: string) => s.toLowerCase().replace(/\s*\(.*\)\s*/g, '').trim()

/** skill (normalised) → entries that list it */
const usedIn = computed(() => {
  const m = new Map<string, { id: string; title: string }[]>()
  for (const e of store.shown?.entries ?? [])
    for (const t of e.tech) {
      const k = norm(t)
      if (!m.has(k)) m.set(k, [])
      m.get(k)!.push({ id: e.id, title: e.title })
    }
  return m
})
const active = ref<string | null>(null)
const activeEntries = computed(() => (active.value ? usedIn.value.get(norm(active.value)) ?? [] : []))
const partners = computed(() => {
  const ids = new Set(activeEntries.value.map((e) => e.id))
  const out = new Set<string>()
  for (const e of store.shown?.entries ?? []) if (ids.has(e.id)) for (const t of e.tech) out.add(norm(t))
  out.delete(norm(active.value ?? ''))
  return out
})

// --- lines, measured from the laid-out chips (text never overlaps) ---------------------------
const root = ref<HTMLElement | null>(null)
const lines = ref<{ k: string; x1: number; y1: number; x2: number; y2: number; hot: boolean }[]>([])
const size = ref({ w: 0, h: 0 })
function measure() {
  const r = root.value
  if (!r) return
  const box = r.getBoundingClientRect()
  size.value = { w: box.width, h: box.height }
  const c = (el: Element) => {
    const b = el.getBoundingClientRect()
    return { x: b.left - box.left + b.width / 2, y: b.top - box.top + b.height / 2 }
  }
  const out: typeof lines.value = []
  for (const g of r.querySelectorAll<HTMLElement>('[data-group]')) {
    const star = g.querySelector('[data-star]')
    if (!star) continue
    const s = c(star)
    for (const chip of g.querySelectorAll<HTMLElement>('[data-skill]')) {
      const p = c(chip)
      out.push({ k: `${g.dataset.group}:${chip.dataset.skill}`, x1: s.x, y1: s.y, x2: p.x, y2: p.y, hot: false })
    }
  }
  if (active.value) {
    const from = r.querySelector<HTMLElement>(`[data-skill="${CSS.escape(norm(active.value))}"]`)
    if (from) {
      const a = c(from)
      for (const k of partners.value) {
        const to = r.querySelector<HTMLElement>(`[data-skill="${CSS.escape(k)}"]`)
        if (to) {
          const b = c(to)
          out.push({ k: `hot:${k}`, x1: a.x, y1: a.y, x2: b.x, y2: b.y, hot: true })
        }
      }
    }
  }
  lines.value = out
}
let ro: ResizeObserver | undefined
onMounted(() => {
  void nextTick(measure)
  if (typeof ResizeObserver !== 'undefined' && root.value) {
    ro = new ResizeObserver(() => measure())
    ro.observe(root.value)
  }
})
onBeforeUnmount(() => ro?.disconnect())
watch([groups, active], () => void nextTick(measure), { deep: true })

// --- editing -------------------------------------------------------------------------------
const editing = ref<string | null>(null)
const draft = ref({ name: '', items: '', visible: true })
const original = ref('')
function edit(g: SkillGroup) {
  if (!ctx.editable.value) return
  draft.value = { name: g.name, items: g.items.join('\n'), visible: g.visibility === 'public' }
  original.value = JSON.stringify(draft.value)
  editing.value = g.id
}
const err = computed(() => (!draft.value.name.trim() ? 'Give the group a name.' : ''))
function save(id: string) {
  const items = [...new Set(draft.value.items.split('\n').map((s) => s.trim()).filter(Boolean))].slice(0, 60)
  editing.value = null
  void store.commit((d) => {
    const g = d.skills.find((x) => x.id === id)
    if (g) Object.assign(g, { name: draft.value.name.trim(), items, visibility: draft.value.visible ? 'public' : 'private' })
  })
}
function addGroup() {
  let id = ''
  void store.commit((d) => {
    id = newId('skills', allIds(d), 'g')
    d.skills.push({ id, name: 'New group', items: [], visibility: 'public' })
  }).then(() => {
    const g = store.doc?.skills.find((x) => x.id === id)
    if (g) edit(g)
  })
}
function menu(ev: MouseEvent, g: SkillGroup, i: number) {
  ui.openMenu(ev, [
    { icon: 'edit', label: 'Edit', run: () => edit(g) },
    { icon: 'arrow_upward', label: 'Move earlier', disabled: i === 0, run: () => store.commit((d) => d.skills.splice(i - 1, 0, ...d.skills.splice(i, 1))) },
    { icon: 'arrow_downward', label: 'Move later', disabled: i === groups.value.length - 1, run: () => store.commit((d) => d.skills.splice(i + 1, 0, ...d.skills.splice(i, 1))) },
    { sep: true },
    { icon: 'delete', label: 'Delete group', danger: true, run: () => ui.open('profileConfirm', { title: `Delete ${g.name}?`, body: `Its ${g.items.length} skills are removed from the profile.`, action: 'Delete', run: () => store.commit((d) => (d.skills = d.skills.filter((x) => x.id !== g.id))) }) },
  ])
}
</script>

<template>
  <div class="flex flex-col gap-3">
    <div ref="root" class="pf-constellation relative" @pointerleave="active = null">
      <svg class="pointer-events-none absolute inset-0 h-full w-full overflow-visible" :viewBox="`0 0 ${size.w || 1} ${size.h || 1}`" aria-hidden="true">
        <line v-for="l in lines" :key="l.k" :x1="l.x1" :y1="l.y1" :x2="l.x2" :y2="l.y2" :class="l.hot ? 'pf-line-hot' : 'pf-line'" />
      </svg>
      <div class="relative grid gap-x-6 gap-y-5 sm:grid-cols-2">
        <template v-for="(g, gi) in groups" :key="g.id">
          <EditFrame v-if="editing === g.id" class="sm:col-span-2" :edit-key="`skills-${g.id}`" :dirty="JSON.stringify(draft) !== original" :error="err" :label="`Edit ${g.name}`" @save="save(g.id)" @cancel="editing = null">
            <label class="label" :for="`sk-${g.id}`">Group</label>
            <input :id="`sk-${g.id}`" v-model="draft.name" class="field" maxlength="160" />
            <label class="label" :for="`ski-${g.id}`">Skills, one per line, in the order to show them</label>
            <textarea :id="`ski-${g.id}`" v-model="draft.items" class="field min-h-[120px] resize-y" :rows="Math.max(4, draft.items.split('\n').length + 1)" />
            <SwitchToggle v-model="draft.visible" label="Show on the public profile" />
          </EditFrame>
          <section
            v-else
            :data-group="g.id"
            class="pf-skill-group relative"
            :class="[ctx.editable.value ? 'pf-field-on' : '', g.visibility === 'private' ? 'pf-private' : '']"
            :aria-label="g.name"
            :tabindex="ctx.editable.value ? 0 : undefined"
            :data-touch="ctx.touchEdit.value || undefined"
            @dblclick="edit(g)"
            @keydown.enter.self.prevent="edit(g)"
          >
            <h4 class="m-0 mb-2 flex items-center gap-2 text-[.84em] font-[680]">
              <span data-star class="pf-star" aria-hidden="true" />{{ g.name }}
              <button v-if="ctx.editable.value" type="button" class="icon-btn pf-pencil-static -my-1 ml-auto !h-7 !w-7" :aria-label="`Actions for ${g.name}`" @click.stop="menu($event, g, gi)"><span class="ms text-[18px]">more_horiz</span></button>
            </h4>
            <ul class="m-0 flex list-none flex-wrap gap-1.5 p-0">
              <li v-for="s in g.items" :key="s">
                <button
                  type="button"
                  :data-skill="norm(s)"
                  class="pf-skill"
                  :data-on="active && norm(active) === norm(s) ? '' : undefined"
                  :data-near="active && partners.has(norm(s)) ? '' : undefined"
                  :aria-describedby="active === s ? 'pf-skill-used' : undefined"
                  @pointerenter="active = s"
                  @focus="active = s"
                  @blur="active = null"
                >
                  {{ s }}<span v-if="usedIn.get(norm(s))?.length" class="pf-skill-n" :aria-label="`used in ${usedIn.get(norm(s))!.length} entries`">{{ usedIn.get(norm(s))!.length }}</span>
                </button>
              </li>
            </ul>
          </section>
        </template>
      </div>
    </div>
    <p id="pf-skill-used" class="m-0 min-h-[1.4em] text-[.82em] text-text2" aria-live="polite">
      <template v-if="active && activeEntries.length">{{ active }} is used in {{ activeEntries.map((e) => e.title).join(', ') }}.</template>
      <template v-else-if="active">{{ active }} isn’t listed in any entry’s technologies yet.</template>
    </p>
    <button v-if="ctx.editable.value" type="button" class="btn btn-quiet self-start" @click="addGroup"><span class="ms text-[18px]">add</span>Add skill group</button>
  </div>
</template>
