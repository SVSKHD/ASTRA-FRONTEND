<script setup lang="ts">
/**
 * Approval of one version for named accounts. It posts nothing. After approving, the screen shows
 * Studio's own record of what may be posted, not the form that asked for it.
 */
import { computed, reactive, ref, watch } from 'vue'
import CheckBox from '@/components/ui/CheckBox.vue'
import MenuSelect from '@/components/ui/MenuSelect.vue'
import SegmentedControl from '@/components/ui/SegmentedControl.vue'
import { idle, load, loading, type LoadState } from '@/features/observatory/contracts'
import StateBox from '@/features/storage/StateBox.vue'
import { studioService, type StudioAccount, type StudioDestination, type StudioProject, type StudioRevision } from '@/services/studio'
import { useUi } from '@/stores/ui'
import ArtifactView from './ArtifactView.vue'
import { PLATFORM, platformLabel, usesVideo } from './artifact'
import { errorCode, errorText, fmtTime, isUnknownOutcome, roleLabel } from './format'
import { useStudioGate } from './gate'
import { useStudio } from './store'

const props = defineProps<{ project: StudioProject }>()
const st = useStudio()
const gate = useStudioGate()
const ui = useUi()
const canApprove = computed(() => gate.can(props.project.brand_id, 'approve') && props.project.state === 'active')
const unsavedText = computed(() => !!st.draftOf(props.project))

interface Choice {
  on: boolean
  type: string
  own: boolean
  title: string
  caption: string
  media: string[]
  kids: '' | 'yes' | 'no'
  privacy: string | null
  ai: string
  feed: string
}
const open = ref(false)
const data = ref<LoadState<{ accounts: StudioAccount[]; revision: StudioRevision }>>(idle())
const choices = reactive<Record<string, Choice>>({})
const videoId = ref<string | null>(null)
const busy = ref(false)
const err = ref('')
/** Studio's words about failed checks; approving anyway is a second, explicit step */
const failed = ref('')
const accept = ref(false)
const moved = ref(false)

const ready = computed(() => (data.value.status === 'ready' ? data.value.data : null))
const accounts = computed(() => ready.value?.accounts ?? [])
/** exports of exactly this version */
const exports = computed(() => props.project.assets.filter((a) => a.role === 'export' && a.available && !!a.visual_hash && a.visual_hash === ready.value?.revision.visual_hash))
const original = computed(() => (props.project.render_required ? null : props.project.assets.find((a) => a.id === props.project.video_asset_id && a.available) ?? null))
const videos = computed(() => [...(original.value ? [original.value] : []), ...exports.value.filter((a) => a.id !== original.value?.id)])
const pictures = computed(() => props.project.assets.filter((a) => a.available && a.media_type.startsWith('image/')))

let turn = 0
async function read() {
  const mine = ++turn
  const { brand_id, id, current_revision } = props.project
  if (!ready.value) data.value = loading()
  const next = await load(async () => {
    const [accounts, revision] = await Promise.all([studioService.accounts(brand_id), studioService.revision(brand_id, id, current_revision)])
    return { accounts, revision }
  })
  if (mine !== turn) return
  data.value = next
  for (const a of accounts.value) choices[a.id] ??= { on: false, type: PLATFORM[a.platform].types[0], own: false, title: '', caption: '', media: [], kids: '', privacy: null, ai: '', feed: '' }
  if (!videos.value.some((v) => v.id === videoId.value)) videoId.value = videos.value[0]?.id ?? null
}
function start() {
  open.value = true
  err.value = failed.value = ''
  accept.value = moved.value = false
  void read()
}
// what is being looked at must be what gets approved
watch(
  () => props.project.current_revision,
  () => {
    if (!open.value) return
    moved.value = true
    failed.value = ''
    accept.value = false
    void read()
  },
)

const picked = computed(() => accounts.value.filter((a) => choices[a.id]?.on && a.status === 'connected'))
const needsPictures = (type: string) => type === 'image' || type === 'carousel'
const isVideoPost = (c: Choice) => usesVideo(c.type) && !c.media.length
const needsVideo = computed(() => picked.value.some((a) => isVideoPost(choices[a.id])))
/** what is still missing, in words */
const missing = computed(() => {
  if (!picked.value.length) return 'Choose at least one account.'
  if (needsVideo.value && !videoId.value) return 'Export this version first. A video post needs its finished video.'
  for (const a of picked.value) {
    const c = choices[a.id]
    if (needsPictures(c.type) && !c.media.length) return `Choose the ${c.type === 'image' ? 'picture' : 'pictures'} for ${a.username}.`
    if (c.type === 'image' && c.media.length > 1) return `Choose one picture for ${a.username}.`
    if (a.platform === 'youtube' && !c.kids) return `Say whether the video for ${a.username} is made for kids.`
    if (a.platform === 'youtube' && !c.privacy) return `Choose who can see the video on ${a.username}.`
  }
  return ''
})
const can = computed(() => !!ready.value && ready.value.revision.number === props.project.current_revision && !missing.value && !unsavedText.value && !busy.value && (!failed.value || accept.value))

function setType(c: Choice, type: string) {
  c.type = type
  if (!needsPictures(type) && type !== 'story') c.media = []
}
function ownText(c: Choice, on: boolean) {
  c.own = on
  if (on && !c.title && !c.caption) Object.assign(c, { title: props.project.title, caption: props.project.caption })
}
const toggle = (c: Choice, id: string) => (c.media = c.media.includes(id) ? c.media.filter((x) => x !== id) : [...c.media, id])

function destination(a: StudioAccount): StudioDestination {
  const c = choices[a.id]
  const options: Record<string, string | boolean> = {}
  if (a.platform === 'youtube') {
    options.made_for_kids = c.kids === 'yes'
    options.privacy = c.privacy ?? ''
    if (c.ai) options.synthetic_media = c.ai === 'yes'
  }
  if (a.platform === 'instagram' && c.type === 'reel' && c.feed) options.share_to_feed = c.feed === 'yes'
  return { account_id: a.id, post_type: c.type as StudioDestination['post_type'], media_asset_ids: c.media, options, ...(c.own && { title: c.title, caption: c.caption }) }
}
async function approve() {
  if (!can.value || !ready.value) return
  busy.value = true
  err.value = ''
  try {
    await st.approve(props.project, {
      revision: ready.value.revision.number,
      ...(needsVideo.value && { video_asset_id: videoId.value }),
      destinations: picked.value.map(destination),
      accept_failed_checks: !!failed.value && accept.value,
    })
    open.value = false
    failed.value = ''
    ui.toast('Approved')
  } catch (e) {
    if (errorCode(e) === 'checks_failed') {
      failed.value = errorText(e)
      accept.value = false
    } else if (errorCode(e) === 'revision_conflict') moved.value = true
    else err.value = isUnknownOutcome(e) ? 'Aureon did not answer. If the approval was stored, it shows here after loading the project again.' : errorText(e)
  } finally {
    busy.value = false
  }
}

const sure = ref(false)
async function withdraw() {
  const a = props.project.approval
  if (!a || busy.value) return
  busy.value = true
  err.value = ''
  try {
    await st.withdraw(props.project, a)
    ui.toast('Approval withdrawn')
  } catch (e) {
    err.value = errorText(e)
  } finally {
    busy.value = sure.value = false
  }
}
const STATUS: Record<string, string> = { needs_reconnect: 'has to be connected again', disconnected: 'disconnected' }
const YES_NO = [{ k: 'yes' as const, l: 'Yes' }, { k: 'no' as const, l: 'No' }]
const kids = YES_NO as { k: Choice['kids']; l: string }[]
const PRIVACY = [{ value: 'public', label: 'Everyone' }, { value: 'unlisted', label: 'People with the link' }, { value: 'private', label: 'Only you' }]
const MAYBE = [{ value: '', label: 'Not stated' }, { value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }]
</script>

<template>
  <section class="flex flex-col gap-3" aria-label="Approval" data-test="approval">
    <span class="label">Approval</span>

    <!-- approved: Studio's record -->
    <template v-if="project.approval">
      <p class="m-0 flex gap-1.5 text-[.9em]" role="status" data-test="approved"><span class="ms text-[20px]" style="color: var(--ok)" aria-hidden="true">verified</span><span>Version {{ project.approval.revision }} was approved on {{ fmtTime(project.approval.approved_at) }}. This is exactly what may be posted. Nothing has been posted by approving.</span></p>
      <ArtifactView :approval="project.approval" :project="project" />
      <div v-if="canApprove" class="flex flex-wrap items-center gap-2">
        <button v-if="!sure" type="button" class="btn btn-quiet" data-test="withdraw" @click="sure = true">Withdraw approval</button>
        <template v-else>
          <span class="text-[.88em]">Posts of this approval that weren’t sent yet are cancelled.</span>
          <button type="button" class="btn btn-danger" :disabled="busy" data-test="withdraw-sure" @click="withdraw">Withdraw</button>
          <button type="button" class="btn btn-quiet" @click="sure = false">Keep it</button>
        </template>
      </div>
      <span v-if="err" role="alert" class="text-[.86em] text-bad" data-test="approval-error">{{ err }}</span>
    </template>

    <p v-else-if="!canApprove" class="m-0 text-[.88em] text-text2" data-test="not-approved">Version {{ project.current_revision }} isn’t approved.</p>

    <div v-else-if="!open" class="flex flex-wrap items-center gap-2.5">
      <span class="text-[.88em] text-text2">Version {{ project.current_revision }} isn’t approved.</span>
      <button type="button" class="btn btn-quiet" data-test="start-approval" @click="start">Approve for posting…</button>
    </div>

    <!-- choosing -->
    <StateBox v-else :state="data" what="the accounts" empty="" @retry="read">
      <p v-if="moved" class="m-0 text-[.88em] text-warn" role="alert" data-test="moved">The project changed. You are now looking at version {{ project.current_revision }}. Check it before you approve.</p>
      <p v-if="!accounts.length" class="m-0 text-[.88em]" data-test="no-accounts">No social account is connected to this brand, so nothing can be approved for posting yet.</p>
      <ul class="m-0 flex list-none flex-col gap-2 p-0">
        <li v-for="a in accounts" :key="a.id" class="flex flex-col gap-3 rounded-r2 border border-sep px-3 py-2.5" data-test="account">
          <CheckBox v-model="choices[a.id].on" :disabled="a.status !== 'connected'"><span class="font-[620]">{{ platformLabel(a.platform) }} · {{ a.username }}</span><span v-if="STATUS[a.status]" class="text-text2"> · {{ STATUS[a.status] }}</span></CheckBox>
          <div v-if="choices[a.id].on && a.status === 'connected'" class="flex flex-col gap-3 text-[.92em]">
            <div class="grid gap-3 sm:grid-cols-2">
              <div class="flex flex-col gap-1.5"><span class="label">Post as</span><MenuSelect :model-value="choices[a.id].type" :options="PLATFORM[a.platform].types.map((t) => ({ value: t, label: t[0].toUpperCase() + t.slice(1) }))" label="Post as" @update:model-value="setType(choices[a.id], $event)" /></div>
              <div v-if="a.platform === 'instagram' && choices[a.id].type === 'reel'" class="flex flex-col gap-1.5"><span class="label">Share to feed</span><MenuSelect v-model="choices[a.id].feed" :options="MAYBE" label="Share to feed" /></div>
              <template v-if="a.platform === 'youtube'">
                <div class="flex flex-col gap-1.5"><span class="label">Who can see it</span><MenuSelect v-model="choices[a.id].privacy" :options="PRIVACY" label="Who can see it" /></div>
                <div class="flex flex-col gap-1.5"><span class="label">Made for kids?</span><SegmentedControl v-model="choices[a.id].kids" :options="kids" label="Made for kids" data-test="kids" /></div>
                <div class="flex flex-col gap-1.5"><span class="label">Made or altered with AI</span><MenuSelect v-model="choices[a.id].ai" :options="MAYBE" label="Made or altered with AI" /></div>
              </template>
            </div>
            <div v-if="needsPictures(choices[a.id].type)" class="flex flex-col gap-1.5" role="group" :aria-label="`Pictures for ${a.username}`">
              <span class="label">Pictures, in the order you choose them</span>
              <p v-if="!pictures.length" class="m-0 text-text2">This project has no pictures.</p>
              <CheckBox v-for="m in pictures" :key="m.id" :model-value="choices[a.id].media.includes(m.id)" data-test="picture" @update:model-value="toggle(choices[a.id], m.id)">{{ roleLabel(m.role) }} · {{ m.id }}<template v-if="choices[a.id].media.includes(m.id)"> · {{ choices[a.id].media.indexOf(m.id) + 1 }}</template></CheckBox>
            </div>
            <CheckBox :model-value="choices[a.id].own" data-test="own-text" @update:model-value="ownText(choices[a.id], $event)">Different text for this account</CheckBox>
            <template v-if="choices[a.id].own">
              <label class="flex flex-col gap-1.5"><span class="label">Title</span><input v-model="choices[a.id].title" class="field" maxlength="200" /></label>
              <label class="flex flex-col gap-1.5"><span class="label">Caption</span><textarea v-model="choices[a.id].caption" class="field !h-auto py-2.5" rows="4" maxlength="10000" /></label>
            </template>
          </div>
        </li>
      </ul>
      <div v-if="needsVideo && videos.length > 1" class="flex flex-col gap-1.5"><span class="label">Video</span><MenuSelect v-model="videoId" :options="videos.map((v) => ({ value: v.id, label: `${roleLabel(v.role)} · ${v.id}` }))" label="Video" /></div>
      <div v-if="failed" class="flex flex-col gap-2 rounded-r2 px-3 py-2.5 text-[.9em]" style="background: color-mix(in oklch, var(--bad) 10%, transparent)" role="alert" data-test="checks-failed">
        <span class="font-[620] text-bad">{{ failed }}</span>
        <CheckBox v-model="accept" data-test="accept-failed">Approve although these checks failed. This is recorded.</CheckBox>
      </div>
      <p v-if="unsavedText" class="m-0 text-[.88em] text-warn" data-test="unsaved-text">Save or discard your text changes first. Only the saved version can be approved.</p>
      <p v-else-if="missing && accounts.length" class="m-0 text-[.88em] text-text2" data-test="missing">{{ missing }}</p>
      <span v-if="err" role="alert" class="text-[.86em] text-bad" data-test="approval-error">{{ err }}</span>
      <div class="flex flex-wrap justify-end gap-2">
        <button type="button" class="btn btn-quiet" @click="open = false">Close</button>
        <button v-if="accounts.length" type="button" class="btn" :class="failed ? 'btn-danger' : 'btn-primary'" :disabled="!can" data-test="approve" @click="approve">{{ busy ? 'Approving…' : failed ? 'Approve anyway' : `Approve version ${project.current_revision}` }}</button>
      </div>
    </StateBox>
  </section>
</template>
