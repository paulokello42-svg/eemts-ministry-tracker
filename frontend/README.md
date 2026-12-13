# EEMTS React migration (development only)

This folder holds the React layer of the EEMTS portal. It is **not** shipped: Vite builds it into
`eemts-ministry-tracker/assets/react/eemts-react.min.js` and `eemts-react.min.css`, and only those two
files go into the plugin ZIP.

The portal moves to React **one screen (tab pane) at a time**. The legacy app (`assets/js/*.js`) keeps
running alongside and stays in charge of sign-in, filters and data until the last screen has moved.

## Commands (run from the repository root)

| Command | What it does |
| --- | --- |
| `npm ci` | Install exact dependency versions (once, or after `package-lock.json` changes). |
| `npm run check` | Type check, run the tests, then make a production build. Run before every commit. |
| `npm run build` | Production build into `eemts-ministry-tracker/assets/react/`. |
| `npm run watch` | Unminified rebuild on every save while developing. **Never package this build**; `composer build:zip` rejects it. |
| `npm test` / `npm run test:watch` | Vitest (jsdom). |
| `npm run typecheck` | TypeScript only. |

The built files are committed, because the plugin ships them. Rebuild and commit them with every change here.

## How it fits together

```
portal-shell.php
 ├─ legacy scripts … state.min.js        ← exposes window.EEMTS_Legacy and lifecycle events
 └─ eemts-react.min.js (only when a screen is enabled for this page)
      └─ mountScreens(EEMTS_CONFIG.react.screens, SCREENS)
           └─ for each enabled + implemented screen:
                #pane-<id>  ← gets .eemts-react-owned (legacy children hidden)
                  └─ <div data-eemts-react-root>  ← React renders here
```

* **Which screens are on** is decided in PHP by `EEMTS\Frontend\ReactScreens`:
  * site-wide: `wp option update eemts_react_screens '["workshops"]' --format=json`, or the
    `eemts_react_screens` filter;
  * one page view, for testing: `?eemts_react=workshops,stories`, `?eemts_react=all`, `?eemts_react=off`.
* **Screen ids** are the legacy pane ids: `analytics`, `workshops`, `implementations`, `calendar`,
  `restocks`, `stories`, `admin`. They must match `ReactScreens::SCREENS`; a contract test checks this.
* **Safety net:** if a React screen throws, its error boundary removes `.eemts-react-owned`, so the
  legacy screen (still in the DOM, only hidden) comes back instead of an empty tab.

## Talking to the legacy app

```tsx
import { useLegacyState } from '../useLegacyState';
import { apiPost, getLegacy } from '../legacy';

export function WorkshopsScreen() {
  // Re-renders on eemts:context-ready, eemts:data-updated and eemts:scope-changed.
  const workshops = useLegacyState((s) => s.workshops);
  const nation = useLegacyState((s) => s.activeNation);

  async function archive(code: string) {
    await apiPost('/records/archive', { code });   // same auth header, CSRF and retries as legacy
    await getLegacy().refreshWorkspace();           // legacy refetches; React re-renders from the event
  }
  // ...
}
```

Rules:

1. Read legacy state through `useLegacyState`; never mutate it.
2. Call the REST API only through `apiFetch` / `apiPost` in `src/legacy.ts`, never with `fetch()` directly.
3. After a write, call `getLegacy().refreshWorkspace()` rather than patching state yourself.
4. Follow the UI constitution in `eemts-ministry-tracker/CLAUDE.md` (sections 3, 4, 6, 8): Bootstrap 5.3 classes, the
   `--ee-*` tokens, dark-mode parity, inline validation, responsive tables. React escapes text for you;
   never pass server data to `dangerouslySetInnerHTML`.
5. Extend the `LegacyState` type in `src/legacy.ts` as a screen needs more fields.

## Migrating a screen: checklist

1. **Inventory** what the legacy screen does: its pane markup in `templates/portal-shell.php`, its render
   functions in `assets/js/state.js` (and other modules), the REST endpoints it calls, and its DOM ids.
2. **Build** `src/screens/<Name>Screen.tsx` with the same features, and register it in `src/screens/index.ts`:
   `export const SCREENS = { workshops: WorkshopsScreen };`
3. **Test** it in `frontend/tests/` (Vitest + Testing Library; stub `window.EEMTS_Legacy` as `legacy.test.tsx` does).
4. **Build** with `npm run check` and commit `eemts-ministry-tracker/assets/react/`.
5. **Preview** on staging with `?eemts_react=<id>`: check desktop and mobile, light and dark mode, and
   every role that can see the screen.
6. **Enable** it site-wide through the `eemts_react_screens` option. Rolling back means removing it from the
   option; no deploy is needed.
7. **Retire the legacy code** only after the React screen has run in production for a full release: delete the
   pane's legacy markup and its `state.js` render code in one change, regenerate `state.min.js`, and run
   `vendor/bin/phpunit` and `npm run check`.

When every screen is React, the legacy bridge, `mountScreens` and the per-screen switches can give way
to a single React app shell.
