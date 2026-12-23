# Places to Visit & trips: Aureon contract

> Implemented in Aureon `claude/places`. The small differences from this draft (cancel by `client_id`, PATCH/duplicate trip return the full trip, a cancelled run answers `status: "cancelled"`, extra fields) are listed in Aureon `docs/50-places.md` § Deviations; the app follows the implementation.

Shared by ASTRA-FRONTEND (`src/features/places/`) and Aureon (`/api/v1/places`, `/api/v1/trips`).
Snake_case on the wire. Every route requires the cookie session; every mutation requires CSRF.
Every row belongs to one account: another account (admins included) gets **404**.

## Storage decision

Places, collections, trips, stops, visits and AI runs live in **dedicated relational tables**
(schema `places`), not in a document store. The reasons:
- uniqueness: one saved place per provider id per account;
- ordered stops per day;
- optimistic versions;
- account cascade deletion;
- queries by date.

Calendar events, tasks, notes and reminders stay in the workspace store. Rows only keep their ids (`calendar_doc_id`,
`reminder_doc_id`, `note_ids`, `task_ids`); the app creates and updates them. Single source of
truth: Aureon for travel data, the workspace for the linked records.

## Conventions

- Creates take a client `client_id`: a replay answers 201 with the stored row (idempotent).
- Updates of places, collections, trips and stops take `version`. On a mismatch the answer is 409
  `stale_version`, with `detail.version` and `detail.current` (the server row).
- Errors are `{"detail": {"code", "message", ...}}`. Codes: `not_found`, `validation`,
  `stale_version`, `duplicate_place` (+`place_id`), `invalid_url`, `unsupported_url`,
  `url_not_allowed`, `resolve_failed`, `provider_not_configured` (+`provider`),
  `provider_unavailable`, `rate_limited` (Retry-After), `places_ai_disabled`, `consent_required`,
  `action_disabled`, `budget_exceeded`, `ai_unavailable`, `cancelled`, `invalid_model_output`.
- Lists answer `{items, total, limit, offset}`.
- Dates are `YYYY-MM-DD`; times are `HH:MM`, local to the trip's `timezone` (IANA).
- **Never invented**: `day` and `time` are null unless the person set them or accepted a
  suggestion with them. Distances and durations computed by Aureon carry `estimate: true` and a
  `method`.

## Shapes

```
PhotoRef { key: str            // opaque, used with GET /places/{id}/photos/{key}
           source: 'google'|'commons'|'upload'
           width: int|null, height: int|null       // for reserving aspect ratio
           attribution: { text: str, author: str|null, author_url: str|null,
                          license: str|null, license_url: str|null } }

Place {
  id: uuid, client_id, name, category: PlaceCategory, categories: str[],
  address: str|null, lat: float|null, lng: float|null,
  maps_url: str|null            // what the person pasted
  canonical_url: str|null       // maps/search/?api=1&query=..&query_place_id=..
  provider: 'google'|'osm'|'manual', provider_place_id: str|null,
  photos: PhotoRef[], rating: float|null, rating_count: int|null,
  opening_hours: { weekday_text: str[], periods: {open:{day,time},close:{day,time}|null}[] } | null,
  website: str|null, phone: str|null, attribution: str|null,   // e.g. "Google Maps", "© OpenStreetMap contributors"
  refreshed_at: ts|null, provider_stale: bool,   // Google content older than its cache window
  notes: str, favorite: bool, pinned: bool, archived: bool,
  visited: bool, last_visited_on: date|null, visit_count: int,
  collection_ids: uuid[], note_ids: str[], trip_ids: uuid[],
  version: int, created_at, updated_at }

PlaceCategory = temple|restaurant|cafe|attraction|museum|park|beach|viewpoint|nature|
                resort|hotel|shopping|nightlife|historic|religious|other

PlacePreview  (resolve/search result; not saved)
 { provider, provider_place_id, name, category, categories, address, lat, lng, maps_url,
   canonical_url, photos: PhotoPreview[] (with a temporary `url`), rating, rating_count,
   opening_hours, website, phone, attribution, duplicate_of: uuid|null, confidence: 'exact'|'nearby'|'parsed' }

Collection { id, client_id, name, icon: str|null, cover_place_id: uuid|null, position: int,
             place_count: int, version, created_at, updated_at }

Trip { id, client_id, name, description, notes, destinations: str[],
       start_date: date|null, end_date: date|null, timezone: str,
       start_location: {name, lat, lng}|null, cover_place_id: uuid|null,
       status: 'planned'|'active'|'completed'|'archived', completed_at: ts|null,
       note_ids: str[], task_ids: str[], stop_count: int, visited_count: int,
       version, created_at, updated_at }

Stop { id, client_id, trip_id, place_id, day: date|null (null = Unscheduled), position: int,
       time: 'HH:MM'|null, duration_min: int|null, status: 'planned'|'visited'|'skipped',
       note: str, calendar_doc_id: str|null, reminder_doc_id: str|null, version, ... }

TripDetail = Trip + { stops: Stop[], places: Place[] (the places the stops use),
                      conflicts: Conflict[] }
Conflict { kind: 'overlap'|'outside_trip'|'closed'|'overfull_day'|'tight_transfer',
           stop_ids: uuid[], day: date|null, message: str }   // deterministic, Python
```

## Routes

| Method | Path | Notes |
|---|---|---|
| GET | `/places/providers` | `{google: {configured, routes_enabled}, osm: {enabled}, attribution: {...}}` |
| POST | `/places/resolve` `{url}` | Validate and follow short-link redirects (allow-list), parse, look up. Answers `{preview: PlacePreview, provider}`. 422 `invalid_url` / `unsupported_url`, 400 `url_not_allowed`, 424 `provider_not_configured` (still returns the parsed name and coordinates in `detail.parsed` so manual creation can be prefilled) |
| POST | `/places/search` `{q, near?: {lat,lng}, radius_km?, limit?}` | Explicit search (no type-ahead): `{items: PlacePreview[], provider}` |
| GET | `/places?archived=&collection_id=&favorite=&visited=&q=&sort=recent\|name\|rating\|visited&limit=&offset=` | |
| POST | `/places` `{client_id, preview?: PlacePreview, manual?: {...}, notes?, favorite?, collection_ids?}` | 409 `duplicate_place` with `place_id` |
| GET / PATCH / DELETE | `/places/{id}` | PATCH: `{version, name?, category?, notes?, favorite?, pinned?, archived?, note_ids?}` |
| POST | `/places/{id}/refresh` | Re-fetch from the provider |
| GET | `/places/{id}/photos/{key}?w=` | 302 to a fresh provider URL (Google `photoUri` fetched on demand; Commons thumb). Never stores Google photo bytes |
| POST / DELETE | `/places/{id}/visits` `{visited_on, trip_id?}` / `?visited_on=` | Visit history |
| POST | `/places/bulk` `{ids, action: archive\|unarchive\|delete\|favorite\|unfavorite\|pin\|unpin\|add_to_collection\|remove_from_collection, collection_id?}` | `{updated: n}` |
| GET / POST | `/places/collections` | |
| PATCH / DELETE | `/places/collections/{id}` | |
| GET | `/trips?status=&limit=&offset=` | |
| POST | `/trips` | |
| GET / PATCH / DELETE | `/trips/{id}` | GET answers TripDetail. PATCH may set `status`; `completed` stamps `completed_at` |
| POST | `/trips/{id}/duplicate` `{client_id, name, start_date?}` | Stops copied; if `start_date` is given, days shift by the same offset, otherwise every stop becomes unscheduled |
| POST | `/trips/{id}/destinations` `{client_id, place_id?, preview?, day?, time?, duration_min?}` | Adds a saved place, or saves a preview and adds it |
| PATCH / DELETE | `/trips/{id}/destinations/{stop_id}` | `{version, day?, time?, duration_min?, status?, note?, calendar_doc_id?, reminder_doc_id?}` |
| PUT | `/trips/{id}/schedule` `{version, stops: [{id, day, position, time?, duration_min?, status?}]}` | Bulk reorder or move: the trip's `version` guards the order. Answers TripDetail |
| GET | `/trips/{id}/route?day=` | Legs between consecutive stops: `{legs: [{from_stop, to_stop, distance_km, travel_min, estimate: true, method: 'haversine'\|'google_routes'}], order_suggestion: uuid[]}` (deterministic nearest-neighbour + 2-opt) |
| GET / PUT | `/trips/ai/preferences` | `{enabled_globally (server), consent, actions: {<action>: bool}, model: 'fast'\|'capable', budget: {spent_usd, limit_usd}}` |
| POST | `/trips/{id}/suggest` `{client_id, action, instructions?, day?, radius_km?, model?}` | One suggestion run, synchronous. Answers SuggestionRun |
| POST | `/trips/{id}/suggest/{run_id}/cancel` | Cancelled between steps; a model call in flight is not interrupted |
| GET | `/trips/{id}/suggestions` | Past runs, newest first |
| POST | `/trips/{id}/suggestions/{run_id}/accept` `{items: [{key, day?, time?}]}` | Saves the verified places and adds them as stops. Only items the person picked; `day` and `time` only as sent. Answers TripDetail |
| GET | `/places/export` · DELETE `/places/data` `{confirm: "delete all my places"}` | |

## AI suggestion runs

```
SuggestionRun { id, trip_id, action, instructions, status: 'running'|'succeeded'|'failed'|'cancelled',
  ai_used: bool, ai_reason: str|null, ai_required: bool, model: str|null,
  input_tokens: int|null, output_tokens: int|null, cost_usd: number|null,   // null = unknown
  duration_ms: int, error: str|null, correlation_id: uuid, run_id: uuid|null,
  steps: [{key, kind: 'python'|'ai'|'provider', status, duration_ms, note}],
  review: str|null,           // review_itinerary only
  suggestions: Suggestion[], unverified: {name, reason}[], created_at }

Suggestion { key, verified: true, preview: PlacePreview, reason, relevance,
  suggested_day: date|null, suggested_window: {start,end}|null,   // null when the schedule can't support one
  distance_km: number|null, travel_min: number|null, estimate: true, accepted_stop_id: uuid|null }
```

Actions:
- `missed_places`
- `nearby`
- `hidden_gems`
- `temples`
- `food` (restaurants and cafés)
- `family`
- `review_itinerary`
- `optimize_order`: Python only, never calls AI
- `closed_alternatives`
- `conflicts`: Python only
- `fill_days`
- `custom` (instructions required)

Pipeline:
1. Python loads the trip.
2. The provider gives candidates (Google Nearby or Text Search, or Overpass/Nominatim).
3. Python filters them: already saved, already in the trip, distance, closed.
4. AI ranks them and explains why, choosing only candidate keys, plus extra names.
5. The provider verifies the extra names.
6. Python proposes days and time windows: only inside the trip's dates, only into free time; otherwise null.

Gates before any model call, in order:
1. `PLACES_AI_ENABLED`;
2. agent not paused;
3. consent;
4. the action's switch;
5. rate limit;
6. budget > 0.

Tokens and cost are null when unknown, never 0.

## Provider rules (summarised in `docs/places/providers.md`)

- **Google:**
  - Store `place_id` indefinitely. Other Google content is cached at most 30 days: it is refreshed, otherwise `provider_stale` is set and coordinates are cleared.
  - Google photo bytes and `photoUri` are never stored.
  - Show "Google Maps" attribution and each photo's `authorAttributions`.
- **OSM:**
  - Nominatim is limited to 1 request per second across the whole app (Redis lock), with an identifying User-Agent and no type-ahead.
  - Show "© OpenStreetMap contributors".
- **Commons:** store file name, author and licence; show the credit.
- **Short links:** only the `Location` header of an allow-listed host is read, and redirects are not followed blindly. The Maps HTML is never fetched.
