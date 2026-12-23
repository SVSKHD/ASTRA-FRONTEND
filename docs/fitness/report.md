# Fitness module: implementation report

Status on 2026-12-23. Frontend: ASTRA-FRONTEND `feature/astra-fitness-v2` (built on dev02 `aa9350c`).
Backend: Aureon `claude/fitness` (rebased on main `530e891`), draft PR. **Not merged into dev02 or
main, not deployed to spasta.online.** That waits for your approval.

## 1. What was built

A sixth main tab, **Fitness** (Alt+6), with six sections, all on real Aureon data:

| Section | What it does |
|---|---|
| Today | Today's planned workout or rest day, week strip with done days, workouts / volume / minutes this week, weekly bars (12 weeks), muscles trained (heat map + bars), recovery (muscles hit in the last 48 h), recent records, bodyweight trend. Empty states instead of numbers when nothing is logged. |
| Library | 897 exercises (free-exercise-db), search with typo fallback, filters (type, muscle, equipment, level, favorites), tappable front/back muscle map, custom exercises, favorites. Detail: muscles, instructions, alternatives and variations, your records and recent sets, add to a routine. |
| Plan | Routines (sets, rep range, weight, duration, rest, warm-up / failure sets, drop sets, supersets), push/pull/legs and upper/lower starters, weekly programs with rest days, schedule (linked into Calendar, Todo and Reminders). |
| Workout | Start from today's plan, a routine, a past workout ("Do again") or empty. Exercise blocks with plan, done sets, last time, next-set inputs; superset order; rest timer (deadline, ±15 s, skip); swap exercise; pause/resume; voice commands; records beaten; finish. Survives reloads and other devices; works offline (sets queue and sync). Screen stays on (setting). Asks "Still going?" after 4 h, never ends a workout by itself. |
| History | Workouts by month; edit name, times, notes and each set; delete; optional AI review. |
| Body | Bodyweight chart and log, measurements (waist, chest, arms…) with changes. |

Settings: units (kg/lb, cm/in), default rest, auto rest, keep screen on, Fitness AI consent and
per-workflow switches, every AI call made, export everything (JSON), delete all fitness data
(typed phrase).

Bubbles and voice: "start my workout", "show today's exercises", "log 12 reps", "record 20 kg",
"12 reps at 20 kg", "start a 60 second rest", "show my previous workout", "complete my workout",
including Telugu and Hindi number words. Parsing is deterministic (`voice.ts`); actions that change
data are proposals you confirm in Bubbles.

## 2. Feature parity with openGym

`docs/fitness/opengym-parity.md`, section 6: 158 openGym features, each with Astra's status read
from the code: **51 Done, 48 Partial, 44 Pending, 15 Not planned.** The summary under the table lists
the important Pending items. The main ones:

- an equipment profile;
- distance input;
- advanced set schemes (rest-pause, pyramid, EMOM);
- rest-end notifications;
- more starter templates and deload weeks;
- CSV and app imports;
- progress photos;
- plate math.

Not planned:
- exercise media (no licence);
- estimated 1RM (by design);
- social features;
- native or wearable features (evaluated only, see 7).

openGym is AGPL-3.0 with proprietary media. It was used as a functional reference only: no code,
UI, text or media copied, no iframe.

## 3. Database and API changes (Aureon)

- Migration `20261223_0041_fitness` creates schema `fitness`, 12 tables:
  - Tables: exercises, favorites, routines, programs, scheduled_workouts, sessions, session_sets, active_state, body_metrics, ai_preferences, ai_invocations, tombstones.
  - Every row carries `user_id` (cascade on account delete).
  - Sets and active state reference `sessions(id, user_id)`, so no row can point at another account's workout, even in SQL.
  - There can be one unfinished workout per account.
  - Downgrade refuses while any fitness row exists.
- 35 routes under `/api/v1/fitness`. Contract: `docs/fitness-api.md` (app) and `docs/49-fitness.md` (Aureon, with the 11 small deviations).
  - Cookie session plus CSRF on writes.
  - Every route answers 404 for another account, admins included (tested).
- Settings:
  - `FITNESS_AI_ENABLED` defaults to off.
  - Other new settings: `FITNESS_AI_MODEL`, `FITNESS_AI_REQUESTS_PER_MINUTE`, `FITNESS_ACTIVE_STATE_MAX_BYTES`, `FITNESS_CHANGES_MAX_ROWS`, `FITNESS_EXPORT_PER_HOUR`.
  - The `fitness` budget in `AI_AGENT_BUDGETS_USD` starts at 0. With a 0 budget no AI call goes out.
- Export (rate-limited, audited) and delete-all (own data only, audited).

App changes outside `features/fitness/`:
- `stores/ui.ts`: the tab and 10 dialogs;
- `AppShell`, `DialogHost`, `TabBar` (narrower tabs so six fit at 320 px);
- `header.ts`;
- `stores/settings.ts`: units, rest, auto rest, screen on;
- `bubbles/store.ts`: fitness commands;
- /uikit: MuscleMap, FitChart;
- CLAUDE.md, ARCHITECTURE.md.

## 4. Catalogue and media licensing

`docs/fitness/licensing.md`. In short:
- Exercise data: free-exercise-db at commit `a304abf2`, Unlicense (public domain). It ships in both the app and Aureon, with provenance in `data/LICENSE.md`.
- Exercise photos from that project are **not** shipped: their licence is unclear.
- The muscle map is Spasta's own SVG.
- No openGym or Gym visual media.
- 3D anatomy models were evaluated in writing only.

## 5. AI: attribution, gates and tokens

- The Fitness Agent is optional and runs through Aureon's Claude gateway. The browser never talks to an AI provider.
- Six workflows: program builder, workout review, weekly review, substitution, progression, voice interpretation.
- Before any model call, Aureon checks in order:
  1. `FITNESS_AI_ENABLED`;
  2. the agent is not paused;
  3. the person's consent to send fitness data;
  4. that workflow's switch;
  5. the per-minute rate;
  6. a budget above 0.
- AI output is checked against the numbers it was given. A reply that cites figures not in the data is rejected and recorded.
- Suggestions never change a routine or schedule; the workflows write only their own call log.
- Every call is listed in Settings with:
  - its purpose;
  - the model;
  - input and output tokens;
  - its cost;
  - the outcome.
- No medical, diet or rehab advice: this is in the prompts and checked by tests.
- Tokens used by the Fitness AI so far: **none**.
  - It is off by default, and nothing was sent to a provider during this work.
  - The backend AI tests use a stubbed gateway.
- The app UI calls only the workout review. The other five workflows are API-only for now (Partial in the parity table).
- This module was written by Claude Code (commit trailers name it). Token use of this session's background agents:
  - backend agent: about 392k tokens;
  - parity-status agent: about 181k tokens;
  - earlier audit agents: not recorded.

## 6. Tests and benchmarks

| Check | Result |
|---|---|
| App type check (vue-tsc) | clean |
| App unit tests (vitest) | 282 passed, 49 files: 36 fitness (engine, voice, catalogue) plus Bubbles and tabs |
| Fitness browser test (desktop dark + iPhone 16 light), against a stand-in Aureon that implements the contract | 78 / 78 |
| App regression browser suites (uikit, tabs, select, swipe, grip, motion, checklist, deletes, notes select, link field, key edit, writing, WYSIWYG, autocorrect, branch delete) | all pass |
| Contract check: every path and field the app uses vs Aureon's real OpenAPI | all match |
| Aureon lint (ruff) and typecheck (mypy, 305 files) | clean |
| Aureon fitness tests (unit, DB, AI) | 66 passed |
| Aureon full suite after rebasing on main | see the PR |

The browser test covers:
- the library, detail and favorites;
- a routine with a superset and a drop set;
- scheduling into Calendar, Todo and Reminders;
- a workout:
  - logging sets, with no rest inside a superset;
  - the drop weight at 80%;
  - swap, pause, rest and reload recovery;
  - a two-device conflict merge;
  - finish;
- history edit and delete, "Do again";
- bodyweight, export and delete-all;
- typo search, screen wake lock, no page errors.

Bugs it caught were fixed. Among them:
- the Schedule dialog wouldn't save with its default settings;
- a first set was shown as a record;
- the drop weight was wrong;
- sets were numbered wrong;
- the rest timer covered the next-set form on phones;
- no "last time" for added exercises;
- a conflict with Aureon's real `detail.server` would never resolve.

Performance:
- Opening Fitness: 0.18 s on desktop, about 1.0 s on a phone with a 4× slower CPU.
- Search over 897 exercises: under 60 ms on desktop, under 340 ms on the slow phone.
- Layout shift: 0.0005 on desktop, 0.008 on the phone.
- While idle, Fitness makes no requests and runs no animations (the timer ticks only on the Workout screen while visible).
- Main bundle: +2.6 KB gzipped.
- Everything else loads when Fitness opens:
  - Workout screen: 6.4 KB;
  - exercise index: 18.5 KB;
  - instructions: 145 KB, the first time one is opened.

Not tested:
- the real Aureon server end to end (this session cannot reach it);
- real iOS Safari and Android hardware;
- speech recognition with a real microphone;
- a real Claude call from the Fitness Agent.

## 7. Evaluated, not built

- **Apple Health / Health Connect / wearables:** need a native app or a companion. A web app can't read HealthKit, and Health Connect is Android-only through native APIs. Possible later through a small native companion that posts to `/body` and sessions.
- **openGym MCP:** Aureon has no MCP client yet; the same reads and guarded writes exist as REST.
- **3D models:** large assets and licences; the 2D map covers the need for now.

## 8. Deploy and rollback

Order matters: the backend first, then the app.

1. **Aureon.** Approve and merge the draft PR into `main`. The server's deploy poller picks it up and runs migration 0041.
   - Leave `FITNESS_AI_ENABLED` off until you want the AI.
   - To use the AI: set a `fitness` budget in `AI_AGENT_BUDGETS_USD`, then turn on `FITNESS_AI_ENABLED`.
   - Check: `GET /api/v1/fitness/catalogue/meta` answers 200 when signed in.
2. **App.** Merge `feature/astra-fitness-v2` into `dev02`. The poller deploys it to spasta.online.
   - If the app goes out first, Fitness says the server needs an update. It never shows fake data.

Rollback:

- **App:** revert the merge commit on `dev02`. The tab disappears; data stays in Aureon.
- **Aureon:**
  - To stop all AI use, turn `FITNESS_AI_ENABLED` off; nothing else changes.
  - Full rollback: revert the PR. The migration downgrade refuses while any fitness rows exist, by design, so data can't be lost by accident.
  - To remove the data too: each person can use "Delete all fitness data"; otherwise export first, then drop the rows, then downgrade.
