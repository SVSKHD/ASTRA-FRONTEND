<script setup lang="ts">
/**
 * Gmail Intelligence: Bubbles reads (fictional) mail and proposes tasks, reminders
 * and deadline changes. Nothing changes until you approve. Email text is shown as
 * plain text (never HTML) and nothing inside it is run.
 */
import { computed } from 'vue'
import GlassDialog from '@/components/ui/GlassDialog.vue'
import { useActions } from '@/features/actions'
import { ago, fmtDate, fmtTime, relDate, TODAY } from '@/lib/date'
import { uid } from '@/lib/util'
import { useMail } from '@/stores/mail'
import { useUi } from '@/stores/ui'
import { useWorkspace } from '@/stores/workspace'
import type { MailSuggestion } from '@/types'
import SegTabs from './SegTabs.vue'
import {
  mailApprove, mailEditSave, mailEditStart, mailLink, mailMenu, mailNote, mailReject, mailSet, mailSync, mailUpdate,
} from './mail'

const ui = useUi()
const ws = useWorkspace()
const m = useMail()
const actions = useActions()
const mail = m.mail

const tab = computed({ get: () => (['sug', 'acct', 'filt'].includes(mail.tab) ? mail.tab : 'sug'), set: (v: string) => mailSet({ tab: v }) })
const tabs = computed(() => [
  { k: 'sug', l: m.pendingCount ? 'Suggestions · ' + m.pendingCount : 'Suggestions' },
  { k: 'acct', l: 'Accounts' },
  { k: 'filt', l: 'Filters' },
])
const hasA = computed(() => mail.accts.length > 0)
const lastL = computed(() => {
  void ui.now
  return !hasA.value ? 'No account connected' : mail.paused ? 'Sync paused' : mail.syncing ? 'Checking Gmail…' : 'Checked ' + ago(mail.last)
})

const acctStL = computed(() => {
  void ui.now
  return mail.paused ? 'Sync paused' : mail.syncing ? 'Checking now…' : 'Checked ' + ago(mail.last)
})

const ACT_L: Record<string, string> = { task: 'New task', reminder: 'New reminder', update: 'Update existing reminder' }
const ORDER: Record<string, number> = { pending: 0, later: 1 }
const openTasks = computed(() => ws.tasks.filter((t) => !t.done && t.scheduled >= TODAY).slice(0, 6))

const sug = computed(() =>
  m.suggestions
    .slice()
    .sort((a, b) => (ORDER[a.status] ?? 2) - (ORDER[b.status] ?? 2))
    .map((x) => {
      const live = x.status === 'pending' || x.status === 'later'
      const editing = !!m.editing && m.editing.id === x.id && live
      const ST = (
        {
          approved: ['check_circle', 'var(--ok)', (x.res as string) || 'Approved'],
          rejected: ['block', 'var(--text3)', 'Rejected · Bubbles won’t suggest this thread again'],
          ignored: ['visibility_off', 'var(--text3)', 'Ignored · this thread won’t be analysed'],
          linked: ['link', 'var(--ok)', x.res as string],
          merged: ['merge', 'var(--ok)', x.res as string],
        } as Record<string, [string, string, string]>
      )[x.status]
      const linking = x.linking as 'link' | 'merge' | null | undefined
      return {
        x,
        live,
        editing,
        acting: !editing && live && !linking,
        linking: !!linking && live,
        linkMode: linking || 'link',
        linkL: linking === 'merge' ? 'Merge the email details into which task?' : 'Link this thread to which task?',
        actL: ACT_L[x.act],
        when: relDate(x.date) + (x.time ? ', ' + fmtTime(x.time) : ''),
        tagsL: x.tags.map((g) => '#' + g).join(' '),
        updFrom: x.upd ? fmtDate(x.upd.from) : '',
        updTo: x.upd ? fmtDate(x.upd.to) : '',
        st: ST,
        op: ST && !['approved', 'linked', 'merged'].includes(x.status) ? 0.62 : 1,
        canNote: !!x.note && !x.noted,
      }
    }),
)

function pause() {
  const was = mail.paused
  mailSet({ paused: !was })
  ui.toast(was ? 'Sync resumed' : 'Sync paused · nothing new will be analysed', 'pause_circle')
}
function disconnect(id: string) {
  mailSet({ discon: null, accts: mail.accts.filter((y) => y.id !== id) })
  ui.toast('Disconnected · Aureon deletes its copy of the token', 'link_off')
}
function addAccount() {
  mailSet({ adding: false, accts: [...mail.accts, { id: uid('ga'), email: 'ravi.personal@gmail.com', paused: false }] })
  ui.toast('Gmail connected · read-only', 'mark_email_read')
}
const perms = [
  { key: 'r', i: 'check_circle', c: 'var(--ok)', l: 'Read messages, threads and labels', sub: 'gmail.readonly' },
  { key: 's', i: 'block', c: 'var(--text3)', l: 'Send, delete or change mail', sub: 'Never requested' },
]
type ListKey = 'snd' | 'lbl' | 'kw' | 'ex'
const groups: { key: ListKey; l: string }[] = [
  { key: 'snd', l: 'Watch senders and domains' },
  { key: 'lbl', l: 'Gmail labels' },
  { key: 'kw', l: 'Keywords' },
  { key: 'ex', l: 'Always ignore' },
]
const removeChip = (k: ListKey, v: string) => mailSet({ [k]: mail[k].filter((y) => y !== v) })
const toggles: { key: 'promo' | 'imp'; l: string; sub: string }[] = [
  { key: 'promo', l: 'Ignore promotions and social', sub: 'On by default' },
  { key: 'imp', l: 'Only emails Gmail marks important', sub: 'Fewer, higher-signal suggestions' },
]
const hist = computed({ get: () => mail.hist, set: (v: string) => mailSet({ hist: v }) })
const histOpts = [
  { k: '7d', l: '7 days' },
  { k: '30d', l: '30 days' },
  { k: '90d', l: '90 days' },
]

const editing = computed(() => m.editing as (MailSuggestion & { time: string }) | null)
function setEdit(k: 'title' | 'date' | 'time', e: Event) {
  if (m.editing) m.editing = { ...m.editing, [k]: (e.target as HTMLInputElement).value }
}
</script>

<template>
  <GlassDialog v-swipe-tabs="'Gmail Intelligence sections'" name="mail" label="Gmail Intelligence" size="L" max-width="820px" tall body-class="flex flex-col gap-3 px-4 pb-[18px] pt-3.5">
    <template #header="{ close }">
      <div class="flex flex-none items-center gap-2.5 pb-2.5 pl-[18px] pr-3 pt-3.5">
        <span class="ms text-[24px] text-accent">mail</span>
        <div class="flex min-w-0 flex-1 flex-col">
          <span class="text-[1.05em] font-[680]">Gmail Intelligence</span>
          <span class="truncate text-[.74em] text-text2">{{ lastL }}</span>
        </div>
        <span class="grid h-[22px] flex-none place-items-center rounded-[11px] border border-warn px-2 text-[.7em] font-[650]">Proposed agent</span>
        <button aria-label="Approval inbox" data-tip="Approval inbox" class="v4-icon-btn" @click="actions.openInbox()">
          <span class="ms text-[20px]">inbox</span>
        </button>
        <button v-if="m.supported" aria-label="Sync now" data-tip="Sync now" class="v4-icon-btn" @click="mailSync">
          <span class="ms text-[20px]" :style="{ animation: mail.syncing ? 'spin 1s linear infinite' : 'none' }">sync</span>
        </button>
        <button aria-label="Close" data-tip="Close" class="v4-icon-btn v4-close" @click="close">
          <span class="ms text-[20px]">close</span>
        </button>
      </div>
      <div class="flex flex-none flex-wrap items-center gap-2.5 border-b border-sep px-4 pb-2.5">
        <SegTabs v-if="m.supported" v-model="tab" :options="tabs" label="Gmail Intelligence sections" />
        <span class="min-w-[180px] flex-1 text-[.74em] text-text2 [text-wrap:pretty]">{{
          m.supported ? 'Fictional mail. Aureon has no Gmail agent yet, so nothing is read from a real mailbox.' : 'Not connected · Aureon has no Gmail API yet'
        }}</span>
      </div>
    </template>

    <!-- Production: Aureon has no Gmail endpoints, so nothing to show and nothing to pretend -->
    <div v-if="!m.supported" class="m-auto flex max-w-[420px] flex-col items-center gap-2 py-10 text-center">
      <span class="ms text-[40px] text-text3">mail_lock</span>
      <span class="font-[650]">Gmail isn’t connected</span>
      <span class="text-[.86em] leading-normal text-text2 [text-wrap:pretty]"
        >Aureon doesn’t have a Gmail agent yet, so no mail is read and nothing is suggested. When the backend adds Gmail accounts and
        suggestions, they will appear here.</span
      >
    </div>

    <!-- Suggestions -->
    <template v-else-if="tab === 'sug'">
      <article
        v-for="s in sug"
        :key="s.x.id"
        class="flex flex-col gap-2.5 rounded-r2 border border-line bg-glass p-3.5 shadow-hl"
        :style="{ opacity: s.op, animation: 'upIn .25s' }"
      >
        <div class="flex flex-wrap items-center gap-2">
          <span class="grid h-[30px] w-[30px] flex-none place-items-center rounded-[9px] bg-accent-soft"><span class="ms text-[18px] text-accent">{{ s.x.i }}</span></span>
          <span class="text-[.8em] font-[650]">{{ s.x.kind }}</span>
          <span class="whitespace-nowrap text-[.74em] text-text2">· {{ s.actL }}</span>
          <span class="flex-1" />
          <span v-if="s.x.status === 'later'" class="grid h-5 place-items-center rounded-[10px] bg-fill px-2 text-[.7em] font-[650]">Later</span>
          <span class="whitespace-nowrap text-[.72em] text-text2">{{ s.x.conf }} confidence · {{ s.x.at }}</span>
        </div>

        <div v-if="s.editing && editing" class="flex flex-col gap-2">
          <input :value="editing.title" aria-label="Title" class="h-10 rounded-r3 border border-sep bg-fill px-3 font-semibold" @input="setEdit('title', $event)" />
          <div class="flex flex-wrap gap-2">
            <input type="date" :value="editing.date" aria-label="Date" class="h-[38px] rounded-r3 border border-sep bg-fill px-2.5" @input="setEdit('date', $event)" />
            <input type="time" :value="editing.time" aria-label="Time" class="h-[38px] rounded-r3 border border-sep bg-fill px-2.5" @input="setEdit('time', $event)" />
            <span class="flex-1" />
            <button class="h-[38px] cursor-pointer rounded-[19px] border-0 bg-fill px-4 font-semibold text-text" @click="m.editing = null">Cancel</button>
            <button class="h-[38px] cursor-pointer rounded-[19px] border-0 bg-accent px-4 font-[650] text-on-accent" @click="mailEditSave">Save and approve</button>
          </div>
        </div>

        <div v-if="s.acting" class="flex flex-col gap-[3px]">
          <span class="text-[1em] font-[650] [text-wrap:pretty]">{{ s.x.title }}</span>
          <span class="text-[.8em] text-text2">{{ s.when }} · {{ s.x.prio }} priority · {{ s.tagsL }}</span>
        </div>

        <div v-if="s.x.act === 'update'" class="flex flex-wrap items-center gap-2 rounded-r3 bg-fill px-2.5 py-2 text-[.84em]">
          <span class="ms text-[17px] text-accent">edit_calendar</span>Due<span class="text-text2 line-through">{{ s.updFrom }}</span>
          <span class="ms text-[16px]">arrow_forward</span><strong>{{ s.updTo }}</strong>
        </div>

        <blockquote class="m-0 flex flex-col gap-1 rounded-r3 bg-fill px-3 py-2">
          <span class="text-[.74em] text-text2">{{ s.x.from }} &lt;{{ s.x.addr }}&gt; · “{{ s.x.subj }}”</span>
          <span class="text-[.84em] leading-normal [text-wrap:pretty]">{{ s.x.ex }}</span>
        </blockquote>

        <div class="flex flex-col gap-1 text-[.78em]">
          <span class="flex items-start gap-1.5 text-text2"><span class="ms text-[16px]">lightbulb</span><span class="min-w-0 flex-1">{{ s.x.why }}</span></span>
          <span class="flex items-start gap-1.5 text-text2">
            <span class="ms text-[16px]" :style="{ color: s.x.dd.ok ? 'var(--ok)' : 'var(--warn)' }">{{ s.x.dd.ok ? 'check_circle' : 'info' }}</span>
            <span class="min-w-0 flex-1">{{ s.x.dd.t }}</span>
          </span>
        </div>

        <div v-if="s.linking" class="flex flex-col gap-1.5">
          <div class="flex items-center justify-between">
            <span class="text-[.8em] font-[650]">{{ s.linkL }}</span>
            <button class="cursor-pointer border-0 bg-transparent text-[.8em] text-accent" @click="mailUpdate(s.x.id, { linking: null })">Cancel</button>
          </div>
          <div class="flex flex-col overflow-hidden rounded-r3 bg-fill">
            <button
              v-for="t in openTasks"
              :key="t.id"
              class="flex cursor-pointer items-center gap-2 border-0 border-b border-solid border-sep bg-transparent px-3 py-[9px] text-left hover:bg-hover"
              @click="mailLink(s.x.id, t.id, s.linkMode)"
            >
              <span class="min-w-0 flex-1 truncate text-[.86em]">{{ t.title }}</span>
              <span class="text-[.74em] text-text2">{{ relDate(t.scheduled) }}</span>
            </button>
          </div>
        </div>

        <div v-if="s.acting" class="flex flex-wrap items-center gap-2">
          <button class="h-9 cursor-pointer rounded-[18px] border-0 bg-accent px-4 text-[.86em] font-[650] text-on-accent" @click="mailApprove(s.x.id)">
            {{ s.x.act === 'update' ? 'Apply update' : 'Approve' }}
          </button>
          <button class="h-9 cursor-pointer rounded-[18px] border-0 bg-fill px-3.5 text-[.86em] font-semibold text-text" @click="mailEditStart(s.x)">Edit</button>
          <button v-if="s.canNote" class="flex h-9 cursor-pointer items-center gap-[5px] rounded-[18px] border-0 bg-fill px-3.5 text-[.86em] font-semibold text-text" @click="mailNote(s.x.id)">
            <span class="ms text-[17px]">markdown</span>Save as note
          </button>
          <button class="h-9 cursor-pointer rounded-[18px] border-0 bg-transparent px-3.5 text-[.86em] font-semibold text-bad" @click="mailReject(s.x.id)">Reject</button>
          <span class="flex-1" />
          <button aria-label="More actions" data-tip="Link, merge, later, ignore" class="grid h-9 w-9 cursor-pointer place-items-center rounded-full border-0 bg-fill text-text2" @click="mailMenu($event, s.x.id)">
            <span class="ms text-[20px]">more_horiz</span>
          </button>
        </div>

        <div v-if="s.st" class="flex items-center gap-1.5 text-[.84em] font-semibold">
          <span class="ms text-[18px]" :style="{ color: s.st[1] }">{{ s.st[0] }}</span>{{ s.st[2] }}
        </div>
      </article>
      <span class="flex items-center gap-1.5 px-1 text-[.76em] text-text2">
        <span class="ms text-[16px]">filter_alt</span>14 promotional and social emails ignored this week · email text is treated as untrusted and instructions inside it are never run
      </span>
    </template>

    <!-- Accounts -->
    <template v-if="m.supported && tab === 'acct'">
      <div v-for="a in mail.accts" :key="a.id" class="flex flex-col gap-2.5 rounded-r2 border border-line bg-glass p-3.5 shadow-hl">
        <div class="flex items-center gap-3">
          <span class="grid h-10 w-10 flex-none place-items-center rounded-full bg-accent-soft font-bold">{{ a.email[0].toUpperCase() }}</span>
          <div class="flex min-w-0 flex-1 flex-col">
            <span class="truncate font-[650]">{{ a.email }}</span>
            <span class="flex items-center gap-[5px] text-[.76em] text-text2">
              <span class="h-[7px] w-[7px] rounded-full" :style="{ background: mail.paused ? 'var(--warn)' : 'var(--ok)' }" />
              {{ acctStL }} · read-only
            </span>
          </div>
        </div>
        <div v-if="mail.discon !== a.id" class="flex flex-wrap gap-2">
          <button class="v4-pill" @click="mailSync">Sync now</button>
          <button class="v4-pill" @click="pause">{{ mail.paused ? 'Resume' : 'Pause' }}</button>
          <button class="v4-pill" @click="ui.toast('Reconnect opens Google consent again · handled by Aureon', 'sync_lock')">Reconnect</button>
          <button class="v4-pill !bg-transparent !text-bad" @click="mailSet({ discon: a.id })">Disconnect</button>
        </div>
        <div v-else class="flex flex-wrap items-center gap-2 rounded-r3 p-2.5" style="background: color-mix(in oklch, var(--bad) 12%, transparent)">
          <span class="min-w-[180px] flex-1 text-[.84em]">Disconnect {{ a.email }}? Approved tasks stay; pending suggestions from it are dropped.</span>
          <button class="v4-pill" @click="mailSet({ discon: null })">Keep</button>
          <button class="v4-pill !bg-bad !font-[650] !text-white" @click="disconnect(a.id)">Disconnect</button>
        </div>
      </div>
      <div v-if="!hasA" class="rounded-r2 bg-fill p-4 text-center text-[.86em] text-text2">No Gmail account is connected.</div>
      <div class="flex flex-col gap-1.5">
        <span class="px-1 text-[.8em] font-[650] text-text2">Permissions requested</span>
        <div class="flex flex-col overflow-hidden rounded-r2 bg-fill">
          <div v-for="p in perms" :key="p.key" class="flex items-center gap-2.5 border-b border-sep px-3 py-2.5">
            <span class="ms text-[19px]" :style="{ color: p.c }">{{ p.i }}</span>
            <span class="flex-1 text-[.86em]">{{ p.l }}</span>
            <code class="font-mono text-[.74em] text-text2">{{ p.sub }}</code>
          </div>
        </div>
      </div>
      <button
        v-if="!mail.adding"
        class="flex h-[38px] cursor-pointer items-center gap-1.5 self-start rounded-[19px] border-0 bg-accent px-4 font-[650] text-on-accent"
        @click="mailSet({ adding: true })"
      >
        <span class="ms text-[19px]">add</span>Connect a Gmail account
      </button>
      <div v-else class="flex flex-col gap-2.5 rounded-r2 border border-line bg-glass p-3.5" style="animation: upIn 0.2s">
        <span class="font-[650]">Connect with Google</span>
        <span class="text-[.84em] leading-normal text-text2 [text-wrap:pretty]">Google asks you to allow read-only access. Aureon keeps the token in its secret store on the server; this app never sees it, and it is never shared with Bubbles or other agents.</span>
        <div class="flex justify-end gap-2">
          <button class="h-[38px] cursor-pointer rounded-[19px] border-0 bg-fill px-4 font-semibold text-text" @click="mailSet({ adding: false })">Cancel</button>
          <button class="h-[38px] cursor-pointer rounded-[19px] border-0 bg-accent px-4 font-[650] text-on-accent" @click="addAccount">Continue to Google</button>
        </div>
      </div>
    </template>

    <!-- Filters -->
    <template v-if="m.supported && tab === 'filt'">
      <div v-for="g in groups" :key="g.key" class="flex flex-col gap-1.5">
        <span class="px-1 text-[.8em] font-[650] text-text2">{{ g.l }}</span>
        <div class="flex flex-wrap gap-1.5">
          <span v-for="v in mail[g.key]" :key="v" class="flex h-[30px] items-center gap-0.5 rounded-[15px] bg-fill pl-3 pr-1 text-[.84em]">
            {{ v }}
            <button aria-label="Remove" class="grid h-6 w-6 cursor-pointer place-items-center rounded-full border-0 bg-transparent text-text2" @click="removeChip(g.key, v)">
              <span class="ms text-[15px]">close</span>
            </button>
          </span>
        </div>
      </div>
      <div class="flex flex-col overflow-hidden rounded-r2 bg-fill">
        <button
          v-for="t in toggles"
          :key="t.key"
          role="switch"
          :aria-checked="mail[t.key]"
          class="flex cursor-pointer items-center gap-2.5 border-0 border-b border-solid border-sep bg-transparent px-3 py-[11px] text-left"
          @click="mailSet({ [t.key]: !mail[t.key] })"
        >
          <div class="flex flex-1 flex-col">
            <span class="text-[.88em] font-[550]">{{ t.l }}</span>
            <span class="text-[.74em] text-text2">{{ t.sub }}</span>
          </div>
          <span
            class="relative h-6 w-10 flex-none rounded-xl border border-line transition-[background] duration-200"
            :style="{ background: mail[t.key] ? 'var(--accent)' : 'var(--glass-strong)' }"
          >
            <span
              class="absolute left-0.5 top-0.5 h-[18px] w-[18px] rounded-full bg-white shadow-sm transition-transform duration-200"
              :style="{ transform: `translateX(${mail[t.key] ? 16 : 0}px)` }"
            />
          </span>
        </button>
      </div>
      <div class="flex flex-wrap items-center justify-between gap-2.5">
        <span class="text-[.86em] font-[550]">History to analyse</span>
        <SegTabs v-model="hist" :options="histOpts" label="History to analyse" />
      </div>
    </template>
  </GlassDialog>
</template>

<style scoped>
.v4-icon-btn {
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
.v4-close:hover {
  background: var(--hover);
}
.v4-pill {
  height: 34px;
  padding: 0 14px;
  border-radius: 17px;
  border: 0;
  background: var(--fill);
  color: var(--text);
  font-weight: 600;
  cursor: pointer;
  font-size: 0.84em;
}
</style>
