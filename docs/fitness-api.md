# Fitness API contract (Aureon `/api/v1/fitness`)

The single contract between ASTRA's Fitness workspace and Aureon. Design rationale and the
audit behind it: `docs/fitness/aureon-design.md` (section 9). Conventions are Aureon's:

- Session cookie for every route; writes also need the CSRF header (`CsrfProtected`).
- Errors: `{"detail": {"code": "...", "message": "..."}}`. FastAPI validation stays 422.
- Lists: `{"items": [...], "total": n, "limit": n, "offset": n}`; `limit ≤ 500`; `updated_since` where noted.
- Another account's record is **404**, admins included. Every row is owned by one user.
- Times are ISO 8601 with offset; days are `YYYY-MM-DD`; weights are **kg**, durations **seconds**,
  distances **metres** (the app converts for display).
- Writes from the app carry a `client_id` (≤64 chars) so a retried request never duplicates.

## Exercise references

`exercise_ref` is `cat:<id>` (the bundled catalogue: free-exercise-db ids, pinned commit
`a304abf2afcf2d2e89db658431f2a1ae52b5ebf1`, data only, public domain) or `custom:<uuid>` (the
caller's own exercise). The server validates both. Set rows also keep `exercise_name`, so history
survives renames and deletes.

Muscles (fixed vocabulary): `abdominals abductors adductors biceps calves chest forearms glutes
hamstrings lats lower back middle back neck quadriceps shoulders traps triceps`.

Equipment: `bands barbell body only cable dumbbell e-z curl bar exercise ball foam roll
kettlebells machine medicine ball other`.

Categories: catalogue values `cardio olympic weightlifting plyometrics powerlifting strength
stretching strongman`; custom exercises use `strength mobility stretching cardio bodyweight
plyometrics other`. The app derives *mobility* and *bodyweight* views (see the catalogue notes).

## Shapes

```ts
Exercise   { id, ref: "custom:<id>", name, description, category, level: "beginner"|"intermediate"|"expert",
             mechanic: "compound"|"isolation"|null, force: "push"|"pull"|"static"|null, equipment: string[],
             primary_muscles: string[], secondary_muscles: string[], instructions: string[],
             based_on: string|null, tracking: "weight_reps"|"reps"|"duration"|"distance_duration"|"weight_duration",
             created_at, updated_at }
RoutineItem{ exercise_ref, position, group_key: string|null /* superset letter */, set_type: "normal"|"warmup"|"drop"|"failure",
             sets, reps_min, reps_max, weight_kg, duration_s, rest_s, drop_sets: {weight_pct?|weight_kg?, reps}[], notes }
Routine    { id, name, notes, kind: "custom"|"push"|"pull"|"legs"|"upper"|"lower"|"full_body", items: RoutineItem[] /* ≤60 */,
             version, created_at, updated_at }
Program    { id, name, kind: "ppl"|"upper_lower"|"full_body"|"custom", weeks: number|null,
             schedule: { weekday: 0-6 /* Monday = 0 */, routine_id: string|null /* null = rest */ }[],
             starts_on, active, rest_policy: { min_rest_days_same_muscle?: number }, version, created_at, updated_at }
Scheduled  { id, scheduled_on, start_time: "HH:MM"|null, timezone, routine_id|null, program_id|null,
             kind: "workout"|"rest", status: "planned"|"done"|"skipped", session_id|null,
             calendar_doc_id|null, todo_doc_id|null, reminder_doc_id|null, created_at, updated_at }
Session    { id, routine_id|null, scheduled_id|null, name, status: "active"|"paused"|"completed"|"abandoned",
             started_at, ended_at|null, paused_at|null, paused_seconds, notes, version, created_at, updated_at }
Set        { id, client_id, exercise_ref, exercise_name, exercise_position, set_index,
             set_type: "normal"|"warmup"|"drop"|"failure", group_key|null, parent_set_id|null,
             reps|null, weight_kg|null, duration_s|null, distance_m|null, rpe|null, rest_s|null,
             completed, completed_at|null, substituted_from|null, notes, updated_at }
Record     { exercise_ref, exercise_name, kind: "max_weight"|"max_reps"|"max_volume"|"max_duration",
             value, reps|null, weight_kg|null, session_id, set_id|null, achieved_at }
BodyMetric { id, measured_at, kind: "bodyweight"|"body_fat_pct"|"neck"|"shoulders"|"chest"|"waist"|"hips"|
             "arm_l"|"arm_r"|"forearm_l"|"forearm_r"|"thigh_l"|"thigh_r"|"calf_l"|"calf_r",
             value, unit: "kg"|"lb"|"cm"|"in"|"pct", source: "manual"|"healthkit"|"health_connect", note, created_at, updated_at }
```

Records are computed from completed, non-warm-up sets every time (history edits and deletes
show at once). An estimated one-rep max is never a record.

## Endpoints

| Method | Path | Notes |
| --- | --- | --- |
| GET / POST | `/exercises` | custom exercises; POST → 201 |
| GET / PATCH / DELETE | `/exercises/{id}` | DELETE soft-deletes (tombstone) |
| GET | `/exercises/history?ref=&limit=5` | `{items: {session_id, started_at, sets: Set[]}[]}`, newest first: previous-workout comparison |
| GET | `/favorites` | `{items: {ref, created_at}[]}` |
| PUT / DELETE | `/favorites/{ref}` | idempotent |
| GET / POST | `/routines` | |
| GET / PATCH / DELETE | `/routines/{id}` | PATCH needs `version` → 409 `stale_version` |
| POST | `/routines/templates/{ppl\|upper_lower}` | creates the starter routines (catalogue refs) → `{items: Routine[]}` |
| GET / POST | `/programs`; GET / PATCH / DELETE `/programs/{id}` | |
| POST | `/programs/{id}/schedule` `{from, weeks}` | creates `Scheduled` rows (rest days included), skipping days already scheduled → `{items}` |
| GET | `/schedule?from=&to=` | `{items: Scheduled[]}` |
| POST / PATCH / DELETE | `/schedule`, `/schedule/{id}` | the app writes Calendar / Todo / Reminder entries and PATCHes their ids back |
| GET | `/sessions?status=&from=&to=` | paged, newest first |
| POST | `/sessions` `{client_id, routine_id?, scheduled_id?, name?}` | 201; 409 `active_session_exists` with `{session_id}` in the detail |
| GET | `/sessions/{id}` | `Session & {sets: Set[], previous: {session_id, started_at, sets}[] }` (previous = same routine, else same exercises) |
| PATCH | `/sessions/{id}` `{version, name?, notes?, started_at?, ended_at?, action?: "pause"\|"resume"\|"complete"\|"abandon"}` | history editing and state changes; 409 `stale_version` / `invalid_transition` |
| DELETE | `/sessions/{id}` | removes it from history (tombstone) |
| POST | `/sessions/{id}/sets` | one set, or `{sets: [...]}` (≤100); idempotent on `client_id` |
| PATCH / DELETE | `/sessions/{id}/sets/{set_id}` | also substitution (`exercise_ref` + `substituted_from`) |
| GET | `/sessions/active` | `{session, sets, state, state_version}` or **204** |
| PUT | `/sessions/active/state` `{session_id, version, state, device_id}` | free-form app state (rest timer end, cursor, unsent inputs) ≤256 KiB; 409 `stale_version` returns the server copy as `detail.server` (`{state, version, …}`, or `null` when none is saved); 413 `state_too_large` |
| GET | `/records?ref=` | `{items: Record[]}` |
| GET | `/stats?from=&to=` | `{sessions, scheduled, completed_scheduled, weeks: {week_start, sessions, sets, volume_kg, minutes}[], muscles: {muscle, sets, volume_kg}[], streak_days, rest_days, last_workout_at}` — real rows only; no data gives zeros / nulls |
| GET / POST | `/body`; PATCH / DELETE `/body/{id}` | `?kind=&from=&to=` |
| GET | `/changes?since=` | `{cursor, truncated, exercises, favorites, routines, programs, schedule, sessions, sets, body, deleted: {kind, ref}[]}` |
| GET | `/export` | every fitness row of the caller + AI invocations, as a JSON attachment; rate limited |
| DELETE | `/data` `{"confirm": "delete all my fitness data"}` | deletes every fitness row of the caller → `{deleted: {table: n}}`; audited |

## Fitness Agent (optional, through Aureon's Claude gateway)

Every workflow is **off** until Aureon's `FITNESS_AI_ENABLED` is on, the person has consented to
sending fitness data to the AI provider, and that workflow's own switch is on. All three are
checked before any model call. Nothing is ever saved automatically: results are proposals.

| Method | Path | Body → `result` |
| --- | --- | --- |
| GET / PUT | `/ai/preferences` | `{enabled_globally, consent_external_ai, workflows: {program_builder, session_review, weekly_review, substitution, progression, voice_interpret: bool}, budget: {spent_usd, limit_usd}}` (PUT sets consent and switches) |
| POST | `/ai/program_builder` | `{goal, days_per_week: 2-6, equipment: string[], experience}` → `{name, routines: {name, kind, items: RoutineItem[]}[], notes}` (catalogue refs only) |
| POST | `/ai/session_review` | `{session_id}` → `{summary, highlights: string[], next_time: string[]}` |
| POST | `/ai/weekly_review` | `{week_start}` → `{summary, consistency, recovery_notes: string[]}` |
| POST | `/ai/substitution` | `{exercise_ref, equipment: string[]}` → `{ranked: {exercise_ref, reason}[]}` (ranks server-chosen candidates only) |
| POST | `/ai/progression` | `{exercise_ref}` → `{weight_kg|null, reps|null, rationale}` (bounded, a suggestion) |
| POST | `/ai/voice_interpret` | `{transcript, session_id?}` → `{intent, args}` (one of the fixed voice intents) |
| GET | `/ai/invocations` | paged `{id, workflow, purpose, model, outcome, input_tokens, output_tokens, cost_usd, latency_ms, data_categories, created_at}` |

Each POST answers `{result, invocation: {id, workflow, purpose, model, input_tokens, output_tokens,
cost_usd}}`. Errors: 503 `fitness_ai_disabled` / `ai_paused`, 403 `consent_required` /
`workflow_disabled`, 402 `budget_exceeded`, 429 `rate_limited`, 502 `invalid_model_output`.
No workflow gives medical diagnoses, diet plans or injury rehabilitation.

## Voice intents (deterministic first)

`start_workout`, `show_today`, `log_reps {reps}`, `log_weight {kg}`, `log_set {reps, kg?}`,
`rest_timer {seconds}`, `show_previous`, `complete_workout`, `pause_workout`, `resume_workout`,
`next_exercise`. The app parses these itself (English, with Telugu-English number words); only a
transcript it can't parse goes to `/ai/voice_interpret`, and only when that workflow is on.
