# Studio API (`/api/v1/studio`)

The backend is Aureon's Spasta Studio (its docs/54, 55 and 58). **It is not deployed yet.** Until
`GET /api/v1/studio/brands` answers, the menu entry stays hidden and `/studio` says that the server
needs an update.

## The pinned contract

| File | What |
|---|---|
| `src/api/openapi-studio.json` | copy of Aureon's `docs/openapi-studio.json` |
| `src/api/openapi-studio.pin.json` | the Aureon commit it was copied from, and its SHA-256 |
| `src/api/studio.d.ts` | generated from it: `npm run api:gen:studio` |

`src/api/__tests__/studioContract.test.ts` fails when these three disagree, or when
`services/studio.ts` calls a route the contract doesn't have. To take a newer contract: copy the
file, write its commit and `sha256sum` into the pin, run `npm run api:gen:studio`, then fix what the
type check reports.

## What the app uses

| Screen | Calls |
|---|---|
| Menu entry, brands | `GET /brands` |
| Access (administrators) | `GET /grants`, `PUT` and `DELETE /brands/{brand}/grants/{user_id}` |
| Project list | `GET .../projects?state&cursor`, `POST .../projects`, `POST .../imports` |
| Project | `GET .../projects/{id}`, `POST .../revisions` (title and caption) |
| Files | `POST`, `GET`, `PUT`, `DELETE .../uploads`, `POST .../complete` |
| Approval | `GET .../accounts`, `GET .../revisions/{n}`, `POST` and `DELETE .../approvals` |
| Background work | `GET .../jobs`, `GET .../jobs/{id}`, `POST .../jobs/{id}/cancel` |

## Rules

- **Jobs.** Every 2 s, after a minute every 10 s, not while the page is hidden. After eight
  unanswered polls the app says it lost sight of the job; "Look again" only reads.
- **`needs_review`.** The outcome is unknown. It is never repeated and there is no "try again".
- **Conflicts.** The project is read again, the typed text stays, both versions are shown. Putting
  the changes on the newest version and saving are two separate steps. Only changed fields are sent.
- **Lost answers.** An import keeps its idempotency key until there is a definite answer. Creating a
  project has no key, so the app asks to look in the list first.
- **Uploads.** The server's `offset` is the only truth. A paused or failed upload goes on as long as
  this page stays open; Studio keeps an unfinished one for a day.
- **Approval.** After approving, the screen shows the answer's `artifact`. If it has a shape this app
  doesn't know, it shows the record itself. `checks_failed` needs a second, explicit yes.

## Gaps in the contract

- No list of people and no list of all brands. The access page offers people who already have a
  grant, yourself, or a user ID; brands come from your grants, everybody's grants and the three that
  Aureon's migration creates.
- `artifact`, a job's `result` and `media` are untyped objects; the app checks what it reads.
- Raw upload bodies are typed as text by the generator.
- The CSRF header is a required parameter on every write, although the client's middleware sets it.
- A project summary has no address for its cover, only its id; the app builds the asset's address.
- `POST .../projects` takes no idempotency key.
