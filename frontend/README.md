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
| `npm run check` | Type check, make a production build, then run the tests (including one that boots the fresh bundle). Run before every commit. |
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
  * by default (no saved option) every screen is on;
  * site-wide: WP Admin → EEMTS → System Health → **Portal Interface** (checkboxes, one per tab), which saves
    the `eemts_react_screens` option; a saved list, even an empty one, replaces the default. Also
    `wp option update eemts_react_screens '["workshops"]' --format=json`, `wp option delete eemts_react_screens`
    (back to the default) or the `eemts_react_screens` filter;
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
4. Follow the UI constitution in `eemts-ministry-tracker/CLAUDE.md` (sections 3, 4, 6, 8): the `src/ui/` primitives
   and `tw-` utilities instead of Bootstrap classes (see "Moving off Bootstrap"), the `--ee-*` tokens, dark-mode parity, inline validation, responsive tables. React escapes text for you;
   never pass server data to `dangerouslySetInnerHTML`.
5. Extend the `LegacyState` type in `src/legacy.ts` as a screen needs more fields.
6. Reuse legacy behaviour through `getLegacy().actions` (modals, record drawer, Story Studio, deletes,
   CSV export). These are the same functions the legacy tables call, so both UIs behave identically. To
   add one, move the legacy handler body into a named function in `state.js`, call it from the legacy
   handler and from the bridge, add it to `LegacyActions`, and regenerate `state.min.js`. The contract
   test fails if a declared action is missing from the bridge.
   Record tables (Workshops, Implementations) are built from `src/records/`: `model.ts` holds the shared
   rules (row permissions, pagination, saved columns) and `RecordTable.tsx` the shared toolbar, KPI strip,
   alert pills, pagination and row cells, so each screen only describes its own columns and rules.
7. Never render `<i data-lucide="...">`: legacy code calls `lucide.createIcons()` on the whole page and
   would replace React's nodes. Use `src/components/Icon.tsx` (add glyphs there).
8. The legacy i18n pass (`translateDomTree`) rewrites the text of leaf headings, `th`, labels and
   `.eemts-mini-kpi-lbl` elements. Give such elements a single string child (`` {`${n} Completed`} ``, not
   `{n} Completed`) so React updates them by `textContent`, and translate dynamic text with `tr()` from
   `src/i18n.ts`.
9. Don't drive Bootstrap's JS (`bootstrap.Modal`, `bootstrap.Dropdown`) on React markup: it mutates the DOM
   React owns. Use `src/ui/Modal.tsx` (a controlled modal with no Bootstrap CSS or JS) and `useDismiss` for
   dropdowns. Legacy modals (record forms, Story Studio) are still opened through `getLegacy().actions`.
10. The legacy renderer keeps drawing the hidden pane, which still updates shared chrome such as the tab
   badges. Don't duplicate those, and don't reuse legacy DOM ids inside React markup.
11. A section that another legacy module still drives (its own listeners, ids and innerHTML) can stay legacy
   inside a React layout: `<LegacyIsland selector="#some-id" />` from `src/components/LegacyIsland.tsx`
   moves that element into the React tree on mount and back to its original place on unmount (including
   when the error boundary hands the pane back). It is moved, not copied, so its ids stay unique and its
   listeners keep working. The Dashboard hosts the Story Coach, Strategic Plan and Identity Wall this way.
12. Chart.js is the CDN global (`window.Chart`), not an npm dependency. Build chart configs as pure
   functions and rebuild a chart only when its data or theme changes (see `AnalyticsScreen.tsx`
   `ChartCanvas`); destroy it on unmount.
13. The governance hub (`governance-hub.js`) keeps its own scope state, separate from the global filters. Read it
   with `useLegacyState(() => getGovernanceHub()?.getCurrent())`: the hub dispatches `eemts:governance-updated`
   (in `LEGACY_EVENTS`) after each change. Ask the hub to change its data (`setStoryFeatured`, `reload`); never
   mutate the payload. Do not reuse the `data-*` attributes or `eemts-gov-*` ids its delegated listeners act on.
14. Style with the `src/ui/` primitives, the existing `eemts-*` classes, or Tailwind utilities built from the brand
   tokens only (`BRAND_TOKENS.md`, `tailwind.config.js`): `tw-bg-eemts-primary`, `tw-rounded-eemts-card`,
   `dark:tw-bg-eemts-dark-input`. Tailwind 3.4 runs in the Vite build with the `tw-` prefix, no preflight, and
   every utility scoped under `.eemts-portal-body`; its palette holds only `eemts-*` colours, so `tw-bg-blue-500`
   generates nothing. `tests/brand.test.ts` fails on generic colour utilities and on unscoped or preflight CSS.

## Moving off Bootstrap

React replaces Bootstrap in three phases, one commit per step. Bootstrap's CSS and JS stay loaded until the end,
because the legacy screens, modals and shell still use them.

1. **React screens and forms** stop using Bootstrap classes: primitives in `src/ui/` (`Button`, `Alert`, `Modal`, `Label`,
   `FieldError`, `controlClass()`;
   more as each step needs them) and `tw-` utilities. An open `ui/Modal` carries `data-eemts-react-modal`
   (`REACT_MODAL_ATTR`) instead of Bootstrap's `.modal.show`, and legacy code looks for both: `ui.js` stacks its
   confirm dialog above it, `state.js` leaves focus alone when the record drawer closes under it, and `i18n.js`
   leaves its text to React (`contract.test.ts` guards all three). It locks page scroll with
   `body.eemts-ui-scroll-lock`, not Bootstrap's `modal-open`.
2. **Legacy modals, drawers, tabs and the shell** move to React one by one, replacing `bootstrap.Modal`,
   `bootstrap.Offcanvas`, `bootstrap.Tab` and the `data-bs-*` markup.
3. **Bootstrap is removed** from `portal-shell.php` (both the LTR and the RTL build) once nothing uses it. The
   portal's own CSS must by then use logical properties for everything the RTL build mirrored.

`tests/bootstrap-ratchet.test.ts` counts the Bootstrap class names left in each file under `src/`
(`tests/bootstrap-baseline.json`). A count may only fall and a new file starts at zero; when you remove classes,
lower the baseline with `UPDATE_BOOTSTRAP_BASELINE=1 npx vitest run frontend/tests/bootstrap-ratchet.test.ts`.

Converting classes:

* Tailwind uses Bootstrap's breakpoints (`sm` 576, `md` 768, `lg` 992, `xl` 1200, `xxl` 1400), so `-md-` becomes `md:`.
* Spacing: Bootstrap step `0 1 2 3 4 5` is Tailwind `0 1 2 4 6 12` (`mb-3` → `tw-mb-4`, `gap-2` → `tw-gap-2`,
  `p-md-4` → `md:tw-p-6`). `ms-`/`me-` become `tw-ms-`/`tw-me-` (logical, so RTL stays right).
* `d-flex` → `tw-flex`, `d-none` → `tw-hidden`, `flex-column` → `tw-flex-col`, `flex-wrap` → `tw-flex-wrap`,
  `flex-shrink-0` → `tw-shrink-0`, `align-items-center` → `tw-items-center`, `justify-content-between` →
  `tw-justify-between`, `w-100` → `tw-w-full`, `text-nowrap` → `tw-whitespace-nowrap`, `text-truncate` → `tw-truncate`.
* `small` → `eemts-ui-small` (0.875em in the primitives layer: Bootstrap's `.small` is a plain class, not an `!important`
  utility, so the portal's own font sizes must keep winning over it), `fw-semibold` → `tw-font-semibold`, `text-muted` →
  `tw-text-eemts-muted`, `text-danger` → `tw-text-eemts-danger`.
* `row` + `col-*` → a 12-column grid: `row g-2` → `tw-grid tw-grid-cols-12 tw-gap-2`, `col-6` → `tw-col-span-6`,
  `col-md-4` → `tw-col-span-12 md:tw-col-span-4` (a row without `g-*` → `tw-gap-x-6`). Every direct child needs a span:
  Bootstrap made a child without `col-*` full width, a grid gives it one column (`tests/layoutChecks.ts` checks the
  open forms). For equal tiles, `tw-grid-cols-2 md:tw-grid-cols-4` is simpler.
* `form-label small fw-bold` → `<Label>` (or `eemts-ui-label`); `form-control` → `controlClass()` (`eemts-ui-control`),
  `form-select` → `controlClass('select')`, `form-control-sm` → `controlClass(kind, true)`; `invalid-feedback d-block` →
  `<FieldError id>`. Drop `is-invalid`: controls show the invalid state from `aria-invalid="true"`, which must be set
  anyway. Radios and checkboxes (`form-check`) are not converted yet.
* `text-danger` → `eemts-rx-danger-text` (it has the dark-mode colour); `border` → `tw-border tw-border-solid
  tw-border-eemts-border` (no preflight, so the style must be set); `rounded-3` → `tw-rounded-eemts-seg`.
* Tables: `table-responsive` → `eemts-ui-table-wrap` (keeps the phone sticky first column and 44px row buttons),
  `table` → `eemts-ui-table`, `align-middle` → `tw-align-middle`. Menus: `dropdown` → `eemts-ui-menu-anchor`,
  `dropdown-toggle` → `eemts-ui-caret`, `dropdown-menu` → `eemts-ui-menu` (`is-open` instead of `show`, `is-end` for
  `dropdown-menu-end`), `dropdown-item` → `eemts-ui-menu-item`. `form-check-input` (checkbox) → `eemts-ui-check`,
  `badge` → `eemts-ui-badge`, `btn-group` → `eemts-ui-btn-group` (put `eemts-ui-btn-sm` on each button for `btn-group-sm`).
* `btn-outline-secondary` and `btn-light` → `eemts-btn-outline` (the portal styles all three the same);
  `btn-outline-danger` → `danger-outline`, `btn-danger` → `danger`, `btn-link` → `link` (`<Button variant>` or
  `eemts-ui-btn-*`). `text-nowrap` → `tw-whitespace-nowrap`, `text-center` → `tw-text-center`, `w-auto` → `tw-w-auto`,
  `text-decoration-none` → `tw-no-underline`.
* `btn btn-sm eemts-btn-primary` → `<Button variant="primary" size="sm">` (or `eemts-ui-btn eemts-ui-btn-sm
  eemts-btn-primary`); `alert alert-danger` → `<Alert tone="danger">` (or `eemts-ui-alert eemts-ui-alert-danger`; tones:
  danger, success).

The primitives' CSS sits in the `eemts-ui` cascade layer, so any unlayered rule (a portal class such as
`.eemts-pill-input` or `.eemts-studio-input` on the same element, component CSS, `tw-` utilities) beats it, the way the
portal's classes beat Bootstrap's base rules. Keep `!important` out of the layer.

Watch the specificity: Bootstrap's utilities are `!important`, `tw-` utilities are not. A utility beats a component
rule of the same specificity (`@tailwind utilities` is emitted last in `styles.css`) but loses to a more specific one
such as `.eemts-portal-body .eemts-rx-delta-row dd`. Put such variants in the component's own CSS instead
(`dd.is-declined`, `dd.is-total` in `StockDeltaCard`).

## Screen status

| Screen | React | Notes |
|---|---|---|
| `workshops` | Built, on by default | Preview with `?eemts_react=workshops`. Search, status, alert pills, KPIs, pagination and columns are local to the screen; the column choice shares the legacy `eemts_ws_hidden_cols` key. |
| `implementations` | Built, on by default | Preview with `?eemts_react=implementations` (or `?eemts_react=workshops,implementations`). Same structure as Workshops; columns use the legacy `eemts_impl_hidden_cols` key. |
| `calendar` | Built, on by default | Preview with `?eemts_react=calendar`. Month / Week / Agenda, filters, pinning and the details modal. Follows the global Year / From filters through the `eemts:calendar-jump` event and pin changes through `eemts:pins-changed`. |
| `admin` | Built, on by default | Preview with `?eemts_react=admin`. Users, roles, audit and system logs through `apiFetch` only (no bridge actions). Adds the inline validation and Saving... state the legacy form lacked. |
| `analytics` | Built, on by default | Preview with `?eemts_react=analytics`. KPIs, trajectory, Story Tracker, health gauge and cards, three breakdown charts and the Top 10 leaderboard, from `getLegacy().getAnalyticsInput()` (the same input `analytics.js` gets). Drilldowns, nation drill, tab and stories jumps go through bridge actions. The Story Coach, Strategic Plan and Identity Wall stay legacy islands until their modules migrate. Collapse choices share the legacy `eemts_dash_collapse_*` keys. |
| `stories` | Built, on by default | Preview with `?eemts_react=stories`. Reads the governance hub's scope payload through `getGovernanceHub()` (`src/governance.ts`); filters, search, sort and paging are local. Featured stars post `/governance/feature-story` then record the answer with `hub.setStoryFeatured()`; Drive sync reloads with `hub.reload()`; jumps from other tabs arrive as `hub.getStoryRequest()`. Adds the working search the legacy box lacked. |
| `forms` (feature) | Workshop, Implementation, Restock, Add Books and HFK Guidance forms built, on by default | Not a pane: `forms/FormsHost.tsx` mounts once per page and registers `window.EEMTS_ReactForms`. `EEMTS_Modals.openWorkshopModal()`, `openImplementationModal()`, `openRestockModal()`, `openAddBooksModal()` and `openHfkGuidanceModal()` hand the request to it first and fall back to the legacy modal when it is off, missing or throws. After a save it calls `EEMTS_Modals.notifySaved()` (refresh + story builder prompt). Stock forms read the nation's balance from `GET /inventory?…&exact=1` (no fallback to other nations) for the approval card. Ids must match `ReactScreens::FEATURES`. |
| `restocks` | Built, on by default | Preview with `?eemts_react=restocks`. The Nation / Region / Continent / Global hub: breadcrumbs, hero and KPIs, Upcoming Events (month bar, 7-day strip, carousel / list), Offered Training Programs, the directory and the annual targets, from `hub.getCurrent()`. The hub keeps the scope, history and program filter: drilling, breadcrumbs, program toggles and its modals go through hub calls (`openScope`, `goToCrumb`, `selectProgram`, `openUpcomingEvent`, `openProfileEditor`, ...); `hub.getLoadState()` drives the skeleton and error states. The National Stock card stays a legacy island driven by `state.js`. Adds the working directory search the legacy box lacked. |

## Migrating a screen: checklist

1. **Inventory** what the legacy screen does: its pane markup in `templates/portal-shell.php`, its render
   functions in `assets/js/state.js` (and other modules), the REST endpoints it calls, and its DOM ids.
2. **Build** `src/screens/<Name>Screen.tsx` with the same features, and register it in `src/screens/index.ts`:
   `export const SCREENS = { workshops: WorkshopsScreen };`
3. **Test** it in `frontend/tests/` (Vitest + Testing Library; stub `window.EEMTS_Legacy` with `makeLegacy()` from
   `tests/fakeLegacy.ts`, as `workshops.screen.test.tsx` does). Keep pure rules (filters, permissions) in a
   `model.ts` next to the screen and port them 1:1 from `state.js`.
4. **Build** with `npm run check` and commit `eemts-ministry-tracker/assets/react/`.
5. **Preview** on staging with `?eemts_react=<id>`: check desktop and mobile, light and dark mode, and
   every role that can see the screen.
6. **Enable** it site-wide (Portal Interface card, or the `eemts_react_screens` option). Rolling back means
   unticking its tab; no deploy is needed.
7. **Retire the legacy code** only after the React screen has run in production for a full release: delete the
   pane's legacy markup and its `state.js` render code in one change, regenerate `state.min.js`, and run
   `vendor/bin/phpunit` and `npm run check`.

When every screen is React, the legacy bridge, `mountScreens` and the per-screen switches can give way
to a single React app shell.
