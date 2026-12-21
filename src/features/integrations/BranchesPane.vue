<script setup lang="ts">
/**
 * Branches of a repository: how many, the tree (default) or a list, and one branch's details
 * with its actions. Delete goes through Aureon's approval gate (it waits in the inbox); creating
 * branches appears only when Aureon's API offers it.
 */
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import SegPills from './SegPills.vue'
import BranchTree from './BranchTree.vue'
import BranchCard from './BranchCard.vue'
import { useBranches, TREE_MAX } from './branchStore'
import { githubService } from '@/services/github'
import { PERM_RANK } from '@/data/seed'
import type { Repo } from '@/types'

const props = defineProps<{ repo: Repo }>()
const B = useBranches()

const view = ref<'tree' | 'list'>('tree')
const q = ref('')
const sel = ref<string | null>(null)
/** the branch whose delete button was pressed in the list */
const asking = ref<string | null>(null)
/** select mode (list): several branches sent for deletion together */
const picking = ref(false)
const chosen = ref<string[]>([])
const confirmMany = ref(false)

watch(
  () => props.repo.id,
  () => {
    sel.value = null
    asking.value = null
    q.value = ''
    stopPicking()
    void B.load(props.repo)
  },
  { immediate: true },
)
onBeforeUnmount(() => B.cancel())

const st = computed(() => B.byRepo[props.repo.id])
const list = computed(() => st.value?.list ?? [])
const nodes = computed(() => st.value?.nodes ?? [])
const node = (n: string) => nodes.value.find((x) => x.name === n)
const pend = computed(() => B.pending[props.repo.id] ?? {})
const canWrite = computed(() => PERM_RANK[props.repo.perm] >= 1 && !props.repo.archived)
const protectedN = computed(() => list.value.filter((b) => b.protected).length)
const summary = computed(() => {
  const n = list.value.length
  return `${n} branch${n === 1 ? '' : 'es'} · default ${props.repo.branch}${protectedN.value ? ` · ${protectedN.value} protected` : ''}`
})
const rows = computed(() => {
  const s = q.value.trim().toLowerCase()
  const def = props.repo.branch
  return list.value
    .filter((b) => !s || b.name.toLowerCase().includes(s))
    .sort((a, b) => (a.name === def ? -1 : b.name === def ? 1 : a.name.localeCompare(b.name)))
})
function rel(name: string) {
  const n = node(name)
  if (!n) return ''
  if (n.isDefault) return 'Default branch'
  const a = n.ahead == null ? '' : `${n.ahead}${n.aheadMore ? '+' : ''} ahead`
  if (n.parent && n.parent !== props.repo.branch) return `From ${n.parent}${a ? ' · ' + a : ''}`
  const b = n.behind != null ? `${n.behind} behind` : ''
  return [a, b].filter(Boolean).join(' · ') || `From ${props.repo.branch}`
}
const picked = computed(() => (sel.value ? list.value.find((b) => b.name === sel.value) ?? null : null))
/** why a branch can't be deleted ('' when it can) */
function whyOf(b: { name: string; protected: boolean }) {
  if (b.name === props.repo.branch) return 'The default branch can’t be deleted'
  if (b.protected) return 'Protected: remove its protection on GitHub first'
  if (!canWrite.value) return 'You have read access'
  return ''
}
/** the list's delete button: open that branch with its delete confirmation */
function ask(name: string) {
  sel.value = name
  asking.value = name
}
const selectable = computed(() => rows.value.filter((b) => !whyOf(b) && !pend.value[b.name]).map((b) => b.name))
const allChosen = computed(() => selectable.value.length > 0 && selectable.value.every((n) => chosen.value.includes(n)))
function startPicking(first?: string) {
  view.value = 'list'
  sel.value = null
  picking.value = true
  confirmMany.value = false
  chosen.value = first ? [first] : []
}
function stopPicking() {
  picking.value = false
  chosen.value = []
  confirmMany.value = false
}
function togglePick(name: string) {
  if (!selectable.value.includes(name)) return
  chosen.value = chosen.value.includes(name) ? chosen.value.filter((x) => x !== name) : [...chosen.value, name]
  confirmMany.value = false
}
function pickAll() {
  chosen.value = allChosen.value ? [] : [...selectable.value]
  confirmMany.value = false
}
async function sendMany() {
  const names = chosen.value.slice()
  const { failed } = await B.requestDeleteMany(props.repo, names)
  // the refused ones stay chosen, so they can be retried; the rest are now waiting
  if (failed.length) {
    chosen.value = failed.map((f) => f.name)
    confirmMany.value = false
  } else stopPicking()
}
function choose(name: string) {
  sel.value = sel.value === name ? null : name
  asking.value = null
}
</script>

<template>
  <div class="flex flex-col gap-3" data-sheet-nodrag>
    <div class="flex flex-wrap items-center gap-2">
      <span class="flex min-w-0 flex-1 items-center gap-1.5 text-[.84em] text-text2">
        <span class="ms text-[17px] text-accent">account_tree</span>
        <span class="min-w-0" aria-live="polite">{{ st?.loading && !list.length ? 'Reading branches…' : summary }}</span>
      </span>
      <SegPills v-model="view" :options="[{ k: 'tree', l: 'Tree' }, { k: 'list', l: 'List' }]" label="Branches view" track-class="flex-none" btn-class="flex-none px-3 text-[.78em]" />
      <button v-if="canWrite && !picking" class="br-icon" aria-label="Select branches" data-tip="Select branches" :disabled="!list.length" @click="startPicking()">
        <span class="ms text-[19px]">checklist</span>
      </button>
      <button class="br-icon" aria-label="Refresh branches" data-tip="Refresh" :disabled="st?.loading" @click="B.load(repo, true)">
        <span class="ms text-[19px]" :class="{ 'br-spin': st?.loading }">refresh</span>
      </button>
    </div>

    <p v-if="canWrite && !githubService.canCreateBranch" class="m-0 flex items-start gap-1.5 text-[.76em] leading-snug text-text3">
      <span class="ms text-[15px]">info</span>Creating branches needs an Aureon update (it has no create-branch endpoint yet). Deleting works and asks for approval.
    </p>
    <div v-if="st?.error" role="alert" class="rounded-r3 px-3 py-2 text-[.84em] text-bad" style="background: color-mix(in srgb, var(--bad) 10%, transparent)">{{ st.error }}</div>

    <!-- tree -->
    <template v-if="view === 'tree'">
      <div v-if="st?.loading && !nodes.length" class="flex flex-col items-center gap-2 py-12 text-[.84em] text-text3">
        <span class="ms br-spin text-[24px]">progress_activity</span>
        Growing the tree · {{ st.read }} of {{ Math.min(list.length || 1, TREE_MAX) }} branches read
      </div>
      <BranchTree v-else-if="nodes.length" :nodes="nodes" :selected="sel" :pending="pend" @select="choose" />
      <p v-if="list.length > TREE_MAX" class="m-0 text-center text-[.76em] text-text3">The tree shows {{ TREE_MAX }} of {{ list.length }} branches · every branch is in the list</p>
    </template>

    <!-- list -->
    <template v-else>
      <div v-if="picking" class="flex items-center gap-2">
        <button class="br-pill" @click="stopPicking()">Cancel</button>
        <span class="flex-1 text-center text-[.86em] font-[650]" aria-live="polite">{{ chosen.length ? `${chosen.length} selected` : 'Select branches to delete' }}</span>
        <button class="br-pill" :disabled="!selectable.length" @click="pickAll()">{{ allChosen ? 'Deselect all' : 'Select all' }}</button>
      </div>
      <label class="flex h-9 items-center gap-2 rounded-xl bg-fill px-2.5">
        <span class="ms text-[19px] text-text3">search</span>
        <input v-model="q" type="search" autocomplete="off" data-1p-ignore data-lpignore="true" data-form-type="other" aria-label="Find a branch" placeholder="Find a branch" class="min-w-0 flex-1 border-0 bg-transparent text-[.9em]" />
      </label>
      <ul class="m-0 flex list-none flex-col p-0">
        <li v-for="b in rows" :key="b.name" class="br-li" :class="{ on: picking ? chosen.includes(b.name) : sel === b.name, off: picking && !selectable.includes(b.name) }">
          <button
            v-if="picking"
            class="br-row"
            role="checkbox"
            :aria-checked="chosen.includes(b.name)"
            :aria-disabled="!selectable.includes(b.name)"
            :data-tip="whyOf(b) || (pend[b.name] ? 'Already waiting for approval' : undefined)"
            @click="togglePick(b.name)"
          >
            <span class="br-check" :class="{ on: chosen.includes(b.name) }" aria-hidden="true"><span class="ms">check</span></span>
            <span class="flex min-w-0 flex-1 flex-col">
              <span class="flex min-w-0 items-center gap-1.5">
                <span class="truncate font-[550]">{{ b.name }}</span>
                <span v-if="b.protected" class="ms flex-none text-[14px] text-text3" aria-label="Protected">lock</span>
                <span v-if="pend[b.name]" class="br-chip warn">Waiting for approval</span>
              </span>
              <span class="truncate text-[.78em] text-text3">{{ whyOf(b) || rel(b.name) }}</span>
            </span>
          </button>
          <button v-else class="br-row" :aria-pressed="sel === b.name" @click="choose(b.name)">
            <span class="ms text-[18px]" :class="b.name === repo.branch ? 'text-accent' : 'text-text3'">{{ b.name === repo.branch ? 'star' : 'call_split' }}</span>
            <span class="flex min-w-0 flex-1 flex-col">
              <span class="flex min-w-0 items-center gap-1.5">
                <span class="truncate font-[550]">{{ b.name }}</span>
                <span v-if="b.protected" class="ms flex-none text-[14px] text-text3" aria-label="Protected">lock</span>
                <span v-if="pend[b.name]" class="br-chip warn">Waiting for approval</span>
              </span>
              <span class="truncate text-[.78em] text-text3">{{ rel(b.name) || (st?.loading ? '…' : '') }}</span>
            </span>
            <code class="flex-none font-mono text-[.74em] text-text3">{{ b.sha ? b.sha.slice(0, 7) : '' }}</code>
          </button>
          <button
            v-if="!picking && !whyOf(b) && !pend[b.name]"
            class="br-icon br-del"
            :aria-label="'Delete ' + b.name"
            data-tip="Delete"
            @click="ask(b.name)"
          >
            <span class="ms text-[19px]">delete</span>
          </button>
          <Transition name="br-card">
            <BranchCard v-if="!picking && sel === b.name" :repo="repo" :branch="b" :rel="rel(b.name)" :why="whyOf(b)" :pending="!!pend[b.name]" :ask="asking === b.name" class="br-inline" @close="sel = null" />
          </Transition>
        </li>
        <li v-if="!rows.length && !st?.loading" class="py-8 text-center text-[.86em] text-text3">No branches match</li>
      </ul>
      <Transition name="br-card">
        <div v-if="picking && chosen.length" class="br-bulk glass-strong" role="toolbar" aria-label="Selected branches">
          <template v-if="B.bulk">
            <span class="ms br-spin text-[18px] text-text2">progress_activity</span>
            <span class="flex-1 text-[.86em]">Sending {{ B.bulk.done }} of {{ B.bulk.total }} for approval…</span>
          </template>
          <template v-else-if="confirmMany">
            <span class="flex-1 text-[.84em] leading-snug">Delete {{ chosen.length }} branch{{ chosen.length === 1 ? '' : 'es' }}? Each waits for your approval in the inbox.</span>
            <button class="br-pill" @click="confirmMany = false">Back</button>
            <button class="br-pill danger" @click="sendMany()">Send {{ chosen.length }} for approval</button>
          </template>
          <template v-else>
            <span class="flex-1 truncate text-[.84em] text-text2">{{ chosen.join(', ') }}</span>
            <button class="br-pill danger" @click="confirmMany = true"><span class="ms text-[17px]">delete</span>Delete {{ chosen.length }}</button>
          </template>
        </div>
      </Transition>
    </template>

    <!-- the chosen branch (tree view; the list shows it under its row) -->
    <Transition name="br-card">
      <BranchCard v-if="picked && view === 'tree'" :key="picked.name" :repo="repo" :branch="picked" :rel="rel(picked.name)" :why="whyOf(picked)" :pending="!!pend[picked.name]" @close="sel = null" />
    </Transition>
  </div>
</template>

<style scoped>
.br-pill {
  display: inline-flex;
  height: 32px;
  flex: none;
  align-items: center;
  gap: 4px;
  padding: 0 12px;
  border: 0;
  border-radius: 16px;
  background: var(--fill);
  color: var(--text);
  font-size: 0.82em;
  font-weight: 600;
  cursor: pointer;
}
.br-pill.danger {
  background: var(--bad);
  color: #fff;
}
.br-pill:disabled {
  opacity: 0.45;
  cursor: default;
}
.br-li.off {
  opacity: 0.5;
}
.br-li.off .br-row {
  cursor: default;
}
.br-check {
  display: grid;
  width: 22px;
  height: 22px;
  flex: none;
  place-items: center;
  margin: 0 2px;
  border: 2px solid var(--text3);
  border-radius: 50%;
  color: transparent;
  transition:
    background 0.15s,
    border-color 0.15s,
    transform 0.2s cubic-bezier(0.2, 0.9, 0.25, 1.3);
}
.br-check .ms {
  font-size: 15px;
  font-weight: 700;
}
.br-check.on {
  border-color: var(--accent);
  background: var(--accent);
  color: var(--on-accent, #fff);
  transform: scale(1.06);
}
.br-bulk {
  /* same material as the todo list's bar: an opaque base under the glass keeps it readable */
  backdrop-filter: var(--glass-filter) !important;
  -webkit-backdrop-filter: var(--glass-filter) !important;
  background: var(--spec), linear-gradient(var(--glass-strong), var(--glass-strong)), var(--bg) !important;
  position: sticky;
  bottom: 8px;
  z-index: 2;
  display: flex;
  min-height: 52px;
  align-items: center;
  gap: 8px;
  padding: 8px 8px 8px 14px;
  border-radius: 26px;
  box-shadow: var(--edge), var(--shadow);
}
@media (prefers-reduced-motion: reduce) {
  .br-check {
    transition: none;
  }
}
.br-li {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  border-bottom: 1px solid var(--sep);
}
.br-li.on {
  background: var(--accent-soft);
}
.br-li > .br-row {
  flex: 1;
  min-width: 0;
  width: auto;
  border-bottom: 0;
}
.br-del {
  margin-right: 4px;
  color: var(--bad);
  opacity: 0.75;
}
.br-del:hover {
  opacity: 1;
}
.br-inline {
  width: calc(100% - 16px);
  margin: 0 8px 10px;
}
.br-icon {
  display: grid;
  width: 34px;
  height: 34px;
  flex: none;
  place-items: center;
  border: 0;
  border-radius: 10px;
  background: transparent;
  color: var(--text2);
  cursor: pointer;
}
.br-icon:hover {
  background: var(--hover);
}
.br-spin {
  animation: spin 1s linear infinite;
}
.br-row {
  display: flex;
  width: 100%;
  min-height: 50px;
  align-items: center;
  gap: 10px;
  padding: 6px 8px;
  border: 0;
  border-bottom: 1px solid var(--sep);
  background: transparent;
  color: inherit;
  text-align: left;
  font-size: 0.9em;
  cursor: pointer;
}
@media (hover: hover) {
  .br-li:not(.on) .br-row:hover {
    background: var(--hover);
  }
}
.br-chip {
  flex: none;
  padding: 1px 7px;
  border-radius: 9px;
  font-size: 0.72em;
  font-weight: 650;
}
.br-chip.warn {
  background: color-mix(in srgb, var(--warn) 16%, transparent);
  color: var(--warn);
}
.br-card-enter-active {
  transition:
    opacity 0.18s,
    transform 0.26s cubic-bezier(0.2, 0.9, 0.25, 1.15);
}
.br-card-leave-active {
  transition: opacity 0.12s;
}
.br-card-enter-from {
  opacity: 0;
  transform: translateY(8px);
}
.br-card-leave-to {
  opacity: 0;
}
@media (prefers-reduced-motion: reduce) {
  .br-card-enter-active {
    transition: opacity 0.12s;
  }
  .br-card-enter-from {
    transform: none;
  }
}
</style>
