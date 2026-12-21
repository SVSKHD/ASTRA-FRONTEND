// Global directives used in templates (type-checked by vue-tsc). A module, so it augments 'vue'.
import type { vWriting } from './features/writing-assistant/directive'

declare module 'vue' {
  export interface GlobalDirectives {
    vWriting: typeof vWriting
  }
}
export {}
