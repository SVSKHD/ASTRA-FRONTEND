<script setup lang="ts">
/** Add a Music API client: the app that will call Aureon Music. */
import { onMounted, reactive, ref } from 'vue'
import MiniDialog from './MiniDialog.vue'
import ScopePicker from './ScopePicker.vue'
import { useUi } from '@/stores/ui'
import { useMusicKeys } from './musicStore'
import { DEFAULT_CLIENT_SCOPES, checkClient, type DraftErrors } from './musicKeys'

const ui = useUi()
const st = useMusicKeys()
const f = reactive({ slug: '', name: '', scopes: [...DEFAULT_CLIENT_SCOPES] })
const errs = ref<DraftErrors>({})
const msg = ref('')
const inp = ref<HTMLInputElement | null>(null)
onMounted(() => inp.value?.focus())

async function save() {
  errs.value = checkClient(f, (st.clients ?? []).map((c) => c.slug))
  msg.value = ''
  if (Object.keys(errs.value).length) return
  const err = await st.addClient({ slug: f.slug.trim(), name: f.name.trim(), scopes: [...f.scopes] })
  if (err) msg.value = err
  else ui.close('mClient')
}
</script>

<template>
  <MiniDialog name="mClient" label="Add a music client" :pad="18">
    <form class="flex flex-col gap-3" novalidate data-testid="music-client-form" @submit.prevent="save">
      <span class="font-[680]">Add a music client</span>
      <label class="flex flex-col gap-1.5">
        <span class="text-[.8em] text-text2">Slug · a short id such as aquakart, fixed once created</span>
        <input ref="inp" v-model="f.slug" name="music-client-slug" aria-label="Slug" autocomplete="off" spellcheck="false" autocapitalize="off" class="h-10 min-w-0 rounded-r3 border border-sep bg-fill px-3 font-mono" />
        <span v-if="errs.slug" class="text-[.78em] text-bad">{{ errs.slug }}</span>
      </label>
      <label class="flex flex-col gap-1.5">
        <span class="text-[.8em] text-text2">Name</span>
        <input v-model="f.name" name="music-client-name" aria-label="Name" autocomplete="off" class="h-10 min-w-0 rounded-r3 border border-sep bg-fill px-3" />
        <span v-if="errs.name" class="text-[.78em] text-bad">{{ errs.name }}</span>
      </label>
      <div class="flex flex-col gap-1.5">
        <span class="text-[.8em] text-text2">Scopes the app may be given</span>
        <ScopePicker v-model="f.scopes" label="Client scopes" />
        <span v-if="errs.scopes" class="text-[.78em] text-bad">{{ errs.scopes }}</span>
      </div>
      <span v-if="msg" class="text-[.82em] text-bad" role="alert">{{ msg }}</span>
      <div class="flex justify-end gap-2">
        <button type="button" class="h-[38px] cursor-pointer rounded-[19px] border-0 bg-fill px-4 font-[550] text-text" @click="ui.close('mClient')">Cancel</button>
        <button type="submit" class="h-[38px] cursor-pointer rounded-[19px] border-0 bg-accent px-[18px] font-[650] text-on-accent" :disabled="st.busy === 'client'" data-testid="music-client-submit">
          {{ st.busy === 'client' ? 'Adding…' : 'Add client' }}
        </button>
      </div>
    </form>
  </MiniDialog>
</template>
