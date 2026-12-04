<script setup lang="ts">
import { useAuth } from '@/stores/auth'
defineProps<{ size: number }>()
const auth = useAuth()
</script>

<template>
  <span
    class="grid flex-none place-items-center rounded-full font-bold text-white"
    :style="{
      width: size + 'px',
      height: size + 'px',
      fontSize: Math.round(size * 0.44) + 'px',
      background: 'linear-gradient(140deg, var(--accent), oklch(.72 .14 330))',
      boxShadow: 'var(--hl), var(--sh-sm)',
    }"
    >{{ (auth.user.email[0] || 'O').toUpperCase() }}</span
  >
</template>
