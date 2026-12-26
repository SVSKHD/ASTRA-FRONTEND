<script setup lang="ts">
/** Logo and gallery for an entry: uploads go to Aureon with real progress; nothing is stored locally. */
import { ref } from 'vue'
import { useProfile } from './store'

const logo = defineModel<string | null>('logo', { required: true })
const images = defineModel<string[]>('images', { required: true })
const store = useProfile()
const progress = ref<number | null>(null)
const err = ref('')
const logoInput = ref<HTMLInputElement | null>(null)
const galleryInput = ref<HTMLInputElement | null>(null)

async function pick(ev: Event, to: 'logo' | 'gallery') {
  const input = ev.target as HTMLInputElement
  const files = [...(input.files ?? [])]
  input.value = ''
  err.value = ''
  for (const f of files) {
    progress.value = 0
    try {
      const r = await store.upload(f, (p) => (progress.value = p))
      if (to === 'logo') logo.value = r.id
      else if (!images.value.includes(r.id)) images.value = [...images.value, r.id].slice(0, 12)
    } catch (e) {
      err.value = (e as Error).message
      break
    } finally {
      progress.value = null
    }
  }
}
</script>

<template>
  <fieldset class="m-0 flex flex-col gap-2 border-0 p-0">
    <legend class="label mb-1">Logo and images</legend>
    <div class="flex flex-wrap items-center gap-2">
      <div v-if="logo" class="relative">
        <img :src="store.img(logo)" alt="Logo" class="h-14 w-14 rounded-r2 object-cover" />
        <button type="button" class="icon-btn absolute -right-2 -top-2 !h-6 !w-6" aria-label="Remove logo" @click="logo = null"><span class="ms text-[14px]">close</span></button>
      </div>
      <button type="button" class="btn btn-quiet" @click="logoInput?.click()"><span class="ms text-[18px]">add_photo_alternate</span>{{ logo ? 'Replace logo' : 'Add logo' }}</button>
      <input ref="logoInput" type="file" accept="image/png,image/jpeg,image/webp,image/gif" class="sr-only" tabindex="-1" aria-hidden="true" @change="pick($event, 'logo')" />
      <button type="button" class="btn btn-quiet" @click="galleryInput?.click()"><span class="ms text-[18px]">photo_library</span>Add images</button>
      <input ref="galleryInput" type="file" multiple accept="image/png,image/jpeg,image/webp,image/gif" class="sr-only" tabindex="-1" aria-hidden="true" @change="pick($event, 'gallery')" />
    </div>
    <div v-if="images.length" class="flex flex-wrap gap-2">
      <div v-for="id in images" :key="id" class="relative">
        <img :src="store.img(id)" alt="" class="h-16 w-24 rounded-r2 object-cover" />
        <button type="button" class="icon-btn absolute -right-2 -top-2 !h-6 !w-6" aria-label="Remove image" @click="images = images.filter((x) => x !== id)"><span class="ms text-[14px]">close</span></button>
      </div>
    </div>
    <div v-if="progress !== null" class="flex items-center gap-2 text-[.8em] text-text2" role="status">
      <span class="h-1 flex-1 overflow-hidden rounded-full bg-fill"><span class="block h-full bg-accent transition-[width]" :style="{ width: `${Math.round(progress * 100)}%` }" /></span>
      Uploading {{ Math.round(progress * 100) }}%
    </div>
    <p v-if="err" role="alert" class="m-0 text-[.8em] text-bad">{{ err }}</p>
  </fieldset>
</template>
