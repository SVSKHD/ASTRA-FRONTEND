import { defineStore } from 'pinia'
import { reactive, ref } from 'vue'
import { useTodo } from '@/features/todo/store'
import { useIntegrations } from '@/features/integrations/store'

export type TodoPreview = 'normal' | 'loading' | 'empty' | 'error'
export type GithubPreview = 'connected' | 'loading' | 'disconnected' | 'error'
export type AgentsPreview = 'normal' | 'error'

/**
 * Shell view state: recent searches, and the prototype's "Preview states"
 * switches from Settings (other features can read `demo` to render
 * loading / empty / error states).
 */
export const useShell = defineStore('shell', () => {
  const recent = ref<string[]>([])
  // One source of truth: the preview switches write straight into the features that render them.
  const todo = useTodo()
  const integ = useIntegrations()
  const demo = reactive({
    get todo(): TodoPreview {
      return todo.demo
    },
    set todo(v: TodoPreview) {
      todo.demo = v
    },
    get gh(): GithubPreview {
      return integ.demo.gh as GithubPreview
    },
    set gh(v: GithubPreview) {
      integ.demo.gh = v
    },
    get agents(): AgentsPreview {
      return integ.demo.agents as AgentsPreview
    },
    set agents(v: AgentsPreview) {
      integ.demo.agents = v
    },
  })
  function remember(q: string) {
    const qq = q.trim()
    if (qq) recent.value = [qq, ...recent.value.filter((x) => x !== qq)].slice(0, 6)
  }
  return { recent, demo, remember }
})
