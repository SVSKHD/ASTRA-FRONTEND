# Workstream G: Astra runtime workspace (Phase 3), handover

Branch `feat/phase3-runtime-workspace`, based on dev02 `16287a8`. It is not pushed.
The backend contract is `aureon-phase3/docs/platform/PHASE_3_CONTRACTS.md`, section 8.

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
  - **Step counts** by status.
  - **Budget:** used against limit, for every key Aureon sends.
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
    - artifact refs, linked only when Aureon gives a same-origin relative path;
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
  - Cancel opens a confirm dialog with an optional reason.
  - Retry opens a confirm dialog listing the failed and uncertain steps, all ticked. If all are ticked, it sends no `step_keys`; otherwise it sends the chosen keys.
  - Reconcile is for admins and uncertain steps only. It asks for done or not done and an optional note, and needs a choice before it confirms.
  - Which controls are enabled follows the run status (`format.ts › controlsFor`). Aureon decides in the end, and a refusal is shown with its message.
  - Each user action mints one `Idempotency-Key`. "Try again" re-sends the same action with the same key. CSRF comes from the shared client's middleware.
- **Layout.** Desktop at 900 px and wider shows the list and the run side by side. Narrower screens show one pane at a time with a back chip. Phones get the GlassDialog bottom sheet.
- **No invented data.**
  - Every number comes from the backend, and `null` renders "unknown", never 0.
  - Mock adapters report "Not connected to Aureon".
  - There are no sample workflows, ids or health indicators.

## Files

- `src/services/runtime.types.ts`: every hand-typed section 8 shape, plus the `RuntimePaths` map for openapi-fetch (**TODO(phase3-openapi)**).
- `src/services/runtime.ts`: the typed service, with a live and a mock adapter.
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

## Swapping to generated types

1. When the backend serves `/api/v1/runtime` in `openapi.json`, run `npm run api:gen`.
2. In `runtime.types.ts`, replace each interface with `Schemas['…']` aliases under the same exported names, and delete `RuntimePaths`.
3. In `runtime.ts`, replace `const rt = aureon as unknown as Client<RuntimePaths>` with `const rt = aureon`.
4. Run `vue-tsc -b`. Any field that differs from these hand types shows up as a type error in the feature.

## Tests (vitest, Node 22 in Docker)

| File | Tests | What it checks |
|---|---|---|
| `src/services/__tests__/runtime.test.ts` | 8 | paths, methods, query (limit clamps to 100 and 500), bodies, CSRF, one key per action, the same key on re-send, error → LoadState mapping (409 with `detail.code`, 403, 404), mock mode never fetches |
| `features/runtime/__tests__/store.test.ts` | 10 | `mergeEvents`; the `after_id` sequence; stop on terminal plus the final drain; an ended run is not polled; quiet back-off is capped; exponential error back-off and stop on 404; pause while hidden and resume; close stops polling; controls; resend keeps its key; filters and paging |
| `features/runtime/__tests__/dag.test.ts` | 7 | diamond, chain or longest path, missing edges, plan levels, iterations, cycle, empty |
| `features/runtime/__tests__/format.test.ts` | 18 | null → unknown (and a measured 0 stays 0), statuses, the AI indicator, controls by status, reconcile rights, artifact link safety |
| `features/runtime/__tests__/components.test.ts` | 14 | DAG levels and parallel label, unknown rendering, measured values, controls enabled or disabled by status, the confirm dialogs (cancel, retry subset, reconcile needs a decision) |
| `features/runtime/__tests__/noHardcodedIds.test.ts` | 38 | no uuid literals in the feature, services or tests; no fixture, seed or mock imports; no literal run or step status objects in the sources |

Results:
- Full suite: **58 files, 416 tests, all passing**. The 95 runtime tests are part of that total.
- `vue-tsc -b` is clean.
- `vite build` succeeds. The runtime dialogs are their own lazy chunks.

## Assumptions about the API (please confirm in workstream F)

1. **Graph path.** The graph endpoint is `/api/v1/runtime/workflows/{workflow_id}/versions/{version}/graph`, because section 8 says "all under /api/v1/runtime". `levels` is `string[][]` of step keys. `nodes` are only typed as `{key, …}`.
2. **Events page.** `GET /runs/{id}/events` returns `{items: TraceEventOut[], last_id: number | null}`, where items have the existing observatory `TraceEventOut` shape and integer `id`s ascending. `last_id` is the cursor for the next `after_id`. Without `after_id` it returns from the beginning. A page with `items.length === limit` means "more available"; the client then reads again at once.
3. **Run summary fields.**
   - `step_counts` is `{status: count}`.
   - `ai_calls` and `ai_tokens` are integers or `null`.
   - `python_only` is a boolean or `null`.
   - `budget` and `budget_used` are flat `{key: number | null}` objects with the same keys as the definition's `budget`.
4. **Step identity and iterations.**
   - `artifact_refs` has no fixed shape. The client accepts strings or objects (`name`, `sha256`, `id`, `ref`, `href`, `url`).
   - Expanded iteration steps carry `parent_key` and `iteration_index`. They are not separate nodes in `edges`.
   - `steps[].id` is the `{step_id}` that reconcile takes. Trace events' `step_id` matches `steps[].id`.
5. **Controls.**
   - Every control returns the updated `RuntimeRunDetail`.
   - A control the run's state does not allow returns 409 with `detail.code`.
   - Reconcile by a non-admin returns 403.
   - Retry is enabled only for `status === 'failed'` with at least one failed or uncertain step. Pause, resume and cancel are enabled for any non-terminal run without `cancel_requested`, including `engine='sequential'` runs. If the backend refuses legacy runs, it should answer 409 and the UI shows it.
6. **Run listing.** `GET /runs` accepts a `status` filter with the task vocabulary (`queued`, `running`, `awaiting_approval`, `succeeded`, `failed`, `cancelled`) and returns `Page{items,total,limit,offset}`.

## What the backend must provide

- The section 8 endpoints, in `openapi.json`, for the type swap.
- `last_id` on the events page, even when no items are returned.
- Graph runs listed by `/runtime/runs`. Whether legacy sequential tasks appear there too is up to F; the UI handles both.

## Limitations and open items

- No browser screenshot pass was done: there is no live backend for section 8 yet, and no fixtures in the app by design. The layout follows the existing Orchestration and Sync dialogs. Check it visually once F is deployed to a test stack.
- The approval link opens the approval inbox, not a specific request, because Astra has no per-approval route.
- The workflow picker shows the first 100 workflows only, the Phase 2 list endpoint's page.
- The trace view is a bounded list, not a timeline. Step-level event filtering, starting a run, and plugin lifecycle actions (validate, approve, activate) are out of scope here.
- Polling refreshes the whole run detail after each batch of new events. That is fine at the contract's step limits. A per-step patch from event `detail` would save requests later.
