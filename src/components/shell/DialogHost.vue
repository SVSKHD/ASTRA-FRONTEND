<script setup lang="ts">
/** Renders every open dialog in stack order. Each dialog component owns its own chrome (GlassDialog). */
import { defineAsyncComponent, type Component } from 'vue'
import { useUi, type DialogName } from '@/stores/ui'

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
  theme: defineAsyncComponent(() => import('@/features/shell/ThemeDialog.vue')),
  settings: defineAsyncComponent(() => import('@/features/shell/SettingsDialog.vue')),
  search: defineAsyncComponent(() => import('@/features/shell/SearchDialog.vue')),
  ai: defineAsyncComponent(() => import('@/features/bubbles/AiDialog.vue')),
  voice: defineAsyncComponent(() => import('@/features/bubbles/VoiceDialog.vue')),
  acct: defineAsyncComponent(() => import('@/features/v4/AccountDialog.vue')),
  mail: defineAsyncComponent(() => import('@/features/v4/MailDialog.vue')),
  inbox: defineAsyncComponent(() => import('@/features/v4/InboxDialog.vue')),
  sync: defineAsyncComponent(() => import('@/features/v4/SyncDialog.vue')),
  orch: defineAsyncComponent(() => import('@/features/v4/OrchestrationDialog.vue')),
}
</script>

<template>
  <component :is="registry[name]" v-for="name in ui.stack" :key="name" v-bind="ui.props[name] || {}" />
</template>
