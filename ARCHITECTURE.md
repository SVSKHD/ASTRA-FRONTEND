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
