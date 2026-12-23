# openGym functional audit (read-only, for an original Astra re-implementation)

Source audited: `/home/claude/ref/openGym`, shallow clone of https://github.com/DuarteSantos8/openGym,
HEAD `1160bc003c7f568482331a089dcba18e6a472036` (2026-12-13), app version 1.4.7 (`frontend/package.json`).

> **Licence warning up front.** openGym code is **AGPL-3.0-or-later** (`LICENSE`, `NOTICE.md`).
> Exercise media is **proprietary (Gym visual)** and explicitly forbidden for reuse or for feeding to AI
> (`NOTICE.md`, `catalogue/media/NOTICE.md`). Most catalogue text (4,310 of 5,632 entries) is **AGPL**.
> Nothing below should be copied. This document only describes behaviour so Astra can implement its own.
> No code, text, or media was copied out of the repository while writing it.

---

## 1. Architecture

### 1.1 Repository layout

| Path | What it is | Stack |
|---|---|---|
| `frontend/` | The main app (web/PWA + Capacitor shells). `src/views` (one file per screen), `src/components`, `src/store` (Zustand), `src/lib` (pure domain logic with tests beside each file), `src/sheets.jsx` (bottom sheets), `src/locales` (27 languages) | React 19, react-router-dom, Zustand, Vite, Vitest; TypeScript being adopted file by file (`docs/dev/TYPESCRIPT.md`, `src/types/model.ts`). Deps: `frontend/package.json` (react, zustand, leaflet, lean-qr, jsqr, Capacitor plugins) |
| `frontend/android/`, `frontend/ios/` | Capacitor native shells; iOS also has Apple Watch app (`ios/App/Watch`, `WatchCore`), widgets (`OpenGymWidgets`, `WatchWidgets`), Live Activity, animation-pack downloader; `android/wear` is a Wear OS app (Kotlin/Compose) | Swift, Java/Kotlin |
| `frontend/garmin/` | Garmin Connect IQ watch app (`docs/GARMIN.md`) | Monkey C |
| `api/` | Backend: `server.js` on plain `node:http`, routes dispatched from a `routes['METHOD /path']` table; `openapi.yaml` documents every route; sub-modules `coach/` (AI coach), `integrations/` (webhooks, Strava OAuth, calendar), `library/` (community sharing), `trainers/` (trainer/gym roles), `oidc/` (SSO) | Node 22, only 3 deps: `@simplewebauthn/server`, `undici`, `web-push` (`api/package.json`) |
| `web/` | Multi-stage Dockerfile: builds frontend, copies `catalogue/media` to `/exercise-media/`, serves with nginx; `nginx.conf.template` proxies `/api` | nginx |
| `catalogue/` | Exercise database: `exercises/<id>.json`, `i18n/<lang>.json`, `media/still/*.webp`, `media/clip/*.mp4`, generated `browse/*.md` | JSON |
| `routines/` | Routine library files (`starter/`, `opengym/`, `community/`) feeding the website and the Coach | JSON |
| `mcp/` | Optional MCP server: stdio (`src/index.js`) and Streamable HTTP (`src/http.js`, opt-in container behind `/mcp`) | `@modelcontextprotocol/sdk`, `zod` |
| `watch-zepp/` | Zepp OS (Amazfit) watch app + Side Service | Zepp OS JS |
| `cloudflare/` | Cloudflare Worker that serves a static copy of the marketing site when the homelab is down (`worker.js`, `wrangler.jsonc`). Not part of the app | Workers |
| `helm/`, `kubernetes/`, `contrib/nix/` | Alternative deployments (Helm chart, raw manifests, Nix flake) | |
| `website/` | opengym.ch marketing site (static) | HTML/CSS |
| `scripts/` | Catalogue build/validate (`scripts/catalogue/validate.mjs`, `build.mjs`, `check-media.mjs`), CI, store, brand | Node |
| `docs/` | User and dev docs (`docs/README.md` index; `docs/dev/` design notes) | |

### 1.2 Data model (storage)

- **No database.** State is JSON on disk under `DATA_DIR` (`CLAUDE.md` "API"): `db.json` (users, passkey credentials,
  push subscriptions, invites), `state-<uid>.json` per user (the entire profile document), written temp-then-rename
  (`api/durable.js`). Uploaded photos/videos in `DATA_DIR/uploads` (`api/media.js`). `ROADMAP.md` lists "Later: database storage".
- **One document per profile**, with a server revision. Client holds the same document in a Zustand store persisted to
  `localStorage` key `gym_state_v1` (`frontend/src/store/useStore.js`), debounce-pushed via `PUT /api/data`.
- **Sync**: optimistic concurrency. Device PUTs with last revision; on conflict server returns `409` + current doc; client
  merges field by field using per-field timestamps and tombstones (`frontend/src/lib/sync-merge.ts`, mirrored in `api/sync-stamps.js`).
- **Key entities** (`frontend/src/types/model.ts`):

| Entity | Key fields |
|---|---|
| `State` (profile doc) | `unit` kg/lb, `weekStart`, `workouts[]`, `routines[]`, `week` (weekday -> routine ids), `dayPlan` (date -> routine id / 'rest'), `dayPlanIds`, `active` (running session), `queue` (coach week), `rotation`, `oneRmFormula`, `progDefault`, `restSec`, `barWeights`, `plates`, `dumbbells`, `stackWeights`, `loadKind`, `exMerged`, `exWeights` (next working weight), `bodyweight[]`, `exNotes`, `effort` (rir/rpe/none), `favEx`, `customEx`, `exMedia`, `programmes`/`programme`, `deloadCycle`, `ladders`, `keyLifts`, `measurement*`, `dayNotes`, `dayForm`, `activities`, `equipProfiles`, `activeEquipId`, modules switches |
| `Workout` | `id`, `d` (ISO day), `start`, `end`, `name`, `bw`, `routineIds[]`, `note`, `tz`, `entries[]`, `vol`, `prs[]` (exercise ids with weight PR), `excludeFromProgression`, `pausedAt`/`pausedMs`/`pauses` (when active), `backfill`, `editingWorkoutId` |
| `Entry` | `id` (exercise id), `sets[]`, `note`, `notePin`, `target` (plan snapshot), `planned`, `rid`, `noProg`, `sg` (superset group id), `sgName`, `sgRest`, `sgGap`, `sgCircuit` |
| `SetRow` | `w`, `r`, `sec`, `m` (metres), `km`, `min`, `speed`, `incline`, `done`, `phase` (work/warmup), `type` (straight/dropset/restpause), `drops[]` `{w,r}`, `clusters[]` `{r,restSec}`, `rir`, `rpe`, `failure`, `sides {L,R}` (unilateral), `max` (AMRAP in pyramid), `tempo`, `at` (tick time), `hr {avg,max}`, `media` (form video), `edited`, `weightOrigin` |
| `Routine` | `id`, `name`, `emoji`, `ex[]` (slots), `folder`, `prog` (progression policy), `note` |
| `RoutineSlot` | `id`, `sets`, `reps`, `repsMin`, `setsMax`, `sec`, `m`, `note`, plus rest, warm-ups, backups, policy, increments, pyramid, back-off, tempo, superset metadata |
| Body weight | `{ d, w, t, src? }` per day with multiple readings inside (`frontend/src/lib/weigh-ins.js`) |
| Measurements | one check-in per day; built-in keys neck, shoulders, chest, waist, hips, abdomen, upper arm L/R, forearm L/R, wrist L/R, thigh L/R, calf L/R, ankle L/R, bodyFat %, bpSys/bpDia mmHg, pulse bpm; plus custom fields with unit (`frontend/src/lib/measurements.js`) |
| Programme | `{ id, name, weeks[] {deload, rpe, t: {exId: {pct,rpe}}}, days | sequence }`, running `Run { startedOn, pausedOn, cycle }` (`frontend/src/lib/programmes.js`) |
| Server-side | users, passkeys, sessions, scoped tokens (`api/tokens.js`), push subscriptions, invites, audit log, integrations (sealed), community shared items (`api/library/`), trainer/gym orgs (`api/trainers/org-store.js`), coach jobs |

### 1.3 API surface (from `api/openapi.yaml`, ~150 operations)

Grouped; all under `/api`.

| Group | Endpoints (method path: purpose) |
|---|---|
| Health/config | `GET /health`; `GET /config` (instance flags); `GET /me` |
| Passkey auth | `POST /register/options`, `/register/verify`, `/login/options`, `/login/verify` (WebAuthn ceremonies); `POST /logout`, `/logout/all` |
| Password auth (opt-in) | `POST /login/password`, `/register/password`, `/login/password-reset`; `GET/POST/DELETE /account/password`; `POST/DELETE /account/email` |
| OIDC SSO | `GET /oidc/start`, `/oidc/callback`; `POST /oidc/app/redeem`, `/oidc/link`, `/oidc/unlink` |
| Account | `POST /account/delete` (delete self + all data); `GET/DELETE /account/passkeys`, `POST /account/passkeys/options|verify|rename`; `POST /account/device-link`, `/device-link/options|verify` |
| Device pairing | `POST /pair/create`, `/pair/redeem` (phone bearer token via code/QR) |
| **Data sync** | `GET /data` (pull profile doc), `PUT /data` (push with revision, 409 on conflict), `GET /data/rev` |
| Scoped tokens | `GET/POST /tokens`, `POST /tokens/revoke`; `GET /token/me`, `GET/PUT /token/data`, `GET /token/data/rev` (token-scoped read/write) |
| Calendar | `GET/POST /calendar`, `POST /calendar/revoke`, `GET /calendar/{token}.ics` (ICS feed) |
| Media | `GET/PUT /media/{hash}` (user photos/videos, content-addressed), `POST /media/missing`, `POST /media/sweep` |
| Push | `GET /push/public-key`, `POST /push/subscribe|unsubscribe|test`, `GET /push/status`, `POST /push/rest-timer`, `/push/rest-timer/cancel` (server-side rest-over notification) |
| Nudge/activity | `GET /nudge-check`; `POST /activity` (live-workout presence heartbeat) |
| Watch relay (Zepp) | `POST /watch/pair|redeem|unlink|ack|box`, `GET /watch/links|events|box`, `PUT /watch/snapshot` |
| Integrations | `GET /integrations`, `POST /integrations/connect|update|disconnect|test|retry`, `GET /integrations/oauth/start|callback` (Strava), `GET /integrations/log` |
| Community library | `GET/POST /shared`, `GET/PATCH/DELETE /shared/{id}`, `POST /shared/{id}/import|report`, `GET /shared/media/{hash}`; admin moderation `GET /admin/shared`, `POST /admin/shared/{id}`, `POST /admin/users/{uid}/sharing` |
| AI Coach | `GET /coach/disclosure|status|cohort|account`; `POST /coach/plan|review|ask|adapt|debrief|pending/resolve|cohort/share|forget` |
| MCP OAuth (remote connector) | `.well-known` metadata (RFC 8414 / 9728), `POST /oauth/register` (RFC 7591), `GET /oauth/authorize|request`, `POST /oauth/approve|deny|token|revoke` |
| Trainers / gyms | member side `GET /sharing`, `POST /sharing/code|connect|decline|update|disconnect|leave|undo`, `GET /sharing/log|export|inbox|preview`, `POST /sharing/inbox/answer|seen`; trainer side `GET /trainer`, `/trainer/members|member|member/photo`, `POST /trainer/codes|codes/revoke|requests/answer|disconnect|ops|assign|comment|leave-gym`; gym lead `GET /gym`, `POST /gym/code|staff` |
| Admin | users list/detail/disable/delete/role/owner/recovery/password-reset/trainer, invites, audit log, OIDC status, Coach config/test/connect/discover/models, gyms CRUD |

### 1.4 Auth model

- Primary: **WebAuthn passkeys** (`@simplewebauthn/server`, `api/passkeys-store.js`), bound to `RP_ID`, HTTPS required.
- Optional **password login** (`PASSWORD_LOGIN`), optional **OIDC** SSO (`api/oidc/`), **guest mode** (`ALLOW_GUEST`, local-only data).
- Session: **HMAC-signed cookie** (`DATA_DIR/secret`), `SESSION_DAYS` (90); phones get the same session as a **bearer token** via pairing code/QR.
- **Scoped API tokens** `ogt_...` (`api/tokens.js`, `docs/API_TOKENS.md`): per-category `off|view|apply` scopes; only valid on `/api/token/*`, never a session. Calendar feed uses a dedicated token kind. MCP remote uses OAuth-issued scoped tokens.
- Per-user isolation: each user's state in its own file `state-<uid>.json`; admin via `ADMIN_UIDS`/`FIRST_USER_ADMIN`; `INVITE_ONLY`; audit log (`AUDIT_*`); rate limiting (`api/rate-limit.js`); SSRF guard for webhooks (`api/net-guard.js`).

---

## 2. Exercise catalogue

### 2.1 Origin and size

- Files: `catalogue/exercises/<id>.json`, **6,554 files** = **5,632 exercises with text** + **922 `variantOf` entries** (female-figure drawings of another exercise, no text of their own). Frontend copy is generated into `frontend/src/lib/exercises-data.js`, `instr/`, `exercise-names/`, `exercise-desc/` by `scripts/catalogue/build.mjs`.
- `textSource`: `exercisedb` = **1,322** (text from ExerciseDB v1 by AscendAPI via `hasaneyldrm/exercises-dataset`, **MIT**); `opengym` = **4,310** (written for openGym, **AGPL**). (`NOTICE.md` "Exercise text"; README there says 1,324.)
- Translations: `catalogue/i18n/<lang>.json` for 25 languages (AGPL; pt-BR noted as LLM-assisted translation).
- Validation vocabulary: `scripts/catalogue/validate.mjs`.

### 2.2 Fields per exercise

`id` (4-5 digit, permanent), `name` (lowercase, equipment first), `bodyPart`, `equipment`, `machineKind` (required for machine equipment),
`target` (one primary), `secondaryMuscles[]`, `category`, `description` (1-2 sentences), `instructions[]` (4-7 steps),
optional `hold` (timed-only, 571), `side` (unilateral, 6), `assisted` (1), `track: "distance"` (31), `needs` (`bench` 101, `pull-up bar` 9),
`muscleMap` {primaries, secondaries, weights 0..1} (269 overrides), `femaleVariant` (935) / `maleVariant` (13) / `variantOf` (922), `textSource`.

**No difficulty field per exercise.** Difficulty (`level` beginner/intermediate/advanced) exists only on routine files. Strength *levels* are computed per user (`frontend/src/lib/strength-level.js`). Progressions between variations exist via "ladders" (`frontend/src/lib/ladders.js`).

### 2.3 Taxonomies (counts across the 5,632 text entries)

- **Categories (12)**: strength 2,895; calisthenics 1,011; stretching 466; mobility 372; plyometrics 240; isometric 183; cardio 146; yoga 109; olympic 74; pilates 62; rehab 38; combat 36.
- **Body parts (11)**: upper legs 1,605; waist 863; back 720; shoulders 618; upper arms 561; chest 477; full body 251; lower legs 239; lower arms 139; cardio 93; neck 66.
- **Targets (25)**: glutes, abs, quads, pectorals, front delts, upper back, biceps, triceps, lats, obliques, hamstrings, calves, cardiovascular system, rear delts, spine, forearms, side delts, abductors, levator scapulae, adductors, traps, shins, hip flexors, serratus anterior (+ `delts` allowed).
- **Secondary muscles (~41 free-text terms)**: core, front delts, glutes, hamstrings, triceps, hip flexors, quadriceps, forearms, lower back, calves, upper back, biceps, obliques, rhomboids, trapezius, rear delts, lats, upper chest, adductors, chest, grip muscles, ankles, lower abs, rotator cuff, side delts, brachialis, abdominals, feet, soleus, wrist flexors, groin, inner thighs, sternocleidomastoid, wrist extensors, shins, traps, hands, ...
- **Body-map muscle slugs (21 drawable + generic `deltoids`)** (`frontend/src/lib/muscles.ts` `MUSCLES`): trapezius, front-delts, side-delts, rear-delts, chest, lats, upper-back, serratus, biceps, triceps, forearm, abs, obliques, lower-back, gluteal, quadriceps, hamstring, adductors, hip-flexors, calves, tibialis. Free-text names collapse onto these via an alias table; inert parts (head, neck, hands, feet, knees, ankles) are never shaded.
- **Equipment (35)**: body weight 2,246; dumbbell 757; cable 446; barbell 389; leverage machine 279; band 261; kettlebell 187; resistance band 149; weighted 148; suspension trainer 133; smith machine 94; stability ball 71; ez barbell 50; medicine ball 50; roller 49; sled machine 48; massage ball 46; weight plate 45; rope 44; assisted 43; landmine 33; bosu ball 12; sandbag 12; trap bar 10; olympic barbell 8; elliptical 5; stationary bike 5; wheel roller 4; macebell 2; tire 2; stepmill 1; skierg 1; hammer 1; upper body ergometer 1; clubbell (allowed, 0).
- **Machine kinds (28)**: leg-press, hack-squat, squat-machine, belt-squat, leg-extension, leg-curl, calf-raise, hip-thrust, hip-abduction, glute-machine, chest-press, pec-deck, shoulder-press, lateral-raise, triceps-machine, lat-pulldown, seated-row, t-bar-row, biceps-curl, back-extension, smith, assisted-pullup, ab-machine, push-sled, cardio, pilates, other, none.

### 2.4 Media

| Asset | Location | Count / format | Licence | Status for Astra |
|---|---|---|---|---|
| Exercise stills | `catalogue/media/still/<id>.webp` | 6,554, 180 px max | **Proprietary, Gym visual** (c) Aliaksandr Makatserchyk, licensed to openGym only (`NOTICE.md`, `catalogue/media/NOTICE.md`) | **RESTRICTED. Do not copy, hotlink, extract, or feed to AI.** Larger sizes exist only in store builds / asset packs |
| Exercise animations | `catalogue/media/clip/<id>.mp4` | 6,554, 180 px max | Same, proprietary Gym visual | **RESTRICTED** |
| Body-map geometry | `frontend/src/lib/body-paths.js` (`body-geometry.js`) | 4 views (male/female x front/back) SVG paths | Derived from **MuscleMap** by Melih Colpan, **MIT** (`NOTICE.md` "Body diagram geometry") | Permissive; if wanted, take from the upstream MuscleMap repo directly with its MIT notice, not from openGym's derived AGPL file |
| User custom media | Server `DATA_DIR/uploads`, client IndexedDB/FS | photo (re-encoded, 1600 px edge, 2 MB), GIF, video (<=100 MB, shrunk on device, loops if <=15 s), EXIF/location stripped (`frontend/src/lib/media-limits.js`, `media-ingest.js`) | User-owned | Feature idea only |
| YouTube links | `frontend/src/lib/youtube.js` | Only a video id embedded | n/a | Feature idea only |
| README/brand art | `assets/*.png|svg`, `assets/screenshots/*`, `website/brand` | | openGym project (AGPL repo, brand) | Do not reuse |
| Routine texts | `routines/**.json` | 8 starter + 13 opengym | **CC-BY-4.0** per file (`license` field) | Text reusable only with attribution; better to write our own |

Restricted items flagged: **all of `catalogue/media/`**, the 4,310 AGPL catalogue texts and all i18n translations, plus the Garmin Connect IQ SDK (closed, not in repo).
Recommendation consistent with the brief: use `yuhonas/free-exercise-db` (separately licence-check its text and images) for Astra's catalogue.

---

## 3. Workout engine

### 3.1 Planning model

- **Routines** = named exercise lists with per-slot targets (`Routine`, `RoutineSlot`), optional emoji, folder, note; editor `views/RoutineEdit.jsx` (drag reorder, swipe, print to PDF, progression per routine/exercise).
- **Weekly plan**: `S.week` maps weekday to routine ids; several routines on one day = combined session (`lib/session-routines.js`, `docs/dev/COMBINE_ROUTINES.md`). Week starts Monday or Sunday.
- **Day overrides**: `S.dayPlan` / `dayPlanIds` move a session to another day or mark rest without touching the weekly plan (`lib/day-pick.ts`).
- **Rotation**: A, B, C, rest, ... loop, next session = next undone (`lib/rotation.js`, `lib/queue.ts`).
- **Programmes**: 1-16 week blocks with per-week %1RM / RPE targets and deload weeks (`lib/programmes.js`, `views/Programmes.jsx`).
- **Deload cycles** without a programme (`lib/deload-cycle.js`).
- **Starter plans** built in (`api/coach/core/starter-plans.js`, metadata in `routines/starter/`): `ppl` (Push/Pull/Legs Mon/Wed/Fri), `upper-lower` (4 days), `full-body`, `5x5`, `home-bw`, `dumbbells`, `bands`, `hotel`.
- **Routine library** (`routines/opengym/`): bar-and-floor (upper-lower, 2 sessions), body-part-split (bro split, 5), circuit-25 (1), desk-reset (1), dumbbell-sweat (1), ganzkoerper-zuhause (de, 2), glutes-first (upper-lower, 4), linear-strength (2), one-kettlebell (2), ppl-six-days (6), pullup-bar-basics (2), ten-sets-of-ten (3), twice-a-week (2). `routines/community/` is empty. File schema: title, author, license, goal, level, split, duration, tags, sessions[{name, exercises[{id, sets, reps, repsMin, sec, rest, note}]}], schedule [[weekday, sessionIdx]] (`routines/README.md`).
- **Plan sharing**: small plan file (routines + schedule + used custom exercises), import merges (`lib/plan-share.js`); print to PDF; community library server-side.

### 3.2 Session flow

- **Start**: today's planned routine pre-built by `lib/session-start.js` from routine + history + progression policy; weights pre-filled from last time (`lastFrom` 'any' or same routine). Freestyle sessions and "Repeat this workout" (`lib/session-repeat.js`). "Log a past workout" uses the same screen with `backfill` (`lib/backfill.js`).
- **Running state** lives in `S.active` (persisted to localStorage + server sync + native file on phones), so an **unfinished session survives reload, tab close, device switch** (`store/useStore.js` carries `active` across merges). **Forgotten workouts**: "Still training?" after N quiet minutes, geofence "left the gym", auto-finish after grace, never auto-discard (`lib/forgotten-workout.js`).
- **Set logging**: per set `w`, `r`, `sec`, `m`/`km`, cardio `min`+`speed`+`incline`; modes reps/time/cardio/distance (`lib/workout-model.ts`). Bodyweight-aware load (`lib/bw-load.js`), assisted machines (less = harder), per-side reps (`sides`), RIR or RPE column (`lib/effort.ts`), failure flag, set notes, tempo (`lib/tempo.js`), rep-hold seconds, form video per set (`lib/set-videos.js`), heart rate per set from watch/health store.
- **Set types** (`docs/dev/SET_TYPES.md`): warm-up vs work phase; straight, **drop set** (`drops[]` with weight-drop %), **rest-pause / cluster** (`clusters[]`), **pyramid** sets with per-set reps/rest/weight and Max (AMRAP) sets (`lib/pyramid.js`), **back-off sets** (`lib/backoff.js`), sets to failure (last/all/specific).
- **Warm-ups**: automatic ramp by load, per-slot own warm-ups, rounded to the gym's plates (`lib/warmup-ramp.js`, `warmup-snap.js`).
- **Supersets**: adjacent entries share `sg`; name, rest after round (`sgRest`), optional gap between members (`sgGap`) (`lib/superset-meta.js`, `lib/supersetFlow.js` for uneven rounds). **Circuits / AMRAP / EMOM / intervals** on the clock (`lib/circuit.js`, `components/CircuitPlayer.jsx`).
- **Rest timer**: global default `S.restSec`, per-exercise rest, per-set rest, rest between warm-ups / sides / exercises, wheel up to 15 min or none; auto-start after a tick; +/-15 s and skip; alerts by sound, vibration, screen flash, spoken cues, native notification, Web Push from server when tab suspended (`store/useUI.js`, `lib/rest-alert.js`, `lib/rest-next.js`, `lib/spoken-cues.js`, `POST /api/push/rest-timer`).
- **Pause/resume**: `S.active.pausedAt`, resuming shifts `start` by the paused span, `pausedMs` and `pauses[]` recorded; rest/holds pause too (`lib/workout-pause.js`).
- **Plate math** per gym (barbell, EZ, trap bar, Smith) from owned plates; dumbbell inventories, machine weight stacks (`lib/plates.ts`, `lib/dumbbells.ts`, `lib/gym-inventory.ts`); multiple gyms/equipment profiles with auto-switch by location (`lib/gym-auto.js`).
- **Live session volume** on progress bar; screen wake lock (`lib/wakelock.js`); card vs list layouts; Focus view.
- **Swipe** a set left to delete (undo) / right to copy.
- **Finish**: `lib/finish-workout.ts` reduces the session into history, advances `exWeights`, records `prs`, computes `vol`; finish summary with "last time / next time" per lift (`lib/finish-compare.js`), option to update the routine from the session, share as image (`lib/share-card.js`).

### 3.3 Records, comparisons, substitution, history

- **Personal records** (`lib/set-records.js`): four kinds - weight (heaviest; least help when assisted), reps at weight-or-heavier, e1RM, single-set volume (w x r). Trophy appears at tick; marks in history; "how close am I" line before a set; rep-record table. Rebuilt from corrected history after edits (`lib/workout-date.ts rebuildPrHistory`).
- **1RM estimation** (`lib/onerm.ts`): Epley (default), Brzycki, Lombardi, O'Conner, Mayhew, Wathan, Lander, weighted blend; user-selectable.
- **Previous-workout comparison**: "Last time" values pre-filled and shown per set; set trend (`lib/set-trend.js`); finish compare; exercise history sheet with chart and last sessions (`lib/exercise-history.js`); compare two dates of form video.
- **Progression policies** (`lib/progression.ts` `POLICIES`): off, linear, Greyskull LP, double, steady double, triple, undulating, density (shorter rests), ladder (skill progression), time (add seconds), 5/3/1 (Wendler, training max), accumulation/intensification. Each target explains "why"; missed reps never add load; stalls trigger deload. Per-exercise step `inc`.
- **Substitution**: swap exercise in a running workout keeping slot's sets/reps/rest (`lib/swap-plan.ts`, `lib/active-exercise-swap.js`); similar exercises by same target, same equipment first (`lib/similar-exercises.js`); curated substitutes (`lib/exercise-substitutes.js`); planned **backup exercise** per slot ("machine taken") (`lib/routine-backups.js`); replace exercise in routine.
- **History editing**: edit any saved workout in the workout screen on a draft copy (`lib/session-edit.js`), move to another date/time (`lib/workout-date.ts`), delete with undo, delete all workouts / before a date (`lib/delete-workouts.js`), merge two exercises (`lib/exercise-merge.js`), exclude a session/exercise from progression (`lib/session-noprog.js`), notes everywhere (Journal view `lib/journal.js`).
- **Stats** (`views/Stats.jsx`): overview, 12-month activity heatmap, workouts/sets per week, exercise progress charts (best set weight, e1RM, max reps, longest hold, top speed per workout), key lifts, effort analysis, muscles (sets per muscle, planned vs done), fatigue/recovery, strength levels, structural balance ratios (`lib/structuralBalance.js`), relative strength (% bodyweight), lifetime totals, time per exercise, cardio minutes per week vs goal, performance report (print), week/month recap, "Your year" wrapped.
- **Muscle map** three modes: volume distribution, recovering, untrained (`views/Muscles.jsx`, `lib/recovery.ts` effective-hard-sets fatigue model, `lib/recovery-view.js`); tiny body map per session on Plan/Home.
- **Body**: weigh-ins (several per day, daily value first/avg/last), chart vs goal line, weekly mean and rate, lose/gain/hold range (`lib/bodyweight.js`); measurements (built-in + custom with units, CSV); progress photos timeline, before/after slider, 2-9 photo comparison (`views/ProgressPhotos.jsx`, `lib/photo-compare.js`); daily form check-in (sleep, energy, soreness -> "go lighter") (`lib/daily-form.js`).
- **Calendar/scheduling**: Home week strip and "x of y left this week" (`lib/week-left.js`), History calendar, day notes / excused days (`lib/day-notes.js`), ICS calendar feed (`docs/CALENDAR.md`, `api/integrations/calendar.js`), workout-day reminder, missed-day nudge (`lib/nudge.js` + `api/nudge.js`), check-in reminders (`lib/checkin-reminder.js`), gym geofence reminder (`views/GymReminder.jsx`).
- **Motivation**: week streak with freezes and badges (`lib/streak.ts`), monthly challenges (`lib/challenges.js`), levels and pinned badges (`lib/levels.js`), seasonal/advent prizes.
- **Recovery activities**: log runs/rides/sport (`S.activities`) and recovery sessions (sauna etc.) (`lib/recovery-sessions.js`).
- **Tools**: %1RM, plate, body calculators (`lib/calculators.js`, `views/Tools.jsx`).

---

## 4. MCP server (`mcp/src`)

Transports: stdio (`src/index.js`, reads `state-<uid>.json` from `OPENGYM_DATA` directly, read tools need no auth) and Streamable HTTP (`src/http.js`, opt-in container behind `/mcp`, OAuth-issued scoped tokens; `docs/MCP_REMOTE.md`). Write tools never write the file: they build the change with the same frontend lib and `PUT /api/data` with a paired token (`src/api-client.js`, `scripts/pair.mjs`). Writes support `dry_run`, revision checks, dedupe. Tool descriptions are localised (`src/i18n.js`). Write set declared in `src/server.js` `WRITES`.

| Tool | R/W | Inputs | What it does |
|---|---|---|---|
| `list_routines` | R | none | Routines with set/rep targets, folder, folder order |
| `get_routine` | R | `routine_id` | Full routine: mode, targets, pyramid, supersets, increments, rest, warm-ups, per-side, bodyweight, training-max fields, back-off, sets-to-failure, hold_sec, note |
| `get_week_plan` | R | none | Next 7 dates with planned routines and how each was decided (coach/pinned/override/rest_override/weekday/rest), coach week, weekday plan |
| `list_workouts` | R | `from?`, `to?`, `limit?` (1-200) | Recent finished workouts: date, exercises, sets done/planned, volume, duration, PR flag |
| `get_workout` | R | `date?` or `workout_id?` | Full breakdown per set with labels, notes, tick times, heart rate, media counts only |
| `get_bodyweight` | R | `from?`, `to?` | Daily weigh-ins with readings, goal, deltas, latest |
| `get_measurements` | R | `from?`, `to?`, `fields?` | Measurement check-ins with change per field, units |
| `estimate_1rm` | R | `exercise_id?`, `formula?` | Best e1RM + source set + trend, or PR table; low/high spread across formulas; refuses above rep cap |
| `muscle_balance` | R | `period?` (week/month/all), `from?`, `to?` | Muscles ranked by effective sets, 0-4 level, untrained list |
| `preview_session` | R | `routine_id?`, `date?` | The session as it will actually open after progression: targets, policy decision + reason, opening rows, provenance |
| `get_programme` | R | none | Programmes and the running one (current week, targets) |
| `search_exercises` | R | `query?`, `body_part?`, `equipment?`, `category?`, `limit?` | Library search (catalogue + custom), best match first |
| `list_favourites` | R | none | Starred exercises in order |
| `log_workout` | W | `date?`, `start?`, `duration_min?`, `name?`, `note?`, `unit?`, `speed_unit?`, `exercises[{exercise, create_custom?, body_part?, note?, sets[{reps, seconds, weight, warmup, failure, rir, rpe, minutes, speed, distance, incline}]}]`, `dry_run?`, `allow_duplicate?` | Log a described workout to history; name resolution, unit conversion, idempotent; no supersets |
| `create_routine` | W | `name`, `folder?`, `note?`, `exercises[]` (sets, reps, reps_min, policy, training_max, warmups, superset, side, hold_sec, increment, cardio targets...), `policy?`, `weekdays?`, `unit?`, `speed_unit?`, `dry_run?` | Create routine, optionally schedule on weekdays |
| `update_routine` | W | `routine_id`, `name?`, `folder?`, `note?`, `exercises?`, `add_exercises?`, `policy?`, `weekdays?`, `unit?`, `speed_unit?`, `expected_revision?`, `dry_run?` | Rename / replace or append exercises / move folder / reschedule |
| `delete_routine` | W | `routine_id`, `confirm: true`, `expected_revision`, `dry_run?` | Delete routine and its schedule entries; history kept |
| `create_exercise` | W | `name`, `body_part?`, `equipment?`, `description?`, `primary_muscles?`, `secondary_muscles?`, `dry_run?` | Add a custom exercise; refuses duplicates/aliases, returns close matches |
| `log_bodyweight` | W | `weight`, `unit?`, `date?`, `time?`, `confirmed?`, `dry_run?` | Log weigh-in; >15% jump needs confirmation |

Total: **19 tools** (13 read, 6 write).

---

## 5. Integrations

| Integration | How | Files |
|---|---|---|
| Apple HealthKit (iPhone) | Two-way: finished workouts and weigh-ins out; weigh-ins and heart rate (per set) in; Apple Watch app writes workouts | `frontend/ios/App/...`, `lib/health-read.js`, `lib/heart-rate.js`, `docs/INTEGRATIONS.md` |
| Health Connect (Android) | Same as HealthKit; phone keeps its own record of what it wrote, not synced | `lib/health-sync.js`, `lib/health-connect.js` |
| Garmin, COROS, Polar, Fitbit, Samsung, Oura, Withings, Renpho | Indirect via Apple Health / Health Connect | `docs/INTEGRATIONS.md` |
| Apple Watch | Native watch app: tick sets, RPE/RIR, rest countdown, HR per set, complications | `frontend/ios/App/Watch*`, `docs/WATCH_SYNC.md` |
| Wear OS | Native app, same protocol | `frontend/android/wear`, `docs/WEAR_OS.md` |
| Garmin Connect IQ | Watch app on cut-down snapshot; .FIT export of a workout for Garmin Connect import | `frontend/garmin`, `lib/garmin-snapshot.ts`, `lib/fit-export.js` |
| Zepp OS (Amazfit) | Watch app + Side Service, bridged through the user's own server mailbox (`/api/watch/*`); text only, no media | `watch-zepp/`, `api/watch-relay.js`, `docs/ZEPP_OS.md` |
| Watch sync protocol | Phone is source of truth; snapshot to watch, numbered idempotent events back (start, setDone, setHr, rest, addSet, removeSet, finish, discard, stillHere, workoutNote, weighIn, dailyForm, ...) | `lib/watch-sync.ts`, `docs/WATCH_SYNC.md` |
| iPhone widgets / Live Activity | Log a set, skip rest, next exercise from Lock Screen | `ios/App/OpenGymWidgets`, `lib/widgets.js`, `lib/live-activity.js` |
| Voice | Siri/Shortcuts intents ("Log my weight", "Start my workout", "What's my workout today?", "How's my streak?"), Android App Actions deep links (`opengym://start?today=1`, `opengym://weigh-in?w=`); TTS spoken cues during rests. **No in-app speech recognition / free-form voice logging** | `lib/voice.js`, `lib/spoken-cues.js`, `lib/speech.js` |
| Imports | FitNotes, Strong, Hevy (CSV and API key), Anneal, Gravl, Liftosaur (CSV + JSON programs), Liftoff, StrongLifts, Fitbod, JEFIT, GymMane, generic CSV, Apple Health weight export, Strava activities.csv; dedupe by day; summary before write | `lib/import-csv.js`, `lib/import-hevy.js`, `lib/import-apps.js`, `docs/DATA_IMPORTS.md` |
| Exports | Full JSON backup, ZIP with photos/videos, CSV (one row per set; body CSV), plan file, PDF print, FIT | `lib/export-csv.js`, `lib/zip.js`, `lib/plan-share.js`, `lib/print-doc.js` |
| WebDAV backup | Daily JSON to Nextcloud etc., keep 14, restore with replace/merge; no server needed | `lib/webdav.js`, `docs/WEBDAV_BACKUP.md` |
| Calendar feed | Private ICS URL (token in path) with planned sessions and optionally finished workouts | `api/integrations/calendar.js`, `docs/CALENDAR.md` |
| Strava | OAuth upload of finished cardio (optionally strength) | `api/integrations/providers`, `GET /api/integrations/oauth/*` |
| Webhooks | Signed POST on `workout.started`, `workout.finished`, `workout.pr`, `weighin.logged`; up to 10, retry, log | `api/integrations/`, `docs/INTEGRATIONS.md`, `docs/HOME_ASSISTANT.md` |
| Web Push | VAPID; rest-timer, reminders, nudges | `api/push-messages.js`, `lib/push.js` |
| AI Coach | Optional; BYO provider (Anthropic, OpenAI, Gemini, MiniMax, OpenAI-compatible/Ollama, Claude Agent SDK, Codex); plan/review/ask/adapt/debrief; user approves every change; consent screen; can run on-device with own key; cohort comparison opt-in | `api/coach/`, `lib/coach*.js`, `docs/AI_COACH.md` |
| Trainers / gyms | Member-to-trainer sharing with scoped consent (see/suggest), trainer edits with undo, comments, routine assignment | `api/trainers/`, `docs/TRAINERS.md` |
| Gym check-in | Membership QR/barcode cards, NFC stickers | `views/CheckIn.jsx`, `lib/barcode.js`, `lib/nfc.js` |

---

## 6. Feature parity matrix

Legend: "openGym how" = observed behaviour and file references. "Notes" = guidance for Astra's own implementation (Vue 3 + TS + Pinia front end, FastAPI "Aureon" back end). Nothing here implies copying.

| # | Feature | Area | openGym how | Notes for an original re-implementation | Astra status |
|---|---|---|---|---|---|
| 1 | Exercise catalogue (~5.6k) | Library | `catalogue/exercises/*.json`, generated JS bundle | Use free-exercise-db (verify licence) plus own additions; serve paginated from Aureon, not a giant bundle | **Done** — 897 free-exercise-db exercises bundled; catalogue.ts loadCatalogue |
| 2 | Exercise search with typo tolerance | Library | `lib/search-typo.test.js`, `search-popular`, "No exact match, these come close" | Server-side or client trigram/fuzzy index; rank favourites first | **Done** — catalogue.ts search: close spellings when no exact match |
| 3 | Filter by body part / muscle | Library | `views/Library.jsx` "By muscle", body map tap | Faceted filters backed by normalized muscle table | **Done** — muscle facet in ExerciseFilters; MuscleMap tap in LibraryPanel |
| 4 | Filter by equipment owned | Library | equipment profiles, `lib/equipment.js`, `needs` | Per-user equipment profile; hide exercises needing missing kit | **Partial** — equipment facet only; no per-user equipment profile |
| 5 | Filter by exercise type/category | Library | 12 categories | Map to brief's strength/mobility/stretching/cardio/bodyweight | **Done** — catalogue.ts facetsOf (strength/mobility/stretching/cardio/bodyweight…) |
| 6 | Difficulty level per exercise | Library | **Absent** (only routine `level`) | Astra must add its own field (free-exercise-db has `level`) | **Done** — `level` field and level filter (ExerciseFilters) |
| 7 | Primary/secondary muscles | Library | `target` + `secondaryMuscles`, alias-normalized | Normalize to own slug list; store weights | **Done** — primary/secondary_muscles, fixed 17-muscle vocabulary (types.ts) |
| 8 | Per-muscle weights override | Library | `muscleMap.weights` 0..1 | Optional weight column | **Pending** — no per-muscle weight column |
| 9 | Exercise description and step instructions | Library | `description`, `instructions[]` | From licensed dataset; own text for gaps | **Done** — instructions.json lazy-loaded; ExerciseDialog; custom description/steps |
| 10 | Exercise demo still image | Media | Gym visual webp 180 px (restricted) | Only properly licensed images; lazy load | **Not planned** — free-exercise-db images unlicensed; openGym media proprietary |
| 11 | Exercise animation | Media | Gym visual mp4 (restricted); quality packs in store apps | Licensed source or own 3D; record per-asset licence | **Not planned** — no licensed source; 3D models evaluated in writing only |
| 12 | Male/female figure variants | Media | `femaleVariant`/`variantOf` | Optional preference | **Not planned** — no exercise imagery shipped |
| 13 | Interactive front/back body map | Library | MuscleMap (MIT) SVG paths, 4 views | Take MIT geometry from upstream or draw own SVG | **Done** — MuscleMap.vue, own front/back SVG |
| 14 | Muscle explorer (tap muscle -> exercises) | Library | `views/Muscles.jsx` | Same concept, own UI | **Done** — MuscleMap pick filters Library; dashboard browseMuscle |
| 15 | Similar exercises / alternatives | Library | `lib/similar-exercises.js` (same target, same equipment first) | Query by primary muscle + equipment | **Done** — catalogue.ts alternatives(); ExerciseDialog, swap picker |
| 16 | Curated substitutes | Library | `lib/exercise-substitutes.js` | Curated table of substitution families | **Partial** — computed alternatives only; no curated substitution table |
| 17 | Variation ladders (easier -> harder) | Library | `lib/ladders.js`, user ladders | Variation graph per exercise | **Partial** — catalogue.ts variations() by name; no easier→harder order |
| 18 | Favourite exercises | Library | `S.favEx`, float to top | `fitness_favorites` table | **Done** — /favorites API; toggleFavorite; favourites filter |
| 19 | Custom exercises | Library | `customEx`, form with muscles/equipment | Per-user custom exercise table, isolated by account | **Done** — CustomExerciseDialog; per-user /exercises (soft delete) |
| 20 | Custom exercise media (photo/GIF/video) | Library | EXIF stripped, size caps, server `uploads` | Authenticated upload; strip metadata | **Pending** — no media upload for exercises |
| 21 | Own media on a built-in exercise | Library | `S.exMedia` own vs stock | Optional | **Pending** — no own media on catalogue exercises |
| 22 | YouTube reference link | Library | `lib/youtube.js` id-only embed | Optional, privacy-safe embed | **Pending** — no video link field |
| 23 | Exercise aliases / merge duplicates | Library | `lib/exercise-aliases.js`, `lib/exercise-merge.js` | Merge tool for imported customs | **Pending** — no alias or merge tool |
| 24 | Exercise translations | i18n | 25 languages | Astra i18n approach | **Pending** — exercise names English only |
| 25 | Machine kind per exercise | Library | `machineKind` | Optional equipment detail | **Pending** — equipment list only; no machine detail |
| 26 | Hold / distance / unilateral flags | Library | `hold`, `track`, `side` | Default tracking mode per exercise | **Partial** — `tracking` mode per exercise; no unilateral flag |
| 27 | Custom routines | Plan | `views/RoutineEdit.jsx` | CRUD routines with ordered slots | **Done** — RoutineDialog; /routines with version check |
| 28 | Routine folders | Plan | `folder`, `lib/routine-folders.js` | Simple grouping | **Pending** — routine `kind` only; no folders |
| 29 | Routine reorder (drag) | Plan | `RoutineEdit.drag` | Drag handles, accessible move up/down | **Partial** — move up/down buttons in RoutineDialog; no drag |
| 30 | Per-slot sets/reps/rep range/time/distance | Plan | `RoutineSlot` | Target schema per slot | **Partial** — sets, rep range, weight, time; no distance target |
| 31 | Per-slot rest | Plan | slot rest, global `restSec` | Same | **Done** — `rest_s` per routine item; default rest setting |
| 32 | Push/Pull/Legs program | Plan | starter `ppl`, `ppl-six-days` | Write own template content | **Done** — templates.py `ppl`; PlanPanel starter chip |
| 33 | Upper/Lower program | Plan | starter `upper-lower`, `glutes-first` | Own template | **Done** — templates.py `upper_lower`; PlanPanel starter chip |
| 34 | Full body / 5x5 / home / dumbbell / bands / hotel templates | Plan | `api/coach/core/starter-plans.js` | Own templates | **Pending** — only PPL and upper/lower templates exist |
| 35 | Weekly plan by weekday | Plan | `S.week` | `fitness_schedule` table | **Done** — Program weekday schedule; ProgramDialog; /programs/{id}/schedule |
| 36 | Multiple routines per day | Plan | combined sessions | Allow list per day | **Partial** — ScheduleDialog can add several; programs one per weekday |
| 37 | Move a session to another day / rest override | Plan | `S.dayPlan` | Date overrides | **Partial** — mark skipped / remove / rest day; no move action |
| 38 | Rotation (A,B,C next undone) | Plan | `lib/rotation.js` | Optional schedule mode | **Pending** — no rotation schedule mode |
| 39 | Programmes (multi-week blocks, %1RM/RPE) | Plan | `lib/programmes.js` | Phase 2+ | **Partial** — weekly program repeated N weeks; no %1RM/RPE blocks |
| 40 | Deload weeks | Plan | `lib/deload-cycle.js` | Phase 2+ | **Pending** — no deload logic |
| 41 | Week start Monday/Sunday | Plan | `weekStart` | Reuse Astra calendar setting | **Partial** — fixed Monday start (engine mondayOf); no setting |
| 42 | Share/import plan file | Plan | `lib/plan-share.js` | JSON export/import of routines | **Partial** — full JSON /export only; no routine import |
| 43 | Print plan to PDF | Plan | `lib/print-doc.js` | Print stylesheet | **Pending** — no print stylesheet |
| 44 | Community routine library | Plan | `/api/shared`, `routines/` | Out of scope initially | **Not planned** — no shared/community content; data is personal only |
| 45 | Routine note | Plan | `lib/routine-note.ts` | Text field | **Done** — Routine.notes in RoutineDialog |
| 46 | Start today's workout | Session | `lib/session-start.js`, Home Start | One-tap start from dashboard and voice | **Done** — TodayPanel Start; voice `start_workout` |
| 47 | Freestyle (empty) workout | Session | quick start | Same | **Done** — "Empty workout" in TodayPanel/WorkoutPanel |
| 48 | Repeat a past workout | Session | `lib/session-repeat.js` | Clone entries | **Done** — SessionDialog "Do again" (routine or same exercises) |
| 49 | Log a past workout (backfill) | Session | `lib/backfill.js` | Date picker on start | **Partial** — API accepts `started_at`; no backfill UI |
| 50 | Weight/reps logging | Session | `SetRow.w/r` | Unit-aware numeric inputs | **Done** — WorkoutPanel inputs; engine checkSet, kg/lb |
| 51 | Duration/time sets | Session | `sec`, hold timers with count-in | Timed set UI | **Partial** — duration input; no hold countdown timer |
| 52 | Cardio (minutes, speed, incline, distance) | Session | `min`, `speed`, `km`, `incline` | Cardio set mode | **Partial** — duration only; no speed, incline or distance input |
| 53 | Distance carries | Session | `m` | Optional mode | **Pending** — `distance_m` in API; no UI input |
| 54 | Bodyweight load and added weight | Session | `lib/bw-load.js` | Flag + added load | **Partial** — reps-only or 0 kg; no added-load model |
| 55 | Assisted exercises (less is harder) | Session | `assisted` | PR logic inverted | **Pending** — no assisted mode or inverted PRs |
| 56 | Per-side (unilateral) sets | Session | `sides {L,R}` | Optional | **Pending** — no per-side sets |
| 57 | RIR / RPE effort | Session | `lib/effort.ts` | Optional column | **Partial** — `rpe` in API and logSet; no UI input |
| 58 | Failure flag / sets to failure | Session | `failure` | Optional | **Partial** — `failure` set type in routines; not markable mid-workout |
| 59 | Warm-up sets (auto ramp + own) | Session | `lib/warmup-ramp.js` | Warm-up phase flag; auto ramp later | **Partial** — warm-up set type and toggle; no auto ramp |
| 60 | Drop sets | Session | `type: dropset`, `drops[]` | Required by brief | **Done** — drop_sets; engine planSets/dropWeight; WorkoutPanel |
| 61 | Rest-pause / cluster sets | Session | `clusters[]` | Optional | **Pending** — no rest-pause or cluster sets |
| 62 | Pyramid sets incl. AMRAP | Session | `lib/pyramid.js` | Optional | **Pending** — no pyramid or AMRAP sets |
| 63 | Back-off sets | Session | `lib/backoff.js` | Optional | **Pending** — no back-off sets |
| 64 | Supersets (name, round rest, gap) | Session | `sg`, `sgRest`, `sgGap`, `lib/supersetFlow.js` | Group id on entries; required by brief | **Done** — `group_key`; engine supersetOrder/restAfter; RoutineDialog |
| 65 | Circuits / AMRAP / EMOM / intervals | Session | `lib/circuit.js` | Later phase | **Pending** — no circuits, EMOM or intervals |
| 66 | Tempo per exercise/set | Session | `lib/tempo.js` | Optional | **Pending** — no tempo field |
| 67 | Configurable rest timer | Session | `store/useUI.js`, wheel up to 15 min, per exercise/set | Timestamp-based timer (endsAt), no polling loop | **Done** — deadline `rest_until` in active state; per-item rest |
| 68 | Rest timer adjust +/- and skip | Session | +/-15 s, skip | Same | **Done** — WorkoutPanel −15/+15 and Skip |
| 69 | Rest alerts (sound/vibration/flash/notification) | Session | `lib/rest-alert.js` | Web Notifications with consent | **Partial** — haptic + toast; no sound or Web Notification |
| 70 | Server push for rest end when backgrounded | Session | `POST /api/push/rest-timer` | Optional, via Astra notifications | **Pending** — no push for rest end |
| 71 | Spoken cues | Session | `lib/spoken-cues.js` TTS | Tie into Bubbles voice | **Partial** — Bubbles answers voice commands; no TTS set/rest cues |
| 72 | Pause / resume workout | Session | `lib/workout-pause.js` (`pausedAt`, shift start) | Store pause spans; duration excludes pauses | **Done** — session pause/resume; `paused_seconds`; engine elapsedSeconds |
| 73 | Persistent unfinished session | Session | `S.active` persisted locally + synced | Store active session server-side with optimistic version + local cache | **Done** — /sessions/active/state (versioned) + localStorage pending sets |
| 74 | Forgotten workout handling | Session | `lib/forgotten-workout.js` | Prompt after inactivity | **Done** — WorkoutPanel asks "Still going?" after 4 h; never auto-ends |
| 75 | Previous values shown per set ("last time") | Session | prefill + `lib/set-trend.js` | Query last session of exercise | **Done** — engine previousFor; "Last time" and prefill in WorkoutPanel |
| 76 | Live PR detection on tick | Session | `lib/set-records.js` | Compute against PR table | **Done** — engine recordsBeaten on logSet; record banner |
| 77 | Exercise swap mid-workout keeps slot targets | Session | `lib/swap-plan.ts` | Required (substitution) | **Done** — store.substitute keeps slot plan; `substituted_from` |
| 78 | Planned backup exercise per slot | Session | `lib/routine-backups.js` | Optional | **Pending** — no backup exercise per slot |
| 79 | Add/remove/reorder exercises and sets | Session | Workout.jsx | Same | **Partial** — add exercise, delete set; no reorder or remove exercise |
| 80 | Swipe set delete/copy with undo | Session | `lib/use-swipe-row.js` | Accessible buttons + swipe | **Partial** — set menu delete; no swipe, copy or undo |
| 81 | Notes (session, exercise, set, pinned) | Session | `lib/set-notes.js`, `notePin` | Notes fields | **Partial** — session/routine notes; set `notes` API-only; no pinning |
| 82 | Form video per set | Session | `lib/set-videos.js` | Later | **Pending** — no form video per set |
| 83 | Plate math per gym | Session | `lib/plates.ts` | Later | **Pending** — no plate math |
| 84 | Dumbbell/machine stack rounding | Session | `lib/dumbbells.ts` | Later | **Pending** — no dumbbell/stack rounding |
| 85 | Multiple gyms / equipment profiles | Session | `lib/gym-inventory.ts`, `gym-auto` | Later | **Pending** — no gyms or equipment profiles |
| 86 | Live session volume and clock | Session | progress bar | Show computed volume | **Partial** — elapsed clock and set count; no live volume |
| 87 | Screen wake lock | Session | `lib/wakelock.js` | Wake Lock API while active | **Done** — WorkoutPanel Screen Wake Lock, setting fitnessAwake |
| 88 | Card vs list layouts / focus view | Session | `views/FocusView.jsx` | Own layout | **Partial** — single list with current-exercise focus |
| 89 | Finish summary with last vs next | Session | `lib/finish-compare.js` | Required (previous workout comparison) | **Partial** — SessionDialog shows "last" per set; no finish summary |
| 90 | Update routine from session | Session | `sheets.finish-update-routine` | Optional prompt | **Pending** — no update-routine prompt |
| 91 | Discard workout | Session | discard | Confirm dialog | **Done** — "Discard this workout" → `abandon` transition |
| 92 | Progression rules (linear, double, triple, 5/3/1 ...) | Progress | `lib/progression.ts` 12 policies | Start with linear + double; explain "why" | **Partial** — AI `progression` workflow (bounded); no deterministic rules |
| 93 | Estimated 1RM with formula choice | Progress | `lib/onerm.ts` 7 formulas | Epley/Brzycki at minimum | **Not planned** — by design no estimated 1RM; real sets only |
| 94 | Personal records (weight, reps, e1RM, volume) | Progress | `lib/set-records.js`, `prs` | Derive from real sets; recompute on edit | **Done** — server records: weight, reps, volume, duration; recomputed on edit |
| 95 | Strength progression charts | Stats | `views/Stats.jsx` exercise progress | Charts from real history only | **Done** — engine progression(); FitChart in ExerciseDialog |
| 96 | Key lifts selection | Stats | `lib/key-lifts.ts` | Optional | **Pending** — no key lifts selection |
| 97 | Activity heatmap (12 months) | Stats | Stats | Consistency view | **Partial** — week strip + 12-week chart; no 12-month heatmap |
| 98 | Weekly training activity | Stats/Home | week strip, sets per week | Dashboard widget | **Done** — TodayPanel week strip, workouts/week chart; /stats weeks |
| 99 | Muscle-group distribution | Stats | effective sets per muscle | Effective-set counting (not tonnage) | **Done** — stats.py sets per primary muscle; TodayPanel map/bars |
| 100 | Muscle map modes (volume / recovering / untrained) | Stats | `lib/recovery.ts`, `views/Muscles.jsx` | Recovery heuristic must be labelled as estimate | **Partial** — muscle counts map + 48 h list; no recovery modes |
| 101 | Fatigue / recovery model | Stats | effective hard sets decay | Label clearly; no fabricated data | **Partial** — "worked in last 48 h" list, labelled; no decay model |
| 102 | Strength levels vs standards | Stats | `lib/strength-level.js` | Optional; cite source | **Pending** — no strength standards |
| 103 | Structural balance ratios | Stats | `lib/structuralBalance.js` | Optional | **Pending** — no structural balance ratios |
| 104 | Relative strength (% bodyweight) | Stats | `lib/relative-strength.js` | Optional | **Pending** — no relative strength |
| 105 | Lifetime totals | Stats | `lib/lifetime.js` | Simple aggregates | **Partial** — /stats over a date range; no lifetime view |
| 106 | Cardio minutes per week vs goal | Stats | `lib/lifetime.js` cardioWeeks | Optional | **Partial** — weekly minutes in /stats; no cardio split or goal |
| 107 | Workout completion history | History | `views/History.jsx`, calendar | Required | **Done** — HistoryPanel by month; plan completion % |
| 108 | Edit workout in history | History | `lib/session-edit.js` draft copy | Required; versioned update | **Done** — SessionDialog edits sets/name/notes; versioned PATCH |
| 109 | Move workout date/time | History | `lib/workout-date.ts` | Required-ish | **Done** — SessionDialog start/end datetime fields |
| 110 | Delete workout (undo) / bulk delete | History | `lib/delete-workouts.js` | Soft delete + tombstone for sync | **Partial** — soft delete + tombstone; no undo or bulk delete |
| 111 | Exclude from progression | History | `lib/session-noprog.js` | Optional flag | **Pending** — no exclude-from-progression flag |
| 112 | Journal of all notes | History | `lib/journal.js` | Optional | **Pending** — no notes journal |
| 113 | Body weight logging and chart vs goal | Body | `lib/weigh-ins.js`, `lib/bodyweight.js` | Required | **Partial** — weigh-ins + BodyPanel chart; no goal weight |
| 114 | Multiple weigh-ins per day, daily value rule | Body | first/avg/last | Optional | **Partial** — several per day allowed; no daily value rule |
| 115 | Body measurements (built-in + custom with units) | Body | `lib/measurements.js` | Required | **Partial** — 14 built-in kinds (body.ts); no custom kinds |
| 116 | Progress photos with compare | Body | `views/ProgressPhotos.jsx` | Optional, private storage | **Pending** — no progress photos |
| 117 | Daily form check-in | Body | `lib/daily-form.js` | Optional | **Pending** — no daily check-in |
| 118 | Rest days / day notes (excused) | Schedule | `lib/day-notes.js` | Required (rest-day scheduling) | **Partial** — rest days schedulable; no day notes/excused |
| 119 | Workouts left this week | Home | `lib/week-left.js` | Dashboard widget | **Partial** — week strip + plan completion %; no "left" count |
| 120 | Today's workout card / rest day message | Home | `views/Home.jsx` | Required | **Done** — TodayPanel hero: workout, rest day or next |
| 121 | Calendar feed (ICS) | Integrations | `/api/calendar/{token}.ics` | Astra: integrate natively with its Calendar module instead | **Done** — native Calendar events via store linkDocs (no ICS) |
| 122 | Workout reminders / missed-day nudge | Notifications | push + `lib/nudge.js` | Use Astra Reminders module | **Partial** — Todo + reminder per scheduled workout; no missed-day nudge |
| 123 | Check-in reminders (measure, photo) | Notifications | `lib/checkin-reminder.js` | Use Astra Reminders/Todo | **Pending** — no check-in reminders |
| 124 | Gym geofence reminder | Notifications | GymReminder | Out of scope (native) | **Not planned** — native geofencing out of scope |
| 125 | Streaks, freezes, badges | Motivation | `lib/streak.ts` | Optional; computed, never stored | **Partial** — `streak_days` computed in stats.py; no freezes/badges |
| 126 | Monthly challenges, levels | Motivation | `lib/challenges.js`, `lib/levels.js` | Optional | **Pending** — no challenges or levels |
| 127 | Week/month recap, year wrapped | Motivation | `lib/recap.js`, `lib/wrapped.js` | Optional | **Partial** — AI `weekly_review` in API only; no recap UI |
| 128 | Share workout as image | Social | `lib/share-card.js` | Optional | **Not planned** — no social sharing |
| 129 | Calculators (%1RM, plates) | Tools | `lib/calculators.js` | Optional | **Pending** — no calculators |
| 130 | Modules on/off | Settings | `docs/MODULES.md` | Feature flags in Astra settings | **Pending** — no fitness feature flags (only server FITNESS_AI_ENABLED) |
| 131 | Units kg/lb, cm/in, km/h vs mph | Settings | `unit`, speed unit | Required | **Done** — kg/lb and cm/in in FitnessSettingsDialog |
| 132 | Passkey / password / OIDC auth | Auth | `api/` | Reuse Astra auth | **Done** — Aureon session cookie + CSRF |
| 133 | Per-user data isolation | Auth | `state-<uid>.json` | Enforce `user_id` on every query + tests | **Done** — `user_id` on every query; 404 cross-user; DB tests |
| 134 | Cross-device sync with conflict merge | Sync | revision + 409 + field stamps | Per-record `updated_at`/version with optimistic concurrency | **Partial** — per-row versions + /changes API; app doesn't use /changes |
| 135 | Offline / PWA | Platform | service worker, local store | Local cache of active session | **Partial** — offline set queue + localStorage; no service worker |
| 136 | Full JSON export / import backup | Data | Settings → Data | Required (export) | **Partial** — /export JSON download; no import |
| 137 | CSV export | Data | `lib/export-csv.js` | Nice to have | **Pending** — no CSV export |
| 138 | Delete account / delete all data | Data | `POST /api/account/delete`, delete workouts | Required (fitness data deletion) | **Done** — DELETE /data; DeleteAllDialog |
| 139 | Imports from other apps | Data | Strong, Hevy, FitNotes ... | Later | **Pending** — no imports from other apps |
| 140 | WebDAV backup | Data | `lib/webdav.js` | Not needed | **Not planned** — not needed; data lives on Aureon |
| 141 | Apple Health / Health Connect | Health | native plugins, two-way | Evaluate only; needs native shell + consent | **Not planned** — evaluation only; needs native shell + consent |
| 142 | Heart rate per set | Health | from watch/health store | Later | **Not planned** — no wearable or health integration |
| 143 | Watch apps (Apple, Wear OS, Garmin, Zepp) | Wearables | native + relay | Out of scope; document evaluation | **Not planned** — wearables evaluated only, not built |
| 144 | FIT export | Wearables | `lib/fit-export.js` | Optional | **Pending** — no FIT export |
| 145 | Strava upload | Integrations | OAuth | Out of scope | **Not planned** — out of scope |
| 146 | Webhooks | Integrations | signed POST events | Out of scope (Aureon events instead) | **Not planned** — out of scope; Aureon agent runs instead |
| 147 | Voice assistants (Siri/App Actions deep links) | Voice | `lib/voice.js` | Astra goes further: Bubbles deterministic command parser | **Done** — voice.ts deterministic parser; Bubbles + workout mic |
| 148 | AI coach (plan, review, ask, adapt mid-workout, debrief) | AI | `api/coach/`, consent, approve every change | Aureon Fitness Agent; explicit consent before sending data to external LLM | **Partial** — Aureon agent.py 6 workflows, consent-gated; app UI only session review |
| 149 | MCP read tools (routines, workouts, 1RM, balance, preview) | MCP | `mcp/src/tools.js` | Expose equivalent Aureon tools rather than separate MCP infra | **Partial** — REST API + orchestrator `fitness` actions; no MCP (declared only) |
| 150 | MCP write tools (log workout/bodyweight, routine CRUD, custom exercise) with dry_run and revision checks | MCP | `mcp/src/write-tools.js`, `routine-tools.js` | Copy the *pattern* (dry-run + confirm + expected revision) in own design | **Partial** — versioned writes, AI results are proposals; no dry-run tools |
| 151 | Scoped API tokens | API | `api/tokens.js` | Optional | **Pending** — no scoped API tokens |
| 152 | Trainer / gym sharing | Social | `api/trainers/` | Out of scope | **Not planned** — personal data only; admins get 404 |
| 153 | Gym check-in QR/NFC | Misc | `views/CheckIn.jsx` | Out of scope | **Not planned** — out of scope |
| 154 | Admin dashboard, invites, audit log | Admin | `/api/admin/*` | Reuse Astra admin | **Done** — Aureon admin: agent pause, budgets, audit log |
| 155 | Guided tour / onboarding | UX | `lib/tour.js` | Optional | **Pending** — no guided tour |
| 156 | Accessibility (contrast, tap targets, list names) | UX | `a11y-*.test.js`, `tap-targets.test.js` | Required by brief; test similarly | **Partial** — aria labels, keyboard muscle map; no a11y tests |
| 157 | Themes, accent, seasonal themes | UX | `lib/accent.js`, `seasonal/` | Use Liquid Glass tokens; skip seasonal | **Done** — app theme tokens; no seasonal themes |
| 158 | Bottom sheets (picker, config, detail) | UX | `sheets.jsx`, `lib/sheet-dismiss.js` | Draggable bottom sheets per brief | **Done** — GlassDialog becomes draggable bottom sheet on phones |

### Summary

Status of the 158 rows above, from the code on 2026-12-23 (app `src/features/fitness/`, Aureon branch `claude/fitness`):

| Status | Rows |
|---|---|
| Done | 51 |
| Partial | 48 |
| Pending | 44 |
| Not planned | 15 |

Most important Pending items:

- Per-user equipment profile / gym inventory (#4 is only a facet; #85)
- Exercise translations (#24)
- A backfill UI for past workouts (#49 is Partial)
- Distance input for carries and cardio (#52 Partial, #53)
- Advanced set types: rest-pause/cluster, pyramid/AMRAP, back-off, circuits/EMOM (#61-#63, #65)
- Rest-end push/notification (#69 Partial, #70)
- Full-body / home / dumbbell starter templates (#34) and deload weeks (#40)
- Routine import and CSV export (#42 Partial, #137); imports from other apps (#139)
- Progress photos (#116) and check-in reminders (#123)
- Plate math and calculators (#83, #129)

---

## 7. Observations useful for Astra

1. openGym's front end is **React + Zustand**, not Vue, so even structurally nothing maps 1:1; Astra's Vue 3 + Pinia implementation will be original by construction.
2. Its storage is a **single JSON document per user** with whole-document sync; Astra/Aureon should prefer normalized tables (exercises, routines, routine_slots, sessions, session_entries, sets, bodyweight, measurements, schedules, favorites) with `user_id` scoping, per-row versioning, and soft deletes.
3. Core "intelligence" is pure functions: session building, progression, PR detection, 1RM, effective-set muscle load. Astra should implement equivalent pure TS modules (or Python on Aureon) with unit tests, written from scratch.
4. The media is the biggest legal trap: **none of `catalogue/media/` may be used**, and openGym's own catalogue text is mostly AGPL. Use free-exercise-db (check its text and image licence separately) and MuscleMap (MIT) from its upstream if a body map is needed.
5. The MCP surface (19 tools) is a good checklist for the Aureon Fitness Agent's tool set: read history, preview session, muscle balance, 1RM, and guarded writes with dry run, confirmation and revision checks.
