<script setup lang="ts">
import { useMockAdapters } from '@/api/client'
/** GitHub repositories: searchable list (list/grid) + detail with panes. Sample data, mock adapter. */
import { computed, ref, watch } from 'vue'
import { githubService, type PaneRow } from '@/services/github'
import GlassDialog from '@/components/ui/GlassDialog.vue'
import ScrollArea from '@/components/ui/ScrollArea.vue'
import SegPills from './SegPills.vue'
import { useUi } from '@/stores/ui'
import { useWorkspace } from '@/stores/workspace'
import { PERM_RANK } from '@/data/seed'
import { useIntegrations, type GhPane } from './store'
import { REPO_STATUS, ghRows } from './github'
import type { Repo } from '@/types'

const props = defineProps<{ sel?: string; detail?: boolean; pane?: GhPane }>()
const ui = useUi()
const ws = useWorkspace()
const st = useIntegrations()
const g = st.gh
if (props.sel) st.setGh({ sel: props.sel, detail: props.detail ?? true, pane: props.pane ?? 'activity' })

const mob = computed(() => ui.mobile)
const rs = computed(() => {
  const q = g.q.toLowerCase()
  const list = ws.repos
    .filter((r) => (g.f === 'archived' ? r.archived : !r.archived && (g.f === 'all' || r.vis === g.f)))
    .filter((r) => !q || r.name.toLowerCase().includes(q) || (r.desc || '').toLowerCase().includes(q))
  const fail = (r: Repo) => (r.status === 'failing' ? 0 : 1)
  return [...list].sort(g.sort === 'name' ? (a, b) => a.name.localeCompare(b.name) : g.sort === 'status' ? (a, b) => fail(a) - fail(b) : (a, b) => a.mins - b.mins)
})
const repo = computed(() => ws.repos.find((x) => x.id === g.sel))
const showList = computed(() => !mob.value || !g.detail)
const showDet = computed(() => !!repo.value && (!mob.value || g.detail))
const grid = computed(() => st.ghView === 'grid')
const listCols = computed(() => (grid.value && !showDet.value ? 'repeat(auto-fill,minmax(220px,1fr))' : grid.value ? 'repeat(2,minmax(0,1fr))' : 'minmax(0,1fr)'))
const count = computed(() => rs.value.length + ' repositor' + (rs.value.length === 1 ? 'y' : 'ies'))

const panes = computed(() => {
  const P: [GhPane, string][] = [
    ['activity', 'Activity'], ['files', 'Files'], ['branches', 'Branches'], ['commits', 'Commits'], ['pulls', 'Pull requests'], ['issues', 'Issues'], ['actions', 'Actions'],
    ...(repo.value?.perm === 'admin' ? ([['settings', 'Settings']] as [GhPane, string][]) : []),
  ]
  return P.map(([k, l]) => ({ k, l }))
})
const lv = computed(() => (repo.value ? PERM_RANK[repo.value.perm] : 0))
/** Aureon mode: pane rows come from the live GitHub endpoints, read when the repo or pane changes. */
const liveRows = ref<PaneRow[] | null>(null)
const liveNote = ref('')
let seq = 0
watch(
  () => [repo.value?.id, g.pane],
  async () => {
    const r = repo.value
    liveRows.value = null
    liveNote.value = ''
    if (!r?.live) return
    const my = ++seq
    liveNote.value = 'Loading from GitHub via Aureon…'
    try {
      const rows = await githubService.pane(r, g.pane)
      if (my !== seq) return
      liveRows.value = rows
      liveNote.value = rows.length ? '' : 'Nothing here yet.'
    } catch (e) {
      if (my === seq) liveNote.value = (e as Error).message || 'Couldn’t load from Aureon'
    }
  },
  { immediate: true },
)
const detRows = computed<PaneRow[]>(() => (!repo.value ? [] : repo.value.live ? liveRows.value || [] : ghRows(repo.value, g.pane)))
function openRow(x: PaneRow) {
  if (x.url) window.open(x.url, '_blank', 'noopener')
}
const canBranch = computed(() => g.pane === 'branches' && lv.value >= 1 && !repo.value?.archived)
const perm = (r: Repo) => (r.perm === 'admin' ? 'Admin' : r.perm === 'write' ? 'Write' : 'Read only')
const quick = computed(() => {
  const r = repo.value
  if (!r) return []
  return [
    { i: 'open_in_new', l: 'Open in GitHub', run: () => ui.toast('Opens github.com/dev-sample/' + r.name, 'open_in_new') },
    { i: 'content_copy', l: 'Clone', run: () => st.cloneCmd(r) },
    { i: 'download', l: 'Download ZIP', run: () => ui.toast('Preparing ' + r.name + '.zip', 'download') },
    { i: 'more_horiz', l: 'More actions', run: (e: MouseEvent) => st.repoMenu(e, r) },
  ]
})
const skel = [1, 2, 3, 4, 5, 6].map((i) => ({ i, w: 35 + ((i * 29) % 50) + '%' }))

const filt = (e: MouseEvent) =>
  ui.openMenu(
    e,
    ([['all', 'All repositories'], ['public', 'Public'], ['private', 'Private'], ['archived', 'Archived']] as const).map(([k, l]) => ({
      icon: k === 'public' ? 'public' : k === 'private' ? 'lock' : k === 'archived' ? 'inventory_2' : 'apps',
      label: l,
      check: g.f === k,
      run: () => st.setGh({ f: k }),
    })),
  )
const sort = (e: MouseEvent) =>
  ui.openMenu(
    e,
    ([['updated', 'Last updated', 'schedule'], ['name', 'Name', 'sort_by_alpha'], ['status', 'Failing first', 'error']] as const).map(([k, l, i]) => ({
      icon: i,
      label: l,
      check: g.sort === k,
      run: () => st.setGh({ sort: k }),
    })),
  )
const connect = () => {
  st.demo.gh = 'loading'
  setTimeout(() => (st.demo.gh = 'connected'), 1400)
}
const create = () => ui.open('ghNew', {})
const pick = (r: Repo) => st.setGh({ sel: r.id, detail: true, pane: 'activity' })
const onRowKey = (e: KeyboardEvent, r: Repo) => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault()
    pick(r)
  }
}
const spin = (r: Repo) => (r.status === 'running' ? 'spin 1.2s linear infinite' : 'none')
const isMock = useMockAdapters()
</script>

<template>
  <GlassDialog name="gh" label="GitHub repositories" size="L" tall :scroll="false">
    <template #header="{ close }">
      <div class="flex flex-none items-center gap-2.5 border-b border-sep pb-3 pl-[18px] pr-3 pt-3.5">
        <button v-if="mob && g.detail" aria-label="Back" class="hbtn" @click="g.detail = false"><span class="ms text-[20px]">arrow_back</span></button>
        <span class="ms text-[22px] text-accent">commit</span>
        <div class="flex min-w-0 flex-1 flex-col">
          <span class="text-[1.05em] font-[680]">GitHub</span>
          <span class="text-[.74em] text-text3">@dev-sample · {{ count }}</span>
        </div>
        <span v-if="isMock" class="grid h-[22px] place-items-center rounded-[11px] bg-fill px-2 text-[.7em] font-[650] text-text2">Sample data</span>
        <button v-if="st.demo.gh === 'connected'" aria-label="Create repository" data-tip="Create repository" class="hbtn" @click="create">
          <span class="ms text-[20px]">add</span>
        </button>
        <button aria-label="Close" data-tip="Close" class="hbtn text-text2" @click="close"><span class="ms text-[20px]">close</span></button>
      </div>
    </template>

    <div v-if="st.demo.gh === 'disconnected'" class="flex flex-1 flex-col items-center justify-center gap-2.5 p-6 text-center">
      <span class="ms text-[44px] text-text3">link_off</span>
      <div class="font-[650]">GitHub isn’t connected</div>
      <div class="max-w-[320px] text-[.86em] text-text2">Connect an account to browse repositories. Actions follow that account’s permissions.</div>
      <button class="h-[38px] cursor-pointer rounded-[19px] border-0 bg-accent px-[18px] font-semibold text-on-accent" @click="connect">Connect GitHub</button>
    </div>
    <div v-else-if="st.demo.gh === 'error'" class="flex flex-1 flex-col items-center justify-center gap-2.5 p-6 text-center">
      <span class="ms text-[44px] text-bad">speed</span>
      <div class="font-[650]">Rate limit reached</div>
      <div class="max-w-[320px] text-[.86em] text-text2">GitHub paused requests for this token. It resets in about 12 minutes.</div>
      <button class="h-9 cursor-pointer rounded-[18px] border-0 bg-fill px-4 font-semibold" @click="st.demo.gh = 'connected'">Try again</button>
    </div>
    <div v-else-if="st.demo.gh === 'loading'" aria-busy="true" class="flex flex-1 flex-col gap-1.5 px-4 py-3.5">
      <div v-for="k in skel" :key="k.i" class="flex items-center gap-3 px-1 py-3" style="animation: skel 1.4s infinite">
        <span class="h-5 w-5 rounded-md bg-fill" />
        <div class="flex flex-1 flex-col gap-1.5">
          <span class="h-3 rounded-md bg-fill" :style="{ width: k.w }" />
          <span class="h-[9px] w-1/4 rounded-[5px] bg-fill" />
        </div>
      </div>
    </div>

    <div v-else class="grid min-h-0 flex-1" :style="{ gridTemplateColumns: mob ? '1fr' : 'minmax(0,1fr) minmax(0,1.15fr)' }">
      <div v-if="showList" class="flex min-h-0 flex-col border-r border-sep">
        <div class="flex flex-none gap-1.5 px-2.5 pb-1.5 pt-2.5">
          <label class="flex h-9 flex-1 items-center gap-2 rounded-xl bg-fill px-2.5">
            <span class="ms text-[19px] text-text3">search</span>
            <input type="search" autocomplete="off" data-1p-ignore data-lpignore="true" data-form-type="other" v-model="g.q" aria-label="Search repositories" placeholder="Find a repository" class="min-w-0 flex-1 border-0 bg-transparent text-[.9em]" />
          </label>
          <button
            aria-label="Filter"
            data-tip="Filter"
            class="grid h-9 w-9 cursor-pointer place-items-center rounded-[10px] border-0"
            :style="{ background: g.f !== 'all' ? 'var(--accent-soft)' : 'transparent', color: g.f !== 'all' ? 'var(--accent)' : 'var(--text2)' }"
            @click="filt"
          >
            <span class="ms text-[20px]">filter_list</span>
          </button>
          <button aria-label="Sort" data-tip="Sort" class="tbtn" @click="sort"><span class="ms text-[20px]">swap_vert</span></button>
          <button :aria-label="grid ? 'List view' : 'Grid view'" :data-tip="grid ? 'List view' : 'Grid view'" class="tbtn" @click="st.ghView = grid ? 'list' : 'grid'">
            <span class="ms text-[20px]">{{ grid ? 'view_list' : 'grid_view' }}</span>
          </button>
        </div>
        <ScrollArea content-class="grid content-start gap-1 px-2 pb-3 pt-0.5" :content-style="{ gridTemplateColumns: listCols }">
          <div v-if="!rs.length" class="px-4 py-10 text-center text-text3">No repositories match</div>
          <div
            v-for="r in rs"
            :key="r.id"
            role="button"
            tabindex="0"
            class="mb-0.5 flex cursor-pointer items-start gap-2.5 rounded-r2 p-2.5 hover:brightness-[.97]"
            :style="{ background: r.id === g.sel ? 'var(--accent-soft)' : 'transparent' }"
            @click="pick(r)"
            @keydown="onRowKey($event, r)"
          >
            <span class="ms mt-px text-[20px]" :style="{ color: REPO_STATUS[r.status][1], animation: spin(r) }" :data-tip="REPO_STATUS[r.status][2]">{{ REPO_STATUS[r.status][0] }}</span>
            <span class="flex min-w-0 flex-1 flex-col gap-[3px]">
              <span class="flex min-w-0 items-center gap-1.5">
                <span class="truncate text-[.92em] font-semibold"><span class="font-medium text-text3">{{ r.owner }}/</span>{{ r.name }}</span>
                <span class="inline-flex h-[18px] flex-none items-center gap-[3px] rounded-[9px] border border-sep px-1.5 text-[.66em] text-text2">
                  <span class="ms text-[11px]">{{ r.vis === 'public' ? 'public' : 'lock' }}</span>{{ r.vis === 'public' ? 'Public' : 'Private' }}
                </span>
                <span v-if="r.archived" class="flex-none text-[.66em] text-warn">Archived</span>
              </span>
              <span class="flex flex-wrap gap-2.5 text-[.74em] text-text3">
                <span class="flex items-center gap-[3px]"><span class="ms text-[13px]">call_split</span>{{ r.branch }}</span>
                <span>{{ r.upd }}</span>
                <span>{{ r.perm }}</span>
              </span>
            </span>
            <button aria-label="Repository actions" data-tip="Actions" class="rbtn" @click.stop="st.repoMenu($event, r)">
              <span class="ms text-[20px]">more_horiz</span>
            </button>
          </div>
        </ScrollArea>
      </div>

      <div v-if="showDet && repo" class="flex min-h-0 min-w-0 flex-col">
        <ScrollArea content-class="flex flex-col gap-3.5 px-[18px] py-4">
          <div class="flex items-start gap-2.5">
            <div class="flex min-w-0 flex-1 flex-col gap-[3px]">
              <span class="break-all text-[1.1em] font-[680]"><span class="font-medium text-text3">{{ repo.owner }}/</span>{{ repo.name }}</span>
              <span class="text-[.84em] text-text2">{{ repo.desc }}</span>
            </div>
            <div class="flex gap-0.5">
              <button
                v-for="b in quick"
                :key="b.l"
                :aria-label="b.l"
                :data-tip="b.l"
                class="grid h-[34px] w-[34px] cursor-pointer place-items-center rounded-[10px] border-0 bg-fill hover:bg-hover"
                @click="b.run($event)"
              >
                <span class="ms text-[19px]">{{ b.i }}</span>
              </button>
            </div>
          </div>
          <div class="flex flex-wrap gap-x-3.5 gap-y-1.5 text-[.78em] text-text2">
            <span class="flex items-center gap-1"><span class="ms text-[15px]">{{ repo.vis === 'public' ? 'public' : 'lock' }}</span>{{ repo.vis === 'public' ? 'Public' : 'Private' }}</span>
            <span class="flex items-center gap-1"><span class="ms text-[15px]">call_split</span>{{ repo.branch }}</span>
            <span class="flex items-center gap-1" :style="{ color: REPO_STATUS[repo.status][1] }">
              <span class="ms text-[15px]" :style="{ animation: spin(repo) }">{{ REPO_STATUS[repo.status][0] }}</span>{{ REPO_STATUS[repo.status][2] }}
            </span>
            <span>{{ repo.lang }}</span>
            <span>Updated {{ repo.upd }}</span>
            <span :style="{ color: repo.perm === 'read' ? 'var(--warn)' : 'var(--text2)' }">{{ perm(repo) }}</span>
          </div>
          <div v-if="lv < 1" class="flex gap-2 rounded-r3 px-3 py-[9px] text-[.8em]" style="background: color-mix(in oklch, var(--warn) 14%, transparent)">
            <span class="ms text-[17px] text-warn">lock</span>You have read access. Write and admin actions are unavailable.
          </div>
          <SegPills v-model="g.pane" :options="panes" label="Repository panes" track-class="flex-none overflow-x-auto [scrollbar-width:none]" btn-class="flex-none px-[11px] text-[.78em]" />
          <button
            v-if="canBranch"
            class="flex h-8 cursor-pointer items-center gap-1.5 self-start rounded-2xl border-0 bg-accent px-3 text-[.82em] font-semibold text-on-accent"
            @click="st.live ? st.unsupported('Creating branches') : ui.toast('Branch feat/new-branch created from ' + repo.branch, 'call_split')"
          >
            <span class="ms text-[17px]">add</span>New branch
          </button>
          <div v-if="liveNote" class="py-3 text-center text-[.84em] text-text2">{{ liveNote }}</div>
          <div class="flex flex-col">
            <div
              v-for="(x, i) in detRows"
              :key="i"
              class="flex min-w-0 items-center gap-2.5 border-b border-sep px-0.5 py-[9px] text-[.86em]"
              :class="x.url ? 'cursor-pointer hover:bg-hover' : ''"
              @click="openRow(x)"
            >
              <span class="ms flex-none text-[18px]" :style="{ color: x.c }">{{ x.icon }}</span>
              <span class="flex min-w-0 flex-1 flex-col">
                <span class="truncate font-medium">{{ x.title }}</span>
                <span class="truncate text-[.86em] text-text3">{{ x.sub }}</span>
              </span>
              <span class="flex-none text-[.86em] text-text3">{{ x.right }}</span>
            </div>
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
  display: grid;
  place-items: center;
  cursor: pointer;
  flex: none;
}
.tbtn {
  width: 36px;
  height: 36px;
  border-radius: 10px;
  border: 0;
  background: transparent;
  color: var(--text2);
  display: grid;
  place-items: center;
  cursor: pointer;
}
.tbtn:hover {
  background: var(--hover);
}
.rbtn {
  width: 30px;
  height: 30px;
  flex: none;
  border-radius: 50%;
  border: 0;
  background: transparent;
  color: var(--text3);
  display: grid;
  place-items: center;
  cursor: pointer;
}
.rbtn:hover {
  background: var(--hover);
  color: var(--text);
}
</style>
