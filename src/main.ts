import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import { installFeatures } from './features'
import { useAuth } from './stores/auth'
import { useAureon } from './stores/aureon'
import { useWorkspaceSync } from './stores/workspaceSync'
import './styles/fonts.css'
import './styles/main.css'
import './styles/interaction.css'

const app = createApp(App)
app.use(createPinia())
installFeatures()
// Aureon mode: restore the cookie session and start live sync once signed in (no-ops with mock adapters)
useAureon()
useWorkspaceSync()
void useAuth().restore()
app.mount('#app')
