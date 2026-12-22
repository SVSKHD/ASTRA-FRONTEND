<script setup lang="ts">
/**
 * One conversation stream: header (provider + model picker, activity bubble), the thread, and the
 * activity panel. Used once in Single chat and twice in Compare. The thread follows new text only
 * while you're at the bottom, so reading history is never interrupted.
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import AIActivityBubble from '@/components/ui/AIActivityBubble.vue'
import ProviderLogo from '@/components/ui/ProviderLogo.vue'
import ChatMessage from './ChatMessage.vue'
import ActivityPanel from './ActivityPanel.vue'
import { useChat, type Panel, type UiMessage } from './store'
import type { DetectedArtifact } from './render'
import type { ProviderId } from '@/services/aiWorkspace'

const props = defineProps<{ p: Panel; compare?: boolean; side?: 'a' | 'b' }>()
const emit = defineEmits<{ note: [m: UiMessage]; extract: [m: UiMessage]; suggestion: [m: UiMessage, i: number]; artifact: [m: UiMessage, a: DetectedArtifact] }>()
const chat = useChat()

const label = computed(() => chat.modelName(props.p.provider, props.p.model))
const showAct = ref(false)
const canFork = computed(() => !chat.missing.has('fork') && !!chat.providers?.discovered)
const elapsed = ref('')
let tick: ReturnType<typeof setInterval> | undefined
watch(
  () => props.p.busy,
  (b) => {
    clearInterval(tick)
    if (b) tick = setInterval(() => (elapsed.value = ((Date.now() - props.p.startedAt) / 1000).toFixed(0) + ' s'), 500)
    else elapsed.value = ''
  },
)

/* model picker: configured providers' models; others listed, disabled, with the reason */
const options = computed(() =>
  (chat.providers?.providers ?? []).map((pr) => ({
    id: pr.id as ProviderId,
    name: pr.name,
    configured: pr.configured,
    reason: pr.reason,
    models: pr.models,
  })),
)
const value = computed(() => `${props.p.provider}|${props.p.model ?? ''}`)
function pick(e: Event) {
  const [prov, model] = (e.target as HTMLSelectElement).value.split('|')
  chat.choose(props.p, prov as ProviderId, model)
}
const pickerOn = computed(() => !!chat.providers?.discovered && !props.p.busy)

/* scroll: stick to the bottom only when the reader is there */
const box = ref<HTMLElement | null>(null)
let stick = true
const onScroll = () => {
  const b = box.value
  if (b) stick = b.scrollHeight - b.scrollTop - b.clientHeight < 64
}
const toBottom = (smooth = false) => box.value?.scrollTo({ top: box.value.scrollHeight, behavior: smooth ? 'smooth' : 'auto' })
watch(
  () => [props.p.messages.length, props.p.messages[props.p.messages.length - 1]?.content.length],
  async (n, o) => {
    await nextTick()
    if ((n as number[])[0] !== (o as number[] | undefined)?.[0]) stick = true // a new message: follow it
    if (stick) toBottom()
  },
)
watch(
  () => props.p.conversationId,
  async () => {
    stick = true
    await nextTick()
    toBottom()
  },
)
let ro: ResizeObserver | undefined
onMounted(() => {
  toBottom()
  if (typeof ResizeObserver !== 'undefined' && box.value) {
    ro = new ResizeObserver(() => stick && toBottom())
    ro.observe(box.value)
  }
})
onBeforeUnmount(() => {
  ro?.disconnect()
  clearInterval(tick)
})
</script>

<template>
  <section class="cp" :class="{ compare }" :aria-label="compare ? `Panel ${side === 'a' ? 'A' : 'B'}: ${label}` : 'Conversation'">
    <header class="cph">
      <AIActivityBubble :provider="p.provider" :state="p.activity" :size="compare ? 38 : 36" :label="label" :elapsed="elapsed" @open="showAct = !showAct" />
      <div class="flex min-w-0 flex-1 flex-col">
        <label v-if="pickerOn" class="pick">
          <ProviderLogo :provider="p.provider" :size="15" />
          <select :value="value" :aria-label="compare ? `Model for panel ${side === 'a' ? 'A' : 'B'}` : 'Model'" @change="pick">
            <optgroup v-for="o in options" :key="o.id" :label="o.configured ? o.name : `${o.name} · not set up`">
              <option v-for="m in o.models" :key="m.id" :value="`${o.id}|${m.id}`" :disabled="!o.configured">{{ m.name }}</option>
              <option v-if="!o.configured || !o.models.length" disabled :value="`${o.id}|`">{{ o.reason || 'Not available on this Aureon server' }}</option>
            </optgroup>
          </select>
          <span class="ms text-[16px] text-text3" aria-hidden="true">expand_more</span>
        </label>
        <span v-else class="flex min-w-0 items-center gap-1.5 text-[.86em] font-[600]"><ProviderLogo :provider="p.provider" :size="15" /><span class="truncate">{{ label }}</span></span>
        <span class="truncate text-[.72em] text-text3" aria-live="polite">{{ p.busy ? (p.activity === 'streaming' ? 'Writing…' : p.activity === 'tools' ? 'Using tools…' : 'Thinking…') + (elapsed ? ' ' + elapsed : '') : chat.providers && !chat.providers.discovered ? 'Model set on the Aureon server' : compare ? 'Tools off in Compare' : '' }}</span>
      </div>
      <button v-if="p.busy" class="stop" :aria-label="`Stop ${label}`" @click="chat.stop(p)"><span class="ms text-[18px]">stop</span>Stop</button>
    </header>
    <ActivityPanel v-if="showAct" :p="p" :label="label" @close="showAct = false" />

    <div ref="box" class="thread" @scroll.passive="onScroll">
      <div v-if="!p.messages.length" class="empty">
        <ProviderLogo :provider="p.provider" :size="34" />
        <p class="m-0 font-[650]">{{ label }}</p>
        <p class="m-0 max-w-[300px] text-center text-[.84em] text-text3">
          {{ compare ? 'Both panels get the same message and answer on their own.' : 'Ask anything. Add files, or share tasks, notes and projects as context.' }}
        </p>
      </div>
      <ChatMessage
        v-for="m in p.messages"
        :key="m.key"
        :m="m"
        :compact="compare"
        :model-label="m.role === 'assistant' ? chat.modelName(m.provider || p.provider, m.model ?? p.model) : ''"
        :can-fork="canFork && !p.busy && !!p.conversationId"
        @edit="(t) => chat.editAndResend(p, m, t)"
        @regenerate="chat.regenerate(p, m)"
        @branch="chat.branchFrom(p, m)"
        @retry="chat.retry(p)"
        @note="emit('note', m)"
        @extract="emit('extract', m)"
        @suggestion="(i) => emit('suggestion', m, i)"
        @artifact="(a) => emit('artifact', m, a)"
      />
    </div>
  </section>
</template>

<style scoped>
.cp {
  position: relative;
  display: flex;
  min-width: 0;
  min-height: 0;
  flex: 1;
  flex-direction: column;
}
.cp.compare {
  border: 1px solid var(--sep);
  border-radius: var(--r2);
  background: color-mix(in oklch, var(--glass-strong) 60%, transparent);
}
.cph {
  display: flex;
  min-height: 52px;
  align-items: center;
  gap: 10px;
  padding: 6px 12px;
  border-bottom: 1px solid var(--sep);
}
.pick {
  position: relative;
  display: inline-flex;
  max-width: 100%;
  align-items: center;
  gap: 6px;
  align-self: flex-start;
  border-radius: 8px;
  font-size: 0.86em;
  font-weight: 600;
}
.pick select {
  min-width: 0;
  max-width: 220px;
  appearance: none;
  padding: 2px 18px 2px 0;
  margin-right: -18px;
  border: 0;
  background: transparent;
  color: var(--text);
  font: inherit;
  text-overflow: ellipsis;
  cursor: pointer;
}
.stop {
  display: inline-flex;
  height: 32px;
  flex: none;
  align-items: center;
  gap: 4px;
  padding: 0 12px 0 8px;
  border: 0;
  border-radius: 16px;
  background: var(--fill);
  color: var(--text);
  font-size: 0.82em;
  font-weight: 650;
  cursor: pointer;
}
.thread {
  display: flex;
  min-height: 0;
  flex: 1;
  flex-direction: column;
  gap: 18px;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 16px max(14px, calc((100% - 760px) / 2)) 24px;
  scrollbar-gutter: stable;
}
.compare .thread {
  padding: 14px 14px 20px;
}
.empty {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 24px 0;
}
</style>
