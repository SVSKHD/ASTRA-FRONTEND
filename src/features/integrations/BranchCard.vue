<script setup lang="ts">
/** One branch's details and actions (copy, open, delete through Aureon's approval). */
import { onMounted, ref, watch } from 'vue'
import { computed } from 'vue'
import { useBranches, type PendingDelete } from './branchStore'
import ApproveForm from './ApproveForm.vue'
import { useActions } from '@/features/actions'
import { copyText } from '@/lib/clipboard'
import { useUi } from '@/stores/ui'
import type { Repo } from '@/types'

const props = defineProps<{
  repo: Repo
  branch: { name: string; sha: string | null; protected: boolean }
  /** "3 ahead · 2 behind", "From develop"… */
  rel: string
  /** why it can't be deleted ('' when it can) */
  why: string
  /** its delete request, if any (open, or finished without deleting) */
  req?: PendingDelete
  /** open straight on the delete confirmation (the list's delete button) */
  ask?: boolean
}>()
const emit = defineEmits<{ close: [] }>()
const ui = useUi()
const act = useActions()
const B = useBranches()
const waiting = computed(() => !!props.req && (props.req.state ?? 'waiting') === 'waiting')
const stuck = computed(() => !!props.req && !waiting.value)
const confirm = ref(!!props.ask && !props.why && !waiting.value)
watch(
  () => [props.branch.name, props.ask],
  () => (confirm.value = !!props.ask && !props.why && !waiting.value),
)
const STUCK: Record<string, string> = { failed: 'Not deleted', invalidated: 'Not deleted · the branch changed', denied: 'Delete denied', expired: 'Request expired' }

// opened below the fold (a long list, or under the tree): bring it into view
const root = ref<HTMLElement | null>(null)
onMounted(() =>
  setTimeout(() => {
    const reduce = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    root.value?.scrollIntoView?.({ block: 'nearest', behavior: reduce ? 'auto' : 'smooth' })
  }, 60),
)

function openOnGithub() {
  if (props.repo.url) window.open(`${props.repo.url}/tree/${encodeURIComponent(props.branch.name).replace(/%2F/g, '/')}`, '_blank', 'noopener')
}
async function del() {
  confirm.value = false
  await B.requestDelete(props.repo, props.branch.name)
}
</script>

<template>
  <section ref="root" class="br-card" :aria-label="'Branch ' + branch.name">
    <div class="flex items-start gap-2">
      <span class="ms mt-px text-[20px] text-accent">{{ branch.name === repo.branch ? 'star' : 'call_split' }}</span>
      <div class="flex min-w-0 flex-1 flex-col gap-0.5">
        <span class="break-all font-[650]">{{ branch.name }}</span>
        <span class="text-[.78em] text-text3">
          {{ rel }}<template v-if="branch.sha"> · <code class="font-mono">{{ branch.sha.slice(0, 7) }}</code></template><template v-if="branch.protected"> · protected</template>
        </span>
      </div>
      <button class="br-icon" aria-label="Close branch details" @click="emit('close')"><span class="ms text-[18px]">close</span></button>
    </div>
    <div v-if="waiting" class="flex flex-col gap-2 rounded-r3 px-3 py-2.5 text-[.82em]" style="background: color-mix(in srgb, var(--warn) 13%, transparent)">
      <span class="flex items-start gap-2">
        <span class="ms text-[17px] text-warn">hourglass_top</span>
        <span class="flex-1">Waiting for your approval. Approve here to delete it now; nothing happens until you do.</span>
      </span>
      <ApproveForm label="Approve & delete" :busy="B.approving === branch.name" :run="(p) => B.approveDelete(repo, branch.name, p)" />
      <div class="flex flex-wrap justify-end gap-2">
        <button class="br-btn" @click="B.withdraw(repo, branch.name)">Withdraw request</button>
        <button class="br-btn" @click="act.openInbox()">Open approvals</button>
      </div>
    </div>
    <div v-else-if="stuck" role="alert" class="flex flex-col gap-2 rounded-r3 px-3 py-2.5 text-[.82em]" style="background: color-mix(in srgb, var(--bad) 11%, transparent)">
      <span class="flex items-start gap-2">
        <span class="ms text-[17px] text-bad">error</span>
        <span class="flex-1"><b>{{ STUCK[req!.state!] }}.</b> {{ req!.reason }}</span>
      </span>
      <div class="flex flex-wrap justify-end gap-2">
        <button class="br-btn" @click="B.withdraw(repo, branch.name)">Dismiss</button>
        <button v-if="!why" class="br-btn danger" :disabled="B.deleting === branch.name" @click="del">{{ B.deleting === branch.name ? 'Sending…' : 'Ask again' }}</button>
      </div>
    </div>
    <div v-else-if="confirm" class="flex flex-col gap-2 rounded-r3 px-3 py-2.5 text-[.84em]" style="background: color-mix(in srgb, var(--bad) 10%, transparent)">
      <span>Delete <b class="break-all">{{ branch.name }}</b>? Aureon asks you to approve it first (here or in the inbox); commits only on this branch are lost after that.</span>
      <div class="flex justify-end gap-2">
        <button class="br-btn" @click="confirm = false">Cancel</button>
        <button class="br-btn danger" :disabled="B.deleting === branch.name" @click="del">{{ B.deleting === branch.name ? 'Sending…' : 'Send for approval' }}</button>
      </div>
    </div>
    <div v-else class="flex flex-wrap gap-2">
      <button class="br-btn" @click="copyText(branch.name), ui.toast('Copied ' + branch.name, 'content_copy')"><span class="ms text-[16px]">content_copy</span>Copy name</button>
      <button v-if="repo.url" class="br-btn" @click="openOnGithub"><span class="ms text-[16px]">open_in_new</span>Open on GitHub</button>
      <button class="br-btn danger" :disabled="!!why" :data-tip="why || undefined" :aria-describedby="why ? 'br-why' : undefined" @click="confirm = true">
        <span class="ms text-[16px]">delete</span>Delete
      </button>
      <span v-if="why" id="br-why" class="w-full text-[.76em] text-text3">{{ why }}</span>
    </div>
  </section>
</template>

<style scoped>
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
.br-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px;
  border: 1px solid var(--sep);
  border-radius: var(--r2);
  background: var(--fill);
}
.br-btn {
  display: inline-flex;
  height: 34px;
  align-items: center;
  gap: 5px;
  padding: 0 12px;
  border: 0;
  border-radius: 17px;
  background: var(--glass-strong, var(--fill));
  color: var(--text);
  font-size: 0.84em;
  font-weight: 600;
  cursor: pointer;
}
.br-btn.danger {
  color: var(--bad);
}
.br-btn:disabled {
  opacity: 0.45;
  cursor: default;
}
</style>
