/**
 * Copy text, including text that is still on its way (a key value Aureon is about to return).
 *
 * iPhone Safari only lets a page write the clipboard during the tap itself. When the value
 * isn't known yet, the write is started inside the tap with a promise (ClipboardItem) and the
 * browser fills it in when the value arrives. Elsewhere the promise is awaited and written.
 */
export async function copyText(value: string | Promise<string>): Promise<boolean> {
  const nav = globalThis.navigator
  const Item = (globalThis as { ClipboardItem?: typeof ClipboardItem }).ClipboardItem
  if (typeof value !== 'string') {
    if (Item && nav?.clipboard?.write) {
      try {
        // must run synchronously in the tap: no await before this call
        await nav.clipboard.write([new Item({ 'text/plain': value.then((s) => new Blob([s], { type: 'text/plain' })) })])
        return true
      } catch {
        /* fall through: the value may still be copyable directly */
      }
    }
    try {
      value = await value
    } catch {
      return false
    }
  }
  try {
    await nav.clipboard.writeText(value)
    return true
  } catch {
    return legacyCopy(value)
  }
}

/** Last resort for browsers without the async clipboard (or without permission). */
function legacyCopy(text: string): boolean {
  const doc = globalThis.document
  if (!doc?.body) return false
  const ta = doc.createElement('textarea')
  ta.value = text
  ta.setAttribute('readonly', '')
  ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;pointer-events:none'
  doc.body.appendChild(ta)
  ta.select()
  ta.setSelectionRange(0, text.length)
  let ok = false
  try {
    ok = doc.execCommand('copy')
  } catch {
    ok = false
  }
  ta.remove()
  return ok
}
