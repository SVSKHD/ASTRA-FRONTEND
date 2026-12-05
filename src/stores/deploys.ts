import { defineStore } from 'pinia'
import { computed, reactive, ref, watch } from 'vue'
import { API_BASE, ApiError, useMockAdapters } from '@/api/client'
import {
  DEPLOY_EVENTS,
  POLL_ACTIVE_MS,
  POLL_IDLE_MS,
  POLL_STREAM_IDLE_MS,
  ciNotice,
  deployNotice,
  deploysService,
  isActive,
  pickFollow,
  runIdOf,
  type MonitorItem,
  type Notice,
  type Progress,
} from '@/services/deploys'
import { useAuth } from './auth'
import { useUi } from './ui'
import { useVersion } from './version'

const KEY = 'astra-deploy-notice'
interface Saved {
  followed: string | null
  /** `${id}:${phase}`: dismissing a running build still shows how it ended */
  dismissed: string[]
  /** null = automatic: a pill on phones, the full card on wider screens */
  collapsed: boolean | null
}
function readSaved(): Saved {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || '{}') as Partial<Saved>
    return { followed: s.followed ?? null, dismissed: Array.isArray(s.dismissed) ? s.dismissed.slice(-40) : [], collapsed: typeof s.collapsed === 'boolean' ? s.collapsed : null }
  } catch {
    return { followed: null, dismissed: [], collapsed: null }
  }
}
/** How long a verified success stays up on its own (failures stay until dismissed). */
const SUCCESS_LINGER_MS = 20_000

/**
 * The real-time build & deploy notice (one store, one floating component).
 *
 * - Source of truth: Aureon's monitor + deploy progress. The DevOps event stream (SSE) only
 *   says "something changed, look again"; without it we poll: every 4 s while something is
 *   building or deploying, every 30 s when idle (5 min with the stream connected).
 * - Hidden tab: no polling; coming back reads once.
 * - Reload: a running build is picked up again; a followed deploy that finished meanwhile
 *   still shows its outcome.
 * - Only admins see it: a 403 turns it off for the session, a 404 (older server) too.
 */
export const useDeploys = defineStore('deploys', () => {
  const live = !useMockAdapters()
  const auth = useAuth()
  const ui = useUi()

  const items = ref<MonitorItem[]>([])
  const progress = ref<Progress | null>(null)
  const state = ref<'off' | 'ok' | 'forbidden' | 'unsupported' | 'error'>('off')
  const feed = ref<'off' | 'live' | 'polling'>('off')
  const lastError = ref('')
  /** commit sha → the merge title from pr.merged events */
  const messages = reactive<Record<string, string>>({})
  const saved = reactive(readSaved())
  const persist = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(saved))
    } catch {
      /* private mode: in-memory only */
    }
  }

  const followed = computed(() => saved.followed)
  const followedItem = computed(() => items.value.find((i) => i.id === saved.followed) ?? null)
  const notice = computed<Notice | null>(() => {
    const it = followedItem.value
    if (!it) return null
    const n = it.kind === 'deploy' ? deployNotice(it, progress.value && progress.value.run_id === runIdOf(it) ? progress.value : null) : ciNotice(it)
    if (n.sha && messages[n.sha]) n.message = messages[n.sha]
    return n
  })
  const phase = (n: Notice) => (n.done ? 'done' : 'run')
  const visible = computed(() => !!notice.value && !saved.dismissed.includes(`${notice.value.id}:${phase(notice.value)}`))
  const collapsed = computed(() => saved.collapsed ?? ui.mobile)

  // ── loading ──
  let active = false
  let running: Promise<void> | null = null
  let lastOutcome: string | null = null
  function load(): Promise<void> {
    if (!active) return Promise.resolve()
    if (running) return running
    running = (async () => {
      try {
        const list = await deploysService.monitor(12)
        if (!active) return
        items.value = list
        const next = pickFollow(list, saved.followed)
        if (next !== saved.followed) {
          saved.followed = next
          lastOutcome = null
          persist()
        }
        const it = followedItem.value
        const run = it ? runIdOf(it) : null
        if (run != null) {
          const p = await deploysService.progress(run).catch((e: unknown) => {
            if (e instanceof ApiError && e.status === 404) return null
            throw e
          })
          if (!active) return
          progress.value = p
          // a verified deploy may have shipped a new frontend: look now
          if (p && p.outcome === 'completed' && lastOutcome !== 'completed') void useVersion().check(true)
          lastOutcome = p?.outcome ?? null
        } else progress.value = null
        state.value = 'ok'
        lastError.value = ''
      } catch (e) {
        const st = (e as ApiError).status
        if (st === 403 || st === 401) {
          state.value = 'forbidden'
          stop()
        } else if (st === 404) {
          state.value = 'unsupported'
          stop()
        } else if ((e as Error).name !== 'AbortError') {
          state.value = 'error'
          lastError.value = (e as Error).message || 'Couldn’t read the deploy monitor'
        }
      } finally {
        running = null
      }
    })()
    return running
  }

  // ── scheduling ──
  let timer: ReturnType<typeof setTimeout> | undefined
  const hidden = () => globalThis.document?.visibilityState === 'hidden'
  const busy = () => items.value.some(isActive) || progress.value?.outcome === 'running'
  function schedule() {
    clearTimeout(timer)
    if (!active) return
    const ms = busy() ? POLL_ACTIVE_MS : feed.value === 'live' ? POLL_STREAM_IDLE_MS : POLL_IDLE_MS
    timer = setTimeout(async () => {
      if (!hidden()) await load()
      schedule()
    }, ms)
  }
  let poke: ReturnType<typeof setTimeout> | undefined
  /** Coalesce bursts of events into one read. */
  const soon = () => {
    clearTimeout(poke)
    poke = setTimeout(() => void load().then(schedule), 300)
  }

  // ── event stream ──
  let es: EventSource | null = null
  function openStream() {
    if (es || !active || typeof EventSource === 'undefined') {
      if (typeof EventSource === 'undefined') feed.value = 'polling'
      return
    }
    const q = DEPLOY_EVENTS.map((t) => 'type=' + encodeURIComponent(t)).join('&')
    es = new EventSource(`${API_BASE}/api/v1/devops/stream?${q}`, { withCredentials: true })
    es.addEventListener('open', () => {
      feed.value = 'live'
      schedule()
    })
    const onEvent = (e: MessageEvent) => {
      try {
        const d = JSON.parse(String(e.data)) as { type?: string; sha?: string | null; title?: string }
        if (d.type === 'pr.merged' && d.sha && d.title) messages[d.sha] = d.title
      } catch {
        /* keep-alive or non-JSON frame */
      }
      soon()
    }
    es.addEventListener('message', onEvent)
    DEPLOY_EVENTS.forEach((t) => es!.addEventListener(t, onEvent as EventListener))
    es.addEventListener('error', () => {
      // the browser retries on its own; only a closed stream falls back to polling
      if (es?.readyState === EventSource.CLOSED) {
        es = null
        feed.value = 'polling'
        schedule()
      }
    })
  }
  function closeStream() {
    es?.close()
    es = null
    feed.value = 'off'
  }

  function start() {
    if (!live || active) return
    active = true
    void load().then(() => {
      if (state.value === 'ok') openStream()
      schedule()
    })
  }
  function stop() {
    active = false
    clearTimeout(timer)
    clearTimeout(poke)
    closeStream()
  }

  // ── user actions ──
  function dismiss() {
    const n = notice.value
    if (!n) return
    saved.dismissed = [...saved.dismissed.filter((d) => !d.startsWith(n.id + ':')), `${n.id}:${phase(n)}`].slice(-40)
    if (n.done) saved.followed = null
    persist()
  }
  function setCollapsed(v: boolean) {
    saved.collapsed = v
    persist()
  }
  /** The deploy log lives in Connections → Deployments. */
  function openLogs() {
    const n = notice.value
    if (n?.runId != null) ui.open('sync', { deployRun: n.runId })
  }

  // a verified success clears itself after a while; failures wait for the user
  let linger: ReturnType<typeof setTimeout> | undefined
  watch(
    () => (notice.value?.success && visible.value ? notice.value.id : null),
    (id) => {
      clearTimeout(linger)
      if (id) linger = setTimeout(() => notice.value?.id === id && dismiss(), SUCCESS_LINGER_MS)
    },
  )

  if (live) {
    watch(
      () => auth.signedIn,
      (on) => {
        if (on) return start()
        stop()
        items.value = []
        progress.value = null
        state.value = 'off'
      },
      { immediate: true },
    )
    const wake = () => {
      if (active && !hidden()) void load().then(schedule)
    }
    globalThis.document?.addEventListener('visibilitychange', wake)
    globalThis.addEventListener?.('online', wake)
  }

  return { live, items, progress, state, feed, lastError, notice, visible, collapsed, followed, load, start, stop, dismiss, setCollapsed, openLogs }
})
