<script setup lang="ts">
/**
 * One composer for Single chat and Compare (the message goes to every panel). Attach images,
 * PDFs and spreadsheets (uploaded with real progress), share context, dictate (voice), send or
 * stop. Enter sends on a keyboard; on touch screens Enter is a new line and the button sends.
 */
import { computed, nextTick, ref, watch } from 'vue'
import { useChat } from './store'

const props = defineProps<{ voice?: boolean }>()
const emit = defineEmits<{ context: []; voice: [] }>()
const chat = useChat()
const text = ref('')
const box = ref<HTMLTextAreaElement | null>(null)
const file = ref<HTMLInputElement | null>(null)
const touch = typeof matchMedia !== 'undefined' && matchMedia('(hover: none) and (pointer: coarse)').matches

function grow() {
  const t = box.value
  if (!t) return
  t.style.height = 'auto'
  t.style.height = Math.min(t.scrollHeight, 220) + 'px'
}
watch(text, () => nextTick(grow))
const canSend = computed(() => !!text.value.trim() && !chat.busy && chat.available)
async function go() {
  if (!canSend.value) return
  const t = text.value
  text.value = ''
  // refused before sending (uploads still running, a model that can't read them): keep the text
  if (!(await chat.send(t)) && !text.value) text.value = t
}
function onKey(e: KeyboardEvent) {
  if (e.key !== 'Enter' || e.isComposing) return
  if ((e.metaKey || e.ctrlKey) || (!touch && !e.shiftKey)) {
    e.preventDefault()
    void go()
  }
}
function onPaste(e: ClipboardEvent) {
  const files = [...(e.clipboardData?.files ?? [])]
  if (files.length) {
    e.preventDefault()
    chat.attach(files)
  }
}
function onDrop(e: DragEvent) {
  if (e.dataTransfer?.files.length) chat.attach(e.dataTransfer.files)
}
/** put dictated / transcribed text into the box (the person reviews it before sending) */
function insert(t: string) {
  text.value = text.value ? text.value.replace(/\s*$/, ' ') + t : t
  nextTick(() => box.value?.focus())
}
defineExpose({ insert, focus: () => box.value?.focus() })
const kb = (n: number) => (n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB')
const placeholder = computed(() => (!chat.available ? 'AI chat needs Aureon (the prototype has no AI)' : chat.mode === 'compare' ? 'Ask both models…' : 'Message'))
</script>

<template>
  <form class="cc glass" :class="{ off: !chat.available }" aria-label="Message composer" @submit.prevent="go" @dragover.prevent @drop.prevent="onDrop">
    <div v-if="chat.context.length || chat.attachments.length" class="chips">
      <span v-for="c in chat.context" :key="c.key" class="chip att">
        <span class="ms text-[14px]">{{ c.kind === 'project' ? 'folder_special' : c.kind === 'task' ? 'task_alt' : 'sticky_note_2' }}</span>
        <span class="truncate">{{ c.label }}</span>
        <button type="button" class="cx" :aria-label="`Stop sharing ${c.label}`" @click="chat.context = chat.context.filter((x) => x.key !== c.key)"><span class="ms text-[14px]">close</span></button>
      </span>
      <span v-for="a in chat.attachments" :key="a.key" class="chip att" :class="{ bad: a.error }" :title="a.error || undefined">
        <img v-if="a.previewUrl" :src="a.previewUrl" alt="" class="h-5 w-5 rounded object-cover" />
        <span v-else class="ms text-[14px]">{{ a.kind === 'pdf' ? 'picture_as_pdf' : 'table' }}</span>
        <span class="truncate">{{ a.name }}</span>
        <span class="text-[.9em] text-text3">{{ a.error ? 'failed' : a.id ? kb(a.size) : Math.round(a.progress * 100) + '%' }}</span>
        <span v-if="!a.id && !a.error" class="bar" :style="{ transform: `scaleX(${a.progress})` }" aria-hidden="true" />
        <button type="button" class="cx" :aria-label="`Remove ${a.name}`" @click="chat.unattach(a.key)"><span class="ms text-[14px]">close</span></button>
      </span>
    </div>
    <div class="row">
      <div class="flex flex-none items-center">
        <button type="button" class="icon-btn" :disabled="!chat.available" aria-label="Attach images, PDFs or spreadsheets" data-tip="Attach" @click="file?.click()"><span class="ms text-[20px]">attach_file</span></button>
        <button type="button" class="icon-btn" :disabled="!chat.available" aria-label="Share tasks, notes or projects as context" data-tip="Share context" @click="emit('context')"><span class="ms text-[20px]">add_link</span></button>
        <button v-if="props.voice" type="button" class="icon-btn" :disabled="!chat.available" aria-label="Dictate or record" data-tip="Voice" @click="emit('voice')"><span class="ms text-[20px]">mic</span></button>
      </div>
      <textarea
        ref="box"
        v-model="text"
        rows="1"
        :placeholder="placeholder"
        :disabled="!chat.available"
        aria-label="Message"
        enterkeyhint="send"
        class="ta"
        v-writing="chat.available ? { id: 'chat:composer' } : null"
        @keydown="onKey"
        @paste="onPaste"
      />
      <button v-if="chat.busy && chat.mode === 'single'" type="button" class="icon-btn send stop" aria-label="Stop" @click="chat.stop(chat.panels[0])"><span class="ms text-[20px]">stop</span></button>
      <button v-else type="submit" class="icon-btn send" :disabled="!canSend" :aria-label="chat.mode === 'compare' ? 'Send to both' : 'Send'"><span class="ms text-[20px]">arrow_upward</span></button>
    </div>
    <input ref="file" type="file" multiple accept="image/png,image/jpeg,image/webp,image/gif,application/pdf,.csv,.tsv,.xlsx" class="hidden" @change="(e) => { chat.attach((e.target as HTMLInputElement).files!); (e.target as HTMLInputElement).value = '' }" />
  </form>
</template>

<style scoped>
/* the same bar as the app's command bar (CommandBar.vue): .glass, 46px, radius 23px, 34px icon buttons */
.cc {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0 auto;
  width: min(100%, 820px);
  padding: 6px 8px 6px 8px;
  border-radius: 23px;
}
.cc.off {
  opacity: 0.7;
}
.row {
  display: flex;
  min-height: 34px;
  align-items: flex-end;
  gap: 2px;
}
.ta {
  min-height: 34px;
  max-height: 220px;
  flex: 1;
  resize: none;
  padding: 6px 6px;
  border: 0;
  background: transparent;
  color: var(--text);
  font: inherit;
  font-size: 0.95em;
  line-height: 1.45;
  outline: none;
}
.send {
  background: var(--accent);
  color: var(--on-accent);
}
.send:hover:not(:disabled) {
  background: var(--accent);
  color: var(--on-accent);
}
.send.stop,
.send.stop:hover {
  background: var(--text);
  color: var(--bg);
}
.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  padding: 2px 2px 0;
}
/* global .chip, plus an upload bar and a remove button */
.att {
  position: relative;
  max-width: 260px;
  overflow: hidden;
  padding-right: 4px;
  color: var(--text);
  cursor: default;
}
.att.bad {
  color: var(--bad);
}
.att .bar {
  position: absolute;
  bottom: 0;
  left: 0;
  width: 100%;
  height: 2px;
  background: var(--accent);
  transform-origin: left;
  transition: transform 0.2s;
}
.cx {
  display: grid;
  width: 20px;
  height: 20px;
  flex: none;
  place-items: center;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--text3);
  cursor: pointer;
}
@media (pointer: coarse) {
  .ta {
    font-size: 16px;
  }
}
</style>
