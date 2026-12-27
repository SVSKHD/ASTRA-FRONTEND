/** Answers of a pretend Studio. The types are the pinned contract's, so a contract change breaks these first. */
import type { StudioAccount, StudioApproval, StudioAsset, StudioBrand, StudioGrant, StudioJob, StudioProject, StudioProjectSummary, StudioRevision, StudioUpload } from '@/services/studio'

export const ME = '11111111-1111-4111-8111-111111111111'
export const AT = '2026-01-02T03:04:05Z'
export const brandOf = (x: Partial<StudioBrand> = {}): StudioBrand => ({ id: 'motiondozze', name: 'MotionDozze', capabilities: ['view', 'edit', 'approve'], ...x })
export const grantOf = (x: Partial<StudioGrant> = {}): StudioGrant => ({ brand_id: 'motiondozze', user_id: ME, email: 'me@example.com', capabilities: ['view'], created_at: AT, granted_by: null, ...x })
export const assetOf = (x: Partial<StudioAsset> = {}): StudioAsset => {
  const id = x.id ?? 'original_video'
  return {
    id, role: 'original_video', media_type: 'video/mp4', bytes: 5_000_000, media: { width: 1080, height: 1920, seconds: 28.4 }, sha256: 'a'.repeat(64), visual_hash: null,
    url: `/api/v1/studio/brands/motiondozze/projects/p1/assets/${id}/content`, available: true, archived: false, proxy_of: null, origin: 'import', license: '', attribution: '', ...x,
  }
}
export const summaryOf = (x: Partial<StudioProjectSummary> = {}): StudioProjectSummary => ({
  brand_id: 'motiondozze', id: 'p1', title: 'Leg day', state: 'active', native: false, render_required: false, current_revision: 3, cover_asset_id: null, video_asset_id: 'original_video', created_at: AT, updated_at: AT, ...x,
})
export const projectOf = (x: Partial<StudioProject> = {}): StudioProject => ({ ...summaryOf(), caption: 'Three moves', content_hash: 'c'.repeat(64), assets: [assetOf()], approval: null, ...x })
export const revisionOf = (x: Partial<StudioRevision> = {}): StudioRevision => ({
  number: 3, title: 'Leg day', caption: 'Three moves', note: '', content_hash: 'c'.repeat(64), visual_hash: 'v'.repeat(64), cover_asset_id: null, video_asset_id: 'original_video', render_required: false,
  timeline: null, timeline_validation: 'none', frame_edit: null, created_at: AT, created_by: ME, ...x,
})
export const jobOf = (x: Partial<StudioJob> = {}): StudioJob => ({
  id: '22222222-2222-4222-8222-222222222222', kind: 'import', status: 'queued', progress: 0, attempts: 0, max_attempts: 3, cancel_requested: false, created_at: AT, started_at: null, finished_at: null, created_by: ME,
  error: null, error_code: null, project_id: null, result: null, ...x,
})
export const uploadOf = (x: Partial<StudioUpload> = {}): StudioUpload => ({ id: 'f'.repeat(32), bytes: 10, offset: 0, max_piece_bytes: 4, ...x })
export const accountOf = (x: Partial<StudioAccount> = {}): StudioAccount => ({
  id: '33333333-3333-4333-8333-333333333333', platform: 'instagram', external_id: '178', username: 'motiondozze', status: 'connected', scopes: [], token_expires_at: null, last_error_code: null, connected_at: AT, ...x,
})
const file = { assetId: 'original_video', sha256: 'a'.repeat(64), bytes: 5_000_000, mediaType: 'video/mp4' }
export const approvalOf = (x: Partial<StudioApproval> = {}): StudioApproval => ({
  id: '44444444-4444-4444-8444-444444444444', project_id: 'p1', revision: 3, status: 'active', artifact_hash: 'h'.repeat(64), approved_at: AT, approved_by: ME, ended_at: null, ended_by: null, ended_reason: null,
  artifact: {
    version: 1, brand: 'motiondozze', projectId: 'p1', revision: 3, contentHash: 'c'.repeat(64), title: 'Leg day', caption: 'Three moves', video: file, cover: null,
    destinations: [
      { accountId: 'x1', platform: 'instagram', externalId: '178', username: 'motiondozze', postType: 'reel', title: 'Leg day', caption: 'Stored caption', options: {}, media: [] },
      { accountId: 'x2', platform: 'youtube', externalId: 'UC1', username: 'MD Fitness', postType: 'short', title: 'Leg day #shorts', caption: 'Text for YouTube', options: { made_for_kids: false, privacy: 'private' }, media: [] },
    ],
  },
  ...x,
})
