# AI workspace API (Aureon) — contract

The routes ASTRA's AI Chat, Compare, Voice, Tasks/Notes extraction and Artifacts use. Existing
`/api/ai/*` behaviour is unchanged unless stated. All unsafe methods need the session cookie and
`x-csrf-token` (CsrfProtected); every route is owner-scoped (another user's id answers 404).
Errors: `{"detail": {"code", "detail"}}`. Status of each item: **existing** or **new (Aureon PR)**.

## Providers and models — new

`GET /api/ai/providers` (Current)

```json
{
  "default": {"provider": "anthropic", "model": "claude-opus-5-5"},
  "fast": {"provider": "anthropic", "model": "claude-haiku-5-5"},
  "providers": [
    {"id": "anthropic", "name": "Claude", "configured": true, "reason": null,
     "tools": true, "vision": true,
     "models": [{"id": "claude-opus-5-5", "name": "Claude Opus 5.5", "input_usd_per_mtok": "5", "output_usd_per_mtok": "25", "default": true}]},
    {"id": "google", "name": "Gemini", "configured": false, "reason": "GEMINI_API_KEY is not set", "tools": false, "vision": true, "models": []},
    {"id": "openai", "name": "GPT", "configured": false, "reason": "OPENAI_API_KEY is not set", "tools": false, "vision": true, "models": []}
  ],
  "transcription": {"configured": false, "reason": "WHISPER_URL is not set", "languages": ["en", "te", "hi"]}
}
```

- A model is listed only if the provider reports it (models probe, cached) **and** it has a price
  (built-in table or `AI_MODEL_PRICES`). Unpriced models are never called (existing rule).
- `configured: false` providers are shown, never simulated; `reason` is fixed text (no secrets).
- Gemini and OpenAI answer text only (no tools) in this version.

## Chat — existing, extended

`POST /api/ai/chat` (CsrfProtected, rate limited) — `ChatIn` gains optional fields:

| field | type | meaning |
| --- | --- | --- |
| `provider` | `"anthropic" \| "google" \| "openai"` | default `anthropic`; a conversation keeps the provider it started with (409 `provider_mismatch` otherwise) |
| `model` | string | must be listed by `/api/ai/providers` for that provider (422 `model_not_available`) |
| `tools` | `"auto" \| "none"` | default `auto`; `none` offers no tools (Compare mode, no duplicate writes). Non-Claude providers are always `none` |
| `turn_id` | uuid | client-generated; used by cancel; a repeated `turn_id` answers 409 `duplicate_turn` |

SSE events (additions in bold):

- `meta {conversation_id, agent, **turn_id, provider, model**}`
- `text {delta}`
- `tool {name, status, **id, summary, latency_ms**}` — **status `running` is sent when a tool starts**
- `approval {id, action, summary}`, `suggestion {kind, fields}` (existing)
- `done {conversation_id, message_id, cost_usd, steps, stop_reason, approvals[], text, **provider, model, input_tokens, output_tokens, latency_ms**}`
- **`cancelled {conversation_id, message_id, text}`** — the partial answer was saved with status `cancelled`
- `error {code, message}`

`POST /api/ai/chat/{turn_id}/cancel` — **new** (CsrfProtected) → `202 {"cancelled": true|false}`.
Stops the model stream, saves the partial assistant message (`status: "cancelled"`), settles usage.
Closing the SSE connection alone still does not cancel (existing behaviour).

## Conversations — existing, extended

- `GET /api/ai/conversations?limit&offset&q&archived=false|true|all` — `q` searches titles and
  message text (case-insensitive); default `archived=false`. Items gain `provider, model,
  archived_at, forked_from {conversation_id, message_id} | null, message_count`.
- `GET /api/ai/conversations/{id}` — messages gain `model, provider, status`.
- **`PATCH /api/ai/conversations/{id}`** `{title?, archived?, model?}` → `ConversationOut`.
- **`DELETE /api/ai/conversations/{id}`** → 204 (messages, usage links and attachments references go with it).
- **`POST /api/ai/conversations/{id}/fork`** `{message_id, include: "before" | "through"}` →
  `ConversationOut` of a new conversation holding a copy of the history up to (excluding, or
  including) that visible message. Edit a message = fork `before` it, then send the edited text;
  regenerate an answer = fork `before` the user message that produced it, then resend that text;
  branch = fork `through` any message. History is never edited in place.

## Fast text intelligence — new (fast model, chat budget, CsrfProtected, rate limited)

`POST /api/ai/correct`

```json
{"text": "…≤8000 chars", "mode": "correct|refine|structure|summarize|professional|translate",
 "target_language": "en|te|hi|null", "language_hint": "en|te|hi|mixed|null",
 "vocabulary": ["Astra", "Aureon", "XAUUSD"]}
```
→ `{"text": "…", "mode": "correct", "notes": ["…"], "model": "…", "cost_usd": "0.0004"}`.
Never changes names, dates, numbers, technical terms or meaning; `vocabulary` terms are kept
exactly. `structure` answers Markdown.

`POST /api/ai/extract`

```json
{"text": "…≤20000 chars", "source": "voice|message|conversation|audio|document|selection|artifact",
 "today": "2026-12-22", "timezone": "Asia/Kolkata",
 "projects": [{"id": "p1", "name": "Astra"}], "vocabulary": ["…"]}
```
→
```json
{"tasks": [{"title": "…", "description": "…", "project_id": "p1|null", "checklist": ["…"],
            "date": "YYYY-MM-DD|null", "time": "HH:MM|null", "tags": ["…"],
            "reminder": {"date": "…", "time": "…"} | null, "depends_on": [0], "source_quote": "…"}],
 "notes": [{"title": "…", "markdown": "## Summary …"}],
 "questions": ["When should the Jenkins migration be done?"],
 "model": "…", "cost_usd": "…"}
```
Dates, times and reminders only when the text states them (relative dates resolved against
`today`); otherwise null plus a question. Nothing is written: the browser shows a review panel
and saves through its own task/note services (the workspace rule).

## Artifacts — new (owner-scoped)

- `GET /api/ai/artifacts?conversation_id&limit&offset` → `Page[ArtifactOut]`
- `POST /api/ai/artifacts` `{kind, title, language?, content, conversation_id?, message_id?}` → `ArtifactOut` (version 1)
- `GET /api/ai/artifacts/{id}` → `ArtifactOut` + `content` (current) + `versions [{version, created_at, source, note, size}]`
- `GET /api/ai/artifacts/{id}/versions/{version}` → `{version, content, …}`
- `POST /api/ai/artifacts/{id}/versions` `{content, source: "ai"|"user", note?}` → new current version
- `POST /api/ai/artifacts/{id}/restore` `{version}` → new current version copied from it
- `PATCH /api/ai/artifacts/{id}` `{title?}`, `DELETE /api/ai/artifacts/{id}` → 204

`kind`: `code | html | vue | react | markdown | table | mermaid | chart | json | svg | document`.
Content ≤ 1 MB per version, ≤ 100 versions (oldest beyond kept as metadata only is not needed:
the 101st write answers 409 `too_many_versions`).

## Transcription — new

`POST /api/v1/voice/transcribe` (CsrfProtected) multipart `file` (audio, ≤ 25 MB), `language?`
→ `{"text", "language", "duration_s", "segments": [{"start", "end", "text"}]}`. Forwards to a
self-hosted faster-whisper service at `WHISPER_URL` (internal host, egress-compatible).
503 `transcription_not_configured` when unset; `/api/ai/providers.transcription` says which.

## Limits (nginx)

`/api/ai/attachments` 11 MB, `/api/v1/voice/transcribe` 26 MB (the generic `/api/` stays 2 MB).

## As implemented by Aureon (branch `claude/ai-workspace`, docs/48)

Aureon's implementation differs from the contract above in these ways, and the app follows it:

- **Errors** are `{"detail": {"code", "message"}}` (Aureon's convention). `errorMessage()` reads
  `detail.message`; known codes are always shown with the app's own wording.
- **`vision`** is `true` only for Claude. The app refuses to send attachments to Gemini or GPT
  (and keeps the typed text) instead of letting Aureon answer 422 `attachments_not_supported`.
- **A new Gemini / OpenAI conversation must name a `model`**: the app always sends the chosen one.
- **201** for fork, artifact create, new version and restore; the artifact writes return the
  full artifact (a superset of what the app reads).
- New codes with fixed app wording: `attachments_not_supported`, `invalid_model_output`,
  `content_too_large`, `turn_not_found`, `too_large`, `unsupported_audio`,
  `transcription_unavailable`.
