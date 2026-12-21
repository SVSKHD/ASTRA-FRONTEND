<script setup lang="ts">
/**
 * Approve in place: the account password, re-verified by Aureon for this one decision and never
 * kept. Its own <form> with the account email in a hidden username field, so password managers
 * fill this prompt and nothing else (CLAUDE.md, "Autofill").
 */
import { ref } from 'vue'
import { useAuth } from '@/stores/auth'
import { refusal } from '@/services/approvals'

const props = defineProps<{ label: string; busy?: boolean; run: (password: string) => Promise<unknown> }>()
const auth = useAuth()
const pw = ref('')
const err = ref('')

async function go() {
  if (!pw.value || props.busy) return
  err.value = ''
  const p = pw.value
  try {
    await props.run(p)
    pw.value = ''
  } catch (e) {
    err.value = refusal(e, 'Aureon didn’t accept that approval · nothing was changed')
  }
}
</script>

<template>
  <form class="flex flex-col gap-1.5" autocomplete="on" @submit.prevent="go">
    <input type="email" name="username" autocomplete="username" :value="auth.user.email" readonly tabindex="-1" aria-hidden="true" class="sr-only" />
    <div class="flex items-center gap-2">
      <input
        v-model="pw"
        type="password"
        name="password"
        aria-label="Your password"
        placeholder="Your password"
        autocomplete="current-password"
        class="h-9 min-w-0 flex-1 rounded-r3 border border-sep bg-fill px-3 text-[.9em]"
        @input="err = ''"
      />
      <button type="submit" class="ap-go" :disabled="!pw || busy">{{ busy ? 'Working…' : label }}</button>
    </div>
    <span v-if="err" role="alert" class="text-[.8em] text-bad">{{ err }}</span>
  </form>
</template>

<style scoped>
.ap-go {
  height: 36px;
  flex: none;
  padding: 0 14px;
  border: 0;
  border-radius: 18px;
  background: var(--bad);
  color: #fff;
  font-size: 0.84em;
  font-weight: 650;
  white-space: nowrap;
  cursor: pointer;
}
.ap-go:disabled {
  opacity: 0.45;
  cursor: default;
}
</style>
