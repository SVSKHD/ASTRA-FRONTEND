import { defineStore } from 'pinia'
import { computed, ref, shallowRef } from 'vue'
import { useUi } from '@/stores/ui'
import { useWorkspace } from '@/stores/workspace'
import { copyText } from '@/lib/clipboard'
import { musicKeysService, type MusicClient, type MusicKey, type NewClient, type NewKey } from '@/services/musicKeys'
import { errorText } from './musicKeys'

/**
 * Music API clients and keys (Settings → Integrations → Music API).
 *
 * `reveal` holds a key's plaintext between "issue/regenerate" and closing the copy dialog
 * (any way: button, backdrop, Esc, back swipe). Nothing else ever sees it: the Timeline and
 * toasts name keys by their prefix only.
 */
export const useMusicKeys = defineStore('musicKeys', () => {
  const ui = useUi()
  const ws = useWorkspace()

  const clients = ref<MusicClient[] | null>(null)
  /** Aureon answered 404: no Music API on this server */
  const missing = ref(false)
  const error = ref('')
  const sel = ref('')
  const client = computed(() => clients.value?.find((c) => c.id === sel.value) ?? null)
  const keys = ref<MusicKey[] | null>(null)
  const keysError = ref('')
  const activeOnly = ref(true)
  const busy = ref('')

  async function load() {
    error.value = ''
    try {
      const list = await musicKeysService.clients()
      missing.value = list === null
      clients.value = list ?? []
      if (clients.value.length && !clients.value.some((c) => c.id === sel.value)) sel.value = clients.value[0].id
      await loadKeys()
    } catch (e) {
      error.value = errorText(e, 'Could not load music clients')
    }
  }
  async function loadKeys() {
    const id = sel.value
    keysError.value = ''
    if (!id) {
      keys.value = null
      return
    }
    try {
      const list = await musicKeysService.keys(id, activeOnly.value)
      if (id === sel.value) keys.value = list
    } catch (e) {
      keysError.value = errorText(e, 'Could not load the keys')
    }
  }
  function pick(id: string) {
    if (id === sel.value) return
    sel.value = id
    keys.value = null
    void loadKeys()
  }
  function setActiveOnly(v: boolean) {
    activeOnly.value = v
    keys.value = null
    void loadKeys()
  }

  /** null on success, else the sentence to show */
  async function addClient(c: NewClient): Promise<string | null> {
    busy.value = 'client'
    try {
      const out = await musicKeysService.addClient(c)
      clients.value = [...(clients.value ?? []), out].sort((a, b) => a.slug.localeCompare(b.slug))
      pick(out.id)
      ws.addLog('key_change', `Music client ${out.name} added`, null, 'music')
      ui.toast(`Added ${out.name} · issue it a key next`, 'library_music')
      return null
    } catch (e) {
      return errorText(e, 'Could not add the client')
    } finally {
      busy.value = ''
    }
  }

  // --- the one-time reveal -------------------------------------------------------------
  const reveal = shallowRef<{ key: MusicKey; secret: string; kind: 'issued' | 'regenerated' } | null>(null)
  const copied = ref<'' | 'yes' | 'failed'>('')
  function show(key: MusicKey, secret: string, kind: 'issued' | 'regenerated') {
    copied.value = ''
    reveal.value = { key, secret, kind }
    ui.onClose('mReveal', clearReveal)
    ui.open('mReveal', {})
  }
  function clearReveal() {
    reveal.value = null
    copied.value = ''
  }
  async function copy() {
    const secret = reveal.value?.secret
    if (!secret) return
    copied.value = (await copyText(secret)) ? 'yes' : 'failed'
  }

  async function issue(k: NewKey): Promise<string | null> {
    const c = client.value
    if (!c) return 'Pick a client first'
    busy.value = 'key'
    try {
      const out = await musicKeysService.issue(c.id, k)
      ws.addLog('key_change', `Music key ${out.key.name} (${out.key.prefix}) issued for ${c.name}`, null, 'music')
      void loadKeys()
      ui.close('mKey')
      show(out.key, out.secret, 'issued')
      return null
    } catch (e) {
      return errorText(e, 'Could not issue the key')
    } finally {
      busy.value = ''
    }
  }

  async function act(keyId: string, action: 'revoke' | 'regenerate'): Promise<string | null> {
    const c = client.value
    const k = keys.value?.find((x) => x.id === keyId)
    if (!c || !k) return 'That key is no longer listed. Reload'
    busy.value = action
    try {
      if (action === 'revoke') {
        await musicKeysService.revoke(c.id, keyId)
        ws.addLog('key_change', `Music key ${k.name} (${k.prefix}) revoked`, null, 'music')
        ui.close('mConfirm')
        ui.toast(`Revoked ${k.name} · it stopped working at once`, 'key_off')
      } else {
        const out = await musicKeysService.regenerate(c.id, keyId)
        ws.addLog('key_change', `Music key ${k.name} regenerated (${k.prefix} → ${out.key.prefix})`, null, 'music')
        ui.close('mConfirm')
        show(out.key, out.secret, 'regenerated')
      }
      void loadKeys()
      return null
    } catch (e) {
      return errorText(e, action === 'revoke' ? 'Could not revoke the key' : 'Could not regenerate the key')
    } finally {
      busy.value = ''
    }
  }

  return { clients, missing, error, sel, client, keys, keysError, activeOnly, busy, reveal, copied, load, loadKeys, pick, setActiveOnly, addClient, issue, act, copy, clearReveal }
})
