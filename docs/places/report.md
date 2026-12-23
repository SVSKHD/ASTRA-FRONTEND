# Places to Visit & AI Trip Planner: report

Status on 2026-12-23:
- **Frontend:** ASTRA-FRONTEND `feature/astra-places` (on dev02 `16287a8`).
- **Backend:** Aureon `claude/places` (on main `9d1edb2`).
- Both are draft PRs. **Not merged, not deployed.** The backend must go first; the review must cover provider configuration and the results below.

## 1. What was built

The **Timeline tab** has three sections: Projects, Activity and **Places**. There is no seventh tab. Places loads the first time it opens, then stays mounted, so each section keeps its own state and scroll position.

| Area | What it does |
|---|---|
| Dashboard | A paste-a-Google-Maps-link box. Carousels: upcoming trips, saved places, favourites, collections, visited, not in a trip yet, past trips. Search, filters (type, collection, archived), sort, pinning, grid and list views, multi-select (favourite, collection, pin, archive, add to trip, delete). Real states: empty, loading, offline, error, "Needs Aureon update", provider not configured. Only real saved records. |
| Link import | Standard place URLs, `maps.app.goo.gl` short links, `goo.gl/maps`, `?q=` coordinates and `query_place_id` links. Aureon validates the link and follows redirects server-side. There is always a **preview before saving**, and duplicates are refused. Search and manual entry are available too. When no provider can describe the place, the manual form is prefilled from the link. |
| Place dialog | Swipeable photo gallery with the credit each provider requires. Category, address, rating and hours (only when verified). Your notes, favourite and visited status, collections, linked notes. Add to trip, schedule a visit, open in Maps, directions, refresh, archive, delete. Phones get the bottom sheet with its drag behaviour. |
| Trip planner | Name, destinations, dates or flexible dates, description, notes, starting place, cover. One carousel per day plus **Unscheduled**. Stops can be dragged by a handle, moved with Alt+arrows or via a menu, and edited inline (time, duration, status, note). Bulk scheduling, conflict warnings, estimated legs, an order optimiser (arithmetic only), and a route link to Google Maps. Trips can be duplicated (days shift, or everything becomes unscheduled), completed and kept in history. **No date or time is ever invented.** |
| Trip Assistant | Runs only on an explicit tap, choosing from 10 actions plus your own question. Preferences, a day, a radius and the model tier can be set. While running, the app shows only that a request is pending and offers Stop. Afterwards it shows the real steps, model, tokens and cost; unknown stays "unknown". Suggestions are carousels of provider-verified places with reason, relevance, suggested day and time window, and labelled distance estimates. Pick one, several or all; unverified names are listed separately and can't be added. |
| Workspace | Calendar events per scheduled visit; rescheduling moves the linked event and never duplicates it. Reminders at visit times, preparation to-dos with checklists, linked notes, Activity-log entries for trips and places, `/places` and `/trip <name>` in the command bar, and Bubbles/voice commands in English and Telugu. Adding a place by voice is confirmed first. |

New shared components: `components/ui/Carousel.vue` and `features/places/PlacePhoto.vue`, both on /uikit.

## 2. API and database (Aureon)

Full contract: `docs/places-api.md`; implementation and deviations: Aureon `docs/50-places.md`.

### Migration and data

- **Migration `0045`** (after 0044) creates schema `places`.
  - Tables: places, collections, collection memberships, visits, trips, stops, suggestion runs, AI preferences.
  - Every row carries `user_id` with cascade delete. Composite keys ensure a stop, visit or membership can never point at another account's rows.
  - The downgrade refuses while any row exists.
  - The `ai.usage` budget check now accepts `places`.
- **Storage decision:** relational tables, not the document store. That gives uniqueness per provider id, ordered stops per day, optimistic versions and cascades. Calendar, Todo, Notes and Reminders stay in the workspace store; trips and stops keep only their ids.

### Routes

- 25 routes under `/api/v1/places` and `/api/v1/trips`.
- Cookie session plus CSRF on writes. Another account, admins included, gets 404.
- `client_id` makes writes idempotent; a version mismatch answers 409 `stale_version` with the server's copy.
- Rate limits on resolve, search and export.

### Typed client

The app now calls typed endpoints. `src/api/openapi.json` and `schema.d.ts` were regenerated from this backend: 420 paths, none removed.

### Contract deviations

The app already handles all 16, listed in `docs/50-places.md`. The ones that mattered for the app:
- Cancel takes the run's `client_id`.
- PATCH and duplicate trip return the full trip.
- A cancelled run answers with `status: "cancelled"`.

## 3. Plugins, workflows, Observatory

- **8 built-in `places.*` plugins** (pure Python, registered and tested): Maps URL parsing, normalisation and duplicate detection, distance and travel estimates, ordering, conflict detection, opening-hours checks, candidate filtering and scoring, and day/time-window suggestions.
- Aureon's plugin sandbox forbids network and AI, and workflows only run asynchronously in the worker. So resolution, providers and AI live in services that call the same pure functions. No workflow version is registered; the reasons are documented.
- **Observatory:** each suggestion run is recorded as a run owned by the person, with one step per Python, provider or AI step, plus events.
  - The AI call is bound to that run and step with purpose `human_reasoning`, necessity `user_requested`, category `workflow`.
  - The owner sees tokens and cost; unknown stays null. Another user gets 404.
  - A daily job fails runs stuck for over 15 minutes.
- A SSRF-safe HTTPS helper was factored out into `app/core/safe_http.py`. Music's fetcher now uses it, with its behaviour unchanged.

## 4. AI usage and cost controls

### Gates

Before any model call, Aureon checks, in order:
1. `PLACES_AI_ENABLED` is on (default off).
2. The agent isn't paused.
3. The person has given consent.
4. That action's switch is on (all default off).
5. The per-minute rate.
6. The `places` budget is above 0 (it defaults to 0, so nothing is sent).

`optimize_order` and `conflicts` never call a model. No routine CRUD calls a model.

### Model and data

- The model is the configured fast model by default; the "More capable" tier is used only when the person picks it.
- Only place names, categories, days and coarse coordinates are sent. Notes are never sent, except instructions the person types.

### Pipeline

1. **Python:** load the trip.
2. **Provider:** fetch candidates.
3. **Python:** filter them.
4. **AI:** rank and explain, choosing only from candidate keys.
5. **Provider:** verify any extra names.
6. **Python:** fit suggestions to days and time windows inside the trip's dates and free time.

### Tokens spent building this

None. No model was called in testing: the backend's AI tests stub the gateway, and the stand-in server used for browser tests returns recorded shapes.

## 5. Providers: configuration and expected costs

From `docs/places/providers.md`. The official terms pages couldn't be fetched from the build sandbox, so **verify them before enabling**.

### Google Places API (New)

- Used only when `GOOGLE_MAPS_API_KEY` is set in Aureon's `.env` (Places settings are `.env` only; see Aureon `docs/50-places.md`).
- Enable "Places API (New)", plus "Routes API" only if you turn on `PLACES_ROUTES_ENABLED`.
- Caching rules followed:
  - `place_id` is kept indefinitely;
  - other Google content is kept at most 30 days, after which it is refreshed or cleared by the cleanup job;
  - Google photo bytes and `photoUri` are never stored.
- "Google Maps" attribution and photo author credits are shown.
- **Expected cost:** about $0/month for one person saving about 50 places and running about 20 assistant runs a month, since everything stays within the free monthly usage caps. Worst case under $10/month. A billing account is required. Set a budget alert and quotas in Google Cloud.

### Free fallback: OpenStreetMap and Wikimedia Commons

- Nominatim (OpenStreetMap) and Wikimedia Commons, no key.
- 1 request/second across the whole app.
- An identifying User-Agent, set with `NOMINATIM_USER_AGENT` and a contact.
- "© OpenStreetMap contributors" is shown, and Commons author and licence are shown.
- No ratings or reliable hours.

### Trip Assistant

Costs follow your Claude pricing. Each run is a single fast-model call, and runs are listed with their cost.

## 6. Tests and results (all actually run)

| Check | Result |
|---|---|
| App type check | clean |
| App unit tests | 348 passed (54 files). Places: engine 11, voice 15, Bubbles 1. |
| Places browser test against the contract stand-in, on desktop (dark), iPhone 16 (light) and a 320 px phone | 155 / 155 |
| Same app against the **real Aureon backend** (Postgres + Redis, migrations 0044→0045, real sign-in, same-origin proxy) | 13 / 14. The miss was the test's text check: the server had cleared the time correctly, and the kept duration showed instead of "No time set". |
| Existing browser suites (uikit, six tabs, select, swipe, grip, motion, checklist, deletes, notes select, link field, key edit, writing, WYSIWYG, autocorrect, branch delete) | all pass |
| Fitness end to end | 78 / 78 |
| Aureon: Places unit, DB and AI tests, plus related suites | 978 passed |
| Aureon: full suite without a DB | 2416 passed, 0 failed |
| Aureon: lint, typecheck, migration up/down | clean |

### What the stand-in browser test covers

- **Link import:** short and standard links; another host, a userinfo trick and a directions link, all rejected; duplicate import; provider not configured, which falls back to manual entry.
- **Dashboard:** search; collections; favourites; carousels snap sideways while vertical scrolling stays with the page; photo boxes reserved before load; multi-select archive; list view.
- **Trips:** a trip with dates; places added to a day and to Unscheduled; no invented times; overlap conflict.
- **Calendar:** publish to Calendar, then reschedule without a duplicate event.
- **Moving stops:** drag and drop by handle; keyboard moves between days.
- **Trip Assistant:** off on the server, so nothing is sent; runs show model, tokens and cost; unknown tokens stay unknown; verified suggestions; adding two picked; cancel adds nothing.
- **Elsewhere in the app:** Activity log entries; state kept when switching sections; `/trip` command; no requests while Places is closed; no page errors.

### Against the real backend

- Malicious link refused.
- OpenStreetMap blocked by the sandbox's egress, so 424 and the prefilled manual form appeared.
- Place and trip saved; time and duration persisted; unscheduling cleared the time on the server.
- Assistant reported off.
- No 5xx, no page errors.

### Bugs found by these tests and fixed

- Carousel cards rendered as list rows (a class-name collision).
- Day headers said "Tue Tue".
- The trip sheet slid sideways at 320 px.
- Toolbars overflowed on narrow phones.
- The planning engine was pulled into the main bundle.

### Performance

- Main bundle +2.4 KB gzipped. That is the voice parser and startup wiring; everything else is lazy. The Trip dialog is 13.8 KB gzipped and the dashboard 5.4 KB.
- Nothing loads and nothing polls until Places is opened. While it's closed there are zero requests (tested).
- Photos are lazy, with reserved aspect ratios (no layout jump).

### Screenshots

- `places-desktop.jpg` and `places-phone.jpg` in the repo root (before: Timeline Projects; after: Places screens).
- Full set: the test run's `places/after`.

## 7. Known limitations

### Providers

- No real Google key or provider was exercised; every provider call in tests is mocked or blocked.
- Terms and prices must be checked before enabling.

### Not built

- No change feed or tombstones for sync: other devices refresh when the page becomes visible or comes back online.
- No uploaded photos.
- Distances are straight-line estimates unless Google Routes is turned on.
- The route overview is a Google Maps link, not an embedded map.
- The Trip Assistant's run screen shows the result after the run; there are no live step updates (Aureon answers once).

### Behaviour notes

- A model call already sent finishes even when the run is stopped. Its cost is recorded.
- Telugu voice phrases cover the listed commands only.

## 8. Deploy and rollback

### Deploy, in order

1. Review and merge the **Aureon** PR. The poller deploys it and runs migration 0045.
   - Leave `PLACES_AI_ENABLED` off and the `places` budget at 0 until you want the assistant.
   - Optionally add `GOOGLE_MAPS_API_KEY`.
   - Set `NOMINATIM_USER_AGENT` with a real contact.
   - Check that `GET /api/v1/places/providers` answers 200 when signed in.
2. Merge the **app** PR into dev02.
   - If the app arrives first, Places says "Needs Aureon update".

### Rollback

- **App:** revert the dev02 merge. The Timeline goes back to two sections; data stays in Aureon.
- **AI only:** turn `PLACES_AI_ENABLED` off.
- **Aureon:** revert the PR. The downgrade refuses while places rows exist, so no data is lost by accident. To remove the data: use "Delete all places and trips" per person, then downgrade.
