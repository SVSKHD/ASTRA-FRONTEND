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

## UI

- `/ui` (signed in) shows every shared component live with usage and source
  (`features/uikit/UiKitPage.vue`). Add new shared components there.
- Panel radius is `rounded-r1` (also `rounded-r2`, `rounded-r3`). Never `rounded-r`: that is
  Tailwind's "right side only, 4px" and squares the right corners.
- Polish on top of the existing design; don't restyle it. Prototype-only text (hints for the
  mock adapter) never shows in production.
