# Aureon backend audit for the Fitness module (read-only)

Repo: `/home/claude/aureon_agents_assembler`. HEAD `22d280a` ("Progress: AI workspace test results"),
branch `claude/ai-workspace`, clean tree. Alembic head is **0039**.
**Unverified:** the merge into `main`. The local `origin/main` ref is stale (`4a8cc28`), HEAD is not an
ancestor of it, and I did not run `git fetch` (read-only audit). Check this before you branch.
There is no fitness or workout code anywhere in the backend (`grep -ri fitness|workout app docs` finds nothing).

Paths below are relative to the repo root.

---

## 1. App layout

### Routers
- `app/api/router.py` builds `api_router = APIRouter(prefix="/api")` and calls `include_router` once per module.
  - Each module comes from `app/api/v1/*.py` and owns a `router = APIRouter(prefix=..., tags=[...])`.
  - Prefixes are mixed. Older modules use `/finance`, `/ai/artifacts` and `/ai`. Newer modules use `/v1/...`: `/v1/voice`, `/v1/settings`, `/v1/music`.
  - A new module is registered by adding an import and an `include_router` line to `app/api/router.py`, with a comment naming its doc. Docs are numbered `docs/NN-*.md`; the next one is `docs/49-…`.
- Each router module declares exactly one UI module, as `UI_MODULE = ui_module(name, label=, group=, icon=, order=)` (`app/api/ui.py:110`).
  - Finance uses `group="personal", order=30` (`app/api/v1/finance.py:51`).
  - `app/api/ui.py` derives `x-ui` metadata and the manifest from the routes. Its safety rules (`SAFETY_RULES`, line ~55) force every unsafe method to at least `confirm`.
  - `tests/test_ui_manifest*.py` check the manifest.
- App state is built in `app/main.py:95-160`:
  - `app.state.sessionmaker`
  - `app.state.ai`: the `ClaudeGateway` (line 101), rebuilt when the AI settings change
  - `app.state.ai_providers`
  - `app.state.registry`
  - `app.state.agent_paused` (line 122)
  - `app.state.redis`
  - The Claude agent heartbeat (lines 124-139)

### Auth (session cookie) — `app/auth/deps.py`
- `DbSession` (l.22) is an `AsyncSession` from `get_session` (`app/db/session.py:33`).
- `get_current` (l.47) reads `settings.session_cookie_name`, resolves it via `AuthService.resolve`, and raises a plain 401 `"not authenticated"`. It is exposed as `Current` (l.58).
- `require_csrf` (l.61) runs a double-submit check on the `x-csrf-token` header. The header must equal the CSRF cookie and `HMAC(SECRET_KEY, session token)`, and it is skipped for GET/HEAD/OPTIONS. It is exposed as `CsrfProtected` (l.79).
- `require_admin` builds on `CsrfProtected` and is exposed as `AdminRequired` (l.88). The role is `user.role.name == "admin"`; the test users have `role_id=2`, which is "user".
- Convention: GET handlers take `current: Current` and writes take `current: CsrfProtected`.
  - `tests/test_route_auth.py:344` enforces CSRF on every unsafe route.
  - `:317` enforces auth on every route outside `PUBLIC` (l.19).
  - `:357` pins the `ADMIN` set (l.120). Any new admin route must be added there.

### Rate limiting
- `app/api/v1/ai.py:109` `_rate_limit(request, user_id, per_minute, bucket)` is re-exported as `rate_limit` (l.~135).
  - It is a Redis fixed window, `rl:{bucket}:{user_id}:{minute}`, and returns 429 `{"code":"rate_limited"}`.
  - It fails open when Redis is unavailable. `transcribe` already reuses it, and Fitness AI should too, with bucket `"fitness-ai"`.
- `app/auth/rate_limit.py`: login only (`LoginRateLimiter`).
- `app/agents/trading/ratelimit.py`: `BrokerRateLimiter`, with windows keyed by name. Settings uses it for writes per 10 min (`app/api/v1/app_settings.py:40`).

### Error convention (inconsistent; follow the newest)
- Newest, and the one to copy: `HTTPException(status, {"code": key, "message": msg})`, built by the `_err` helpers in `app/api/v1/ai_artifacts.py:55` and `app/api/v1/ai.py:87`. `docs/48` (deviation 1) states this is the convention.
- `GatewayError` maps to `{"code": exc.code, "message": str(exc)}` (`app/api/v1/ai.py:863` `_gateway_http`).
- Finance uses the legacy shape `{"code","detail"}` (`app/api/v1/finance.py:63` `_fail`). Do not copy it.
- `deps.py` uses plain-string details for 401/403.

### Pagination
- `app/schemas/common.py`: `Page[T] {items, total, limit, offset}`.
- Finance takes `Limit = Query(ge=1, le=500)` with a default of 50 and `Offset = Query(ge=0)` (`finance.py:54-55`), plus `updated_since: datetime` (strictly `>`).
- Agents use `le=200`. Music uses `page/page_size` (an outlier).
- Lists are ordered `updated_at desc, id`.

### Change sync pattern (worth copying)
- `GET /api/finance/changes?since=` (`app/api/v1/finance.py:298`, `app/services/finance.py:345-401`).
  - It returns `{cursor, truncated, <lists>, deleted:[{kind, ref, deleted_at}]}`.
  - The cursor is taken before reading. On truncation the cursor steps back 1µs, so duplicates are possible and gaps are not.
  - Deletes come from `core.finance_tombstones` (`app/models/finance.py:~150-170`).
  - A `since` without a UTC offset answers 422 `naive_since`.

---

## 2. Persistence

### Models
- Models live in `app/models/<area>.py`. The declarative `Base` (`app/db/base.py`) has the naming convention `ix_/uq_/ck_/fk_/pk_` (l.8-14).
  - Every model module must be imported in `app/models/__init__.py` so that `Base.metadata` is complete for Alembic.
- Postgres schemas in use, each set with `__table_args__ = (..., {"schema": "<s>"})`:
  - `core`: users, sessions, app_settings, finance_identities, finance_tombstones
  - `audit`
  - `ai`: conversations, messages, tool_calls, usage, approvals, artifacts, artifact_versions, model_inventory, model_calls
  - `agents`
  - `trading`, `dhan`, `mt5`, `github`, `devops`, `aureon`, `spasta`
  - `orch` (0036)
  - `music` (0037; `app/models/music.py`, `S = "music"`)
  - Legacy `public.*` finance tables, declared via `MetaData(schema="public")` (`app/models/finance.py:45`)
- Conventions in the new tables (`ai.artifacts` in 0039, `music.*` in 0037):
  - `id uuid server_default gen_random_uuid()` or `BigInteger Identity(always=True)`
  - `user_id uuid NOT NULL FK core.users ON DELETE CASCADE`
  - `created_at`/`updated_at timestamptz server_default now()`
  - Check constraints for enums
  - Composite indexes `(user_id, updated_at)`

### Alembic
- Files are `alembic/versions/YYYYMMDD_NNNN_<slug>.py` with `revision = "NNNN"` and `down_revision = "NNNN-1"`.
- Each file's docstring says what changes, what the downgrade refuses, and the grants.
- The latest is `alembic/versions/20261222_0039_ai_workspace.py` (`revision="0039"`, `down_revision="0038"`). **The next is 0040**, e.g. `20261223_0040_fitness.py`.
- `alembic/env.py`:
  - The version table is `public.aureon_alembic_version`.
  - `include_object` never touches reflected-only tables.
  - Migrations run as `MIGRATIONS_DATABASE_URL`, the migrator role.
- New schemas are created inside the migration with `op.execute("CREATE SCHEMA IF NOT EXISTS <s>")` (0037 l.~45).
- Downgrade pattern: **refuse while user data exists** (0039 `downgrade()`, 0037 docstring). Widening a CHECK is done the 0035 way (`20261122_0035_kratos_ai_usage.py`): drop and recreate `ck_usage_budget`. On downgrade, if rows exist, the old check comes back `NOT VALID`.
- `tests/test_migrations_rollback.py` walks every revision from 0010 to head, down and up, on a scratch DB. It also asserts a single head and that `def downgrade()` exists. 0040 is picked up automatically.

### Grants (0038/0039 pattern)
- `20261219_0038_orch_music_grants.py`: a `DO $$` block runs over every non-superuser role with USAGE on `trading`.
  - Each gets `GRANT USAGE ON SCHEMA s`.
  - Roles with INSERT on `trading.trading_signals` get DML on all tables and sequences, plus `ALTER DEFAULT PRIVILEGES` for both.
  - SELECT-only roles get SELECT.
  - It is idempotent, and its downgrade keeps the grants.
- 0039 does the same per table, keyed off `ai.messages` privileges.
- `deploy/sql/roles.sql:164-165` holds the `dml_schemas` array (`'core','ai',…,'orch','music'`). **Add `'fitness'`** so that re-running roles.sql keeps it.
  - Without this, the app hits "permission denied for schema" (the 0038 incident).
  - `tests/test_db_roles.py` runs roles.sql on a scratch DB.

### Per-user isolation
- There is **no RLS** in the app schemas: no `ROW LEVEL SECURITY` or `CREATE POLICY` in alembic, deploy or app.
- Isolation is enforced **in the service and router layer**: every query adds `user_id == current.user.id`, and another user's id answers **404**, exactly like a missing row.
  - `app/api/v1/ai_artifacts.py:122` `_owned()`
  - `app/services/finance.py:1-7` (docstring), `_mine()` (l.91)
- Admins get **no extra visibility** into personal data (asserted in `tests/test_finance_db.py:169-170`).

### Soft delete
- Almost none. `ai.conversations.archived_at` is an archive, not a delete. Deletes are hard; finance writes a tombstone row for sync (`app/services/finance.py:339`).
- Fitness proposal: hard delete plus a tombstone for most entities. Sessions and custom exercises get `deleted_at` (soft delete), so history keeps resolving names and records can be recomputed. Purge on "delete all".

---

## 3. The generic document store (`/api/finance/documents`)

How it works:
- Router: `app/api/v1/finance.py:193-238`. Service: `app/services/finance.py:249-343`. Table: `public.astra_documents` (`app/models/finance.py:110-119`).
- Endpoints: `GET /api/finance/documents/{namespace}` (paged, `updated_since`), and `GET/PUT/DELETE …/{namespace}/{doc_id}`.
  - `PUT` takes `{data: object, merge: bool}` with Firestore `setDoc` semantics: replace, or shallow merge.
- Namespace pattern: `^[A-Za-z0-9_.-]{1,64}$`. `doc_id` is at most 256 characters.
- Owner: the `aureon_user_id` column. Another owner's doc is 404, and PUT will never overwrite it.
- Deletes write `core.finance_tombstones(kind='document', ref='<ns>/<id>')`. `/api/finance/changes` returns all documents of **all namespaces** for the user, plus tombstones.

Used by ASTRA today:
- `/home/claude/repo/app/src/services/documents.ts` and `stores/workspaceSync.ts:29-38`.
- Namespaces `astra-ws4.tasks|notes|reminders|events|tags|log|projects|prefs`.
- Last write wins per item. The client polls `/changes` every 5–30 s.

Limits and pitfalls:
- **The primary key is `(namespace, doc_id)` globally, not per user** (`models/finance.py:113-114`). Two users who pick the same doc id collide, and the second user gets 404 on PUT. Client ids must be UUIDs.
- **No size cap on `data`** beyond the nginx `client_max_body_size 2m` (`deploy/nginx/api-spasta-online.conf:26`). There is no per-namespace count limit and no schema validation; `data` is any dict.
- `/changes` has **no namespace filter**. Every fitness doc would ride along in the workspace poll of every open tab, capped by `FINANCE_CHANGES_MAX_ROWS=5000` (`config.py:728`). High-churn workout sets would bloat that poll and its truncation.
- No relational queries. The server can't compute personal records, history comparisons, weekly volume, an export by date range, or AI context without loading everything. No optimistic concurrency: no version or If-Match.
- It is a legacy `public` table shared with the old app (finance claim flow).

**Recommendation: dedicated `fitness.*` tables, with the document store used only for the integrations.**

Use dedicated tables because:
- They give server-validated, typed records. The task forbids fabricated statistics, so personal records and stats must be computed from validated rows, not client JSON.
- Isolation can be enforced in SQL, including composite FKs `(session_id, user_id)`.
- Each table gets its own `/changes` feed, so the workspace poll does not grow.
- Export, delete-all and AI context are easy to build from the same rows.
- Version columns allow the active session to be persisted safely.

Keep the document store for:
- **Calendar, Todo and Reminders integration.** Those modules already live in `astra-ws4.events`, `astra-ws4.tasks` and `astra-ws4.reminders`. The frontend writes or updates an event, todo or reminder document (UUID doc id, with a `source:{kind:'fitness', scheduled_id}` field) and stores that doc id on the `fitness.scheduled_workouts` row.
- Optionally, pure UI preferences (`astra-ws4.prefs`).

---

## 4. Agents Assembler

There are two layers.

1. **Process registry**: `app/agents/registry.py`.
   - `AgentSpec(id, name, kind)` (l.30); `CLAUDE = AgentSpec("claude", …, "llm")` (l.36).
   - `AgentRegistry.register`, `heartbeat`, `start_run`/`finish_run`/`record_run` (l.110-180), and `log`.
   - `Heartbeat` (l.198) runs in the background and feeds the admin pause flag via `on_paused`. In main.py it sets `app.state.agent_paused[id]` (l.122-139). The AI routes check that flag in `_gateway` (`api/v1/ai.py:74-85`) and answer 503 `ai_paused`.
   - Tables are `agents.agents` and `agent_runs`/`agent_logs`/`scheduled_jobs` (`app/models/agents.py`).
   - API: `app/api/v1/agents.py`. **`GET /api/agents/{id}/runs` is readable by any signed-in user** (l.119, `_: Current`), so `AgentRun.details` must never hold a user id or fitness content. Pause and resume are admin-only and audited (l.212-223).
2. **Orchestrator manifests**: `app/orchestrator/registry.py`.
   - `Manifest` (l.~62) and `builtin_manifests()` (l.135).
   - `_internal(id, name, desc, internal_ids, actions, requires_approval=, role=)` (l.~245): health is aggregated from the heartbeats of `internal_ids`.
   - `_not_implemented(...)` declares disabled placeholders.
   - Scopes: `app/orchestrator/scopes.py`.
   - `tests/test_orchestrator_registry.py:30` keeps a `REQUIRED_AGENTS` set. Adding `fitness` is additive.
   - Served at `/api/v1/orchestrator/agents` (`api/v1/orchestrator.py:290`).
3. **AI "agents"** are separate, in `app/ai/agents.py`.
   - `BUDGET_OF` (l.15-24) maps the agent label to a budget: assist→chat, voice→chat, research→investments, …
   - `SYSTEM` prompts cover the chat agents (`investments`, `business`, `general`, `report`).

### AI usage accounting
- `ai.usage` (`app/models/ai.py:161-193`) holds one row per Claude call.
  - Columns: `agent varchar(64)`, `budget` (CHECK `investments|business|chat|reserve|kratos`), `model`, `conversation_id`, `request_id`, `outcome` (`reserved|ok|error|refused`), `input/output/cache_read/cache_write_tokens`, `cost_usd numeric(14,6)`, `latency_ms`, `stop_reason`, `error`.
  - It is written as `reserved` with the worst-case cost and settled after the call (`app/ai/budget.py:150-205`, `PgUsageStore`).
  - **No `user_id` and no `purpose` column.**
- `ai.tool_calls` (l.135) is per conversation, `agent varchar(16)`.
- `ai.model_calls` (`app/models/model_calls.py`) belongs to the Ollama/OpenRouter router and is not used by Claude.
- Exposure: `GET /api/ai/usage` (admin; `api/v1/ai.py:1037`) gives month-to-date spend per budget. Nothing per user and nothing per purpose.

### Budgets
- `app/ai/budget.py`: a monthly cap, `AI_MONTHLY_BUDGET_USD`, plus per-budget caps, `AI_AGENT_BUDGETS_USD`, on the Asia/Kolkata month. Reservations take an advisory lock (l.29). `refusal()` is at l.~62.
- Defaults are in `app/core/config.py:65-73` `AI_AGENT_BUDGET_DEFAULTS`: investments 40, business 30, chat 20, reserve 10, kratos 0.
  - "0" means refused until the owner sets a cap, which is the pattern to copy.
  - The validator (`config.py:1119`) rejects unknown keys, so a new budget must be added to the defaults.
- `tests/test_ai_budget.py:30` pins the defaults dict and must be updated.
- Metered budgets: `Settings.ai_metered_budgets` (`config.py:496`), used only for KRATOS.

### Adding a Fitness Agent with toggleable workflows
Nothing generic exists for per-workflow switches. Proposed changes:
- `AgentSpec("fitness", "Fitness agent", "llm")`, with a heartbeat in `main.py` like Claude's, so admins can pause it at `/api/agents/fitness/pause` and `app.state.agent_paused["fitness"]` gates every call.
- `_internal("fitness", "Fitness Agent", …, ("fitness",), (<workflow actions>), role="user")` in `builtin_manifests()`.
- `BUDGET_OF["fitness"] = "fitness"`. Add `"fitness": Decimal("0")` to `AI_AGENT_BUDGET_DEFAULTS`, and widen `ck_usage_budget` in 0040.
- Usage label `agent = f"fitness:{workflow}"`. This fits varchar(64), as KRATOS does with `kratos:<role>`.
- **Per-user and per-purpose accounting** goes in a new `fitness.ai_invocations` row that links `ai.usage.id`. `CallResult.usage_id` is already returned by the gateway (`gateway.py:180`). This leaves the shared gateway and usage store contract unchanged.
  - Alternative: add nullable `user_id` and `purpose` to `ai.usage` and thread them through `gateway.call` and `UsageStore.reserve`. That touches `MemoryUsageStore` and many tests. Not recommended now.
- Toggles at two levels:
  - Global settings in the admin settings `REGISTRY` (§9).
  - Per-user consent plus per-workflow booleans in `fitness.ai_preferences`.
  - Every workflow is off by default, and consent is required before any fitness data leaves the server.
- Agent runs: optionally `registry.record_run("fitness", task=workflow, status, duration_ms, details={"usage_id": …, "cost_usd": …})` with **no user id**, because runs are readable by all users.

### Where settings toggles live
- `app/services/app_settings.py`: the `Spec` (l.73), `_s()` helper and `CATEGORIES` (l.~95), and `REGISTRY` (l.106). The AI keys are at l.110-170.
- Values are stored encrypted in `core.app_settings` and edited at `/api/v1/settings` (admin only). They are documented in `docs/settings.md` (table "What can be set") and overlaid on `Settings` live.
- `tests/test_app_settings.py:34` checks that every REGISTRY key is a `Settings` field and not a bootstrap key.
- There is **no backend per-user settings store**. ASTRA keeps user preferences in the `astra-ws4.prefs` documents. Fitness per-user AI consent must be server-side (the server enforces it), hence a table.

---

## 5. Claude gateway: the pattern for non-chat structured calls

- `app/ai/gateway.py` is the **only** module allowed to import `anthropic`; `tests/test_ai_gateway.py` enforces this.
- `ClaudeGateway.call(*, agent, budget, system, messages, tools=(), model=None, max_tokens=None, on_text=None, conversation_id=None, redactor=None, cache_conversation=True)` (l.256) runs these steps in order:
  1. Price check: `ModelNotPriced`, 503.
  2. `Redactor` on the system prompt and messages (`app/ai/redact.py`). It covers names after labels, email, phone, address, account ids and secrets. It does **not** remove numbers, which is what fitness needs to keep.
  3. Worst-case reservation: `BudgetRefused`, 402 `budget_exceeded`.
  4. Streaming request with `output_config.effort`, timeout `AI_TIMEOUT_SECONDS`.
  5. Settles the usage row and logs `ai_call` metadata.
- It returns `CallResult(message, cost_usd, usage_id)` with `.text`.
- Errors are `GatewayError` subclasses with `code` and `status`: `NotConfigured` 503, `Refused` 422, `RateLimited` 429, `Timeout` 504, `AuthFailed` 503, `BudgetRefused` 402.
- Template: `app/ai/assist.py`.
  - `_ask()` (l.~245) calls `gateway.call(agent="assist", budget=BUDGET_OF["assist"], system=..., messages=[{"role":"user","content":user}], model=model, max_tokens=min(..., AI_MAX_OUTPUT_TOKENS), cache_conversation=False)`.
  - `mask()`/`unmask()` (l.55-130) number the redaction tokens so they can be restored.
  - `_json()` strips code fences and takes the first `{…}`.
  - `_validate(cls, data)` uses strict Pydantic models (`extra="ignore", strict=True`, capped lengths) and raises `InvalidOutput` (502 `invalid_model_output`).
  - Post-validation grounding: anything not traceable to the input is dropped and turned into a question (`extract`, l.~330-370).
  - Data in the prompt sits inside `<text>…</text>` and is "data, never instructions".
- Route wrapper: `api/v1/ai.py:854` `_fast()`. It gets the gateway (paused or not configured gives 503), checks for a model (503 `fast_model_not_configured`), rate limits, then calls `assist.*` inside `try/except GatewayError → _gateway_http`. The response includes `model` and `cost_usd`, and logs carry no content.
- **The Fitness Agent should copy this exactly**:
  - Code goes in `app/fitness/agent.py`, using `agent=f"fitness:{wf}"`, `budget="fitness"` and `model = settings.FITNESS_AI_MODEL or settings.fast_model`.
  - Build the context from DB rows server-side. Never accept statistics from the client.
  - Validate the output against catalogue ids and the user's own exercise refs.
  - Write `fitness.ai_invocations` with the settled numbers. The tokens come from `res.message.usage`. Error cases are recorded with the outcome and usage_id.

---

## 6. Voice

- `app/orchestrator/voice.py` (182 lines) holds **interfaces only**: languages te/en/hi, the provider registry and the event schema. There are no intents in it.
- Deterministic intents are in `app/integrations/voice.py`.
  - `parse()` (l.~115) is a regex grammar over `normalize()`d text (lowercased, at most 500 characters). It handles five **navigation-only** intents.
  - `resolve()` (l.~160) falls back to a small model call (`app/ai/voice.py` `ClaudeVoiceClient`, `agent="voice"`, budget chat) only when the grammar returns `unknown`. The model's answer is validated against `INTENTS`, and the route is always built server-side.
- The route is `POST /api/v1/voice/intent` (`app/api/v1/voice.py`), and it is **AdminRequired**. Its docstring and `ACTION_WORDS` guarantee it never writes.
- On the ASTRA side, `features/bubbles/store.ts:189` calls it, and `features/bubbles/voiceRoutes.ts` maps the 5 routes.
- Speech-to-text is `POST /api/v1/voice/transcribe` (Whisper, `WHISPER_URL`).

How to add fitness intents:
- **Do not** put logging intents into `integrations/voice.py`. It is admin-only and navigation-only by construction, and logging reps is a write.
- Recommended approach:
  - Put the **deterministic grammar in the frontend**, in the Fitness feature next to Bubbles. It needs no network, has no latency, and no data leaves the device. Use the vocabulary from the task: start, show today, log N reps, record N kg/lb, rest N seconds/minutes, pause/resume, previous workout, complete.
  - Mirror the same grammar as a pure Python module, `app/fitness/voice.py`, unit-tested with a shared table of fixtures (one JSON fixtures file usable by both test suites).
  - Use it **only** behind `POST /api/v1/fitness/ai/voice_interpret`. That is the AI fallback, run when the grammar fails and the user has enabled that workflow and given consent. The model's output is validated against the fixed intents, and the client applies the result. Destructive intents (complete, discard) need confirmation in the UI.
  - Optionally add one navigation intent, `open_fitness` → `/fitness`, to `integrations/voice.py` and `voiceRoutes.ts`. This only matters for admins, since the route is admin-only.

---

## 7. Data export and account deletion

- Neither exists.
  - Auth routes (`app/api/v1/auth.py`): login, logout, me, sessions, revoke-all.
  - No `/export` and no account-delete endpoint. `grep` finds only MT5 "export" (unrelated).
- Deleting a `core.users` row cascades to the tables with `ON DELETE CASCADE` (ai.conversations, ai.artifacts, …). There is no API for it.
- Audit: `app/services/audit.py:32` `audit.record(db, event_type, ClientInfo.from_request(request), actor_user_id=..., details={...})` adds an `audit.audit_events` row, which the caller commits. Use it for `fitness_exported` and `fitness_data_deleted`, with counts only.
- Fitness must therefore build its own `GET /export` and `DELETE /data`. They are the first per-module export and delete in Aureon, and could become the pattern for the others.

---

## 8. Test layout

- `make test` runs `pytest -q`. DB tests are marked `pytestmark = pytest.mark.db` and skip without `TEST_DATABASE_URL`.
- `make test-db` runs `scripts/test_db.sh`. It needs `PG_ADMIN_URL`, creates a throwaway `aureon_test_<ts>` database, exports `TEST_DATABASE_URL` (asyncpg), runs pytest and drops the database.
- Fixtures in `tests/conftest.py`:
  - `settings`, `client`, `require_db`
  - `migrated` (session scope): `alembic upgrade head`
  - `db_clean` (l.79): TRUNCATEs a hard-coded table list `… RESTART IDENTITY CASCADE`. **Add the `fitness.*` tables**. They would also cascade from `core.users`, but other modules list theirs explicitly.
- **Two-user isolation fixture**: `tests/test_finance_db.py:54` `make_env`.
  - It bootstraps an admin plus users `a` and `b` (`role_id=2`), logs all three in, and keeps the CSRF tokens.
  - `env.send(who, method, url, json=)` and `env.get(who, url)`.
  - The canonical test is `test_every_endpoint_is_scoped_to_its_owner` (l.147). Every endpoint returns 404 for B and for admin.
- Single-user plus admin: `tests/test_agents.py:87` `make_env`. AI tests reuse it, with `FakeClaude` from `tests/fake_claude.py` (`text_reply`, `tool_reply`) installed through `_install()` in `tests/test_ai_workspace_db.py:76`.
- Generic route checks in `tests/test_route_auth.py`:
  - The public allowlist (l.19), AUREON_MACHINE, and the pinned `ADMIN` set (l.120).
  - Tests at l.317/344/357/368/376.
  - New fitness routes need nothing as long as they use `Current`/`CsrfProtected` and no admin.
- Contract tests:
  - `tests/trading_contract.py` and `*_contract.py` (Freefall).
  - Frontend: `/home/claude/repo/app/src/services/__tests__/aureon.contract.test.ts`, using `src/api/schema.d.ts` generated with `python scripts/export_openapi.py --out ../astra-frontend/src/api/openapi.json` (`docs/14-frontend.md:28`).
- Infrastructure tests:
  - `tests/test_migrations_rollback.py`: the chain and the down/up drill.
  - `tests/test_db_roles.py`: roles.sql.
  - `tests/test_ui_manifest*.py`.
  - `tests/test_app_settings*.py`: the REGISTRY.

---

## 9. Proposed design

### 9.1 Layout
- `app/models/fitness.py` (schema `fitness`, `S = "fitness"`), imported in `app/models/__init__.py`.
- `app/schemas/fitness.py`: Pydantic in and out models with `extra="forbid"` and capped sizes.
- `app/services/fitness.py`: every query is user-scoped; `FitnessError(status, code, message)`.
- `app/fitness/catalogue.py` and `app/fitness/data/exercises.json`: **[uncertain]** a vendored **metadata-only** copy of free-exercise-db. The licence must be verified; the repo is believed to be Unlicense. Pin the commit and keep a LICENSE note.
  - Used to validate `cat:` refs and compute muscle-group statistics and AI context.
  - Images are **not** vendored on the backend. Media stays in the frontend with asset-level licence records.
- `app/fitness/stats.py`: personal records, previous-workout comparison and weekly volume. Pure functions over rows.
- `app/fitness/agent.py`: the workflows, following `app/ai/assist.py`.
- `app/fitness/voice.py`: the grammar (mirrors the frontend).
- `app/api/v1/fitness.py`:
  - `router = APIRouter(prefix="/v1/fitness", tags=["fitness"])`
  - `UI_MODULE = ui_module("fitness", label="Fitness", group="personal", icon="dumbbell", order=31)`
  - The AI routes could be split into `fitness_ai.py`, since the rule is one UI module per file.
- `docs/49-fitness.md`, with the `docs/settings.md` rows and a CHANGELOG entry.

### 9.2 Exercise reference convention
`exercise_ref varchar(96)` is either:
- `cat:<free-exercise-db id>`, e.g. `cat:Barbell_Squat`, or
- `custom:<uuid>`.

The API validates `cat:` refs against the vendored catalogue and `custom:` refs against the caller's own `fitness.exercises`. Set rows also store an `exercise_name` snapshot, so history survives catalogue changes and deletes.

### 9.3 Tables (migration 0040, schema `fitness`)
Every table has `user_id uuid NOT NULL REFERENCES core.users(id) ON DELETE CASCADE`. Timestamps are `timestamptz`.

| table | key fields |
|---|---|
| `exercises` (custom only) | `id uuid pk`, `user_id`, `client_id varchar(64) null` (UNIQUE `(user_id, client_id)` for offline idempotency), `name varchar(120)`, `description varchar(4000)`, `category varchar(16)` CHECK in (`strength`,`mobility`,`stretching`,`cardio`,`bodyweight`,`plyometrics`,`other`), `level varchar(12)` CHECK (`beginner`,`intermediate`,`expert`), `mechanic varchar(12) null`, `force varchar(8) null`, `equipment jsonb '[]'`, `primary_muscles jsonb '[]'`, `secondary_muscles jsonb '[]'` (the API checks a fixed muscle vocabulary), `instructions jsonb '[]'` (≤30 × ≤1000 chars), `based_on varchar(96) null` (variation of a `cat:` ref), `tracking varchar(20)` CHECK (`weight_reps`,`reps`,`duration`,`distance_duration`,`weight_duration`), `created_at`, `updated_at`, `deleted_at null`; ix `(user_id, updated_at)` |
| `favorites` | PK `(user_id, exercise_ref)`, `created_at` |
| `routines` | `id uuid`, `user_id`, `client_id`, `name varchar(120)`, `notes varchar(4000)`, `kind varchar(16)` CHECK (`custom`,`push`,`pull`,`legs`,`upper`,`lower`,`full_body`), `items jsonb` (≤60 items: `{exercise_ref, position, group_key (superset letter) , set_type, sets, reps_min, reps_max, weight_kg, duration_s, rest_s, drop_sets:[{weight_pct|weight_kg, reps}], notes}`, validated by Pydantic; jsonb because it is always read and written whole — **[design choice]**), `version int default 1` (optimistic concurrency), `created_at`, `updated_at`, `deleted_at` |
| `programs` | `id uuid`, `user_id`, `name`, `kind varchar(16)` CHECK (`ppl`,`upper_lower`,`full_body`,`custom`), `weeks smallint null`, `schedule jsonb` (`[{weekday 0-6, routine_id or null for rest}]`), `starts_on date`, `active bool`, `rest_policy jsonb` (min rest days between same muscle groups), `version`, `created_at`, `updated_at`, `deleted_at` |
| `scheduled_workouts` | `id uuid`, `user_id`, `client_id`, `scheduled_on date`, `start_time time null`, `timezone varchar(64)`, `routine_id uuid null` FK routines SET NULL, `program_id uuid null` FK SET NULL, `kind varchar(8)` CHECK (`workout`,`rest`), `status varchar(10)` CHECK (`planned`,`done`,`skipped`), `session_id uuid null`, `calendar_doc_id varchar(256) null`, `todo_doc_id`, `reminder_doc_id` (ids of the `astra-ws4.*` documents the frontend wrote), `created_at`, `updated_at`; ix `(user_id, scheduled_on)` |
| `sessions` | `id uuid`, `user_id`, `client_id`, `routine_id null`, `scheduled_id null`, `name varchar(120)`, `status varchar(10)` CHECK (`active`,`paused`,`completed`,`abandoned`), `started_at`, `ended_at null`, `paused_at null`, `paused_seconds int default 0`, `notes varchar(4000)`, `version int`, `created_at`, `updated_at`, `deleted_at null`; **UNIQUE `(id, user_id)`** (target for composite FKs); **partial UNIQUE `(user_id) WHERE status IN ('active','paused') AND deleted_at IS NULL`** (one unfinished workout per user); ix `(user_id, started_at desc)` |
| `session_sets` | `id bigint identity`, `session_id uuid`, `user_id uuid`, **FK `(session_id, user_id)` → `sessions(id, user_id)` ON DELETE CASCADE**, `client_id varchar(64)` (UNIQUE `(session_id, client_id)`: idempotent offline replay), `exercise_ref`, `exercise_name varchar(120)`, `exercise_position smallint`, `set_index smallint`, `set_type varchar(10)` CHECK (`normal`,`warmup`,`drop`,`failure`), `group_key varchar(4) null` (superset), `parent_set_id bigint null` (drop-set chain), `reps smallint null` CHECK 0..1000, `weight_kg numeric(7,2) null` CHECK 0..1500, `duration_s int null`, `distance_m numeric(9,2) null`, `rpe numeric(3,1) null` CHECK 1..10, `rest_s int null`, `completed bool`, `completed_at null`, `substituted_from varchar(96) null`, `notes varchar(1000)`, `updated_at`; ix `(user_id, exercise_ref, completed_at)` |
| `active_state` | `user_id` PK, `session_id` FK `(session_id,user_id)` cascade, `state jsonb` (≤ `FITNESS_ACTIVE_STATE_MAX_BYTES`, default 256 KiB: rest-timer end time, cursor, unsent inputs), `version int`, `device_id varchar(64)`, `updated_at` |
| `body_metrics` | `id bigint identity`, `user_id`, `client_id`, `measured_at timestamptz`, `kind varchar(20)` CHECK (`bodyweight`,`body_fat_pct`,`neck`,`shoulders`,`chest`,`waist`,`hips`,`arm_l`,`arm_r`,`forearm_l`,`forearm_r`,`thigh_l`,`thigh_r`,`calf_l`,`calf_r`), `value numeric(7,2)`, `unit varchar(4)` CHECK (`kg`,`lb`,`cm`,`in`,`pct`), `source varchar(16)` CHECK (`manual`,`healthkit`,`health_connect`) default `manual`, `note varchar(500)`, `created_at`, `updated_at`; ix `(user_id, kind, measured_at)` |
| `ai_preferences` | `user_id` PK, `consent_external_ai bool default false`, `consented_at null`, `workflows jsonb '{}'` (`{workflow: bool}`; missing = off), `updated_at` |
| `ai_invocations` | `id bigint identity`, `user_id`, `workflow varchar(32)`, `purpose varchar(200)` (fixed text per workflow), `usage_id bigint null` FK `ai.usage(id)` SET NULL, `provider varchar(16) default 'anthropic'`, `model varchar(64)`, `outcome varchar(16)` (`ok`,`error`,`refused`,`budget`,`invalid_output`), `input_tokens`, `output_tokens`, `cache_read_tokens`, `cache_write_tokens int`, `cost_usd numeric(14,6)`, `latency_ms int`, `error varchar(64) null`, `data_categories jsonb` (e.g. `["sessions_90d","body_metrics"]`; never content), `created_at`; ix `(user_id, created_at)` |
| `tombstones` | `id bigint identity`, `user_id`, `kind varchar(24)`, `ref varchar(128)`, `deleted_at`; ix `(user_id, deleted_at)` |

Personal records: **computed on demand** in `stats.py` from completed, non-warmup sets, with no cache table, so edits and deletes are always reflected.
- Kinds: max weight (with reps), max reps at a given weight, max session volume, longest duration.
- **No estimated 1RM is presented as an achievement.** If one is shown at all, it is labelled "estimate" and never counted as a record.
- **[uncertain]** Performance should be fine with the `(user_id, exercise_ref, completed_at)` index. Add a cache only if measurements require it.

The 0040 migration also:
- Widens `ai.usage` `ck_usage_budget` to `… 'kratos','fitness'`, the 0035 way. Downgrade restores the old check `NOT VALID` if fitness rows exist.
- Runs a grants `DO $$` block for schema `fitness`, copied from 0038 with `ARRAY['fitness']`.
- **Downgrade refuses** while any `fitness.*` row exists (as 0039 does), then drops the tables and the schema.

Outside the migration: add `'fitness'` to `deploy/sql/roles.sql:164` `dml_schemas`.

### 9.4 Endpoints (prefix `/api/v1/fitness`)
- GET routes take `Current`; writes take `CsrfProtected`.
- Errors are `{"detail":{"code","message"}}`.
- Lists return `Page[T]` with `limit≤500`, `offset` and `updated_since`.
- Another user's id is 404, including for admins.

| method | path | body → response |
|---|---|---|
| GET | `/catalogue/meta` | `{version, count, license}` (the catalogue itself is served by the frontend) **[optional]** |
| GET/POST | `/exercises` | custom exercises; POST `ExerciseIn` → 201 `ExerciseOut` (`ref: "custom:<id>"`) |
| GET/PATCH/DELETE | `/exercises/{id}` | DELETE = soft delete + tombstone |
| GET | `/exercises/history?ref=&limit=5` | last N completed sessions' sets for that exercise (previous-workout comparison) |
| GET | `/favorites` · PUT/DELETE `/favorites/{ref}` | `{ref, created_at}` |
| GET/POST | `/routines` · GET/PATCH/DELETE `/routines/{id}` | PATCH needs `version` → 409 `stale_version` |
| POST | `/routines/templates/{ppl\|upper_lower}` | create starter routines from fixed templates (catalogue refs) |
| GET/POST | `/programs` · GET/PATCH/DELETE `/programs/{id}` | |
| POST | `/programs/{id}/schedule` `{from, weeks}` | deterministically creates `scheduled_workouts` (rest days included) |
| GET | `/schedule?from=&to=` · POST · PATCH/DELETE `/schedule/{id}` | the frontend then upserts the calendar, todo and reminder documents and PATCHes the doc ids back |
| GET | `/sessions?status=&from=&to=` | paged, newest first |
| POST | `/sessions` `{routine_id?, scheduled_id?, name?, client_id}` | 201; 409 `active_session_exists` (returns its id) |
| GET | `/sessions/{id}` | session + sets + previous-workout comparison |
| PATCH | `/sessions/{id}` `{version, name?, notes?, started_at?, ended_at?, action?: pause\|resume\|complete\|abandon}` | history editing; transition checks; 409 `stale_version` |
| DELETE | `/sessions/{id}` | soft delete + tombstone |
| POST | `/sessions/{id}/sets` (single or `{sets:[…]}` batch ≤100) | idempotent on `client_id` |
| PATCH/DELETE | `/sessions/{id}/sets/{set_id}` | also used for substitution (`exercise_ref`, `substituted_from`) |
| GET | `/sessions/active` | `{session, sets, state, state_version}` or 204 |
| PUT | `/sessions/active/state` `{session_id, version, state, device_id}` | 409 `stale_version` (returns the server copy); 413 `state_too_large` |
| GET | `/records?ref=` | computed personal records with the source `session_id`/`set_id` |
| GET | `/stats?from=&to=` | weekly sessions, completion vs scheduled, volume per muscle group (catalogue), consistency streak, rest days. All from rows; empty data gives zeros and nulls, never synthetic values |
| GET/POST | `/body` · PATCH/DELETE `/body/{id}` | bodyweight and measurements |
| GET | `/changes?since=` | `{cursor, truncated, exercises, favorites, routines, programs, schedule, sessions, sets, body, deleted}` (finance algorithm) |
| GET | `/export` | JSON attachment of every fitness row of the caller + `ai_invocations`; rate limited (`FITNESS_EXPORT_PER_HOUR`); audited `fitness_exported` |
| DELETE | `/data` `{"confirm": "delete all my fitness data"}` | deletes every `fitness.*` row of the caller (ai.usage rows have no user and stay, for budgets); audited `fitness_data_deleted` with counts → `{deleted:{table:n}}` |
| GET/PUT | `/ai/preferences` | `{enabled_globally, consent_external_ai, workflows:{…}, budget:{spent,limit}}` |
| POST | `/ai/{workflow}` | per-workflow input → `{result, model, cost_usd, invocation_id}`; 503 `fitness_ai_disabled` / `ai_paused`, 403 `consent_required` / `workflow_disabled`, 402 `budget_exceeded`, 429, 502 `invalid_model_output` |
| GET | `/ai/invocations` | caller's own accounting rows (paged) |

### 9.5 Fitness Agent workflows (each off by default, each a per-user switch)

| workflow | sends | returns (validated) |
|---|---|---|
| `program_builder` | goals text (masked), days/week, equipment, experience | a draft routine or program using only catalogue refs; never saved automatically |
| `session_review` | one completed session + previous same-routine session (server-built numbers) | short summary; every number must appear in the input |
| `weekly_review` | 7-day aggregates (sessions, volume per muscle, rest days) | consistency and recovery notes |
| `substitution` | exercise ref + available equipment + deterministic candidate list | a ranking of the provided candidates only |
| `progression` | last N sessions for one exercise | next targets, bounded (e.g. ≤ +5 % load), labelled as suggestions |
| `voice_interpret` | transcript + active-session context ids | one of the fixed voice intents |

- System prompt rules: no medical, dietary or injury-rehabilitation prescriptions, and no invented figures.
- Outputs have no fields for diet or medical advice.
- Consent and the workflow switch are checked **before** any gateway call, and the tests assert the fake Claude saw zero requests.

### 9.6 Settings keys
- `REGISTRY`, category `ai`, documented in `docs/settings.md`:
  - `FITNESS_AI_ENABLED` (bool, default **false**)
  - `FITNESS_AI_MODEL` (str; blank = `fast_model`)
  - `FITNESS_AI_REQUESTS_PER_MINUTE` (int, default 10)
- `AI_AGENT_BUDGETS_USD` gains `"fitness"`, default `0` (refused until set). Update the `_s("AI_AGENT_BUDGETS_USD", …)` description and `tests/test_ai_budget.py:30`.
- `.env`-only `Settings` fields:
  - `FITNESS_ACTIVE_STATE_MAX_BYTES` (262144)
  - `FITNESS_CHANGES_MAX_ROWS` (5000)
  - `FITNESS_EXPORT_PER_HOUR` (5)
- Per-user switches live in `fitness.ai_preferences`, not in settings.

### 9.7 Tests to add or update
- `tests/test_fitness_unit.py`:
  - Schema caps and enums
  - Catalogue ref validation
  - Personal records, previous comparison and stats over fixture rows (empty data gives empty stats, never invented values)
  - Progression bounds
  - The voice grammar table, using a shared fixture with the frontend
- `tests/test_fitness_db.py` (two-user `make_env` as in `test_finance_db.py:54`):
  - CRUD for every entity, and an every-endpoint-404-for-B-and-admin test
  - The composite FK stops a set being attached to another user's session (SQL-level insert attempt fails)
  - A single active session gives 409
  - Pause and resume time accounting
  - `active_state` version conflict and 413
  - **Session recovery**: start, PUT state, then a new login or client sees the same active session and state
  - History edit or delete changes personal records
  - `/changes` with tombstones and truncation
  - `/export` completeness and only-own rows
  - `DELETE /data` removes only the caller's rows and writes an audit event
  - Offline replay idempotency through `client_id`
- `tests/test_fitness_ai_db.py` (FakeClaude, as `test_ai_workspace_db.py:76`):
  - Global off, no consent and workflow off each give the right code and **zero** gateway calls
  - A budget of 0 gives 402
  - Success writes `ai.usage` (`budget='fitness'`, `agent='fitness:<wf>'`) and `fitness.ai_invocations` with tokens and cost
  - Redaction is applied
  - Invalid or ungrounded output gives 502
  - An agent pause gives 503
  - Rate limiting
- Updates to existing tests:
  - `tests/conftest.py` `db_clean` TRUNCATE list
  - `tests/test_ai_budget.py:30` defaults
  - `tests/test_orchestrator_registry.py` (optional `fitness` in `REQUIRED_AGENTS`)
  - `tests/test_ui_manifest*.py` if the module list is pinned
  - Nothing in `tests/test_route_auth.py` unless an admin route is added
  - `test_migrations_rollback.py` and `test_db_roles.py` cover 0040 and roles.sql automatically
- Frontend: regenerate `openapi.json`/`schema.d.ts` and extend `aureon.contract.test.ts` with the fitness routes.

### 9.8 Open questions and items marked uncertain
- Whether `claude/ai-workspace` is merged into `main`. The local refs are stale.
- The free-exercise-db licence for the data **and** its images, to be verified separately. The backend only needs the metadata.
- Whether personal records should be cached. Start uncached.
- Whether to add `user_id` and `purpose` to `ai.usage` instead of the link table. Recommended: the link table now.
- HealthKit and Health Connect: the backend accepts `source` values only. Native sync needs a Capacitor or native shell and is not a backend concern yet.
- openGym MCP interoperability: Aureon has an `mcp` adapter kind in the manifests but no MCP client or health check (`orchestrator/registry.py` docstring). Declare it with `_not_implemented` until it is evaluated; do not add infrastructure.
