# AI chat, voice and artifact workspace: report (2026-12-22)

Frontend: ASTRA-FRONTEND `dev02`, pushed (`fd62f31`, then the UI-consistency commit below).
Backend: Aureon branch `claude/ai-workspace` on top of `main` @ `4a8cc28`, draft PR
https://github.com/SVSKHD/Aureon_agents_Assembler/pull/85, **merged** (`01ee9ae`). Audit and plan: `docs/plans/ai-workspace.md`. Contract: `docs/ai-workspace-api.md`
(app side) and Aureon `docs/48-ai-workspace-api.md` (as implemented).

## 1. Status by phase

| Phase | Status | Verified against |
| --- | --- | --- |
| 0 Audit and plan | done | `docs/plans/ai-workspace.md` |
| 1 Single chat | done | stand-in Aureon (browser), unit tests |
| 2 Compare | done | stand-in Aureon (browser) |
| 3 AIActivityBubble + activity panel | done | browser, `/ui` |
| 4 Voice intelligence | done in the app; server transcription needs a Whisper service | browser (browser speech), stand-in for `/transcribe` |
| 5 Tasks and notes from content | done, Bubbles intent bug fixed | browser, unit tests |
| 6 Artifact workspace | done except Vue / React live preview (honest "not available") | browser, incl. sandbox isolation probe |
| 7 Aureon additions | done on a branch, tested by Aureon's suite; not deployed | Aureon tests |
| 8 UI / `/ui` | done | `/ui` browser check |
| 9 Tests | done | see section 4 |
| 10 Deliverables | this report | |

**Not verified against a real Aureon.** Everything in the browser ran against a stand-in that
implements the contract (and now Aureon's deviations from it). The real endpoints exist only on
the unmerged backend branch. Gemini and GPT are untested end to end: no keys were used.

## 2. What was built (frontend)

- **Chat** (`features/chat/`): history with search, date groups, rename, archive, delete;
  streaming with Stop (server cancel; if Aureon can't, the screen stops and says so), Retry,
  Edit and resend (fork before), Regenerate, Branch from here (fork through); Markdown, code,
  tables, KaTeX math (lazy); attachments with upload progress (images, PDF, spreadsheets);
  explicit context from chosen tasks, notes and projects; model picker built from Aureon's
  provider list, unconfigured providers shown disabled with the server's reason.
- **Compare**: two independent panels, tools off, own conversation, stream, cancel and
  activity each; one failing doesn't touch the other. Word comparison and an on-request
  consolidated answer. Phones: one panel at a time (A / B tabs); the comparison takes their place.
- **AIActivityBubble** (`components/ui/`): provider-coloured, 12 states, all from real stream
  events; click lists those events. Fixed size, pauses off screen and in background tabs,
  still for reduced motion. **ProviderLogo**: original marks, not vendor logos.
- **Voice** (`features/audio/`): record / pause / resume / upload, continuous browser
  recognition (English, Telugu, Hindi, mixed), Aureon transcription when configured, six modes
  (correct words, refine, structure, summarize, professional, translate) with the original kept
  beside the result and accept / reject; editable project vocabulary (synced setting);
  `guardChanges` flags any number, time, date or vocabulary term a correction changed.
- **Tasks and notes** (`ExtractReview.vue`): from a message, a whole chat, voice, artifacts;
  editable rows, several at once; a day is required (Today / Tomorrow chips, never invented);
  saving twice does nothing. Bubbles: "create a task …" (English and Telugu-English) no longer
  answers with a task count; the suggestions dialog no longer shows buttons that do nothing.
- **Artifacts** (`ArtifactWorkspace.vue`, `features/artifacts/registry.ts`): HTML, SVG,
  Mermaid, Markdown, JSON, CSV tables, code; preview and source, edit, versions on Aureon with
  restore, inline rename, ask for a change through the chat, copy, download, save as note, link
  to a project or task, full screen; desktop side pane (resizable), phone sheet. Web content
  runs only in `public/sandbox.html` inside `sandbox="allow-scripts"`. Renderer registry for
  new kinds. Vue / React / charts show their source with a plain "no live preview yet".

## 2b. UI consistency (follow-up)

- Every dropdown is the app's own menu (`MenuSelect`), never `<select>`: chat model picker
  (grouped by provider), project, translate target, and the older Settings, Theme, Reminders,
  Keys and Bubbles voice dropdowns.
- Every checkbox is `CheckBox` (the selection-mode box). Buttons, fields and chips use the global
  classes; the context picker, voice and review screens are `GlassDialog`s; deleting a chat uses
  a `MiniDialog`. The composer matches the command bar.
- Rule added to `CLAUDE.md`; `MenuSelect` and `CheckBox` are on `/ui`.
- Browser checks: desktop 55/55, iPhone 58/58, keys 14/14, `/ui` 22/22.

## 3. Backend changes (Aureon, branch `claude/ai-workspace`)

Policy change approved by the owner: Gemini and OpenAI added as **text-only** chat providers
(keys `GEMINI_API_KEY`, `OPENAI_API_KEY`; prices only from `AI_MODEL_PRICES`).

- `GET /api/ai/providers`; chat gains `provider`, `model`, `tools`, `turn_id`;
  `POST /api/ai/chat/{turn_id}/cancel`; conversations `PATCH` (rename / archive), `DELETE`,
  `POST …/fork`, search and archived filter.
- `POST /api/ai/correct`, `POST /api/ai/extract` on the fast model (budget, rate limit,
  personal data tokenised before the call).
- `/api/ai/artifacts` with versions and restore (1 MB per version, 100 versions).
- `POST /api/v1/voice/transcribe` through a self-hosted faster-whisper (`WHISPER_URL`,
  internal hosts only).
- Migration **0039**: conversation archive / fork columns, provider check, `ai.artifacts`,
  `ai.artifact_versions`. Downgrade refused while artifacts or Gemini / OpenAI conversations exist.
- nginx: 11 MB for attachments, 26 MB for transcription, and `location = /sandbox.html` with
  its own sandboxed CSP (both site configs).

Deviations from the app's contract (error shape, `vision` only for Claude, 201s, a model is
required for new Gemini / OpenAI chats) are handled in the app and listed in
`docs/ai-workspace-api.md`.

## 4. Tests

- Unit (vitest): **224 passing** (40 files), incl. new chat render, compare diff, aiChat
  events, vocabulary guard (it caught a real bug: "2 lots" → "3 lots" went unflagged because
  "2" was inside "2650"), Bubbles intent.
- Type check (`vue-tsc`) clean; production build OK.
- Browser, against the stand-in (`chat2.cjs`): **desktop 53 / 53, iPhone 56 / 56** across
  chat, context, artifacts (incl. sandbox: no cookies, storage, parent page or network),
  extraction, Compare and voice.
- Regression (earlier features): writing 58, notesel 29, bdel 34, swipe2 18, autocorrect 20,
  checklist 15, tabs5 32 (updated: the Chat tab is no longer an empty placeholder), select 13,
  swipe 10, deletes 8, keyedit 13, grip 14, uikit 22, wysiwyg 20, all passing. `motion`:
  frame-pacing check reported 3 slow frames in headless Chromium while the machine was busy
  with the backend suite; the tab indicator code is unchanged.
- Backend (Aureon PR #85): `make test-db` 2466 passed, 2 skipped, 4 failed. Two of the failures are
  the known `test_prod_hardening` uid issue, and two also fail on unmodified `main`. `make lint`
  and `make typecheck` are clean, and the 0039 upgrade / downgrade / upgrade round trip works.
  The nginx changes were not checked with `nginx -t` (no binary here).

## 5. Performance

| | Before | After |
| --- | --- | --- |
| Startup JS (`index-*.js`) | 489 KB (180 KB gzip) | 490 KB (181 KB gzip) |
| Chat chunk (loaded when idle / on open) | n/a | 77 KB (26 KB gzip) + 25 KB CSS |
| KaTeX (only when a message has math) | n/a | 262 KB (78 KB gzip) + fonts |
| Mermaid (only inside the sandbox, when a diagram is previewed) | n/a | 5.8 MB (1.7 MB gzip) |

Streaming renders are throttled to one per animation frame; the activity bubble stops
animating when not visible.

## 6. Blockers and what's left

1. **Nothing is live until both sides ship.** The app detects missing routes and says
   "needs a server update" per action, so the frontend can ship first without faking anything.
2. **Gemini / GPT** need keys and `AI_MODEL_PRICES` entries on Aureon; untested end to end.
3. **Server transcription** needs a faster-whisper service and `WHISPER_URL`; until then voice
   uses the browser's recognition (quality varies, Telugu especially).
4. **Vue / React live preview** not implemented (would need an in-sandbox compiler).
5. **Artifact preview in production** needs the nginx `/sandbox.html` location from the
   backend branch; without it the preview says so after 4 s.

## 7. Deploy and rollback

Order: backend first, then frontend.

1. Review and merge the Aureon PR; deploy Aureon (runs migration 0039) and reload nginx.
   Check: `GET /api/ai/providers` answers; `curl -I https://spasta.online/sandbox.html` shows
   the sandbox CSP once the frontend is deployed.
2. Push the frontend to `dev02` (the poller deploys spasta.online). Check: Chat tab opens,
   a message streams, an HTML artifact previews.
3. Optional: set `GEMINI_API_KEY` / `OPENAI_API_KEY` + prices, `WHISPER_URL`.

Rollback: frontend: push the previous `dev02` commit (the app never needs the new routes to
run). Backend: redeploy the previous Aureon release; `alembic downgrade 0038` works only while
no artifacts or Gemini / OpenAI conversations exist (by design, so data isn't dropped silently).
