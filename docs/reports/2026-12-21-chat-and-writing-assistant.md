# Chat tab foundation and writing assistant — report (2026-12-21)

Branch: dev02 (not deployed; awaiting approval).

## 1. Repository audit

* **Frontend:** Vue 3 `<script setup>`, Pinia setup stores, TypeScript, Tailwind with CSS-variable
  theme tokens, Vite. Primary tabs are a typed list in `stores/ui.ts`; `AppShell.vue` mounts each
  tab's view and toolbar from its `VIEWS` map into persistent panes. Dialogs come from
  `DialogHost`, menus from `AppMenu`, and `AppTooltip` is passive (`data-tip`).
* **Baseline before changes:** `vue-tsc -b` clean, 136 unit tests passing, build OK.
* **dev02 had moved:** another session merged "Music API keys" (PR #131, 18 files). It was
  brought in unchanged first (local `app/` tree verified identical to dev02) so nothing of it is lost.
* **Aureon backend** (SVSKHD/Aureon_agents_Assembler, `main` @ 4a8cc28): **no Gemini support, by
  decision.** docs/26: "Claude (the Anthropic API) is Aureon's only AI model. Gemini, OpenRouter and
  local Ollama are removed." Only `app/ai/gateway.py` may call a model; the egress allowlist has
  only `api.anthropic.com`, and a test fails if any other module names an AI host.
  `app/orchestrator/voice.py` lists Gemini as "removed on 2026-11-12 … needs an owner decision".
  Existing AI routes don't fit background writing checks: `POST /api/ai/chat` creates
  conversations and runs agent tools; `POST /api/v1/kratos/ai/complete` is machine-to-machine
  (bearer token, no user session).
* **Owner decision (asked during this work):** the writing assistant runs on **Claude through
  Aureon's gateway**, not Gemini. Permission to change the backend was not given, so the
  endpoint is specified, not implemented (section 3).

## 2. Files

Created:

```
docs/writing-assistant-api.md                          endpoint contract + backend steps
docs/reports/2026-12-21-chat-and-writing-assistant.md   this report
src/directives.d.ts                                    v-writing template typing
src/features/chat/{index.ts, ChatView.vue, ChatToolbar.vue}
src/features/writing-assistant/
  engine.ts            store: registration, scheduling, cache, approval, undo, sign-out
  types.ts text.ts validate.ts labels.ts bubbles.ts directive.ts
  WritingPopover.vue   interactive Accept / Dismiss popover
  WritingButton.vue    field-corner button: check now, rewrites
  adapters/{types.ts, field.ts, rich.ts, highlights.ts}
  engine.test.ts text.test.ts
src/services/writingAssistant.ts (+ .test.ts)
src/stores/tabs.test.ts
```

Modified: `stores/ui.ts` (Chat tab, `isTabId`, validated restore), `components/shell/TabBar.vue`
(fits 5 tabs at 320 px), `components/shell/AppShell.vue` (Chat view, popover, button),
`components/shell/header.ts`, `features/index.ts`, `features/integrations/TradeDialog.vue` (tab
label from the shared list), `main.ts` (directive), `stores/settings.ts` (writing settings),
`features/shell/SettingsDialog.vue`, `styles/main.css` (underline styles), editors:
`notes/NoteDialog.vue`, `notes/MarkdownVisual.vue`, `todo/TaskDialog.vue`, `todo/NewTaskDialog.vue`,
`todo/ChecklistEditor.vue`, `reminders/ReminderEditDialog.vue`, `calendar/EventDialog.vue`,
`projects/ProjectDialog.vue`; `features/uikit/UiKitPage.vue`; `CLAUDE.md`; `ARCHITECTURE.md`.

## 3. Backend integration

* `GET /api/v1/writing/config` → enabled, provider, model, limits (what Aureon would run).
* `POST /api/v1/writing/suggest` → `{ mode: check|rewrite, kinds, action, style, format, segments:[{id,text}] }`
  → `{ provider, model, suggestions:[{ segment, start, end, original, replacement, category, explanation }] }`,
  offsets in Unicode code points.
* Same browser session as everything else: the shared `aureon` client (cookie, `X-CSRF-Token`,
  401 → sign-in flow, sign-out aborts requests). 20 s timeout, AbortController cancellation.
* Errors handled: 401 session, 402 budget, 404 not on this server, 413/422 invalid, 429 rate limit
  (Retry-After + backoff), 503 off, 504 timeout, network offline. Model output is validated
  client-side as untrusted.
* **Not implemented in Aureon yet** → production shows "Not available on this Aureon server yet"
  in Settings and hides the field button. No mock response ever reaches production.
* Backend steps (route, no tools, no conversation, `AI_MODEL_ROUTER` / `claude-haiku-5-5`,
  structured output `output_config.format` json_schema + Pydantic re-validation, redaction with
  offset mapping, `strip_secrets`, per-user rate limit, counts-only logging, tests) are in
  `docs/writing-assistant-api.md`. After it lands: `npm run api:gen` to type the paths.

## 4. Five-tab navigation

Todo, Calendar, Notes, Timeline, Chat. Same panes, transitions, liquid indicator and kept state;
fits at 320 px, iPhone, tablet and desktop without sideways scroll; Chat restores after a reload;
an unknown stored tab id falls back to Todo. Chat is an empty workspace (no composer, model
picker, conversations or messaging). Screenshots: `tabs5-*.png`.

## 5. Writing assistant workflow

1. Settings → Bubbles and AI → **Writing assistant** (off by default). "Check my writing: When I
   ask / While I type" (manual by default), Spelling, Grammar and punctuation, Clearer sentences,
   Preferred style, and the provider and model Aureon reports.
2. In a registered field, the button at its corner → **Check spelling and grammar** (or, in
   automatic mode, after a typing pause).
3. Mistakes get wavy underlines (decoration only).
4. Tap or click an underlined word (or Ctrl/⌘ + .): the popover shows what was written, the
   correction and why, with **Accept** and **Dismiss**.
5. Accept changes exactly that text through the field's own input path (the task, note or
   project saves and syncs as if typed), with **Undo** in the toast. Dismiss leaves the text.
6. Rewrites (clearer, more professional, more concise, expand, friendlier) work on the selection
   or the current paragraph and show "Yours / Suggested" for approval.

Screenshots: `wa-settings.png`, `wa-underlines.png`, `wa-popover-desktop.png`,
`wa-popover-iphone.png`, `wa-note.png`.

Editors: note title, rich body, Markdown source, visual Markdown editor, note checklist; task
title, description, checklist (existing and new task); reminder title and notes; event title;
project name, description, progress update and its edit box. Task fields leave words Bubbles
already offers to Bubbles (no duplicates; Bubbles' acceptEdits / aiHist / undoAi unchanged).
Excluded by design: passwords, keys, auth codes, search, URLs, emails, numbers, dates and
times, trading inputs, environment variables, code editors.

## 6. Tests

* `npm run type-check`: clean. `npm test`: **180 passed** (35 files; was 136). `npm run build`: OK.
* New unit tests: five-tab order, persistence, invalid stored ids; service (endpoint, body
  contains only segments, config, 404, 429 + Retry-After, malformed answer, timeout,
  cancellation, error classes); validation (exact / repaired / ambiguous offsets, overlaps,
  protected code/URLs/numbers, control characters, single-line, oversize, categories); engine
  (no mutation before approval, Accept one, stale refusal, Undo keeps other edits, Dismiss memory
  incl. after another Accept, Telugu + emoji offsets, IME, shared request + cache, latest wins,
  rate limit, unsupported server, unmount cancels, account switch clears, turning off clears,
  Markdown code untouched, Bubbles dedupe, start-up with the assistant off); rich text (bold and
  link kept, code blocks skipped, no markup added).
* Browser (production build + fake Aureon implementing the contract): **writing 58/58** on
  desktop and iPhone emulation (off by default, real provider/model, manual sends nothing, CSRF +
  only the paragraph sent, underlines, popover on screen, Dismiss, Accept saves to the task,
  focus kept, Undo, stale removal, visual Markdown keeps bold/link/code/checklist and adds no
  markup, automatic mode sends one request after the pause and none while typing, excluded
  fields, server without the endpoint); **tabs 32/32**.
* Regressions re-run: /ui 16, projects 21, checklist 15, calendar 23, multi-select 13, swipe 10,
  haptics 6, sheet grip 14, keys 13 + 11, deletes 8, resume 3, legacy import 11, visual editor 20,
  autofill guard 7, motion 20 — all passing. Browser testing found and fixed: a dismissed
  suggestion returning after accepting another; a start-up error with the assistant off.

## 7. Known limitations

* The Aureon endpoint does not exist yet; until it does the feature is visible only as "not
  available" in production.
* Underlines in rich editors need the CSS Custom Highlight API (Chrome/Edge 105+, Safari 17.2+,
  Firefox 140+). Without it, suggestions still open from the field button's "Review".
* Single-line inputs scrolled sideways: the underline layer follows the input's scroll; very
  long titles were checked only in emulation.
* Real iPhone behaviour (keyboard, haptics, Highlight API rendering) was tested in emulation, not
  on a device.
* The prototype's per-task model pickers remain in mock mode only.

## 8. Backend configuration required

Implement `docs/writing-assistant-api.md` in Aureon (owner approval needed): the `writing` route,
a `writing` budget cap in `AI_AGENT_BUDGET_DEFAULTS`, optionally `AI_MODEL_WRITING` (defaults to
`AI_MODEL_ROUTER`), `WRITING_REQUESTS_PER_MINUTE`. No new provider, key or egress host.

## 9. Deployment readiness

Ready to deploy as a frontend: all checks pass, nothing changes for anyone who doesn't turn the
assistant on, and with the current Aureon the assistant reports itself unavailable. Not deployed.
