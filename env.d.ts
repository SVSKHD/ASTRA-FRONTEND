/// <reference types="vite/client" />
interface ImportMetaEnv {
  /** 'aureon' talks to the real backend, 'mock' uses in-memory adapters (default). */
  readonly VITE_ADAPTER?: 'aureon' | 'mock'
  readonly VITE_API_BASE?: string
  /** Skip the sign-in screen (prototype "startSignedIn"). */
  readonly VITE_START_SIGNED_IN?: string
}

/** Build identity, injected by vite.config.ts (also served as /version.json). */
declare const __BUILD__: { id: string; sha: string; message: string; builtAt: string }

