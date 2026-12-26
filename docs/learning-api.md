# Learning API (Aureon `/api/v1/learning`)

The contract between the Learning tab and Aureon. Aureon side: `app/api/v1/learning.py`,
`app/services/learning.py`, pure logic in `app/learning/` (`mastery.py`, `srs.py`), tables in
schema `learning` (migration 0051), docs in Aureon `docs/51-learning.md`.

- Session cookie on every route, `X-CSRF-Token` on every write. Every row is the caller's own;
  another account's id answers 404 (admins included).
- Errors: `{"detail": {"code", "message"}}`. A server without these routes answers 404 `Not Found`
  and the app shows "Learning needs the Aureon Learning update" (never simulated data).
- Writes carry a `client_id` (8–64 of `[A-Za-z0-9_-]`); replaying one returns what the first
  request stored (`replayed: true`).
- **No score is stored.** Mastery, levels and dashboard indicators are recomputed on every read
  from `evidence` rows by deterministic Python. No LLM is involved in any of these routes.

## Evidence

One checked outcome of one practice or assessment item on one concept.

`POST /evidence` → 201 `{evidence, before, after, replayed}`

| field | type | notes |
|---|---|---|
| `client_id` | string | idempotency key |
| `concept` | string | `pack.category.topic[.concept[.element]]`, lower case, e.g. `javascript.arrays.map` |
| `pack_version` | string | curriculum version, e.g. `1.0` |
| `item_id` | string | the exercise / card / question id; two different items prove transfer |
| `activity` | enum | see below; **the server maps it to a skill**, the client never sends a skill |
| `mode` | `mentor` \| `practice` \| `exam` | mentor (guided) counts 70 % |
| `outcome` | `pass` \| `partial` \| `fail` | |
| `score` | 0..1 | the checker's score |
| `attempt` | int ≥ 1 | coding accuracy counts first attempts only |
| `hints_used` | int | each hint −20 % credit (floor 30 %) |
| `solution_shown` | bool | true → no credit |
| `verified_by` | `tests` \| `exact` \| `ai` \| `self` | weight 1 / 1 / 0.8 / 0.5; `self` only for flashcards |
| `duration_ms` | int? | |
| `detail` | object | ≤ 2 KB JSON (failing test names, the grade…) |

Activities → skill: `concept_check predict_output concept_compare teach_back` → understanding ·
`flashcard reverse_card fill_missing write_from_memory code_completion` → recall ·
`learn_by_doing build speed` → application · `fix_bug code_detective incident` → debugging ·
`challenge system_design reverse_engineering mock_interview` → problem solving. Retention is
recall or applied work at least 3 days after the concept's first pass.

`before` / `after` are the concept's state (below) without and with this row, so the app can say
what changed and why. `evidence` echoes the row with `skill`, `credit` (0..1) and `why`
(e.g. "fix bug (practice), pass, score 1.00, 1 hint used").

`GET /evidence?concept=&limit=&offset=` → `Page<Evidence>`, newest first (Learning History).

## Concepts

`GET /concepts?pack=` → `ConceptState[]` for practised concepts.
`GET /concepts/{concept}` → `ConceptState & {history: Evidence[]}` (up to 200 rows).

```json
{
  "concept": "javascript.arrays.map", "pack": "javascript",
  "level": "new | learning | practising | proficient | mastered",
  "skills": { "understanding": {"value": 0.9, "n": 3}, "recall": {...}, "application": {...},
              "debugging": {...}, "problem_solving": {...}, "retention": {...} },
  "missing": ["Needs a correct solution to two different problems, not just one"],
  "evidence": 7, "last_at": "2031-05-20T12:00:00Z"
}
```

`value` is `null` when `n` is 0. **mastered** needs understanding, recall and applying ≥ 80 %,
passes on two different applied items, and retention ≥ 70 % — memorised syntax alone never
reaches it.

## Progress (dashboard)

`GET /progress` → `{computed_at, indicators, packs, recent, cards_due, cards_total}`

`indicators`: ten `{key, value, n, basis}` over the last 90 days; `value` is 0..1 (or a −1..1
change for `weekly_improvement`), `null` without evidence:
`understanding syntax_retention memory_strength coding_accuracy problem_solving debugging
exam_readiness mastery weekly_improvement revision_performance`. `basis` says what it measures.

`packs`: `{pack: {learning, practising, proficient, mastered}}` counts of practised concepts.

## Memory Lab cards

- `GET /cards?due_on=&concept=&limit=&offset=` → `Page<Card>`, soonest due first.
- `POST /cards` `{client_id?, concept, kind, front, back, source, source_ref?, on}` → 201 Card.
  `kind`: `syntax reverse completion predict mistake association concept`; `source`:
  `lesson note mistake chat manual`; `on` is the device's date (±1 day of the server's).
- `PATCH /cards/{id}` `{front?, back?}`, `DELETE /cards/{id}` → 204.
- `POST /cards/{id}/review` `{client_id, grade: again|hard|good|easy, on, pack_version, duration_ms?}`
  → `{card, evidence, replayed}`. Reschedules by the person's intervals (default 1, 3, 7, 14, 30,
  60 days) and adapts the card's ease to the real recall; records the review as evidence
  (`flashcard` / `reverse_card`, `verified_by: self`).

## Preferences

`GET /preferences`, `PUT /preferences` (partial): `intervals` (increasing days 1–365, ≤ 12),
`ai_enabled` (default false; `ai_enabled_at` stamped), `mentor_language` (`en` | `te`),
`voice` (`{en?, te?}` voice names), `revision_suggestions` (`ask` | `off`; suggestions are
never created without approval).

## Privacy

- `GET /export` → JSON download of preferences, evidence, cards and AI call records. Audited
  (counts only).
- `DELETE /data` `{"confirm": "delete my learning data"}` → `{deleted: {table: n}}`. Audited.

## Mentor (AI, optional)

Aureon side: `app/api/v1/learning_ai.py`, prompt `app/learning/mentor.py`, settings
`app/learning/settings.py` (`LEARNING_AI_ENABLED`, `LEARNING_AI_BUDGET_USD`, `LEARNING_AI_MODEL`,
`LEARNING_AI_REQUESTS_PER_MINUTE`, `LEARNING_MENTOR_MAX_TOKENS`).

`GET /ai/status` → `{enabled_globally, allowed, configured, provider, model, budget: {spent_usd, limit_usd}}`.

`GET /ai/invocations?limit=&offset=` → `Page<{id, purpose, reason, concept, mode, provider, model,
input_tokens, output_tokens, cost_usd, duration_ms, outcome, error, created_at}>` (never content).

`POST /mentor` → `text/event-stream`

```json
{ "message": "Why does map return a new array?", "mode": "mentor | practice | exam",
  "language": "en | te", "hint_level": 1, "voice": false,
  "history": [{"role": "user | assistant", "text": "…"}],
  "context": { "concept": "javascript.arrays.map", "lesson": "…", "challenge": "…",
               "code": "…", "language": "javascript", "selected_lines": "3-5",
               "console": "…", "test_failures": ["…"], "selected_part": "call-stack",
               "parts": ["call-stack", "microtasks"] } }
```

Gates, in order, before any model call: `exam` mode → 409 `exam_mode` · server switch → 503
`learning_ai_disabled` · the person's "Allow AI assistance" → 403 `consent_required` · admin pause
→ 503 `ai_paused` · Claude configured → 503 `ai_not_configured` · model → 503 · rate limit → 429.
Aureon adds what it measured itself: the concept's level, skills and recent mistakes.

Events: `start {provider, model, reason}` · `text {delta}` · `done {invocation, markers}` ·
`error {code, message}` (`budget_exceeded` from the gateway). Closing the stream cancels the model
call (recorded with `error: "cancelled"`). The answer may contain `[[line:N]]`, `[[lines:N-M]]`,
`[[part:<id>]]` (ids from `context.parts` only); the app turns them into highlights and does not
read them aloud.


## Courses (catalogue and course builder)

Aureon docs/51-learning.md has the details. All under `/api/v1/learning`, session + CSRF on writes.

| Route | What |
|---|---|
| `GET catalog` | `{categories, levels, technologies[{id,name,category,run,docs}], courses{tech:[…]}}` (taxonomy only) |
| `GET courses?archived=` | your courses with `availability {lessons, published, …, state: full|partial|none}` |
| `POST courses/plan` `{request, level?, client_id, voice}` | 202 job (AI); same gates as the mentor |
| `GET courses/jobs?course_id=`, `GET courses/jobs/{id}` | jobs with `steps[{key,label,status,detail,ai?{provider,model,input_tokens,output_tokens}}]`; status `running|needs_approval|done|failed` |
| `GET courses/{id}` | course + `plan` + `pending_plan` + `review` + `lessons[{status, published, checks, progress?}]` |
| `PATCH courses/{id}/plan` | `{modules[{key,lessons?}], rename[], remove[], add_lesson, add_module, title, level}` |
| `POST courses/{id}/approve` · `generate {module|concepts}` · `revise {request}` | 202 job (AI) |
| `POST courses/{id}/revision {accept}` · `publish {concepts?}` · `position {concept_id}` · `archive {archived}` · `DELETE courses/{id}` | |
| `GET courses/{id}/lessons/{lid}` | `content {explanation, syntax, example, visual, mistakes, memory, docs, exercises, flashcards}`, `checks`, `extras` |
| `POST courses/{id}/lessons/{lid}/checks {results{id:{output|error|solution_passed|buggy_failed}}}` | sandbox results; Aureon decides `passed|failed` |
| `POST courses/{id}/lessons/{lid}/more {ask}` | 202 job (AI) |
| `GET|POST paths`, `PUT|DELETE paths/{id}` | `{title, course_ids}` |

Evidence for a course exercise: `concept` = the lesson's concept id, `pack_version` = the course
version, `item_id` = `<course id>:<exercise id>`, `activity` = the exercise kind, `verified_by`
`tests` (code run against the lesson's tests) or `exact`.

### Ready courses (packs) and the job queue

| Route | What |
|---|---|
| `GET packs` | `[{id, version, title, summary, technology, technology_name, category, level, language, prerequisites, modules, lessons, exercises, graded_here, runs_here, executed, syllabus, course_id, archived, update}]` |
| `POST packs/{id}/enroll` | the course (published, every lesson ready); again = the same course |
| `POST courses/{id}/pack-update` | move to the newest pack version; lessons matched by concept id |
| `POST courses/jobs/{id}/cancel` | stop after the part being written; `cancel_requested: true` |
| `GET courses` | each course also has `source` (`custom`/`pack`), `pack_id`, `pack_version`, `pack_update`, `progress {lessons, practised, mastered}` |

`POST courses/{id}/generate` answers `409 job_running` (detail `job_id`) while lessons of that
course are being written; the app follows that job. Job `status` may be `cancelled`; a job whose
server process died reads as `failed` with `error` starting "interrupted". Step `ai` carries
`calls`, tokens, `cost_usd` and `duration_ms` summed over the step's calls.
