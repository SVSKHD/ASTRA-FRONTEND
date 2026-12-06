/**
 * Browser behaviour must never change the app.
 *
 * Password managers and browser autofill only belong in real login fields (sign-in, the
 * password prompts). Every other field is the app's own: search boxes, titles, notes,
 * numbers. This guard, installed once for the whole app:
 *
 *  1. marks every non-login field as "do not fill" (autocomplete=off plus the opt-outs that
 *     1Password, LastPass, Bitwarden and Dashlane honour), including fields added later;
 *  2. remembers what the person typed in each field;
 *  3. if a browser still fills one (the :-webkit-autofill state, or an inserted email address
 *     that nobody typed), puts the field back to what the person had.
 *
 * Login fields are recognised by autocomplete="username" | "email" | "current-password" |
 * "new-password" | "one-time-code", or type=password; a field can also opt in with
 * data-allow-autofill. Autocorrect / text replacement keeps working: only an inserted email
 * address or the browser's autofill state count as a fill.
 */
const LOGIN = new Set(['username', 'email', 'current-password', 'new-password', 'one-time-code'])
type Field = HTMLInputElement | HTMLTextAreaElement
const FIELD_TYPES = new Set(['', 'text', 'search', 'email', 'url', 'tel', 'number'])
const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/

/**
 * Was this change made by the browser rather than the person? Yes when the field is in the
 * browser's autofill state, or when an email address nobody typed arrives without a typing
 * input type (Chrome autofill) or as a replacement (Safari / password managers). Autocorrect
 * also arrives as a replacement but never inserts an email address, so it is left alone.
 */
export function isBrowserFill(before: string, after: string, inputType: string | undefined, autofillState: boolean): boolean {
  if (autofillState) return true
  if (inputType && inputType !== 'insertReplacementText') return false
  return EMAIL.test(after) && !EMAIL.test(before)
}

export const isLoginField = (el: Element) =>
  el instanceof HTMLInputElement && (el.type === 'password' || LOGIN.has((el.getAttribute('autocomplete') || '').trim()) || el.closest('[data-allow-autofill]') !== null)

const isAppField = (el: EventTarget | null): el is Field =>
  (el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && FIELD_TYPES.has(el.type))) && !isLoginField(el)

/** Opt a field out of every browser and password-manager fill. */
export function harden(el: Element) {
  if (!isAppField(el)) return
  if (!el.hasAttribute('autocomplete')) el.setAttribute('autocomplete', 'off')
  el.setAttribute('data-1p-ignore', '')
  el.setAttribute('data-lpignore', 'true')
  el.setAttribute('data-bwignore', '')
  el.setAttribute('data-form-type', 'other')
}

export function installAutofillGuard(doc: Document = document): () => void {
  const typed = new WeakMap<Field, string>()
  const hardenAll = (root: ParentNode) => root.querySelectorAll?.('input, textarea').forEach(harden)
  hardenAll(doc)
  const mo = new MutationObserver((muts) => {
    for (const m of muts)
      m.addedNodes.forEach((n) => {
        if (n.nodeType !== 1) return
        harden(n as Element)
        hardenAll(n as Element)
      })
  })
  mo.observe(doc.documentElement, { childList: true, subtree: true })

  const restore = (el: Field) => {
    const prev = typed.get(el) ?? ''
    if (el.value === prev) return
    el.value = prev
    // tell the app (v-model) — an untrusted event, so this guard ignores it
    el.dispatchEvent(new Event('input', { bubbles: true }))
  }
  const onFocus = (e: Event) => {
    // what the field holds when the person arrives is the app's own value
    if (isAppField(e.target) && !e.target.matches(':-webkit-autofill')) typed.set(e.target, e.target.value)
  }
  const onInput = (e: Event) => {
    const el = e.target
    if (!isAppField(el) || !e.isTrusted) {
      // the app itself set the value (v-model update, clear button…): that is the truth now
      if (isAppField(el)) typed.set(el, el.value)
      return
    }
    if (isBrowserFill(typed.get(el) ?? '', el.value, (e as InputEvent).inputType, el.matches(':-webkit-autofill'))) return restore(el)
    typed.set(el, el.value)
  }
  // Chrome / Safari mark autofilled fields; a 1 ms animation on that state tells us (main.css)
  const onAnim = (e: AnimationEvent) => {
    if (e.animationName === 'astra-autofill' && isAppField(e.target)) restore(e.target)
  }
  doc.addEventListener('focusin', onFocus, true)
  doc.addEventListener('input', onInput, true)
  doc.addEventListener('animationstart', onAnim as EventListener, true)
  return () => {
    mo.disconnect()
    doc.removeEventListener('focusin', onFocus, true)
    doc.removeEventListener('input', onInput, true)
    doc.removeEventListener('animationstart', onAnim as EventListener, true)
  }
}
