import { defineStore } from 'pinia'
import { copyText } from '@/lib/clipboard'
import { reactive, ref } from 'vue'
import { useUi, type MenuItem } from '@/stores/ui'
import { useWorkspace } from '@/stores/workspace'
import { useMockAdapters } from '@/api/client'
import { agentsService } from '@/services/agents'
import { useAureon } from '@/stores/aureon'
import { settingsService } from '@/services/settings'
import { refusal } from '@/services/approvals'
import { githubService } from '@/services/github'
import { PERM_RANK } from '@/data/seed'
import { fmtDuration } from '@/lib/date'
import type { Agent, EnvKey, Repo } from '@/types'

export type AgentAct = 'start' | 'stop' | 'pause' | 'resume' | 'restart' | 'delete'
export type AgentPane = 'activity' | 'logs' | 'history'
export type GhPane = 'activity' | 'files' | 'branches' | 'commits' | 'pulls' | 'issues' | 'actions' | 'settings'
export type KeyAction = 'reveal' | 'copy' | 'edit' | 'delete' | 'rotate'

/** Demo states the Settings → Demo section can switch (prototype `state.demo`). */
export interface IntegrationsDemo {
  agents: 'normal' | 'error'
  gh: 'connected' | 'loading' | 'disconnected' | 'error'
}

/** Agent actions with no Aureon endpoint (Integration Report §4: agents self-register). */
export const PROPOSED_AGENT_ACTS = new Set(['start', 'stop', 'restart', 'configure', 'schedule', 'delete', 'create'])

/** Fictional revealed value in mock mode (prototype `fake`). */
export function fakeValue(x: EnvKey) {
  const h = [...x.key].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7).toString(16)
  return (x.cat === 'ai' ? 'sk-ant-sample-' : x.cat === 'github' ? 'ghp_sample' : 'sample_') + h.slice(0, 8) + '…' + x.mask.slice(-4)
}

const quiet = (p: Promise<unknown>) => p.catch(() => {})

/**
 * View state for Agents, GitHub, Environment keys and Trading, plus the
 * behaviour that crosses dialogs (agent actions, key test/rotate, re-auth hand-off).
 */
export const useIntegrations = defineStore('integrations', () => {
  const ui = useUi()
  const ws = useWorkspace()

  const demo = reactive<IntegrationsDemo>({ agents: 'normal', gh: 'connected' })
  const now = ref(Date.now())

  // ── agents ──
  const agSel = ref<string | undefined>(undefined) // none: the dialog shows the first agent Aureon reports
  const agPane = ref<AgentPane>('activity')
  const agDetail = ref(false)

  // ── github ──
  const gh = reactive({ q: '', f: 'all' as 'all' | 'public' | 'private' | 'archived', sort: 'updated' as 'updated' | 'name' | 'status', sel: 'g1' as string | undefined, pane: 'activity' as GhPane, detail: false })
  const ghView = ref<'list' | 'grid'>('list')

  // ── keys ── (revealed values live only here, in memory, with an expiry)
  const ks = reactive({
    q: '',
    cat: 'all',
    env: 'all',
    group: 'provider' as 'provider' | 'project' | 'environment',
    reveal: {} as Record<string, { until: number; value: string }>,
    busy: {} as Record<string, 'test' | 'rotate' | null>,
  })
  /** The action waiting on re-auth. The password itself is never stored. */
  const pending = ref<{ id: string; action: KeyAction } | null>(null)

  // ── trading ──
  const trading = ref(false)

  // ── 1s tick while Agents or Keys is open (ref-counted so both can mount it) ──
  let tickers = 0
  let timer: ReturnType<typeof setInterval> | undefined
  function agTick() {
    now.value = Date.now()
    // expire revealed values
    for (const [id, r] of Object.entries(ks.reveal)) if (r.until <= now.value) delete ks.reveal[id]
    // Aureon mode: status and progress come only from Aureon (polled while open); nothing is simulated
    if (!useMockAdapters()) return
    let done: Agent | null = null
    const next = ws.agents.map((a) => {
      if (a.status !== 'running') return a
      const p = a.progress + 0.0035
      if (p >= 1) {
        done = a
        return { ...a, status: 'idle', progress: 0, startedAt: null, last: 'Just now · ' + fmtDuration((Date.now() - (a.startedAt || Date.now())) / 6e4) } as Agent
      }
      return { ...a, progress: p }
    })
    ws.agents = next
    const d = done as Agent | null
    if (d) setTimeout(() => ws.addLog('agent_run', d.name + ' finished', { k: 'agent', id: d.id }, 'Completed'), 0)
  }
  function startTick() {
    tickers++
    if (!timer) {
      now.value = Date.now()
      timer = setInterval(agTick, 1000)
    }
  }
  function stopTick() {
    tickers = Math.max(0, tickers - 1)
    if (!tickers && timer) {
      clearInterval(timer)
      timer = undefined
    }
  }

  function agAct(id: string, act: AgentAct) {
    const a = ws.agents.find((x) => x.id === id)
    if (!a) return
    if (!useMockAdapters()) return void agActLive(a, act)
    if (act === 'delete') {
      ws.agents = ws.agents.filter((x) => x.id !== id)
      agSel.value = ws.agents[0]?.id
      agDetail.value = false
      ui.toast(a.name + ' removed', 'delete')
      return
    }
    const P: Record<Exclude<AgentAct, 'delete'>, Partial<Agent>> = {
      start: { status: 'running', progress: 0, startedAt: Date.now(), err: null },
      stop: { status: 'stopped', startedAt: null, next: '—' },
      pause: { status: 'paused' },
      resume: { status: 'running', startedAt: a.startedAt || Date.now() },
      restart: { status: 'running', progress: 0, startedAt: Date.now(), err: null },
    }
    ws.updAgent(id, P[act])
    const V = { start: 'started', stop: 'stopped', pause: 'paused', resume: 'resumed', restart: 'restarted' }[act]
    ws.addLog('agent_run', a.name + ' ' + V, { k: 'agent', id }, 'Manual action')
    ui.toast(a.name + ' ' + V, 'smart_toy')
  }

  /**
   * Aureon: pause/resume the agent; start/restart = "run now" on its scheduler job.
   * Stop and delete have no endpoint (agents self-register), so they only explain that.
   * Admin-only on the server; a refusal is shown and nothing changes locally.
   */
  async function agActLive(a: Agent, act: AgentAct) {
    const jobId = a.jobId as string | null | undefined
    if (act === 'stop' || act === 'delete') {
      ui.toast(`Aureon can’t ${act} agents yet · they register themselves`, 'info')
      return
    }
    if ((act === 'start' || act === 'restart') && !jobId) {
      ui.toast(a.name + ' has no scheduled job to run', 'info')
      return
    }
    const prev = { status: a.status }
    if (act === 'pause') ws.updAgent(a.id, { status: 'paused' })
    if (act === 'resume') ws.updAgent(a.id, { status: 'idle' })
    try {
      if (act === 'pause') await agentsService.pause(a.id)
      else if (act === 'resume') await agentsService.resume(a.id)
      else await agentsService.runJob(jobId!)
    } catch (e) {
      ws.updAgent(a.id, prev)
      const st = (e as { status?: number }).status
      ui.toast(st === 403 ? 'Only an admin can control agents' : 'Aureon refused · ' + ((e as Error).message || 'nothing changed'), 'error')
      return
    }
    const V = { pause: 'paused', resume: 'resumed', start: 'queued to run now', restart: 'queued to run now' }[act]
    ws.addLog('agent_run', a.name + ' ' + V, { k: 'agent', id: a.id }, 'Manual action · Aureon')
    ui.toast(a.name + ' ' + V, 'smart_toy')
    void useAureon().loadAgents()
  }

  // ── github ──
  function setGh(p: Partial<typeof gh>) {
    Object.assign(gh, p)
  }
  function repoUpd(id: string, p: Partial<Repo>, msg: string) {
    ws.updRepo(id, p)
    ui.toast(msg, 'commit')
  }

  /** Production: say plainly that Aureon has no endpoint, and change nothing. */
  const live = !useMockAdapters()
  function unsupported(what: string) {
    ui.toast(what + ' isn’t available through Aureon yet', 'info')
  }

  /** Aureon: PATCH the repo settings, then show what the server confirmed. */
  async function repoSettingsLive(r: Repo, body: { visibility?: 'public' | 'private'; archived?: boolean }, msg: string) {
    try {
      await githubService.updateSettings(r, body)
    } catch (e) {
      ui.toast(refusal(e, 'GitHub refused the change'), 'error')
      return
    }
    ws.updRepo(r.id, { ...(body.visibility ? { vis: body.visibility } : {}), ...(body.archived !== undefined ? { archived: body.archived } : {}) })
    ui.toast(msg, 'commit')
    void useAureon().loadGithub()
  }

  /**
   * Aureon: save (value) or remove (null) a setting and wait for the answer.
   * Returns an error message, or '' when the server accepted it.
   */
  async function saveSettingLive(key: string, value: string | null, password?: string): Promise<string> {
    try {
      const pw = password || takeGate()
      if (value == null) await settingsService.remove(key, pw)
      else await settingsService.put(key, value, pw)
    } catch (e) {
      return refusal(e, 'Aureon didn’t accept that')
    }
    void useAureon().loadKeys()
    return ''
  }
  const cloneCmd = (r: Repo) => {
    try {
      void navigator.clipboard.writeText('git clone git@github.com:' + (r.owner || 'dev-sample') + '/' + r.name + '.git')
    } catch {
      /* clipboard blocked */
    }
    ui.toast('Clone command copied', 'content_copy')
  }
  function repoMenu(e: MouseEvent, r: Repo) {
    const lv = PERM_RANK[r.perm]
    const A = (icon: string, label: string, need: number, run: () => void, o: { w?: boolean; danger?: boolean } = {}): MenuItem => ({
      icon,
      label,
      disabled: lv < need || (r.archived && !!o.w),
      hint: lv < need ? (need === 2 ? 'Admin only' : 'Needs write') : r.archived && o.w ? 'Archived' : '',
      run,
      danger: o.danger,
    })
    const pane = (p: GhPane) => () => setGh({ sel: r.id, pane: p, detail: true })
    const pub = r.vis === 'public'
    ui.openMenu(e, [
      A('open_in_new', 'Open in GitHub', 0, () => (r.url ? window.open(String(r.url), '_blank', 'noopener') : ui.toast('Opens github.com/dev-sample/' + r.name, 'open_in_new'))),
      A('folder', 'View files', 0, pane('files')),
      A('call_split', 'View branches', 0, pane('branches')),
      A('account_tree', 'Manage branches', 1, pane('branches'), { w: true }),
      A('commit', 'View commits', 0, pane('commits')),
      A('merge', 'Pull requests', 0, pane('pulls')),
      A('adjust', 'Issues', 0, pane('issues')),
      A('play_circle', 'GitHub Actions', 0, pane('actions')),
      { sep: true },
      A('content_copy', 'Clone', 0, () => cloneCmd(r)),
      A('download', 'Download ZIP', 0, () =>
        r.url ? window.open(`${r.url}/archive/refs/heads/${r.branch}.zip`, '_blank', 'noopener') : ui.toast('Preparing ' + r.name + '.zip', 'download'),
      ),
      { sep: true },
      A('edit', 'Rename', 2, () => ui.open('ghRen', { id: r.id, v: r.name })),
      A(pub ? 'lock' : 'public', 'Make ' + (pub ? 'private' : 'public'), 2, () =>
        live
          ? repoSettingsLive(r, { visibility: pub ? 'private' : 'public' }, r.name + ' is now ' + (pub ? 'private' : 'public'))
          : repoUpd(r.id, { vis: pub ? 'private' : 'public' }, r.name + ' is now ' + (pub ? 'private' : 'public')),
      ),
      A('inventory_2', r.archived ? 'Unarchive' : 'Archive', 2, () =>
        live ? repoSettingsLive(r, { archived: !r.archived }, r.name + (r.archived ? ' unarchived' : ' archived')) : repoUpd(r.id, { archived: !r.archived }, r.name + (r.archived ? ' unarchived' : ' archived')),
      ),
      A('tune', 'Repository settings', 2, pane('settings')),
      A('delete', 'Delete repository', 2, () => ui.open('ghDel', { id: r.id }), { danger: true }),
    ])
  }

  // ── keys ──
  function kUpd(p: Partial<Pick<typeof ks, 'q' | 'cat' | 'env' | 'group'>>) {
    Object.assign(ks, p)
  }
  function askReauth(id: string, action: KeyAction) {
    pending.value = { id, action }
    ui.open('reauth', { id, action })
  }
  /**
   * The password from the re-auth dialog, held in memory only (never stored) for the one change
   * it was asked for. Aureon wants it in the reveal / write request itself: the approvals re-auth
   * stamp does not cover settings.
   */
  let gate: { pw: string; until: number } | null = null
  /** a password from the re-auth dialog is still waiting to be used */
  const hasGate = () => !!gate && gate.until > Date.now()
  const takeGate = () => {
    const g = gate && gate.until > Date.now() ? gate.pw : undefined
    gate = null
    return g
  }
  /**
   * Called by ReauthDialog once the server accepted the password. For reveal and copy it
   * resolves to the value (null when Aureon refused), so the dialog can hand it to the clipboard.
   */
  async function completeReauth(password?: string): Promise<string | null> {
    if (password) gate = { pw: password, until: Date.now() + 120_000 }
    const r = pending.value
    pending.value = null
    if (!r) return null
    const x = ws.keys.find((y) => y.id === r.id)
    if (!x) return null
    if (r.action === 'rotate') gate = null
    if (r.action === 'reveal' || r.action === 'copy') {
      let value = fakeValue(x)
      if (!useMockAdapters()) {
        try {
          value = await settingsService.reveal(x.key, takeGate())
        } catch (e) {
          ui.toast(refusal(e, 'Aureon refused to reveal ' + x.key), 'error')
          return null
        }
      }
      ks.reveal[x.id] = { until: Date.now() + 60000, value }
      now.value = Date.now()
      ws.addLog('key_change', x.key + (r.action === 'copy' ? ' copied' : ' revealed'), { k: 'keys', id: x.id }, 'Shown for 60s · value not recorded')
      return value
    } else if (r.action === 'edit') ui.open('kEdit', { id: x.id })
    else if (r.action === 'delete') ui.open('kDel', { id: x.id })
    else kRotate(x.id)
    return null
  }
  /** Copy a value already on screen (no password needed while it is shown). */
  async function copyShown(id: string) {
    const x = ws.keys.find((y) => y.id === id)
    const rv = ks.reveal[id]
    if (!x || !rv || rv.until <= Date.now()) return askReauth(id, 'copy')
    const ok = await copyText(rv.value)
    ui.toast(ok ? `Copied ${x.key}` : 'Couldn’t copy on this device · select the value and copy it', ok ? 'content_copy' : 'error')
    if (ok) ws.addLog('key_change', x.key + ' copied', { k: 'keys', id: x.id }, 'value not recorded')
  }
  /** A non-secret setting: its value is already on screen, so it copies straight away. */
  async function copyPlain(id: string) {
    const x = ws.keys.find((y) => y.id === id)
    if (!x || x.kind === 'secret') return
    const ok = await copyText(x.mask)
    ui.toast(ok ? `Copied ${x.key}` : 'Couldn’t copy on this device', ok ? 'content_copy' : 'error')
  }
  async function copyName(id: string) {
    const x = ws.keys.find((y) => y.id === id)
    if (!x) return
    const ok = await copyText(x.key)
    ui.toast(ok ? `Copied name · ${x.key}` : 'Couldn’t copy on this device', ok ? 'content_copy' : 'error')
  }
  function hideValue(id: string) {
    delete ks.reveal[id]
  }
  async function kTest(id: string) {
    ks.busy[id] = 'test'
    const x0 = ws.keys.find((y) => y.id === id)
    let ok = true
    let detail = ''
    try {
      const [res] = await Promise.all([x0 ? settingsService.test(x0.key) : Promise.resolve({ ok: false }), new Promise((r) => setTimeout(r, 1100))])
      // mock mode keeps the prototype's sample failure (GitHub token)
      ok = useMockAdapters() ? id !== 'k7' : res.ok
      if (!useMockAdapters() && 'detail' in res && typeof res.detail === 'string') detail = res.detail
    } catch {
      ok = false
    }
    const x = ws.keys.find((y) => y.id === id)
    ks.busy[id] = null
    if (!x) return
    ws.updKey(id, { test: ok ? 'ok' : 'failed' })
    ui.toast(ok ? x.key + ' · connection OK' : x.key + ' · ' + (detail || 'token expired'), 'key')
  }
  function kRotate(id: string) {
    if (!useMockAdapters()) {
      // Aureon has no rotate endpoint: rotating = saving a new value
      ui.toast('Aureon can’t rotate keys yet · edit the key to save a new value', 'info')
      return
    }
    ks.busy[id] = 'rotate'
    setTimeout(() => {
      const x = ws.keys.find((y) => y.id === id)
      ks.busy[id] = null
      if (!x) return
      const m = '••••' + Math.random().toString(16).slice(2, 6)
      ws.updKey(id, { mask: m, upd: 'Just now', src: 'db', exp: '', test: null })
      ws.addLog('key_change', x.key + ' rotated', { k: 'keys', id }, x.env + ' · new value stored on the server')
      ui.toast(x.key + ' rotated', 'autorenew')
    }, 1300)
  }
  /** Fire-and-forget write to Aureon settings (mock adapter just waits). */
  function pushSetting(key: string, value: string | null) {
    const pw = takeGate()
    const p = value == null ? settingsService.remove(key, pw) : settingsService.put(key, value, pw)
    p.then(
      // Aureon mode: re-read so masks, source and timestamps are the server's
      () => !useMockAdapters() && void useAureon().loadKeys(),
      (e) => {
        ui.toast(refusal(e, 'Couldn’t reach Aureon') + ' · ' + key + ' not saved on the server', 'error')
        if (!useMockAdapters()) void useAureon().loadKeys()
      },
    )
  }

  // ── trading ──
  function backTrade() {
    trading.value = false
    ui.toast('Back in your workspace · nothing was lost', 'undo')
  }

  return {
    demo, now, agSel, agPane, agDetail, gh, ghView, ks, pending, trading,
    live, unsupported, saveSettingLive, hasGate, startTick, stopTick, agAct, setGh, repoUpd, repoMenu, cloneCmd, kUpd, askReauth, completeReauth, copyShown, copyPlain, copyName, hideValue, kTest, kRotate,
    pushSetting, backTrade,
  }
})
