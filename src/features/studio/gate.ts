import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { idle, load, loading, type LoadState } from '@/features/observatory/contracts'
import { studioService, type StudioBrand, type StudioCapability } from '@/services/studio'
import { useMockAdapters } from '@/api/client'
import { useAuth } from '@/stores/auth'

/**
 * Whether this server has Studio, and which brands the person may use. The header shows its entry
 * only after GET /brands answered; a 404 or any failure keeps it hidden. An empty list is an
 * answer: Studio is there and this person has no access yet.
 */
export const useStudioGate = defineStore('studioGate', () => {
  const auth = useAuth()
  const brands = ref<LoadState<StudioBrand[]>>(idle())
  const list = computed(() => (brands.value.status === 'ready' ? brands.value.data : []))
  const available = computed(() => brands.value.status === 'ready')

  let turn = 0
  async function probe() {
    const mine = ++turn
    if (brands.value.status !== 'ready') brands.value = loading()
    const next = await load(() => studioService.brands())
    // a refresh that fails keeps the brands that are on screen
    if (mine === turn && !(next.status === 'error' && next.retryable && brands.value.status === 'ready')) brands.value = next
  }
  const can = (brand: string, what: StudioCapability) => !!list.value.find((b) => b.id === brand)?.capabilities.includes(what)
  function reset() {
    turn++
    brands.value = idle()
  }

  /** Ask once per sign-in (never in mock mode: there is no server). */
  function watchSession() {
    if (useMockAdapters()) return
    let last: string | null = null
    watch(
      () => (auth.signedIn ? auth.user.id ?? auth.user.email : null),
      (who) => {
        if (!who) return
        // signing in again as somebody else shows nothing of the person before
        if (last && last !== who) reset()
        last = who
        void probe()
      },
      { immediate: true },
    )
    watch(() => auth.hideShell, (hidden) => hidden && reset())
  }
  return { brands, list, available, probe, can, reset, watchSession }
})
