# Storage Manager API (`/api/v1/storage`)

Admin session on every route (403 otherwise); CSRF on every write. Errors: `{"detail": {"code", "message"}}`.
Sizes are bytes, times ISO-8601 UTC. Null means unknown and must be shown as unknown, never as 0.

The API never changes files itself. A host agent (`deploy/storage-agent`) scans an allowlist of
roots, publishes `inventory.json`, and carries out requests after checking every rule again.
Nothing is ever deleted automatically: expired trash is only *offered* for purging.

## GET /overview
`{agent: {state: "ok"|"stale"|"missing", generated_at, age_seconds}, disks: [Disk], consumers: [Consumer],
history: [{at, disk, used_bytes}], alerts: [{disk, level: "warning"|"critical", message}], config: Config, docker: Docker|null}`
- Disk `{id: "ssd"|"hdd", label, mount, total_bytes, used_bytes, available_bytes, reserved_bytes, percent, health: "ok"|"failing"|null}`
- Consumer `{id, label, service, disk, category, bytes|null, protected, note|null}`
- Config `{warn_percent, critical_percent, retention_days}`
- Docker `{images_bytes, build_cache_bytes, volumes_bytes, containers_bytes}` (overlap; do not sum)

## GET /items
Query: `q`, `category`, `disk`, `root`, `service`, `state` (`eligible|protected`), `unused_days` (int), `min_bytes`,
`sort` (`size|modified|name`), `order` (`asc|desc`), `limit` (max 200), `offset`.
→ `{items: [Item], total, total_bytes, truncated, categories: [{id, label, count, bytes}]}`
- Item `{id, name, path, root, disk, category, service, kind: "file"|"dir"|"image"|"container"|"volume",
  bytes|null, modified_at|null, media_type|null, preview: "image"|"video"|"audio"|"text"|null,
  protected, protect_reason|null, actions: ["trash"|"move"|"remove_image"], detail|null}`
- Categories: `images, videos, audio, aquakart, spasta_studio, ai_assets, models, backups, jenkins, temp, docker_images,
  docker_containers, docker_volumes, other`. `truncated` = the scan hit its file limit.

## GET /folders   query `root`, `path` (default ""), `limit` (max 200), `offset`
→ `{root|null, label|null (the library's name), path, current: Item|null, folders: [Item], items: [Item], total, shortcuts: [{label, root, path}], truncated}`
Without `root`: the libraries (`folders`) and shortcuts. `folders` are not paged; `items`/`total` are the files here.
A folder is an Item of kind `dir` with `folder` (its path inside `root`, "" for the library itself) and `files` (files below it).
A `dir` item with `folder: null` is measured as a whole and cannot be opened. 404 `not_found` when the last scan has no such folder.
Folder ids work in POST /plans like item ids; a folder is protected when anything below it is.

## GET /items/{id}/preview
The file itself (Range supported) with its media type, `nosniff`, sandbox CSP. Text: first 64 KiB as text/plain.
404 `not_found`, 409 `preview_unavailable` (it cannot be read; SSD files need the agent running).

## GET /duplicates
`{groups: [{sha256, bytes, wasted_bytes, items: [Item]}], scanned_at|null, partial}`

## POST /plans   body `{action: "trash"|"move"|"remove_image"|"restore"|"purge", ids: [..1-200]}`
Changes nothing. → `{plan_id, action, expires_at, items: [{id, name, path, bytes, ok, reason|null}],
ok_count, blocked_count, estimated_bytes, estimated_disk: "ssd"|"hdd"|null, affected_services: [..], warnings: [..], reversible,
needs_password: true}`. `estimated_bytes` = space freed on `estimated_disk` (0 when a trash stays on the same disk).

## POST /plans/{plan_id}/execute   body `{password, confirm: true}`
202 → Operation. 403 `reauth_failed`, 404 `plan_not_found` (a wrong password does not use up the plan; expired, used, or another admin's), 409 `nothing_to_do`,
503 `agent_unavailable`. A plan runs once and never includes blocked items.

## GET /operations?limit → `{items: [Operation]}` (newest first), GET /operations/{id} → Operation
Operation `{id, action, state: "queued"|"running"|"done"|"partial"|"failed", requested_by, created_at, finished_at|null,
estimated_bytes, actual_bytes|null, items: [{id, name, path, state: "queued"|"done"|"skipped"|"failed", message|null}]}`

## GET /trash
`{items: [{id, name, disk, original_path, bytes, deleted_at, expires_at, expired, deleted_by}], total_bytes, retention_days}`

## PUT /config (no password: it deletes nothing)   body Config (warn 50-98, critical > warn and ≤ 99, retention 1-365) → Config
