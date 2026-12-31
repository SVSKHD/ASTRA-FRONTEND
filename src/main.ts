// first: takes an OAuth response out of the address bar before anything else runs
import './features/oauth-inspector/capture'
import { installAutofillGuard } from './interaction/autofill'
import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import { installFeatures } from './features'
import { vWriting } from './features/writing-assistant/directive'
import { vRoving } from './interaction/roving'
import { vSwipeTabs } from './interaction/swipeTabs'
import { useAuth } from './stores/auth'
import { useAureon } from './stores/aureon'
import { useWorkspaceSync } from './stores/workspaceSync'
import './styles/fonts.css'
import './styles/main.css'
import './styles/interaction.css'

const app = createApp(App)
app.use(createPinia())
// writing assistant: editors opt in one by one with v-writing (never attached globally)
app.directive('writing', vWriting)
app.directive('roving', vRoving)
app.directive('swipe-tabs', vSwipeTabs)
installFeatures()
// Aureon mode: restore the cookie session and start live sync once signed in (no-ops with mock adapters)
useAureon()
useWorkspaceSync()
void useAuth().restore()
// browser autofill / password managers may only touch real login fields
installAutofillGuard()
app.mount('#app')
