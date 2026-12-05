# Astra Workspace

A liquid-glass personal productivity workspace — todos, calendar, notes,
reminders, timeline, the Bubbles assistant, Gmail Intelligence, an approval
inbox and Aureon agent orchestration — built with Vue 3, TypeScript, Pinia and
Tailwind. It implements the **Workspace v4** design from Claude Design and talks
to the Aureon backend (`SVSKHD/Aureon_agents_Assembler`).

```bash
npm install
npm run dev                          # mock data, opens on the sign-in screen (any password; "wrong" fails)
npm run build                        # production build: type-check + tests + vite; talks to Aureon (VITE_ADAPTER=aureon)
VITE_START_SIGNED_IN=1 npm run dev   # skip sign-in
VITE_ADAPTER=aureon AUREON_URL=http://localhost:8000 npm run dev   # real Aureon, /api proxied
npm run type-check
npm test
npm run build
```

## Backend wiring

All Aureon calls go through one typed client (`src/api/client.ts`) generated from the
backend's OpenAPI spec (`src/api/openapi.json`, taken from ASTRA dev01;
`npm run api:gen` regenerates `src/api/schema.d.ts`). A call that doesn't match the
backend fails type-check. With `VITE_ADAPTER=aureon`:

| Area | Aureon endpoints |
|---|---|
| Sign in / out, session restore on load, expiry (401), lockout (429) | `/api/auth/login`, `/logout`, `/me` |
| Account → active sessions, sign out one / everywhere | `/api/auth/sessions`, `DELETE /sessions/{id}`, `/sessions/revoke-all` |
| Agents list, status, schedule; pause / resume; run now | `/api/agents`, `/api/scheduler/jobs`, `/agents/{id}/pause|resume`, `/scheduler/jobs/{id}/run` |
| Agent logs and run history | `/api/agents/{id}/logs`, `/runs` |
| Approval inbox (engine + Claude tool approvals), approve with password or re-auth stamp, deny | `/api/v1/approvals/inbox`, `/approve`, `/deny`, `/reauth`, `/api/ai/approvals` |
| Environment keys: list, reveal, edit, delete, test | `/api/v1/settings`, `/{key}`, `/{key}/reveal`, `/{key}/test` |
| GitHub: connection, repositories, files, branches, commits, PRs, issues, Actions | `/api/v1/github/connection`, `/repositories`, `/repositories/{owner}/{repo}/*` |
| Connections panel | `/api/health/ready`, `/api/v1/system/integrations` + the above |
| Voice navigation (approvals, agents, repairs, PRs) | `/api/v1/voice/intent` |
| Bubbles conversation (Claude through Aureon, streamed) | `POST /api/ai/chat` (SSE) |
| Live approval updates while the inbox is open | `/api/v1/approvals/stream` (SSE), 30 s polling fallback |
| Deployments in Connections | `/api/v1/devops/deployments` |
| GitHub visibility / archive | `PATCH /api/v1/github/repositories/{owner}/{repo}/settings` |
| Tasks, notes, reminders, events, tags, timeline, workspace settings | `/api/finance/documents/{namespace}/{id}` (one document per item, namespaces `astra-ws4.*`), live updates via `/api/finance/changes` |

Requests are lazy and shared: after sign-in only health and the workspace load; each
integration loads when its dialog opens and polls only while it stays open. Identical
in-flight reads share one request, hidden tabs don't poll, focus/reconnect resyncs, and
sign-out cancels everything in flight. Speech uses the browser (Aureon has no speech API).

The backend is **Aureon Agents Assembler** (`SVSKHD/Aureon_agents_Assembler`); there is no
Firebase or Supabase in this app. The OpenAPI spec here is dev01's snapshot of that backend
(titled `Aureon_Agentic`). To refresh it from the Assembler itself, run its
`python scripts/export_openapi.py --out …`, copy the file to `src/api/openapi.json` and
`npm run api:gen`; any mismatch then shows up as a type error.

Workspace data uses the same document store as ASTRA dev01 but its own namespaces
(`astra-ws4.*`), so it never touches dev01's `aureon-notes` data. Unsaved changes are
retried; another device's edits arrive within ~5 s and never overwrite unsaved local edits.
If the Assembler build has no `/api/finance/documents` (404), Connections says so and the
workspace keeps working in the open tab only.

**Not available (no endpoint in Aureon's OpenAPI spec)** — shown as unavailable, never faked:
Gmail, agent create/configure/stop/delete, key rotation, repository create/rename/delete,
branch creation, Google sign-in / Calendar, passkeys, MFA, password reset.

Mocked surfaces are labelled in the UI. See [ARCHITECTURE.md](ARCHITECTURE.md)
for the code layout and conventions.

## Production

`dev02` is the production branch: the Private AI deployment poller builds it and serves it
at https://spasta.online (`/srv/www/spasta/current` → nginx → Cloudflare Tunnel), with
`/api/` proxied to Aureon Agents Assembler. Production builds use `.env.production`
(`VITE_ADAPTER=aureon`, same-origin API, no `/api/api` duplication).

Everything the app loads comes from the site itself, including fonts (bundled in
`src/styles/fonts.css`), so it works under the existing policy `font-src 'self'; style-src 'self'`.

`scripts/deploy.sh`, `Dockerfile` and `deploy/nginx/*` are kept for a standalone setup; the
production deployment doesn't use them.
