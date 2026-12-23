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

/** Where each shared component, global class and directive is used (component-map.ts). */
declare module 'virtual:component-map' {
  const map: {
    name: string
    kind: 'component' | 'class' | 'directive' | 'api'
    file?: string
    uses: { file: string; n: number }[]
  }[]
  export default map
}
