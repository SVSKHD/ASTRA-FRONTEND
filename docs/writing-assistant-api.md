# Writing assistant API (Aureon) — proposed contract

**Status: not implemented in Aureon yet.** Astra's writing assistant is built against this
contract. Until Aureon serves it, `GET /api/v1/writing/config` answers 404 and Astra says
"Not available on this Aureon server" — it never pretends the feature works.

Decision (owner, 2026-12-21): the assistant runs on **Claude through Aureon's existing gateway**
(`app/ai/gateway.py`). Aureon stays Claude-only (docs/26): no Gemini, no new provider, no new
egress host, no new key. The browser never talks to a model.

## Why a new endpoint

| Existing route | Why it doesn't fit |
|---|---|
| `POST /api/ai/chat` | creates conversations, runs agent tools, streams — wrong for background spell checks |
| `POST /api/v1/kratos/ai/complete` | machine-to-machine bearer token, no user session, KRATOS budget |

## Endpoints

Both under the browser session (cookie) like every other Astra call. `POST` needs the
`X-CSRF-Token` header (the existing `CsrfProtected` dependency). Admin or user? Any signed-in user.

### `GET /api/v1/writing/config`

What a call would run with. Spends nothing.

```json
{
  "enabled": true,
  "provider": "anthropic",
  "model": "claude-haiku-5-5",
  "max_chars": 4000,
  "max_segments": 6,
  "rate_per_minute": 30
}
```

`enabled: false` when Claude isn't configured or the owner turned the route off (the body still
names the reason in `"reason"`). `model` is the model the server will call (the runtime setting,
e.g. `AI_MODEL_ROUTER`), never a list of choices.

### `POST /api/v1/writing/suggest`

Request:

```json
{
  "mode": "check",
  "kinds": ["spelling", "grammar", "punctuation", "capitalization", "clarity"],
  "action": null,
  "style": "neutral",
  "format": "plain",
  "segments": [
    { "id": "s1", "text": "Please reveiw the frontend intergration." }
  ]
}
```

| Field | Rules |
|---|---|
| `mode` | `"check"` (find mistakes) or `"rewrite"` (one manual transformation) |
| `kinds` | for `check`: any of `spelling`, `grammar`, `punctuation`, `capitalization`, `clarity` |
| `action` | for `rewrite`: `clarity`, `professional`, `concise`, `expand`, `tone` |
| `style` | `neutral`, `professional`, `friendly`, `concise` |
| `format` | `plain` or `markdown` (the model must leave Markdown syntax alone) |
| `segments` | 1–`max_segments` items; `id` ≤ 64 chars `[A-Za-z0-9_-]`; `text` 1–`max_chars` chars, total ≤ `max_chars` × `max_segments` |

Only the segment text is sent: a changed sentence or paragraph, never a whole workspace record,
no ids of tasks or notes, no metadata.

Response (200):

```json
{
  "provider": "anthropic",
  "model": "claude-haiku-5-5",
  "suggestions": [
    {
      "segment": "s1",
      "start": 7,
      "end": 13,
      "original": "reveiw",
      "replacement": "review",
      "category": "spelling",
      "explanation": "Spelling"
    },
    {
      "segment": "s1",
      "start": 27,
      "end": 39,
      "original": "intergration",
      "replacement": "integration",
      "category": "spelling",
      "explanation": "Spelling"
    }
  ]
}
```

* `start`/`end` are **Unicode code point** offsets into that segment's `text` (Python string
  indices). Astra converts them to JavaScript string offsets and re-checks `original` itself.
* `category`: `spelling`, `grammar`, `punctuation`, `capitalization`, `clarity`, `style`,
  `rewrite`.
* `explanation`: ≤ 160 chars, plain text.
* For `rewrite`, one suggestion per segment whose `original` is the whole segment text.

Errors (body `{"detail": {"code": "...", "message": "..."}}`, like the rest of Aureon):

| Status | `code` | Astra does |
|---|---|---|
| 401 | — | session ended → the existing sign-in flow |
| 402 | `budget_exhausted` | stops background checks, says the AI budget is used up |
| 404 | — | "Not available on this Aureon server" |
| 413 | `too_large` | sends less (it already stays under `max_chars`) |
| 422 | `invalid` / `declined` | drops that request |
| 429 | `rate_limited` + `Retry-After` | waits, backs off |
| 503 | `writing_off` / `ai_not_configured` | "Turned off on the server" |
| 504 | `timeout` | tries again later |

## Backend implementation notes (Aureon)

1. **Route** `app/api/v1/writing.py`, mounted at `/api/v1/writing`, `CsrfProtected` on POST.
2. **One gateway call per request**, no conversation row, **no tools**, no agent loop, no
   workspace access. Agent label `writing`, budget `writing` (add a cap to
   `AI_AGENT_BUDGET_DEFAULTS`).
3. **Model**: `settings.AI_MODEL_ROUTER` (default `claude-haiku-5-5`), or a new
   `AI_MODEL_WRITING` setting. Effort `low`. `max_tokens` ~2000.
4. **Structured output**: `output_config={"format": {"type": "json_schema", "schema": SCHEMA}}`
   on the Messages call (extend `ClaudeGateway.call` to pass it through), where `SCHEMA` is the
   response's `suggestions` array shape with `additionalProperties: false` and `required` on
   every field. Then validate again with Pydantic: drop items whose `original` is not exactly
   `text[start:end]`, overlapping items, unknown categories and empty or unchanged replacements.
   Model output is untrusted.
5. **System prompt** (frozen, cacheable): fix only real mistakes; keep the writer's meaning and
   language (Telugu, Hindi, mixed); never change code, inline code, URLs, emails, numbers,
   dates, currencies, product, API or proper names, or Markdown syntax; return minimal spans,
   not rewrites, in `check` mode.
6. **Redaction**: the gateway's redactor replaces names, emails, numbers… before sending. For
   this route, redact, then map offsets back and **drop any suggestion touching a redacted
   span**, so a placeholder never reaches the user.
7. **Credentials**: refuse text that `strip_secrets()` would change (as KRATOS does) with 422
   `credential_like_content`.
8. **Rate limit** per user (`WRITING_REQUESTS_PER_MINUTE`, default 30) with `Retry-After`.
9. **Logging**: log counts and lengths only (`writing_suggest segments=2 chars=180
   suggestions=3`). Never the text, prompts or replacements. Usage goes to the usage log as for
   every gateway call.
10. **Tests**: offsets with Telugu and emoji, overlap rejection, stale `original`, the 404 →
    503 switch, no `ai.conversations` row created, the gateway test still sees only
    `api.anthropic.com`.
11. Regenerate Astra's types after the contract is final: `npm run api:gen`.
