<script setup lang="ts">
/**
 * /profile: a public portfolio and career timeline. Visitors get the published page with no
 * edit controls (Aureon removes anything private before it is sent). The owner (an admin)
 * gets the draft, edits any part in place, previews what visitors will see and publishes.
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import SegmentedControl from '@/components/ui/SegmentedControl.vue'
import { useAuth } from '@/stores/auth'
import { useTheme } from '@/stores/theme'
import { useUi } from '@/stores/ui'
import { tagColor, tagSoft } from '@/lib/util'
import { TRACK_HUE } from '@/theme/themes'
import OwnerBar from './OwnerBar.vue'
import ProfileGrid from './ProfileGrid.vue'
import ProfileHero from './ProfileHero.vue'
import CareerTimeline from './timeline/CareerTimeline.vue'
import { profileServer } from './api'
import { provideProfileCtx } from './context'
import { useProfileRoute } from './route'
import { useProfile } from './store'
import type { ProfileView } from './types'
import './profile.css'

const store = useProfile()
const auth = useAuth()
const theme = useTheme()
const ui = useUi()
const route = useProfileRoute()
const scroller = ref<HTMLElement | null>(null)

const touch = typeof matchMedia !== 'undefined' && matchMedia('(hover: none)').matches
const touchEdit = ref(false)
const still = computed(() => theme.still)
provideProfileCtx({ editable: computed(() => store.editable), touchEdit: computed(() => touch && touchEdit.value), still })

const tracks = computed(() => {
  const out: Record<string, string> = {}
  for (const [k, h] of Object.entries(TRACK_HUE)) {
    out[`--pf-${k}`] = tagColor(h, theme.dark)
    out[`--pf-${k}-soft`] = tagSoft(h, theme.dark)
  }
  return out
})

// load: as the owner when signed in as an admin, otherwise the public page
watch(
  () => [auth.signedIn, auth.isAdmin] as const,
  ([on, admin]) => void store.load(on && admin),
  { immediate: true },
)
watch(() => auth.signedIn, (on) => on && (route.signIn.value = false))

// views: shared-element switch (View Transitions where the browser has them), scroll kept per view
const views = [
  { k: 'portfolio' as ProfileView, l: 'Portfolio', i: 'dashboard' },
  { k: 'timeline' as ProfileView, l: 'Timeline', i: 'timeline' },
]
async function switchView(v: ProfileView) {
  if (v === route.view.value) return
  const el = scroller.value
  if (el) route.scroll[route.view.value] = el.scrollTop
  const apply = async () => {
    route.setView(v)
    await nextTick()
    if (el) el.scrollTop = route.scroll[v]
  }
  const doc = document as Document & { startViewTransition?: (cb: () => Promise<void>) => unknown }
  if (!still.value && doc.startViewTransition) doc.startViewTransition(apply)
  else await apply()
}

// leaving with unsaved work asks first
function beforeUnload(e: BeforeUnloadEvent) {
  if (!store.unsaved) return
  e.preventDefault()
  e.returnValue = ''
}
function leave() {
  const go = () => {
    route.open.value = false
    history.pushState(null, '', '/')
  }
  if (store.unsaved)
    ui.open('profileConfirm', { title: 'Leave with unsaved changes?', body: store.save.state === 'failed' ? 'Your last change didn’t reach Aureon. Retry first to keep it.' : 'An editor is still open with changes you haven’t saved.', action: 'Leave', run: go })
  else go()
}

function onKey(e: KeyboardEvent) {
  if (!store.editable) return
  const t = e.target as HTMLElement | null
  if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return
  const mod = e.metaKey || e.ctrlKey
  if (!mod) return
  const k = e.key.toLowerCase()
  if (k === 'z' && !e.shiftKey) {
    e.preventDefault()
    store.undo()
  } else if ((k === 'z' && e.shiftKey) || k === 'y') {
    e.preventDefault()
    store.redo()
  }
}
onMounted(() => {
  window.addEventListener('beforeunload', beforeUnload)
  window.addEventListener('keydown', onKey)
  document.title = 'Profile'
})
onBeforeUnmount(() => {
  window.removeEventListener('beforeunload', beforeUnload)
  window.removeEventListener('keydown', onKey)
})
watch(() => store.shown?.hero.name, (n) => n && (document.title = n))
const published = computed(() => (store.publishedAt ? new Date(store.publishedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }) : ''))
</script>

<template>
  <div ref="scroller" class="pf-page h-full overflow-y-auto overflow-x-hidden" data-pf-scroll :style="tracks">
    <div class="pf-ambient" aria-hidden="true" />
    <div class="relative mx-auto flex min-h-full max-w-[1240px] flex-col gap-5 px-4 pb-10 pt-3 sm:px-6">
      <div v-if="store.owner" class="sticky top-2 z-[3]">
        <OwnerBar v-model:touch-edit="touchEdit" :touch="touch" @leave="leave" />
        <p v-if="store.preview" class="pf-preview-note m-0 mt-2 rounded-r2 px-3 py-2 text-[.84em]" role="status">
          This is your draft as visitors would get it once published: private parts removed by Aureon, no edit controls.
        </p>
      </div>

      <div v-if="store.phase === 'loading'" class="flex flex-1 items-center justify-center py-24 text-text2" role="status">
        <span class="ms pf-spin mr-2 text-[20px]" aria-hidden="true">progress_activity</span>Loading the profile…
      </div>

      <div v-else-if="store.phase === 'error'" class="glass mx-auto mt-16 flex max-w-[520px] flex-col gap-3 rounded-r1 p-6" role="alert">
        <p class="m-0 text-[1.1em] font-[680]">{{ profileServer.missing ? 'This Aureon server doesn’t have profiles yet' : 'The profile couldn’t be loaded' }}</p>
        <p class="m-0 text-text2">{{ store.loadError }}</p>
        <button type="button" class="btn btn-primary self-start" @click="store.load(auth.signedIn && auth.isAdmin)">Try again</button>
      </div>

      <div v-else-if="store.phase === 'unpublished'" class="glass mx-auto mt-16 flex max-w-[520px] flex-col gap-3 rounded-r1 p-6">
        <p class="m-0 text-[1.1em] font-[680]">This profile isn’t published</p>
        <p class="m-0 text-text2">Check back later.</p>
      </div>

      <template v-else-if="store.shown">
        <ProfileHero />
        <div class="pf-switch sticky z-[2] flex justify-center" :class="store.owner ? 'top-[74px]' : 'top-2'">
          <SegmentedControl :model-value="route.view.value" :options="views" label="View" @update:model-value="switchView" />
        </div>
        <main :aria-label="route.view.value === 'timeline' ? 'Career timeline' : 'Portfolio'">
          <ProfileGrid v-if="route.view.value === 'portfolio'" />
          <CareerTimeline v-else />
        </main>
      </template>

      <footer class="mt-auto flex flex-wrap items-center justify-between gap-2 pt-6 text-[.8em] text-text3">
        <span>{{ published && !store.preview ? `Published ${published}` : '' }}</span>
        <button v-if="!auth.signedIn" type="button" class="btn btn-quiet !h-8 !text-[1em]" @click="route.signIn.value = true">Owner sign in</button>
      </footer>
    </div>
  </div>
</template>
