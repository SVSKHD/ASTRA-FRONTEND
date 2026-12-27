<script setup lang="ts">
/** A brand's projects, and the two ways to make one: empty, or from a finished folder on the server. */
import { computed, nextTick, reactive, ref, watch } from 'vue'
import SegmentedControl from '@/components/ui/SegmentedControl.vue'
import StateBox from '@/features/storage/StateBox.vue'
import SegTabs from '@/features/v4/SegTabs.vue'
import { studioService, type StudioProjectNew } from '@/services/studio'
import { useUi } from '@/stores/ui'
import JobList from './JobList.vue'
import { errorText, fmtTime, isUnknownOutcome } from './format'
import { useStudioGate } from './gate'
import { useStudioRoute } from './route'
import { useStudio } from './store'

const st = useStudio()
const gate = useStudioGate()
const ui = useUi()
const { go } = useStudioRoute()
const canEdit = computed(() => gate.can(st.brand, 'edit'))
// coming back to the list reads it again; the first read is already on its way when the brand is picked
if (!['idle', 'loading'].includes(st.projects.status)) void st.loadProjects()

const STATES = [{ k: 'active' as const, l: 'Active' }, { k: 'archived' as const, l: 'Archived' }]
const filter = computed({ get: () => st.filter, set: st.pickFilter })
const items = computed(() => (st.projects.status === 'ready' ? st.projects.data : []))
const noCover = reactive(new Set<string>())

// --- new project and import ---
const form = ref<'new' | 'import' | null>(null)
const formBox = ref<HTMLElement | null>(null)
const busy = ref(false)
const err = ref('')
const n = reactive({ title: '', aspect: '9:16' as StudioProjectNew['aspect'], fps: '30', brief: '' })
const folder = ref('')
const ASPECTS = (['9:16', '4:5', '1:1', '16:9'] as const).map((k) => ({ k, l: k }))
const fps = computed(() => Number(n.fps))
const newOk = computed(() => !!n.title.trim() && Number.isInteger(fps.value) && fps.value >= 1 && fps.value <= 120)
const folderOk = computed(() => /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/.test(folder.value.trim()))
async function show(which: 'new' | 'import') {
  form.value = form.value === which ? null : which
  err.value = ''
  await nextTick()
  formBox.value?.querySelector<HTMLElement>('input')?.focus()
}
watch(() => st.brand, () => ((form.value = null), (err.value = '')))

async function create() {
  if (!newOk.value || busy.value) return
  busy.value = true
  err.value = ''
  const brand = st.brand
  try {
    const made = await st.createProject({ title: n.title.trim(), aspect: n.aspect, fps: fps.value, brief: n.brief.trim() })
    Object.assign(n, { title: '', brief: '' })
    form.value = null
    void st.loadProjects()
    go({ view: 'project', brand, id: made.project_id })
  } catch (e) {
    // there is no key that would make a repeat safe: the person looks first
    if (isUnknownOutcome(e)) {
      err.value = 'Aureon did not answer, so the project may exist already. Look in the list before you try again.'
      void st.loadProjects()
    } else err.value = errorText(e)
  } finally {
    busy.value = false
  }
}
async function startImport() {
  if (!folderOk.value || busy.value) return
  busy.value = true
  err.value = ''
  try {
    await st.startImport(folder.value.trim())
    folder.value = ''
    form.value = null
    ui.toast('Import started')
  } catch (e) {
    err.value = isUnknownOutcome(e) ? 'Aureon did not answer. You can send it again: the same import never runs twice.' : errorText(e)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="flex flex-wrap items-center gap-2">
    <SegTabs v-model="filter" :options="STATES" label="Project state" />
    <div v-if="canEdit" class="ml-auto flex gap-2 max-sm:w-full max-sm:[&>*]:flex-1">
      <button type="button" class="btn btn-quiet" :aria-expanded="form === 'import'" data-test="open-import" @click="show('import')"><span class="ms text-[19px]" aria-hidden="true">drive_folder_upload</span>Import</button>
      <button type="button" class="btn btn-primary" :aria-expanded="form === 'new'" data-test="open-new" @click="show('new')"><span class="ms text-[19px]" aria-hidden="true">add</span>New project</button>
    </div>
  </div>

  <div v-if="form" ref="formBox" class="rounded-r2 border border-sep p-3.5">
    <form v-if="form === 'new'" class="flex flex-col gap-3" aria-label="New project" data-test="new-form" @submit.prevent="create">
      <label class="flex flex-col gap-1.5"><span class="label">Title</span><input v-model="n.title" class="field" maxlength="200" data-test="new-title" /></label>
      <div class="flex flex-wrap gap-3">
        <div class="flex min-w-[240px] flex-1 flex-col gap-1.5"><span class="label">Format</span><SegmentedControl v-model="n.aspect" :options="ASPECTS" label="Format" /></div>
        <label class="flex w-[130px] flex-col gap-1.5"><span class="label">Frames per second</span><input v-model="n.fps" class="field" inputmode="numeric" maxlength="3" data-test="new-fps" /></label>
      </div>
      <label class="flex flex-col gap-1.5"><span class="label">Brief (optional)</span><textarea v-model="n.brief" class="field !h-auto py-2.5" rows="3" maxlength="10000" /></label>
      <span v-if="err" role="alert" class="text-[.86em] text-bad" data-test="form-error">{{ err }}</span>
      <div class="flex justify-end gap-2"><button type="button" class="btn btn-quiet" @click="form = null">Close</button><button type="submit" class="btn btn-primary" :disabled="!newOk || busy" data-test="create">{{ busy ? 'Creating…' : 'Create' }}</button></div>
    </form>
    <form v-else class="flex flex-col gap-3" aria-label="Import a folder" data-test="import-form" @submit.prevent="startImport">
      <label class="flex flex-col gap-1.5"><span class="label">Folder name</span><input v-model="folder" class="field" maxlength="100" autocapitalize="off" autocomplete="off" spellcheck="false" aria-describedby="studio-folder-help" data-test="folder" /></label>
      <p id="studio-folder-help" class="m-0 text-[.84em] text-text2">A finished project folder of this brand on the Studio disk. Letters, digits, - and _ only.</p>
      <span v-if="err" role="alert" class="text-[.86em] text-bad" data-test="form-error">{{ err }}</span>
      <div class="flex justify-end gap-2"><button type="button" class="btn btn-quiet" @click="form = null">Close</button><button type="submit" class="btn btn-primary" :disabled="!folderOk || busy" data-test="import">{{ busy ? 'Sending…' : 'Import' }}</button></div>
    </form>
  </div>

  <JobList />

  <StateBox :state="st.projects" what="projects" :empty="st.filter === 'archived' ? 'No archived projects.' : 'No projects yet.'" @retry="st.loadProjects">
    <ul class="m-0 grid list-none grid-cols-2 gap-3 p-0 sm:grid-cols-3 lg:grid-cols-4" data-test="projects">
      <li v-for="p in items" :key="p.id">
        <button type="button" class="project" data-test="project" @click="go({ view: 'project', brand: p.brand_id, id: p.id })">
          <span class="cover">
            <img v-if="p.cover_asset_id && !noCover.has(p.id)" :src="studioService.coverUrl(p)!" alt="" loading="lazy" @error="noCover.add(p.id)" />
            <span v-else class="ms text-[34px] text-text3" aria-hidden="true">movie</span>
          </span>
          <span class="block truncate font-[620]">{{ p.title || 'Untitled' }}</span>
          <span class="block text-[.8em] text-text2">Version {{ p.current_revision }} · {{ fmtTime(p.updated_at) }}</span>
          <span v-if="p.render_required" class="block text-[.8em] text-warn">Needs an export</span>
        </button>
      </li>
    </ul>
    <div v-if="st.nextCursor" class="flex flex-col items-center gap-1.5">
      <button type="button" class="btn btn-quiet" :disabled="st.moreBusy" data-test="more" @click="st.loadMore">{{ st.moreBusy ? 'Loading…' : 'Show more' }}</button>
      <span v-if="st.moreError" role="alert" class="text-[.84em] text-bad">{{ st.moreError }}</span>
    </div>
  </StateBox>
</template>

<style scoped>
.project {
  display: flex;
  width: 100%;
  min-width: 0;
  flex-direction: column;
  gap: 3px;
  padding: 8px;
  border: 0;
  border-radius: var(--r2);
  background: var(--fill);
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.project:hover {
  background: var(--hover);
}
.cover {
  display: grid;
  aspect-ratio: 4 / 5;
  place-items: center;
  overflow: hidden;
  margin-bottom: 4px;
  border-radius: var(--r3);
  background: var(--fill);
}
.cover img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
</style>
