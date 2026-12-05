import { defineStore } from 'pinia'
import { computed, ref } from 'vue'

/**
 * What the workspace sync did, kept on this device across reloads, so a problem like
 * "a deleted task came back" can be traced on a phone without developer tools.
 *
 * Holds ids, titles and HTTP status codes only: no cookies, tokens or item contents.
 */
export type SyncKind =
  | 'load' // workspace read from Aureon
  | 'put' // an item saved
  | 'delete' // an item deleted
  | 'in' // another device's change arrived
  | 'gone-in' // another device deleted something
  | 'stale' // an old copy of a deleted item was ignored
  | 'back' // an item deleted earlier came back
  | 'resume' // a delete that hadn't reached Aureon was finished after a reload
  | 'import' // dev01 import step
  | 'error'
export interface SyncEntry {
  at: number
  kind: SyncKind
  /** namespace without the astra-ws4. prefix: tasks, notes, … */
  ns?: string
  id?: string
  title?: string
  /** HTTP status, 0 = network error */
  status?: number
  note?: string
}

const KEY = 'astra-sync-log'
const MAX = 400
const DEVICE_KEY = 'astra-device'

function load(): SyncEntry[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '[]')
    return Array.isArray(v) ? v.slice(-MAX) : []
  } catch {
    return []
  }
}

/** A short, stable name for this device, e.g. "iPhone · Safari · 3fk2". */
export function deviceLabel(): string {
  let id = ''
  try {
    id = localStorage.getItem(DEVICE_KEY) || ''
    if (!id) {
      id = Math.random().toString(36).slice(2, 6)
      localStorage.setItem(DEVICE_KEY, id)
    }
  } catch {
    id = 'tmp'
  }
  const ua = globalThis.navigator?.userAgent || ''
  const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Mac OS X/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : 'Device'
  const br = /Edg\//.test(ua) ? 'Edge' : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /FxiOS|Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Browser'
  return `${os} · ${br} · ${id}`
}

export const useSyncLog = defineStore('syncLog', () => {
  const entries = ref<SyncEntry[]>(load())
  let saveTimer: ReturnType<typeof setTimeout> | undefined
  const persist = () => {
    clearTimeout(saveTimer)
    saveTimer = setTimeout(() => {
      try {
        localStorage.setItem(KEY, JSON.stringify(entries.value.slice(-MAX)))
      } catch {
        /* storage full or blocked: the log stays in memory */
      }
    }, 250)
  }
  // keep the log even if the page closes right after an action
  globalThis.addEventListener?.('pagehide', () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(entries.value.slice(-MAX)))
    } catch {
      /* ignore */
    }
  })

  function add(e: Omit<SyncEntry, 'at'> & { at?: number }) {
    const ns = e.ns?.replace(/^astra-ws4\./, '')
    entries.value = [...entries.value.slice(-(MAX - 1)), { ...e, ns, at: e.at ?? Date.now() }]
    persist()
  }
  function clear() {
    entries.value = []
    persist()
  }

  /** Confirmed deletes, newest per item: 'ns/id' → time. */
  const confirmedDeletes = () => {
    const m = new Map<string, number>()
    for (const e of entries.value) if (e.kind === 'delete' && e.status && e.status < 300 && e.ns && e.id) m.set(e.ns + '/' + e.id, e.at)
    return m
  }
  const cameBack = computed(() => entries.value.filter((e) => e.kind === 'back').length)
  const errors = computed(() => entries.value.filter((e) => e.kind === 'error' || (e.status !== undefined && (e.status === 0 || e.status >= 400))).length)

  /** Plain-text report to paste into a chat (no cookies or contents). */
  function report(limit = 120): string {
    const t = (ms: number) => new Date(ms).toISOString().replace('T', ' ').slice(0, 19)
    const lines = entries.value.slice(-limit).map((e) => [t(e.at), e.kind.padEnd(7), e.status ?? '', e.ns ? `${e.ns}/${e.id ?? ''}` : '', e.title ? `"${e.title}"` : '', e.note ?? ''].filter((x) => x !== '').join('  '))
    return [`Astra sync activity · ${deviceLabel()} · build ${typeof __BUILD__ !== 'undefined' ? __BUILD__.id : 'dev'}`, ...lines].join('\n')
  }

  return { entries, add, clear, confirmedDeletes, cameBack, errors, report }
})
