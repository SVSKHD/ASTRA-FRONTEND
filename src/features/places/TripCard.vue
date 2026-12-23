<script setup lang="ts">
/** A trip on the dashboard: cover (the chosen place's photo, else its first stop's), name, dates and progress. */
import { computed } from 'vue'
import { fmtDate } from '@/lib/date'
import PlacePhoto from './PlacePhoto.vue'
import { tripRange } from './engine'
import type { Trip } from './types'
import { usePlaces } from './store'

const props = defineProps<{ t: Trip }>()
const emit = defineEmits<{ open: [t: Trip] }>()
const pl = usePlaces()
const cover = computed(() => {
  const id = props.t.cover_place_id ?? pl.details[props.t.id]?.stops[0]?.place_id ?? pl.places.find((p) => p.trip_ids.includes(props.t.id) && p.photos.length)?.id
  const p = pl.place(id)
  return p ? { src: pl.photoUrl(p, 0, 720), cat: p.category } : { src: null, cat: 'other' }
})
const status = computed(() => {
  const t = props.t
  if (t.status === 'completed') return 'Completed'
  if (t.status === 'active') return 'Under way'
  return t.stop_count ? `${t.stop_count} place${t.stop_count === 1 ? '' : 's'}${t.visited_count ? ` · ${t.visited_count} visited` : ''}` : 'No places yet'
})
</script>

<template>
  <button class="tc" type="button" :aria-label="`Open trip ${t.name}`" @click="emit('open', t)">
    <PlacePhoto :src="cover.src" alt="" :category="cover.cat" ratio="16 / 10" rounded="rounded-r2" />
    <span class="ov">
      <span class="nm">{{ t.name }}</span>
      <span class="mt">{{ tripRange(t, fmtDate) }} · {{ status }}</span>
    </span>
    <span v-if="t.stop_count" class="bar" aria-hidden="true"><i :style="{ width: Math.round((t.visited_count / t.stop_count) * 100) + '%' }" /></span>
  </button>
</template>

<style scoped>
.tc {
  position: relative;
  display: block;
  width: clamp(240px, 72vw, 320px);
  border: 0;
  padding: 0;
  background: transparent;
  text-align: left;
  color: #fff;
  cursor: pointer;
}
.tc :deep(.ph) {
  border-radius: var(--r2);
}
.ov {
  position: absolute;
  inset: auto 0 0 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 36px 14px 14px;
  border-radius: 0 0 var(--r2) var(--r2);
  background: linear-gradient(transparent, rgba(0, 0, 0, 0.62));
}
.nm {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 1.05em;
  font-weight: 680;
}
.mt {
  font-size: 0.8em;
  opacity: 0.9;
}
.bar {
  position: absolute;
  left: 14px;
  right: 14px;
  bottom: 7px;
  height: 3px;
  border-radius: 3px;
  background: rgba(255, 255, 255, 0.28);
}
.bar i {
  display: block;
  height: 100%;
  border-radius: 3px;
  background: #fff;
}
</style>
