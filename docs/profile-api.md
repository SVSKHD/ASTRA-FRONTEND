# Profile API (copy of Aureon docs/53-profile.md)

The page at `spasta.online/profile`: a public, read-only portfolio and career timeline for
visitors, and an inline editor for the owner. Code: `app/profile/document.py` (the document,
the public filter, the legacy conversion), `app/services/profile.py`, `app/api/v1/profile.py`
(owner) and `app/api/v1/public.py` (public). Tables: schema `profile` (migration 0055).

## Who sees what

| Caller | Can |
|---|---|
| Anyone (no session) | `GET /api/public/profile[/{handle}]`: the **published** document after `public_view()` |
| Admin (the owner) | read the draft and published documents, save drafts, publish, unpublish, preview, upload images |
| Other signed-in users | nothing beyond the public read (403 on every owner route) |

`public_view()` runs on the server for every public response. It removes private sections,
entries, section items, skill groups and links, drops references (`related`, `order`) to
removed entries, and drops sections left empty. Private content is never sent to the browser
of a visitor; hiding buttons in the app is not the protection.

`/api/public/*` is outside Cloudflare Access (`CF_ACCESS_BYPASS_PATHS`) and rate limited per
IP (`PUBLIC_RATE_LIMIT_PER_MINUTE`), like the other public routes.

## The document

One JSON document per profile, validated by `Document` (unknown fields refused):

```
schema   1
hero     name, headline, roles[], summary, location, photo (image id), links[], ticker[]
sections [{ id, kind, title, size s|m|l|w, visibility, collapsed, body, items[], order[] }]
entries  [{ id, kind, title, org, role, summary, bullets[], tech[], start, end, ongoing,
            dates_text, location, logo, images[], links[], related[], facts[{k,v}],
            flow[{label,tech}], flow_label, visibility, featured }]
skills   [{ id, name, items[], visibility }]
```

- **Entries are the single source of truth** for the portfolio cards and the timeline. Entry
  kinds: work, business, project, education, certification, skill, research, achievement,
  personal. A section of kind experience / businesses / projects / education / certifications /
  achievements / research lists the entries of its kind (`order` sets their order).
- **Dates are partial**: `YYYY`, `YYYY-MM` or `YYYY-MM-DD`. `ongoing` has no end; an end needs
  a start; an end before the start is refused. An entry without a start is shown in the
  portfolio and listed as undated on the timeline; no date is ever guessed.
- **Ids** are stable slugs (`^[a-z0-9][a-z0-9-]{0,47}$`), unique per kind of object.
- **Links** are `https://`, `mailto:` or `tel:` only.
- **Images** are referenced by sha256 and must have been uploaded to that profile.

## Owner API (`/api/v1/profile`, admin, CSRF on writes)

| Route | Body | Result |
|---|---|---|
| `GET /` | | profiles, primary first |
| `GET /{handle}` | | `{handle, is_primary, draft, published, version, source, has_unpublished, updated_at, published_at}` |
| `PUT /{handle}/draft` | `{version, document}` | the profile, `version + 1`; 409 `stale` if `version` is not current; 422 `invalid_document` / `unknown_image` |
| `POST /{handle}/publish` | `{version}` | publishes the draft as it is at that version; 409 `stale` |
| `POST /{handle}/unpublish` | | the public page answers 404 |
| `GET /{handle}/preview` | | `{handle, document}`: the draft through `public_view()` |
| `POST /{handle}/images` | multipart `file` | `{id, content_type, size}`; PNG/JPEG/WebP/GIF by magic bytes (415), 5 MB (413), 300 per profile |
| `GET /{handle}/images/{id}` | | the image (drafts included) |

Every write is audited (`profile_draft_saved`, `profile_published`, `profile_unpublished`,
`profile_image_uploaded`) with the handle and version only, never document content.

## Public API (`/api/public`, no session)

| Route | Result |
|---|---|
| `GET /profile` | the primary profile: `{handle, document, published_at}`; 404 if unpublished |
| `GET /profile/{handle}` | the same for a handle |
| `GET /profile/{handle}/images/{id}` | an image, only while the published (public) document shows it |

## Carrying over the old portfolio

The dev01 app kept its portfolio in `public.portfolio_profiles` (id `hithesh`) with a bundled
copy in its source. On the first read with no profile yet, `ensure_primary()` converts the row
(or, with no row, the bundled copy now kept at `app/profile/legacy_default.json`) with
`from_legacy()` into the primary profile, published, because the old page was public.
`source` records which (`legacy`, `bundled`). The old row is left untouched.

`from_legacy()` drops template placeholders (`[Role]`, `[Company / Freelance]`, `[Degree]`,
`[Start ? End]` ...) instead of carrying them over as content, and reads dates only as written
(`Jan 2021 - Present` → `2021-01`, ongoing). The old data has no real dates, experience or
education; the timeline stays empty until the owner adds them.

## Not served yet (contracts)

These appear in the app only when Aureon serves them; until then the app says so and shows
nothing in their place.

**GitHub activity**: `GET /api/public/profile/{handle}/github` →
`{login, weeks: [{start: "YYYY-MM-DD", days: [int x7]}], total, fetched_at}`; contribution
counts from GitHub's contribution calendar for a login the owner set, cached server-side
(GITHUB_TOKEN stays on Aureon), at most daily. Off unless the owner turns it on.

**Learning progress on the profile**: `GET /api/public/profile/{handle}/learning` →
`{skills: [{id, label, mastery: 0..1, evidence: int}]}` for skills the owner chose to publish,
computed by `app/learning/mastery.py` from evidence (never estimated). Off unless chosen.
