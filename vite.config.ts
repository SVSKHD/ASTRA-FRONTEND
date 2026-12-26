import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'
import { execSync } from 'node:child_process'
import type { Plugin } from 'vite'
import { componentMap } from './component-map'

/**
 * Build identity: embedded in the bundle (__BUILD__) and written to /version.json, so a running
 * app can tell when the server is serving a newer frontend (see stores/version.ts).
 */
function buildInfo() {
  let sha = process.env.GITHUB_SHA || ''
  let message = ''
  try {
    sha ||= execSync('git rev-parse HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
    message = execSync('git log -1 --format=%s', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
  } catch {
    /* not a git checkout */
  }
  const builtAt = new Date().toISOString()
  return { id: `${sha.slice(0, 12) || 'local'}-${Date.parse(builtAt).toString(36)}`, sha, message, builtAt }
}
const BUILD = buildInfo()
const versionFile = (): Plugin => ({
  name: 'astra-version',
  apply: 'build',
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify(BUILD) + '\n' })
  },
})

export default defineConfig({
  plugins: [vue(), versionFile(), componentMap(fileURLToPath(new URL('./src', import.meta.url)))],
  define: { __BUILD__: JSON.stringify(BUILD) },
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: {
    // Aureon runs same-origin in production (nginx). In dev, proxy /api to it.
    proxy: { '/api': { target: process.env.AUREON_URL || 'http://localhost:8000', changeOrigin: true } },
  },
  // jsdom with Node's fetch realm and jsdom's storage on every supported Node: see vitest.environment.ts
  test: { environment: './vitest.environment.ts', globals: true },
})
