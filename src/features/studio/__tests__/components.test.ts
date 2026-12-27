/** Studio screens: rights, no access, conflicts, and an approval that shows Studio's own record. */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { ApiError } from '@/api/client'
import AppHeader from '@/components/shell/AppHeader.vue'
import { vRoving } from '@/interaction/roving'
import { studioService as svc, type StudioProject } from '@/services/studio'
import { useAuth } from '@/stores/auth'
import { useUi } from '@/stores/ui'
import AccessPane from '../AccessPane.vue'
import StudioPage from '../StudioPage.vue'
import { useStudioGate } from '../gate'
import { useStudioRoute } from '../route'
import { useStudio } from '../store'
import { ME, accountOf, approvalOf, assetOf, brandOf, grantOf, jobOf, projectOf, revisionOf, summaryOf } from './fixtures'

let w: VueWrapper | undefined
const show = (c: unknown) => (w = mount(c as never, { attachTo: document.body, global: { directives: { roving: vRoving } } } as never) as unknown as VueWrapper)
const t = (n: string) => w!.find(`[data-test="${n}"]`)
const click = async (n: string) => {
  await t(n).trigger('click')
  await flushPromises()
}
/** answer an app menu */
const choose = async (n: string, label: string) => {
  await t(n).trigger('click')
  useUi().menu!.items.find((i) => i.label === label)!.run!()
  await flushPromises()
}
const as = (role: 'admin' | 'user') => (useAuth().user = { id: ME, email: 'me@example.com', role, last: '' })

let project: StudioProject
beforeEach(() => {
  setActivePinia(createPinia())
  as('user')
  project = projectOf()
  vi.spyOn(svc, 'jobs').mockResolvedValue([])
  vi.spyOn(svc, 'brands').mockResolvedValue([brandOf()])
  vi.spyOn(svc, 'projects').mockResolvedValue({ items: [summaryOf()], next_cursor: null })
  vi.spyOn(svc, 'project').mockImplementation(async () => project)
  vi.spyOn(svc, 'accounts').mockResolvedValue([accountOf()])
  vi.spyOn(svc, 'revision').mockImplementation(async (_b, _p, n) => revisionOf({ number: n }))
  useStudioRoute().place.value = { view: 'list' }
})
afterEach(() => {
  useStudio().reset()
  w?.unmount()
  w = undefined
  useStudioRoute().place.value = null
  history.replaceState(null, '', '/')
  vi.restoreAllMocks()
})
async function openProject() {
  useStudioRoute().place.value = { view: 'project', brand: 'motiondozze', id: 'p1' }
  show(StudioPage)
  await flushPromises()
}

describe('the menu entry', () => {
  const entry = async () => {
    show(AppHeader)
    await flushPromises()
    await w!.find('[aria-label="More"]').trigger('click')
    return useUi().menu!.items.some((i) => i.label === 'Studio')
  }
  it('is hidden before Aureon answered, and when it has no Studio', async () => {
    expect(await entry()).toBe(false)
    vi.spyOn(svc, 'brands').mockRejectedValue(new ApiError(404, 'x', 'needs_update'))
    await useStudioGate().probe()
    w!.unmount()
    expect(await entry()).toBe(false)
  })
  it('is hidden when asking fails', async () => {
    vi.spyOn(svc, 'brands').mockRejectedValue(new TypeError('offline'))
    await useStudioGate().probe()
    expect(await entry()).toBe(false)
  })
  it('is there once Aureon lists the brands, also an empty list', async () => {
    vi.spyOn(svc, 'brands').mockResolvedValue([])
    await useStudioGate().probe()
    expect(await entry()).toBe(true)
  })
})

describe('without access', () => {
  it('a person is told to ask an administrator', async () => {
    vi.spyOn(svc, 'brands').mockResolvedValue([])
    show(StudioPage)
    await flushPromises()
    expect(t('blocked').text()).toContain('Ask an administrator for access')
    expect(t('give-access').exists()).toBe(false)
    expect(svc.projects).not.toHaveBeenCalled()
  })
  it('an administrator gets the access page', async () => {
    as('admin')
    vi.spyOn(svc, 'brands').mockResolvedValue([])
    vi.spyOn(svc, 'grants').mockResolvedValue([])
    show(StudioPage)
    await flushPromises()
    await click('give-access')
    expect(location.pathname).toBe('/studio/access')
    expect(t('give-form').exists()).toBe(true)
  })
  it('the access page is closed to others', async () => {
    const grants = vi.spyOn(svc, 'grants')
    useStudioRoute().place.value = { view: 'access' }
    show(StudioPage)
    await flushPromises()
    expect(t('blocked').text()).toContain('Admins only')
    expect(grants).not.toHaveBeenCalled()
  })
  it('a project of another brand stays closed', async () => {
    useStudioRoute().place.value = { view: 'project', brand: 'svskhd', id: 'p1' }
    show(StudioPage)
    await flushPromises()
    expect(t('blocked').text()).toContain('No access to this brand')
    expect(svc.project).not.toHaveBeenCalled()
  })
  it('an Aureon without Studio says so', async () => {
    vi.spyOn(svc, 'brands').mockRejectedValue(new ApiError(404, 'Studio needs an Aureon update', 'needs_update'))
    show(StudioPage)
    await flushPromises()
    expect(t('blocked').text()).toContain('Needs a server update')
  })
})

describe('the project list', () => {
  it('pages with the cursor', async () => {
    const list = vi.spyOn(svc, 'projects').mockResolvedValueOnce({ items: [summaryOf()], next_cursor: 'c2' }).mockResolvedValue({ items: [summaryOf(), summaryOf({ id: 'p2' })], next_cursor: null })
    show(StudioPage)
    await flushPromises()
    list.mockClear()
    await click('more')
    expect(list).toHaveBeenCalledWith('motiondozze', { state: 'active', cursor: 'c2' })
    expect(w!.findAll('[data-test="project"]')).toHaveLength(2)
    expect(t('more').exists()).toBe(false)
  })
  it('view only: nothing to create or import', async () => {
    vi.spyOn(svc, 'brands').mockResolvedValue([brandOf({ capabilities: ['view'] })])
    show(StudioPage)
    await flushPromises()
    expect(t('project').exists()).toBe(true)
    expect([t('open-new').exists(), t('open-import').exists()]).toEqual([false, false])
  })
  it('creates a project and opens it', async () => {
    const create = vi.spyOn(svc, 'createProject').mockResolvedValue({ created: true, project_id: 'p1', revision: revisionOf() })
    show(StudioPage)
    await flushPromises()
    await click('open-new')
    await t('new-title').setValue('  Arms  ')
    await t('new-form').trigger('submit')
    await flushPromises()
    expect(create).toHaveBeenCalledWith('motiondozze', { title: 'Arms', aspect: '9:16', fps: 30, brief: '' })
    expect(location.pathname).toBe('/studio/p/motiondozze/p1')
  })
  it('a create without an answer says to look first', async () => {
    vi.spyOn(svc, 'createProject').mockRejectedValue(new TypeError('Failed to fetch'))
    show(StudioPage)
    await flushPromises()
    await click('open-new')
    await t('new-title').setValue('Arms')
    await t('new-form').trigger('submit')
    await flushPromises()
    expect(t('form-error').text()).toContain('may exist already')
    expect((t('new-title').element as HTMLInputElement).value).toBe('Arms')
  })
  it('a job with an unknown outcome says so and offers no repeat', async () => {
    vi.spyOn(svc, 'jobs').mockResolvedValue([jobOf({ kind: 'creative', status: 'needs_review', error: 'The provider did not answer.' })])
    show(StudioPage)
    await flushPromises()
    expect(t('job-review').text()).toContain('not repeated')
    expect(t('job').text()).toContain('The provider did not answer.')
    expect(t('job').findAll('button').map((b) => b.text())).toEqual(['Hide'])
  })
})

describe('a project', () => {
  it('plays the asset’s own address', async () => {
    await openProject()
    expect(t('player').attributes('src')).toBe(assetOf().url)
  })
  it('explains a missing file instead of an empty player', async () => {
    project = projectOf({ assets: [assetOf({ url: null, available: false, archived: true })] })
    await openProject()
    expect(t('player').exists()).toBe(false)
    expect(t('no-video').text()).toContain('archived')
  })
  it('view only: text to read, no fields, uploads or approval', async () => {
    vi.spyOn(svc, 'brands').mockResolvedValue([brandOf({ capabilities: ['view'] })])
    await openProject()
    expect(t('caption-read').text()).toBe('Three moves')
    expect(['title', 'choose-file', 'start-approval'].map((n) => t(n).exists())).toEqual([false, false, false])
  })
  it('an archived project is read-only for everybody', async () => {
    project = projectOf({ state: 'archived' })
    await openProject()
    expect(['title', 'choose-file', 'start-approval'].map((n) => t(n).exists())).toEqual([false, false, false])
  })
  it('warns before a save that ends the approval', async () => {
    project = projectOf({ approval: approvalOf() })
    await openProject()
    expect(t('ends-approval').exists()).toBe(false)
    await t('caption').setValue('Other')
    expect(t('ends-approval').text()).toContain('ends the approval')
    expect(t('save-text').text()).toBe('Save and end approval')
  })
  it('revision_conflict: both texts on screen, saving waits for a decision', async () => {
    await openProject()
    await t('caption').setValue('Mine')
    const save = vi.spyOn(svc, 'revise').mockRejectedValue(new ApiError(409, 'x', 'revision_conflict'))
    project = projectOf({ caption: 'Theirs', current_revision: 4 })
    await click('save-text')
    expect((t('caption').element as HTMLTextAreaElement).value).toBe('Mine')
    expect(t('their-caption').text()).toBe('Theirs')
    expect(t('save-text').attributes('disabled')).toBeDefined()
    await click('keep-mine')
    expect(t('conflict').exists()).toBe(false)
    expect((t('caption').element as HTMLTextAreaElement).value).toBe('Mine')
    expect(save).toHaveBeenCalledTimes(1)
    await click('discard')
    expect((t('caption').element as HTMLTextAreaElement).value).toBe('Theirs')
  })
})

describe('approval', () => {
  const box = (n = 0) => w!.findAll('[data-test="account"] [role="checkbox"]')[n]
  it('shows what Studio stored, per destination', async () => {
    const send = vi.spyOn(svc, 'approve').mockResolvedValue(approvalOf())
    await openProject()
    await click('start-approval')
    expect(t('approve').attributes('disabled')).toBeDefined()
    await box().trigger('click')
    await click('approve')
    expect(send).toHaveBeenCalledWith('motiondozze', 'p1', {
      revision: 3, video_asset_id: 'original_video', accept_failed_checks: false,
      destinations: [{ account_id: accountOf().id, post_type: 'reel', media_asset_ids: [], options: {} }],
    })
    const d = w!.findAll('[data-test="artifact-destination"]')
    expect(d).toHaveLength(2)
    expect(d[0].text()).toContain('Instagram · motiondozze · reel')
    // the record's caption, not the form's
    expect(d[0].find('[data-test="artifact-caption"]').text()).toBe('Stored caption')
    expect(d[0].find('[data-test="artifact-video"]').text()).toContain('aaaaaaaaaaaa')
    expect(d[1].find('[data-test="artifact-title"]').text()).toBe('Leg day #shorts')
    expect(d[1].find('[data-test="artifact-option-made_for_kids"]').text()).toBe('No')
    expect(d[1].find('[data-test="artifact-option-privacy"]').text()).toBe('private')
  })
  it('an unknown record is shown raw', async () => {
    project = projectOf({ approval: approvalOf({ artifact: { version: 2, targets: ['somewhere'] } }) })
    await openProject()
    expect(t('artifact').exists()).toBe(false)
    expect(t('artifact-raw').text()).toContain('somewhere')
  })
  it('YouTube: made for kids is asked, never chosen for the person', async () => {
    vi.spyOn(svc, 'accounts').mockResolvedValue([accountOf({ platform: 'youtube', username: 'MD Fitness' })])
    const send = vi.spyOn(svc, 'approve').mockResolvedValue(approvalOf())
    await openProject()
    await click('start-approval')
    await box().trigger('click')
    expect(t('kids').findAll('[aria-checked="true"]')).toHaveLength(0)
    expect(t('missing').text()).toContain('made for kids')
    await t('kids').findAll('button')[1].trigger('click')
    expect(t('missing').text()).toContain('who can see')
    await w!.find('[aria-label^="Who can see it"]').trigger('click')
    useUi().menu!.items[2].run!()
    await flushPromises()
    await click('approve')
    expect(send.mock.calls[0][2].destinations[0].options).toEqual({ made_for_kids: false, privacy: 'private' })
  })
  it('failed checks need a second, explicit yes', async () => {
    const send = vi.spyOn(svc, 'approve').mockRejectedValueOnce(new ApiError(409, 'The video failed: black_frames.', 'checks_failed')).mockResolvedValue(approvalOf())
    await openProject()
    await click('start-approval')
    await box().trigger('click')
    await click('approve')
    expect(t('checks-failed').text()).toContain('black_frames')
    expect(t('approve').attributes('disabled')).toBeDefined()
    await click('accept-failed')
    await click('approve')
    expect(send.mock.calls.map((c) => c[2].accept_failed_checks)).toEqual([false, true])
  })
  it('an edited version without its export cannot be approved as a video', async () => {
    project = projectOf({ render_required: true })
    await openProject()
    await click('start-approval')
    await box().trigger('click')
    expect(t('missing').text()).toContain('Export this version first')
    expect(t('approve').attributes('disabled')).toBeDefined()
  })
  it('uses the export of exactly this version', async () => {
    project = projectOf({ render_required: true, assets: [assetOf(), assetOf({ id: 'old', role: 'export', visual_hash: 'o'.repeat(64) }), assetOf({ id: 'now', role: 'export', visual_hash: 'v'.repeat(64) })] })
    const send = vi.spyOn(svc, 'approve').mockResolvedValue(approvalOf())
    await openProject()
    await click('start-approval')
    await box().trigger('click')
    await click('approve')
    expect(send.mock.calls[0][2].video_asset_id).toBe('now')
  })
  it('unsaved text blocks it', async () => {
    await openProject()
    await click('start-approval')
    await box().trigger('click')
    await t('caption').setValue('Not saved')
    expect(t('unsaved-text').exists()).toBe(true)
    expect(t('approve').attributes('disabled')).toBeDefined()
  })
  it('withdrawing asks once more', async () => {
    project = projectOf({ approval: approvalOf() })
    const end = vi.spyOn(svc, 'withdraw').mockResolvedValue(approvalOf({ status: 'withdrawn' }))
    await openProject()
    await click('withdraw')
    expect(end).not.toHaveBeenCalled()
    await click('withdraw-sure')
    expect(end).toHaveBeenCalledTimes(1)
    expect(t('approved').exists()).toBe(false)
  })
})

describe('access', () => {
  beforeEach(() => as('admin'))
  it('changes and removes a grant, each on purpose', async () => {
    vi.spyOn(svc, 'grants').mockResolvedValue([grantOf()])
    const set = vi.spyOn(svc, 'setGrant').mockResolvedValue(grantOf({ capabilities: ['view', 'edit'] }))
    const del = vi.spyOn(svc, 'removeGrant').mockResolvedValue()
    show(AccessPane)
    await flushPromises()
    expect(t('cap-view').attributes('disabled')).toBeDefined()
    await click('cap-edit')
    await click('save-grant')
    expect(set).toHaveBeenCalledWith('motiondozze', ME, ['view', 'edit'])
    await click('remove-grant')
    expect(del).not.toHaveBeenCalled()
    await click('remove-sure')
    expect(del).toHaveBeenCalledWith('motiondozze', ME)
  })
  it('the first administrator can give themselves access', async () => {
    vi.spyOn(svc, 'grants').mockResolvedValue([])
    const set = vi.spyOn(svc, 'setGrant').mockResolvedValue(grantOf())
    show(AccessPane)
    await flushPromises()
    await choose('person', 'me@example.com (you)')
    await choose('new-brand', 'SVSKHD')
    await click('new-approve')
    await t('give-form').trigger('submit')
    await flushPromises()
    expect(set).toHaveBeenCalledWith('svskhd', ME, ['view', 'approve'])
  })
  it('keeps an edit that was refused', async () => {
    vi.spyOn(svc, 'grants').mockResolvedValue([grantOf()])
    vi.spyOn(svc, 'setGrant').mockRejectedValue(new ApiError(403, 'Admin role required'))
    show(AccessPane)
    await flushPromises()
    await click('cap-edit')
    await click('save-grant')
    expect(t('grant').text()).toContain('Admin role required')
    expect(t('cap-edit').attributes('aria-checked')).toBe('true')
  })
})
