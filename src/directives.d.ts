// Global directives used in templates (type-checked by vue-tsc). A module, so it augments 'vue'.
import type { vWriting } from './features/writing-assistant/directive'
import type { vRoving } from './interaction/roving'
import type { vSwipeTabs } from './interaction/swipeTabs'

declare module 'vue' {
  export interface GlobalDirectives {
    vWriting: typeof vWriting
    vRoving: typeof vRoving
    vSwipeTabs: typeof vSwipeTabs
  }
}
export {}
