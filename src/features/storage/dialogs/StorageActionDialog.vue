<script setup lang="ts">
/**
 * The one gate for every storage change. Aureon first says what the action would do (nothing
 * changes), the person reads it and enters their password, then that exact plan runs once and
 * this dialog follows it to the end. Blocked items are never part of the run.
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { ApiError } from '@/api/client'
import GlassDialog from '@/components/ui/GlassDialog.vue'
import { storageService } from '@/services/storage'
import type { StorageAction, StoragePlan } from '@/services/storage.types'
import { useAuth } from '@/stores/auth'
import { useUi } from '@/stores/ui'
import OperationItems from '../OperationItems.vue'
import { ACTION, OP_STATE, actualText, diskLabel, fmtBytes, isFinished } from '../format'
import { useStorage } from '../store'

const props = defineProps<{ action: StorageAction; ids: string[] }>()
const ui = useUi()
const auth = useAuth()
const st = useStorage()
const meta = computed(() => ACTION[props.action])

const plan = ref<StoragePlan | null>(null)
const planError = ref('')
const planning = ref(false)
const expired = ref(false)
const pw = ref('')
const err = ref('')
/** the run got no answer: it may have started */
const unsure = ref(false)
const busy = ref(false)
const opId = ref<string | null>(null)
const op = computed(() => (opId.value ? st.live[opId.value] ?? null : null))
const lost = computed(() => !!opId.value && !!st.lost[opId.value])
let expiry: ReturnType<typeof setTimeout> | undefined
let gone = false

const message = (e: unknown) => (e instanceof ApiError ? e.message : 'Aureon did not answer.')

async function makePlan() {
  if (planning.value) return
  clearTimeout(expiry)
  plan.value = null
  planError.value = ''
  err.value = ''
  pw.value = ''
  expired.value = false
  unsure.value = false
  planning.value = true
  try {
    const p = await storageService.plan(props.action, props.ids)
    if (gone) return
    plan.value = p
    const left = Date.parse(p.expires_at) - Date.now()
    if (Number.isFinite(left)) expiry = setTimeout(() => (expired.value = true), Math.min(Math.max(0, left), 2 ** 31 - 1))
  } catch (e) {
    planError.value = message(e)
  } finally {
    planning.value = false
  }
}
onMounted(makePlan)
onBeforeUnmount(() => {
  gone = true
  pw.value = ''
  clearTimeout(expiry)
})

const okItems = computed(() => plan.value?.items.filter((i) => i.ok) ?? [])
const blocked = computed(() => plan.value?.items.filter((i) => !i.ok) ?? [])
const can = computed(() => !!plan.value && plan.value.ok_count > 0 && !expired.value && !unsure.value && !!pw.value && !busy.value)
const impact = computed(() => {
  const p = plan.value
  if (!p) return ''
  if (p.estimated_bytes == null) return 'Space freed: unknown'
  if (p.estimated_bytes === 0) return props.action === 'trash' ? 'Frees no space yet. Trashed items take up space until they are deleted for good.' : 'Frees no space.'
  return `Frees about ${fmtBytes(p.estimated_bytes)}${p.estimated_disk ? ` on the ${diskLabel(p.estimated_disk)}` : ''}`
})

async function go() {
  if (!can.value || !plan.value) return
  busy.value = true
  err.value = ''
  const password = pw.value
  pw.value = ''
  try {
    const o = await storageService.execute(plan.value.plan_id, password)
    clearTimeout(expiry)
    opId.value = o.id
    st.track(o)
  } catch (e) {
    if (e instanceof ApiError) {
      err.value = message(e)
      if (e.code === 'plan_not_found') expired.value = true
    } else {
      unsure.value = true
      err.value = 'Aureon did not answer, so this may have started. Look in the history before trying again.'
    }
  } finally {
    busy.value = false
  }
}
const close = () => ui.close('storageAction')
function history() {
  close()
  st.openHistory()
}
</script>

<template>
  <GlassDialog name="storageAction" :label="meta.title(ids.length)" :icon="meta.icon" size="M">
    <!-- running and result -->
    <template v-if="op">
      <div class="flex items-center gap-2.5" role="status" aria-live="polite" data-test="op-state">
        <span class="ms text-[24px]" :style="{ color: OP_STATE[op.state].color }" aria-hidden="true">{{ OP_STATE[op.state].icon }}</span>
        <span class="text-[1.02em] font-[680]">{{ OP_STATE[op.state].label }}</span>
      </div>
      <p v-if="lost" class="m-0 text-[.86em] text-warn" role="alert" data-test="lost">Aureon stopped answering, so the outcome isn’t known here. Look in the history.</p>
      <p v-else-if="!isFinished(op)" class="m-0 text-[.86em] text-text2">You can close this. It carries on, and the history shows how it ended.</p>
      <dl class="facts">
        <dt>Estimated</dt><dd>{{ fmtBytes(op.estimated_bytes) }}</dd>
        <dt>Actually freed</dt><dd data-test="actual">{{ actualText(op) }}</dd>
      </dl>
      <OperationItems :items="op.items" />
    </template>

    <!-- the review -->
    <template v-else>
      <p v-if="planning" class="m-0 text-[.88em] text-text2" role="status">Checking what this would do. Nothing changes yet…</p>
      <div v-else-if="planError" class="flex flex-col items-start gap-2" role="alert" data-test="plan-error">
        <span class="text-[.88em] text-bad">{{ planError }}</span>
        <button type="button" class="chip" @click="makePlan">Try again</button>
      </div>
      <template v-else-if="plan">
        <div class="flex flex-col gap-1.5">
          <span class="text-[.96em] font-[620]" data-test="impact">{{ impact }}</span>
          <span class="text-[.86em]" :class="plan.reversible ? 'text-text2' : 'font-semibold text-bad'" data-test="reversible">{{ plan.reversible ? 'This can be undone.' : 'This can’t be undone.' }}</span>
          <span class="text-[.86em] text-text2" data-test="services">{{ plan.affected_services.length ? `Services affected: ${plan.affected_services.join(', ')}` : 'No services affected.' }}</span>
        </div>
        <ul v-if="plan.warnings.length" class="box m-0 flex list-none flex-col gap-1" style="background: color-mix(in oklch, var(--warn) 14%, transparent)" aria-label="Warnings" data-test="warnings">
          <li v-for="(w, i) in plan.warnings" :key="i" class="flex gap-2"><span class="ms text-[17px] text-warn" aria-hidden="true">warning</span>{{ w }}</li>
        </ul>

        <section v-if="okItems.length" class="flex flex-col gap-1.5" aria-label="Will change">
          <span class="label">Will change ({{ plan.ok_count }})</span>
          <ul class="list" data-test="ok-items">
            <li v-for="i in okItems" :key="i.id"><span class="min-w-0 flex-1"><span class="block truncate font-[600]">{{ i.name }}</span><span class="block truncate font-mono text-[.84em] text-text2">{{ i.path }}</span></span><span class="flex-none tabular-nums">{{ fmtBytes(i.bytes) }}</span></li>
          </ul>
        </section>
        <section v-if="blocked.length" class="flex flex-col gap-1.5" aria-label="Blocked">
          <span class="label">Blocked, will be left alone ({{ plan.blocked_count }})</span>
          <ul class="list" data-test="blocked-items">
            <li v-for="i in blocked" :key="i.id"><span class="ms text-[17px] text-text3" aria-hidden="true">lock</span><span class="min-w-0 flex-1"><span class="block truncate font-[600]">{{ i.name }}</span><span class="block text-text2">{{ i.reason ?? 'No reason given' }}</span></span></li>
          </ul>
        </section>

        <p v-if="!plan.ok_count" class="m-0 text-[.88em]" role="status" data-test="nothing">Nothing here can be changed.</p>
        <div v-else-if="expired" class="flex flex-col items-start gap-2" role="alert" data-test="expired">
          <span class="text-[.88em]">This check expired or was already used. Check again before you go on.</span>
          <button type="button" class="chip" @click="makePlan">Check again</button>
        </div>
        <!-- its own sign-in form, so password managers fill here and nowhere else -->
        <form v-else-if="!unsure" class="flex flex-col gap-1.5" autocomplete="on" @submit.prevent="go">
          <input type="email" name="username" autocomplete="username" :value="auth.user.email" readonly tabindex="-1" aria-hidden="true" class="sr-only" />
          <label class="flex flex-col gap-1.5">
            <span class="label">Your password</span>
            <input v-model="pw" type="password" name="password" autocomplete="current-password" class="field" data-test="password" @input="err = ''" />
          </label>
          <button type="submit" class="sr-only" tabindex="-1" aria-hidden="true">Confirm</button>
        </form>
        <span v-if="err && !expired" role="alert" class="text-[.84em] text-bad" data-test="error">{{ err }}</span>
      </template>
    </template>

    <template #footer>
      <span class="flex-1" />
      <template v-if="op">
        <button type="button" class="btn btn-quiet" @click="history">History</button>
        <button type="button" class="btn btn-primary" @click="close">Close</button>
      </template>
      <template v-else>
        <button v-if="unsure" type="button" class="btn btn-quiet" @click="history">History</button>
        <button type="button" class="btn btn-quiet" data-test="cancel" @click="close">Cancel</button>
        <button v-if="plan?.ok_count" type="button" class="btn" :class="meta.danger ? 'btn-danger' : 'btn-primary'" :disabled="!can" data-test="confirm" @click="go">{{ busy ? 'Sending…' : meta.go }}</button>
      </template>
    </template>
  </GlassDialog>
</template>

<style scoped>
.facts {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  gap: 4px 14px;
  margin: 0;
  font-size: 0.88em;
}
.facts dt {
  color: var(--text2);
}
.facts dd {
  margin: 0;
  font-weight: 600;
}
.box {
  border-radius: var(--r2);
  padding: 10px 12px;
  font-size: 0.86em;
}
.list {
  display: flex;
  max-height: 220px;
  flex-direction: column;
  overflow-y: auto;
  margin: 0;
  padding: 2px 12px;
  list-style: none;
  border-radius: var(--r2);
  background: var(--fill);
  font-size: 0.82em;
}
.list li {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 7px 0;
}
.list li + li {
  border-top: 1px solid var(--sep);
}
</style>
