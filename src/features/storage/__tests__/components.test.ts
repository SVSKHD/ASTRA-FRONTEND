/**
 * Storage screens: nothing changes without the review dialog and a password, protected items stay
 * locked with their reason, and unknown sizes say "unknown".
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { ApiError } from '@/api/client'
import { vRoving } from '@/interaction/roving'
import { storageService as svc } from '@/services/storage'
import type { StorageFolderPage, StorageItem, StorageItemsPage, StorageOperation, StorageOverview, StoragePlan } from '@/services/storage.types'
import { useAuth } from '@/stores/auth'
import { useUi } from '@/stores/ui'
import DuplicatesPane from '../DuplicatesPane.vue'
import FoldersPane from '../FoldersPane.vue'
import HistoryPane from '../HistoryPane.vue'
import ItemBrowser from '../ItemBrowser.vue'
import LibraryPane from '../LibraryPane.vue'
import StoragePage from '../StoragePage.vue'
import TrashPane from '../TrashPane.vue'
import StorageActionDialog from '../dialogs/StorageActionDialog.vue'
import StorageItemDialog from '../dialogs/StorageItemDialog.vue'
import { useStorage } from '../store'

const GIB = 1024 ** 3
const soon = (ms: number) => new Date(Date.now() + ms).toISOString()
const item = (id: string, x: Partial<StorageItem> = {}): StorageItem => ({
  id, name: `${id}.mp4`, path: `/data/${id}.mp4`, root: '/data', disk: 'hdd', category: 'videos', service: 'reels', kind: 'file', bytes: GIB,
  modified_at: soon(-864e5), media_type: 'video/mp4', preview: 'video', protected: false, protect_reason: null, actions: ['trash'], detail: null, ...x,
})
const pageOf = (items: StorageItem[], x: Partial<StorageItemsPage> = {}): StorageItemsPage => ({ items, total: items.length, total_bytes: GIB, truncated: false, categories: [], ...x })
const planOf = (x: Partial<StoragePlan> = {}): StoragePlan => ({
  plan_id: 'plan-1', action: 'purge', expires_at: soon(6e5), items: [{ id: 'a', name: 'a.mp4', path: '/data/a.mp4', bytes: 2 * GIB, ok: true, reason: null }],
  ok_count: 1, blocked_count: 0, estimated_bytes: 2 * GIB, estimated_disk: 'ssd', affected_services: ['reels'], warnings: ['Check the reel first'], reversible: false, needs_password: true, ...x,
})
const opOf = (x: Partial<StorageOperation> = {}): StorageOperation => ({
  id: 'op-1', action: 'purge', state: 'queued', requested_by: 'admin', created_at: soon(0), finished_at: null, estimated_bytes: 2 * GIB, actual_bytes: null,
  items: [{ id: 'a', name: 'a.mp4', path: '/data/a.mp4', state: 'queued', message: null }], ...x,
})
const overviewOf = (x: Partial<StorageOverview> = {}): StorageOverview => ({
  agent: { state: 'ok', generated_at: soon(-6e4), age_seconds: 60 },
  disks: [{ id: 'ssd', label: 'System SSD', mount: '/', total_bytes: 100 * GIB, used_bytes: 80 * GIB, available_bytes: 15 * GIB, reserved_bytes: null, percent: 84, health: null }],
  consumers: [
    { id: 'u', label: 'Unmeasured', service: null, disk: 'ssd', category: 'other', bytes: null, protected: true, note: null },
    { id: 'm', label: 'Models', service: 'ollama', disk: 'ssd', category: 'models', bytes: 5 * GIB, protected: false, note: null },
  ],
  history: [], alerts: [{ disk: 'ssd', level: 'warning', message: 'Getting full' }], config: { warn_percent: 80, critical_percent: 90, retention_days: 30 }, docker: null, ...x,
})

let w: VueWrapper | undefined
const show = (c: unknown, props: Record<string, unknown> = {}) => (w = mount(c as never, { props, global: { directives: { roving: vRoving } } } as never) as unknown as VueWrapper)
const t = (n: string) => w!.find(`[data-test="${n}"]`)
beforeEach(() => setActivePinia(createPinia()))
afterEach(() => {
  useStorage().stopTracking()
  w?.unmount()
  w = undefined
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('the review dialog', () => {
  it('plans first, shows the impact, and runs only with a password', async () => {
    const plan = vi.spyOn(svc, 'plan').mockResolvedValue(planOf())
    const run = vi.spyOn(svc, 'execute').mockResolvedValue(opOf())
    show(StorageActionDialog, { action: 'purge', ids: ['a'] })
    await flushPromises()
    expect(plan).toHaveBeenCalledWith('purge', ['a'])
    expect(t('impact').text()).toBe('Frees about 2.0 GiB on the SSD')
    expect(t('reversible').text()).toBe('This can’t be undone.')
    expect(t('services').text()).toContain('reels')
    expect(t('warnings').text()).toContain('Check the reel first')
    expect(t('confirm').attributes('disabled')).toBeDefined()
    await w!.find('form').trigger('submit')
    expect(run).not.toHaveBeenCalled()

    await t('password').setValue('pw')
    await t('confirm').trigger('click')
    await flushPromises()
    expect(run).toHaveBeenCalledTimes(1)
    expect(run).toHaveBeenCalledWith('plan-1', 'pw')
    expect(t('op-state').text()).toContain('Waiting')
    expect(t('actual').text()).toBe('not finished')
  })
  it('cancel changes nothing', async () => {
    vi.spyOn(svc, 'plan').mockResolvedValue(planOf())
    const run = vi.spyOn(svc, 'execute')
    const ui = useUi()
    ui.open('storageAction', {})
    show(StorageActionDialog, { action: 'purge', ids: ['a'] })
    await flushPromises()
    await t('password').setValue('pw')
    await t('cancel').trigger('click')
    expect(ui.isOpen('storageAction')).toBe(false)
    expect(run).not.toHaveBeenCalled()
  })
  it('lists blocked items with their reason, and offers no button when all are blocked', async () => {
    const blocked = { id: 'b', name: 'b.db', path: '/b.db', bytes: null, ok: false, reason: 'Active database' }
    vi.spyOn(svc, 'plan').mockResolvedValue(planOf({ items: [blocked], ok_count: 0, blocked_count: 1 }))
    show(StorageActionDialog, { action: 'trash', ids: ['b'] })
    await flushPromises()
    expect(t('blocked-items').text()).toContain('Active database')
    expect(t('nothing').exists()).toBe(true)
    expect(t('password').exists()).toBe(false)
    expect(t('confirm').exists()).toBe(false)
  })
  it('a trash plan says it frees nothing yet; an unknown estimate says unknown', async () => {
    const plan = vi.spyOn(svc, 'plan').mockResolvedValue(planOf({ action: 'trash', estimated_bytes: 0, estimated_disk: null, reversible: true }))
    show(StorageActionDialog, { action: 'trash', ids: ['a'] })
    await flushPromises()
    expect(t('impact').text()).toContain('Frees no space yet')
    expect(t('reversible').text()).toBe('This can be undone.')
    w!.unmount()
    plan.mockResolvedValue(planOf({ estimated_bytes: null }))
    show(StorageActionDialog, { action: 'purge', ids: ['a'] })
    await flushPromises()
    expect(t('impact').text()).toBe('Space freed: unknown')
  })
  it('a wrong password keeps the plan and clears the field; an expired plan asks for a new check', async () => {
    const plan = vi.spyOn(svc, 'plan').mockResolvedValue(planOf())
    const run = vi.spyOn(svc, 'execute').mockRejectedValueOnce(new ApiError(403, 'That password was not accepted.', 'reauth_failed'))
    show(StorageActionDialog, { action: 'purge', ids: ['a'] })
    await flushPromises()
    await t('password').setValue('bad')
    await t('confirm').trigger('click')
    await flushPromises()
    expect(t('error').text()).toBe('That password was not accepted.')
    expect((t('password').element as HTMLInputElement).value).toBe('')

    run.mockRejectedValueOnce(new ApiError(404, 'gone', 'plan_not_found'))
    await t('password').setValue('pw')
    await t('confirm').trigger('click')
    await flushPromises()
    expect(t('expired').exists()).toBe(true)
    expect(t('confirm').attributes('disabled')).toBeDefined()
    await t('expired').find('button').trigger('click')
    await flushPromises()
    expect(plan).toHaveBeenCalledTimes(2)
    expect(t('password').exists()).toBe(true)
  })
  it('no answer to the run never invites a blind retry', async () => {
    vi.spyOn(svc, 'plan').mockResolvedValue(planOf())
    vi.spyOn(svc, 'execute').mockRejectedValue(new TypeError('Failed to fetch'))
    show(StorageActionDialog, { action: 'purge', ids: ['a'] })
    await flushPromises()
    await t('password').setValue('pw')
    await t('confirm').trigger('click')
    await flushPromises()
    expect(t('error').text()).toContain('may have started')
    expect(t('password').exists()).toBe(false)
    expect(t('confirm').attributes('disabled')).toBeDefined()
  })
  it('polls until the operation ends and shows the measured space', async () => {
    vi.useFakeTimers()
    vi.spyOn(svc, 'plan').mockResolvedValue(planOf())
    vi.spyOn(svc, 'execute').mockResolvedValue(opOf())
    vi.spyOn(svc, 'overview').mockResolvedValue(overviewOf())
    const poll = vi.spyOn(svc, 'operation').mockResolvedValueOnce(opOf({ state: 'running' })).mockResolvedValue(opOf({ state: 'partial', actual_bytes: GIB, items: [{ id: 'a', name: 'a', path: '/a', state: 'skipped', message: 'In use' }] }))
    show(StorageActionDialog, { action: 'purge', ids: ['a'] })
    await vi.advanceTimersByTimeAsync(0)
    await t('password').setValue('pw')
    await t('confirm').trigger('click')
    await vi.advanceTimersByTimeAsync(1600)
    expect(t('op-state').text()).toContain('Running')
    await vi.advanceTimersByTimeAsync(3000)
    expect(t('op-state').text()).toContain('Partly done')
    expect(t('actual').text()).toBe('1.0 GiB')
    expect(w!.text()).toContain('In use')
    await vi.advanceTimersByTimeAsync(60_000)
    expect(poll).toHaveBeenCalledTimes(2)
    expect(useStorage().rev).toBe(1)
  })
})

describe('lists', () => {
  it('protected items are locked with the reason and can’t be picked', async () => {
    vi.spyOn(svc, 'items').mockResolvedValue(pageOf([item('db', { protected: true, protect_reason: 'Active database', actions: [] }), item('a')]))
    show(ItemBrowser, { query: {} })
    await flushPromises()
    const db = w!.find('[data-item="db"]')
    expect(db.find('[role="checkbox"]').exists()).toBe(false)
    expect(db.find('[data-test="lock"]').exists()).toBe(true)
    expect(db.find('[data-test="reason"]').text()).toContain('Active database')
    await t('select-page').trigger('click')
    expect(t('selection').text()).toContain('1 selected')
  })
  it('a volume shows which databases it holds and offers no action', async () => {
    const vol = item('vol', { kind: 'volume', category: 'docker_volumes', protected: true, protect_reason: 'Review only', actions: [], preview: null, detail: 'PostgreSQL 16: shop, crm' })
    vi.spyOn(svc, 'items').mockResolvedValue(pageOf([vol]))
    show(ItemBrowser, { query: {} })
    await flushPromises()
    expect(w!.find('[data-item="vol"] [data-test="detail"]').text()).toBe('PostgreSQL 16: shop, crm')
    w!.unmount()
    show(StorageItemDialog, { item: vol })
    expect(w!.find('[data-field="Details"]').text()).toBe('PostgreSQL 16: shop, crm')
    expect(w!.find('[data-action]').exists()).toBe(false)
  })
  it('unknown sizes read "unknown", never 0', async () => {
    vi.spyOn(svc, 'items').mockResolvedValue(pageOf([item('a', { bytes: null })], { total_bytes: null }))
    show(ItemBrowser, { query: {} })
    await flushPromises()
    expect(t('size').text()).toBe('unknown')
    expect(t('total').text()).toContain('unknown')
    await w!.find('[role="checkbox"]').trigger('click')
    expect(t('selection').text()).toContain('unknown')
    expect(w!.text()).not.toMatch(/\b0 B\b/)
  })
  it('an action only opens the review dialog', async () => {
    vi.spyOn(svc, 'items').mockResolvedValue(pageOf([item('a'), item('b')]))
    const plan = vi.spyOn(svc, 'plan')
    const run = vi.spyOn(svc, 'execute')
    show(ItemBrowser, { query: {} })
    await flushPromises()
    await t('select-page').trigger('click')
    await w!.find('[data-action="trash"]').trigger('click')
    const ui = useUi()
    expect(ui.isOpen('storageAction')).toBe(true)
    expect(ui.props.storageAction).toEqual({ action: 'trash', ids: ['a', 'b'] })
    expect(plan).not.toHaveBeenCalled()
    expect(run).not.toHaveBeenCalled()
  })
  it('paging keeps the selection, a new query clears it', async () => {
    const items = vi.spyOn(svc, 'items').mockResolvedValue(pageOf([item('a')], { total: 120 }))
    show(ItemBrowser, { query: { sort: 'size' } })
    await flushPromises()
    await w!.find('[role="checkbox"]').trigger('click')
    await w!.find('[aria-label="Next page"]').trigger('click')
    await flushPromises()
    expect(items.mock.lastCall![0]).toMatchObject({ limit: 50, offset: 50 })
    expect(t('selection').exists()).toBe(true)
    await w!.setProps({ query: { sort: 'name' } })
    await flushPromises()
    expect(items.mock.lastCall![0]).toMatchObject({ sort: 'name', offset: 0 })
    expect(t('selection').exists()).toBe(false)
  })
  it('the library sends its search and category to Aureon', async () => {
    vi.useFakeTimers()
    const items = vi.spyOn(svc, 'items').mockResolvedValue(pageOf([item('a')], { categories: [{ id: 'models', label: 'Models', count: 3, bytes: null }] }))
    show(LibraryPane)
    await vi.advanceTimersByTimeAsync(0)
    expect(w!.find('[data-category="models"]').text()).toContain('3 · unknown')
    await w!.find('[data-category="models"]').trigger('click')
    await w!.find('input[type="search"]').setValue('llama')
    await vi.advanceTimersByTimeAsync(400)
    expect(items.mock.lastCall![0]).toMatchObject({ q: 'llama', category: 'models', sort: 'size', order: 'desc' })
  })
  it('duplicates: the last copy can’t be ticked', async () => {
    vi.spyOn(svc, 'duplicates').mockResolvedValue({ groups: [{ sha256: 's', bytes: GIB, wasted_bytes: GIB, items: [item('a'), item('b')] }], scanned_at: soon(-1e4), partial: true })
    show(DuplicatesPane)
    await flushPromises()
    const [a, b] = w!.findAll('[role="checkbox"]')
    await a.trigger('click')
    expect(b.attributes('disabled')).toBeDefined()
    expect(w!.text()).toContain('Keep at least one copy')
    expect(t('dup-scan').text()).toContain('Only part of the files')
  })
  it('trash: expired items are offered, and deleting goes through the dialog', async () => {
    const x = { name: 'old', original_path: '/old', disk: 'ssd' as const, bytes: null, deleted_at: soon(-9e8), deleted_by: 'admin' }
    vi.spyOn(svc, 'trash').mockResolvedValue({ items: [{ ...x, id: 't1', expires_at: soon(-1e6), expired: true }, { ...x, id: 't2', expires_at: soon(1e8), expired: false }], total_bytes: null, retention_days: 7 })
    show(TrashPane)
    await flushPromises()
    expect(w!.find('[data-trash="t1"]').text()).toContain('SSD')
    await t('pick-expired').trigger('click')
    await w!.find('[data-action="purge"]').trigger('click')
    expect(useUi().props.storageAction).toEqual({ action: 'purge', ids: ['t1'] })
  })
  it('history compares the estimate with what was measured', async () => {
    vi.spyOn(svc, 'operations').mockResolvedValue([opOf({ state: 'done', actual_bytes: GIB }), opOf({ id: 'op-2', state: 'failed' })])
    show(HistoryPane)
    await flushPromises()
    const rows = w!.findAll('[data-test="freed"]').map((r) => r.text())
    expect(rows[0]).toMatch(/Estimated 2\.0 GiB · Freed\s*1\.0 GiB/)
    expect(rows[1]).toMatch(/Freed\s*unknown/)
  })
})

describe('item preview', () => {
  it('shows text as text, never as markup', async () => {
    vi.spyOn(svc, 'previewText').mockResolvedValue('<img src=x onerror=alert(1)>')
    show(StorageItemDialog, { item: item('a', { preview: 'text' }) })
    await flushPromises()
    expect(t('text-preview').text()).toBe('<img src=x onerror=alert(1)>')
    expect(w!.find('img').exists()).toBe(false)
  })
  it('says so when a file can’t be shown', async () => {
    show(StorageItemDialog, { item: item('a', { preview: 'image' }) })
    expect(w!.find('img').attributes('src')).toBe('/api/v1/storage/items/a/preview')
    await w!.find('img').trigger('error')
    expect(t('preview-failed').exists()).toBe(true)
  })
})

describe('the page', () => {
  const as = (role: 'admin' | 'user') => (useAuth().user = { email: 'x@example.com', role, last: '' })
  it('is for admins only and asks Aureon nothing otherwise', async () => {
    const read = vi.spyOn(svc, 'overview')
    as('user')
    show(StoragePage)
    await flushPromises()
    expect(t('blocked').text()).toContain('Only an admin')
    expect(read).not.toHaveBeenCalled()
  })
  it('a server without the routes shows "Needs a server update"', async () => {
    vi.spyOn(svc, 'overview').mockRejectedValue(new ApiError(404, 'x', 'needs_update'))
    as('admin')
    show(StoragePage)
    await flushPromises()
    expect(t('blocked').text()).toContain('Needs a server update')
  })
  it('shows disks, unknown values, alerts and too little history plainly', async () => {
    vi.spyOn(svc, 'overview').mockResolvedValue(overviewOf({ history: [{ at: soon(-1e6), disk: 'ssd', used_bytes: GIB }] }))
    as('admin')
    show(StoragePage)
    await flushPromises()
    const ssd = w!.find('[data-disk="ssd"]')
    expect(ssd.find('[data-field="used"]').text()).toBe('80 GiB')
    expect(ssd.find('[data-field="reserved"]').text()).toBe('unknown')
    expect(ssd.text()).toContain('Health unknown')
    expect(w!.findAll('[data-consumer]').map((x) => [x.attributes('data-consumer'), x.find('[data-test="consumer-size"]').text()])).toEqual([['m', '5.0 GiB'], ['u', 'unknown']])
    expect(t('alerts').text()).toContain('Getting full')
    expect(w!.find('[data-growth="ssd"]').text()).toContain('Not enough history yet')
  })
  it.each([
    ['stale', 7200, 'The last scan was 2 h ago'],
    ['missing', null, 'isn’t running'],
  ] as const)('says when the agent is %s', async (state, age_seconds, text) => {
    vi.spyOn(svc, 'overview').mockResolvedValue(overviewOf({ agent: { state, age_seconds, generated_at: null } }))
    as('admin')
    show(StoragePage)
    await flushPromises()
    expect(t('agent-note').text()).toContain(text)
  })
  it('checks the thresholds before saving them', async () => {
    vi.spyOn(svc, 'overview').mockResolvedValue(overviewOf())
    const save = vi.spyOn(svc, 'saveConfig').mockImplementation(async (c) => c)
    as('admin')
    show(StoragePage)
    await flushPromises()
    await t('critical').setValue(70)
    expect(t('save-config').attributes('disabled')).toBeDefined()
    expect(w!.text()).toContain('Critical must be above')
    await t('critical').setValue(95)
    await w!.findAll('form').at(-1)!.trigger('submit')
    await flushPromises()
    expect(save).toHaveBeenCalledWith({ warn_percent: 80, critical_percent: 95, retention_days: 30 })
  })
})

describe('folders', () => {
  const dir = (id: string, folder: string | null, x: Partial<StorageItem> = {}) => item(id, { name: id, kind: 'dir', preview: null, media_type: null, folder, files: 3, root: 'gen', ...x })
  const level = (x: Partial<StorageFolderPage> = {}): StorageFolderPage => ({ root: null, label: 'Generated', path: '', current: null, folders: [], items: [], total: 0, shortcuts: [], truncated: false, ...x })

  it('goes from the libraries into a folder and back up', async () => {
    const read = vi.spyOn(svc, 'folder').mockImplementation(async (root, path) =>
      root ? level({ root, path, current: dir('gen', path ?? ''), folders: path ? [] : [dir('clips', 'clips')], items: path ? [item('a', { root: 'gen' })] : [], total: path ? 1 : 0 }) : level({ folders: [dir('gen', '', { protected: true, actions: [] })] }),
    )
    show(FoldersPane)
    await flushPromises()
    await w!.find('[data-item="gen"] button.body').trigger('click')
    await flushPromises()
    await w!.find('[data-item="clips"] button.body').trigger('click')
    await flushPromises()
    expect(read.mock.calls.map((c) => [c[0], c[1]])).toEqual([[undefined, undefined], ['gen', ''], ['gen', 'clips']])
    expect(w!.find('[data-item="a"]').exists()).toBe(true)
    expect(w!.find('[data-crumb=""]').text()).toBe('Generated')
    await t('up').trigger('click')
    expect(useStorage().folder).toEqual({ root: 'gen', path: '' })
    await flushPromises()
    await t('up').trigger('click')
    expect(useStorage().folder).toBe(null)
  })
  it('opens a shortcut, and a file opens its preview', async () => {
    const ui = useUi()
    vi.spyOn(svc, 'folder').mockImplementation(async (root) => (root ? level({ root, path: 'voice', current: dir('voice', 'voice'), items: [item('a')], total: 1 }) : level({ shortcuts: [{ label: 'Pronunciation library', root: 'aq', path: 'voice' }] })))
    show(FoldersPane)
    await flushPromises()
    await w!.find('[data-shortcut="voice"]').trigger('click')
    await flushPromises()
    expect(useStorage().folder).toEqual({ root: 'aq', path: 'voice' })
    await w!.find('[data-item="a"] button.body').trigger('click')
    expect(ui.isOpen('storageItem')).toBe(true)
  })
  it('sends a folder to the review dialog, and never offers a protected one', async () => {
    useStorage().folder = { root: 'gen', path: '' }
    vi.spyOn(svc, 'folder').mockResolvedValue(level({ root: 'gen', current: dir('gen', ''), folders: [dir('ok', 'ok'), dir('no', 'no', { protected: true, protect_reason: 'Contains a protected file', actions: [] })] }))
    const request = vi.spyOn(useStorage(), 'request')
    show(FoldersPane)
    await flushPromises()
    expect(w!.find('[data-item="no"] [data-test="lock"]').exists()).toBe(true)
    await t('select-all').trigger('click')
    await w!.find('[data-action="trash"]').trigger('click')
    expect(request).toHaveBeenCalledWith('trash', ['ok'])
  })
})
