<script setup lang="ts">
/**
 * Conversation history from Aureon: search, archived view, rename, archive, delete. Actions this
 * Aureon doesn't have yet say "needs an Aureon update" (never pretend).
 */
import { computed, nextTick, ref, watch } from 'vue'
import { useUi } from '@/stores/ui'
import ProviderLogo from '@/components/ui/ProviderLogo.vue'
import { NEEDS_UPDATE, type ConversationSummary } from '@/services/aiWorkspace'
import { useChat } from './store'

const emit = defineEmits<{ opened: [] }>()
const chat = useChat()
const ui = useUi()
const manage = computed(() => !chat.missing.has('manageConversations') && !!chat.providers?.discovered)

let t: ReturnType<typeof setTimeout> | undefined
watch(
  () => chat.q,
  () => {
    clearTimeout(t)
    t = setTimeout(() => void chat.loadList(), 280)
  },
)
watch(
  () => chat.archived,
  () => void chat.loadList(),
)

const groups = computed(() => {
  const now = new Date()
  const day = (s: string) => Math.floor((now.getTime() - new Date(s).getTime()) / 864e5)
  const g: { label: string; items: ConversationSummary[] }[] = [
    { label: 'Today', items: [] },
    { label: 'Previous 7 days', items: [] },
    { label: 'Earlier', items: [] },
  ]
  for (const c of chat.list) {
    const d = day(c.updatedAt)
    ;(d < 1 && new Date(c.updatedAt).toDateString() === now.toDateString() ? g[0] : d < 7 ? g[1] : g[2]).items.push(c)
  }
  return g.filter((x) => x.items.length)
})

const renaming = ref<string | null>(null)
const draft = ref('')
const input = ref<HTMLInputElement[] | null>(null)
async function startRename(c: ConversationSummary) {
  renaming.value = c.id
  draft.value = c.title
  await nextTick()
  input.value?.[0]?.select()
}
async function finishRename(c: ConversationSummary) {
  const v = draft.value
  renaming.value = null
  await chat.rename(c, v)
}
const confirmDel = ref<string | null>(null)

function menu(e: MouseEvent, c: ConversationSummary) {
  e.stopPropagation()
  if (!manage.value) return ui.toast(NEEDS_UPDATE, 'info')
  ui.openMenu(e, [
    { icon: 'edit', label: 'Rename', run: () => void startRename(c) },
    { icon: c.archivedAt ? 'unarchive' : 'archive', label: c.archivedAt ? 'Unarchive' : 'Archive', run: () => void chat.setArchived(c, !c.archivedAt) },
    { sep: true },
    { icon: 'delete', label: 'Delete…', danger: true, run: () => (confirmDel.value = c.id) },
  ])
}
function open(c: ConversationSummary) {
  void chat.open(c.id)
  emit('opened')
}
const active = computed(() => (chat.mode === 'single' ? chat.panels[0].conversationId : null))
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col" aria-label="Conversations">
    <div class="flex flex-col gap-2 px-3 pb-2 pt-3">
      <button class="newc" @click="chat.newChat(), emit('opened')"><span class="ms text-[19px]">edit_square</span>New chat</button>
      <label class="search">
        <span class="ms text-[18px] text-text3">search</span>
        <input v-model="chat.q" type="search" autocomplete="off" data-1p-ignore data-lpignore="true" data-form-type="other" aria-label="Search chats" :placeholder="manage ? 'Search chats' : 'Search titles'" class="min-w-0 flex-1 border-0 bg-transparent text-[.88em] outline-none" />
      </label>
    </div>
    <div class="list" role="list">
      <p v-if="chat.listError" role="alert" class="m-0 px-4 py-3 text-[.84em] text-bad">{{ chat.listError }}</p>
      <template v-for="g in groups" :key="g.label">
        <div class="glabel">{{ g.label }}</div>
        <div v-for="c in g.items" :key="c.id" role="listitem" class="crow" :class="{ on: c.id === active }">
          <template v-if="renaming === c.id">
            <input ref="input" v-model="draft" aria-label="Chat name" class="ren" maxlength="200" @keydown.enter.prevent="finishRename(c)" @keydown.esc="renaming = null" @blur="finishRename(c)" />
          </template>
          <template v-else>
            <button class="cbtn" :aria-current="c.id === active ? 'true' : undefined" @click="open(c)">
              <ProviderLogo :provider="c.provider" :size="14" />
              <span class="min-w-0 flex-1 truncate text-left">{{ c.title }}</span>
            </button>
            <button class="more" :aria-label="`Options for ${c.title}`" @click="menu($event, c)"><span class="ms text-[18px]">more_horiz</span></button>
          </template>
          <div v-if="confirmDel === c.id" class="cdel" role="alertdialog" :aria-label="`Delete ${c.title}?`">
            <span class="flex-1">Delete this chat for good?</span>
            <button class="mini" @click="confirmDel = null">Cancel</button>
            <button class="mini danger" @click="(confirmDel = null), chat.remove(c)">Delete</button>
          </div>
        </div>
      </template>
      <p v-if="!chat.list.length && !chat.listLoading && !chat.listError" class="m-0 px-4 py-8 text-center text-[.84em] text-text3">
        {{ chat.q ? 'No chats match' : chat.archived ? 'No archived chats' : 'No conversations yet' }}
      </p>
      <button v-if="chat.list.length < chat.total" class="mini mx-auto my-2" :disabled="chat.listLoading" @click="chat.loadList(true)">{{ chat.listLoading ? 'Loading…' : 'Show more' }}</button>
    </div>
    <button v-if="manage" class="arch" @click="chat.archived = !chat.archived">
      <span class="ms text-[17px]">{{ chat.archived ? 'arrow_back' : 'inventory_2' }}</span>{{ chat.archived ? 'Back to chats' : 'Archived chats' }}
    </button>
  </div>
</template>

<style scoped>
.newc {
  display: flex;
  height: 38px;
  align-items: center;
  gap: 8px;
  padding: 0 12px;
  border: 0;
  border-radius: 12px;
  background: var(--accent-soft);
  color: var(--accent);
  font-weight: 650;
  cursor: pointer;
}
.search {
  display: flex;
  height: 34px;
  align-items: center;
  gap: 6px;
  padding: 0 10px;
  border-radius: 10px;
  background: var(--fill);
}
.list {
  display: flex;
  min-height: 0;
  flex: 1;
  flex-direction: column;
  overflow-y: auto;
  padding: 0 8px 8px;
}
.glabel {
  padding: 10px 8px 4px;
  font-size: 0.72em;
  font-weight: 650;
  color: var(--text3);
}
.crow {
  position: relative;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  border-radius: 10px;
}
.crow.on {
  background: var(--accent-soft);
}
.crow:not(.on):hover {
  background: var(--hover);
}
.cbtn {
  display: flex;
  min-width: 0;
  min-height: 36px;
  flex: 1;
  align-items: center;
  gap: 8px;
  padding: 0 4px 0 10px;
  border: 0;
  background: transparent;
  color: inherit;
  font-size: 0.88em;
  cursor: pointer;
}
.more {
  display: grid;
  width: 30px;
  height: 30px;
  place-items: center;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--text3);
  cursor: pointer;
  opacity: 0;
}
.crow:hover .more,
.crow.on .more,
.more:focus-visible {
  opacity: 1;
}
@media (hover: none) {
  .more {
    opacity: 1;
  }
}
.ren {
  width: 100%;
  height: 36px;
  margin: 0 4px;
  padding: 0 8px;
  border: 1px solid var(--accent);
  border-radius: 8px;
  background: var(--fill);
  color: var(--text);
  font: inherit;
  font-size: 0.88em;
}
.cdel {
  display: flex;
  width: 100%;
  align-items: center;
  gap: 6px;
  padding: 6px 8px;
  font-size: 0.8em;
}
.mini {
  height: 28px;
  padding: 0 10px;
  border: 0;
  border-radius: 14px;
  background: var(--fill);
  color: var(--text);
  font-size: 0.82em;
  font-weight: 600;
  cursor: pointer;
}
.mini.danger {
  background: var(--bad);
  color: #fff;
}
.arch {
  display: flex;
  height: 40px;
  align-items: center;
  gap: 6px;
  padding: 0 16px;
  border: 0;
  border-top: 1px solid var(--sep);
  background: transparent;
  color: var(--text2);
  font-size: 0.84em;
  cursor: pointer;
}
</style>
