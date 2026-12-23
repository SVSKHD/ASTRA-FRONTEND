# Workstream G: Astra runtime workspace (Phase 3), handover

Branch `feat/phase3-runtime-workspace`, based on dev02 `16287a8`. It is not pushed.
The backend contract is `aureon-phase3/docs/platform/PHASE_3_CONTRACTS.md`, section 8; workstream F's
answers are in `aureon-phase3/docs/platform/phase3-notes/api.md` ("Answers to the Astra assumptions").

**State:** typed from the integrated backend `openapi.json` (all nine `/api/v1/runtime` paths). There
are no hand-written runtime types and no client cast left. Not yet checked in a browser against a
deployed backend (see Limitations).

## What was built

This is a minimal operational workspace for graph workflow runs. It is not the Phases 5–6 Observatory or Studio.

- **Entry points.**
  - The header "More" menu has a "Workflow runtime" item.
  - The command bar has a `/runtime` command.
  - `useActions().openRuntime({ runId?, workflowId? })` opens it from code.
  - The deep link `/?view=runtime[&run=<id>]` opens it after sign-in.
  - It is a dialog (`runtime`, plus the confirm dialog `rtConfirm`), like Orchestration and Sync activity, so the tab bar (six tabs) is unchanged.
- **List pane.**
  - A workflow picker (`GET /api/v1/workflows`, Phase 2, first 100) with an "All workflows" option.
  - A status filter.
  - Paged run history (`GET /api/v1/runtime/runs`, 20 per page).
  - Empty, error and not-connected states.
- **Run pane (`RunDetail.vue`).**
  - **Header:** the status, including paused and cancelling, the engine, the version and the timestamps.
  - **Indicators:** Python-only or AI-assisted (from `python_only` and `ai_calls` only), AI calls and AI tokens.
    `ai_calls` is always a measured integer; `ai_tokens` may be null ("unknown"). Sequential runs have
    `python_only: null`, shown as "AI use not recorded" (never "Python only").
  - **Step counts** by status.
  - **Budget (`format.ts › budgetRows`):** `budget` (limits that were set) and `budget_used` (engine
    counters) have different keys, so they are paired explicitly: `steps`/`max_steps`,
    `cpu_ms`/`max_cpu_seconds × 1000`, `ai_calls`/`max_ai_calls`.
    - A pair with neither side is left out. A limit that was not set reads "no limit"; a missing
      counter reads "unknown".
    - `max_wall_seconds` has no counter and is not shown; nothing is derived from `created_at`.
    - Both are null for sequential runs, which show "Sequential runs don’t record a budget".
  - **Step DAG (`dag.ts` + `StepDag.vue`):** plain SVG and CSS, with no new dependency.
    - Levels run top to bottom, which is the sequence.
    - Steps on one level sit side by side and are labelled "N in parallel".
    - Expanded `foreach` iterations sit beside their parent with a dashed border.
    - It uses the compiled plan `levels` from `GET …/graph` when they cover every step. Otherwise it computes longest-path levels from `edges` and `depends_on`.
    - A cycle is flagged and never hidden.
  - **Step panel (`StepPanel.vue`):**
    - plugin id and version, isolation, Python-only, attempts out of maximum, trigger rule and dependencies;
    - ready, started and finished times; queue time, duration, CPU time, peak memory and `resource_source`;
    - checkpoint seq, execution id, error code, skip reason (explained) and the condition AST (display only);
    - artifact refs (`artifact:<uuid>`), shown as selectable text, never as links;
    - an approval request, linked to the existing approval inbox (`openInbox`), because there is no per-request route.
  - **Trace:** the newest 80 of up to 2000 merged events.
- **Live status (`store.ts`).**
  - It polls `GET /runs/{id}/events?after_id=` and merges new events only, de-duplicated by id. New events re-read the run detail.
  - Back-off:
    - quiet polls back off ×1.5 from 2 s up to 15 s;
    - errors back off ×2, up to 60 s;
    - a non-retryable error (401, 403, 404, 409, 422) stops polling.
  - Polling pauses while the tab is hidden and polls at once when the tab is visible again.
  - On a terminal run it drains the trace once more, then stops.
  - A run that has already ended is read once and never polled.
  - Closing the run or the dialog stops all polling.
- **Controls.**
  - Pause and resume act directly.
  - Cancel opens a confirm dialog with an optional reason (kept in Aureon's audit log only).
  - Retry opens a confirm dialog listing the failed, uncertain and cancelled top-level steps, all
    ticked. If all are ticked, it sends no `step_keys`; otherwise it sends the chosen keys. It is
    enabled for a **failed or cancelled graph run** with at least one such step.
  - Reconcile is for admins, graph runs and uncertain steps only. It asks for done or not done and
    an optional note, and needs a choice before it confirms.
  - Sequential (legacy) runs offer pause, resume and cancel only. The retry button is replaced by
    a note, and the step panel says they can't be reconciled. Their steps are keyed "1", "2", …
    with chain edges, which the DAG draws as one step per level.
  - Which controls are enabled follows `format.ts › controlsFor`. Aureon decides in the end.
  - **Idempotency.** Each user action mints one `Idempotency-Key` (`store.ts › act`). Pressing
    "Try again", or the same control again with the same inputs, after a retryable failure
    (network, 5xx, 429) re-sends it with the same key. Other inputs, or any press after a refusal,
    are a new action with a new key. CSRF comes from the shared client's middleware.
  - A replay (200 with `Idempotent-Replayed: true`) is a success: the answer becomes the run, and a
    notice says Aureon had already applied the action.
  - **Refusals** keep their HTTP status and `detail.code`, and get plain text from
    `runtime.ts › runtimeErrorText`: `task_finished`, `not_retryable`, `not_uncertain`,
    `sequential_run`, `idempotency_conflict` (409), `admin_required` (403) and
    `unknown_step_key` (422). An unknown code shows Aureon's own message.
- **Layout.** Desktop at 900 px and wider shows the list and the run side by side. Narrower screens show one pane at a time with a back chip. Phones get the GlassDialog bottom sheet.
- **No invented data.**
  - Every number comes from the backend, and `null` renders "unknown", never 0.
  - Mock adapters report "Not connected to Aureon".
  - There are no sample workflows, ids or health indicators.

## Files

- `src/api/openapi.json`, `src/api/schema.d.ts`: the integrated backend spec and its generated types.
- `src/services/runtime.types.ts`: aliases of the generated `Schemas[…]` and `paths[…]` entries only.
- `src/services/runtime.ts`: the typed service on the shared `aureon` client, with a live and a mock adapter.
- `src/features/runtime/`:
  - `format.ts`, `dag.ts`, `store.ts`;
  - `RuntimeDialog.vue`, `RunDetail.vue`, `StepDag.vue`, `StepPanel.vue`, `RuntimeConfirmDialog.vue`;
  - `__tests__/`.
- Wiring, one or two lines each:
  - `src/stores/ui.ts` (dialog names);
  - `src/components/shell/DialogHost.vue`;
  - `src/features/actions.ts` (`openRuntime`);
  - `src/components/shell/AppHeader.vue` (More menu);
  - `src/components/shell/CommandBar.vue` and `src/data/fixtures.ts` (the `/runtime` command);
  - `src/components/shell/AppShell.vue` (deep link).

## Regenerating types

1. Copy the backend's `openapi.json` to `src/api/openapi.json`.
2. Run `npm run api:gen` (Node 22; see below).
3. Run `vue-tsc -b`. A changed runtime field shows up as a type error where the feature reads it.

## Tests (vitest, Node 22 in Docker)

`node_modules` and `dist` in this worktree are root-owned (earlier runs used Docker as root), so
checks run as root, and `api:gen` runs as your user so `src/` stays yours:

```
docker run --rm -v $PWD:/w -w /w node:22 npm run build            # vue-tsc -b + vitest run + vite build
docker run --rm -u $(id -u):$(id -g) -e HOME=/tmp -v $PWD:/w -w /w node:22 npm run api:gen
```

There is no lint script.

| File | Tests | What it checks |
|---|---|---|
| `src/services/__tests__/runtime.test.ts` | 16 | paths, methods, query (limit clamps to 100 and 500), bodies, CSRF, one key per action, the same key on re-send, error → LoadState mapping (409 with `detail.code`, 403, 404), each refusal code → plain text with status and code kept, a replay is a success flagged `replayed`, mock mode never fetches |
| `features/runtime/__tests__/store.test.ts` | 13 | `mergeEvents`; the `after_id` sequence; stop on terminal plus the final drain; an ended run is not polled; quiet back-off is capped; exponential error back-off and stop on 404; pause while hidden and resume; close stops polling; controls; resend keeps its key; the same press after a 503 keeps its key, after a 409 or with other inputs gets a new one; the replay notice; filters and paging |
| `features/runtime/__tests__/dag.test.ts` | 7 | diamond, chain or longest path, missing edges, plan levels, iterations, cycle, empty |
| `features/runtime/__tests__/format.test.ts` | 23 | null → unknown (and a measured 0 stays 0), statuses, the AI indicator (sequential: unknown), controls by status (retry for cancelled graph runs, never for sequential, top-level steps only), reconcile rights, budget pairing |
| `features/runtime/__tests__/components.test.ts` | 18 | DAG levels and parallel label, unknown rendering, measured values, artifact refs as text, controls enabled or disabled by status, cancelled-run retry, paired budget without wall time, a sequential run, the replay notice, the confirm dialogs (cancel, retry subset, reconcile needs a decision) |
| `features/runtime/__tests__/noHardcodedIds.test.ts` | 38 | no uuid literals in the feature, services or tests; no fixture, seed or mock imports; no literal run or step status objects in the sources |

Results:
- Full suite: **58 files, 436 tests, all passing** (416 before the type swap). The 115 runtime tests are part of that total.
- `vue-tsc -b` is clean.
- `vite build` succeeds. The runtime dialogs are their own lazy chunks. The only warning is the
  existing large-chunk one (mermaid, fonts), unrelated to this feature.

## API facts (confirmed by workstream F)

`phase3-notes/api.md` settles the earlier assumptions. The code follows these answers.

1. **Graph path:** `/api/v1/runtime/workflows/{workflow_id}/versions/{version}/graph`. `levels` is
   `string[][]` of step keys. A v1 version answers a synthesized chain with `plan_sha256: null`.
2. **Events page:** ids are integers, ascending. `last_id` is the last id returned; on an empty
   page it is the `after_id` sent; it is null only when no `after_id` was sent and the run has no
   event. `items.length === limit` means more may follow.
3. **Summary fields:** see Indicators and Budget above.
4. **Steps:** `artifact_refs` is `string[] | null`. Iterations carry `parent_key` and
   `iteration_index` and are not nodes in `edges`. `steps[].id` is reconcile's `{step_id}` and
   matches trace events' `step_id`.
5. **Controls:** every control returns the updated `RuntimeRunDetail`. Retry is accepted for
   failed and cancelled graph runs. Pause and resume are no-ops (200) when already in that state.
6. **Run listing:** `status` takes the task vocabulary. Graph and sequential runs (including ad-hoc
   tasks) are listed, and an admin sees all owners.

The backend also sends optional fields beyond section 8 (run `side_effects[]`; step `fence`,
`worker_id`, `sandbox_id`, `policy_violations`, `error_class`, `execution_status`; graph
`workflow_id`, `version`, `schema_version`). They are typed but not shown yet.

## Limitations and open items

- No browser screenshot pass was done: the backend is not deployed to a test stack yet, and the app has no fixtures by design. The layout follows the existing Orchestration and Sync dialogs. Check it visually, on a phone and on desktop, once F is deployed.
- Wall time is not shown against `max_wall_seconds`, because the engine records no wall-time counter. F has asked the lead to consider a `wall_ms` counter.
- The approval link opens the approval inbox, not a specific request, because Astra has no per-approval route.
- The workflow picker shows the first 100 workflows only, the Phase 2 list endpoint's page.
- The trace view is a bounded list, not a timeline. Step-level event filtering, starting a run, and plugin lifecycle actions (validate, approve, activate) are out of scope here.
- Polling refreshes the whole run detail after each batch of new events. That is fine at the contract's step limits. A per-step patch from event `detail` would save requests later.
