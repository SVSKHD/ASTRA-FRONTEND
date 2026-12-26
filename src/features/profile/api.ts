/**
 * Aureon's profile API (docs/profile-api.md). The public read needs no session; everything else
 * is the owner's (admin) and CSRF-protected by the shared client. A route this Aureon doesn't
 * serve yet sets `profileServer.missing`, and the page says so; nothing is simulated.
 */
import { reactive } from 'vue'
import { API_BASE, aureon, csrfToken, errorMessage } from '@/api/client'
import type { OwnedProfile, ProfileDoc, PublicProfile } from './types'

type Res = { data?: unknown; error?: unknown; response: Response }
type Untyped = {
  GET(path: string, init?: Record<string, unknown>): Promise<Res>
  POST(path: string, init?: Record<string, unknown>): Promise<Res>
  PUT(path: string, init?: Record<string, unknown>): Promise<Res>
}
const api = aureon as unknown as Untyped
const OWN = '/api/v1/profile'
const PUB = '/api/public/profile'

export const profileServer = reactive({ missing: false })

export class ProfileError extends Error {
  constructor(
    message: string,
    public status: number,
    public code: string | null,
  ) {
    super(message)
  }
}
const FIXED: Record<string, string> = {
  stale: 'This profile was changed in another window. Reload to see the latest version.',
  unknown_image: 'An image in the profile wasn’t uploaded. Upload it again.',
  too_large: 'Images are limited to 5 MB.',
  unsupported_type: 'Use a PNG, JPEG, WebP or GIF image.',
}
const routeMissing = (r: Res) => (r.response.status === 404 && (r.error as { detail?: unknown })?.detail === 'Not Found') || r.response.status === 405

async function call<T>(p: Promise<Res>): Promise<T> {
  let r: Res
  try {
    r = await p
  } catch (e) {
    throw new ProfileError((e as Error).message || 'Network error', 0, 'network')
  }
  if (routeMissing(r)) {
    profileServer.missing = true
    throw new ProfileError('The profile needs an Aureon update that isn’t on this server yet.', r.response.status, 'needs_update')
  }
  if (!r.response.ok || r.error !== undefined) {
    const { message, code } = errorMessage(r.error, `Aureon answered HTTP ${r.response.status}`)
    throw new ProfileError((code && FIXED[code]) || message, r.response.status, code ?? null)
  }
  return r.data as T
}

export const profileApi = {
  /** The published profile with private parts removed by Aureon. 404 = not published. */
  public: (handle?: string) => call<PublicProfile>(api.GET(handle ? `${PUB}/${handle}` : PUB)),
  list: () => call<OwnedProfile[]>(api.GET(OWN)),
  get: (handle: string) => call<OwnedProfile>(api.GET(`${OWN}/${handle}`)),
  save: (handle: string, version: number, document: ProfileDoc) =>
    call<OwnedProfile>(api.PUT(`${OWN}/${handle}/draft`, { body: { version, document } })),
  publish: (handle: string, version: number) => call<OwnedProfile>(api.POST(`${OWN}/${handle}/publish`, { body: { version } })),
  unpublish: (handle: string) => call<OwnedProfile>(api.POST(`${OWN}/${handle}/unpublish`)),
  preview: (handle: string) => call<PublicProfile>(api.GET(`${OWN}/${handle}/preview`)),
  /** Upload an image; progress is the real bytes sent (XHR), never a timer. */
  upload: (handle: string, file: File, onProgress?: (fraction: number) => void) =>
    new Promise<{ id: string; content_type: string; size: number }>((resolve, reject) => {
      const fd = new FormData()
      fd.append('file', file, file.name)
      const x = new XMLHttpRequest()
      x.open('POST', `${API_BASE}${OWN}/${handle}/images`)
      x.withCredentials = true
      const t = csrfToken()
      if (t) x.setRequestHeader('X-CSRF-Token', t)
      x.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total)
      x.onload = () => {
        let body: unknown = null
        try {
          body = JSON.parse(x.responseText || 'null')
        } catch {
          body = null
        }
        if (x.status >= 200 && x.status < 300) return resolve(body as { id: string; content_type: string; size: number })
        if (x.status === 413) return reject(new ProfileError(FIXED.too_large, 413, 'too_large'))
        const { message, code } = errorMessage(body, `Aureon answered HTTP ${x.status}`)
        reject(new ProfileError((code && FIXED[code]) || message, x.status, code ?? null))
      }
      x.onerror = () => reject(new ProfileError('The upload didn’t reach the server.', 0, 'network'))
      x.send(fd)
    }),
}

/** Where an image is served: the owner's route while editing, the public one for visitors. */
export const imageUrl = (handle: string, id: string, owner: boolean) =>
  `${API_BASE}${owner ? OWN : PUB}/${handle}/images/${id}`
