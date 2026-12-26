/**
 * The profile page's state: the document shown (the owner's draft, or the published one for a
 * visitor), saving, undo/redo and open editors. Every change is saved to Aureon right away; the
 * status says Saving / Saved / Not saved, and nothing claims to be saved before Aureon answers.
 * Nothing is kept in browser storage: a failed save stays in memory with Retry, and leaving the
 * page with unsaved work asks first.
 */
import { defineStore } from 'pinia'
import { computed, reactive, ref, shallowRef } from 'vue'
import { ProfileError, imageUrl, profileApi } from './api'
import { clone } from './doc'
import type { OwnedProfile, ProfileDoc } from './types'

export type SaveState = 'idle' | 'saving' | 'saved' | 'failed' | 'stale'
const UNDO_LIMIT = 60

export const useProfile = defineStore('profile', () => {
  const handle = ref('')
  const phase = ref<'loading' | 'ready' | 'unpublished' | 'error'>('loading')
  const loadError = ref('')
  const owner = ref(false)
  const doc = shallowRef<ProfileDoc | null>(null)
  const publishedAt = ref<string | null>(null)
  const hasPublished = ref(false)
  const hasUnpublished = ref(false)
  const version = ref(0)
  const save = reactive({ state: 'idle' as SaveState, message: '' })
  const undoStack = shallowRef<ProfileDoc[]>([])
  const redoStack = shallowRef<ProfileDoc[]>([])
  const editors = reactive(new Map<string, boolean>())
  const preview = ref(false)
  const previewDoc = shallowRef<ProfileDoc | null>(null)
  const busy = ref<'' | 'publish' | 'unpublish' | 'preview'>('')

  const shown = computed(() => (preview.value ? previewDoc.value : doc.value))
  const editable = computed(() => owner.value && !preview.value)
  const unsaved = computed(() => save.state === 'saving' || save.state === 'failed' || save.state === 'stale' || [...editors.values()].some(Boolean))

  function takeOwned(p: OwnedProfile) {
    handle.value = p.handle
    version.value = p.version
    hasUnpublished.value = p.has_unpublished
    hasPublished.value = !!p.published
    publishedAt.value = p.published_at
  }

  /** Load as the owner (admin) when signed in as one, else the published page. */
  async function load(asOwner: boolean) {
    phase.value = 'loading'
    loadError.value = ''
    if (asOwner) {
      try {
        const list = await profileApi.list()
        const p = list.find((x) => x.is_primary) ?? list[0]
        if (p) {
          owner.value = true
          takeOwned(p)
          doc.value = p.draft
          undoStack.value = []
          redoStack.value = []
          save.state = 'idle'
          phase.value = 'ready'
          return
        }
      } catch (e) {
        // not an admin (403): show the public page like any visitor
        if (!(e instanceof ProfileError && e.status === 403)) return fail(e)
      }
    }
    owner.value = false
    try {
      const p = await profileApi.public()
      handle.value = p.handle
      publishedAt.value = p.published_at
      doc.value = p.document
      phase.value = 'ready'
    } catch (e) {
      if (e instanceof ProfileError && e.status === 404 && e.code !== 'needs_update') phase.value = 'unpublished'
      else fail(e)
    }
  }
  function fail(e: unknown) {
    loadError.value = (e as Error).message || 'The profile couldn’t be loaded.'
    phase.value = 'error'
  }

  // --- saving ---------------------------------------------------------------------------------
  let inflight: Promise<void> | null = null
  let again = false
  async function persist(): Promise<void> {
    if (!owner.value || !doc.value) return
    if (inflight) {
      again = true
      return inflight
    }
    save.state = 'saving'
    save.message = ''
    inflight = (async () => {
      do {
        again = false
        try {
          const r = await profileApi.save(handle.value, version.value, doc.value!)
          takeOwned(r)
          save.state = again ? 'saving' : 'saved'
        } catch (e) {
          again = false
          const pe = e as ProfileError
          save.state = pe.code === 'stale' ? 'stale' : 'failed'
          save.message = pe.message
        }
      } while (again)
    })()
    try {
      await inflight
    } finally {
      inflight = null
    }
  }
  const settled = () => inflight ?? Promise.resolve()

  /** Apply one change to the draft, remember it for Undo, and save it. */
  function commit(change: (d: ProfileDoc) => void): Promise<void> {
    if (!doc.value || !owner.value) return Promise.resolve()
    const before = doc.value
    const next = clone(before)
    change(next)
    undoStack.value = [...undoStack.value, before].slice(-UNDO_LIMIT)
    redoStack.value = []
    doc.value = next
    return persist()
  }
  function undo() {
    const u = undoStack.value
    if (!u.length || !doc.value) return
    redoStack.value = [...redoStack.value, doc.value]
    doc.value = u[u.length - 1]
    undoStack.value = u.slice(0, -1)
    void persist()
  }
  function redo() {
    const r = redoStack.value
    if (!r.length || !doc.value) return
    undoStack.value = [...undoStack.value, doc.value]
    doc.value = r[r.length - 1]
    redoStack.value = r.slice(0, -1)
    void persist()
  }

  async function publish() {
    await settled()
    if (save.state === 'failed' || save.state === 'stale') return
    busy.value = 'publish'
    try {
      takeOwned(await profileApi.publish(handle.value, version.value))
      return true
    } catch (e) {
      save.message = (e as Error).message
      if ((e as ProfileError).code === 'stale') save.state = 'stale'
      return false
    } finally {
      busy.value = ''
    }
  }
  async function unpublish() {
    busy.value = 'unpublish'
    try {
      takeOwned(await profileApi.unpublish(handle.value))
      return true
    } catch (e) {
      save.message = (e as Error).message
      return false
    } finally {
      busy.value = ''
    }
  }
  /** The draft exactly as visitors would get it: filtered by Aureon, not by the app. */
  async function setPreview(on: boolean) {
    if (!on) {
      preview.value = false
      return
    }
    await settled()
    busy.value = 'preview'
    try {
      previewDoc.value = (await profileApi.preview(handle.value)).document
      preview.value = true
    } catch (e) {
      save.message = (e as Error).message
    } finally {
      busy.value = ''
    }
  }

  function upload(file: File, onProgress?: (f: number) => void) {
    return profileApi.upload(handle.value, file, onProgress)
  }
  const img = (id: string | null | undefined) => (id && handle.value ? imageUrl(handle.value, id, owner.value) : '')

  /** Inline editors report whether they hold unsaved typing (for the leave guard). */
  function editor(key: string, dirty: boolean | null) {
    if (dirty === null) editors.delete(key)
    else editors.set(key, dirty)
  }

  return {
    handle, phase, loadError, owner, doc, shown, editable, version, save, hasPublished, hasUnpublished, publishedAt,
    undoStack, redoStack, preview, busy, unsaved, editors,
    load, commit, persist, undo, redo, publish, unpublish, setPreview, upload, img, editor, settled,
  }
})
