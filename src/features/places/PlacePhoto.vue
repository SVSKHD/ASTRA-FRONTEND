<script setup lang="ts">
/**
 * A place's photo in a box whose shape is fixed before anything loads (no layout jump), loaded
 * lazily. While it really is loading, a quiet shimmer; if there is no photo or it fails, the
 * category's icon on a tint (never a stock or invented image). The credit the provider requires
 * (Google author, Commons author + licence) sits on the photo when `credit` is on.
 */
import { computed, ref, watch } from 'vue'
import type { Attribution } from './types'
import { CATEGORY_ICON } from './labels'

const props = withDefaults(
  defineProps<{ src: string | null; alt: string; ratio?: string; category?: string; credit?: Attribution | null; eager?: boolean; rounded?: string }>(),
  { ratio: '4 / 3', category: 'other', credit: null, eager: false, rounded: '' },
)
const state = ref<'loading' | 'ok' | 'none'>(props.src ? 'loading' : 'none')
watch(
  () => props.src,
  (s) => (state.value = s ? 'loading' : 'none'),
)
const icon = computed(() => CATEGORY_ICON[props.category] ?? 'place')
const creditText = computed(() => {
  const c = props.credit
  if (!c) return ''
  return [c.author, c.license].filter(Boolean).join(' · ') || c.text
})
</script>

<template>
  <div class="ph" :class="[rounded, state]" :style="{ aspectRatio: ratio }">
    <img
      v-if="src && state !== 'none'"
      :src="src"
      :alt="alt"
      :loading="eager ? 'eager' : 'lazy'"
      decoding="async"
      draggable="false"
      referrerpolicy="no-referrer"
      @load="state = 'ok'"
      @error="state = 'none'"
    />
    <span v-if="state === 'none'" class="ms fb" aria-hidden="true">{{ icon }}</span>
    <a
      v-if="credit && state === 'ok' && creditText"
      class="cr"
      :href="credit.author_url || credit.license_url || undefined"
      target="_blank"
      rel="noopener noreferrer"
      :title="`Photo: ${credit.text}`"
      @click.stop
    >{{ creditText }}</a>
  </div>
</template>

<style scoped>
.ph {
  position: relative;
  overflow: hidden;
  width: 100%;
  background: color-mix(in oklch, var(--accent) 14%, var(--fill));
}
.ph img {
  position: absolute;
  inset: 0;
  height: 100%;
  width: 100%;
  object-fit: cover;
  opacity: 0;
  transition: opacity 0.25s;
  user-select: none;
  -webkit-user-drag: none;
}
.ph.ok img {
  opacity: 1;
}
/* a shimmer only while a real image is loading */
.ph.loading::after {
  content: '';
  position: absolute;
  inset: 0;
  background: linear-gradient(100deg, transparent 30%, color-mix(in oklch, var(--text) 7%, transparent) 50%, transparent 70%);
  background-size: 220% 100%;
  animation: phs 1.4s linear infinite;
}
@keyframes phs {
  from {
    background-position: 120% 0;
  }
  to {
    background-position: -120% 0;
  }
}
.fb {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  font-size: clamp(26px, 22%, 54px);
  color: color-mix(in oklch, var(--accent) 70%, var(--text2));
}
.cr {
  position: absolute;
  right: 6px;
  bottom: 6px;
  max-width: calc(100% - 12px);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  border-radius: 6px;
  padding: 1px 6px;
  font-size: 10.5px;
  line-height: 16px;
  color: #fff;
  background: rgba(0, 0, 0, 0.45);
  text-decoration: none;
}
@media (prefers-reduced-motion: reduce) {
  .ph img {
    transition: none;
  }
  .ph.loading::after {
    animation: none;
  }
}
</style>
