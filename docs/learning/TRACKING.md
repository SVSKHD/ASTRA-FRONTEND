# Learning Studio — implementation tracking

Status of the Learning module (the spec: "ASTRA — Learning Studio & Interactive AI Developer
Gym"). Only what is implemented **and tested** is marked done. Updated each phase.

- Frontend branch: `learning-studio` (from dev02 `5135878`), app path `app/`.
- Aureon branch: `claude/learning` (from main `c9c6beb`), migration `0051`.
- Not merged, not deployed, no credentials changed, no paid service enabled.

## Phase status

| Phase | Scope | Status |
|---|---|---|
| 0 | Repository audit, dependency audit, plan, this document | **Done** |
| 1 | Learning tab, dashboard, Thinking Orbs, Gauge UI, API contract, Aureon evidence / mastery / Memory Lab backend | **Done** (see Tests) |
| 2 | Talking Mentor: voice in/out, mentor states, lesson context, visible activity | **Done** (see Tests; lesson / visual context arrives with P3–P4) |
| 3 | Visualization engine + first simulations | **Done** (3 simulations; more come with the curriculum packs) |
| 4 | Coding workspace, execution adapters, sandbox, validation | Not started |
| 5 | Memory Lab UI, flashcards, mistake journal, adaptive mastery UI | Backend done (cards, reviews, intervals, mastery); UI not started |
| 6 | Real-world challenges, repository-aware exercises, interview modes | Not started |
| 7 | Notes / Tasks / Timeline / Chat integration | Not started |
| 8 | Full security, accessibility, performance, regression pass | Phase-1 slice tested; full pass not started |
| C | Universal course catalogue + AI course builder + curriculum management | **Done** (see “Courses” below); Python execution, shareable profile not done |
| U | Ready courses, reliable generation, redesign, Thinking Orbs | **Done** (see “Upgrade” below); Python/Go in the browser and a shareable profile not done |

Sections listed in the spec and where they stand. The toolbar shows a section **only once it
works end to end**, so nothing in the app is a placeholder:

| Section | In the app | Notes |
|---|---|---|
| Learning dashboard | **Yes** | 10 gauges, languages, recent answers, orb + activity panel |
| Learning history | **Yes** | every recorded answer with skill, credit and why |
| Language Library | **Yes** (Courses) | 12 ready courses (96 lessons) + 111 technologies on request |
| Interactive Playground | **Yes** (Playground) | event loop, array methods, flexbox |
| Practice Arena | Partly (in lessons) | each lesson’s Practice and Assessment views; the 15-mode arena is not built |
| Memory Lab | No (API ready) | P5 |
| Project Lab | No | P6 |
| AI Talking Mentor | **Yes** (Mentor) | text and voice, Mentor / Practice / Exam, English and Telugu |
| Skill Tree | No | P5 (concept states exist; prerequisite graph needs curriculum) |
| Interview Preparation | No | P6 |
| Learning Notes and Tasks | Partly | a lesson saves as a note, schedules a review task, adds its flashcards to the Memory Lab (API) |

## Upgrade — ready courses, reliable generation, redesign

**Ready courses (course packs).** 12 prebuilt beginner courses on Aureon (`app/learning/packs/`),
96 lessons, 525 exercises. Start one and study at once: no AI, no waiting. Every lesson passed the
generated-lesson checks plus the pack rules, and every exercise whose language can run was
**executed** when the pack was built (`scripts/validate_learning_packs.py`, also in Aureon CI).

### Course coverage matrix

| Course | Lessons | Exercises | Code executed at build | Answers graded in the app |
|---|---|---|---|---|
| JavaScript foundations | 8 | 43 | Node | all (code runs in the sandbox) |
| TypeScript foundations | 8 | 40 | Node, types stripped | all (types stripped in the app, then run) |
| React foundations | 8 | 44 | Node (plain-JS models of React behaviour) | all |
| Vue foundations | 8 | 45 | Node (plain-JS models of Vue behaviour) | all |
| Node.js foundations | 8 | 45 | Node (pure JS; no fs/http in the sandbox) | all |
| Python foundations | 8 | 44 | CPython 3 | predict / fill-in / concept checks; written code is a verified worked example |
| AI engineering foundations | 8 | 48 | CPython 3 (stdlib only) | same as Python |
| Go foundations | 8 | 44 | `go run` | same as Python |
| SQL foundations | 8 | 42 | SQLite | same as Python |
| Docker foundations | 8 | 45 | not executable | concept checks and exact fill-ins |
| Jenkins foundations | 8 | 44 | not executable | concept checks and exact fill-ins |
| System design foundations | 8 | 41 | not executable | concept checks and exact fill-ins |

Every other catalogue technology (99 more, 18 categories) is available **on request** through the
course builder; none is advertised as ready.

### Runtime support (verified)

| Language | Runs in the app | How it is verified |
|---|---|---|
| JavaScript | yes, sandbox frame (opaque origin, no network) | `courses.test.ts` harness tests; browser e2e grades answers |
| TypeScript | yes: types stripped in the app (sucrase 3.35.1), then the same sandbox; nothing is type-checked; erasable syntax | `courses.test.ts`; browser e2e grades a TypeScript answer |
| Python, Go, SQL | **no** (answers that need execution are worked examples; their solutions were executed when the pack was built) | pack validator in CI |
| others | no | — |

Python in the browser would need a self-hosted Pyodide (about 10 MB) or an Aureon sandbox
plugin; Go would need a server-side runner. Neither is claimed.

**Lesson generation fix.** The invalid-JSON failures were truncation: each lesson was one call
that stopped at exactly the 6000-token output limit. Now two smaller calls (core, exercises),
truncation detected and repaired once (shorter), parts saved independently (a retry writes only
what is missing), one writing job per course, cancel, heartbeat and restart recovery, per-step
calls / tokens / cost. Aureon docs/51 has the details.

**Redesign.** Courses has four views (My courses with measured progress rings, Available ready
courses, Paths, Explore 111 technologies); a course is a roadmap with a one-line building status
(the full timeline is in the Course building dialog); a lesson is a workspace (reading column,
sticky example with its trace, flashcards; Practice one exercise at a time; Assessment).
**Thinking Orbs**: the library's own ink on a contrast plate, the library's 20 / 32 / 64 px
designs by size, crisp up to 3× density, provider tint, 16 activity states; Chat and the Trip
Assistant now use the same orb (AIActivityBubble).

## Courses — catalogue and course builder

Backend: Aureon `claude/learning-courses` (migration 0053, `app/learning/{catalog,courses}.py`,
`app/services/learning_courses.py`, `app/api/v1/learning_courses.py`, docs/51). Frontend:
`features/learning/courses/`, `panels/CoursesPanel.vue`, `dialogs/LearnCreateCourseDialog.vue`.

- **Catalogue** is a taxonomy only (no content). Any technology, listed or not, becomes studiable
  through a course the person requests: stored on Aureon, so no frontend deployment is needed.
- **Create course** from Courses (text or voice: Aureon Whisper, shown in the box before sending)
  or from the Mentor. Job steps with provider, model and tokens are shown as they happen.
- **Workflow**: syllabus (1 call, checked, retried once) → duplicates / prerequisites / docs
  (deterministic) → the person edits and approves → lessons written one call each, at most 10 per
  job, module by module → structural checks on Aureon → JavaScript runs in the sandbox frame
  (predict-the-output answers replaced by the real output; fix-the-bug tests must fail on the bug
  and pass on the fix) → validated lessons published on approval → study.
- **Availability** is stated per course (`full` / `partial` / nothing yet) and per lesson. Code in
  other languages is shown as worked examples and never graded (“can’t run here yet”).
- **Curriculum management**: reorder modules and lessons, rename, remove, add lessons and practice
  modules, change level, ask for a revision (diff to accept or reject; concept ids kept, progress
  kept), ask for more explanation or examples, learning paths, archive / restore.
- **Studying**: Learn (explanation, syntax, example with a step trace or labelled parts, mistakes,
  memory technique, docs, extras), Practice (feedback, show answer counts less), Assessment (exam
  mode, no mentor, no feedback until submit). Every answer is evidence on Aureon. Resume reopens the
  last lesson.

Tests: Aureon `test_learning_courses_unit.py` (7), `test_learning_courses_db.py` (5: gates, full
flow, revision keeps ids, budget, export/delete). App `courses.test.ts` (7: harness, validation).
Browser (real Aureon + scripted model + fake microphone): request by voice → syllabus → edit →
approve → lessons → sandbox validation → publish → lesson → mentor session → assessment →
Memory Lab → reload and continue; 28 checks each on desktop and iPhone, all pass.

Not done: Python (or any non-JS) execution — needs a sandbox plugin on Aureon; a shareable
profile (no such feature exists yet); validating extra examples; Timeline beyond a dated review
task; the sandbox results are reported by the person’s own browser (they only decide what that
person’s own course offers); a synchronous endless loop can freeze browsers that keep sandboxed
frames in-process until the 6 s limit removes the frame.

## Phase 3 — Visualization engine

- **Engine** (`features/learning/viz/`): a simulation is pure; from its parameters it builds a
  trace of full snapshots (state, code line, note, active parts). The player (`player.ts`) only
  moves an index: play / pause, step, back, reset, speed 0.5× / 1× / 2×, a position slider, go to
  the first step of a code line, keyboard (Space, ← →, Home). New parameters rebuild the trace
  and keep the position. Live simulations (flexbox) have no trace: the browser's layout is the
  simulation.
- **Stage** (`components/ui/ZoomStage.vue`, on /uikit): zoom and pan (buttons, Ctrl/⌘ + wheel or
  pinch, drag once zoomed, keyboard); plain scrolling stays with the page.
- **Code ↔ picture**: the running line is highlighted (`CodePane`); clicking a line jumps to its
  next step; for flexbox the CSS line of the setting changed last is highlighted.
- **Parts / hotspots**: every region of a picture is a button with an explanation; selecting one
  and "Ask the mentor about this" opens the Mentor with the concept, code, current step and the
  selected part (`[[part:id]]` markers are allowed for exactly those ids). Nothing is sent until
  the person asks.
- **Simulations** (each validated against the real thing):
  1. *JavaScript event loop* — a small interpreter for console.log, setTimeout, promise then,
     queueMicrotask and calls; four programs, delays as sliders. Tests print each program as real
     JavaScript, run it in Node and require the same console order (also for 9 delay pairs).
  2. *Array methods* — map, filter, reduce, find, findIndex, some, every, flatMap with real
     callbacks; early stops shown. Tests compare with `Array.prototype` for every method, callback
     and input.
  3. *CSS flexbox* — a real flex container with drawn main / cross axes; direction, justify,
     align, wrap, gap, items, flex-grow. The browser test measures the real layout.
- 2D by default (HTML / SVG, transform and opacity only, reduced motion respected). No 3D yet:
  none of these concepts is clearer in 3D; three.js stays reserved for where it helps (for
  example Docker or circuits later).
- Not modelled (stated in the code): the event loop's rendering steps, the 4 ms nested-timer
  clamp, async/await (a later lesson).

## Phase 2 — Talking Mentor

- **Aureon** `POST /api/v1/learning/mentor` (SSE) through the existing Claude gateway (agent
  `learning:mentor`, budget `learning` with its own cap `LEARNING_AI_BUDGET_USD`), new agent
  `learning` in the registry (heartbeat, admin pause). Gates before any call: exam mode, server
  switch, the person's AI switch, pause, configuration, model, rate limit. Every call that
  reached the gateway is a `learning.ai_invocations` row (purpose, why, concept, mode, model,
  tokens, cost, duration, outcome, error) — never content. Interrupting cancels the model call.
- Aureon adds what it measured: the concept's level, skills and recent mistakes (from evidence).
  Practice mode asks for one hint at a level (nudge / idea / step) and forbids full solutions;
  exam mode never reaches the model.
- Settings live in `app/learning/settings.py`, not core config (plugin closure rule, as Places).
- **App**: Mentor section — context on the left (mode, hint level, concept, code with line
  selection, console), conversation on the right, orb on top. Answers stream; fenced code shows
  as code; `[[line:N]]` markers are pills that select the lines in the code box.
- **Voice in**: hold or tap the mic (push-to-talk); Conversation mode (explicit switch) listens,
  ends a question after ~1.4 s of silence, answers, then listens again; the mic is never open
  while the mentor speaks. Audio goes to Aureon's own Whisper (`/api/v1/voice/transcribe`, `en` /
  `te`); if that fails and the browser had live text, that text is used and labelled.
- **Voice out**: the device's speech synthesis, sentence by sentence while the answer streams;
  code and markers are not read; Stop / Esc / pressing the mic interrupts at once. Voice chosen
  per language in Learning settings; a language without a voice (often Telugu) is stated, never
  faked. No paid voice service.
- **Orb** reflects real phases: listening → understanding (transcription) → processing →
  explaining → speaking → completed / error; waiting between turns in Conversation mode. The
  activity panel lists the transcription (no AI) and each mentor call (provider, model, tokens).
- Not yet (needs P3/P4): highlighting visual parts (`[[part:id]]` is parsed; no visual engine
  yet), lesson text and test failures sent automatically, a floating mentor on lesson screens.

## Repository findings (audit)

**ASTRA-FRONTEND (dev02 `5135878`)** — Vue 3.5 + TS 5.7 + Pinia 3 + Tailwind 3 + Vite 6;
vitest + vue-tsc; Playwright/Chromium available for browser tests.

- Navigation: `stores/ui.ts` `TABS` (now 7; Alt+1…7 in `TabBar.vue`), per-tab view + toolbar in
  `AppShell.vue` `VIEWS` (lazy chunks, mounted on first visit, prewarmed while idle; hidden panes
  use `content-visibility: hidden`), header text in `components/shell/header.ts`.
- Design system: `/uikit` (`features/uikit/UiKitPage.vue`), theme tokens from `theme/engine.ts`
  (`--accent --ok --warn --bad --text* --fill --sep --glass*`), global classes in
  `styles/main.css`, dialogs via `DialogHost.vue` (`GlassDialog`, `MiniDialog`), form controls
  `SegmentedControl`, `SegPills`, `SwitchToggle`, `MenuSelect`, `CheckBox`, `Carousel`,
  `ScrollArea`, `SwipeRow`, `SandboxFrame` (opaque-origin iframe, no network).
- AI: `AIActivityBubble` + activity panel in Chat; AI only through Aureon
  (`docs/ai-workspace-api.md`), providers reported by Aureon (`/api/v1/ai/providers`).
- Voice: `features/audio/` capture → Aureon `/api/v1/voice/transcribe` (self-hosted
  faster-whisper, `en`/`te`/`hi`); voice intents `/api/v1/voice/intent`. **No server TTS exists.**
- Notes / Tasks / Timeline: workspace documents synced through Aureon's document store
  (`stores/workspace.ts`, `workspaceSync.ts`); Fitness and Places create linked tasks / events by
  id (pattern to reuse in P7).
- Fitness pattern reused here: `api.ts` with "needs a server update", client ids, store `init`,
  settings dialog with AI consent, export, typed delete.
- Editors: no code editor in the app (Markdown WYSIWYG only).

**Aureon (main `c9c6beb`)** — FastAPI, SQLAlchemy 2 async, Alembic, Postgres, Redis.

- Per-feature schemas (`fitness`, `places`) with `user_id` scoping, client-id idempotency,
  audited export / delete — mirrored by the new `learning` schema.
- AI gateway (`app/ai/gateway.py`) with providers (Anthropic, OpenAI, Gemini), budgets in
  `ai.usage` (`ck_usage_budget`; 0051 adds `learning`), python-only guards.
- **Sandbox launcher** (`app/sandbox/`, `sandbox/Dockerfile`): one hardened container per job —
  no network, read-only root, no capabilities, seccomp, uid 65532, pids / memory / CPU limits,
  noexec tmpfs, wall timeout, cancel, output reporting (`cpu_ms`, `peak_memory_bytes`). Image:
  CPython 3.12 stdlib only, no compilers. This is the base for server-side execution (P4); it
  never runs inside the API process.
- Speech-to-text: `app/services/transcribe.py` (internal Whisper only). No text-to-speech.

**Skills available in this environment:** `premium-interface-motion`, `frontend-design`,
`dataviz`, `artifact-design`. Used: motion rules (state-driven, reduced motion, pause hidden),
dataviz (one accent, text in text tokens, empty ≠ 0).

## Dependency audit

| Dependency | Decision | Licence | Notes |
|---|---|---|---|
| Thinking Orbs (`thinking-orbs@0.3.2`, npm) | **Added** (exact version) | MIT © 2026 Jakub Antalik | Only `thinking-orbs/engine` (framework-free canvas engine) is imported; the React component is never imported (test guards it). npm installs `react` as its peer into `node_modules` only; it is not in any bundle (checked). The site thinkingorbs.com is blocked from this sandbox; package and source read from npm and GitHub (`Jakubantalik/Libraries.dev`). |
| Gauge UI (gauge-ui.dev) | **Ported**, not installed | MIT © 2026 Thordur | Distributed only as a shadcn registry of React `.tsx` files, which cannot be installed into a Vue app and would rewrite `components.json`. `math.ts`, `scale.ts`, `transition.ts` copied unchanged from `doddiskula/gauge-ui@116ae95`; React parts rewritten in Vue (`components/ui/gauge/`, LICENSE kept). shadcn config untouched (the app has none). |
| Monaco Editor | Evaluate in P4 | MIT | Official docs: not supported on mobile browsers; ~2–4 MB. CodeMirror 6 (MIT, modular, touch-friendly) is the likely choice; decide in P4 with measurements. |
| Code runtimes | P4 | — | JS/TS in a Worker / `SandboxFrame`; Python via Aureon's sandbox launcher; other languages only if an isolated runtime exists. |
| TTS | P2 | — | No server TTS in Aureon. Options without new paid services: the browser's `speechSynthesis` (voices vary by device; Telugu often missing — must be detected, never faked). A paid provider needs approval. |

## Architecture

```
Learning tab (lazy chunk)
  LearningView ─ sections ─ DashboardPanel ─ LearningGauge ×10 (Gauge UI port)
               │                        └─ ThinkingOrb (thinking-orbs engine) → LearnActivityDialog
               └─ HistoryPanel
  store.ts (Pinia) ── api.ts ── every call wrapped in activity.ts (label, reason, AI used?, steps,
                                 duration, provider/model/tokens when reported) → orb state
Aureon /api/v1/learning ── services/learning.py ── learning/mastery.py, learning/srs.py (pure)
                                                └─ schema learning: evidence, cards, preferences, ai_invocations
```

- **Evidence is the only source of scores.** Append-only rows; mastery, levels and indicators are
  recomputed by Python on every read. The client never sends a skill or a score for a skill; the
  activity decides it. Hints, revealed solutions and mentor guidance reduce credit; self-graded
  rows count half; first attempts only for coding accuracy.
- **Mastery requires transfer and retention**: two different applied problems and a correct recall
  ≥ 3 days after first learning; memorised syntax alone stays "practising".
- **Spaced repetition** (`srs.py`): stage intervals from preferences (default 1, 3, 7, 14, 30, 60),
  per-card ease 0.7–1.5 adapting to again / hard / good / easy.
- **AI accounting**: `ai_invocations` table ready (purpose, reason, provider, model, tokens, cost,
  duration, outcome) for P2; `ai_enabled` preference defaults off.
- **Orb truthfulness**: its state is derived from the activity log only (running request →
  processing; result shown briefly; else idle). Clicking shows the real entries.

## Component inventory (new)

| Component | Where | Shared |
|---|---|---|
| `ThinkingOrb.vue` | `components/ui/` | yes, on /uikit |
| `ZoomStage.vue` | `components/ui/` | yes, on /uikit |
| `viz/` (`types`, `player`, `eventLoop`, `arrayMethods`, `flexbox`, `PlayerBar`, `CodePane`, `views/*`), `PlaygroundPanel` | `features/learning/` | — |
| `MentorPanel`, `mentor.ts`, `speech.ts` | `features/learning/` | — |
| `gauge/` (`Gauge`, `LinearGauge`, `GaugeTrack`, `GaugeArc`, `GaugeTicks`, `GaugeText`, `GaugeValue`) | `components/ui/gauge/` | yes, on /uikit |
| `LearningView`, `LearningToolbar` | `features/learning/` | — |
| `DashboardPanel`, `HistoryPanel` | `features/learning/panels/` | — |
| `LearningGauge` | `features/learning/` | — |
| `LearnActivityDialog`, `LearnSettingsDialog`, `LearnDeleteAllDialog` | `features/learning/dialogs/` | — |
| `activity.ts`, `api.ts`, `store.ts`, `types.ts`, `engine.ts` | `features/learning/` | — |

## API endpoints

Contract: `docs/learning-api.md`. `/api/v1/learning`: `GET progress`, `GET concepts`,
`GET concepts/{concept}`, `POST evidence`, `GET evidence`, `GET|PUT preferences`,
`GET|POST cards`, `PATCH|DELETE cards/{id}`, `POST cards/{id}/review`, `GET export`,
`DELETE data`. Courses: `GET catalog`, `GET|POST courses…`, `GET courses/jobs/{id}`, `GET|POST|PUT|DELETE paths` (see the contract).

## Language support matrix

Nothing is marked supported until its curriculum pack, runtime and assessments exist and pass
tests.

| Language / technology | Curriculum pack | Runtime | Status |
|---|---|---|---|
| JavaScript, TypeScript | ready courses + on request | sandbox frame (`courses/runner.ts`; TypeScript types stripped) | **Runs and grades** |
| React, Vue, Node.js | ready courses (plain-JS exercises) + on request | sandbox frame | **Runs and grades** plain-JS exercises; JSX / templates are concept and fill-in exercises |
| HTML, CSS | on request | none | Worked examples, checked questions |
| Python, Go, SQL | ready courses (executed at build) + on request | none in the browser | Answers checked by comparison; written code is a verified worked example |
| Node.js, SQL, Rust, Java, C, C++, C#, Go | — | none in Aureon yet | Not supported |
| Git, Linux, Docker, Jenkins, Networking, System design, Electronics/Arduino, AI engineering | — | simulation only (planned) | Not supported |

## Curriculum coverage

None shipped yet. Planned format (P3/P5): versioned JSON packs under `public/learning/packs/`
(`index.json` + one file per language), loaded at runtime so a language is added without
rebuilding the module; concept ids `pack.category.topic.concept[.element]` (already enforced by
the API); each concept with explanation, syntax, demo, mistakes, exercises, debugging, memory
techniques, assessment, official references and prerequisites; a pack validator in CI.

## Tests (Phase 3)

| Suite | Result |
|---|---|
| `viz.test.ts`: event loop vs Node (4 programs + 9 delay pairs), textbook orders, trace snapshots and code lines; array methods vs `Array.prototype` (8 methods × callbacks × 5 inputs × 2 initial values), early stops; flexbox CSS lines; player (play, speed, end, line jump, back, rebuild) | 21 passed |
| Frontend vitest (all) | 508 passed |
| Browser e2e `playground.cjs`, desktop dark + iPhone 16 light | 40 / 40 passed |

Playground browser checks: three simulations; the event loop starts at the script, highlights the
running line, ends with A D C B; clicking a code line jumps; a part explains itself; Space plays
and pauses; changing delays changes the printed order; zoom scales the stage; "Ask the mentor"
carries the lesson and selected part; returning keeps the simulation; filter gives [2, 4, 8];
some stops early and marks the skipped cells; justify-content: center measurably centres the
real items; the changed CSS line is highlighted; column stacks; flex-grow takes the free space;
no horizontal scroll; no page errors.

## Tests (Phase 2)

| Suite | Result |
|---|---|
| Aureon `tests/test_learning_unit.py` (+5 mentor prompt tests) | 20 passed |
| Aureon `tests/test_learning_ai_db.py` (gates incl. no model call while gated, streaming, measured context in the prompt, accounting, budget, status, isolation, export) | 3 passed |
| Aureon learning DB suite | 6 passed |
| Aureon ruff + format; mypy | clean; no errors in new files |
| Aureon plugin-closure tests | same 7 failures as untouched main (environment); no changed module is in any closure |
| Frontend vitest | 487 passed (+7: speech sentences, speakable text, voices per language, interrupt, markers, segments, messages) |
| vue-tsc / vite build | clean / OK; main 188.24 KB gz; Mentor chunk 8.0 KB gz (lazy) |
| Browser e2e `mentor.cjs`, desktop dark + iPhone 16 light, **real local Aureon** with a scripted stand-in for the Anthropic API (no key, no cost) and Chromium's fake microphone; device voice is a recording stub (headless Chromium has none) | 43 / 43 passed |
| Phase 1 browser e2e (regression) | 58 / 58 passed |

Mentor browser checks: AI off → reason + Settings, Ask disabled; turning it on unblocks; streamed
answer with readable markers and code; model and tokens from Aureon; orb processing → explaining →
speaking → completed; spoken sentence by sentence without code or markers; Aureon's prompt carried
the workspace and the measured level; a line pill selects the line; activity panel with provider,
model, tokens and reason; Stop interrupts text and speech and Aureon records `cancelled`; practice
sends a level-2 hint request; exam disables the composer; push-to-talk → listening →
understanding → transcribed by Aureon → answered, recorded "by voice"; Conversation mode opens and
closes the mic with a visible state; Telugu without a Telugu voice is stated; no page errors; no
horizontal scroll.

Not verified here: a real Claude model (no key in this environment; the gateway, accounting and
streaming are real), real device voices (headless), Whisper itself (the stand-in server answers
the transcribe route; Aureon's transcription service is unchanged), silence detection with a
real voice (the fake microphone is a tone).

## Tests (Phase 0–1)

| Suite | Result |
|---|---|
| Aureon `tests/test_learning_unit.py` (credit, mastery rules, retention, indicators, SRS) | 15 passed |
| Aureon `tests/test_learning_db.py` (real Postgres: replay, before/after, validation, mastery, cards, preferences, export, delete, isolation) | 6 passed |
| Aureon migration 0051 up → down → up, `alembic check` (no drift for learning) | passed |
| Aureon ruff + format | clean; mypy: no errors in new files |
| Frontend vitest (all) | 480 passed (470 existing + 10 Learning) |
| vue-tsc | clean |
| vite build | OK; main bundle 188.19 KB gz (+0.35 KB); orb engine and Learning lazy; no React in any chunk |
| Browser e2e against a **real local Aureon** (`learning.cjs`): desktop dark, iPhone 16 light, 360 px | 58 / 58 passed |

Browser checks: 7 tabs fit at 360 px; Alt+7; 10 gauges with "No evidence yet" and no value when
empty; orb opens the activity panel with the real request (AI "not used"); after real evidence
every gauge equals Aureon's computed value; concept reaches "mastered"; history lists 6 answers
with skill and reason; intervals validation and save; AI switch saved on Aureon; older server
shows "needs the update"; no page errors; no horizontal scroll; reduced motion draws one still
frame and no animation frames; the orb animates on screen and stops (0 frames) when its tab is
hidden.

## Security considerations

- All learning rows scoped by user; 404 across accounts (tested).
- Server-side skill mapping; bounded inputs (`extra=forbid`, sizes, `detail` ≤ 2 KB, patterns).
- Client-reported outcomes are trusted for browser-checked work (`verified_by` records how);
  server-verified outcomes arrive with the sandbox runner (P4). Documented as a limitation.
- No learner code runs anywhere yet. P4 rule: never in the API process; Aureon sandbox only
  (no network, no host files, no Docker socket, unprivileged, limits, cleanup).
- AI off by default; preferences record consent time; no keys in the browser.
- Export and delete audited with counts only.

## Known limitations

- Only Dashboard and History are usable; the learning content that produces evidence arrives
  with P3–P5, so a fresh account sees empty gauges (by design, not placeholders).
- `weekly_improvement` needs ≥ 3 answers in each of the last two weeks.
- thinkingorbs.com and gauge-ui.dev could not be opened from this sandbox (blocked hosts); the
  integration follows the published npm package and GitHub sources.
- Production (spasta.online) is not reachable from the sandbox.

## Remaining work (next)

1. To turn the mentor on in production: `LEARNING_AI_ENABLED=true`, `LEARNING_AI_BUDGET_USD`
   (> 0), optionally `LEARNING_AI_MODEL`; the person turns on AI in Learning settings.
2. P3 Visualization engine (2D default, three.js only where it helps) with the JS event loop as
   the first simulation, code ↔ visual sync, step / speed / pause / reset.
3. P4 Workspace: CodeMirror 6 vs Monaco measurement, JS/TS worker runner, Python via the Aureon
   sandbox, tests, limits.
4. P5 First complete pack (JavaScript arrays: map, filter, reduce, find, some, every, flatMap…),
   Memory Lab UI on the existing API, skill tree.
5. P6–P8 as in the spec.

## Screens

Desktop (dark): `screens/desktop-01-empty.jpg`, `desktop-02-activity.jpg`,
`desktop-03-dashboard.jpg`, `desktop-04-history.jpg`, `desktop-05-settings.jpg`.
iPhone 16 (light): `screens/iphone-01-empty.jpg`, `iphone-02-activity.jpg`,
`iphone-03-dashboard.jpg`, `iphone-04-history.jpg`. 360 px: `screens/narrow-03-dashboard.jpg`.
Playground: `screens/playground-desktop-loop.jpg`, `playground-desktop-flex.jpg`, `playground-iphone-array.jpg`.
Mentor: `screens/mentor-desktop-off.jpg`, `mentor-desktop-answer.jpg`, `mentor-desktop-activity.jpg`,
`mentor-iphone-answer.jpg`, `mentor-iphone-voice.jpg` (answers from the scripted test model).
All values in the dashboard screens come from real evidence recorded through the real Aureon API.
