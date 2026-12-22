<script setup lang="ts">
/**
 * A small original mark per AI provider, in that provider's palette (not a copy of any company's
 * logo): Claude a copper radiating mark, Gemini a multicolour four-point spark, GPT a monochrome
 * knot, Aureon its accent ring. Always paired with the provider's name for screen readers.
 */
import { computed } from 'vue'

const props = withDefaults(defineProps<{ provider: string; size?: number; label?: string }>(), { size: 20 })
const id = Math.random().toString(36).slice(2, 7)
const name = computed(() => props.label ?? ({ anthropic: 'Claude', google: 'Gemini', openai: 'GPT', aureon: 'Aureon' } as Record<string, string>)[props.provider] ?? props.provider)
</script>

<template>
  <svg :width="size" :height="size" viewBox="0 0 24 24" role="img" :aria-label="name" class="flex-none">
    <template v-if="provider === 'anthropic'">
      <g stroke="#c8784f" stroke-width="2.3" stroke-linecap="round">
        <path v-for="a in [0, 30, 60, 90, 120, 150]" :key="a" :transform="`rotate(${a} 12 12)`" d="M12 3.2v17.6" :opacity="a % 60 ? 0.72 : 1" />
      </g>
      <circle cx="12" cy="12" r="2.2" fill="#e8a27c" />
    </template>
    <template v-else-if="provider === 'google'">
      <defs>
        <linearGradient :id="'g' + id" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#4f8ef7" />
          <stop offset=".45" stop-color="#a06cf0" />
          <stop offset=".75" stop-color="#ef5c8a" />
          <stop offset="1" stop-color="#f6b73c" />
        </linearGradient>
      </defs>
      <path :fill="`url(#g${id})`" d="M12 2.5c.6 4.9 4.6 8.9 9.5 9.5-4.9.6-8.9 4.6-9.5 9.5-.6-4.9-4.6-8.9-9.5-9.5 4.9-.6 8.9-4.6 9.5-9.5Z" />
    </template>
    <template v-else-if="provider === 'openai'">
      <g fill="none" stroke="currentColor" stroke-width="1.7" class="text-text">
        <ellipse v-for="a in [0, 60, 120]" :key="a" cx="12" cy="12" rx="8.6" ry="3.9" :transform="`rotate(${a} 12 12)`" />
      </g>
      <circle cx="12" cy="12" r="1.6" fill="currentColor" class="text-text" />
    </template>
    <template v-else>
      <circle cx="12" cy="12" r="8.5" fill="none" stroke="var(--accent)" stroke-width="2.2" />
      <circle cx="12" cy="12" r="3.2" fill="var(--accent)" />
    </template>
  </svg>
</template>
