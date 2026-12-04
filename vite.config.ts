import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [vue()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: {
    // Aureon runs same-origin in production (nginx). In dev, proxy /api to it.
    proxy: { '/api': { target: process.env.AUREON_URL || 'http://localhost:8000', changeOrigin: true } },
  },
  test: { environment: 'jsdom', globals: true },
})
