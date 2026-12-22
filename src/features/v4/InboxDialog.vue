<script setup lang="ts">
import { useBranches } from '@/features/integrations/branchStore'
import { refusal } from '@/services/approvals'
import { useAureon } from '@/stores/aureon'
/**
 * Approval inbox: every pending suggestion in one place — Bubbles writing fixes,
 * carry-over, Gmail agent suggestions and Aureon approvals. Nothing changes until
 * you approve. Bulk approve only covers low-risk typo fixes; Aureon approvals that
 * need re-auth ask for the password, which is held only while the field is open.
 */
import { computed, onMounted, type Directive } from 'vue'
import GlassDialog from '@/components/ui/GlassDialog.vue'
import BubblesMascot from '@/features/bubbles/BubblesMascot.vue'
import { useActions } from '@/features/actions'
import { acceptAllFixes, aiPending, analyze, applyChanges, dismissAi, undoAi } from '@/features/bubbles/suggestions'
import { pendingTasks } from '@/features/todo/rollover'
import { fmtDate, relDate } from '@/lib/date'
import { approvalsService } from '@/services/approvals'
import { useMail } from '@/stores/mail'
import { useUi } from '@/stores/ui'
import { useAuth } from '@/stores/auth'
import { useMockAdapters } from '@/api/client'
import { useWorkspace } from '@/stores/workspace'
import type { AureonApproval } from '@/types'
import { mailApprove, mailLater, mailReject } from './mail'
import { useV4, type InboxFilter } from './store'

const auth = useAuth()
/** the prototype hint about 4+ characters belongs to the mock adapter only */
const isMockPw = useMockAdapters()
const ui = useUi()
const ws = useWorkspace()
const mailStore = useMail()
const v4 = useV4()
const actions = useActions()

onMounted(() => v4.loadApprovals())

type Src = 'bubbles' | 'gmail' | 'aureon'
type Risk = 'Low risk' | 'Review' | 'Medium risk' | 'High risk'
interface Item {
  key: string
  src: Src
  srcL: string
  i: string
  act: string
  from: string
  to: string
  ref: string
  at: string
  risk: Risk
  low: boolean
  isLater?: boolean
  noReject?: boolean
  apL: string
  approve: () => void
  reject: () => void
  later: () => void
  /** Aureon approval needing the password */
  apr?: AureonApproval
}

const RC: Record<Risk, string> = { 'Low risk': 'var(--ok)', Review: 'var(--accent)', 'Medium risk': 'var(--warn)', 'High risk': 'var(--bad)' }
const SI: Record<Src, string> = { bubbles: 'cloud', gmail: 'mail', aureon: 'verified' }
const laterFn = (k: string) => () => (v4.later[k] = true)

function acceptFix(id: string) {
  acceptAllFixes(id)
}

function decideApproval(a: AureonApproval, password?: string) {
  v4.setApproval(a.id, 'approved')
  ui.toast('Approving · Aureon is running it…', 'verified')
  approvalsService.approve(a.id, { password }).then(
    (out) => {
      // only "executed" is done; a failure after approval is reported, never shown as approved
      if (out.status === 'executed') ui.toast(password ? 'Approved and done · password re-verified by Aureon, not stored' : 'Approved and done', 'verified')
      else if (out.status === 'pending') ui.toast('Approval recorded · ' + out.reason, 'verified')
      else ui.toast((out.status === 'failed' ? 'Approved, but it didn’t happen: ' : '') + out.reason, 'error')
      useBranches().settleApproval(a.id, out)
      void useAureon().loadApprovals().catch(() => {})
    },
    (e) => {
      v4.setApproval(a.id, 'pending')
      const msg = refusal(e, 'Aureon didn’t accept that approval · nothing was changed')
      if (password) v4.pw[a.id] = { v: '', err: msg }
      else ui.toast(msg, 'error')
    },
  )
}
function pwGo(a: AureonApproval) {
  const p = v4.pw[a.id]
  if (!p || p.v.length < 4) {
    v4.pw[a.id] = { v: p?.v || '', err: 'That password was not accepted.' }
    return
  }
  const pass = p.v
  delete v4.pw[a.id]
  decideApproval(a, pass)
}
function pwKey(e: KeyboardEvent, a: AureonApproval) {
  if (e.key !== 'Enter') return
  e.preventDefault()
  const p = v4.pw[a.id]
  if (p && p.v.length >= 4) pwGo(a)
}

const items = computed<Item[]>(() => {
  const its: Item[] = []
  ws.tasks
    .filter((t) => !t.done && aiPending(t))
    .forEach((t) => {
      const a = analyze(t, ws.tasks)
      const low = a.ch.length > 0 && !a.dups.length && !a.tags.length && !a.brk.length
      const to = a.ch.length ? applyChanges(t, a, Object.fromEntries(a.ch.map((c) => [c.id, true]))).title : ''
      const fix = a.ch.length > 0 && to !== t.title
      const dFix = a.ch.length > 0 && !fix
      its.push({
        key: 'b' + t.id, src: 'bubbles', srcL: 'Bubbles · writing', i: a.dups.length ? 'content_copy' : 'spellcheck',
        act: a.ch.length
          ? 'Fix ' + a.ch.length + ' spelling or grammar issue' + (a.ch.length > 1 ? 's' : '')
          : a.dups.length ? 'Possible duplicate task' : a.tags.length ? 'Add suggested tags' : 'Split into subtasks',
        from: fix ? t.title : '',
        to: fix
          ? to
          : dFix
            ? 'In the description of “' + t.title + '”: ' + a.ch.slice(0, 3).map((c) => c.from + ' → ' + c.to).join(', ')
            : a.dups.length ? 'Looks like “' + a.dups[0].title + '”' : a.tags.length ? a.tags.map((g) => '#' + g).join(' ') : t.title,
        ref: 'Task · ' + relDate(t.scheduled), at: 'Today', risk: low ? 'Low risk' : 'Review', low,
        apL: low ? 'Approve' : 'Review',
        approve: low
          ? () => {
              acceptFix(t.id)
              ui.toast('Fix applied · original kept', 'spellcheck', () => undoAi(t.id))
            }
          : () => actions.openAi(t.id),
        reject: () => {
          dismissAi(t.id)
          ui.toast('Kept your original', 'check')
        },
        later: laterFn('b' + t.id),
      })
    })
  const pend = pendingTasks(ws.tasks)
  if (pend.length)
    its.push({
      key: 'roll', src: 'bubbles', srcL: 'Bubbles · carry-over', i: 'calendar_clock',
      act: 'Carry over ' + pend.length + ' unfinished task' + (pend.length > 1 ? 's' : ''), from: '',
      to: pend.slice(0, 3).map((t) => t.title).join(' · ') + (pend.length > 3 ? ' …' : ''),
      ref: 'Still on their original dates until you decide', at: 'Today', risk: 'Review', low: false,
      apL: 'Review', approve: () => actions.openRollover(), reject: laterFn('roll'), later: laterFn('roll'), noReject: true,
    })
  const ACT: Record<string, string> = { task: 'new task', reminder: 'new reminder', update: 'update reminder' }
  mailStore.suggestions
    .filter((m) => m.status === 'pending' || m.status === 'later')
    .forEach((m) =>
      its.push({
        key: 'm' + m.id, src: 'gmail', srcL: 'Gmail agent · ' + m.acct, i: m.i, act: m.kind + ' · ' + ACT[m.act],
        from: m.act === 'update' && m.upd ? fmtDate(m.upd.from) : '',
        to: m.act === 'update' && m.upd ? fmtDate(m.upd.to) : m.title,
        ref: m.from + ' · “' + m.subj + '”', at: m.at, risk: 'Review', low: false, isLater: m.status === 'later',
        apL: m.act === 'update' ? 'Apply' : 'Approve', approve: () => mailApprove(m.id), reject: () => mailReject(m.id), later: () => mailLater(m.id),
      }),
    )
  v4.approvals
    .filter((a) => a.status === 'pending')
    .forEach((a) =>
      its.push({
        key: 'a' + a.id, src: 'aureon', srcL: 'Aureon approvals · ' + a.kind, i: a.kind.startsWith('github') ? 'merge' : 'key',
        act: a.summary, from: '', to: a.target,
        ref: a.reauth === 'password' ? 'Needs your password · checked by Aureon' : 'Uses this session’s recent re-auth',
        at: a.at, risk: a.risk === 'high' ? 'High risk' : 'Medium risk', low: false, apL: 'Approve', apr: a,
        approve: () => {
          if (a.reauth === 'password') {
            v4.pw[a.id] = { v: '', err: '' }
            return
          }
          decideApproval(a)
        },
        reject: () => {
          v4.setApproval(a.id, 'denied')
          ui.toast('Denied · nothing was changed', 'block')
          approvalsService.deny(a.id).catch((e) => {
            v4.setApproval(a.id, 'pending')
            ui.toast(refusal(e, 'Aureon didn’t record the denial'), 'error')
          })
        },
        later: laterFn('a' + a.id),
      }),
    )
  its.forEach((x) => {
    if (v4.later[x.key]) x.isLater = true
  })
  return its
})

const counts = computed(() => {
  const c: Record<InboxFilter, number> = { all: items.value.length, bubbles: 0, gmail: 0, aureon: 0 }
  items.value.forEach((x) => c[x.src]++)
  return c
})
const chips: [InboxFilter, string][] = [
  ['all', 'All'],
  ['bubbles', 'Bubbles'],
  ['gmail', 'Gmail'],
  ['aureon', 'Aureon'],
]
const visible = computed(() =>
  items.value
    .filter((x) => v4.inboxFilter === 'all' || x.src === v4.inboxFilter)
    .sort((a, b) => (a.isLater ? 1 : 0) - (b.isLater ? 1 : 0)),
)
const lows = computed(() => items.value.filter((x) => x.low && !x.isLater))
const waiting = computed(() => items.value.filter((x) => !x.isLater).length + ' waiting')

function bulkGo() {
  const l = lows.value
  l.forEach((x) => acceptFix(x.key.slice(1)))
  v4.bulk = false
  ui.toast(l.length + ' fixes applied · originals kept', 'spellcheck')
}

const pwOf = (x: Item) => (x.apr ? v4.pw[x.apr.id] : undefined)
function setPw(id: string, e: Event) {
  v4.pw[id] = { v: (e.target as HTMLInputElement).value, err: '' }
}
function pwCancel(id: string) {
  delete v4.pw[id]
}
const vFocus: Directive<HTMLElement> = { mounted: (el) => void setTimeout(() => el.focus(), 80) }
</script>

<template>
  <GlassDialog name="inbox" label="Approval inbox" size="M" max-width="640px" tall body-class="flex flex-col gap-2.5 px-4 pb-[18px] pt-3">
    <template #header="{ close }">
      <div class="flex flex-none items-center gap-2.5 pb-2.5 pl-4 pr-3 pt-3.5">
        <BubblesMascot :size="34" :state="items.length ? 'suggestion' : 'happy'" still />
        <div class="flex min-w-0 flex-1 flex-col">
          <span class="text-[1.05em] font-[680]">Approval inbox</span>
          <span class="text-[.74em] text-text2">{{ waiting }} · nothing changes until you approve</span>
        </div>
        <button aria-label="Close" data-tip="Close" class="ib-close" @click="close"><span class="ms text-[20px]">close</span></button>
      </div>
      <div class="flex flex-none gap-1.5 overflow-x-auto px-4 pb-2.5 [scrollbar-width:none]">
        <button
          v-for="[k, l] in chips"
          :key="k"
          class="h-[30px] flex-none cursor-pointer whitespace-nowrap rounded-[15px] border-0 px-3 text-[.8em] font-semibold"
          :style="{ background: v4.inboxFilter === k ? 'var(--accent)' : 'var(--fill)', color: v4.inboxFilter === k ? 'var(--on-accent)' : 'var(--text)' }"
          @click="v4.inboxFilter = k"
        >
          {{ l }} · {{ counts[k] }}
        </button>
      </div>
      <div v-if="lows.length > 1" class="mx-4 mb-2.5 flex flex-none flex-col gap-2 rounded-r2 bg-fill px-3 py-2.5">
        <div class="flex items-center gap-2">
          <span class="ms text-[19px] text-ok">done_all</span>
          <span class="flex-1 text-[.86em] font-semibold">Approve {{ lows.length }} low-risk fixes</span>
          <button class="h-[30px] cursor-pointer rounded-[15px] border-0 bg-glass-strong px-3 text-[.8em] font-semibold text-text" :aria-expanded="v4.bulk" @click="v4.bulk = !v4.bulk">Preview</button>
        </div>
        <div v-if="v4.bulk" class="flex flex-col gap-1 text-[.82em]">
          <div v-for="b in lows" :key="b.key" class="flex flex-wrap items-center gap-1.5">
            <span class="text-text2 line-through">{{ b.from }}</span><span class="ms text-[14px]">arrow_forward</span><span>{{ b.to }}</span>
          </div>
          <button class="h-[34px] cursor-pointer self-end rounded-[17px] border-0 bg-accent px-4 text-[.84em] font-[650] text-on-accent" @click="bulkGo">Approve all</button>
        </div>
      </div>
      <div class="h-px flex-none bg-sep" />
    </template>

    <div v-for="x in visible" :key="x.key" class="flex flex-col gap-2 rounded-r2 border border-line bg-glass px-3.5 py-3 shadow-hl">
      <div class="flex items-center gap-2">
        <span class="ms text-[17px] text-text2">{{ SI[x.src] }}</span>
        <span class="min-w-0 flex-1 truncate text-[.74em] text-text2">{{ x.srcL }} · {{ x.at }}</span>
        <span v-if="x.isLater" class="grid h-5 place-items-center rounded-[10px] bg-fill px-2 text-[.7em] font-[650]">Later</span>
        <span class="grid h-5 place-items-center whitespace-nowrap rounded-[10px] border px-2 text-[.7em] font-[650]" :style="{ borderColor: RC[x.risk] }">{{ x.risk }}</span>
      </div>
      <div class="flex items-start gap-2.5">
        <span class="ms mt-px text-[20px] text-accent">{{ x.i }}</span>
        <div class="flex min-w-0 flex-1 flex-col gap-[3px]">
          <span class="text-[.92em] font-[620] [text-wrap:pretty]">{{ x.act }}</span>
          <span class="flex flex-wrap items-center gap-1.5 text-[.84em]">
            <template v-if="x.from"><span class="text-text2 line-through">{{ x.from }}</span><span class="ms text-[14px]">arrow_forward</span></template>
            <span>{{ x.to }}</span>
          </span>
          <span class="text-[.74em] text-text2">{{ x.ref }}</span>
        </div>
      </div>
      <div v-if="x.apr && pwOf(x)" class="flex flex-col gap-1.5 rounded-r3 bg-fill p-2.5">
        <span class="text-[.8em] font-semibold">Confirm it’s you</span>
        <!-- its own login form, so a password manager fills here and nowhere else -->
        <form class="flex gap-2" autocomplete="on" @submit.prevent="pwGo(x.apr)">
          <input type="email" name="username" autocomplete="username" :value="auth.user.email" readonly tabindex="-1" aria-hidden="true" class="sr-only" />
          <input
            v-focus
            name="password"
            type="password"
            :value="pwOf(x)!.v"
            aria-label="Your password"
            :placeholder="isMockPw ? 'Your password (4+ characters here)' : 'Your password'"
            autocomplete="current-password"
            class="h-9 min-w-0 flex-1 rounded-r3 border border-sep bg-glass-strong px-3"
            @input="setPw(x.apr.id, $event)"
            @keydown="pwKey($event, x.apr)"
          />
          <button type="button" class="h-9 cursor-pointer rounded-[18px] border-0 bg-transparent px-3 text-text2" @click="pwCancel(x.apr.id)">Cancel</button>
          <button type="submit" class="h-9 cursor-pointer rounded-[18px] border-0 bg-accent px-3.5 font-[650] text-on-accent">Approve</button>
        </form>
        <span v-if="pwOf(x)!.err" role="alert" class="text-[.78em] text-bad">{{ pwOf(x)!.err }}</span>
      </div>
      <div v-else class="flex flex-wrap gap-1.5">
        <button class="h-8 cursor-pointer rounded-2xl border-0 bg-accent px-3.5 text-[.82em] font-[650] text-on-accent" @click="x.approve()">{{ x.apL }}</button>
        <button class="h-8 cursor-pointer rounded-2xl border-0 bg-fill px-3 text-[.82em] font-semibold text-text" @click="x.later()">Later</button>
        <button v-if="!x.noReject" class="h-8 cursor-pointer rounded-2xl border-0 bg-transparent px-3 text-[.82em] font-semibold text-bad" @click="x.reject()">Reject</button>
      </div>
    </div>
    <div v-if="!visible.length" class="flex flex-col items-center gap-1.5 px-4 py-10 text-center text-[.88em] text-text2">
      <span class="ms text-[32px]">inbox</span>Nothing waiting here.
    </div>
  </GlassDialog>
</template>

<style scoped>
.ib-close {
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
.ib-close:hover {
  background: var(--hover);
}
</style>
