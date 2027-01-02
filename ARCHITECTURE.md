# Astra Workspace v4 — architecture

Vue 3 + TypeScript + Pinia + Tailwind implementation of the Claude Design
prototype `project/Workspace v4.dc.html`. Integrations follow
`project/Integration Report.md`.

```
npm install
npm run dev                       # mock adapters, starts on the sign-in screen
VITE_START_SIGNED_IN=1 npm run dev # skip sign-in
VITE_ADAPTER=aureon npm run dev   # talk to Aureon (proxied from /api, AUREON_URL)
npm run type-check && npm test
```

## Layout

| Path | What lives there |
|---|---|
| `src/theme/` | 29 theme presets and the token engine (`themeTokens`) that turns a theme into CSS variables |
| `src/styles/main.css` | Tailwind, base styles, keyframes, shared surface classes (`.glass`, `.glass-strong`, `.ms`, `.btn`, `.field`, `.chip`, `.icon-btn`) |
| `src/types.ts` | Domain model (Task, Note, Reminder, CalEvent, Agent, Repo, EnvKey, MailSuggestion…) |
| `src/data/` | Prototype fixture data (`fixtures.ts`, untyped) and typed access (`seed.ts`) |
| `src/lib/` | Pure helpers: dates, formatting, quick-add parsing |
| `src/api/client.ts` | Aureon HTTP client: cookie session, CSRF header, 401 hook, GET timeout/retry, no retry on mutations |
| `src/services/` | One service per Aureon area, each with an Aureon adapter and a mock adapter (`VITE_ADAPTER`) |
| `src/stores/` | Core Pinia stores: `ui` (tab, dialog stack, menu, toast), `theme`, `settings`, `auth`, `workspace` (data), `mail`, `connection` |
| `src/components/ui/` | Primitives: `GlassDialog`, `ScrollArea`, `SwitchToggle`, `SegmentedControl` |
| `src/components/shell/` | App frame: header, command bar, tab bar, dialog host, menu, toast, tooltip |
| `src/features/<area>/` | Screens and dialogs per area, with their own view state and actions |
| `src/features/actions.ts` | Cross-feature actions (`useActions()`); each feature registers its implementation in `index.ts` |

## Conventions

- **Tokens, not colours.** Every colour, radius, blur and shadow comes from the CSS
  variables the theme engine writes (`var(--glass)`, `bg-glass`, `rounded-r2`, `shadow-hl`…).
  Shadows are centralised: `--hl` (one thin top highlight), `--elev` (one soft elevation),
  `--sh-sm` (knobs, selected segments), `--shadow` (dialogs). Don't stack extra shadows.
- **Match the prototype.** Sizes, spacing, font sizes (in `em`), radii, icons and animations
  come straight from the prototype markup. Tailwind arbitrary values (`text-[.84em]`, `h-[46px]`)
  are fine; dynamic values go in `:style`. Prototype `style-hover`/`style-active` become
  `hover:`/`active:` classes.
- **Icons** are Material Symbols Rounded: `<span class="ms text-[20px]">close</span>`.
- **Tooltips**: put `data-tip="…"` on any element; `AppTooltip` handles it.
- **Dialogs**: wrap in `GlassDialog` (scrim, sheet on phones, scroll fades). Open with
  `ui.open(name, props)`; props arrive as component props. Close with `ui.close(name)`.
- **Menus and toasts**: `ui.openMenu(event, items)`, `ui.toast(msg, icon, undo?)`.
- **Data changes** go through `useWorkspace()` updaters and are logged with `addLog` so the
  Timeline stays complete.
- **Security**: the session lives in an HttpOnly cookie; nothing sensitive goes in
  localStorage; the password never leaves the sign-in input; email text is treated as data.
- **Mocked surfaces are labelled** "Mock adapter" or "Proposed" in the UI, as in the prototype.

## Interaction layer (Clear Liquid Glass)

`src/interaction/` holds all motion and touch behaviour; components don't animate on their own.

| Module | Role |
| --- | --- |
| `device.ts` | capability detection (hover, touch, reduced motion, standalone PWA, iOS) and `haptic()` (Android vibrate; iOS 18+ through a hidden native switch) |
| `spring.ts` | damped spring integrator; retargeting keeps position and velocity (interruptible) |
| `press.ts` | one delegated pointer listener set: press compression (`scale`), cancel on move/scroll, spring release; never on inputs, sliders or canvases (charts keep their gestures) |
| `transitions.ts` | directional screen transitions via WAAPI on persistent panes (transform/opacity only) |
| `longPress.ts` | touch long-press (420 ms, cancelled by moving) into selection; swallows the click that ends it; mouse uses ⌘/Ctrl/Shift-click instead |
| `swipeTabs.ts` | `v-swipe-tabs="'Row label'"` on the content a row of tabs switches: a sideways swipe selects the next or previous tab by clicking it in the row with that aria-label. Leaves alone the screen edges, pinches, fields and anything with its own sideways gesture (`data-no-tab-swipe` marks more); claims a sideways move so Chrome does not go back in history |
| `history.ts` | Back / edge swipe closes the top dialog (one same-URL history entry per dialog) |
| `features/calendar/monthDrag.ts` | month view drag and drop: a mouse drags after a few pixels, a finger after a short hold (moving first is a scroll); a copy follows the pointer, the day under it lights up, the drop moves the task or event with Undo; Esc cancels |
| `sheetDrag.ts` + `components/ui/SheetGrip.vue` | bottom sheets on phones, spring-driven: grip, header and (when scrolled to the top) the content follow the finger; the scrim fades with the pull; past the close point the grip bends into a chevron with a haptic tick; release speed carries into the spring (close at 30% or a flick, settle back, expand / return to its own height); pulling past full height stretches |
| `components/ui/LiquidIndicator.vue` | the shared selection drop for tab bars and segmented controls (spring x/y/w/h, stretch with speed, optional drag); rAF runs only while moving |

Material tokens (`--glass-filter`, `--edge`, `--spec`, `--press-edge`) come from `theme/engine.ts`; nested glass never stacks a second backdrop filter. Hover styles are wrapped in `@media (hover: hover)` at build time (`postcss.config.js`), so nothing sticks after a tap.

Screens are mounted on first visit and kept (`.pane` + `content-visibility: hidden`), so tab switches never refetch or lose scroll, drafts or input.

## Projects (Timeline tab)

The Timeline tab opens on **Projects**; the workspace **Activity** log is the other half of its
switch. A project (`types.ts` `Project`) holds task ids, note ids (Markdown notes included),
links (GitHub repos / pull requests / issues / commits, or any page; `features/projects/links.ts`
reads a pasted address) and dated progress updates. Projects sync like tasks and notes, in the
document namespace `astra-ws4.projects`. `features/projects/timeline.ts` builds a project's
timeline as a pure function: progress updates, linked tasks added and completed, notes created and
edited, links added, the project's start, and commits on linked repos (read through Aureon's
GitHub endpoints, memory only). Tasks and notes join a project from the project sheet, from
"Add to project…" in their menus, or by creating them there (`NewTaskInit.projectId`).

## Chat tab (AI workspace)

The fifth primary tab. `features/chat/` talks to Aureon only (`services/aiChat.ts` for the SSE
stream, `services/aiWorkspace.ts` for everything else; contract in `docs/ai-workspace-api.md`).
Provider keys stay on Aureon; the browser only sees which providers and models Aureon reports.

- **Panels.** A chat is one `Panel` (provider, model, conversation, stream, cancel, activity) in
  `features/chat/store.ts`. Compare is two independent panels, each with tools off; one failing
  never touches the other. Phones show one Compare panel at a time (A/B tabs); the word
  comparison (`diff.ts`) replaces them while it is open.
- **Feature detection.** A route Aureon doesn't serve yet (404 "Not Found" or 405) is recorded in
  `missing` and the UI says "needs a server update" for that one action; nothing is simulated.
- **Activity.** `components/ui/AIActivityBubble.vue` shows only states derived from real stream
  events; `ActivityPanel.vue` lists those events. No reasoning is invented.
- **Rendering.** `render.ts`: Markdown (notes' `md2html`), code, tables, KaTeX math (lazy chunk)
  and artifact detection. Artifacts open in `ArtifactWorkspace.vue` (versions on Aureon, rollback,
  edit, ask for a change through the chat). Renderers live in `features/artifacts/registry.ts`
  (`registerRenderer`); web content runs only in `SandboxFrame` → `public/sandbox.html` inside
  `sandbox="allow-scripts"` (opaque origin, CSP with no network). Mermaid is a lazy chunk inlined
  into the sandbox only. Generated backend code is never run. Production nginx must serve
  `/sandbox.html` with its own headers (see the API doc); until then the preview says so.
- **Voice.** `features/audio/`: recorder (MediaRecorder + browser speech recognition, continuous),
  Aureon transcription when configured, six correction modes with the original kept beside the
  result; `guardChanges` flags any number, date, time or vocabulary term a correction changed.
- **Tasks and notes.** `ExtractReview.vue`: suggestions from Aureon are an editable review; a day
  is required (never invented), saving twice is a no-op (local idempotency keys).

## Storage Manager (`/storage`, admins only)

`features/storage/`: a full page like `/uikit`, also in the header's More menu for admins. It sits
over the workspace (`route.ts` follows browser history), so tabs and drafts stay mounted. Contract
in `docs/storage-api.md`, service in `services/storage.ts`; mock mode has no storage data.

- **One gate for changes.** Every action goes through `st.request()` → `StorageActionDialog`: plan
  (changes nothing) → impact, blocked items, warnings → password → execute once → poll to the end.
- **Unknown is unknown.** A null size reads "unknown", sorts last and is never counted as 0.
- **Protected items** show a lock and the server's reason and can't be picked. In a duplicate group
  the last copy can't be picked.
- **Previews** load from Aureon; text is fetched as text and rendered as text.
- A 404 on the routes shows "Needs a server update".

## OAuth Callback Inspector (`/oauth/callback`, signed in)

`features/oauth-inspector/`: one redirect address for any OAuth provider, showing what came back.
Independent of every other feature; nothing in it names a provider.

- `capture.ts` is the first import of `main.ts`: the query and fragment move into memory and the
  address becomes the bare path before anything else runs. `index.html` sets
  `referrer: strict-origin`, so asset requests never repeat the address.
- `binding.ts`: starting a request makes a random `state` and keeps only
  SHA-256(session id, state) for ten minutes. A response is accepted once, and only with the same
  signed-in session; otherwise its values are discarded and only the parameter names are shown.
  A link pasted into Start a request keeps the `state` it carries when that is the one open here
  (a tool elsewhere made the link and expects it back); an older one of ours is refused, never
  swapped. The page shows a state's length and an 8-character SHA-256 fingerprint for comparing.
- `params.ts`: every query and fragment parameter, in order. All values are masked except the
  standard public ones (`scope`, `token_type`, `expires_in`, `iss`) and `error…` details.
- Values live in memory: cleared after five minutes, by Clear now, on leaving, reload or sign-out.
- The web server must not log this path's query string: `access_log off` in its nginx location
  (production: `deploy/nginx/spasta-online.conf` in Aureon Agents Assembler). `Cache-Control:
  no-store` on the response shows that location is live.
- Not supported: `response_mode=form_post` (a static page can't receive a POST).

## Formatting notes

- `features/notes/format.ts` (pure): splits text into lines, gives each a label (heading, paragraph,
  list item…) and builds the Markdown from the original words. `sameWords` rejects any result whose
  letters or digits differ. Code, tables, quotes, math and existing lists are kept.
- `formatAi.ts`: Gemini answers only labels ("3 h2"), never text, so Aureon's redaction
  (`[NAME]`) or a reworded sentence can't reach the note. It uses `/api/ai/chat` with
  `provider: google`, no tools and no context, and deletes that conversation afterwards.
- Without Gemini (or when it fails) the same builder runs on labels from rules on the device, and the
  message says so.
- Paste (`MarkdownVisual`): formatting copied from a page is converted (`pasteHtml.ts`), plain lines
  are laid out on the device, then by Gemini for the pasted part only (asked first when Auto is off).
  Each run can be undone and keeps a version.
- While typing (`autoFormat.ts`, visual editor): after a 2.5 s pause, at most every 12 s, paragraphs
  written since the note was opened are labelled by Gemini and reshaped in place by moving their nodes.
  The caret's paragraph is skipped and each paragraph is judged once. `settings.notesAutoFormat`, on by default.

## Writing assistant

`features/writing-assistant/`: one engine (`engine.ts`, Pinia) for every editor that opts in with
`v-writing`. The service (`services/writingAssistant.ts`) calls Aureon's writing endpoint through
the shared `aureon` client (cookie session, CSRF, 401 handling, sign-out cancellation); the mock
adapter is dev/test only. Model output is validated in `validate.ts` (offsets, overlaps, protected
spans from `text.ts`: code, URLs, emails, numbers, dates, Markdown syntax). Adapters: `field.ts`
(input/textarea, mirror layer) and `rich.ts` (contenteditable, CSS Custom Highlight API); both
apply an accepted change through the editor's own input path, so existing saving, sync, logging
and native undo work unchanged. `WritingPopover.vue` (Accept / Dismiss) and `WritingButton.vue`
(check now, rewrites) live in AppShell. Requests: after a typing pause, not during IME
composition, only changed paragraphs near the caret, shared and cached (300 entries), latest
wins, cancelled on unmount and sign-out, 8 automatic checks a minute with backoff on 429/5xx.

`/autocorrect` (near misses like `/autocorrcet` too, or `/correct`) followed by Enter, Tab or a
space, in any field of a task or note: the engine removes the command, checks every paragraph of
every field of that record (ids sharing `kind:id:`) for spelling, grammar, punctuation and
capitalization, applies the fixes last-to-first per field where the paragraph is unchanged, and
toasts "Corrected N mistakes" with one Undo for all. The key listener runs in the capture phase so
a field's own Enter (create the task, new list item) doesn't also run.

## GitHub branches

The Branches pane of the GitHub dialog (`features/integrations/BranchesPane.vue`) shows how many
branches a repository has, a tree or a searchable list, and one branch's details. `branchStore.ts`
reads Aureon's branch list, then the recent commits (50) of up to 40 branches, four at a time, and
`branchTree.ts` works out where each branch forked, which branch it grew from, and how far ahead
and behind the default branch it is. `BranchTree.vue` draws it: the default branch is the trunk,
first-level branches alternate sides (newest forks highest), sub-branches climb off their parent's
limb; it animates growing in and sways slightly (off for reduced motion).

- **Approval outcomes.** Aureon answers an approve with 200 even when the action then failed
  (GitHub refused it): `status: failed` with the reason in `result`. `approvalsService.approve`
  returns the outcome (`executed` / `pending` / `failed` / `invalidated`) and every caller reports
  it; only `executed` is done. The inbox no longer says "Approved" before Aureon answers.
- **Delete is one step.** Aureon gates every branch delete behind an approval that needs the
  password (server policy; the app can't skip it). The confirmation asks for the password and
  `deleteNow` / `deleteManyNow` file the request and approve it in the same action (Aureon allows
  approving your own request), so the branch is gone right away; one password for a multi-select.
  A refused password withdraws the request it just filed. The outcome is always shown: deleted, or
  why not (GitHub's reason, the branch changed). A request left open some other way (approved in
  the inbox, an older version) is checked against `GET /api/v1/approvals/{id}` when the pane opens
  and can be deleted with the password or withdrawn. Password form: `ApproveForm.vue` (its own
  form, nothing kept).
- **Archive** (swipe left on a phone) hides a branch in this app only; it stays on GitHub. Kept in
  the synced setting `ghArchived`, out of the list and the tree (`withoutNodes` re-attaches its
  sub-branches), with an Archived view to bring it back.
- **Where:** the tree (tap a leaf), the list (each row's delete button, or swipe right on a phone,
  opens the confirmation under that row; `BranchCard.vue`), or select several and Delete N. A branch is shown as deleted only
  once Aureon no longer lists it. Default and protected branches, and read-only access, can't
  delete.
- **Create** is hidden: Aureon has no create-branch endpoint (`githubService.canCreateBranch` is
  false in live mode). The pane says so to writers.

## Multi-select (tasks, notes, branches)

One pattern everywhere: a Select tool (or long-press on touch, ⌘/Ctrl-click on desktop, Shift-click
for a range) enters select mode; a header gives Cancel / "N selected" / Select all; a floating glass
bar holds the actions. Tasks: `features/todo/selection.ts`. Notes: `features/notes/selection.ts`
(grid and list, Pin, Archive and Delete, one Undo; task links to deleted notes go with them; the
grid/list choice is kept on the device). Phones: swipe a row (`components/ui/SwipeRow.vue`) left to
archive, right to delete; notes and branches. Archived notes (`archived: true`, synced) live in
the Archived view (filter menu). Branches: select mode in the List view of the Branches pane; only
branches that can be deleted can be chosen, and Delete N asks once for the password and deletes
them all (`deleteManyNow`), reporting any that weren't deleted and why.

## Fitness tab

Sixth main tab (Alt+6), `features/fitness/`. Contract: `docs/fitness-api.md`; design and audits:
`docs/fitness/` (openGym parity matrix, licensing, Aureon design).

- **Data lives in Aureon** (`/api/v1/fitness/*`, per account), never in the workspace document store.
  `api.ts` wraps every endpoint; a missing route shows "needs a server update" (`fitnessServer.missing`),
  never fake data. `store.ts` (Pinia `useFitness`) loads everything with `Promise.allSettled`.
- **Catalogue**: `data/exercises.json` (index, ~18 KB gzipped) and `data/instructions.json` (loaded
  per exercise), generated by `scripts/fitness-catalogue.mjs` from free-exercise-db (Unlicense) at a
  pinned commit. Photos are not shipped (no licence). Custom exercises are `custom:<uuid>`, catalogue
  ones `cat:<id>`.
- **Engine** (`engine.ts`, pure, unit-tested): units, set validation, plan expansion (drop steps,
  supersets, rest after the round), records beaten (never estimated 1RMs, never a first-ever set),
  progression, set numbering. Every statistic comes from logged sets.
- **Active workout**: the session is on Aureon; the screen state (cursor, drafts, rest deadline,
  swaps) is a versioned blob (`PUT /sessions/active/state`, 409 → merge) mirrored to localStorage, so
  a reload or another device resumes. Sets are optimistic with a `client_id` and a pending queue
  flushed on `online`; Finish waits for the queue. The rest timer is a deadline, not a counter.
- **Schedule** links into Calendar (event), Todo (task with the exercises) and Reminders (only with a
  time); unscheduling removes them.
- **Voice / Bubbles**: `voice.ts` parses English, Telugu and Hindi number words deterministically;
  `voiceActions.ts` runs intents. Data-changing intents are proposals in Bubbles.
- **AI** (optional, Aureon's Fitness Agent): off unless the server enables it, the person consents to
  sending fitness data, and the workflow's own switch is on. Every call is listed with model, tokens
  and cost. AI never changes a plan by itself.
- **UI**: `MuscleMap.vue` (own SVG) and `FitChart.vue` (one series, sr-only table) are in /uikit.
- **3D movements** (`three/`, `docs/fitness/3d.md`): `Exercise3DViewer.vue` with `ExerciseModel`,
  `EquipmentRenderer`, `MuscleHighlighter` and `ExercisePlaybackControls`; `engine.ts` (three.js, a
  lazy chunk) caches the figure, clips and equipment from `public/fitness3d/v1` (built by
  `tools/fitness3d/`), renders on demand, pauses when hidden and disposes on close. `registry.ts` +
  `movements.json` (versioned, generated by `tools/fitness3d/families.py`, loaded with the viewer) map
  every catalogue exercise to a clip: 17 hand-made, the rest family clips shared by similar
  exercises; the legend names the movement played. Without WebGL: still frames.

## Learning tab (Learning Studio)

- `features/learning/`: `LearningView` + `LearningToolbar` (lazy chunk), `panels/` (Dashboard,
  History), `dialogs/` (activity, settings, delete), `store.ts`, `api.ts` (Aureon
  `/api/v1/learning`, "needs the update" on an older server), `activity.ts` (the log the orb reads).
- Aureon computes everything from `learning.evidence` (`app/learning/mastery.py`, pure): per-concept
  skills (understanding, recall, application, debugging, problem solving, retention), levels up to
  mastered (needs two different applied problems and a recall ≥ 3 days later) and the ten dashboard
  indicators. Memory Lab cards reschedule with `app/learning/srs.py` (configurable intervals, adaptive ease).
- Shared UI: `components/ui/ThinkingOrb.vue` (Thinking Orbs engine, 13 states, theme tints,
  crossfade, pauses hidden, still with reduced motion) and `components/ui/gauge/` (Gauge UI port).
- Playground (`viz/`): pure simulations build traces of full snapshots; `player.ts` only moves an
  index; `ZoomStage` zooms and pans; `CodePane` keeps the running line in sync; parts are buttons
  that explain themselves and hand off to the Mentor. Each simulation is tested against the real
  engine (Node, `Array.prototype`, the browser's layout).
- Mentor (`mentor.ts`, `speech.ts`, `MentorPanel`): SSE from Aureon `/learning/mentor`, Whisper
  for questions, the device's speech synthesis for answers; sections stay alive (KeepAlive).
- Contract `docs/learning-api.md`; plan, audit and test record `docs/learning/TRACKING.md`.

## Trade journal tab

Eighth main tab (Alt+8), `features/journal/`.

- Trades are Aureon's `/api/finance/trades` rows (`services/trades.ts`), shared with the old ASTRA app;
  nothing is kept in the browser. Aureon stores an exit of 0 for a trade that is still open.
- `engine.ts` is the arithmetic (pure): totals, win rate and day totals from logged trades only. Rows
  carry no currency, so none is shown.
- The Calendar draws the same list (`calendar/items.ts`, kind `trade`): one record, never a copy. A
  trade is not draggable; tapping it opens the same `TradeEditDialog`.

## Places to Visit & trips (Timeline tab)

Third Timeline section (`features/timeline` → `features/places/`), lazy-loaded the first time it
opens, then kept mounted. Contract: `docs/places-api.md`; Aureon: `docs/50-places.md`.

- **Data lives in Aureon** (`/api/v1/places`, `/api/v1/trips`, schema `places`), per account.
  `services/places.ts` wraps every route; a missing route sets `placesServer.missing` and the app
  says "Needs Aureon update". The store (`usePlaces`) loads on first open, re-reads when the page
  becomes visible or comes back online (other devices), never polls, and resets on sign-out.
- **Links**: the app only checks that pasted text looks like a Maps link; Aureon validates,
  follows short-link redirects on an allow-list (SSRF-safe) and resolves the place. A preview is
  shown before anything is saved; duplicates are refused by provider id and by name + distance.
- **Engine** (`engine.ts`, pure, unit-tested): trip days, grouping by day, moving and bulk
  scheduling (positions per day; a moved stop loses its time), local conflict checks,
  haversine estimates, filters/sections, Maps and directions links.
- **Planner**: `Carousel` rows per day + Unscheduled; drag by the handle (`useStopDrag`, pointer
  capture on the handle only, so the row's swipe, page scroll and sheet drag keep their gestures),
  Alt+arrows from the keyboard; `PUT /schedule` with the trip version (409 → reload).
- **Workspace links**: Calendar events and reminders per scheduled stop (ids on the stop, updated in
  place on reschedule), prep to-dos with checklists and linked notes (ids on the trip/place),
  activity log entries (`place_*`, `trip_*`, category `places`).
- **Trip Assistant**: explicit runs only (`POST /trips/{id}/suggest`, AbortController + cancel route),
  gated in Aureon (server switch, consent, per-action switch, budget). The UI shows the request is
  pending, then the run's recorded steps, model, tokens and cost (null = unknown). Suggestions are
  provider-verified proposals; accept sends only the picked keys and days.
- **Voice / Bubbles**: `voice.ts` (English and Telugu), `voiceActions.ts`; adding a place is a
  proposal. Command bar: `/places`, `/trip <name>`.
- **UI**: `components/ui/Carousel.vue` and `PlacePhoto.vue` (reserved aspect ratio, lazy, credit)
  are on /uikit.

## Build & deploy notice

`stores/deploys.ts` follows Aureon's deploy monitor (`/api/v1/github/actions/monitor`, `/deploys/{run}/progress|logs`). The DevOps SSE stream (`/api/v1/devops/stream`) only triggers a re-read; without it the store polls (4 s while active, 30 s idle, 5 min idle with the stream). A 403 hides it for non-admins. Success is shown only for outcome `completed` (health verified). `stores/version.ts` compares the bundle's `__BUILD__` with `/version.json` (emitted by `vite.config.ts`) and offers an update that flushes workspace sync first and reloads once.

## Browser behaviour never changes the app

`interaction/autofill.ts` keeps autofill and password managers to real login fields: every other
`input`/`textarea` (present or added later) is marked do-not-fill, what the person typed is
remembered, and a browser fill (the `:-webkit-autofill` state, or an email address arriving
without a typing input type) is undone. Password prompts are their own forms with a hidden
username field. See `CLAUDE.md` for the full list (clipboard, native controls, page chrome,
gestures, unload).
