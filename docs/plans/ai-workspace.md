# AI Chat, Voice Intelligence and Artifact Workspace: audit and plan

Phase 0 of the "ASTRA — AI Chat, Voice Intelligence and Artifact Workspace" brief. Audited
2026-12-22: ASTRA-FRONTEND dev02 at `e1f1c4d`, Aureon `main` at `4a8cc28` (read-only clone).

## What already exists

### Frontend (dev02)

| Area | State | Reuse |
| --- | --- | --- |
| Chat tab | Empty workspace (`features/chat/`) | Shell, toolbar slot, tab registration |
| `services/aiChat.ts` | Streams `POST /api/ai/chat` (meta, text, tool, approval, done, error), readable error codes, SSE parser | Core of Single chat |
| Bubbles (`features/bubbles/`) | Voice dialog with browser speech recognition (`speech.ts`), Claude fallback through `/api/ai/chat`, voice intent through `/api/v1/voice/intent`, proposals the person confirms | Voice capture, push-to-talk, languages (en, te, mixed) |
| Writing assistant | Engine, popover, `v-writing`, `/autocorrect`; Aureon writing endpoint missing (app says "not available") | Correct / refine / rewrite modes once an endpoint exists |
| Tasks, notes, projects | Creation services, checklist, project links, activity log, document-store sync with delete outbox | Saving extracted tasks and notes |
| UI kit | GlassDialog, sheet drag, SwipeRow, SegmentedControl, LiquidIndicator, multi-select pattern, `/ui` page | Chat, compare and artifact surfaces |

Bug found and fixed in this audit: Bubbles answered "create a task to …" with a task count (the
counting check ran first). `createTaskTitle()` now runs before it, with English and Telugu-English
phrasings, and has tests.

Found, not yet fixed: opening Bubbles suggestions with nothing to review shows Accept / Keep buttons
that do nothing.

### Aureon (backend)

| Capability | Exists | Where |
| --- | --- | --- |
| Streaming Claude chat (SSE meta/text/tool/approval/suggestion/done/error, 15 s ping) | yes | `app/api/v1/ai.py:152`, `app/ai/loop.py` |
| Conversations: list, get | yes | `ai.py:311`, `:334` |
| Rename / delete / archive / search | no | |
| Edit / regenerate / branching | no; history is append-only and replayed byte for byte | `app/ai/chat.py:1-10` |
| Stop generation | no; the turn finishes and is saved even after the client disconnects | `ai.py:15`, `:260` |
| Model list / per-request model | no; `AI_MODEL_MAIN` = claude-opus-5-5, `AI_MODEL_ROUTER` = claude-haiku-5-5 | `config.py:923-925` |
| Providers | Claude only, by policy, enforced by `tests/test_ai_gateway.py:54-78` | `docs/26-ai-providers.md`, `docs/egress.md` |
| Attachments: images, PDF, spreadsheets (10 MB app limit; nginx caps `/api/` at 2 MB) | yes | `app/services/chat_attachments.py` |
| Audio attachments, speech-to-text, TTS | no (interfaces only, nothing deployed) | `app/orchestrator/voice.py:133-157`, `docs/44` |
| Task / note suggestions (Claude proposes, browser saves) | yes, SSE `suggestion {kind, fields}` | `app/ai/tools/workspace.py` |
| Workspace context | partial: task/todo/reminder titles and note titles, client-sent, 8000 chars | `app/ai/workspace.py` |
| Disable tools per request (compare mode) | no | `loop.py:162` |
| Per-response cost | yes (`done.cost_usd`); tokens and duration not streamed | `ai.py:242` |
| Budgets (`budget_exceeded`), usage summary (admin) | yes | `budget.py`, `ai.py:478` |
| Tool activity | name + status only; thinking stored, never streamed | `loop.py:145`, `gateway.py:294` |
| Artifacts | no | |
| Writing / extraction endpoints | no | |
| Per-user JSON document store with change feed | yes | `/api/finance/documents`, `/api/finance/changes` |

## Conflicts with Aureon policy (owner decisions)

1. **Gemini and GPT** contradict `docs/26`, `docs/egress.md`, `decisions.md` and the gateway AST
   test. Without an amendment, Compare runs Claude model vs Claude model (Opus, Sonnet, Haiku), and
   Gemini/GPT are shown as not configured, never simulated.
2. **Cloud speech-to-text** (Whisper API, Deepgram, Google) breaks the egress allowlist. Policy-
   compatible server transcription is a self-hosted faster-whisper service (listed in `docs/44` as
   not deployed). Until then: the browser's speech recognition, with Claude correcting the text.
3. **Server-side writes** of tasks/notes contradict "Claude never writes the workspace". Extraction
   returns suggestions; the browser saves after the person reviews (already the app's rule).
4. **Editing messages in place** breaks replay; edit and regenerate become a fork into a new branch.

## Plan

Frontend phases that need nothing new from Aureon come first; each lands tested and committed
before the next. Backend additions go in one Aureon PR (not deployed) once approved.

| Phase | Frontend (now) | Needs from Aureon |
| --- | --- | --- |
| 1 Single chat | History list (paged), open, new; streaming with Markdown, code highlighting, tables, math; copy, stop (client-side), retry; attachments (images/PDF/sheets) with upload progress; explicit context picker (projects, tasks, notes → `workspace`); suggestion cards → review → save; model shown from server | rename, archive, delete, search; fork (edit/regenerate/branch); cancel; models list + `model` |
| 2 Compare | Two panels, one composer, independent streams, timing, cost, copy/save/task, diff highlighting, consolidate on request | `model` per request, `tools: "none"`, usage in `done` |
| 3 Activity bubble | `AIActivityBubble` (CSS/SVG, provider themes, states from real events only, paused when hidden, reduced motion) + activity panel (tool events, elapsed time) | richer tool events (optional) |
| 4 Voice | Shared audio service: record, pause/resume/stop/cancel, playback, live browser transcription (en, te, hi, mixed), editable transcript kept beside the corrected one, project vocabulary | transcription service (self-hosted) for uploads; `/api/ai/correct` (Haiku) |
| 5 Tasks and notes | Review panel for many tasks/notes from a message, a conversation, a transcript or selected text; idempotent saves; no invented dates | `/api/ai/extract` (Haiku, returns suggestions) |
| 6 Artifacts | Detect structured blocks; preview/source; editor; versions and rollback; full screen; save as note; link to project/task; sandboxed previews (`iframe sandbox="allow-scripts"`, no same-origin, CSP `connect-src 'none'`); renderer registry | artifact storage (document store now; tables later if needed) |
| 7 Aureon PR | Regenerate API types | migration 0039; routes above; nginx 11 MB for attachments; tests |
| 8–10 | UI kit entries, responsive and keyboard checks, tests, screenshots, report | |
