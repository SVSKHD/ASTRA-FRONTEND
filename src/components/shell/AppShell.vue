<script setup lang="ts">
/**
 * The app frame: themed background (wallpaper, cosmic canvas or aurora layers),
 * header, per-tab toolbar, the tab's glass card, voice bar, command bar and tab
 * bar, with dialogs, menus, toasts, tooltips and the sign-in screen on top.
 */
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch, type Component } from 'vue'
import { installPress } from '@/interaction/press'
import { setHaptics } from '@/interaction/device'
import { useSettings } from '@/stores/settings'
import { defineAsyncComponent } from 'vue'
import { paneMotion } from '@/interaction/transitions'
import { bindDialogHistory } from '@/interaction/history'
import { useUi } from '@/stores/ui'
import { useStorageRoute } from '@/features/storage/route'
import { useProfileRoute } from '@/features/profile/route'
import { isCallbackPath } from '@/features/oauth-inspector/capture'
import { useTheme } from '@/stores/theme'
import { useAuth } from '@/stores/auth'
import { useLegacyImport } from '@/stores/legacyImport'
import AppHeader from './AppHeader.vue'
import CommandBar from './CommandBar.vue'
import TabBar from './TabBar.vue'
import DialogHost from './DialogHost.vue'
import AppMenu from './AppMenu.vue'
import AppToast from './AppToast.vue'
import DeployNotice from './DeployNotice.vue'
import AppTooltip from './AppTooltip.vue'
import SignInScreen from '@/features/auth/SignInScreen.vue'
import CosmosBackground from '@/features/bubbles/CosmosBackground.vue'
import VoiceMini from '@/features/bubbles/VoiceMini.vue'
import TradingOverlay from '@/features/integrations/TradingOverlay.vue'
import TodoView from '@/features/todo/TodoView.vue'
import TodoToolbar from '@/features/todo/TodoToolbar.vue'
import CalendarView from '@/features/calendar/CalendarView.vue'
import CalendarToolbar from '@/features/calendar/CalendarToolbar.vue'
import { useCalendar } from '@/features/calendar/store'
import WritingButton from '@/features/writing-assistant/WritingButton.vue'
import WritingPopover from '@/features/writing-assistant/WritingPopover.vue'
import NotesView from '@/features/notes/NotesView.vue'
import NotesToolbar from '@/features/notes/NotesToolbar.vue'
import TimelineView from '@/features/timeline/TimelineView.vue'
import TimelineToolbar from '@/features/timeline/TimelineToolbar.vue'
// Chat (AI workspace) is a separate chunk: nobody pays for it until it is opened, and it is
// fetched while the browser is idle so the tab still opens instantly.
const loadChatView = () => import('@/features/chat/ChatView.vue')
const loadChatToolbar = () => import('@/features/chat/ChatToolbar.vue')
const ChatView = defineAsyncComponent(loadChatView)
const ChatToolbar = defineAsyncComponent(loadChatToolbar)
// Fitness is its own chunk too (its catalogue is a further chunk, loaded when the tab opens)
const loadFitnessView = () => import('@/features/fitness/FitnessView.vue')
const loadFitnessToolbar = () => import('@/features/fitness/FitnessToolbar.vue')
const FitnessView = defineAsyncComponent(loadFitnessView)
const FitnessToolbar = defineAsyncComponent(loadFitnessToolbar)
// Learning too: nothing of it loads until the tab is opened (or prewarmed while idle)
const LearningView = defineAsyncComponent(() => import('@/features/learning/LearningView.vue'))
const LearningToolbar = defineAsyncComponent(() => import('@/features/learning/LearningToolbar.vue'))
const JournalView = defineAsyncComponent(() => import('@/features/journal/JournalView.vue'))
const JournalToolbar = defineAsyncComponent(() => import('@/features/journal/JournalToolbar.vue'))
const prefetchChat = () => void Promise.all([loadChatView(), loadChatToolbar()]).catch(() => {})
/** /oauth/callback: the OAuth Callback Inspector (its own chunk, signed-in only); the workspace is not mounted or prefetched there */
const oauthCallback = isCallbackPath()
if (!oauthCallback) {
  if (typeof requestIdleCallback === 'function') requestIdleCallback(prefetchChat, { timeout: 4000 })
  else setTimeout(prefetchChat, 2500)
}

const ui = useUi()
// Settings → Haptic feedback
const hapticsSetting = useSettings()
watch(() => hapticsSetting.s.haptics !== false, setHaptics, { immediate: true })
/** /uikit: the design system and component map (its own chunk, signed-in only); /ui is its old address */
const kitPath = (globalThis.location?.pathname || '').replace(/\/+$/, '')
if (kitPath === '/ui') history.replaceState(history.state, '', '/uikit' + location.search + location.hash)
const uiKit = kitPath === '/ui' || kitPath === '/uikit'
const UiKitPage = defineAsyncComponent(() => import('@/features/uikit/UiKitPage.vue'))
const OAuthCallbackPage = defineAsyncComponent(() => import('@/features/oauth-inspector/OAuthCallbackPage.vue'))
/** /storage: the Storage Manager (admin), over the workspace so tabs and drafts stay as they were */
const storage = useStorageRoute()
const storageOpen = computed(() => storage.open.value && !uiKit)
const StoragePage = defineAsyncComponent(() => import('@/features/storage/StoragePage.vue'))
/** /profile: the public portfolio and career timeline. Open to everyone (outside the sign-in gate);
 *  the owner edits it in place once signed in. Its own chunk. */
const profile = useProfileRoute()
const profileOpen = computed(() => profile.open.value && !uiKit)
const ProfilePage = defineAsyncComponent(() => import('@/features/profile/ProfilePage.vue'))
/** the sign-in screen: always for the workspace; on /profile only when the owner asks for it */
const showSignIn = computed(() => !!auth.ph && (!profileOpen.value || profile.signIn.value))
const theme = useTheme()
const auth = useAuth()
// brings the dev01 workspace over once per account (production only)
useLegacyImport()
const root = ref<HTMLElement | null>(null)

const VIEWS: Record<string, [Component, Component]> = {
  todo: [TodoView, TodoToolbar],
  calendar: [CalendarView, CalendarToolbar],
  notes: [NotesView, NotesToolbar],
  timeline: [TimelineView, TimelineToolbar],
  chat: [ChatView, ChatToolbar],
  fitness: [FitnessView, FitnessToolbar],
  learning: [LearningView, LearningToolbar],
  journal: [JournalView, JournalToolbar],
}
/** screens mount on first visit and then stay mounted */
const seen = reactive(new Set<string>([ui.tab]))
const panes: Record<string, HTMLElement | null> = {}
const bars: Record<string, HTMLElement | null> = {}
const screen = paneMotion()
/** Build the other screens while the app is idle, one per idle slot, so a first visit never builds a whole screen mid-transition. */
function prewarm() {
  const next = Object.keys(VIEWS).find((k) => !seen.has(k))
  if (!next) return
  const idle = (globalThis as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback
  const later = (cb: () => void) => (idle ? idle(cb, { timeout: 4000 }) : setTimeout(cb, 1200))
  later(() => {
    seen.add(next)
    prewarm()
  })
}
const toolbar = paneMotion({ distance: 14, duration: 380 })
watch(
  () => ui.tab,
  async (to, from) => {
    // Alt+1…8 on the storage page goes to that tab
    storage.leave()
    seen.add(to)
    await nextTick()
    const dir = ui.tabDir
    screen.run(panes[to], from ? panes[from] : null, dir, theme.motion)
    toolbar.run(bars[to], from ? bars[from] : null, dir, theme.motion)
  },
)
/** Calendar full screen: header, command bar and tab bar step aside, the card spans the window */
const calStore = useCalendar()
const calFull = computed(() => ui.tab === 'calendar' && calStore.full)
const pad = computed(() => (ui.mobile ? 'max(6px, env(safe-area-inset-top)) max(12px, env(safe-area-inset-right)) max(12px, env(safe-area-inset-bottom)) max(12px, env(safe-area-inset-left))' : '8px 24px 14px'))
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
  // the workspace's shortcuts don't reach through to the public profile page
  if (profileOpen.value || oauthCallback) return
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
let uninstallPress: (() => void) | undefined
let unbindHistory: (() => void) | undefined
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
  // native-feeling press feedback for every control (one delegated listener set)
  uninstallPress = installPress(document.body)
  unbindHistory = bindDialogHistory(ui)
  if (!oauthCallback) setTimeout(prewarm, 1500)
  // deep links, once signed in: /?view=sync-log opens Sync activity;
  try {
    // /?view=runtime[&run=<id>] opens the workflow runtime workspace (on that run);
    // /?view=builder[&requirement=<id>] opens the Agent Builder (on that requirement)
    const q = new URLSearchParams(location.search)
    const view = q.get('view')
    if (view === 'sync-log' || view === 'runtime' || view === 'builder') {
      const run = q.get('run')
      const requirement = q.get('requirement')
      const stop = watch(
        () => auth.signedIn,
        (on) => {
          if (!on) return
          if (view === 'sync-log') ui.open('syncLog')
          else if (view === 'builder') ui.open('builder', requirement ? { requirementId: requirement } : {})
          else ui.open('runtime', run ? { runId: run } : {})
          stop()
        },
        { immediate: true },
      )
    }
  } catch {
    /* no URL */
  }
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey)
  window.removeEventListener('resize', onResize)
  ro?.disconnect()
  clearInterval(clock)
  uninstallPress?.()
  unbindHistory?.()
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

        <div v-if="uiKit && auth.signedIn" class="relative z-[1] h-full" :style="{ padding: pad }">
          <UiKitPage />
        </div>
        <div v-else-if="oauthCallback" class="relative z-[1] h-full" :style="{ padding: pad }">
          <OAuthCallbackPage v-if="auth.signedIn" />
        </div>
        <div
          v-else
          class="relative z-[1] mx-auto flex h-full flex-col transition-[max-width] duration-300"
          :class="calFull ? 'max-w-none' : 'max-w-[1240px]'"
          v-show="!profileOpen"
          :inert="storageOpen || profileOpen || undefined"
          :style="{ padding: pad, visibility: auth.hideShell || storageOpen || profileOpen ? 'hidden' : 'visible', animation: shellAnim }"
        >
          <AppHeader v-show="!calFull" />
          <!-- every visited screen stays mounted: state, scroll and drafts survive tab switches -->
          <div class="relative mb-2 mt-0.5 h-[60px] min-w-0 flex-none">
            <template v-for="(v, id) in VIEWS" :key="id">
              <div
                v-if="seen.has(id)"
                :ref="(e) => (bars[id] = e as HTMLElement)"
                class="pane flex min-w-0 items-center gap-1.5"
                :data-hidden="id === ui.tab ? undefined : ''"
                :inert="id !== ui.tab || undefined"
                :aria-hidden="id !== ui.tab || undefined"
              >
                <component :is="v[1]" />
              </div>
            </template>
          </div>
          <main class="glass relative min-h-0 flex-1 overflow-hidden rounded-r1">
            <template v-for="(v, id) in VIEWS" :key="id">
              <div
                v-if="seen.has(id)"
                :ref="(e) => (panes[id] = e as HTMLElement)"
                class="pane"
                :data-hidden="id === ui.tab ? undefined : ''"
                :inert="id !== ui.tab || undefined"
                :aria-hidden="id !== ui.tab || undefined"
              >
                <component :is="v[0]" />
              </div>
            </template>
          </main>
          <!-- kept mounted (state, shortcuts); `contents` leaves the column layout as it was -->
          <div v-show="!calFull" class="contents">
            <VoiceMini />
            <!-- the Chat tab has its own composer: one text box at the bottom, not two -->
            <div v-show="ui.tab !== 'chat'" class="contents"><CommandBar /></div>
            <TabBar />
          </div>
        </div>

        <div v-if="storageOpen && !auth.hideShell" class="absolute inset-0 z-[1]" :style="{ padding: pad }">
          <StoragePage />
        </div>
        <div v-if="profileOpen" class="absolute inset-0 z-[1]">
          <ProfilePage />
        </div>

        <DialogHost />
        <TradingOverlay />
        <AppToast />
        <DeployNotice />
        <AppMenu />
        <WritingButton />
        <WritingPopover />
        <SignInScreen v-if="showSignIn" />
        <AppTooltip />
      </div>
    </div>
  </div>
</template>
