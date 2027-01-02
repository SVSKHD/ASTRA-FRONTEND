# Working on Astra (dev02)

## Browser behaviour must never change the app

The browser, its autofill, password managers and OS features are guests. They must not put
data into app fields, change layout, or decide what the app shows.

- **Autofill / password managers** only touch real login fields: the sign-in screen and the
  password prompts (`ReauthDialog`, the approvals inbox). Each prompt is its own `<form>` with a
  hidden `autocomplete="username"` field holding the account email, so password managers never
  look for "the nearest text box". `interaction/autofill.ts` (installed in `main.ts`) marks every
  other field "do not fill" and undoes any fill that still happens. New fields need nothing
  extra; a field that really should accept autofill uses a login `autocomplete` value or
  `data-allow-autofill`.
- **Clipboard** writes happen inside the tap. When the value comes from the network, start the
  write in the tap with a promise (`lib/clipboard.ts`), as iPhone Safari requires.
- **Native controls** (iOS date/time inputs) are constrained by app CSS (`min-width: 0`), never
  left to size themselves.
- **Page chrome** (Safari's status-bar strip, theme-color, overscroll) follows the app theme
  (`stores/theme.ts`), never the browser default.
- **Gestures** belong to the app only inside the app's own controls; vertical scrolling,
  pinch-zoom and the screen-edge back swipe stay with the system. One exception, as on iOS: a
  bottom sheet takes a pull-down that starts while its content is scrolled to the top
  (`interaction/sheetDrag.ts`); mark content that must keep its own gesture `data-sheet-nodrag`.
- **Page unload** must not lose work: deletes are sent with `keepalive` and remembered on the
  device until Aureon confirms them (`stores/workspaceSync.ts`).

## Other rules

- Production shows only real Aureon data: no fixtures, mock values or placeholders.
- Tests never depend on the current date (CI runs every day); use relative dates or a day that
  can't be today.
- Secrets (key values, passwords) are never stored in the browser or logged; the activity logs
  record key names only.

## Writing assistant

Spelling, grammar and rewrite suggestions (`features/writing-assistant/`), from Aureon's writing
endpoint: Claude through Aureon's gateway, no tools, no conversation (`docs/writing-assistant-api.md`).
Aureon does not serve that endpoint yet; until it does the app says "Not available on this Aureon
server" and never fakes it.

- **Nothing changes without approval.** A response, opening the popover, Dismiss and closing never
  touch the text. Accept applies exactly one suggestion, after re-checking that its paragraph is
  unchanged; Undo reverts only that change. Never apply a suggestion automatically.
- **`/autocorrect` is the one bulk approval.** Typed by the person (then Enter, Tab or space) in a
  field of a task or note, it removes the command and applies every spelling, grammar,
  punctuation and capitalization fix (never clarity or rewrites) in all fields of that one record,
  each re-checked against the text it was found in; one Undo reverts them all. Only while the
  assistant is on. Nothing else may apply suggestions in bulk.
- **Explicit opt-in per editor** with `v-writing="{ id }"` (unique id per field). Never on passwords,
  keys, auth codes, search, URLs, emails, numbers, dates and times, trading or code editors (the
  directive refuses those types and anything inside `data-no-writing`).
- **Decoration only.** Underlines are a mirror layer (inputs, textareas) or the CSS Custom Highlight
  API (contenteditable). Suggestion markup must never reach saved HTML or Markdown.
- **Privacy.** Off by default; "while I type" is a second opt-in. Send only the paragraph being
  checked, never other records, ids or metadata. Do not log the text.
- Offsets: the server speaks Unicode code points, the app UTF-16; convert, then re-check `original`.

## Formatting notes

- Format changes layout only, never a word: AI answers labels per line (`features/notes/formatAi.ts`),
  the app builds the Markdown and `sameWords` must pass. Never insert AI-written text into a note here.
- Auto-format (`notesAutoFormat`, **on by default**, owner decision 2027-01-02) sends what is typed or
  pasted in a note to Gemini; the Auto chip and Settings turn it off. Text that was already in a note is
  sent only when Format is pressed. Never touch the line with the caret, and never redo a layout the
  person undid. Say whether Gemini or this device did it, and offer Undo.

## AI workspace (Chat tab)

Architecture in ARCHITECTURE.md, contract in `docs/ai-workspace-api.md`.

- Only Aureon talks to AI providers; keys never reach the browser. Offer only providers and models
  Aureon reports as configured; never simulate one that isn't.
- Activity shows real stream events only. Never fabricate reasoning, progress or results.
- Corrections, translations and extractions are proposals: the person reviews and accepts. Keep
  the original; flag changed names, numbers and dates (`guardChanges`); never invent deadlines.
- Generated web content runs only in `SandboxFrame` (no `allow-same-origin`, no network).
  Never execute generated backend code.
- A missing Aureon route shows "needs a server update" for that action; never fake success.

## Fitness tab

Architecture in ARCHITECTURE.md, contract in `docs/fitness-api.md`.

- Every number comes from logged sets: no estimated 1RMs, no sample data, no "record" for a first
  set. A missing Aureon route shows "needs a server update".
- Fitness records go to an AI provider only with the person's consent and the workflow switched on;
  AI suggestions never change a routine or schedule without approval. No medical, diet or rehab advice.
- No exercise photos (free-exercise-db images are unlicensed); no openGym code or media (AGPL,
  proprietary media). The body map is our own SVG.
- **3D movements** (`features/fitness/three/`, docs in `docs/fitness/3d.md`): only our own assets,
  built in Blender by `tools/fitness3d/`. Muscles always come from the exercise's catalogue entry;
  never show activation intensities. Every catalogue exercise has a movement (`families.py` maps it,
  the build fails otherwise): a hand-made clip, or a family clip shared by similar exercises. The
  viewer always names the movement it plays, so a shared one is never passed off as the exercise's
  own. Held hands and feet stay within 1 cm (`three.test.ts`). three.js stays in the lazy `engine`
  chunk; the mapping loads with the viewer; the viewer renders only while something moves, stops when
  hidden, frees everything on close and falls back to still frames without WebGL.

## Learning tab (Learning Studio)

Contract in `docs/learning-api.md`, status and plan in `docs/learning/TRACKING.md`.

- Every score is computed by Aureon from recorded, checked answers (`evidence`); never from time
  spent or lessons opened, never estimated, never stored in the browser. No evidence → the gauge
  says "No evidence yet" (never 0%). The client never sends a skill: the activity decides it.
- A section appears in the toolbar only once it works end to end; a language is "supported" only
  with its curriculum, runtime and assessments tested. No placeholder lessons.
- The Thinking Orb shows only real activity (`activity.ts`: requests, AI calls, voice, runs,
  checks); its panel says why each ran, whether AI was used and, only when reported, model and
  tokens. Never invent or display model reasoning. Pass `paused` when its screen is hidden.
- Thinking Orbs: import only `thinking-orbs/engine` (never the React component). Gauge UI is a
  Vue port in `components/ui/gauge/` (licence kept); feed it measured values only.
- AI in Learning is off until the person turns it on; learner code never runs in the API process.
- Playground simulations are pure traces checked against the real thing (Node for the event loop,
  `Array.prototype`, the browser's layout); a new simulation needs that check before it is listed.
  Say what a simulation does not model. 2D first; 3D only where it explains more.
- The mentor: Exam mode gives no help (and Aureon refuses before any model call); Practice gives one
  hint at a time, never the full solution. Spoken answers use the device's voices only; a language
  without a voice is stated, never read by another language's voice. The mic is open only while the
  orb says Listening (never while the mentor speaks); Stop / Esc interrupts speech and the request.
- Courses (`features/learning/courses/`): the catalogue is a taxonomy, never content. Nothing is
  studied before the person approves the syllabus and publishes lessons that passed the checks;
  say what is partial, failed or not runnable. Generated code runs only in the sandbox frame
  (`courses/runner.ts`), never in the app or on Aureon; code that can’t run here is a worked example and
  never graded. Show job steps, provider, model and tokens as Aureon reports them. Keep concept ids
  stable through edits and revisions.
- Ready courses are Aureon's course packs only (checked, executed at build); never list a course as
  available without published lessons. A language is "runs here" only with a verified runtime
  (JavaScript; TypeScript by stripping types). Building logs live in the Course building dialog,
  not in the reading area.
- Thinking Orbs keep the library's own ink on their contrast plate; tint only outcomes and the
  provider. Chat's AIActivityBubble is the same orb; never replace it with CSS dots.

## Trade journal tab

Architecture in ARCHITECTURE.md, code in `features/journal/`.

- Trades are Aureon's finance trades; the Calendar shows the same records, never copies.
- Every figure comes from logged trades: no sample trades, no assumed currency, no estimated profit.
  A missing Aureon route shows "aren't on this server yet".

## Places to Visit & trips (Timeline → Places)

Architecture in ARCHITECTURE.md, contract in `docs/places-api.md`.

- Real saved records only: no sample places, ratings or hours. Ratings, reviews and opening hours
  appear only when the provider gave them; distances and travel times are labelled estimates.
- Never invent a date or time: places without a day stay under Unscheduled; moving a stop to
  another day clears its time.
- Provider keys (Google) stay in Aureon; the browser loads photos through Aureon's photo route.
  Show the provider attribution and each photo's credit. No scraping, no stored Google photos.
- The Trip Assistant runs only when the person taps an action; suggestions are verified with the
  place-data provider and stay proposals until added. Show real run data (model, tokens, cost; unknown
  stays unknown). Ordering and conflicts are arithmetic, never AI.
- Calendar events and reminders made from a trip are linked by id and moved on reschedule, never
  duplicated. No polling and no AI while Places is closed.

## Profile (/profile)

Contract in `docs/profile-api.md` (Aureon docs/53-profile.md), code in `features/profile/`.

- `/profile` is public and sits outside the sign-in gate. Visitors get only the published document
  after Aureon's `public_view()`: privacy is enforced by Aureon, never by hiding things in the app.
  The owner (admin) edits the draft in place, previews it through Aureon and publishes.
- One record per thing: portfolio cards and the timeline draw the same `entries` by id. Never copy
  an entry into a section.
- Never invent a date, metric or achievement. Entries without a start date are "Not dated yet",
  never placed. The old profile's `[Role]`-style placeholders are dropped, not shown.
- Every edit is saved to Aureon right away; the status says Saving / Saved / Not saved from the real
  response. Nothing is kept in browser storage; leaving with unsaved work asks first.
- GitHub activity and learning progress appear only once Aureon serves them (contracts in the doc).

## UI

- **Before any UI work, open `/uikit`** (signed in; `/ui` redirects there): Spasta's design system
  — themes, tokens, type, every form element and shared component, live, with usage, source and
  the **component map** (where each component, global class, directive and UI call is used, built
  from the source by `component-map.ts`). Reuse what exists; a new shared component goes into
  `components/ui/` and onto that page (`features/uikit/UiKitPage.vue`) in the same change.
  `component-map.test.ts` fails the build on a browser `<select>`, native checkbox / radio or
  `window.prompt` / `confirm`.
- **Keyboard:** every row of tabs takes `v-roving` (← → / Home / End, one tab stop); the main tabs
  open with Alt+1…8.
- **Swipe:** the content a row of tabs switches takes `v-swipe-tabs="'<the row's aria-label>'"`; no arrow
  buttons to reach tabs. A gesture of its own inside it is marked `data-no-tab-swipe`.
- Panel radius is `rounded-r1` (also `rounded-r2`, `rounded-r3`). Never `rounded-r`: that is
  Tailwind's "right side only, 4px" and squares the right corners.
- Polish on top of the existing design; don't restyle it. Prototype-only text (hints for the
  mock adapter) never shows in production.
- **Every form element is the app's own, non-negotiable.** No `<select>` (use `MenuSelect`), no
  native checkbox or radio (use `CheckBox`, `SegmentedControl`), no `window.prompt` / `confirm`
  (inline edit, `MiniDialog`). Buttons, fields and chips use the global classes in
  `styles/main.css` (`.btn .btn-primary .btn-quiet .btn-danger`, `.icon-btn`, `.field`, `.chip`,
  `.label`); never redefine those names in a scoped style. Dialogs are `GlassDialog` /
  `MiniDialog` through `DialogHost`, never a hand-made overlay. Cosmetic changes must match the
  rest of Spasta exactly.
