import { defineStore } from 'pinia'
import { ref } from 'vue'
import { useUi } from './ui'
import { useWorkspaceSync } from './workspaceSync'

export interface BuildInfo {
  id: string
  sha: string
  message: string
  builtAt: string
}
const ATTEMPT = 'astra-update-attempt'
const CHECK_MS = 15 * 60_000
const MIN_GAP_MS = 60_000

/**
 * Frontend version management.
 *
 * The running bundle knows its own build (__BUILD__). The server's /version.json names the
 * build that is live now: the deploy swaps the whole release at once, so a new id there means
 * the new files are already being served. We look:
 *  - when a deploy finishes with health verified (stores/deploys.ts calls `check`),
 *  - when the app comes back to the foreground, and every 15 min while visible.
 * There is no service worker in this app, so there is no second cache to coordinate: index.html
 * and version.json are served no-cache and assets are content-hashed.
 *
 * Updating saves workspace edits first, then reloads exactly once. If the reload still comes
 * up on the old build (a stale cache), that build id is not offered again this session.
 */
export const useVersion = defineStore('version', () => {
  const current: BuildInfo = typeof __BUILD__ !== 'undefined' ? __BUILD__ : { id: 'dev', sha: '', message: '', builtAt: '' }
  const available = ref<BuildInfo | null>(null)
  const updating = ref(false)
  const error = ref('')
  const enabled = import.meta.env.PROD && typeof fetch !== 'undefined'
  let suppressed: string | null = null
  try {
    const tried = sessionStorage.getItem(ATTEMPT)
    if (tried) {
      sessionStorage.removeItem(ATTEMPT)
      if (tried !== current.id) suppressed = tried
    }
  } catch {
    /* storage blocked */
  }

  let lastCheck = 0
  let running: Promise<void> | null = null
  function check(force = false): Promise<void> {
    if (!enabled) return Promise.resolve()
    if (running) return running
    if (!force && Date.now() - lastCheck < MIN_GAP_MS) return Promise.resolve()
    lastCheck = Date.now()
    running = (async () => {
      try {
        const r = await fetch('/version.json?_=' + Date.now(), { cache: 'no-store', credentials: 'same-origin' })
        if (!r.ok || !(r.headers.get('content-type') || '').includes('json')) return
        const v = (await r.json()) as Partial<BuildInfo>
        if (typeof v.id !== 'string' || !v.id) return
        available.value = v.id !== current.id && v.id !== suppressed ? (v as BuildInfo) : null
      } catch {
        /* offline: try again later */
      } finally {
        running = null
      }
    })()
    return running
  }

  /** Open dialogs would be closed by a reload (drafts are kept in the workspace store). */
  const openWindows = () => useUi().stack.length

  async function update() {
    const next = available.value
    if (!next || updating.value) return
    updating.value = true
    error.value = ''
    const sync = useWorkspaceSync()
    try {
      if (sync.live) {
        await Promise.race([sync.flush(), new Promise((r) => setTimeout(r, 5000))])
        if (sync.pending > 0) {
          error.value = 'Some changes haven’t reached Aureon yet. Try again in a moment so nothing is lost.'
          updating.value = false
          return
        }
      }
      try {
        sessionStorage.setItem(ATTEMPT, next.id)
      } catch {
        /* reload still works */
      }
      location.reload()
    } catch (e) {
      error.value = (e as Error).message || 'Update failed'
      updating.value = false
    }
  }

  if (enabled) {
    const vis = () => document.visibilityState === 'visible'
    document.addEventListener('visibilitychange', () => vis() && void check())
    setInterval(() => vis() && void check(), CHECK_MS)
    setTimeout(() => void check(true), 5_000)
  }

  return { current, available, updating, error, check, update, openWindows }
})
