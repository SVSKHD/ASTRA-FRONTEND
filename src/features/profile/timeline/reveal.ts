/**
 * Progressive reveal: an element gets `data-in` the first time it scrolls into view, once (never
 * replayed). With reduced motion everything is shown at once.
 */
import { onBeforeUnmount, type Ref } from 'vue'

export function useReveal(root: Ref<HTMLElement | null>, still: Ref<boolean>) {
  let io: IntersectionObserver | null = null
  function scan() {
    const r = root.value
    if (!r) return
    const els = r.querySelectorAll<HTMLElement>('[data-reveal]:not([data-in])')
    if (still.value || typeof IntersectionObserver === 'undefined') {
      els.forEach((el) => el.setAttribute('data-in', ''))
      return
    }
    io ??= new IntersectionObserver(
      (list) => {
        for (const e of list)
          if (e.isIntersecting) {
            e.target.setAttribute('data-in', '')
            io?.unobserve(e.target)
          }
      },
      { root: null, rootMargin: '0px 0px -8% 0px', threshold: 0.01 },
    )
    els.forEach((el) => io!.observe(el))
  }
  onBeforeUnmount(() => io?.disconnect())
  return { scan }
}
