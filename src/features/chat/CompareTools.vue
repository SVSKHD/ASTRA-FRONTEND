<script setup lang="ts">
/**
 * Compare mode tools, once both panels have answered: see the two answers side by side with the
 * differences highlighted, and (only when asked) a consolidated answer written by the default
 * Claude model, tools off. Nothing runs on its own.
 */
import { computed, ref } from 'vue'
import { copyText } from '@/lib/clipboard'
import { useUi } from '@/stores/ui'
import { streamChat } from '@/services/aiChat'
import ProviderLogo from '@/components/ui/ProviderLogo.vue'
import { useChat, type UiMessage } from './store'
import { diffWords } from './diff'
import { chatUi } from './ui'
import { render } from './render'

const emit = defineEmits<{ note: [m: UiMessage]; extract: [m: UiMessage] }>()
const chat = useChat()
const ui = useUi()

const last = (i: number) => {
  const p = chat.panels[i]
  const m = p ? [...p.messages].reverse().find((x) => x.role === 'assistant') : undefined
  return m && m.status === 'complete' && m.content ? m : null
}
const ready = computed(() => chat.mode === 'compare' && !chat.busy && !!last(0) && !!last(1))
const show = computed({ get: () => chatUi.comparing, set: (v: boolean) => (chatUi.comparing = v) })
/** compare what people read, not Markdown punctuation (bold, code ticks, heading and list marks) */
const plain = (md: string) => md.replace(/```[^\n]*\n?/g, '').replace(/\*\*|__|`/g, '').replace(/^\s{0,3}(#{1,6}|[-*+]|\d+\.)\s+/gm, '')
const diff = computed(() => (show.value && ready.value ? diffWords(plain(last(0)!.content), plain(last(1)!.content)) : null))
const names = computed(() => chat.panels.map((p) => chat.modelName(p.provider, p.model)))

/* consolidated answer: an explicit request, one stream, tools off */
const merged = ref<UiMessage | null>(null)
const merging = ref(false)
let ctrl: AbortController | null = null
async function consolidate() {
  const a = last(0)
  const b = last(1)
  if (!a || !b || merging.value) return
  const question = [...chat.panels[0].messages].reverse().find((m) => m.role === 'user')?.content ?? ''
  merging.value = true
  ctrl = new AbortController()
  const m: UiMessage = { key: 'merge', id: null, role: 'assistant', content: '', status: 'streaming', provider: 'anthropic', model: chat.defaultModel('anthropic') }
  merged.value = m
  const prompt =
    `Two AI models answered the same question. Write one consolidated answer: keep what is correct and useful from both, ` +
    `resolve contradictions explicitly (say which is right and why, or that it is uncertain), and don't add new claims.\n\n` +
    `Question:\n${question}\n\nAnswer from ${names.value[0]}:\n${a.content}\n\nAnswer from ${names.value[1]}:\n${b.content}`
  try {
    for await (const e of streamChat({ message: prompt, tools: chat.providers?.discovered ? 'none' : null, model: chat.providers?.discovered ? m.model : null, provider: chat.providers?.discovered ? 'anthropic' : null, signal: ctrl.signal })) {
      if (e.text) merged.value.content += e.text
      else if (e.done) {
        merged.value.status = 'complete'
        merged.value.usage = e.done.usage
      } else if (e.error) throw new Error(e.error.message)
    }
    if (merged.value.status === 'streaming') merged.value.status = 'complete'
  } catch (e) {
    if (!ctrl.signal.aborted) {
      merged.value.status = 'error'
      merged.value.error = (e as Error).message || 'The consolidation failed.'
    } else merged.value.status = 'cancelled'
  } finally {
    merging.value = false
    ctrl = null
  }
}
const mergedHtml = computed(() => (merged.value ? render(merged.value.content, merged.value.status === 'streaming').html : ''))
</script>

<template>
  <div v-if="ready || merged" class="ct" :class="{ full: show && ready }">
    <div v-if="ready" class="flex flex-wrap items-center justify-center gap-2">
      <button class="pill" :aria-pressed="show" @click="show = !show"><span class="ms text-[16px]">difference</span>{{ show ? 'Hide comparison' : 'Compare answers' }}</button>
      <button class="pill" :disabled="merging" @click="consolidate"><span class="ms text-[16px]">merge</span>{{ merging ? 'Consolidating…' : 'Consolidate' }}</button>
    </div>

    <section v-if="diff" class="cmp" aria-label="Answers compared">
      <p class="m-0 text-center text-[.78em] text-text3">{{ diff.shared }}% of the wording is shared · highlighted words appear in only one answer</p>
      <div class="cols">
        <div v-for="(side, i) in [diff.a, diff.b]" :key="i" class="col">
          <div class="mb-1 flex items-center gap-1.5 text-[.8em] font-[650]"><ProviderLogo :provider="chat.panels[i].provider" :size="14" />{{ names[i] }}</div>
          <p class="m-0 whitespace-pre-wrap text-[.86em] leading-relaxed"><span v-for="(w, j) in side" :key="j" :class="w.kind !== 'same' ? 'only ' + w.kind : ''">{{ w.t }}</span></p>
        </div>
      </div>
    </section>

    <section v-if="merged" class="mrg" aria-label="Consolidated answer">
      <header class="flex items-center gap-2 text-[.82em] font-[650]">
        <span class="ms text-[17px] text-accent">merge</span><span class="flex-1">Consolidated answer</span>
        <button v-if="merging" class="pill" @click="ctrl?.abort()">Stop</button>
        <button class="x" aria-label="Close consolidated answer" @click="merged = null"><span class="ms text-[17px]">close</span></button>
      </header>
      <div class="md text-[.92em] leading-relaxed" v-html="mergedHtml" />
      <p v-if="merged.status === 'error'" role="alert" class="m-0 text-[.84em] text-bad">{{ merged.error }}</p>
      <div v-if="merged.status === 'complete'" class="flex justify-end gap-1">
        <button class="pill" @click="copyText(merged.content), ui.toast('Copied', 'content_copy')"><span class="ms text-[16px]">content_copy</span>Copy</button>
        <button class="pill" @click="emit('note', merged)"><span class="ms text-[16px]">note_add</span>Save as note</button>
        <button class="pill" @click="emit('extract', merged)"><span class="ms text-[16px]">add_task</span>Tasks &amp; notes</button>
      </div>
    </section>
  </div>
</template>

<style scoped>
.ct {
  display: flex;
  max-height: 46%;
  flex: none;
  flex-direction: column;
  gap: 8px;
  overflow-y: auto;
  padding: 8px 10px 0;
}
.pill {
  display: inline-flex;
  height: 32px;
  align-items: center;
  gap: 5px;
  padding: 0 12px;
  border: 0;
  border-radius: 16px;
  background: var(--fill);
  color: var(--text);
  font-size: 0.82em;
  font-weight: 600;
  cursor: pointer;
}
.pill:disabled {
  opacity: 0.5;
}
.cmp,
.mrg {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 12px;
  border: 1px solid var(--sep);
  border-radius: var(--r2);
  background: var(--glass-strong);
}
.cols {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}
@media (max-width: 760px) {
  .cols {
    grid-template-columns: 1fr;
  }
}
.only {
  border-radius: 3px;
  padding: 0 1px;
}
.only.a {
  background: color-mix(in oklch, var(--accent) 22%, transparent);
}
.only.b {
  background: color-mix(in oklch, var(--warn) 26%, transparent);
}
.x {
  display: grid;
  width: 28px;
  height: 28px;
  place-items: center;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--text2);
  cursor: pointer;
}
@media (max-width: 760px) {
  /* phones: leave the answer above at least half the room */
  .ct {
    max-height: 32%;
  }
  .ct.full {
    max-height: none;
    flex: 1;
  }
}
</style>
