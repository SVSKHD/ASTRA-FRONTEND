<script setup lang="ts">
// Settings → Music API: the apps that use Aureon Music (backend docs/46-music.md) and their
// API keys. Admin only, over the admin session and CSRF like every settings write.
//
// A key's plaintext comes back once, from "Issue key" or "Regenerate". It lives in `reveal`
// while the copy dialog is open and is dropped when the dialog closes or the page unmounts:
// never stored, logged or put in the URL. Lists show only the key's public prefix.
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import Checkbox from '@/components/ui/Checkbox.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import FormField from '@/components/ui/FormField.vue'
import Modal from '@/components/ui/Modal.vue'
import NumberInput from '@/components/ui/NumberInput.vue'
import Select from '@/components/ui/Select.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import TextInput from '@/components/ui/TextInput.vue'
import { aureon } from '@/api/client'
import { codeOf, must } from '@/control/api'
import {
  DEFAULT_CLIENT_SCOPES,
  DEFAULT_KEY_DAYS,
  MAX_KEY_DAYS,
  MUSIC_SCOPES,
  checkClient,
  checkKey,
  errorText,
  keyState,
  scopeLabel,
  shortDate,
  type DraftErrors,
  type MusicClient,
  type MusicKey,
  type MusicKeyCreated,
} from '@/control/musicKeys'
import { ago } from '@/trading/format'
import { useLoad } from '@/trading/useLoad'

const BASE = '/api/v1/music/admin'

// --- clients ---------------------------------------------------------------------------------
const missing = ref(false)
const clients = useLoad(async () => {
  const r = await aureon.GET(`${BASE}/clients`)
  missing.value = r.response.status === 404
  return missing.value ? [] : must(r).items
})
const selectedId = ref('')
const client = computed<MusicClient | null>(
  () => clients.data.value?.find((c) => c.id === selectedId.value) ?? null,
)
const clientOptions = computed(() =>
  (clients.data.value ?? []).map((c) => ({
    value: c.id,
    label: c.active ? `${c.name} (${c.slug})` : `${c.name} (${c.slug}, disabled)`,
  })),
)
watch(
  () => clients.data.value,
  (list) => {
    if (list?.length && !list.some((c) => c.id === selectedId.value)) selectedId.value = list[0].id
  },
)

// --- keys of the selected client ----------------------------------------------------------------
const showAll = ref(false)
const keys = ref<MusicKey[] | null>(null)
const keysError = ref('')
async function loadKeys() {
  const id = selectedId.value
  keysError.value = ''
  if (!id) {
    keys.value = null
    return
  }
  try {
    const r = await aureon.GET(`${BASE}/clients/{client_id}/keys`, {
      params: { path: { client_id: id }, query: showAll.value ? {} : { active: true } },
    })
    if (id === selectedId.value) keys.value = must(r).items
  } catch (e) {
    keysError.value = (e as Error).message || 'Could not load the keys.'
  }
}
watch([selectedId, showAll], () => {
  keys.value = null
  void loadKeys()
})

// --- one status line for the last action ------------------------------------------------------
const notice = ref<{ tone: 'danger' | 'success'; text: string } | null>(null)
function failed(r: { error?: unknown; response: Response }, fallback: string): string {
  return errorText(codeOf(r.error), r.response.status, fallback)
}

// --- new client ------------------------------------------------------------------------------
const clientOpen = ref(false)
const clientDraft = reactive({ slug: '', name: '', scopes: [...DEFAULT_CLIENT_SCOPES] })
const clientErrors = ref<DraftErrors>({})
const busy = ref('')
function startClient() {
  Object.assign(clientDraft, { slug: '', name: '', scopes: [...DEFAULT_CLIENT_SCOPES] })
  clientErrors.value = {}
  notice.value = null
  clientOpen.value = true
}
async function createClient() {
  const taken = (clients.data.value ?? []).map((c) => c.slug)
  clientErrors.value = checkClient(clientDraft, taken)
  if (Object.keys(clientErrors.value).length) return
  busy.value = 'client'
  try {
    const r = await aureon.POST(`${BASE}/clients`, {
      body: {
        slug: clientDraft.slug.trim(),
        name: clientDraft.name.trim(),
        scopes: [...clientDraft.scopes],
      },
    })
    if (!r.response.ok || !r.data) {
      notice.value = { tone: 'danger', text: failed(r, 'Could not add the client.') }
      return
    }
    clientOpen.value = false
    await clients.reload()
    selectedId.value = r.data.id
    notice.value = { tone: 'success', text: `Added ${r.data.name}. Issue it a key next.` }
  } finally {
    busy.value = ''
  }
}

// --- issue a key -----------------------------------------------------------------------------
const keyOpen = ref(false)
const keyDraft = reactive<{ name: string; days: number | null; scopes: string[] }>({
  name: '',
  days: DEFAULT_KEY_DAYS,
  scopes: [],
})
const keyErrors = ref<DraftErrors>({})
function startKey() {
  if (!client.value) return
  Object.assign(keyDraft, {
    name: `${client.value.slug}-music`,
    days: DEFAULT_KEY_DAYS,
    scopes: [...client.value.scopes],
  })
  keyErrors.value = {}
  notice.value = null
  keyOpen.value = true
}
async function createKey() {
  const c = client.value
  if (!c) return
  keyErrors.value = checkKey(keyDraft)
  if (Object.keys(keyErrors.value).length) return
  busy.value = 'key'
  try {
    const r = await aureon.POST(`${BASE}/clients/{client_id}/keys`, {
      params: { path: { client_id: c.id } },
      body: {
        name: keyDraft.name.trim(),
        scopes: [...keyDraft.scopes],
        expires_in_days: keyDraft.days,
      },
    })
    if (!r.response.ok || !r.data) {
      notice.value = { tone: 'danger', text: failed(r, 'Could not issue the key.') }
      return
    }
    keyOpen.value = false
    show(r.data, 'issued')
    void loadKeys()
  } finally {
    busy.value = ''
  }
}

// --- revoke and regenerate, each confirmed first -------------------------------------------------
const confirming = ref<{ kind: 'revoke' | 'regenerate'; key: MusicKey } | null>(null)
async function confirmAction() {
  const c = client.value
  const pending = confirming.value
  if (!c || !pending) return
  const path = { client_id: c.id, key_id: pending.key.id }
  busy.value = pending.kind
  try {
    if (pending.kind === 'revoke') {
      const r = await aureon.DELETE(`${BASE}/clients/{client_id}/keys/{key_id}`, {
        params: { path },
      })
      if (!r.response.ok) {
        notice.value = { tone: 'danger', text: failed(r, 'Could not revoke the key.') }
      } else {
        notice.value = {
          tone: 'success',
          text: `Revoked ${pending.key.name} (${pending.key.prefix}). It stopped working at once.`,
        }
      }
    } else {
      const r = await aureon.POST(`${BASE}/clients/{client_id}/keys/{key_id}/regenerate`, {
        params: { path },
      })
      if (!r.response.ok || !r.data) {
        notice.value = { tone: 'danger', text: failed(r, 'Could not regenerate the key.') }
      } else {
        show(r.data, 'regenerated')
      }
    }
    confirming.value = null
    void loadKeys()
  } finally {
    busy.value = ''
  }
}

// --- the one-time reveal ---------------------------------------------------------------------
const reveal = ref<{ key: MusicKey; secret: string; kind: 'issued' | 'regenerated' } | null>(null)
const copied = ref<'' | 'yes' | 'failed'>('')
function show(created: MusicKeyCreated, kind: 'issued' | 'regenerated') {
  copied.value = ''
  reveal.value = { key: created.key, secret: created.api_key, kind }
}
async function copy() {
  const secret = reveal.value?.secret
  if (!secret) return
  try {
    if (!navigator.clipboard?.writeText) throw new Error('no clipboard')
    await navigator.clipboard.writeText(secret)
    copied.value = 'yes'
  } catch {
    copied.value = 'failed'
  }
}
function closeReveal() {
  const r = reveal.value
  reveal.value = null
  copied.value = ''
  if (r)
    notice.value = {
      tone: 'success',
      text:
        r.kind === 'regenerated'
          ? `Regenerated ${r.key.name}: the new key starts ${r.key.prefix}; the old one no longer works.`
          : `Issued ${r.key.name} (${r.key.prefix}).`,
    }
}
onBeforeUnmount(() => {
  reveal.value = null
})

const scopeSummary = (scopes: string[]) => scopes.map(scopeLabel).join(', ')
function toggle(list: string[], scope: string, on: boolean) {
  const at = list.indexOf(scope)
  if (on && at < 0) list.push(scope)
  if (!on && at >= 0) list.splice(at, 1)
}
</script>

<template>
  <Card class="mk" data-testid="music-api-keys">
    <template #header>
      <div class="mk__head">
        <h3 class="mk__title">Music API</h3>
        <p class="mk__purpose">
          Apps that use Aureon Music and their API keys. A key is shown once, when it is issued or
          regenerated; afterwards only its first characters are.
        </p>
      </div>
    </template>

    <p
      v-if="notice"
      class="mk__notice"
      :class="`is-${notice.tone}`"
      :role="notice.tone === 'danger' ? 'alert' : 'status'"
      data-testid="music-notice"
    >
      {{ notice.text }}
    </p>

    <EmptyState
      v-if="missing"
      title="Music is not on this server"
      description="This Aureon server has no Music API yet. Deploy the version with /api/v1/music to manage its keys here."
    />
    <EmptyState
      v-else-if="clients.error.value"
      title="Could not load music clients"
      :description="clients.error.value"
    >
      <template #action>
        <Button size="sm" variant="secondary" @click="clients.reload()">Retry</Button>
      </template>
    </EmptyState>
    <Skeleton v-else-if="!clients.data.value" :lines="4" aria-busy="true" />
    <EmptyState
      v-else-if="!clients.data.value.length"
      title="No apps yet"
      description="Add the app that will call the Music API, then issue it a key."
    >
      <template #action>
        <Button size="sm" variant="primary" data-testid="music-add-client" @click="startClient"
          >Add client</Button
        >
      </template>
    </EmptyState>

    <template v-else>
      <div class="mk__bar">
        <FormField v-slot="f" label="Client" class="mk__client">
          <Select
            v-bind="f"
            v-model="selectedId"
            :options="clientOptions"
            size="sm"
            data-testid="music-client"
          />
        </FormField>
        <div class="mk__actions">
          <Button size="sm" variant="secondary" data-testid="music-add-client" @click="startClient"
            >Add client</Button
          >
          <Button
            size="sm"
            variant="primary"
            :disabled="!client?.active"
            data-testid="music-issue-key"
            @click="startKey"
            >Issue key</Button
          >
        </div>
      </div>
      <p v-if="client" class="mk__meta">
        <span class="mk__mono">{{ client.slug }}</span> · {{ scopeSummary(client.scopes) }}
        <template v-if="!client.active"> · disabled: its keys do not work</template>
      </p>

      <div class="mk__listhead">
        <h4 class="mk__subtitle">{{ showAll ? 'All keys' : 'Active keys' }}</h4>
        <Checkbox v-model="showAll" label="Show revoked and expired" />
      </div>
      <p v-if="keysError" class="mk__notice is-danger" role="alert">{{ keysError }}</p>
      <Skeleton v-else-if="!keys" :lines="2" aria-busy="true" />
      <p v-else-if="!keys.length" class="mk__empty" data-testid="music-no-keys">
        {{ showAll ? 'This client has no keys.' : 'No active keys. Issue one to connect the app.' }}
      </p>
      <ul v-else class="mk__keys" data-testid="music-keys">
        <li v-for="k in keys" :key="k.id" class="mk__key" :data-key="k.prefix">
          <div class="mk__ktext">
            <p class="mk__kname">
              {{ k.name }} <span class="mk__mono mk__prefix">{{ k.prefix }}…</span>
            </p>
            <p class="mk__kmeta">
              <span>{{ scopeSummary(k.scopes) }}</span>
              <span aria-hidden="true">·</span>
              <span v-if="k.revoked_at">Revoked {{ shortDate(k.revoked_at) }}</span>
              <span v-else>Expires {{ shortDate(k.expires_at) }}</span>
              <span aria-hidden="true">·</span>
              <span>{{ k.last_used_at ? `Used ${ago(k.last_used_at)}` : 'Never used' }}</span>
            </p>
          </div>
          <Badge v-bind="keyState(k)" />
          <div v-if="keyState(k).usable" class="mk__kactions">
            <Button
              size="sm"
              variant="ghost"
              data-testid="music-regenerate"
              @click="confirming = { kind: 'regenerate', key: k }"
              >Regenerate</Button
            >
            <Button
              size="sm"
              variant="ghost"
              data-testid="music-revoke"
              @click="confirming = { kind: 'revoke', key: k }"
              >Revoke</Button
            >
          </div>
          <span v-else class="mk__kactions" aria-hidden="true"></span>
        </li>
      </ul>
    </template>

    <!-- New client -->
    <Modal :open="clientOpen" title="Add a music client" size="sm" @close="clientOpen = false">
      <form
        class="cc-form"
        novalidate
        data-testid="music-client-form"
        @submit.prevent="createClient"
      >
        <FormField
          v-slot="f"
          label="Slug"
          required
          :error="clientErrors.slug"
          hint="A short id for the app, such as aquakart. It cannot be changed later."
        >
          <TextInput
            v-bind="f"
            v-model="clientDraft.slug"
            autocomplete="off"
            data-testid="music-client-slug"
          />
        </FormField>
        <FormField v-slot="f" label="Name" required :error="clientErrors.name">
          <TextInput
            v-bind="f"
            v-model="clientDraft.name"
            autocomplete="off"
            data-testid="music-client-name"
          />
        </FormField>
        <fieldset class="mk__scopes" data-testid="music-client-scopes">
          <legend class="mk__legend">Scopes the app may be given</legend>
          <Checkbox
            v-for="s in MUSIC_SCOPES"
            :key="s.scope"
            :model-value="clientDraft.scopes.includes(s.scope)"
            :label="`${s.label}: ${s.hint}`"
            :data-scope="s.scope"
            @update:model-value="toggle(clientDraft.scopes, s.scope, $event)"
          />
          <p v-if="clientErrors.scopes" class="mk__notice is-danger" role="alert">
            {{ clientErrors.scopes }}
          </p>
        </fieldset>
        <div class="tp-row">
          <Button
            type="submit"
            variant="primary"
            :loading="busy === 'client'"
            data-testid="music-client-submit"
            >Add client</Button
          >
          <Button variant="secondary" :disabled="busy === 'client'" @click="clientOpen = false"
            >Cancel</Button
          >
        </div>
      </form>
    </Modal>

    <!-- Issue a key -->
    <Modal
      :open="keyOpen"
      :title="`Issue a key for ${client?.name ?? ''}`"
      size="sm"
      @close="keyOpen = false"
    >
      <form class="cc-form" novalidate data-testid="music-key-form" @submit.prevent="createKey">
        <FormField
          v-slot="f"
          label="Key name"
          required
          :error="keyErrors.name"
          hint="Where it is used, so you know which key to revoke."
        >
          <TextInput
            v-bind="f"
            v-model="keyDraft.name"
            autocomplete="off"
            data-testid="music-key-name"
          />
        </FormField>
        <FormField v-slot="f" label="Valid for" required :error="keyErrors.days">
          <NumberInput
            v-bind="f"
            v-model="keyDraft.days"
            :min="1"
            :max="MAX_KEY_DAYS"
            :step="1"
            suffix="days"
            data-testid="music-key-days"
          />
        </FormField>
        <fieldset class="mk__scopes">
          <legend class="mk__legend">Scopes</legend>
          <Checkbox
            v-for="s in client?.scopes ?? []"
            :key="s"
            :model-value="keyDraft.scopes.includes(s)"
            :label="scopeLabel(s)"
            :data-scope="s"
            @update:model-value="toggle(keyDraft.scopes, s, $event)"
          />
          <p v-if="keyErrors.scopes" class="mk__notice is-danger" role="alert">
            {{ keyErrors.scopes }}
          </p>
        </fieldset>
        <div class="tp-row">
          <Button
            type="submit"
            variant="primary"
            :loading="busy === 'key'"
            data-testid="music-key-submit"
            >Issue key</Button
          >
          <Button variant="secondary" :disabled="busy === 'key'" @click="keyOpen = false"
            >Cancel</Button
          >
        </div>
      </form>
    </Modal>

    <!-- Confirm revoke / regenerate -->
    <Modal
      :open="!!confirming"
      :title="confirming?.kind === 'revoke' ? 'Revoke this key?' : 'Regenerate this key?'"
      size="sm"
      @close="confirming = null"
    >
      <div v-if="confirming" class="cc-form" data-testid="music-confirm">
        <p class="mk__body">
          <strong>{{ confirming.key.name }}</strong>
          <span class="mk__mono"> ({{ confirming.key.prefix }}…)</span>
          <template v-if="confirming.kind === 'revoke'">
            stops working at once. Any app still using it gets 401 until it has a new key.
          </template>
          <template v-else>
            is replaced by a new key with the same name and scopes, valid as long as this one was
            issued for. This key stops working at once, so update the app's secret straight away.
          </template>
        </p>
        <div class="tp-row">
          <Button
            :variant="confirming.kind === 'revoke' ? 'danger' : 'primary'"
            :loading="busy === confirming.kind"
            data-testid="music-confirm-yes"
            @click="confirmAction"
            >{{ confirming.kind === 'revoke' ? 'Revoke' : 'Regenerate' }}</Button
          >
          <Button variant="secondary" :disabled="!!busy" @click="confirming = null">Cancel</Button>
        </div>
      </div>
    </Modal>

    <!-- The one-time reveal -->
    <Modal :open="!!reveal" title="Copy the new key" size="sm" @close="closeReveal">
      <div v-if="reveal" class="cc-form" data-testid="music-reveal">
        <p class="mk__body">
          This is the only time this key is shown. Store it in {{ client?.name ?? 'the app' }}’s
          secret store, never in code or chat.
        </p>
        <code class="mk__secret" data-testid="music-secret">{{ reveal.secret }}</code>
        <p class="mk__meta">
          {{ reveal.key.name }} · {{ scopeSummary(reveal.key.scopes) }} · expires
          {{ shortDate(reveal.key.expires_at) }}
        </p>
        <p
          class="mk__notice"
          :class="copied === 'failed' ? 'is-danger' : 'is-success'"
          role="status"
          aria-live="polite"
        >
          <template v-if="copied === 'yes'">Copied to the clipboard.</template>
          <template v-else-if="copied === 'failed'"
            >The browser blocked the clipboard. Select the key and copy it.</template
          >
        </p>
        <div class="tp-row">
          <Button variant="primary" data-testid="music-copy" @click="copy">Copy key</Button>
          <Button
            :variant="copied === 'yes' ? 'secondary' : 'ghost'"
            data-testid="music-reveal-done"
            @click="closeReveal"
            >{{ copied === 'yes' ? 'Done' : 'Close without copying' }}</Button
          >
        </div>
      </div>
    </Modal>
  </Card>
</template>

<style scoped>
.mk__head {
  display: flex;
  flex-direction: column;
  gap: var(--sp-1);
  min-width: 0;
}
.mk__title,
.mk__subtitle {
  margin: 0;
  font-size: var(--text-md);
  line-height: var(--lh-md);
  color: var(--text-primary, var(--theme-text));
}
.mk__subtitle {
  font-size: var(--text-sm);
  line-height: var(--lh-sm);
}
.mk__purpose,
.mk__meta,
.mk__empty,
.mk__body {
  min-width: 0;
  margin: 0;
  font-size: var(--text-sm);
  line-height: var(--lh-sm);
  color: var(--text-secondary, var(--theme-dim));
  overflow-wrap: anywhere;
}
.mk__body {
  color: var(--text-primary, var(--theme-text));
}
.mk__notice {
  margin: 0;
  min-height: var(--lh-sm);
  font-size: var(--text-sm);
  line-height: var(--lh-sm);
}
.mk__notice.is-danger {
  color: var(--theme-danger);
}
.mk__notice.is-success {
  color: var(--theme-success);
}
.mk__bar {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--sp-3);
  min-width: 0;
}
.mk__client {
  flex: 1 1 16rem;
  min-width: 0;
}
.mk__actions,
.mk__kactions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--sp-2);
}
.mk__listhead {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--sp-2);
  margin-top: var(--sp-2);
}
.mk__mono {
  font-family: var(--font-mono);
}
.mk__prefix {
  font-size: var(--text-xs);
  color: var(--text-secondary, var(--theme-dim));
}
.mk__keys {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
}
.mk__key {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto auto;
  align-items: center;
  gap: var(--sp-3);
  min-width: 0;
  min-height: 56px;
  padding: var(--sp-2) 0;
  border-bottom: 1px solid var(--border-subtle, var(--glass-border));
}
.mk__key:last-child {
  border-bottom: none;
}
.mk__ktext {
  min-width: 0;
}
.mk__kname {
  min-width: 0;
  margin: 0;
  font-size: var(--text-sm);
  line-height: var(--lh-sm);
  color: var(--text-primary, var(--theme-text));
  overflow-wrap: anywhere;
}
.mk__kmeta {
  display: flex;
  flex-wrap: wrap;
  gap: var(--sp-1);
  margin: 0;
  font-size: var(--text-xs);
  line-height: var(--lh-xs);
  color: var(--text-secondary, var(--theme-dim));
}
.mk__scopes {
  display: flex;
  flex-direction: column;
  gap: var(--sp-2);
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}
.mk__legend {
  margin-bottom: var(--sp-1);
  padding: 0;
  font-size: var(--text-sm);
  line-height: var(--lh-sm);
  color: var(--text-primary, var(--theme-text));
}
.mk__secret {
  min-width: 0;
  display: block;
  padding: var(--sp-2) var(--sp-3);
  border: 1px solid var(--border-subtle, var(--glass-border));
  border-radius: var(--radius-control, 6px);
  background: var(--bg-elevated, var(--glass-card));
  font-family: var(--font-mono);
  font-size: var(--text-sm);
  line-height: var(--lh-sm);
  color: var(--text-primary, var(--theme-text));
  overflow-wrap: anywhere;
  user-select: all;
}
@media (max-width: 520px) {
  /* The actions drop under the key rather than squeezing its name to a sliver. */
  .mk__key {
    grid-template-columns: minmax(0, 1fr) auto;
  }
  .mk__kactions {
    grid-column: 1 / -1;
  }
}
</style>
