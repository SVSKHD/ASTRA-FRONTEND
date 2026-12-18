<script setup lang="ts">
/**
 * Environment keys. Only masks are shown; reveal, edit, rotate and delete ask
 * for the password first (ReauthDialog). A revealed value is kept in memory for
 * 60 seconds and never written to storage or the Timeline.
 */
import { computed, onMounted, onUnmounted } from 'vue'
import GlassDialog from '@/components/ui/GlassDialog.vue'
import ScrollArea from '@/components/ui/ScrollArea.vue'
import SegPills from './SegPills.vue'
import { useUi } from '@/stores/ui'
import { useWorkspace } from '@/stores/workspace'
import { KEY_CATEGORIES, KEY_SOURCES } from '@/data/seed'
import { useIntegrations } from './store'
import type { EnvKey } from '@/types'
import { useMockAdapters } from '@/api/client'

const mock = useMockAdapters()

const ui = useUi()
const ws = useWorkspace()
const st = useIntegrations()
const k = st.ks
onMounted(st.startTick)
onUnmounted(st.stopTick)

const mob = computed(() => ui.mobile)
const filtered = computed(() => {
  const q = k.q.toLowerCase()
  return ws.keys.filter(
    (x) => (k.cat === 'all' || x.cat === k.cat) && (k.env === 'all' || x.env === k.env) && (!q || (x.key + ' ' + x.desc + ' ' + x.proj).toLowerCase().includes(q)),
  )
})
const groupKey = (x: EnvKey) =>
  k.group === 'provider' ? (KEY_CATEGORIES[x.cat] ? KEY_CATEGORIES[x.cat][0] : x.cat) : k.group === 'project' ? x.proj : x.env[0].toUpperCase() + x.env.slice(1)

function row(x: EnvKey) {
  const rv = k.reveal[x.id]
  const shown = !!(rv && rv.until > st.now)
  const busy = k.busy[x.id]
  const prod = x.env === 'production'
  const src = KEY_SOURCES[x.src] || KEY_SOURCES.unset
  return {
    x,
    envBg: prod ? 'color-mix(in oklch, var(--bad) 16%, transparent)' : x.env === 'staging' ? 'color-mix(in oklch, var(--warn) 18%, transparent)' : 'var(--fill)',
    envC: prod ? 'var(--bad)' : x.env === 'staging' ? 'var(--warn)' : 'var(--text2)',
    val: x.src === 'unset' ? 'Not set' : shown ? rv!.value : x.mask,
    valC: x.src === 'unset' ? 'var(--text3)' : shown ? 'var(--warn)' : 'var(--text)',
    left: shown ? 'Hides in ' + Math.ceil((rv!.until - st.now) / 1000) + 's' + (mock ? ' · fictional value' : '') : '',
    srcL: src[0],
    srcC: src[1],
    test: busy === 'test' ? 'Testing…' : busy === 'rotate' ? 'Rotating…' : x.test === 'ok' ? 'Test OK' : x.test === 'failed' ? 'Test failed' : '',
    testC: busy ? 'var(--text2)' : x.test === 'ok' ? 'var(--ok)' : 'var(--bad)',
    shown,
    canSecret: x.kind === 'secret' && x.src !== 'unset',
  }
}
const groups = computed(() => {
  const m: Record<string, EnvKey[]> = {}
  filtered.value.forEach((x) => (m[groupKey(x)] ||= []).push(x))
  return Object.keys(m)
    .sort()
    .map((g) => ({ label: g, rows: m[g].map(row) }))
})
const cats = computed(() =>
  [
    { k: 'all', l: 'All', i: 'apps' },
    // known categories first, then whatever else the server reports
    ...[...Object.keys(KEY_CATEGORIES), ...ws.keys.map((x) => x.cat).filter((c) => !KEY_CATEGORIES[c])]
      .filter((c, i, arr) => arr.indexOf(c) === i && (mock || ws.keys.some((x) => x.cat === c)))
      .map((c) => ({ k: c, l: KEY_CATEGORIES[c]?.[0] ?? c.replace(/[_-]+/g, ' ').replace(/^\w/, (m) => m.toUpperCase()), i: KEY_CATEGORIES[c]?.[1] ?? 'key' })),
  ].map((c) => ({
    ...c,
    n: String(c.k === 'all' ? ws.keys.length : ws.keys.filter((x) => x.cat === c.k).length),
    on: k.cat === c.k,
  })),
)
const envOpts = [
  { k: 'all', l: 'All' },
  { k: 'development', l: 'Dev' },
  { k: 'staging', l: 'Staging' },
  { k: 'production', l: 'Prod' },
]
const grpOpts: { k: typeof k.group; l: string }[] = [
  { k: 'provider', l: 'Provider' },
  { k: 'project', l: 'Project' },
  { k: 'environment', l: 'Env' },
]
const eye = (r: ReturnType<typeof row>) => (r.shown ? st.hideValue(r.x.id) : st.askReauth(r.x.id, 'reveal'))
const isMock = useMockAdapters()
</script>

<template>
  <GlassDialog name="keys" label="Environment keys" size="L" tall :scroll="false">
    <template #header="{ close }">
      <div class="flex flex-none items-center gap-2.5 border-b border-sep pb-3 pl-4 pr-3 pt-3.5">
        <span class="ms text-[22px] text-accent">key</span>
        <div class="flex min-w-0 flex-1 flex-col">
          <span class="text-[1.05em] font-[680]">Environment keys</span>
          <span class="truncate text-[.74em] text-text3">{{ isMock ? 'Masks from the Aureon server · values in this prototype are fictional' : 'Masks from the Aureon server · values are never stored in the browser' }}</span>
        </div>
        <button aria-label="Music API keys" data-tip="Music API keys" class="hbtn" @click="ui.open('mKeys', {})"><span class="ms text-[20px]">library_music</span></button>
        <button aria-label="Import .env" data-tip="Import .env" class="hbtn" @click="ui.open('kImp', {})"><span class="ms text-[20px]">upload</span></button>
        <button aria-label="Add key" data-tip="Add key" class="hbtn" @click="ui.open('kEdit', { id: null })"><span class="ms text-[20px]">add</span></button>
        <button aria-label="Close" data-tip="Close" class="hbtn" @click="close"><span class="ms text-[20px]">close</span></button>
      </div>
    </template>

    <div class="flex flex-none flex-wrap items-center gap-2 border-b border-sep px-3.5 py-2.5">
      <label class="flex h-9 min-w-[160px] flex-1 items-center gap-2 rounded-xl bg-fill px-2.5">
        <span class="ms text-[19px] text-text3">search</span>
        <!-- a filter, not a login field: tell browsers and password managers not to fill it -->
        <input
          v-model="k.q"
          type="search"
          name="key-filter"
          role="searchbox"
          autocomplete="off"
          autocorrect="off"
          autocapitalize="off"
          spellcheck="false"
          data-1p-ignore
          data-lpignore="true"
          data-bwignore
          data-form-type="other"
          aria-label="Search keys"
          placeholder="Search keys"
          class="min-w-0 flex-1 border-0 bg-transparent text-[.9em] [&::-webkit-search-cancel-button]:hidden"
        />
      </label>
      <SegPills v-model="k.env" :options="envOpts" label="Environment" track-class="flex-none max-w-full overflow-x-auto [scrollbar-width:none]" btn-class="flex-none px-[11px] text-[.8em]" />
      <SegPills v-model="k.group" :options="grpOpts" label="Group by" track-class="flex-none max-w-full overflow-x-auto [scrollbar-width:none]" btn-class="flex-none px-[11px] text-[.8em]" />
    </div>

    <div class="grid min-h-0 flex-1" :style="{ gridTemplateColumns: mob ? '1fr' : '190px minmax(0,1fr)' }">
      <div v-if="!mob" class="overflow-y-auto border-r border-sep p-2 [scrollbar-width:none]">
        <button
          v-for="c in cats"
          :key="c.k"
          class="flex w-full cursor-pointer items-center gap-2.5 rounded-[10px] border-0 px-2.5 py-2 text-left text-[.88em]"
          :style="{ background: c.on ? 'var(--accent-soft)' : 'transparent', color: c.on ? 'var(--accent)' : 'var(--text)' }"
          @click="k.cat = c.k"
        >
          <span class="ms text-[18px]">{{ c.i }}</span><span class="flex-1">{{ c.l }}</span><span class="text-[.86em] text-text3">{{ c.n }}</span>
        </button>
      </div>
      <div class="flex min-h-0 min-w-0 flex-col">
        <ScrollArea content-class="px-3.5 pb-5 pt-3">
          <div v-if="mob" class="mb-2.5 flex gap-1.5 overflow-x-auto [scrollbar-width:none]">
            <button
              v-for="c in cats"
              :key="c.k"
              class="flex h-[30px] flex-none cursor-pointer items-center gap-[5px] rounded-[15px] border-0 px-2.5 text-[.8em]"
              :style="{ background: c.on ? 'var(--accent-soft)' : 'transparent', color: c.on ? 'var(--accent)' : 'var(--text)' }"
              @click="k.cat = c.k"
            >
              <span class="ms text-[15px]">{{ c.i }}</span>{{ c.l }}
            </button>
          </div>
          <div v-if="!filtered.length" class="p-10 text-center text-text3">No keys match</div>
          <div v-for="g in groups" :key="g.label" class="mb-3.5 flex flex-col gap-1.5">
            <span class="px-0.5 text-[.78em] font-[650] text-text2">{{ g.label }} · {{ g.rows.length }}</span>
            <div v-for="r in g.rows" :key="r.x.id" class="flex flex-col gap-1.5 rounded-r2 border border-sep bg-glass-strong p-3">
              <div class="flex min-w-0 flex-wrap items-center gap-2">
                <button
                  class="kname break-all border-0 bg-transparent p-0 text-left font-mono text-[.86em] font-semibold text-text"
                  :aria-label="'Copy name ' + r.x.key"
                  data-tip="Copy name"
                  @click="st.copyName(r.x.id)"
                >
                  {{ r.x.key }}
                </button>
                <span class="rounded-[7px] px-[7px] py-0.5 text-[.68em] font-bold" :style="{ background: r.envBg, color: r.envC }">{{ r.x.env }}</span>
                <span class="rounded-[7px] bg-fill px-[7px] py-0.5 text-[.68em] font-semibold" :style="{ color: r.srcC }">{{ r.srcL }}</span>
                <span v-if="r.x.exp" class="rounded-[7px] px-[7px] py-0.5 text-[.68em] font-semibold text-warn" style="background: color-mix(in oklch, var(--warn) 18%, transparent)">{{ r.x.exp }}</span>
                <span class="flex-1" />
                <span v-if="r.test" class="text-[.72em] font-semibold" :style="{ color: r.testC }">{{ r.test }}</span>
              </div>
              <div class="flex min-w-0 items-center gap-2">
                <span
                  class="min-w-0 flex-1 truncate rounded-lg bg-fill px-2.5 py-[7px] font-mono text-[.84em]"
                  :class="r.shown ? 'select-all' : 'select-none'"
                  :style="{ color: r.valC }"
                  >{{ r.val }}</span
                >
                <button
                  v-if="r.canSecret"
                  :aria-label="'Copy ' + r.x.key"
                  :data-tip="r.shown ? 'Copy value' : 'Copy value (asks for your password)'"
                  class="kbtn"
                  @click="r.shown ? st.copyShown(r.x.id) : st.askReauth(r.x.id, 'copy')"
                >
                  <span class="ms text-[19px]">content_copy</span>
                </button>
                <button v-else-if="r.x.src !== 'unset'" :aria-label="'Copy ' + r.x.key" data-tip="Copy value" class="kbtn" @click="st.copyPlain(r.x.id)">
                  <span class="ms text-[19px]">content_copy</span>
                </button>
                <button v-if="r.canSecret" :aria-label="r.shown ? 'Hide value' : 'Reveal value'" :data-tip="r.shown ? 'Hide value' : 'Reveal value'" class="kbtn" @click="eye(r)">
                  <span class="ms text-[19px]">{{ r.shown ? 'visibility_off' : 'visibility' }}</span>
                </button>
                <button v-if="r.canSecret" aria-label="Test connection" data-tip="Test connection" class="kbtn" @click="st.kTest(r.x.id)">
                  <span class="ms text-[19px]">network_check</span>
                </button>
                <button v-if="r.x.rot" aria-label="Rotate" data-tip="Rotate" class="kbtn" @click="st.askReauth(r.x.id, 'rotate')"><span class="ms text-[19px]">autorenew</span></button>
                <button aria-label="Edit" data-tip="Edit" class="kbtn" @click="st.askReauth(r.x.id, 'edit')"><span class="ms text-[19px]">edit</span></button>
                <button aria-label="Delete" data-tip="Delete" class="kbtn" @click="st.askReauth(r.x.id, 'delete')"><span class="ms text-[19px]">delete</span></button>
              </div>
              <div class="flex flex-wrap gap-2.5 text-[.74em] text-text3">
                <span>{{ r.x.desc }}</span><span>{{ r.x.proj }}</span><span>Updated {{ r.x.upd }}</span>
                <span v-if="r.left" class="text-warn">{{ r.left }}</span>
              </div>
            </div>
          </div>
          <div class="flex items-center gap-2 px-0.5 py-1 text-[.76em] text-text3">
            <span class="ms text-[16px]">shield_lock</span>Secrets are masked by default, never stored in the browser, never shown in Timeline and never sent to Bubbles.
          </div>
        </ScrollArea>
      </div>
    </div>
  </GlassDialog>
</template>

<style scoped>
.hbtn {
  width: 34px;
  height: 34px;
  border-radius: 50%;
  border: 0;
  background: var(--fill);
  color: var(--text2);
  display: grid;
  place-items: center;
  cursor: pointer;
  flex: none;
}
.hbtn:hover,
.kbtn:hover {
  background: var(--hover);
}
.kname {
  cursor: copy;
  border-radius: 6px;
}
.kname:hover {
  background: var(--hover);
}
.kbtn {
  width: 32px;
  height: 32px;
  border-radius: 9px;
  border: 0;
  background: transparent;
  color: var(--text2);
  display: grid;
  place-items: center;
  cursor: pointer;
  flex: none;
}
</style>
