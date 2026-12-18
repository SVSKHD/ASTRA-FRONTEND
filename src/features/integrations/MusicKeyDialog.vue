<script setup lang="ts">
/** Issue a Music API key for the selected client. The key itself appears once, afterwards. */
import { onMounted, reactive, ref } from 'vue'
import MiniDialog from './MiniDialog.vue'
import ScopePicker from './ScopePicker.vue'
import { useUi } from '@/stores/ui'
import { useMusicKeys } from './musicStore'
import { DEFAULT_KEY_DAYS, MAX_KEY_DAYS, checkKey, type DraftErrors } from './musicKeys'

const ui = useUi()
const st = useMusicKeys()
const c = st.client
const f = reactive({ name: c ? `${c.slug}-music` : '', days: DEFAULT_KEY_DAYS as number | null, scopes: [...(c?.scopes ?? [])] })
const errs = ref<DraftErrors>({})
const msg = ref('')
const inp = ref<HTMLInputElement | null>(null)
onMounted(() => inp.value?.focus())

async function save() {
  errs.value = checkKey(f)
  msg.value = ''
  if (Object.keys(errs.value).length) return
  const err = await st.issue({ name: f.name.trim(), scopes: [...f.scopes], days: f.days as number })
  if (err) msg.value = err
}
</script>

<template>
  <MiniDialog name="mKey" label="Issue a music API key" :pad="18">
    <form class="flex flex-col gap-3" novalidate data-testid="music-key-form" @submit.prevent="save">
      <span class="font-[680]">Issue a key{{ c ? ' for ' + c.name : '' }}</span>
      <label class="flex flex-col gap-1.5">
        <span class="text-[.8em] text-text2">Key name · where it is used</span>
        <input ref="inp" v-model="f.name" name="music-key-name" aria-label="Key name" autocomplete="off" spellcheck="false" class="h-10 min-w-0 rounded-r3 border border-sep bg-fill px-3 font-mono" />
        <span v-if="errs.name" class="text-[.78em] text-bad">{{ errs.name }}</span>
      </label>
      <label class="flex flex-col gap-1.5">
        <span class="text-[.8em] text-text2">Valid for (days)</span>
        <input v-model.number="f.days" name="music-key-days" aria-label="Valid for, in days" type="number" inputmode="numeric" min="1" :max="MAX_KEY_DAYS" step="1" autocomplete="off" class="h-10 min-w-0 rounded-r3 border border-sep bg-fill px-3" />
        <span v-if="errs.days" class="text-[.78em] text-bad">{{ errs.days }}</span>
      </label>
      <div class="flex flex-col gap-1.5">
        <span class="text-[.8em] text-text2">Scopes</span>
        <ScopePicker v-model="f.scopes" :allowed="c?.scopes ?? []" label="Key scopes" />
        <span v-if="errs.scopes" class="text-[.78em] text-bad">{{ errs.scopes }}</span>
      </div>
      <span v-if="msg" class="text-[.82em] text-bad" role="alert">{{ msg }}</span>
      <div class="flex justify-end gap-2">
        <button type="button" class="h-[38px] cursor-pointer rounded-[19px] border-0 bg-fill px-4 font-[550] text-text" @click="ui.close('mKey')">Cancel</button>
        <button type="submit" class="h-[38px] cursor-pointer rounded-[19px] border-0 bg-accent px-[18px] font-[650] text-on-accent" :disabled="st.busy === 'key'" data-testid="music-key-submit">
          {{ st.busy === 'key' ? 'Issuing…' : 'Issue key' }}
        </button>
      </div>
    </form>
  </MiniDialog>
</template>
