<script setup lang="ts">
/** Renders every open dialog in stack order. Each dialog component owns its own chrome (GlassDialog). */
import { defineAsyncComponent, type Component } from 'vue'
import { useUi, type DialogName } from '@/stores/ui'
import { useTheme } from '@/stores/theme'
import { device } from '@/interaction/device'

const ui = useUi()
const registry: Record<DialogName, Component> = {
  task: defineAsyncComponent(() => import('@/features/todo/TaskDialog.vue')),
  newTask: defineAsyncComponent(() => import('@/features/todo/NewTaskDialog.vue')),
  roll: defineAsyncComponent(() => import('@/features/todo/RolloverDialog.vue')),
  agenda: defineAsyncComponent(() => import('@/features/todo/AgendaDialog.vue')),
  dp: defineAsyncComponent(() => import('@/features/todo/DatePickerDialog.vue')),
  evt: defineAsyncComponent(() => import('@/features/calendar/EventDialog.vue')),
  note: defineAsyncComponent(() => import('@/features/notes/NoteDialog.vue')),
  notePick: defineAsyncComponent(() => import('@/features/notes/NotePickDialog.vue')),
  ver: defineAsyncComponent(() => import('@/features/notes/VersionsDialog.vue')),
  merge: defineAsyncComponent(() => import('@/features/notes/MergeDialog.vue')),
  rem: defineAsyncComponent(() => import('@/features/reminders/RemindersDialog.vue')),
  remEdit: defineAsyncComponent(() => import('@/features/reminders/ReminderEditDialog.vue')),
  scope: defineAsyncComponent(() => import('@/features/reminders/ScopeDialog.vue')),
  agents: defineAsyncComponent(() => import('@/features/integrations/AgentsDialog.vue')),
  agF: defineAsyncComponent(() => import('@/features/integrations/AgentFormDialog.vue')),
  gh: defineAsyncComponent(() => import('@/features/integrations/GithubDialog.vue')),
  ghDel: defineAsyncComponent(() => import('@/features/integrations/GhDeleteDialog.vue')),
  ghRen: defineAsyncComponent(() => import('@/features/integrations/GhRenameDialog.vue')),
  ghNew: defineAsyncComponent(() => import('@/features/integrations/GhNewDialog.vue')),
  keys: defineAsyncComponent(() => import('@/features/integrations/KeysDialog.vue')),
  reauth: defineAsyncComponent(() => import('@/features/integrations/ReauthDialog.vue')),
  kEdit: defineAsyncComponent(() => import('@/features/integrations/KeyEditDialog.vue')),
  kDel: defineAsyncComponent(() => import('@/features/integrations/KeyDeleteDialog.vue')),
  kImp: defineAsyncComponent(() => import('@/features/integrations/KeyImportDialog.vue')),
  trade: defineAsyncComponent(() => import('@/features/integrations/TradeDialog.vue')),
  mKeys: defineAsyncComponent(() => import('@/features/integrations/MusicKeysDialog.vue')),
  mClient: defineAsyncComponent(() => import('@/features/integrations/MusicClientDialog.vue')),
  mKey: defineAsyncComponent(() => import('@/features/integrations/MusicKeyDialog.vue')),
  mConfirm: defineAsyncComponent(() => import('@/features/integrations/MusicConfirmDialog.vue')),
  mReveal: defineAsyncComponent(() => import('@/features/integrations/MusicRevealDialog.vue')),
  theme: defineAsyncComponent(() => import('@/features/shell/ThemeDialog.vue')),
  settings: defineAsyncComponent(() => import('@/features/shell/SettingsDialog.vue')),
  search: defineAsyncComponent(() => import('@/features/shell/SearchDialog.vue')),
  ai: defineAsyncComponent(() => import('@/features/bubbles/AiDialog.vue')),
  voice: defineAsyncComponent(() => import('@/features/bubbles/VoiceDialog.vue')),
  aiContext: defineAsyncComponent(() => import('@/features/chat/ContextPicker.vue')),
  aiVoice: defineAsyncComponent(() => import('@/features/audio/VoiceCapture.vue')),
  aiExtract: defineAsyncComponent(() => import('@/features/chat/ExtractReview.vue')),
  aiChatDel: defineAsyncComponent(() => import('@/features/chat/ChatDeleteDialog.vue')),
  fitExercise: defineAsyncComponent(() => import('@/features/fitness/dialogs/ExerciseDialog.vue')),
  fitRoutine: defineAsyncComponent(() => import('@/features/fitness/dialogs/RoutineDialog.vue')),
  fitProgram: defineAsyncComponent(() => import('@/features/fitness/dialogs/ProgramDialog.vue')),
  fitSchedule: defineAsyncComponent(() => import('@/features/fitness/dialogs/ScheduleDialog.vue')),
  fitSession: defineAsyncComponent(() => import('@/features/fitness/dialogs/SessionDialog.vue')),
  fitBody: defineAsyncComponent(() => import('@/features/fitness/dialogs/BodyDialog.vue')),
  fitSettings: defineAsyncComponent(() => import('@/features/fitness/dialogs/FitnessSettingsDialog.vue')),
  fitDeleteAll: defineAsyncComponent(() => import('@/features/fitness/dialogs/DeleteAllDialog.vue')),
  learnActivity: defineAsyncComponent(() => import('@/features/learning/dialogs/LearnActivityDialog.vue')),
  learnSettings: defineAsyncComponent(() => import('@/features/learning/dialogs/LearnSettingsDialog.vue')),
  learnCreateCourse: defineAsyncComponent(() => import('@/features/learning/dialogs/LearnCreateCourseDialog.vue')),
  learnCourseActivity: defineAsyncComponent(() => import('@/features/learning/dialogs/LearnCourseActivityDialog.vue')),
  learnDeleteAll: defineAsyncComponent(() => import('@/features/learning/dialogs/LearnDeleteAllDialog.vue')),
  placeAdd: defineAsyncComponent(() => import('@/features/places/dialogs/AddPlaceDialog.vue')),
  place: defineAsyncComponent(() => import('@/features/places/dialogs/PlaceDialog.vue')),
  trip: defineAsyncComponent(() => import('@/features/places/dialogs/TripDialog.vue')),
  tripEdit: defineAsyncComponent(() => import('@/features/places/dialogs/TripEditDialog.vue')),
  tripAddPlaces: defineAsyncComponent(() => import('@/features/places/dialogs/TripAddPlacesDialog.vue')),
  placeToTrip: defineAsyncComponent(() => import('@/features/places/dialogs/PlaceToTripDialog.vue')),
  placeCollections: defineAsyncComponent(() => import('@/features/places/dialogs/CollectionsDialog.vue')),
  placesSettings: defineAsyncComponent(() => import('@/features/places/dialogs/PlacesSettingsDialog.vue')),
  placesDeleteAll: defineAsyncComponent(() => import('@/features/places/dialogs/DeleteAllPlacesDialog.vue')),
  placesConfirm: defineAsyncComponent(() => import('@/features/places/dialogs/ConfirmDialog.vue')),
  fitPick: defineAsyncComponent(() => import('@/features/fitness/dialogs/PickExerciseDialog.vue')),
  fitCustom: defineAsyncComponent(() => import('@/features/fitness/dialogs/CustomExerciseDialog.vue')),
  acct: defineAsyncComponent(() => import('@/features/v4/AccountDialog.vue')),
  mail: defineAsyncComponent(() => import('@/features/v4/MailDialog.vue')),
  inbox: defineAsyncComponent(() => import('@/features/v4/InboxDialog.vue')),
  sync: defineAsyncComponent(() => import('@/features/v4/SyncDialog.vue')),
  orch: defineAsyncComponent(() => import('@/features/v4/OrchestrationDialog.vue')),
  syncLog: defineAsyncComponent(() => import('@/features/v4/SyncLogDialog.vue')),
  runtime: defineAsyncComponent(() => import('@/features/runtime/RuntimeDialog.vue')),
  rtConfirm: defineAsyncComponent(() => import('@/features/runtime/RuntimeConfirmDialog.vue')),
  builder: defineAsyncComponent(() => import('@/features/builder/BuilderDialog.vue')),
  storageAction: defineAsyncComponent(() => import('@/features/storage/dialogs/StorageActionDialog.vue')),
  profileEntry: defineAsyncComponent(() => import('@/features/profile/dialogs/EntryDialog.vue')),
  profileConfirm: defineAsyncComponent(() => import('@/features/profile/dialogs/ConfirmDialog.vue')),
  storageItem: defineAsyncComponent(() => import('@/features/storage/dialogs/StorageItemDialog.vue')),
  obsAiPolicy: defineAsyncComponent(() => import('@/features/observatory/AiPolicyDialog.vue')),
  project: defineAsyncComponent(() => import('@/features/projects/ProjectDialog.vue')),
  projPick: defineAsyncComponent(() => import('@/features/projects/ProjectPickDialog.vue')),
}

const theme = useTheme()
/**
 * Exit motion: the panel settles back (scale + fade, or slides down as a sheet on phones)
 * while the scrim fades. A sheet being dragged leaves from where the finger let go. Compositor-only; the dialog is inert while it leaves.
 */
function onLeave(el: Element, done: () => void) {
  const root = el as HTMLElement
  const m = theme.motion
  if (!m || device.reducedMotion() || !root.animate) return done()
  root.style.pointerEvents = 'none'
  const panel = root.querySelector<HTMLElement>('[role="dialog"]')
  const d = Math.round(220 * m)
  const sheet = ui.mobile && getComputedStyle(root).alignItems === 'flex-end'
  root.animate([{ opacity: 1 }, { opacity: 0 }], { duration: d, easing: 'ease-out', fill: 'forwards' })
  const a = panel?.animate(
    sheet
      ? [{ transform: panel?.style.transform || 'none' }, { transform: 'translateY(100%)' }]
      : [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(8px) scale(.965)' }],
    { duration: sheet ? Math.round(300 * m) : d, easing: 'cubic-bezier(.4,0,.7,.2)', fill: 'forwards' },
  )
  if (a) a.onfinish = done
  else setTimeout(done, d)
}
</script>

<template>
  <TransitionGroup :css="false" @leave="onLeave">
    <component :is="registry[name]" v-for="name in ui.stack" :key="name" v-bind="ui.props[name] || {}" />
  </TransitionGroup>
</template>
