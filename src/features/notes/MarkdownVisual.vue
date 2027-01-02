<script setup lang="ts">
/**
 * WYSIWYG editor for Markdown notes. Shows the note formatted and editable; every change is
 * turned back into Markdown (mdVisual.ts), which is what gets saved.
 *
 * Typing shortcuts at the start of a line: "# " "## " "### " headings, "- " or "* " bullets,
 * "1. " numbers, "[] " or "[ ] " checklist, "> " quote; "```" + Enter code block, "---" + Enter rule.
 * Pasting Markdown, formatted text (a web page, Word) or several plain lines pastes it formatted.
 */
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { formatLocal, looksMarkdown } from './format'
import { createTracker } from './autoFormat'
import type { Label } from './format'
import { editorToMd, mdToEditor, type VisualCmd } from './mdVisual'
import { htmlToMd } from './pasteHtml'

const props = defineProps<{ modelValue: string; placeholder?: string; /** writing assistant editor id (explicit opt-in) */ writing?: string; /** formats finished lines after a typing pause; null = not now */ auto?: ((lines: string[], signal: AbortSignal) => Promise<(Label | undefined)[] | null>) | null }>()
const emit = defineEmits<{ 'update:modelValue': [string]; /** plain text was pasted and laid out here: the note before and after */ pasted: [{ text: string; before: string; after: string }]; /** lines were formatted while typing */ formatted: [undo: () => void] }>()

const el = ref<HTMLElement | null>(null)
let last = props.modelValue
/** what the editor turns back into while nothing has been edited: never saved over the note */
let base = ''
let timer: ReturnType<typeof setTimeout> | undefined

// ── formatting while typing ──
const PAUSE = 2500
/** the chat route allows about 10 requests a minute, shared with Chat */
const EVERY = 12_000
const tracker = createTracker(() => el.value)
let autoTimer: ReturnType<typeof setTimeout> | undefined
let autoRun: AbortController | null = null
let autoAt = 0
const caretNode = () => {
  const n = document.activeElement === el.value ? window.getSelection()?.anchorNode : null
  return n && el.value?.contains(n) ? n : null
}
function autoSoon(ms = PAUSE) {
  clearTimeout(autoTimer)
  if (props.auto) autoTimer = setTimeout(autoFormat, Math.max(ms, autoAt + EVERY - Date.now()))
}
/** Gemini didn't answer: no more tries for two minutes */
const rest = () => void (autoAt = Date.now() + 120_000)
async function autoFormat() {
  const picked = window.getSelection()
  // never under a selection, or while a word is being composed (IME)
  if (!props.auto || autoRun || composing.value || (caretNode() && picked && !picked.isCollapsed)) return
  const ask = tracker.collect(caretNode())
  if (!ask) return
  const ctrl = (autoRun = new AbortController())
  autoAt = Date.now()
  try {
    const labels = await props.auto(ask.lines, ctrl.signal)
    if (ctrl.signal.aborted || !el.value) return
    if (!labels) return rest()
    const undo = tracker.apply(ask, labels, caretNode())
    // what was finished meanwhile gets its turn
    autoSoon()
    if (!undo) return
    save()
    emit('formatted', () => {
      if (!el.value) return
      undo()
      save()
    })
  } catch {
    // formatting by itself stays quiet; the Format button says what is wrong
    rest()
  } finally {
    autoRun = null
  }
}
const composing = ref(false)
onBeforeUnmount(() => {
  clearTimeout(autoTimer)
  autoRun?.abort()
})
watch(
  () => props.auto,
  (v) => {
    if (v) return
    clearTimeout(autoTimer)
    autoRun?.abort()
  },
)

function render(md: string) {
  if (!el.value) return
  el.value.innerHTML = mdToEditor(md) || '<p><br></p>'
  last = md
  base = editorToMd(el.value)
  tracker.baseline()
}
const INLINE_TAGS = new Set(['B', 'STRONG', 'I', 'EM', 'S', 'STRIKE', 'DEL', 'CODE', 'A', 'SPAN', 'IMG', 'BR', 'U', 'FONT'])
/** Every top-level piece is a block: stray text / inline nodes are wrapped in a paragraph. */
function normalizeRoot() {
  const root = el.value
  if (!root) return
  if (!root.firstChild) {
    root.innerHTML = '<p><br></p>'
    placeCaretAtStart(root.firstChild!)
    return
  }
  let run: Node[] = []
  const wrap = () => {
    if (!run.length) return
    if (run.every((n) => n.nodeType === 3 && !n.textContent?.trim())) {
      run.forEach((n) => n.parentNode?.removeChild(n))
    } else {
      const p = document.createElement('p')
      root.insertBefore(p, run[0])
      run.forEach((n) => p.appendChild(n))
    }
    run = []
  }
  ;[...root.childNodes].forEach((n) => {
    if (n.nodeType === 3 || (n.nodeType === 1 && INLINE_TAGS.has((n as HTMLElement).tagName))) run.push(n)
    else wrap()
  })
  wrap()
  // a list or heading the browser nested inside a paragraph is lifted out
  root.querySelectorAll(':scope > p > :is(ul, ol, h1, h2, h3, h4, h5, h6, blockquote, pre, p)').forEach((blk) => {
    const p = blk.parentElement!
    p.after(blk)
    if (!p.textContent?.trim() && !p.querySelector('img')) p.remove()
  })
}

/** Inline shortcuts: **bold**, *italic*, ~~strike~~ and `code` turn into formatting when closed. */
const INLINE: [RegExp, string][] = [
  [/\*\*([^*]+)\*\*$/, 'strong'],
  [/~~([^~]+)~~$/, 's'],
  [/`([^`]+)`$/, 'code'],
  [/(?:^|[^*])\*([^*\s][^*]*)\*$/, 'em'],
]
function inlineShortcut(): boolean {
  const s = sel()
  const node = s?.anchorNode
  if (!s || !node || node.nodeType !== 3 || !s.isCollapsed) return false
  const text = node.textContent!.slice(0, s.anchorOffset)
  for (const [re, tag] of INLINE) {
    const m = text.match(re)
    if (!m) continue
    const whole = m[0].startsWith('*') || m[0].startsWith('~') || m[0].startsWith('`') ? m[0] : m[0].slice(1)
    const start = s.anchorOffset - whole.length
    const r = document.createRange()
    r.setStart(node, start)
    r.setEnd(node, s.anchorOffset)
    r.deleteContents()
    const elx = document.createElement(tag)
    elx.textContent = m[1]
    r.insertNode(elx)
    // continue typing after it, outside the formatting
    const after = document.createTextNode('\u200b')
    elx.after(after)
    const c = document.createRange()
    c.setStart(after, 1)
    c.collapse(true)
    s.removeAllRanges()
    s.addRange(c)
    return true
  }
  return false
}
onMounted(() => render(props.modelValue || ''))
// changed elsewhere (Source mode, version restore, import): show it
watch(
  () => props.modelValue,
  (v) => {
    if (v !== last && document.activeElement !== el.value) render(v || '')
  },
)

function save() {
  clearTimeout(timer)
  if (!el.value) return
  const md = editorToMd(el.value)
  if (md === last || md === base) return
  last = base = md
  emit('update:modelValue', md)
}
const saveSoon = () => {
  clearTimeout(timer)
  timer = setTimeout(save, 180)
}
onBeforeUnmount(save)

// ── helpers ──
const sel = () => window.getSelection()
/** the top-level block (or list item) the caret is in */
function currentBlock(): HTMLElement | null {
  const s = sel()
  let n: Node | null = s?.anchorNode ?? null
  while (n && n.parentNode !== el.value) {
    if (n.nodeType === 1 && (n as HTMLElement).tagName === 'LI') return n as HTMLElement
    n = n.parentNode
  }
  return n && n.nodeType === 1 ? (n as HTMLElement) : null
}
function placeCaretAtStart(node: Node) {
  const r = document.createRange()
  r.setStart(node, 0)
  r.collapse(true)
  const s = sel()
  s?.removeAllRanges()
  s?.addRange(r)
}
const box = (checked = false) => {
  const b = document.createElement('input')
  b.type = 'checkbox'
  b.checked = checked
  b.setAttribute('contenteditable', 'false')
  return b
}
/** Make the list item at the caret a checklist item. */
function makeTask(li: HTMLElement) {
  if (li.querySelector(':scope > input[type="checkbox"]')) return
  li.dataset.task = '0'
  li.insertBefore(box(), li.firstChild)
}
/** list items without a checkbox in a checklist (e.g. after Enter) get one */
function fixTasks() {
  el.value?.querySelectorAll<HTMLElement>('li').forEach((li) => {
    const prev = li.previousElementSibling as HTMLElement | null
    const has = !!li.querySelector(':scope > input[type="checkbox"]')
    if (has && li.dataset.task === undefined) li.dataset.task = '0'
    if (!has && li.dataset.task !== undefined) {
      // Enter copied the task marker without the box: give it a fresh, unticked one
      li.dataset.task = '0'
      li.insertBefore(box(), li.firstChild)
    } else if (!has && prev?.dataset.task !== undefined && !li.textContent?.trim() && li.parentElement === prev.parentElement) makeTask(li)
  })
}

// ── typing shortcuts ──
const LINE: [RegExp, (b: HTMLElement, typed: string) => void][] = [
  [/^#{1,3}$/, (_b, typed) => document.execCommand('formatBlock', false, 'h' + typed.trim().length)],
  [/^[-*]$/, () => document.execCommand('insertUnorderedList')],
  [/^1\.$/, () => document.execCommand('insertOrderedList')],
  [
    /^\[ ?\]$/,
    () => {
      document.execCommand('insertUnorderedList')
      const li = currentBlock()
      if (li?.tagName === 'LI') makeTask(li)
    },
  ],
  [/^>$/, () => document.execCommand('formatBlock', false, 'blockquote')],
]
function onInput(e: Event) {
  const ie = e as InputEvent
  normalizeRoot()
  if (ie.inputType === 'insertText' && ie.data && /[*~`]/.test(ie.data) && inlineShortcut()) {
    saveSoon()
    return
  }
  const b = currentBlock()
  if (ie.inputType === 'insertText' && ie.data === ' ' && b && b.tagName !== 'PRE' && b.tagName !== 'LI') {
    const before = (b.textContent || '').replace(/ /g, ' ')
    const rule = LINE.find(([re]) => re.test(before.trimEnd()) && before.endsWith(' '))
    if (rule) {
      b.textContent = ''
      b.appendChild(document.createElement('br'))
      placeCaretAtStart(b)
      rule[1](b, before)
    }
  }
  fixTasks()
  saveSoon()
  autoSoon()
}
/** Enter on an empty list item leaves the list (a checkbox doesn't count as content). */
function leaveList(li: HTMLElement) {
  const list = li.parentElement!
  if (list.parentElement !== el.value) {
    document.execCommand('outdent')
    return
  }
  const p = document.createElement('p')
  p.appendChild(document.createElement('br'))
  const rest = [...list.children].slice([...list.children].indexOf(li) + 1)
  li.remove()
  list.after(p)
  if (rest.length) {
    const tail = document.createElement(list.tagName)
    rest.forEach((x) => tail.appendChild(x))
    p.after(tail)
  }
  if (!list.children.length) list.remove()
  placeCaretAtStart(p)
}
function onKeydown(e: KeyboardEvent) {
  if (e.key !== 'Enter' || e.shiftKey) return
  const b = currentBlock()
  if (!b || b.tagName === 'PRE') return
  if (b.tagName === 'LI' && !(b.textContent || '').replace(/[\u00a0\u200b]/g, '').trim() && !b.querySelector(':scope > :is(ul, ol)')) {
    e.preventDefault()
    leaveList(b)
    saveSoon()
    return
  }
  if (b.tagName === 'BLOCKQUOTE' && !(b.textContent || '').replace(/[\u00a0\u200b]/g, '').trim()) {
    // an empty quote line ends the quote
    e.preventDefault()
    const p = document.createElement('p')
    p.appendChild(document.createElement('br'))
    b.replaceWith(p)
    placeCaretAtStart(p)
    saveSoon()
    return
  }
  const t = (b.textContent || '').trim()
  if (t.startsWith('```') && b.tagName !== 'LI') {
    e.preventDefault()
    const pre = document.createElement('pre')
    pre.dataset.lang = t.slice(3).trim()
    const code = document.createElement('code')
    code.appendChild(document.createElement('br'))
    pre.appendChild(code)
    b.replaceWith(pre)
    placeCaretAtStart(code)
    saveSoon()
  } else if (/^(-{3,}|\*{3,})$/.test(t) && b.tagName !== 'LI') {
    e.preventDefault()
    const p = document.createElement('p')
    p.appendChild(document.createElement('br'))
    b.replaceWith(document.createElement('hr'), p)
    placeCaretAtStart(p)
    saveSoon()
  }
}
function onClick(e: MouseEvent) {
  const t = e.target as HTMLElement
  if (t instanceof HTMLInputElement && t.type === 'checkbox') {
    const li = t.closest('li') as HTMLElement | null
    if (li) li.dataset.task = t.checked ? '1' : '0'
    save()
  }
}
function onPaste(e: ClipboardEvent) {
  const text = e.clipboardData?.getData('text/plain') ?? ''
  if (!text) return
  e.preventDefault()
  if (currentBlock()?.tagName === 'PRE') {
    document.execCommand('insertText', false, text)
    return saveSoon()
  }
  const rich = htmlToMd(e.clipboardData?.getData('text/html') ?? '', text)
  if (rich === null && !looksMarkdown(text) && (/\n\s*\S/.test(text.trim()) || text.length > 300)) {
    const before = editorToMd(el.value!)
    document.execCommand('insertHTML', false, mdToEditor(formatLocal(text)))
    normalizeRoot()
    fixTasks()
    save()
    tracker.baseline()
    emit('pasted', { text, before, after: last })
    return
  }
  // Markdown pastes formatted; one plain line pastes as text
  if (rich !== null) document.execCommand('insertHTML', false, mdToEditor(rich))
  else if (/\n/.test(text) || /(^|\s)(#{1,6}\s|[-*]\s|\d+\.\s|>\s|```)|\*\*|\[[^\]]+\]\(/.test(text)) document.execCommand('insertHTML', false, mdToEditor(text))
  else document.execCommand('insertText', false, text)
  fixTasks()
  saveSoon()
  if (rich !== null || /\n/.test(text)) tracker.baseline()
}
function onBlur() {
  save()
  autoSoon(600)
}
function onFocus() {
  document.execCommand('defaultParagraphSeparator', false, 'p')
  normalizeRoot()
}

// ── toolbar commands ──
function cmd(c: VisualCmd) {
  el.value?.focus()
  const b = currentBlock()
  const block = (tag: string) => document.execCommand('formatBlock', false, b?.tagName === tag.toUpperCase() ? 'p' : tag)
  switch (c) {
    case 'bold':
      document.execCommand('bold')
      break
    case 'italic':
      document.execCommand('italic')
      break
    case 'strike':
      document.execCommand('strikeThrough')
      break
    case 'code': {
      const s = sel()
      const txt = s?.toString() || ''
      const code = document.createElement('code')
      code.textContent = txt || '​'
      const r = s?.rangeCount ? s.getRangeAt(0) : null
      if (r) {
        r.deleteContents()
        r.insertNode(code)
        r.setStartAfter(code)
        r.collapse(true)
        s!.removeAllRanges()
        s!.addRange(r)
      }
      break
    }
    case 'h1':
    case 'h2':
    case 'h3':
      block(c)
      break
    case 'quote':
      block('blockquote')
      break
    case 'codeblock':
      block('pre')
      break
    case 'ul':
      document.execCommand('insertUnorderedList')
      break
    case 'ol':
      document.execCommand('insertOrderedList')
      break
    case 'task': {
      if (b?.tagName !== 'LI') document.execCommand('insertUnorderedList')
      const li = currentBlock()
      if (li?.tagName === 'LI') makeTask(li)
      break
    }
    case 'link': {
      // ask in the app's own field (never the browser prompt), keeping the selection for later
      const s = sel()
      linkRange = s?.rangeCount ? s.getRangeAt(0).cloneRange() : null
      linkUrl.value = 'https://'
      linking.value = true
      void nextTick(() => linkInput.value?.select())
      return
    }
    case 'hr':
      document.execCommand('insertHorizontalRule')
      break
  }
  fixTasks()
  save()
}
/* link: the app's inline field instead of window.prompt */
const linking = ref(false)
const linkUrl = ref('')
const linkInput = ref<HTMLInputElement | null>(null)
const linkErr = ref('')
let linkRange: Range | null = null
function applyLink() {
  const url = linkUrl.value.trim()
  if (!/^(https?:\/\/\S+|mailto:\S+|#\S*)$/.test(url)) return void (linkErr.value = 'Use a web address (https://…), mailto: or #section')
  el.value?.focus()
  const s = sel()
  if (linkRange && s) {
    s.removeAllRanges()
    s.addRange(linkRange)
  }
  if (s && !s.isCollapsed) document.execCommand('createLink', false, url)
  else document.execCommand('insertHTML', false, `<a href="${url.replace(/"/g, '&quot;')}">${url.replace(/[<&]/g, (c) => (c === '<' ? '&lt;' : '&amp;'))}</a>`)
  closeLink()
  fixTasks()
  saveSoon()
}
function closeLink() {
  linking.value = false
  linkErr.value = ''
  linkRange = null
}

/** show Markdown written elsewhere (Format), even while the editor has the caret */
function show(md: string) {
  clearTimeout(timer)
  render(md)
}

defineExpose({ cmd, save, show })
</script>

<template>
  <form v-if="linking" class="mb-2 flex flex-wrap items-center gap-2" aria-label="Add a link" @submit.prevent="applyLink" @keydown.esc.stop.prevent="closeLink">
    <input ref="linkInput" v-model="linkUrl" type="url" inputmode="url" autocomplete="off" aria-label="Link address" class="field min-w-[200px] flex-1" @input="linkErr = ''" />
    <button type="button" class="btn btn-quiet" @click="closeLink">Cancel</button>
    <button type="submit" class="btn btn-primary">Add link</button>
    <span v-if="linkErr" role="alert" class="w-full text-[.82em] text-bad">{{ linkErr }}</span>
  </form>
  <div
    ref="el"
    contenteditable="true"
    role="textbox"
    aria-multiline="true"
    aria-label="Note"
    v-writing="writing ? { id: writing } : null"
    :data-ph="placeholder || 'Start writing… # for a heading, - for a list, [] for a checklist'"
    class="mdv min-h-[220px] flex-none text-[1.02em] leading-[1.65] outline-none [overflow-wrap:anywhere]"
    spellcheck="true"
    @input="onInput"
    @keydown="onKeydown"
    @click="onClick"
    @paste="onPaste"
    @focus="onFocus"
    @blur="onBlur"
    @compositionstart="composing = true"
    @compositionend="composing = false"
  />
</template>

<style scoped>
.mdv :deep(p) {
  margin: 0.45em 0;
}
.mdv :deep(h1) {
  font-size: 1.55em;
  font-weight: 700;
  margin: 0.9em 0 0.35em;
  letter-spacing: -0.01em;
  line-height: 1.3;
}
.mdv :deep(h2) {
  font-size: 1.3em;
  font-weight: 700;
  margin: 0.9em 0 0.35em;
  line-height: 1.3;
}
.mdv :deep(:is(h3, h4, h5, h6)) {
  font-size: 1.12em;
  font-weight: 650;
  margin: 0.8em 0 0.3em;
}
.mdv :deep(:is(ul, ol)) {
  margin: 0.35em 0;
  padding-left: 1.4em;
}
/* the CSS reset removes list markers: bring them back */
.mdv :deep(ul) {
  list-style: disc;
}
.mdv :deep(ul ul) {
  list-style: circle;
}
.mdv :deep(ol) {
  list-style: decimal;
}
.mdv :deep(li) {
  margin: 0.15em 0;
}
.mdv :deep(li[data-task]) {
  list-style: none;
  margin-left: -1.3em;
  display: flex;
  align-items: baseline;
  gap: 0.5em;
}
.mdv :deep(li[data-task] > ul),
.mdv :deep(li[data-task] > ol) {
  flex-basis: 100%;
}
.mdv :deep(li[data-task]) {
  flex-wrap: wrap;
}
.mdv :deep(li[data-task='1']) {
  color: var(--text3);
  text-decoration: line-through;
}
.mdv :deep(input[type='checkbox']) {
  width: 1.05em;
  height: 1.05em;
  flex: none;
  accent-color: var(--accent);
  transform: translateY(0.12em);
  cursor: pointer;
}
.mdv :deep(blockquote) {
  margin: 0.6em 0;
  padding: 2px 14px;
  border-left: 3px solid var(--accent);
  color: var(--text2);
}
.mdv :deep(pre) {
  margin: 0.7em 0;
  padding: 12px 14px;
  border-radius: 10px;
  background: var(--fill);
  font-family: 'Geist Mono', ui-monospace, monospace;
  font-size: 0.84em;
  line-height: 1.55;
  white-space: pre-wrap;
}
.mdv :deep(code) {
  font-family: 'Geist Mono', ui-monospace, monospace;
  font-size: 0.88em;
  background: var(--fill);
  padding: 0.1em 0.35em;
  border-radius: 5px;
}
.mdv :deep(pre code) {
  background: none;
  padding: 0;
  font-size: inherit;
}
.mdv :deep(a) {
  color: var(--accent);
}
.mdv :deep([data-wiki]) {
  color: var(--accent);
  font-weight: 550;
}
.mdv :deep(hr) {
  border: 0;
  border-top: 1px solid var(--sep);
  margin: 1em 0;
}
.mdv :deep(img) {
  max-width: 100%;
  border-radius: 8px;
}
.mdv :deep(.md-raw) {
  position: relative;
  margin: 0.7em 0;
  padding: 22px 12px 6px;
  border-radius: 10px;
  border: 1px dashed var(--sep);
  user-select: none;
}
.mdv :deep(.md-raw-label) {
  position: absolute;
  top: 5px;
  left: 12px;
  font-size: 0.7em;
  color: var(--text3);
}
.mdv :deep(.md-raw-inline) {
  font-family: 'Geist Mono', ui-monospace, monospace;
  font-style: italic;
  color: var(--text2);
}
</style>
