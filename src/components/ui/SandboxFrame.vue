<script setup lang="ts">
/**
 * Runs untrusted web content (AI-generated pages, diagrams) in /sandbox.html: an iframe with
 * sandbox="allow-scripts" (no same-origin: no Astra cookies, storage, credentials or parent page),
 * served with its own CSP that blocks all network access. The document is sent by postMessage;
 * nothing here is ever evaluated in the app. If the server can't frame /sandbox.html yet, it says
 * so instead of showing an empty box.
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'

const props = defineProps<{ doc: string; title: string }>()
const frame = ref<HTMLIFrameElement | null>(null)
const key = ref(0)
const failed = ref(false)
let ready = false
let timer: ReturnType<typeof setTimeout> | undefined
const src = `/sandbox.html#origin=${encodeURIComponent(location.origin)}`

function post() {
  frame.value?.contentWindow?.postMessage({ type: 'astra-render', doc: props.doc }, '*')
}
function onMsg(e: MessageEvent) {
  if (e.source !== frame.value?.contentWindow || e.data?.type !== 'astra-sandbox-ready') return
  ready = true
  failed.value = false
  clearTimeout(timer)
  post()
}
function reload() {
  ready = false
  key.value++
  clearTimeout(timer)
  timer = setTimeout(() => !ready && (failed.value = true), 4000)
}
// a new document needs a fresh sandbox (the old one has replaced itself)
watch(() => props.doc, reload)
onMounted(() => {
  window.addEventListener('message', onMsg)
  reload()
})
onBeforeUnmount(() => {
  window.removeEventListener('message', onMsg)
  clearTimeout(timer)
})
</script>

<template>
  <p v-if="failed" class="m-0 p-6 text-center text-[.86em] text-text3">
    The preview sandbox couldn’t load. This server needs the Aureon update that serves /sandbox.html with its own security headers.
  </p>
  <iframe
    v-show="!failed"
    :key="key"
    ref="frame"
    :src="src"
    sandbox="allow-scripts"
    referrerpolicy="no-referrer"
    :title="title"
    class="h-full min-h-full w-full flex-1 border-0 bg-white"
    style="border-radius: inherit"
  />
</template>
