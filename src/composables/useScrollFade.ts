import { onBeforeUnmount, onMounted, ref, type Ref } from 'vue'

/**
 * Scroll indicators for a scroll container: `up`/`down` say whether there is
 * more content above/below, `mask` fades the edges, and goUp/goDown page the
 * container. Checks on mount, on scroll, on resize and on content changes, so
 * the down arrow shows as soon as a dialog opens in a short window.
 */
export function useScrollFade(el: Ref<HTMLElement | null>) {
  const up = ref(false)
  const down = ref(false)
  const check = () => {
    const e = el.value
    if (!e) return
    up.value = e.scrollTop > 2
    down.value = e.scrollTop + e.clientHeight < e.scrollHeight - 2
  }
  const mask = () =>
    `linear-gradient(to bottom, ${up.value ? 'transparent 0, #000 40px' : '#000 0'}, ${down.value ? '#000 calc(100% - 48px), transparent 100%' : '#000 100%'})`
  const page = (dir: 1 | -1) => {
    const e = el.value
    if (e) e.scrollBy({ top: dir * Math.max(120, e.clientHeight * 0.7), behavior: 'smooth' })
  }
  let ro: ResizeObserver | undefined
  let mo: MutationObserver | undefined
  onMounted(() => {
    const e = el.value
    if (!e) return
    check()
    requestAnimationFrame(check)
    ;[380, 800].forEach((ms) => setTimeout(check, ms))
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(check)
      ro.observe(e)
    }
    if (typeof MutationObserver !== 'undefined') {
      mo = new MutationObserver(() => requestAnimationFrame(check))
      mo.observe(e, { childList: true, subtree: true, characterData: true })
    }
  })
  onBeforeUnmount(() => {
    ro?.disconnect()
    mo?.disconnect()
  })
  return { up, down, mask, check, goUp: () => page(-1), goDown: () => page(1) }
}
