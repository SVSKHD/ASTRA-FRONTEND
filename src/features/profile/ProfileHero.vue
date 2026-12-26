<script setup lang="ts">
/**
 * The hero: name, headline, what they build (the roles take turns), summary, links and portrait.
 * Light follows the pointer and the portrait shifts a few pixels with it; both stop when motion
 * is reduced or the device has no hover. Every word is the profile's own; nothing is filled in.
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import InlineField from './InlineField.vue'
import LinksEditor from './LinksEditor.vue'
import { useProfileCtx } from './context'
import { LINK_ICON } from './doc'
import { setHero } from './mutations'
import { useProfile } from './store'

const store = useProfile()
const ctx = useProfileCtx()
const hero = computed(() => store.shown!.hero)
const initials = computed(() => hero.value.name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join(''))

// roles take turns (paused on hover/focus; a plain list when motion is reduced)
const roleAt = ref(0)
const paused = ref(false)
let timer: ReturnType<typeof setInterval> | undefined
function cycle() {
  clearInterval(timer)
  if (ctx.still.value || hero.value.roles.length < 2) return
  timer = setInterval(() => !paused.value && (roleAt.value = (roleAt.value + 1) % hero.value.roles.length), 2600)
}
onMounted(cycle)
watch(() => [ctx.still.value, hero.value.roles.length], cycle)
onBeforeUnmount(() => clearInterval(timer))

// pointer light + portrait parallax (hover devices only)
const el = ref<HTMLElement | null>(null)
const fine = typeof matchMedia !== 'undefined' && matchMedia('(hover: hover) and (pointer: fine)').matches
let raf = 0
function onMove(e: PointerEvent) {
  if (ctx.still.value || !fine || !el.value) return
  cancelAnimationFrame(raf)
  raf = requestAnimationFrame(() => {
    const b = el.value!.getBoundingClientRect()
    el.value!.style.setProperty('--mx', `${(((e.clientX - b.left) / b.width) * 100).toFixed(1)}%`)
    el.value!.style.setProperty('--my', `${(((e.clientY - b.top) / b.height) * 100).toFixed(1)}%`)
    el.value!.style.setProperty('--px', ((e.clientX - b.left) / b.width - 0.5).toFixed(3))
    el.value!.style.setProperty('--py', ((e.clientY - b.top) / b.height - 0.5).toFixed(3))
  })
}
function onLeave() {
  el.value?.style.setProperty('--px', '0')
  el.value?.style.setProperty('--py', '0')
}
onBeforeUnmount(() => cancelAnimationFrame(raf))

// photo
const photoInput = ref<HTMLInputElement | null>(null)
const upload = ref<number | null>(null)
const photoErr = ref('')
async function pickPhoto(ev: Event) {
  const f = (ev.target as HTMLInputElement).files?.[0]
  ;(ev.target as HTMLInputElement).value = ''
  if (!f) return
  photoErr.value = ''
  upload.value = 0
  try {
    const r = await store.upload(f, (p) => (upload.value = p))
    await store.commit((d) => setHero(d, { photo: r.id }))
  } catch (e) {
    photoErr.value = (e as Error).message
  } finally {
    upload.value = null
  }
}
const editingLinks = ref(false)
const save = (patch: Parameters<typeof setHero>[1]) => store.commit((d) => setHero(d, patch))
</script>

<template>
  <header ref="el" class="pf-hero relative grid gap-8 rounded-r3 md:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)] md:items-center" @pointermove="onMove" @pointerleave="onLeave">
    <div class="pf-hero-light" aria-hidden="true" />
    <div class="relative flex min-w-0 flex-col gap-4">
      <InlineField :value="hero.name" label="Name" edit-key="hero-name" placeholder="Your name" @save="(v) => save({ name: v })">
        <h1 class="pf-name m-0" style="view-transition-name: pf-name">{{ hero.name }}</h1>
      </InlineField>
      <InlineField :value="hero.headline" label="Headline" edit-key="hero-headline" placeholder="What you do, in a line" @save="(v) => save({ headline: v })">
        <p class="m-0 text-[1.08em] font-[560] text-text2">{{ hero.headline }}</p>
      </InlineField>
      <InlineField :value="hero.roles.join('\n')" label="What you build" edit-key="hero-roles" list placeholder="Add what you build" @save="(v) => save({ roles: v ? v.split('\n') : [] })">
        <p
          v-if="hero.roles.length"
          class="pf-roles m-0 flex flex-wrap items-baseline gap-x-2 text-[1.02em]"
          @pointerenter="paused = true"
          @pointerleave="paused = false"
          @focusin="paused = true"
          @focusout="paused = false"
        >
          <span class="text-text2">Builds</span>
          <span v-if="ctx.still.value || hero.roles.length < 2" class="font-[650]">{{ hero.roles.join(', ') }}</span>
          <span v-else class="pf-role-slot" aria-live="off">
            <Transition name="pf-role" mode="out-in"><span :key="roleAt" class="inline-block font-[650]">{{ hero.roles[roleAt] }}</span></Transition>
            <span class="sr-only">{{ hero.roles.join(', ') }}</span>
          </span>
        </p>
      </InlineField>
      <InlineField :value="hero.summary" label="Summary" edit-key="hero-summary" multiline placeholder="A few sentences about your work" @save="(v) => save({ summary: v })">
        <p class="m-0 max-w-[60ch] text-[1.02em] leading-relaxed">{{ hero.summary }}</p>
      </InlineField>
      <InlineField :value="hero.location" label="Location" edit-key="hero-location" placeholder="Add a location" @save="(v) => save({ location: v })">
        <p class="m-0 flex items-center gap-1.5 text-[.9em] text-text2"><span class="ms text-[18px]" aria-hidden="true">location_on</span>{{ hero.location }}</p>
      </InlineField>
      <LinksEditor v-if="editingLinks" :links="hero.links" @save="(l) => { editingLinks = false; save({ links: l }) }" @cancel="editingLinks = false" />
      <nav v-else-if="hero.links.length || ctx.editable.value" aria-label="Links" class="flex flex-wrap items-center gap-1.5">
        <a v-for="l in hero.links" :key="l.id" :href="l.url" target="_blank" rel="noopener noreferrer" class="chip no-underline" :class="l.visibility === 'private' ? 'pf-private' : ''">
          <span class="ms text-[16px]" aria-hidden="true">{{ LINK_ICON[l.kind] }}</span>{{ l.label }}
        </a>
        <button v-if="ctx.editable.value" type="button" class="chip" @click="editingLinks = true"><span class="ms text-[16px]" aria-hidden="true">edit</span>{{ hero.links.length ? 'Edit links' : 'Add links' }}</button>
      </nav>
    </div>

    <div class="relative flex flex-col items-center gap-2 md:items-end">
      <figure class="pf-portrait m-0" :data-empty="!hero.photo || undefined">
        <img v-if="hero.photo" :src="store.img(hero.photo)" :alt="hero.name" class="h-full w-full object-cover" />
        <span v-else class="pf-initials" aria-hidden="true">{{ initials }}</span>
        <span class="pf-portrait-sheen" aria-hidden="true" />
      </figure>
      <template v-if="ctx.editable.value">
        <div class="flex gap-1.5">
          <button type="button" class="btn btn-quiet" @click="photoInput?.click()"><span class="ms text-[18px]">add_a_photo</span>{{ hero.photo ? 'Replace photo' : 'Add photo' }}</button>
          <button v-if="hero.photo" type="button" class="btn btn-quiet" @click="save({ photo: null })">Remove</button>
        </div>
        <input ref="photoInput" type="file" accept="image/png,image/jpeg,image/webp,image/gif" class="sr-only" tabindex="-1" aria-hidden="true" @change="pickPhoto" />
        <span v-if="upload !== null" role="status" class="text-[.8em] text-text2">Uploading {{ Math.round(upload * 100) }}%</span>
        <span v-if="photoErr" role="alert" class="text-[.8em] text-bad">{{ photoErr }}</span>
      </template>
    </div>
  </header>

  <InlineField v-if="hero.ticker.length || ctx.editable.value" :value="hero.ticker.join('\n')" label="Ticker" edit-key="hero-ticker" list placeholder="Add a ticker line (markets, products…)" @save="(v) => save({ ticker: v ? v.split('\n') : [] })">
    <div v-if="hero.ticker.length" class="pf-ticker" :data-still="ctx.still.value || undefined" role="marquee" :aria-label="hero.ticker.join(', ')">
      <div class="pf-ticker-track" aria-hidden="true">
        <span v-for="n in 2" :key="n" class="pf-ticker-run">
          <span v-for="(t, i) in hero.ticker" :key="i" class="pf-ticker-item">{{ t }}</span>
        </span>
      </div>
    </div>
  </InlineField>
</template>
