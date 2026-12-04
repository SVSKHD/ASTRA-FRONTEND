<script setup lang="ts">
/**
 * The app frame: themed background (wallpaper, cosmic canvas or aurora layers),
 * header, per-tab toolbar, the tab's glass card, voice bar, command bar and tab
 * bar, with dialogs, menus, toasts, tooltips and the sign-in screen on top.
 */
import { computed, onBeforeUnmount, onMounted, ref, type Component } from 'vue'
import { useUi } from '@/stores/ui'
import { useTheme } from '@/stores/theme'
import { useAuth } from '@/stores/auth'
import AppHeader from './AppHeader.vue'
import CommandBar from './CommandBar.vue'
import TabBar from './TabBar.vue'
import DialogHost from './DialogHost.vue'
import AppMenu from './AppMenu.vue'
import AppToast from './AppToast.vue'
import AppTooltip from './AppTooltip.vue'
import SignInScreen from '@/features/auth/SignInScreen.vue'
import CosmosBackground from '@/features/bubbles/CosmosBackground.vue'
import VoiceMini from '@/features/bubbles/VoiceMini.vue'
import TradingOverlay from '@/features/integrations/TradingOverlay.vue'
import TodoView from '@/features/todo/TodoView.vue'
import TodoToolbar from '@/features/todo/TodoToolbar.vue'
import CalendarView from '@/features/calendar/CalendarView.vue'
import CalendarToolbar from '@/features/calendar/CalendarToolbar.vue'
import NotesView from '@/features/notes/NotesView.vue'
import NotesToolbar from '@/features/notes/NotesToolbar.vue'
import TimelineView from '@/features/timeline/TimelineView.vue'
import TimelineToolbar from '@/features/timeline/TimelineToolbar.vue'

const ui = useUi()
const theme = useTheme()
const auth = useAuth()
const root = ref<HTMLElement | null>(null)

const VIEWS: Record<string, [Component, Component]> = {
  todo: [TodoView, TodoToolbar],
  calendar: [CalendarView, CalendarToolbar],
  notes: [NotesView, NotesToolbar],
  timeline: [TimelineView, TimelineToolbar],
}
const view = computed(() => VIEWS[ui.tab])

const slide = (d: number) => {
  const m = theme.motion
  if (!m || !d) return 'none'
  return `${Math.abs(d) === 2 ? 'scrInU' : d > 0 ? 'scrInR' : 'scrInL'} ${(0.42 * m).toFixed(2)}s cubic-bezier(.2,.9,.25,1) both`
}
const tabAnim = computed(() => slide(ui.tabDir))
const hdrAnim = computed(() => (theme.motion ? `hdrIn ${(0.3 * theme.motion).toFixed(2)}s ease-out both` : 'none'))
const pad = computed(() => (ui.mobile ? 'max(6px, env(safe-area-inset-top)) 12px max(12px, env(safe-area-inset-bottom))' : '8px 24px 14px'))
const shellAnim = computed(() =>
  !auth.ph && auth.bootAt && Date.now() - auth.bootAt < 1600 && !theme.theme.reduce ? 'scrInU .8s cubic-bezier(.2,.9,.25,1)' : 'none',
)

function onKey(e: KeyboardEvent) {
  const tg = e.target as HTMLElement | null
  const typing = !!tg && (tg.tagName === 'INPUT' || tg.tagName === 'TEXTAREA' || tg.tagName === 'SELECT' || tg.isContentEditable)
  if (e.key === 'Escape') {
    if (ui.menu) return ui.closeMenu()
    if (ui.stack.length) {
      e.preventDefault()
      return ui.closeTop()
    }
    if (typing) tg!.blur()
    return
  }
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault()
    ui.open('search', { q: '' })
  }
}
const onResize = () => {
  ui.width = root.value?.offsetWidth || window.innerWidth
  ui.height = window.innerHeight
}
let clock: ReturnType<typeof setInterval>
let ro: ResizeObserver | undefined
onMounted(() => {
  ui.root = root.value
  onResize()
  window.addEventListener('keydown', onKey)
  window.addEventListener('resize', onResize)
  if (typeof ResizeObserver !== 'undefined' && root.value) {
    ro = new ResizeObserver(onResize)
    ro.observe(root.value)
  }
  clock = setInterval(() => (ui.now = Date.now()), 30_000)
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey)
  window.removeEventListener('resize', onResize)
  ro?.disconnect()
  clearInterval(clock)
})
</script>

<template>
  <div class="h-dvh">
    <div class="relative h-full w-full" :style="theme.tokens">
      <div
        ref="root"
        class="relative h-full w-full overflow-hidden"
        style="
          background-color: var(--bg);
          background-image: var(--wall);
          color: var(--text);
          font-family: var(--font);
          font-size: var(--fs);
          font-variation-settings: 'FILL' var(--ifill);
          transition: background-color 0.4s;
        "
      >
        <CosmosBackground v-if="theme.cosmos" :config="theme.cosmos" />
        <template v-if="theme.aurora">
          <div aria-hidden="true" :style="theme.aurora.a" />
          <div aria-hidden="true" :style="theme.aurora.b" />
        </template>

        <div
          class="relative z-[1] mx-auto flex h-full max-w-[1240px] flex-col"
          :style="{ padding: pad, visibility: auth.hideShell ? 'hidden' : 'visible', animation: shellAnim }"
        >
          <AppHeader />
          <div :key="ui.tab" class="mb-2 mt-0.5 flex h-[60px] min-w-0 flex-none items-center gap-1.5" :style="{ animation: hdrAnim }">
            <component :is="view[1]" />
          </div>
          <main class="glass relative min-h-0 flex-1 overflow-hidden rounded-r">
            <div :key="ui.tab" class="h-full" :style="{ animation: tabAnim }">
              <component :is="view[0]" />
            </div>
          </main>
          <VoiceMini />
          <CommandBar />
          <TabBar />
        </div>

        <DialogHost />
        <TradingOverlay />
        <AppToast />
        <AppMenu />
        <SignInScreen v-if="auth.ph" />
        <AppTooltip />
      </div>
    </div>
  </div>
</template>
