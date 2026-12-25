<script setup lang="ts">
/**
 * Interactive Playground: the simulations that exist (each validated against the real engine:
 * Node for the event loop, Array.prototype for array methods, the browser's layout for flexbox).
 * Desktop: settings and parts on the left, the stage with its player, the step and the code in
 * the middle. Phone: one column. Clicking a part explains it; "Ask the mentor" opens the Mentor
 * with this lesson, the current step and the selected part (nothing is sent until you ask).
 */
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import ScrollArea from '@/components/ui/ScrollArea.vue'
import ZoomStage from '@/components/ui/ZoomStage.vue'
import SegmentedControl from '@/components/ui/SegmentedControl.vue'
import MenuSelect from '@/components/ui/MenuSelect.vue'
import { useUi } from '@/stores/ui'
import { useLearning } from '../store'
import { useMentor } from '../mentor'
import * as loop from '../viz/eventLoop'
import * as arr from '../viz/arrayMethods'
import * as flex from '../viz/flexbox'
import { usePlayer } from '../viz/player'
import type { SimMeta, Step } from '../viz/types'
import PlayerBar from '../viz/PlayerBar.vue'
import CodePane from '../viz/CodePane.vue'
import EventLoopView from '../viz/views/EventLoopView.vue'
import ArrayView from '../viz/views/ArrayView.vue'
import FlexboxView from '../viz/views/FlexboxView.vue'

const ui = useUi()
const L = useLearning()
const M = useMentor()
const SIMS: (SimMeta & { icon: string; kind: 'trace' | 'live' })[] = [
  { ...loop.META, icon: 'sync_alt', kind: 'trace' },
  { ...arr.META, icon: 'data_array', kind: 'trace' },
  { ...flex.META, icon: 'view_column', kind: 'live' },
]
const simId = ref<string | null>(null)
const sim = computed(() => SIMS.find((s) => s.id === simId.value) ?? null)
const selected = ref<string | null>(null)
const part = computed(() => sim.value?.parts.find((p) => p.id === selected.value) ?? null)

/* event loop */
const progId = ref(loop.PROGRAMS[0].id)
const prog = computed(() => loop.PROGRAMS.find((p) => p.id === progId.value)!)
const loopParams = reactive<Record<string, number>>({})
watch(prog, (p) => p.params.forEach((x) => (loopParams[x.key] = x.value)), { immediate: true })
/* array methods */
const method = ref<arr.Method>('map')
const cbId = ref(arr.CALLBACKS.map[0].id)
watch(method, (m) => (cbId.value = arr.CALLBACKS[m][0].id))
const cb = computed(() => arr.CALLBACKS[method.value].find((c) => c.id === cbId.value) ?? arr.CALLBACKS[method.value][0])
const valuesText = ref('1, 2, 3, 4, 5')
const values = computed(() => valuesText.value.split(/[\s,]+/).filter(Boolean).map(Number).filter((n) => Number.isFinite(n)).slice(0, 10))
const init = ref(0)
/* flexbox */
const fs = reactive<flex.FlexSettings>({ ...flex.DEFAULTS })
const lastKey = ref<keyof flex.FlexSettings | null>(null)
const setFlex = <K extends keyof flex.FlexSettings>(k: K, v: flex.FlexSettings[K]) => ((fs[k] = v), (lastKey.value = k))

const steps = computed<Step<unknown>[]>(() => {
  if (simId.value === 'event-loop') return loop.simulate(prog.value.ops, { ...loopParams }) as Step<unknown>[]
  if (simId.value === 'array-methods') return arr.simulate(method.value, cb.value, values.value, init.value) as Step<unknown>[]
  return []
})
const p = usePlayer(steps)
const code = computed(() => {
  if (simId.value === 'event-loop') return loop.toSource(prog.value.ops, { ...loopParams })
  if (simId.value === 'array-methods') return arr.source(method.value, cb.value, values.value, init.value)
  if (simId.value === 'flexbox') return flex.css(fs).text
  return ''
})
const line = computed(() => (simId.value === 'flexbox' ? (lastKey.value ? flex.css(fs).lineOf[lastKey.value] : null) : (p.step.value?.line ?? null)))
const active = computed(() => (simId.value === 'flexbox' ? (lastKey.value === 'justify' || lastKey.value === 'direction' ? ['main'] : lastKey.value === 'align' ? ['cross'] : []) : (p.step.value?.active ?? [])))
const note = computed(() => (simId.value === 'flexbox' ? 'Change a setting: the browser lays the items out again, live.' : (p.step.value?.note ?? '')))

function open(id: string) {
  simId.value = id
  selected.value = null
  p.reset()
}
function select(id: string) {
  selected.value = selected.value === id ? null : id
  p.pause()
}
function askMentor() {
  const s = sim.value
  if (!s) return
  const step = simId.value === 'flexbox' ? 'Live flexbox settings: ' + JSON.stringify(fs) : `Step ${p.index.value + 1} of ${steps.value.length}: ${note.value}`
  M.fromLesson({ concept: s.concept, code: code.value, language: s.language, lesson: `${s.title}. ${s.summary}\n${step}${part.value ? `\nSelected part: ${part.value.label}. ${part.value.explain}` : ''}`, part: selected.value, parts: s.parts.map((x) => x.id) })
  L.section = 'mentor'
}
// stop playing when the screen is hidden
watch(
  () => [ui.tab, L.section],
  () => (ui.tab !== 'learning' || L.section !== 'playground') && p.pause(),
)
const bar = ref<InstanceType<typeof PlayerBar> | null>(null)
const onKey = (e: KeyboardEvent) => sim.value?.kind === 'trace' && !ui.stack.length && ui.tab === 'learning' && L.section === 'playground' && bar.value?.onKey(e)
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
const opt = (xs: readonly string[]) => xs.map((x) => ({ value: x, label: x }))
</script>

<template>
  <ScrollArea v-if="!sim" content-class="flex flex-col gap-3 p-3 pb-10 md:p-4">
    <p class="m-0 text-[.88em] text-text2 [text-wrap:pretty]">Interactive simulations you can play, step, change and question. Each one is checked against the real thing: Node for the event loop, JavaScript’s own array methods, the browser’s layout for flexbox.</p>
    <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <button v-for="s in SIMS" :key="s.id" type="button" class="card sim" @click="open(s.id)">
        <span class="ms text-[28px] text-accent">{{ s.icon }}</span>
        <span class="text-[1em] font-[680]">{{ s.title }}</span>
        <span class="text-[.82em] text-text2 [text-wrap:pretty]">{{ s.summary }}</span>
        <span class="mt-auto text-[.74em] text-text3">{{ s.kind === 'live' ? 'Live' : 'Step by step' }} · {{ s.parts.length }} parts to explore</span>
      </button>
    </div>
  </ScrollArea>

  <div v-else class="pg grid h-full min-h-0 gap-3 p-3 md:p-4 lg:grid-cols-[300px_minmax(0,1fr)] lg:grid-rows-[auto_minmax(0,1fr)]" data-playground>
    <div class="head flex items-center gap-2 lg:col-span-2">
      <button class="icon-btn" aria-label="All simulations" @click="simId = null"><span class="ms text-[20px]">arrow_back</span></button>
      <h2 class="m-0 text-[1.02em] font-[680]">{{ sim.title }}</h2>
    </div>
    <ScrollArea class="side min-h-0" content-class="flex flex-col gap-3">
      <p class="m-0 text-[.82em] text-text2 [text-wrap:pretty]">{{ sim.summary }}</p>

      <section v-if="simId === 'event-loop'" class="card flex flex-col gap-2.5" aria-label="Program">
        <span class="label">Program</span>
        <MenuSelect v-model="progId" label="Program" :options="loop.PROGRAMS.map((x) => ({ value: x.id, label: x.title }))" />
        <p class="m-0 text-[.82em] font-[600] [text-wrap:pretty]">{{ prog.question }}</p>
        <label v-for="x in prog.params" :key="x.key" class="flex flex-col gap-1">
          <span class="flex justify-between text-[.8em]"><span>{{ x.label }}</span><span class="tabular-nums text-text2">{{ loopParams[x.key] }} ms</span></span>
          <input type="range" class="w-full" style="accent-color: var(--accent)" :min="x.min" :max="x.max" :step="x.step" :value="loopParams[x.key]" :aria-label="x.label" @input="loopParams[x.key] = +($event.target as HTMLInputElement).value" />
        </label>
      </section>

      <section v-if="simId === 'array-methods'" class="card flex flex-col gap-2.5" aria-label="Method">
        <span class="label">Method</span>
        <MenuSelect v-model="method" label="Method" :options="arr.METHODS.map((m) => ({ value: m, label: m }))" />
        <span class="label">Callback</span>
        <MenuSelect v-model="cbId" label="Callback" :options="arr.CALLBACKS[method].map((c) => ({ value: c.id, label: c.src }))" />
        <label class="flex flex-col gap-1.5">
          <span class="label">Values</span>
          <input v-model="valuesText" class="field" inputmode="numeric" autocomplete="off" spellcheck="false" aria-describedby="vh" />
          <span id="vh" class="text-[.74em] text-text3">Up to 10 numbers, separated by commas.</span>
        </label>
        <label v-if="method === 'reduce'" class="flex flex-col gap-1">
          <span class="flex justify-between text-[.8em]"><span>Initial value</span><span class="tabular-nums text-text2">{{ init }}</span></span>
          <input v-model.number="init" type="range" class="w-full" style="accent-color: var(--accent)" min="-10" max="20" step="1" aria-label="Initial value" />
        </label>
      </section>

      <section v-if="simId === 'flexbox'" class="card flex flex-col gap-2.5" aria-label="Flex settings">
        <span class="label">flex-direction</span>
        <MenuSelect :model-value="fs.direction" label="flex-direction" :options="opt(flex.OPTIONS.direction)" @update:model-value="(v) => setFlex('direction', v as flex.FlexSettings['direction'])" />
        <span class="label">justify-content</span>
        <MenuSelect :model-value="fs.justify" label="justify-content" :options="opt(flex.OPTIONS.justify)" @update:model-value="(v) => setFlex('justify', v as flex.FlexSettings['justify'])" />
        <span class="label">align-items</span>
        <MenuSelect :model-value="fs.align" label="align-items" :options="opt(flex.OPTIONS.align)" @update:model-value="(v) => setFlex('align', v as flex.FlexSettings['align'])" />
        <span class="label">flex-wrap</span>
        <SegmentedControl :model-value="fs.wrap" label="flex-wrap" small :options="[{ k: 'nowrap', l: 'nowrap' }, { k: 'wrap', l: 'wrap' }]" @update:model-value="(v) => setFlex('wrap', v)" />
        <label class="flex flex-col gap-1">
          <span class="flex justify-between text-[.8em]"><span>gap</span><span class="tabular-nums text-text2">{{ fs.gap }}px</span></span>
          <input type="range" class="w-full" style="accent-color: var(--accent)" min="0" max="32" step="2" :value="fs.gap" aria-label="gap" @input="setFlex('gap', +($event.target as HTMLInputElement).value)" />
        </label>
        <label class="flex flex-col gap-1">
          <span class="flex justify-between text-[.8em]"><span>items</span><span class="tabular-nums text-text2">{{ fs.items }}</span></span>
          <input type="range" class="w-full" style="accent-color: var(--accent)" min="1" max="8" step="1" :value="fs.items" aria-label="Number of items" @input="setFlex('items', +($event.target as HTMLInputElement).value)" />
        </label>
        <label class="flex flex-col gap-1">
          <span class="flex justify-between text-[.8em]"><span>flex-grow of item 2</span><span class="tabular-nums text-text2">{{ fs.grow }}</span></span>
          <input type="range" class="w-full" style="accent-color: var(--accent)" min="0" max="3" step="1" :value="fs.grow" aria-label="flex-grow of item 2" @input="setFlex('grow', +($event.target as HTMLInputElement).value)" />
        </label>
      </section>

      <section class="card flex flex-col gap-2" aria-label="Parts">
        <span class="label">Parts · click one in the picture</span>
        <div class="flex flex-wrap gap-1.5">
          <button v-for="x in sim.parts" :key="x.id" class="chip" :aria-pressed="selected === x.id" @click="select(x.id)">{{ x.label }}</button>
        </div>
        <p v-if="part" class="m-0 text-[.84em] leading-relaxed [text-wrap:pretty]" aria-live="polite"><b>{{ part.label }}.</b> {{ part.explain }}</p>
        <button class="btn btn-quiet self-start" @click="askMentor"><span class="ms text-[18px]">record_voice_over</span>Ask the mentor about this</button>
      </section>
    </ScrollArea>

    <section class="simcol flex min-h-0 min-w-0 flex-col gap-3" aria-label="Simulation">
      <div class="card stagecard min-h-0">
        <ZoomStage :label="sim.title" class="min-h-[280px] flex-1">
          <EventLoopView v-if="simId === 'event-loop' && p.step.value" :s="(p.step.value.state as loop.LoopState)" :active="active" :selected="selected" @select="select" />
          <ArrayView v-else-if="simId === 'array-methods' && p.step.value" :s="(p.step.value.state as arr.ArrayState)" :active="active" :selected="selected" :method="method" :cb="cb.src" @select="select" />
          <FlexboxView v-else-if="simId === 'flexbox'" :s="fs" :active="active" :selected="selected" @select="select" />
        </ZoomStage>
        <p class="stepnote" aria-live="polite">{{ note }}</p>
        <PlayerBar v-if="sim.kind === 'trace'" ref="bar" :p="p" :total="steps.length" />
      </div>
      <CodePane :code="code" :line="line" :label="`${sim.title} code`" :clickable="sim.kind === 'trace'" @line="p.toLine" />
    </section>
  </div>
</template>

<style scoped>
.card {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 10px;
  padding: 14px;
  border: 1px solid var(--sep);
  border-radius: var(--r2);
  background: color-mix(in srgb, var(--fill) 55%, transparent);
}
.sim {
  min-height: 170px;
  align-items: flex-start;
  color: var(--text);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: border-color 160ms, transform 160ms;
}
.sim:hover {
  border-color: color-mix(in oklch, var(--accent) 50%, var(--sep));
}
.simcol {
  overflow-y: auto;
}
.stagecard {
  flex: none;
}
.stepnote {
  min-height: 2.6em;
  margin: 0;
  font-size: 0.88em;
  line-height: 1.45;
  text-wrap: pretty;
}
@media (max-width: 1023px) {
  .pg {
    display: flex;
    flex-direction: column;
    overflow-y: auto;
  }
  .side,
  .simcol,
  .stagecard {
    flex: none;
    min-height: auto;
    overflow: visible;
  }
  /* phone: title, then the simulation, then its settings */
  .head {
    order: 1;
  }
  .simcol {
    order: 2;
  }
  .side {
    order: 3;
  }
}
@media (prefers-reduced-motion: reduce) {
  .sim {
    transition: none;
  }
}
</style>
