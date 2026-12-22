<script setup lang="ts">
/**
 * One conversation stream: header (provider + model picker, activity bubble), the thread, and the
 * activity panel. Used once in Single chat and twice in Compare. The thread follows new text only
 * while you're at the bottom, so reading history is never interrupted.
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import AIActivityBubble from '@/components/ui/AIActivityBubble.vue'
import ProviderLogo from '@/components/ui/ProviderLogo.vue'
import MenuSelect, { type SelectOption } from '@/components/ui/MenuSelect.vue'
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
const options = computed<SelectOption[]>(() =>
  (chat.providers?.providers ?? []).flatMap((pr) => {
    const group = pr.configured ? pr.name : `${pr.name} · not set up`
    const rows: SelectOption[] = pr.models.map((m) => ({ value: `${pr.id}|${m.id}`, label: m.name, group, disabled: !pr.configured }))
    if (!pr.configured || !pr.models.length) rows.push({ value: `${pr.id}|`, label: pr.reason || 'Not available on this Aureon server', group, disabled: true })
    return rows
  }),
)
const value = computed(() => `${props.p.provider}|${props.p.model ?? ''}`)
function pick(v: string) {
  const [prov, model] = v.split('|')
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
        <MenuSelect
          v-if="pickerOn"
          class="self-start"
          variant="chip"
          :model-value="value"
          :options="options"
          :label="compare ? `Model for panel ${side === 'a' ? 'A' : 'B'}` : 'Model'"
          @update:model-value="pick"
        >
          <template #lead><ProviderLogo :provider="p.provider" :size="15" /></template>
        </MenuSelect>
        <span v-else class="flex min-w-0 items-center gap-1.5 text-[.86em] font-[600]"><ProviderLogo :provider="p.provider" :size="15" /><span class="truncate">{{ label }}</span></span>
        <span class="truncate text-[.72em] text-text3" aria-live="polite">{{ p.busy ? (p.activity === 'streaming' ? 'Writing…' : p.activity === 'tools' ? 'Using tools…' : 'Thinking…') + (elapsed ? ' ' + elapsed : '') : chat.providers && !chat.providers.discovered ? 'Model set on the Aureon server' : compare ? 'Tools off in Compare' : '' }}</span>
      </div>
      <button v-if="p.busy" class="btn btn-quiet flex-none" :aria-label="`Stop ${label}`" @click="chat.stop(p)"><span class="ms text-[18px]">stop</span>Stop</button>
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
