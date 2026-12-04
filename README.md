# Astra Workspace

A liquid-glass personal productivity workspace — todos, calendar, notes,
reminders, timeline, the Bubbles assistant, Gmail Intelligence, an approval
inbox and Aureon agent orchestration — built with Vue 3, TypeScript, Pinia and
Tailwind. It implements the **Workspace v4** design from Claude Design and talks
to the Aureon backend (`SVSKHD/Aureon_agents_Assembler`).

```bash
npm install
npm run dev                          # mock data, opens on the sign-in screen (any password; "wrong" fails)
VITE_START_SIGNED_IN=1 npm run dev   # skip sign-in
VITE_ADAPTER=aureon AUREON_URL=http://localhost:8000 npm run dev   # real Aureon, /api proxied
npm run type-check
npm test
npm run build
```

## What's real and what's mocked

| Area | Backend |
|---|---|
| Sign in / out, session expiry (401), rate limit (429), sessions list and revoke | Aureon `/api/auth/*` |
| Agents pause/resume, approvals, settings/keys (reveal, test, save), health, voice intent | Aureon adapters in `src/services/` (used when `VITE_ADAPTER=aureon`) |
| Tasks, notes, reminders, events, timeline | In-memory store — Aureon has no workspace data API yet |
| Gmail Intelligence | Mock adapter — the Gmail agent is a proposed Aureon contract (`src/services/gmail.ts`) |
| Google sign-in, passkeys, MFA, registration | Shown as *Proposed*, not clickable |

Mocked surfaces are labelled in the UI. See [ARCHITECTURE.md](ARCHITECTURE.md)
for the code layout and conventions.
