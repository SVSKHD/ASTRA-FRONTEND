import { harden, installAutofillGuard, isBrowserFill, isLoginField } from '../autofill'

describe('browser behaviour never changes the app', () => {
  it('tells a browser fill from a person typing', () => {
    // Chrome autofill: no input type, an email arrives in a search box
    expect(isBrowserFill('', 'owner@spasta.online', undefined, false)).toBe(true)
    // password manager / Safari replacement
    expect(isBrowserFill('', 'owner@spasta.online', 'insertReplacementText', false)).toBe(true)
    // the browser's autofill state is always a fill
    expect(isBrowserFill('', 'anything', 'insertText', true)).toBe(true)
    // a person typing an email is not
    expect(isBrowserFill('owner@spasta.onlin', 'owner@spasta.online', 'insertText', false)).toBe(false)
    // iPhone autocorrect replaces a word: not a fill
    expect(isBrowserFill('teh', 'the', 'insertReplacementText', false)).toBe(false)
    // pasting is the person's choice
    expect(isBrowserFill('', 'owner@spasta.online', 'insertFromPaste', false)).toBe(false)
  })

  it('marks every app field "do not fill", but leaves login fields alone', () => {
    document.body.innerHTML = `
      <input id="search" type="search">
      <input id="title" type="text">
      <textarea id="notes"></textarea>
      <input id="num" type="number">
      <input id="user" type="email" autocomplete="username">
      <input id="pw" type="password" autocomplete="current-password">`
    const off = installAutofillGuard(document)
    for (const id of ['search', 'title', 'notes', 'num']) {
      const el = document.getElementById(id)!
      expect(el.getAttribute('autocomplete'), id).toBe('off')
      expect(el.hasAttribute('data-1p-ignore'), id).toBe(true)
      expect(el.getAttribute('data-lpignore'), id).toBe('true')
    }
    for (const id of ['user', 'pw']) {
      expect(isLoginField(document.getElementById(id)!)).toBe(true)
      expect(document.getElementById(id)!.hasAttribute('data-1p-ignore'), id).toBe(false)
    }
    off()
  })

  it('also marks fields that appear later (dialogs)', async () => {
    document.body.innerHTML = ''
    const off = installAutofillGuard(document)
    const d = document.createElement('div')
    d.innerHTML = '<input type="search" aria-label="Search keys">'
    document.body.appendChild(d)
    await new Promise((r) => setTimeout(r, 0))
    expect(d.querySelector('input')!.getAttribute('autocomplete')).toBe('off')
    off()
  })

  it('keeps an explicit autocomplete the app chose', () => {
    const el = document.createElement('input')
    el.setAttribute('autocomplete', 'one-time-code')
    harden(el)
    expect(el.getAttribute('autocomplete')).toBe('one-time-code')
  })
})
