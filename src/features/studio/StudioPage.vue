<script setup lang="ts">
/**
 * /studio: Spasta Studio. Brands and rights come from Aureon; this page shows only what the
 * person may do and never posts anything: scheduling is not part of it yet.
 */
import { computed, onBeforeUnmount, onMounted, watch } from 'vue'
import MenuSelect from '@/components/ui/MenuSelect.vue'
import ScrollArea from '@/components/ui/ScrollArea.vue'
import { NEEDS_STUDIO } from '@/services/studio'
import { useAuth } from '@/stores/auth'
import AccessPane from './AccessPane.vue'
import ProjectList from './ProjectList.vue'
import ProjectView from './ProjectView.vue'
import { useStudioGate } from './gate'
import { useStudioRoute } from './route'
import { useStudio } from './store'

const auth = useAuth()
const gate = useStudioGate()
const st = useStudio()
const { place, go, up, leave } = useStudioRoute()

onMounted(() => void gate.probe())
// a project opened by address belongs to its own brand
watch(
  () => [place.value, gate.list] as const,
  ([p]) => {
    if (p?.view === 'project' && gate.list.some((b) => b.id === p.brand)) st.pickBrand(p.brand)
  },
  { immediate: true },
)
function beforeUnload(e: BeforeUnloadEvent) {
  if (st.unsaved) e.preventDefault()
}
onMounted(() => window.addEventListener('beforeunload', beforeUnload))
onBeforeUnmount(() => window.removeEventListener('beforeunload', beforeUnload))

const sub = computed(() => place.value?.view !== 'list')
const heading = computed(() => (place.value?.view === 'access' ? 'Studio access' : place.value?.view === 'project' ? st.current?.title || 'Project' : 'Studio'))
const brandOptions = computed(() => gate.list.map((b) => ({ value: b.id, label: b.name })))

/** a state that replaces the whole page; the access page only needs an administrator */
const blocked = computed(() => {
  const b = gate.brands
  if (b.status === 'error') {
    const code = b.apiCode ?? b.code
    if (code === 'needs_update') return { icon: 'system_update', title: 'Needs a server update', text: NEEDS_STUDIO }
    if (code === 'not_connected') return { icon: 'cloud_off', title: 'Studio needs your Aureon server', text: 'Sign in to an account connected to Aureon to use Studio.' }
    return { icon: 'error', title: 'Studio didn’t open', text: b.message, retry: true }
  }
  if (place.value?.view === 'access') return auth.isAdmin ? null : { icon: 'lock', title: 'Admins only', text: 'Only an administrator can change who may use Studio.' }
  if (b.status !== 'ready') return { icon: 'hourglass_empty', title: 'Opening Studio…', text: '' }
  if (!b.data.length) return { icon: 'lock', title: 'No brand yet', text: auth.isAdmin ? 'You have no access to a brand yet. As an administrator you can give it to yourself.' : 'You have no access to a brand yet. Ask an administrator for access.', access: auth.isAdmin }
  if (place.value?.view === 'project') {
    const wanted = place.value.brand
    if (!b.data.some((x) => x.id === wanted)) return { icon: 'lock', title: 'No access to this brand', text: 'Ask an administrator for access to this project’s brand.' }
  }
  return null
})
</script>

<template>
  <div class="mx-auto flex h-full max-w-[1100px] flex-col gap-2">
    <header class="flex h-[60px] flex-none items-center gap-2.5">
      <button type="button" class="icon-btn flex-none" :aria-label="sub ? 'Back to projects' : 'Back to workspace'" data-tip="Back" data-test="back" @click="sub ? up() : leave()"><span class="ms text-[22px]" aria-hidden="true">arrow_back</span></button>
      <h1 class="m-0 min-w-0 flex-1 truncate text-[1.45em] font-[680] tracking-[-.02em]">{{ heading }}</h1>
      <template v-if="place?.view === 'list' && !blocked">
        <MenuSelect v-if="gate.list.length > 1" :model-value="st.brand" :options="brandOptions" label="Brand" variant="chip" data-test="brand" @update:model-value="st.pickBrand" />
        <span v-else class="truncate text-[.86em] text-text2" data-test="brand-name">{{ gate.list[0]?.name }}</span>
      </template>
      <button v-if="auth.isAdmin && place?.view === 'list' && gate.available" type="button" class="icon-btn flex-none" aria-label="Who has access" data-tip="Access" data-test="open-access" @click="go({ view: 'access' })"><span class="ms text-[21px]" aria-hidden="true">group</span></button>
    </header>

    <main class="glass relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-r1">
      <div v-if="blocked" class="flex h-full flex-col items-center justify-center gap-2 p-6 text-center" role="status" data-test="blocked">
        <span class="ms text-[36px] text-text3" aria-hidden="true">{{ blocked.icon }}</span>
        <p class="m-0 font-[650]">{{ blocked.title }}</p>
        <p v-if="blocked.text" class="m-0 max-w-[420px] text-[.9em] text-text2">{{ blocked.text }}</p>
        <button v-if="blocked.retry" type="button" class="btn btn-quiet mt-1" @click="gate.probe()">Try again</button>
        <button v-if="blocked.access" type="button" class="btn btn-primary mt-1" data-test="give-access" @click="go({ view: 'access' })">Open access</button>
      </div>
      <ScrollArea v-else :key="place?.view === 'project' ? place.id : place?.view" content-class="flex flex-col gap-4 p-3 pb-8 md:p-5">
        <AccessPane v-if="place?.view === 'access'" />
        <ProjectView v-else-if="place?.view === 'project'" :brand="place.brand" :project-id="place.id" />
        <ProjectList v-else />
      </ScrollArea>
    </main>
  </div>
</template>
