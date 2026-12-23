<script setup lang="ts">
/**
 * The Trip Assistant inside a trip. Runs only when the person taps an action. While it runs the
 * app shows that a request is on Aureon (and a Stop button), not invented progress; when it ends
 * it shows the run's real steps, model, tokens and cost (or "unknown"), then the suggestions as
 * cards. Suggestions are proposals: nothing joins the trip until the person picks and adds them.
 * "Optimise order" and "Scheduling conflicts" are pure arithmetic in Aureon: no AI is called.
 */
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import Carousel from '@/components/ui/Carousel.vue'
import ScrollArea from '@/components/ui/ScrollArea.vue'
import MenuSelect from '@/components/ui/MenuSelect.vue'
import CheckBox from '@/components/ui/CheckBox.vue'
import AIActivityBubble from '@/components/ui/AIActivityBubble.vue'
import { useUi } from '@/stores/ui'
import { fmtDate, fmtStamp } from '@/lib/date'
import PlacePhoto from './PlacePhoto.vue'
import { AI_ACTION, CATEGORY_LABEL } from './labels'
import { fmtKm, fmtMin, tripDays } from './engine'
import { AI_ACTIONS, PYTHON_ONLY, type AiAction, type SuggestionRun } from './types'
import { usePlaces } from './store'

const props = defineProps<{ tripId: string }>()
const ui = useUi()
const pl = usePlaces()
onMounted(() => void pl.loadRuns(props.tripId))

const d = computed(() => pl.details[props.tripId] ?? null)
const prefs = computed(() => pl.aiPrefs)
const running = computed(() => pl.running[props.tripId] ?? null)
const runs = computed(() => pl.runs[props.tripId] ?? [])
const last = computed<SuggestionRun | null>(() => runs.value[0] ?? null)
const shown = ref<string | null>(null)
const run = computed(() => runs.value.find((r) => r.id === shown.value) ?? last.value)

const ACTIONS = AI_ACTIONS.filter((a) => !PYTHON_ONLY.includes(a))
const action = ref<AiAction>('missed_places')
const instructions = ref('')
const day = ref('')
const radius = ref(15)
const dayOptions = computed(() => [{ value: '', label: 'Any day' }, ...(d.value ? tripDays(d.value).map((x) => ({ value: x, label: fmtDate(x) })) : [])])
const RADII = [5, 15, 30, 50]

const blocked = computed(() => {
  const p = prefs.value
  if (!p) return 'Loading the assistant settings…'
  if (!p.enabled_globally) return 'The Trip Assistant is off on this Aureon server (PLACES_AI_ENABLED). Ordering and conflicts still work, without AI.'
  if (!p.consent) return 'Allow sending trip details to the AI in Places settings first.'
  if (!p.actions[action.value]) return `“${AI_ACTION[action.value].l}” is switched off in Places settings.`
  if (!(p.budget.limit_usd > 0)) return 'No Trip Assistant budget is set in Aureon, so nothing would be sent.'
  if (action.value === 'custom' && !instructions.value.trim()) return 'Type what you’d like to know.'
  return ''
})

// elapsed time of the request in flight (one timer, only while a request runs)
const now = ref(Date.now())
let tick: ReturnType<typeof setInterval> | undefined
async function go() {
  if (blocked.value || running.value) return
  tick = setInterval(() => (now.value = Date.now()), 1000)
  const r = await pl.suggest(props.tripId, action.value, { instructions: instructions.value.trim() || undefined, day: day.value || null, radius_km: radius.value, model: prefs.value?.model })
  clearInterval(tick)
  if (r) {
    shown.value = r.id
    picks.clear()
  }
}
onBeforeUnmount(() => clearInterval(tick))
const elapsed = computed(() => (running.value ? Math.max(0, Math.round((now.value - running.value.started) / 1000)) : 0))

/* picking suggestions */
const picks = reactive(new Map<string, string>()) // key -> chosen day ('' = Unscheduled)
const open = computed(() => run.value?.suggestions.filter((s) => !s.accepted_stop_id) ?? [])
function toggle(key: string, suggested: string | null) {
  if (picks.has(key)) picks.delete(key)
  else picks.set(key, suggested && d.value && tripDays(d.value).includes(suggested) ? suggested : '')
}
function pickAll() {
  if (picks.size === open.value.length) picks.clear()
  else for (const s of open.value) if (!picks.has(s.key)) toggle(s.key, s.suggested_day)
}
const adding = ref(false)
async function add(keys: string[]) {
  const r = run.value
  if (!r || !keys.length) return
  adding.value = true
  // a time window is only kept when the person keeps the suggested day
  const items = keys.map((k) => {
    const s = r.suggestions.find((x) => x.key === k)!
    const dday = picks.get(k) ?? ''
    return { key: k, day: dday || null, time: dday && dday === s.suggested_day && s.suggested_window ? s.suggested_window.start : null }
  })
  const ok = await pl.acceptSuggestions(props.tripId, r, items)
  adding.value = false
  if (ok) for (const k of keys) picks.delete(k)
}
const money = (v: number | null) => (v == null ? 'unknown' : `$${v.toFixed(v < 0.01 ? 5 : 4)}`)
const tokens = (v: number | null) => (v == null ? 'unknown' : v.toLocaleString())
const bubbleState = computed(() => (run.value?.status === 'succeeded' ? 'completed' : run.value?.status === 'cancelled' ? 'cancelled' : 'failed'))
const STEP_ICON = { python: 'function', ai: 'auto_awesome', provider: 'travel_explore' } as const
</script>

<template>
  <ScrollArea content-class="flex flex-col gap-4 px-4 pb-8 pt-3">
    <!-- ask -->
    <section class="flex flex-col gap-3" aria-label="Ask the Trip Assistant">
      <div class="flex flex-wrap gap-1.5" role="radiogroup" aria-label="What to do">
        <button v-for="a in ACTIONS" :key="a" class="chip" role="radio" :aria-checked="action === a" :class="{ on: action === a }" @click="action = a">
          <span class="ms text-[15px]">{{ AI_ACTION[a].i }}</span>{{ AI_ACTION[a].l }}<span v-if="prefs && !prefs.actions[a]" class="ms text-[13px] text-text3" aria-label="switched off">lock</span>
        </button>
      </div>
      <p class="m-0 -mt-1 text-[.8em] text-text2">{{ AI_ACTION[action].hint }}</p>
      <textarea v-model="instructions" rows="2" class="field !h-auto py-2.5" :placeholder="action === 'custom' ? 'What important places have I missed in Hampi? · I have three hours on Sunday, what can I visit?' : 'Preferences (optional): vegetarian food, no long walks, within 30 km…'" />
      <div class="flex flex-wrap items-end gap-3">
        <div class="flex min-w-[150px] flex-col gap-1"><span class="label">Day</span><MenuSelect v-model="day" label="Day" :options="dayOptions" /></div>
        <div class="flex flex-col gap-1">
          <span class="label">Within</span>
          <div class="flex gap-1" role="radiogroup" aria-label="Distance">
            <button v-for="r in RADII" :key="r" class="chip" role="radio" :aria-checked="radius === r" :class="{ on: radius === r }" @click="radius = r">{{ r }} km</button>
          </div>
        </div>
        <span class="flex-1" />
        <button v-if="!running" class="btn btn-primary" :disabled="!!blocked" @click="go"><span class="ms text-[18px]">auto_awesome</span>Suggest</button>
        <button v-else class="btn btn-quiet" @click="pl.cancelSuggest(tripId)"><span class="ms text-[18px]">stop_circle</span>Stop</button>
      </div>
      <p v-if="blocked && !running" class="m-0 text-[.84em] text-text2">
        {{ blocked }}
        <button v-if="prefs && prefs.enabled_globally" class="link" @click="ui.open('placesSettings')">Places settings</button>
      </p>
      <p class="m-0 text-[.76em] text-text3">Optimise order and conflicts are in the Plan tab and never use AI.</p>
    </section>

    <!-- in flight: only what is known -->
    <div v-if="running" class="runbox" role="status" aria-live="polite">
      <span class="ms spin text-accent">progress_activity</span>
      <span class="min-w-0 flex-1">Asked Aureon: {{ AI_ACTION[running.action].l }}. Waiting for its answer… {{ elapsed }} s</span>
    </div>

    <!-- result -->
    <section v-if="run && !running" class="flex flex-col gap-3" aria-label="Result">
      <div class="runbox">
        <AIActivityBubble v-if="run.ai_used" provider="anthropic" :state="bubbleState" :size="36" :label="run.model ?? 'Claude'" />
        <span v-else class="ms text-[24px] text-ok">function</span>
        <span class="flex min-w-0 flex-1 flex-col gap-0.5 text-[.84em]">
          <b class="text-[1.05em]">{{ AI_ACTION[run.action]?.l ?? run.action }} · {{ run.status === 'succeeded' ? 'done' : run.status }}</b>
          <span v-if="run.ai_used" class="text-text2">{{ run.model }} · {{ tokens(run.input_tokens) }} in / {{ tokens(run.output_tokens) }} out tokens · {{ money(run.cost_usd) }} · {{ run.duration_ms != null ? (run.duration_ms / 1000).toFixed(1) + ' s' : '' }}</span>
          <span v-else class="text-text2">Worked out without AI{{ run.duration_ms != null ? ` · ${(run.duration_ms / 1000).toFixed(1)} s` : '' }}</span>
          <span v-if="run.ai_reason" class="text-text3">Why AI: {{ run.ai_reason }}</span>
          <span v-if="run.error" class="text-bad">{{ run.error }}</span>
        </span>
      </div>
      <details class="steps">
        <summary>Steps ({{ run.steps.length }})</summary>
        <ol class="m-0 flex list-none flex-col gap-1 p-0 pt-2">
          <li v-for="s in run.steps" :key="s.key" class="flex items-center gap-2 text-[.82em]">
            <span class="ms text-[16px] text-text3">{{ STEP_ICON[s.kind] }}</span>
            <span class="min-w-0 flex-1">{{ s.note || s.key }}</span>
            <span class="text-text3">{{ s.status }}{{ s.duration_ms != null ? ` · ${s.duration_ms} ms` : '' }}</span>
          </li>
        </ol>
      </details>

      <div v-if="run.review" class="review"><span class="label">Review</span><p class="m-0 whitespace-pre-line">{{ run.review }}</p></div>

      <template v-if="run.suggestions.length">
        <div class="flex items-center gap-2">
          <span class="label flex-1">{{ run.suggestions.length }} suggestion{{ run.suggestions.length === 1 ? '' : 's' }}, checked with the place-data provider</span>
          <button v-if="open.length > 1" class="chip" @click="pickAll">{{ picks.size === open.length ? 'Clear' : 'Select all' }}</button>
          <button class="btn btn-primary" :disabled="!picks.size || adding" @click="add([...picks.keys()])">{{ adding ? 'Adding…' : `Add ${picks.size || ''}` }}</button>
        </div>
        <Carousel label="Suggestions" :count="run.suggestions.length">
          <article v-for="s in run.suggestions" :key="s.key" data-snap class="sg" :class="{ sel: picks.has(s.key), done: !!s.accepted_stop_id }">
            <PlacePhoto :src="s.preview.photos[0]?.url ?? null" alt="" :category="s.preview.category" :credit="s.preview.photos[0]?.attribution ?? null" ratio="16 / 10" rounded="rounded-r2" />
            <span class="font-[650]">{{ s.preview.name }}</span>
            <span class="text-[.78em] text-text2">{{ CATEGORY_LABEL[s.preview.category] }}<template v-if="s.preview.rating != null"> · ★ {{ s.preview.rating.toFixed(1) }}</template><template v-if="s.distance_km != null"> · ≈ {{ fmtKm(s.distance_km) }}<template v-if="s.travel_min != null">, {{ fmtMin(s.travel_min) }}</template> (estimate)</template></span>
            <span class="text-[.84em]">{{ s.reason }}</span>
            <span v-if="s.relevance" class="text-[.78em] text-text2">{{ s.relevance }}</span>
            <span v-if="s.suggested_day" class="text-[.78em] text-accent">Fits {{ fmtDate(s.suggested_day) }}<template v-if="s.suggested_window"> · {{ s.suggested_window.start }}–{{ s.suggested_window.end }}</template> (suggested)</span>
            <span v-if="s.preview.duplicate_of" class="text-[.76em] text-text3">Already in your saved places</span>
            <span class="mt-auto flex items-center gap-2 pt-1">
              <template v-if="s.accepted_stop_id"><span class="ms text-[18px] text-ok">check_circle</span><span class="text-[.84em]">Added</span></template>
              <template v-else>
                <CheckBox :model-value="picks.has(s.key)" :label="`Select ${s.preview.name}`" @update:model-value="toggle(s.key, s.suggested_day)" />
                <MenuSelect v-if="picks.has(s.key)" :model-value="picks.get(s.key) ?? ''" variant="chip" label="Day" :options="[{ value: '', label: 'Unscheduled' }, ...dayOptions.slice(1)]" @update:model-value="(v) => picks.set(s.key, v ?? '')" />
                <span class="flex-1" />
                <button class="btn btn-quiet" :disabled="adding" @click="(picks.has(s.key) || toggle(s.key, s.suggested_day), add([s.key]))">Add</button>
              </template>
            </span>
          </article>
        </Carousel>
      </template>
      <p v-else-if="run.status === 'succeeded' && !run.review" class="m-0 text-text2">No new places found for this.</p>

      <details v-if="run.unverified.length" class="steps">
        <summary>Couldn’t verify {{ run.unverified.length }} name{{ run.unverified.length === 1 ? '' : 's' }} (not shown as places)</summary>
        <ul class="m-0 flex list-none flex-col gap-1 p-0 pt-2 text-[.82em] text-text2">
          <li v-for="(u, i) in run.unverified" :key="i"><b class="text-text">{{ u.name }}</b>: {{ u.reason }}</li>
        </ul>
      </details>
    </section>

    <!-- history -->
    <section v-if="runs.length > 1" class="flex flex-col gap-1" aria-label="Earlier runs">
      <span class="label">Earlier</span>
      <button v-for="r in runs.slice(0, 12)" :key="r.id" class="hist" :class="{ cur: run?.id === r.id }" @click="shown = r.id">
        <span class="ms text-[17px] text-text3">{{ AI_ACTION[r.action]?.i ?? 'auto_awesome' }}</span>
        <span class="min-w-0 flex-1 truncate">{{ AI_ACTION[r.action]?.l ?? r.action }} · {{ r.status }}</span>
        <span class="text-[.8em] text-text3">{{ r.ai_used ? money(r.cost_usd) : 'no AI' }} · {{ fmtStamp(r.created_at.slice(0, 16)) }}</span>
      </button>
    </section>
  </ScrollArea>
</template>

<style scoped>
.on {
  background: var(--accent-soft);
  color: var(--accent);
}
.link {
  border: 0;
  background: none;
  padding: 0;
  color: var(--accent);
  text-decoration: underline;
  cursor: pointer;
}
.runbox {
  display: flex;
  align-items: center;
  gap: 12px;
  border-radius: var(--r2);
  background: var(--fill);
  padding: 10px 12px;
}
.steps summary {
  cursor: pointer;
  font-size: 0.84em;
  color: var(--text2);
}
.review {
  border-radius: var(--r2);
  background: var(--fill);
  padding: 10px 12px;
  font-size: 0.9em;
}
.sg {
  display: flex;
  width: clamp(220px, 64vw, 270px);
  flex-direction: column;
  gap: 4px;
  border-radius: var(--r2);
  background: var(--fill);
  padding: 8px 8px 10px;
}
.sg.sel {
  outline: 2px solid var(--accent);
}
.sg.done {
  opacity: 0.7;
}
.hist {
  display: flex;
  align-items: center;
  gap: 8px;
  border: 0;
  border-radius: 10px;
  background: transparent;
  padding: 6px 8px;
  text-align: left;
  color: var(--text);
  cursor: pointer;
}
.hist:hover,
.hist.cur {
  background: var(--hover);
}
.spin {
  animation: sp 1s linear infinite;
}
@keyframes sp {
  to {
    transform: rotate(360deg);
  }
}
@media (prefers-reduced-motion: reduce) {
  .spin {
    animation: none;
  }
}
</style>
