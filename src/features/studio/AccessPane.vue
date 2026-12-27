<script setup lang="ts">
/** Who may do what for which brand (administrators only; Aureon checks it again on every call). */
import { computed, reactive, ref } from 'vue'
import CheckBox from '@/components/ui/CheckBox.vue'
import MenuSelect from '@/components/ui/MenuSelect.vue'
import { idle, isEmptyList, load, loading, type LoadState } from '@/features/observatory/contracts'
import StateBox from '@/features/storage/StateBox.vue'
import { CAPABILITIES, studioService, type StudioCapability, type StudioGrant } from '@/services/studio'
import { useAuth } from '@/stores/auth'
import { useUi } from '@/stores/ui'
import { CAPABILITY, errorText } from './format'
import { useStudioGate } from './gate'

/**
 * The brands Aureon's migration 0059 creates. The contract has no list of all brands, and an
 * administrator without a grant gets an empty one, so without these the first grant would be a
 * guess. Only offered as choices: Aureon refuses a brand it doesn't have.
 */
const FIRST_BRANDS: Record<string, string> = { motiondozze: 'MotionDozze', svskhd: 'SVSKHD', sevenhills: 'SevenHills Tirupati' }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const OTHER = 'other'

const auth = useAuth()
const gate = useStudioGate()
const ui = useUi()
const grants = ref<LoadState<StudioGrant[]>>(idle())
const rows = computed(() => (grants.value.status === 'ready' ? grants.value.data : []))
async function read() {
  if (grants.value.status !== 'ready') grants.value = loading()
  grants.value = await load(() => studioService.grants(), isEmptyList)
}
void read()

const brandName = (id: string) => gate.list.find((b) => b.id === id)?.name ?? FIRST_BRANDS[id] ?? id
const brands = computed(() => [...new Set([...gate.list.map((b) => b.id), ...rows.value.map((g) => g.brand_id), ...Object.keys(FIRST_BRANDS)])].map((id) => ({ value: id, label: brandName(id) })))
const byBrand = computed(() => [...new Set(rows.value.map((g) => g.brand_id))].map((id) => ({ id, name: brandName(id), people: rows.value.filter((g) => g.brand_id === id) })))

const idOf = (g: StudioGrant) => `${g.brand_id}/${g.user_id}`
/** edited but not saved */
const edits = reactive<Record<string, StudioCapability[]>>({})
const capsOf = (g: StudioGrant) => edits[idOf(g)] ?? g.capabilities
const order = (c: StudioCapability[]) => CAPABILITIES.filter((x) => x === 'view' || c.includes(x))
function flip(g: StudioGrant, c: StudioCapability) {
  const now = capsOf(g)
  const next = order(now.includes(c) ? now.filter((x) => x !== c) : [...now, c])
  if (next.join() === order(g.capabilities).join()) delete edits[idOf(g)]
  else edits[idOf(g)] = next
}
const busy = ref('')
const err = ref<{ at: string; text: string } | null>(null)
const removing = ref('')
async function run(at: string, act: () => Promise<unknown>, done: string) {
  if (busy.value) return false
  busy.value = at
  err.value = null
  try {
    await act()
    await Promise.all([read(), gate.probe()])
    ui.toast(done)
    return true
  } catch (e) {
    err.value = { at, text: errorText(e) }
    return false
  } finally {
    busy.value = ''
  }
}
async function save(g: StudioGrant) {
  if (await run(idOf(g), () => studioService.setGrant(g.brand_id, g.user_id, capsOf(g)), 'Access saved')) delete edits[idOf(g)]
}
async function remove(g: StudioGrant) {
  if (await run(idOf(g), () => studioService.removeGrant(g.brand_id, g.user_id), 'Access removed')) delete edits[idOf(g)]
  removing.value = ''
}

// --- somebody new ---
const add = reactive({ person: '' as string | null, userId: '', brand: '' as string | null, caps: ['view'] as StudioCapability[] })
const people = computed(() => {
  const known = new Map(rows.value.map((g) => [g.user_id, g.email]))
  if (auth.user.id) known.set(auth.user.id, `${auth.user.email} (you)`)
  return [...[...known].map(([value, label]) => ({ value, label })), { value: OTHER, label: 'Somebody else, by user ID' }]
})
const newId = computed(() => (add.person === OTHER ? add.userId.trim() : add.person ?? ''))
const existing = computed(() => rows.value.some((g) => g.brand_id === add.brand && g.user_id === newId.value))
const addOk = computed(() => UUID.test(newId.value) && !!add.brand && !existing.value && !busy.value)
const flipNew = (c: StudioCapability) => (add.caps = order(add.caps.includes(c) ? add.caps.filter((x) => x !== c) : [...add.caps, c]))
async function give() {
  if (!addOk.value) return
  if (await run('new', () => studioService.setGrant(add.brand!, newId.value, add.caps), 'Access given')) Object.assign(add, { person: '', userId: '', caps: ['view'] })
}
</script>

<template>
  <p class="m-0 text-[.88em] text-text2">Access is given per person and brand. Being an administrator gives no access to a brand by itself.</p>
  <StateBox :state="grants" what="who has access" empty="Nobody has access to Studio yet." @retry="read">
    <section v-for="b in byBrand" :key="b.id" class="flex flex-col gap-2" :aria-label="b.name" data-test="access-brand">
      <h2 class="m-0 text-[1.02em] font-[650]">{{ b.name }}</h2>
      <div v-for="g in b.people" :key="g.user_id" class="flex flex-col gap-2.5 rounded-r2 bg-fill px-3.5 py-3" role="group" :aria-label="`${g.email}, ${b.name}`" data-test="grant">
        <span class="truncate font-[600]">{{ g.email }}</span>
        <div class="flex flex-wrap gap-x-5 gap-y-2.5 text-[.9em]">
          <CheckBox v-for="c in CAPABILITIES" :key="c" :model-value="c === 'view' || capsOf(g).includes(c)" :disabled="c === 'view'" :data-tip="CAPABILITY[c].what" :data-test="`cap-${c}`" @update:model-value="flip(g, c)">{{ CAPABILITY[c].label }}</CheckBox>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <button v-if="edits[idOf(g)]" type="button" class="btn btn-primary" :disabled="!!busy" data-test="save-grant" @click="save(g)">Save</button>
          <button v-if="removing !== idOf(g)" type="button" class="btn btn-quiet" :disabled="!!busy" data-test="remove-grant" @click="removing = idOf(g)">Remove access</button>
          <template v-else>
            <span class="text-[.88em]">Remove all access to {{ b.name }}?</span>
            <button type="button" class="btn btn-danger" :disabled="!!busy" data-test="remove-sure" @click="remove(g)">Remove</button>
            <button type="button" class="btn btn-quiet" @click="removing = ''">Keep</button>
          </template>
        </div>
        <span v-if="err?.at === idOf(g)" role="alert" class="text-[.86em] text-bad">{{ err.text }}</span>
      </div>
    </section>
  </StateBox>

  <form v-if="grants.status === 'ready' || grants.status === 'empty'" class="flex flex-col gap-3 rounded-r2 border border-sep p-3.5" aria-label="Give access" data-test="give-form" @submit.prevent="give">
    <h2 class="m-0 text-[1.02em] font-[650]">Give access</h2>
    <div class="grid gap-3 sm:grid-cols-2">
      <div class="flex min-w-0 flex-col gap-1.5"><span class="label">Person</span><MenuSelect v-model="add.person" :options="people" label="Person" data-test="person" /></div>
      <div class="flex min-w-0 flex-col gap-1.5"><span class="label">Brand</span><MenuSelect v-model="add.brand" :options="brands" label="Brand" data-test="new-brand" /></div>
    </div>
    <label v-if="add.person === OTHER" class="flex flex-col gap-1.5"><span class="label">User ID</span><input v-model="add.userId" class="field font-mono" autocomplete="off" spellcheck="false" placeholder="00000000-0000-0000-0000-000000000000" data-test="user-id" /></label>
    <div class="flex flex-wrap gap-x-5 gap-y-2.5 text-[.9em]" role="group" aria-label="What they may do">
      <CheckBox v-for="c in CAPABILITIES" :key="c" :model-value="add.caps.includes(c)" :disabled="c === 'view'" :data-tip="CAPABILITY[c].what" :data-test="`new-${c}`" @update:model-value="flipNew(c)">{{ CAPABILITY[c].label }}</CheckBox>
    </div>
    <p v-if="existing" class="m-0 text-[.86em] text-text2">This person already has access to this brand. Change it above.</p>
    <span v-if="err?.at === 'new'" role="alert" class="text-[.86em] text-bad" data-test="give-error">{{ err.text }}</span>
    <button type="submit" class="btn btn-primary self-end" :disabled="!addOk" data-test="give">Give access</button>
  </form>
</template>
