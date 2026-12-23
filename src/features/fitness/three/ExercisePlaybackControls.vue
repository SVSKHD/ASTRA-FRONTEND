<script setup lang="ts">
/**
 * Play / pause, speed, camera presets, reset, auto-rotate and fullscreen for the 3D viewer.
 * Sits on the canvas as a glass bar. The camera controls never touch the animation and the
 * playback controls never move the camera.
 */
import { inject } from 'vue'
import SegmentedControl from '@/components/ui/SegmentedControl.vue'
import { useUi } from '@/stores/ui'
import { VIEWER_3D } from './context'

const v = inject(VIEWER_3D)!
const ui = useUi()
const SPEEDS = [
  { k: 0.5, l: '0.5×', tip: 'Half speed' },
  { k: 1, l: '1×', tip: 'Normal speed' },
  { k: 1.5, l: '1.5×', tip: 'One and a half times' },
]
function viewsMenu(e: MouseEvent) {
  ui.openMenu(e, [
    { head: 'Camera' },
    { icon: 'person', label: 'Front', run: () => v.view('front') },
    { icon: 'switch_account', label: 'Side', run: () => v.view('side') },
    { icon: 'flip_camera_android', label: 'Back', run: () => v.view('rear') },
    { sep: true },
    { icon: 'restart_alt', label: 'Reset view', run: () => v.view('default') },
  ])
}
</script>

<template>
  <div class="pc" role="toolbar" aria-label="3D playback and camera" data-sheet-nodrag>
    <button class="icon-btn" :aria-label="v.playing.value ? 'Pause' : 'Play'" :data-tip="v.playing.value ? 'Pause (Space)' : 'Play (Space)'" @click="v.playing.value = !v.playing.value">
      <span class="ms ms-fill text-[22px]">{{ v.playing.value ? 'pause' : 'play_arrow' }}</span>
    </button>
    <SegmentedControl v-model="v.speed.value" :options="SPEEDS" label="Speed" small class="spd" />
    <span class="grow" />
    <template v-if="!v.compact">
      <button class="chip vw" @click="v.view('front')">Front</button>
      <button class="chip vw" @click="v.view('side')">Side</button>
      <button class="chip vw" @click="v.view('rear')">Back</button>
      <button class="icon-btn vw" aria-label="Reset view" data-tip="Reset view (0)" @click="v.view('default')"><span class="ms text-[20px]">restart_alt</span></button>
    </template>
    <button class="icon-btn" :class="{ 'vw-menu': !v.compact }" aria-label="Camera views" aria-haspopup="menu" data-tip="Camera" @click="viewsMenu"><span class="ms text-[20px]">videocam</span></button>
    <button v-if="!v.reducedMotion" class="icon-btn" :class="{ on: v.autoRotate.value }" :aria-pressed="v.autoRotate.value" aria-label="Turn the camera slowly" data-tip="Auto-rotate" @click="v.autoRotate.value = !v.autoRotate.value">
      <span class="ms text-[20px]">360</span>
    </button>
    <button v-if="v.canFullscreen" class="icon-btn" :aria-label="v.fullscreen.value ? 'Exit full screen' : 'Full screen'" :data-tip="v.fullscreen.value ? 'Exit full screen' : 'Full screen'" @click="v.toggleFullscreen()">
      <span class="ms text-[20px]">{{ v.fullscreen.value ? 'close_fullscreen' : 'open_in_full' }}</span>
    </button>
  </div>
</template>

<style scoped>
.pc {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px 6px;
  border: 1px solid var(--line);
  border-radius: 16px;
  background: var(--glass-strong);
  box-shadow: var(--hl), 0 6px 22px rgba(0, 0, 0, 0.12);
  -webkit-backdrop-filter: blur(18px) saturate(1.6);
  backdrop-filter: blur(18px) saturate(1.6);
}
.spd {
  flex: none;
}
.on {
  color: var(--accent);
  background: var(--accent-soft);
}
.vw-menu {
  display: none;
}
@media (max-width: 520px) {
  .vw {
    display: none;
  }
  .vw-menu {
    display: inline-flex;
  }
}
</style>
