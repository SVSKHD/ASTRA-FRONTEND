import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import { installFeatures } from './features'
import './styles/main.css'

const app = createApp(App)
app.use(createPinia())
installFeatures()
app.mount('#app')
