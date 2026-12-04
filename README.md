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
| Tasks, notes, reminders, events, tags, timeline, workspace settings | `/api/finance/documents/{namespace}/{id}` (one document per item, namespaces `astra-ws4.*`), live updates via `/api/finance/changes` |

Agents, approvals and health refresh every 15–30 s while the tab is visible.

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

**Not wired (no endpoint in Aureon's OpenAPI spec):** Gmail Intelligence (mock contract in
`src/services/gmail.ts`), agent create/stop/delete, key rotation, Google sign-in / Calendar,
passkeys, MFA, password reset.

Mocked surfaces are labelled in the UI. See [ARCHITECTURE.md](ARCHITECTURE.md)
for the code layout and conventions.

## Deploy (Spasta server, next to dev01)

Same pipeline as dev01's `scripts/deploy.sh`, but **separate by default**: releases go to
`/srv/www/spasta-dev02` with their own lock and state files, so dev01's live site
(`/srv/www/spasta`, spasta.online) is never touched.

One-time setup on the server:

```bash
git clone -b dev02 https://github.com/SVSKHD/ASTRA-FRONTEND ~/astra-dev02
sudo mkdir -p /srv/www/spasta-dev02/releases && sudo chown -R "$USER" /srv/www/spasta-dev02
sudo cp ~/astra-dev02/deploy/nginx/astra-dev02.conf /etc/nginx/sites-available/
sudo ln -s /etc/nginx/sites-available/astra-dev02.conf /etc/nginx/sites-enabled/
sudo certbot --nginx -d dev02.spasta.online     # DNS for dev02.spasta.online must point at the server
sudo nginx -t && sudo nginx -s reload
```

Each deploy (pulls `origin/dev02`, builds in `node:22-alpine`, publishes, smoke-checks, rolls back on failure):

```bash
~/astra-dev02/scripts/deploy.sh            # or --force / --rollback
```

`/api/` is proxied to Aureon on `127.0.0.1:8000`, the same upstream as dev01, so the
session and CSRF cookies work on the same origin. To make dev02 the live spasta.online
instead, stop dev01's deploys and run with `SPASTA_WEB_ROOT=/srv/www/spasta SMOKE_HOST=spasta.online`.

Docker image (any host): `docker build -t astra-workspace .` — serves the SPA on port 80;
put it behind a proxy that routes `/api/` to Aureon.
