/**
 * Aureon's document store — the same one ASTRA dev01 keeps its workspace in.
 *
 *   GET    /api/finance/documents/{namespace}?limit&offset   page through a namespace
 *   PUT    /api/finance/documents/{namespace}/{doc_id}        {data, merge}
 *   DELETE /api/finance/documents/{namespace}/{doc_id}
 *   GET    /api/finance/changes?since=cursor                  documents + tombstones since the cursor
 *
 * Namespaces match ^[A-Za-z0-9_.-]{1,64}$; doc ids are at most 256 chars.
 */
import { aureon, must, type Schemas } from '@/api/client'

export type DocumentOut = Schemas['DocumentOut']
export type ChangesOut = Schemas['ChangesOut']

const PAGE = 500

export const documents = {
  /** Every document in a namespace. */
  async list(namespace: string, signal?: AbortSignal): Promise<DocumentOut[]> {
    const out: DocumentOut[] = []
    for (let offset = 0; ; offset += PAGE) {
      const page = must(await aureon.GET('/api/finance/documents/{namespace}', { params: { path: { namespace }, query: { limit: PAGE, offset } }, signal }))
      out.push(...page.items)
      if (page.items.length < PAGE || out.length >= page.total) return out
    }
  },
  /** keepalive: the request survives the page closing or reloading (small bodies only) */
  async put(namespace: string, docId: string, data: Record<string, unknown>, o: { keepalive?: boolean } = {}) {
    return must(await aureon.PUT('/api/finance/documents/{namespace}/{doc_id}', { params: { path: { namespace, doc_id: docId } }, body: { data, merge: false }, keepalive: o.keepalive }))
  },
  async remove(namespace: string, docId: string, o: { keepalive?: boolean } = {}) {
    const r = await aureon.DELETE('/api/finance/documents/{namespace}/{doc_id}', { params: { path: { namespace, doc_id: docId } }, keepalive: o.keepalive })
    // already gone is fine
    if (r.response.status !== 404) must(r)
  },
  /** Changes after the cursor (first call: an ISO time a little in the past). */
  async changes(since: string, signal?: AbortSignal): Promise<ChangesOut> {
    return must(await aureon.GET('/api/finance/changes', { params: { query: { since } }, signal }))
  },
}

/** A tombstone for a document is kind 'document', ref '<namespace>/<doc_id>'. */
export function tombstoneTarget(t: { kind: string; ref: string }): { namespace: string; docId: string } | null {
  if (t.kind !== 'document') return null
  const i = t.ref.indexOf('/')
  return i > 0 ? { namespace: t.ref.slice(0, i), docId: t.ref.slice(i + 1) } : null
}
