<script setup lang="ts">
// TODO(port): animated cosmic canvas (prototype function Cosmos) — renders nothing until ported.
import type { CosmosConfig } from '@/theme/engine'
defineProps<{ config: CosmosConfig }>()
</script>

<template>
  <div aria-hidden="true" class="pointer-events-none absolute inset-0" />
</template>
