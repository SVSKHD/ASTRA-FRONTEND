<script setup lang="ts">
/**
 * Title and caption. Saving makes a new version of the project. When somebody else saved first,
 * nothing is overwritten: both texts are shown and the person decides.
 */
import { computed, ref } from 'vue'
import type { StudioProject } from '@/services/studio'
import { useUi } from '@/stores/ui'
import { errorCode, errorText, isUnknownOutcome } from './format'
import { useStudioGate } from './gate'
import { useStudio } from './store'

const props = defineProps<{ project: StudioProject }>()
const st = useStudio()
const gate = useStudioGate()
const ui = useUi()
const canEdit = computed(() => gate.can(props.project.brand_id, 'edit') && props.project.state === 'active')
const draft = computed(() => st.draftOf(props.project))
const title = computed({ get: () => draft.value?.title ?? props.project.title, set: (title) => st.editText(props.project, { title }) })
const caption = computed({ get: () => draft.value?.caption ?? props.project.caption, set: (caption) => st.editText(props.project, { caption }) })
/** the project moved on under an unsaved edit */
const conflict = computed(() => !!draft.value && draft.value.base !== props.project.current_revision)
const busy = ref(false)
const err = ref('')
const canSave = computed(() => !!draft.value && !conflict.value && !!title.value.trim() && !busy.value)

async function save() {
  if (!canSave.value) return
  busy.value = true
  err.value = ''
  try {
    await st.saveText(props.project)
    ui.toast('Saved as a new version')
  } catch (e) {
    // the conflict box says it
    if (errorCode(e) !== 'revision_conflict') err.value = isUnknownOutcome(e) ? 'Aureon did not answer, so it isn’t known whether this was saved. Your text is still here.' : errorText(e)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section class="flex flex-col gap-3" aria-label="Title and caption">
    <template v-if="canEdit">
      <label class="flex flex-col gap-1.5"><span class="label">Title</span><input v-model="title" class="field" maxlength="200" :readonly="busy" data-test="title" /></label>
      <label class="flex flex-col gap-1.5"><span class="label">Caption</span><textarea v-model="caption" class="field !h-auto py-2.5" rows="6" maxlength="10000" :readonly="busy" data-test="caption" /></label>
      <div v-if="conflict" class="flex flex-col gap-2 rounded-r2 px-3 py-2.5 text-[.88em]" style="background: color-mix(in oklch, var(--warn) 14%, transparent)" role="alert" data-test="conflict">
        <span class="font-[620]">Somebody saved version {{ project.current_revision }} while you were writing. Your text is still in the fields above and isn’t saved.</span>
        <dl class="m-0 flex flex-col gap-1">
          <dt class="label">Title in version {{ project.current_revision }}</dt><dd class="m-0" data-test="their-title">{{ project.title }}</dd>
          <dt class="label">Caption in version {{ project.current_revision }}</dt><dd class="m-0 max-h-[160px] overflow-y-auto whitespace-pre-wrap" data-test="their-caption">{{ project.caption || 'Empty' }}</dd>
        </dl>
        <div class="flex flex-wrap gap-2">
          <button type="button" class="btn btn-quiet" data-test="use-theirs" @click="st.dropText(project)">Use their text</button>
          <button type="button" class="btn btn-quiet" data-test="keep-mine" @click="st.rebaseText(project)">Put my changes on version {{ project.current_revision }}</button>
        </div>
      </div>
      <p v-else-if="draft && project.approval" class="m-0 flex gap-1.5 text-[.86em]" data-test="ends-approval"><span class="ms text-[18px] text-warn" aria-hidden="true">warning</span>Saving ends the approval and cancels its posts that weren’t sent yet.</p>
      <span v-if="err" role="alert" class="text-[.86em] text-bad" data-test="text-error">{{ err }}</span>
      <div v-if="draft" class="flex flex-wrap justify-end gap-2">
        <button v-if="!conflict" type="button" class="btn btn-quiet" :disabled="busy" data-test="discard" @click="st.dropText(project)">Discard changes</button>
        <button type="button" class="btn btn-primary" :disabled="!canSave" data-test="save-text" @click="save">{{ busy ? 'Saving…' : project.approval ? 'Save and end approval' : 'Save' }}</button>
      </div>
    </template>
    <template v-else>
      <div class="flex flex-col gap-1"><span class="label">Title</span><span data-test="title-read">{{ project.title }}</span></div>
      <div class="flex flex-col gap-1"><span class="label">Caption</span><p class="m-0 whitespace-pre-wrap" data-test="caption-read">{{ project.caption || 'No caption' }}</p></div>
    </template>
  </section>
</template>
