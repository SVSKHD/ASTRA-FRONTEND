/**
 * Back gesture / browser Back closes the top dialog instead of leaving the app.
 *
 * Each open dialog owns one same-URL history entry. Closing a dialog in the UI pops its
 * entry; Back (iOS edge swipe, Android back, browser button) closes the dialog whose entry
 * was popped. The URL never changes, so reloads and deep links are unaffected.
 */
import { watch } from 'vue'
import type { useUi } from '@/stores/ui'

export function bindDialogHistory(ui: ReturnType<typeof useUi>): () => void {
  if (typeof history === 'undefined' || typeof window === 'undefined') return () => {}
  const KEY = 'astraDlg'
  let depth = 0
  let ignore = 0
  const at = () => Number((history.state as Record<string, unknown> | null)?.[KEY] ?? 0) || 0
  const stop = watch(
    () => ui.stack.length,
    (n) => {
      if (n > depth) {
        for (; depth < n; depth++) history.pushState({ ...(history.state ?? {}), [KEY]: depth + 1 }, '')
      } else if (n < depth) {
        const k = depth - n
        depth = n
        ignore++
        history.go(-k)
      }
    },
  )
  const onPop = () => {
    if (ignore) {
      ignore--
      return
    }
    const d = at()
    depth = d
    // closing may be refused (e.g. a confirm); the watcher pushes the entry back if so
    for (let guard = 0; ui.stack.length > d && guard < 20; guard++) {
      const before = ui.stack.length
      ui.closeTop()
      if (ui.stack.length === before) break
    }
    if (ui.stack.length > depth) for (; depth < ui.stack.length; depth++) history.pushState({ ...(history.state ?? {}), [KEY]: depth + 1 }, '')
  }
  window.addEventListener('popstate', onPop)
  return () => {
    stop()
    window.removeEventListener('popstate', onPop)
  }
}
