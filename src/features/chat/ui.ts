/** Chat view state shared by the toolbar, the view and the artifact workspace. */
import { reactive } from 'vue'
import type { DetectedArtifact } from './render'

export interface OpenArtifact {
  detected: DetectedArtifact | null
  /** saved on Aureon (after the first open of a finished artifact, or opened from the list) */
  savedId?: string | null
  conversationId: string | null
  messageId: number | null
  streaming: boolean
  panelKey?: string
  messageKey?: string
}
export const chatUi = reactive({
  history: false,
  fullscreen: false,
  /** Compare: the word-level comparison is open (on phones it takes the panels' place) */
  comparing: false,
  artifact: null as OpenArtifact | null,
  openArtifact(a: OpenArtifact) {
    this.artifact = a
  },
  closeArtifact() {
    this.artifact = null
    this.fullscreen = false
  },
})
