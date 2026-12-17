# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## EEMTS Engineering & Design Constitution (Antigravity & Anthropic)

This file is the authoritative instruction set for **Anthropic (Claude Code / Claude Agents)** and **Antigravity (Google Antigravity Agentic IDE)** working on **EEMTS (Evangelism Explosion Ministry Tracking System)** (`eemts-ministry-tracker`). Read and follow every rule below before planning, editing, refactoring, or packaging any file.

---

## 0. Repository Layout, Commands & Request Flow

### Layout & tooling
* The git root is the parent folder; the plugin itself lives in `eemts-ministry-tracker/`, which is also the ZIP root. The plugin has no Composer runtime dependencies. All portal JavaScript is TypeScript in `frontend/src/` (the legacy `assets/js/` folder is gone); PHP is edited directly. Development tooling lives at the git root, **outside** the plugin folder, so it never ships: `composer.json` (dev-only: PHPUnit 10 + Brain Monkey), `phpunit.xml.dist`, `tests/`, `vendor/`, `bin/build-plugin-zip.php`, and the React migration toolchain (`package.json`, `vite.config.ts`, `tsconfig.json`, `frontend/`, `node_modules/`). Only the built React bundle in `assets/react/` ships (see §9).
* **Tests** (run from the git root; PHP 8.1+ with openssl, mbstring, fileinfo and zip enabled):
  ```bash
  export PATH="$(cygpath -u "$LOCALAPPDATA")/Microsoft/WinGet/Packages/PHP.PHP.8.3_Microsoft.Winget.Source_8wekyb3d8bbwe:$PATH"  # Git Bash, if php is not on PATH
  composer install                                   # once
  vendor/bin/phpunit                                 # whole suite (random order)
  vendor/bin/phpunit --filter RestSecurityTest       # one class; or tests/Unit/Api/RestSecurityTest.php
  vendor/bin/phpunit --filter 'test_parse_import_date'
  ```
  Tests are pure unit tests: Brain Monkey leaves every WordPress function undefined unless the test stubs it, so an unexpected WP call fails loudly. Extend `tests/TestCase.php` and use its helpers (`stubWordPressBasics()`, `stubTransients()`, `stubOptions()`, `stubWpDie()`, `failNonceChecks()`, `callPrivate()`, `assertNoDatabaseWrites()`). `$wpdb` is `tests/Doubles/FakeWpdb.php`: register canned results with `$this->wpdb->on(method, regex, result)`, and note that its `prepare()` throws on a placeholder/argument mismatch. Internal PHP functions (e.g. `headers_sent`, `random_int`) cannot be stubbed. `AdminFormSecurityTest` discovers every `admin_post_*` handler from `AdminMenu.php`, so a new handler is covered automatically and must start with `check_admin_referer()` then `current_user_can( 'manage_options' )`.
* **Release ZIP:** `composer build:zip` (or `php bin/build-plugin-zip.php [--out=<dir>]`) writes `dist/eemts-ministry-tracker-vX.Y.Z.zip` from `eemts-ministry-tracker/` only. It fails unless exactly 284 non-empty files are packaged and `assets/react/eemts-react.min.js` is a production build; update `EEMTS_ZIP_EXPECTED_FILES` together with §2.5 when a file is added or removed on purpose. Run `npm run build` first. Before moving the archive into place it self-checks it (`eemts_zip_verify()`): libzip's strict consistency check, a PclZip-style header walk (WordPress's fallback unzipper, source of `PCLZIP_ERR_BAD_FORMAT (-10)`), and a byte-for-byte read-back of every file. Only ever ship a ZIP this script wrote; never re-pack, patch or re-save one with another tool. **Real icons:** overwrite the 7 files in `assets/icons/` (same lower-case names, real PNGs) and rebuild; `eemts_zip_assert_icons()` blocks extra or misnamed files, renamed JPG/WebP files, a non-square `ee-badge.png`, and app icons that are not exactly 192×192 / 512×512 (rules in `EEMTS_ZIP_ICONS`).
* **CI (`.github/workflows/ci.yml`):** every push and pull request to `main` runs `npm ci` + `npm run check`, the production-marker check, a check that the committed `assets/react/` matches a fresh build, `php -l`, PHPStan and the PHPCS gate (PHP 8.3), PHPUnit on PHP 8.1 and 8.3, and `composer build:zip` (the ZIP is kept as the `eemts-plugin-zip` build artifact). A red run means the change is not releasable. A non-blocking `End-to-end` job runs the Playwright suite against WordPress in wp-env.
* **Static analysis (6.9.6, run from the git root):** `composer analyse` (PHPStan level 5 with WordPress stubs; `phpstan.neon.dist`, existing notices in `phpstan-baseline.neon`, never add to it), `composer lint:php` (PHPCS WordPress security and database sniffs from `phpcs.xml.dist`; fails only on findings beyond `phpcs-baseline.json`; after fixing findings run `php bin/phpcs-baseline.php --update`), `npm run lint` (ESLint with Babel's TypeScript parser and the React hooks rules; TypeScript 7 has no compiler API, so typescript-eslint cannot run and `tsc` stays the type checker).
* **`@ts-nocheck` ratchet:** only `frontend/src/runtime/state.ts` may opt out of type checking, and it may only shrink. Put new runtime logic in typed modules (as `runtime/multipart.ts` and `runtime/dataWindow.ts`) and lower `STATE_MAX_LINES` in `frontend/tests/type-safety-ratchet.test.ts` when `state.ts` gets shorter.
* **End-to-end (needs Docker):** `npx wp-env start`, `npx wp-env run cli wp rewrite structure '/%postname%/' --hard`, `npx wp-env run cli wp eval-file wp-content/e2e/setup/setup.php`, then `npm run e2e` (`e2e/playwright.config.ts`; fixture user `e2e.fieldworker@example.org`, PIN 2468). Run `npx playwright install chromium` once.
* **React layer** (run from the git root; Node 20+): `npm ci` once, then `npm run check` (type check, ESLint, production build, then Vitest, which also runs the freshly built bundle). `npm run build` writes `assets/react/eemts-react.min.{js,css}`; `npm run watch` rebuilds unminified on save (never package a watch build: `build:zip` rejects it). `npx vitest run frontend/tests/mount.test.tsx` runs one file. The built bundle is committed and shipped, so rebuild and commit it with every `frontend/` change.
* PHP 8.3 is installed via WinGet but may not be on the shell PATH. A `php.ini` next to `php.exe` enables openssl, mbstring, fileinfo, sodium, curl and zip (a WinGet upgrade may remove it; without it OpenSSL is off). Lint every PHP file with:
  ```bash
  PHP="$LOCALAPPDATA/Microsoft/WinGet/Packages/PHP.PHP.8.3_Microsoft.Winget.Source_8wekyb3d8bbwe/php.exe"
  for f in $(find . -name "*.php"); do "$PHP" -d error_reporting=-1 -l "$f" | grep -v "^No syntax errors"; done
  ```
  For scripts that need OpenSSL, add `-d extension_dir=<that folder>/ext -d extension=openssl` and set `OPENSSL_CONF` to `<that folder>/extras/ssl/openssl.cnf`.
* Hand-edited CSS keeps a committed `.min.css` twin (`assets/css/eemts-portal.css`, `eemts-admin.css`). No minifier script is committed: `lightningcss` (installed as a Vite dependency) with default `minify: true` reproduces `eemts-portal.min.css` byte-for-byte, so regenerate it with `require('lightningcss').transform({ filename, code, minify: true })`. All JS is built by Vite into `assets/react/`.

### Request flow (spans several files)
1. **Bootstrap** (`eemts-ministry-tracker.php`): an `spl_autoload_register` autoloader maps `EEMTS\Foo\Bar` to `includes/Foo/Bar.php`, so a new class needs no `require`. On `plugins_loaded`, `Installer::maybe_upgrade()` runs first, then each subsystem's static `::init()` (`SystemLogger`, `SmtpMailer`, `PwaHandler`, `PrivacyCompliance`, `DriveBackupWorker`, `RestRoutes`, plus `AdminMenu` in admin only).
2. **Schema upgrades:** `maybe_upgrade()` reruns `create_tables()` (`dbDelta`) and `seed_defaults()` whenever the stored `eemts_db_version` option differs from `Installer::DB_VERSION`. Bumping `DB_VERSION` is therefore how schema changes reach existing sites.
3. **Portal page:** a `template_include` filter swaps in `templates/portal-shell.php` for any page with post meta `_eemts_full_portal = '1'`, bypassing the active theme. The shell inlines `window.EEMTS_CONFIG` (including the Chart.js CDN URL, which the analytics screen loads on demand), the inline Lucide icons and a boot-failure recovery card, then loads `assets/css/eemts-portal.min.css` and the React ES-module bundle (`assets/react/eemts-react.min.js` + `.min.css`, `?ver=<version>.<mtime>`). There is no Bootstrap and no legacy `<script>` tag.
4. **Portal runtime:** `frontend/src/runtime/` holds the former legacy modules as TypeScript (`ui`, `i18n`, `offline-queue`, `stories`, `governance-hub`, `modals`, `state`). `runtime/index.ts` `initPortalRuntime()` installs them in that order inside the bundle before React mounts; they still talk through the `window.EEMTS_*` globals the React screens read. The bundle splits into content-hashed chunks in `assets/react/chunks/`, which `ReactScreens::chunk_files()` adds to the service-worker precache list automatically.
5. **REST** (`RestRoutes.php`): every route passes through `safe_dispatch()`. Access is controlled by `permission_callback`: `require_authenticated`, `require_user_manager`, `require_admin_or_user_manager`, or `__return_true` for public auth and bootstrap endpoints. Scope-level (jurisdiction) checks happen inside handlers via `RbacGuard`.
6. **PWA:** the manifest, service worker, and icon are served from the `?eemts_pwa=manifest|sw|icon` query var on the home URL, not from static files.

---

## 1. System Identity & Technical Architecture

* **Product:** Evangelism Explosion Ministry Tracking System (`eemts-ministry-tracker`) — a multi-tier global ministry operations, analytics, calendar, inventory, governance, and storytelling platform for Evangelism Explosion International (EEI).
* **Current Version:** read it from `EEMTS_VERSION` in `eemts-ministry-tracker.php`, which was `6.9.2` when this was written. This is a WordPress plugin (requires WP 6.2+ and PHP 8.1+) with the PSR-4 namespace `EEMTS\*`, no Composer runtime dependencies. All portal JS (React screens and the TypeScript runtime, §9) is built with Vite from `frontend/` into `assets/react/`.
* **Backend Stack:**
  * **Entrypoint:** `eemts-ministry-tracker.php` (`EEMTS_VERSION`, `EEMTS_PLUGIN_DIR`, `EEMTS_PLUGIN_URL`).
  * **Database:** `includes/Database/Installer.php` — **29 standalone `dbDelta()` tables** (`wp_eemts_*`), mirrored in `uninstall.php`. Every table must use `PRIMARY KEY  (id)` (two spaces) and standalone `CREATE TABLE` statements.
  * **REST API:** `includes/Api/RestRoutes.php` — **73 JSON endpoints** under `/wp-json/eemts/v1/*`, wrapped in `safe_dispatch()` `\Throwable` guards.
  * **Auth & RBAC:** `includes/Auth/SessionManager.php`, `RbacGuard.php`, `UserManager.php` — passwordless authentication (4-digit PIN, WebAuthn Fingerprint/Face ID passkeys, Google Workspace SSO, RFC 6238 TOTP 2FA) and hierarchical RBAC (`Global → Continent → Region → Nation → Zone → Church`).
  * **Storage & Cloud Sync:** `includes/Storage/LocalMediaStore.php` & `DriveBackupWorker.php` — client-compressed media storage + bidirectional Google Drive mirroring.
  * **PWA & Offline Engine:** `includes/Pwa/PwaHandler.php` — dynamic `manifest.json` and Service Worker (`?eemts_pwa=sw`).
* **Frontend Stack:**
  * **Shell:** `templates/portal-shell.php` (full-canvas portal UI; never inject an `ob_start()` regex that strips `//` inside inline `<script>` tags).
  * **Admin:** `includes/Admin/AdminMenu.php` + `assets/css/eemts-admin.css` (`.min.css`). WP Admin pages are grouped Setup / People / Operations / Communications / System (6.11.1). Day-to-day user access (grant, edit, revoke, resend welcome, PIN reset link, 2FA reset: `POST /admin/users/{id}/support`) lives in the portal Admin tab; WP Admin → Roles & Users is for roles, capabilities and emergency recovery.
  * **Libraries:** React 19 (bundled), Tailwind CSS 3.4 (`tw-` utilities, generated at build time), Chart.js `4.4.1` (CDN, loaded on demand by the analytics screen), Lucide icons `0.469.0` (inline everywhere: the portal's `Icon` set, and `AdminMenu::ICONS` / `self::the_icon()` in WP Admin since 6.11.1; never load Lucide from a CDN), Open Sans (`400`–`800`). **No Bootstrap:** it was removed in 6.9.2 and `frontend/tests/bootstrap-free.test.ts` keeps its classes, `data-bs-*` attributes, `*.bs.*` events and `--bs-*` variables out.
  * **Portal JS:** `assets/react/eemts-react.min.js` + `.min.css` + `assets/react/chunks/*.min.js`, built from `frontend/src/` (React screens, overlays, forms and the `frontend/src/runtime/` modules: `ui.ts` (`window.EEMTS_UI`, `EEMTS_Auth`, toasts, flags, `EEMTS_registerModuleVersion()`), `i18n.ts`, `offline-queue.ts`, `stories.ts`, `governance-hub.ts`, `modals.ts`, `state.ts` (boot orchestrator, workspace state, filters, inactivity monitor)).
  * **Shell conventions:** hidden backing controls use `.eemts-hidden`, phone-only bars `.eemts-mobile-only`; tabs are `button.eemts-tab-link[role="tab"][aria-controls="pane-x"]` with panes `.eemts-tab-content > .eemts-tab-pane[.active]`, switched by `activatePortalTab()` (`frontend/src/overlays/chromeController.ts`), which dispatches `eemts:tab-shown`.

---

## 2. Dual-Agent Execution Rules (Antigravity & Anthropic)

Both **Anthropic (Claude)** and **Antigravity** must adhere to these operational rules on every task:

1. **Inspect Before Editing:** Never guess line numbers, DOM IDs, or function boundaries. Read the target section first and verify exact anchors.
2. **Surgical Edits & Function-Inventory Preservation:**
   * When editing large runtime files (`frontend/src/runtime/state.ts`, `governance-hub.ts`, `modals.ts`, `stories.ts`), **never** replace broad ranges between two distant function names without asserting that 100% of original `function <name>(` declarations remain intact afterward.
3. **Source + Minified Twin Lockstep:**
   * Production templates enqueue `.min.css` and the built `assets/react/*.min.js` exclusively.
   * **Every** edit to a hand-written `.css` file in `assets/css/` **must** regenerate its `.min.css` twin in the same turn, and every `frontend/` edit must be followed by `npm run build` and a commit of the rebuilt `assets/react/` files. Never ship un-synced `.min.*` files.
4. **Version Lockstep Across 4 Files:**
   * Any release bump must update the exact version string simultaneously in:
     1. `eemts-ministry-tracker.php` (`* Version:` header and `define( 'EEMTS_VERSION', 'X.Y.Z' );`)
     2. `includes/Database/Installer.php` (`private const DB_VERSION = 'X.Y.Z';`)
     3. `README.txt` (`Stable tag: X.Y.Z`)
     4. `CHANGELOG.md` (new top release section)
   * Also update `window.EEMTS_registerModuleVersion('state', 'X.Y.Z')` in `frontend/src/runtime/state.ts` (and rebuild).
5. **Exact Archive Structure:**
   * Distributable ZIPs (`eemts-ministry-tracker-vX.Y.Z.zip`) must contain **284 files** rooted under `eemts-ministry-tracker/` (updated from 282 with +2 Story Export API classes `includes/Api/StoryExportKeyManager.php` and `includes/Api/Controllers/StoryExportController.php`): 226 base PHP/CSS/asset/doc/root files (including 14 tab classes in `includes/Admin/Tabs/`, with `CLAUDE.md` excluded from production ZIPs since 6.11.2), 29 `index.php` directory-listing guards, 2 single-line `.min.css` files (`eemts-portal.min.css`, `eemts-admin.min.css`), 7 PNGs in `assets/icons/`, and the 20 built React ES module files in `assets/react/` (`eemts-react.min.js`, `eemts-react.min.css`, plus 18 content-hashed chunks `assets/react/chunks/<name>-<hash>.min.js`). If you add or remove a file, update this count, Gate 1 and `EEMTS_ZIP_EXPECTED_FILES` in `bin/build-plugin-zip.php`.

---

## 3. UI/UX Design Constitution & Universal Prohibitions

EEMTS follows a calm, high-trust, executive light-first aesthetic grounded in Evangelism Explosion International's brand identity, paired with full Dark Mode parity.

### A. Official EEI Brand Palette & Typography
* **Color Tokens (`eemts-portal.css`):**
  * `--ee-blue: #003595` (Pantone 661 C — primary brand anchor)
  * `--ee-light-blue: #4f87a9` (Pantone 7697 C)
  * `--ee-muted-green: #81a7a1` / `--ee-muted-green-deep: #34635c`
  * `--ee-gold: #d3b337` (Pantone 7752 C — milestones & pinned highlights)
  * `--ee-tan: #d2cba4` (EE Story Coaching editorial card)
  * `--ee-danger: #c22026`
  * `--ee-bg: #f3f5f7` | `--ee-surface: #ffffff` | `--ee-border: #e4e8ec` | `--ee-text: #231f20` | `--ee-muted: #7b858b`
* **Font Thickness & Hierarchy (`Open Sans`):**
  * `700`: Hero greeting title, KPI headline numbers, primary auth headings, the EEMTS wordmark. Nothing heavier; `frontend/tests/typography.test.ts` lists the selectors allowed 700.
  * `600`: Section/card titles, active tabs, buttons, pill labels.
  * `500`: Secondary labels and table headers.
  * `400`: Body copy and narrative stories.
* **Type scale (6.10.x):** font sizes come only from `--ee-fs-xs` (12px) … `--ee-fs-2xl` (28px) and `--ee-fs-display` (40px), or `tw-text-fs-*` in React; never a raw rem/px size, an inline `fontSize`, `tw-text-[…]`, or text under 12px. Secondary text uses `--ee-muted-text` / `tw-text-eemts-muted-text` (`--ee-muted` is for icons, borders and focus only). Letter-spacing only through `--ee-tracking-tight|snug|caps`, no italics. Steps and uses: `BRAND_TOKENS.md` §3.
* **Control Dimensions:** Standardize inputs, selects, and search wrappers to `height: 38px` (`12px` border radius).

### B. Strict Universal Prohibitions (Never Violate)
1. **NO Generic AI Borders or Colored Accent Stripes:**
   * Never put `border-top: 3px solid ...`, `border-left: 3px solid ...`, or heavy outlines on individual event cards, list rows, or calendar agenda rows. Use borderless (`border: 0`), soft-elevated surfaces (`box-shadow: 0 2px 12px rgba(16, 24, 40, 0.045)`).
2. **NO Solid Blue Focus Borders or Outlines:**
   * All `:focus`, `:focus-visible`, and `:focus-within` states across inputs, selects, textareas, and search boxes keep neutral borders (`border-color: var(--ee-border) !important`) and `outline: none !important`. Never blue.
   * Keyboard focus must still be visible (WCAG 1.4.11, 3:1): `:focus-visible` on inputs, selects and textareas shows the neutral ring `box-shadow: 0 0 0 2px var(--ee-muted) !important` (6.9.6); buttons and links show `outline: 2px solid var(--ee-muted)`. Mouse `:focus` alone shows no ring.
3. **NO Stadium `999px` Capsules:**
   * Harmonize all cards (`16px` radius) and all filter pills, badges, segmented controls, search boxes, and buttons (`12px` radius). Reserve `50%` circles solely for circular icon buttons and indicator dots.
4. **NO Title Redundancies:**
   * Never place an uppercase eyebrow label (`eemts-section-eyebrow`) directly above a heading that repeats the same concept (e.g., never `TRAINING PROGRAMS` above `Offered Training Programs`, or `FIELD STORIES` above `Global Stories`). Keep dynamic empty eyebrow placeholders (`id="eemtsRecordDrawerEyebrow"`, etc.) only where JS populates dynamic context.
5. **NO Unstyled Dark Mode Surfaces (`html[data-eemts-theme="dark"]`):**
   * Declare `color-scheme: dark;` on `html[data-eemts-theme="dark"]`. Every white surface (`#fff` / `#ffffff`) or `:hover` background must have an explicit dark counterpart (`#0f172a` for inputs/search wraps, `#131c31` for cards/bars, `#18233c` for hover states, `#94a3b8` for placeholders). Never allow white text on a white background.

### C. Layout, Navigation & Media Standards
* **Hero Action & Filter Row:**
  * `Filters` button sits on the **left** and `Install App` + `+ New Record` sit on the **right** of the **same row** (`.eemts-hero-action-row`) with zero negative-margin overlap.
  * Expanding `Filters` opens `.eemts-filter-drawer` cleanly below the row; on mobile (`< 768px`), the 6 filters render as a compact **2-column × 3-row grid**.
  * The row fits one line down to 320px (6.11.1): on phones `Filters` shrinks and truncates (icon + count when filters are set), `Install App` and `Reset` are icon buttons, and `New Record` reads `New` at `<= 400px`; the hidden words stay for screen readers. The action group never shrinks, so nothing overlaps.
* **No Sticky Filter or Scope Bar (6.11.1):** the filter row scrolls with the page on every tab and every device. The directional sticky filter bar and the sticky scope bar (`#eemts-sticky-scope-bar`) were removed; do not bring back `position: sticky`/`fixed` or scroll listeners for them. `frontend/tests/mobile-nav.test.ts` checks this.
* **Authentic Flags & Scope Icons:**
  * Render actual national flags (`flagcdn.com` SVG with `w80` PNG + `flag-icons` fallbacks, cached Cache-First in `PwaHandler.php`).
  * Render realistic multi-layer SVG emblems for **Global** (shaded Earth with continents), **Continent** (continental landmass silhouette), and **Region** (connected multi-nation territory & pin map).
* **Calendar & Upcoming Events:**
  * Upcoming Events shows the 12-month quick-jump bar (no `All` option; current calendar month color-coded in EE Blue), 7-day strip, and borderless event cards without progress bars, `Ongoing` pills, event codes, or program dots.
  * Calendar uses a single-row filter toolbar, right-aligned `+ Add Event`, dot-free event pills, unified Week/Month grid borders, and **Mark as Pinned** on existing events (`POST /calendar/pin-toggle`) rather than standalone pinned-event creation.

---

## 4. Authentication, PWA & Resilience Invariants

1. **0ms Decoupled Login Controls (React `AuthGate`, `frontend/src/auth/`):**
   * All login screen controls (`Continue`, `Verify PIN`, `Verify 2FA`, `Save PIN`, `Fingerprint / Face ID`, `Google SSO`, `Forgot PIN`) must be bound synchronously on `DOMContentLoaded` **before** awaiting `/bootstrap`. Never gate login button bindings behind network responses.
2. **Pre-Paint Session Guard (`html.eemts-session-active`):**
   * `<head>` checks `$server_authed` and `localStorage.eemts_session_expires_at` (`45m` sliding window, a non-secret hint) before `<body>` paints so refreshes within the safe window never flash `#eemts-auth-screen`.
   * The session token is **never** persisted to `localStorage` (since 6.9.1). It lives in memory in `window.EEMTS_Auth` (`frontend/src/runtime/ui.ts`), and the HttpOnly cookie is the primary transport. Every REST call must send `EEMTS_Auth.headers(method)`, which adds `X-EEMTS-CSRF` on writes (required for cookie-authenticated non-GET requests outside `RestRoutes::CSRF_EXEMPT_ROUTES`) and `X-EEMTS-Cache-Scope` (the service worker caches API reads only when this is present).
   * Transient `/bootstrap` network timeouts must **not** clear the client session state unless the server explicitly returns `authenticated: false` (`200 OK`) or `401`/`403`.
   * **Second factor (6.9.5):** every session is issued through `SessionManager::issue_session_for_email()`. Pass `$second_factor_verified = true` only after an Authenticator code or passkey was checked; otherwise an account with 2FA on gets the TOTP step, and an account where `RbacGuard::requires_mfa()` is true (context key `requiresMfa`) but has no 2FA gets an `mfa_pending` session that `RestRoutes::enforce_mfa_enrolment` confines to `MFA_ENROLMENT_ROUTES` until `/auth/totp/enable` succeeds. Never add a sign-in path that issues a session another way.
   * **Content Security Policy (6.9.6):** the shell sends `script-src` with a per-request nonce (`ReactScreens::csp_nonce()`, policy in `ReactScreens::content_security_policy()`). Every inline `<script>` in `portal-shell.php` must carry `nonce="<?php echo esc_attr( $eemts_csp_nonce ); ?>"`; never use inline event handlers (`onclick=`, `onerror=`) in markup or HTML strings; a new external script, image or API host must be added to the policy. `frontend/tests/contract.test.ts`, `rtl.test.ts` and `ContentSecurityPolicyTest` enforce this.
   * **Machine translation (6.9.5):** send only interface text. Mark any element that shows names, places, notes or stories `translate="no"`; `Translator::is_safe_for_machine_translation()` is the server backstop.
3. **Service Worker Rules (`includes/Pwa/PwaHandler.php`):**
   * Call `self.skipWaiting()` on `install` and `self.clients.claim()` on `activate`.
   * Use **Network-First (`cache: 'no-store'`)** for HTML navigation (`req.mode === 'navigate'`) so refreshes never serve stale logged-out HTML or outdated script version tags; fall back to `PORTAL_URL` cache only when offline.

---

## 5. Google Drive Story Storage & Data Integrity Rules

* **Universal Google Drive Folder Hierarchy (`DriveBackupWorker::process_story_backup()`):**
  ```text
  Universal Master Folder
  └── {Continent}
      └── {Region}               (included when applicable and distinct from Continent/Nation)
          └── {Nation}
              └── {Training Program}
                  └── {EVENT_CODE} - {YYYY-MM-DD}
                      ├── {EVENT_CODE}-Story-01.txt
                      └── [All Story Photos & Videos]
  ```
* Always pass `supportsAllDrives=true` and `includeItemsFromAllDrives=true` to Google Drive v3 endpoints, reuse existing folder IDs across sibling stories with the same `record_code`, and deduplicate media by `drive_file_id`, `local_url`, and `mime_type + file_size`.
* **Story Author Attribution:** Always parse `Submitted By:` / `Author:` lines from story `.txt` files (`DriveBackupWorker::extract_submitted_by_from_text()`) and filter out generic email prefixes (`hello`, `info`, `admin`, `support`, `noreply`) so real submitter names appear on every story card.

---

## 6. Security & Database Hygiene

* **SQL:** Every dynamic query in PHP must use `$wpdb->prepare()` with explicit `%d`, `%s`, or `%f` placeholders. Emails are stored lowercase, so compare with `email = %s` on a lowercased value; never use `LOWER(email)`, which defeats the index.
* **RBAC:** Admin status comes only from the `can_configure_system` capability or WP `manage_options`, never from role-name text. Non-admin user managers are bounded by `RbacGuard::scope_rank()` ceilings in `RestRoutes`.
* **Passkeys:** Every assertion is signature-verified against the stored SPKI key (`UserManager::get_passkey_key`). Do not reintroduce credential-ID-only checks.
* **Story media:** Never expose `wp-content/uploads/eemts-stories/` URLs to clients; use `LocalMediaStore::client_url()`, which routes through the authenticated `GET /media/{id}`. Uploads (6.9.6): `apiFetch` sends story files as multipart while online (`frontend/src/runtime/multipart.ts`) and `RestRoutes::unpack_multipart_payload()` (rest_pre_dispatch, priority 4) turns them back into `stories[].files[].tmp_path`; `LocalMediaStore` moves a temp file only if `is_uploaded_file()` is true. Never trust a client-sent `tmp_path` or `size`.
* **Request limits (6.9.6):** `RestRoutes::USER_RATE_LIMITS` + `enforce_user_rate_limits` (rest_pre_dispatch, priority 7) return 429 per user; add a rule there for any new expensive route. Translation also has a daily budget (`Translator::consume_translation_budget()`).
* **Unique keys (6.9.6):** `users.email`, passkey `credential_id` and inventory `(nation_id, program_id, language, material_type)` are unique. Write stock lines only through `RestRoutes::upsert_stock_line()`; never read-modify-write `init_qty`.
* **`/data` (6.9.6):** select named columns (never `w.*` / `i.*`), filter and page in SQL. It returns a year window (`window.from`, `window.olderYears`); the client asks for `window=all` only when the user picks an older year or All Years.
* **Secrets at Rest:** Encrypt all API keys, SMTP passwords, Service Account JSON, and webhook secrets via `EEMTS\Security\Crypto::encrypt()` / `get_secret_option()`.
* **XSS & Output Escaping:** Escape all HTML attributes and text in PHP (`esc_html`, `esc_attr`, `esc_url`) and in JS (`window.EEMTS_UI.escapeHtml`).
* **Input Validation:** Validate uploaded media binary headers with `finfo` (`LocalMediaStore::detect_safe_mime()`) and enforce consent safeguarding (`yes`, `no`, `context`).

---

## 7. Mandatory Pre-Release Verification Gate

Before delivering any updated plugin ZIP, agents must run an automated verification script confirming **all 7 gates pass with 0 errors**:

1. **Archive Completeness:** Exactly `284` non-empty files under `eemts-ministry-tracker/`, including a production React bundle (`composer build:zip` enforces both).
2. **Version Parity:** `eemts-ministry-tracker.php`, `Installer.php`, `README.txt`, `CHANGELOG.md`, and module version registrations match identically.
3. **SQL & Uninstall Parity:** All `29` `dbDelta()` tables in `Installer.php` match `uninstall.php` with valid `PRIMARY KEY  (id)` syntax.
4. **PHP Syntax & Method Resolution:** Zero unclosed quotes/delimiters, no UTF-8 BOM, and all `\EEMTS\*::method()` / `self::method()` calls resolve to existing methods.
5. **JS Build & Tests:** `npm run check` passes (TypeScript, production build, Vitest including the built-bundle and `bootstrap-free` tests), the committed `assets/react/eemts-react.min.js` is a production build, and inline `<script>` blocks in `portal-shell.php` are balanced.
6. **DOM ID & HTML Balance:** Zero `document.getElementById('...')` references to undefined DOM IDs, zero duplicate static IDs in `portal-shell.php`, and balanced HTML tags.
7. **CSS Validity:** Balanced `{}` braces across all `.css` and single-line `.min.css` files, with `0` regressions against the UI Prohibitions in Section 3B.
## 8. UI & UX Standards (Forms, Tables, WordPress Isolation & Adopted Product Patterns)

Every screen, modal, drawer, and WP Admin panel in EEMTS must comply with these mandatory UI/UX engineering standards:

### A. Core Form, Table & WordPress Isolation Rules
1. **Inline Form Validation & Submit Loading States:**
   * Every form (`Workshop`, `Implementation`, `Story Studio`, `Strategic Plan`, `Restock`, `User Access`, `Auth/PIN/2FA`) must display **field-level inline validation errors** immediately adjacent to the invalid input (never rely solely on `alert()` or generic top banners) and disable the submit button with a clear loading state (`Saving...`, `Verifying...`, `Compressing photo X of Y...`) until the REST request resolves or rejects.
2. **100% Mobile-Responsive Tables:**
   * Every data table (`Workshops`, `Implementations`, `Inventory`, `Restocks`, `Leaderboard`, `Audit Logs`, `WP Admin Tables`) must wrap in `.table-responsive` with clean horizontal scroll ergonomics on narrow viewports (`< 768px`), sticky or priority-visible primary identifier columns, `44px` minimum touch targets on action buttons, and zero clipped text.
3. **Clean Modern Dashboard Spacing Without WordPress Core Clashes:**
   * Maintain generous, consistent spatial rhythm (`16px`–`24px` card padding, `16px`–`24px` grid gutters, `38px` unified input height) while scoping all portal rules inside `.eemts-portal-body` and all admin rules inside `.eemts-adm-wrap` so EEMTS never collides with WordPress core styles (`#wpadminbar`, `#adminmenu`, `.wrap`) or active theme stylesheets.

### B. Adopted Modern Product Patterns (Include & Enforce)
These 13 transferable patterns align directly with EEMTS's global field ministry mission and calm executive aesthetic:

* **Mobile Ergonomics & Feedback:**
  * **Bottom-Anchored Ergonomics:** Keep primary mobile tab switching (`#eemts-mobile-bottom-nav`) in the bottom thumb zone (`< 768px`). The `Filters` row is not sticky (§3C).
  * **Proportional Visual Timelines:** Render multi-day workshops, implementation semesters, and calendar blocks proportionally to their date span while highlighting open schedule windows.
  * **Celebratory Micro-Feedback:** Pair tactile button press scale-down (`scale(0.985)`) and `EEMTS_UI.haptic('tap' | 'success')` with calm confirmation toasts when fieldworkers complete onboarding, submit a story, or graduate a class.
  * **Live Surface Pinning:** Surface time-sensitive operational counts (pending HFK restock approvals, overdue graduations, offline sync queue count) directly on top-level badges without forcing leaders into nested menus.
  * **Non-Punitive Progress Gauges:** Use rolling momentum meters and segmented gauges (`Activation`, `Discipleship`, `Retention`, `Strategic Plan`) that encourage steady growth rather than punitive zero-reset streaks.
* **PWA Speed, Resilience & Bandwidth:**
  * **App Shell & Skeleton Choreography:** Cache versioned `.min.js`/`.min.css` assets via Service Worker for `< 50 ms` shell paint while displaying content-shaped `.eemts-skel` shimmer skeletons until `/data` and `/governance` hydrate.
  * **User-Controlled Data-Saver Mode:** Compress uploaded photos client-side (`EEMTS_UI.compressImageFile()`) and respect low-bandwidth conditions (`EEMTS_Offline.isLowBandwidth()`) by deferring heavy media loads on metered 2G/3G connections.
  * **Offline Action Queuing:** Persist offline form submissions and edits immediately to IndexedDB (`EEMTS_Offline.enqueue()`) with a visible `"Saved locally — syncing"` status bar and automatic background replay when connectivity returns.
* **SaaS & Workspace Power:**
  * **Universal `Cmd/Ctrl + K` Command Palette:** Keep `#eemtsCommandSearchModal` indexed across all Continents, Regions, Nations, Programs, Workshops, Implementations, and quick actions.
  * **Optimistic UI Updates:** Apply immediate visual updates for low-risk toggles (Calendar event pinning, Featured Story stars, notification dismissals) with automatic rollback and error toast if the server rejects the request.
  * **Contextual Right-Hand Inspector Drawer:** Open record details, cohort drilldowns, and local church profiles inside `#eemtsRecordDetailDrawer` (with multi-layer back navigation) instead of losing scroll position.
* **AI & Collaborative Canvas:**
  * **Split-Screen Output Canvas:** Pair guided inputs on the left with a live interactive preview on the right (as in EE Story Studio's `LIVE STORY PREVIEW` and Email Template previews).
  * **Provenance & Confidence Pills + Inline Approval Cards:** Visually distinguish human-authored narratives from glossary-locked AI translations (with `"Show Original"` toggle), and display explicit delta/approval cards in Restock and Deletion review queues.

### C. Explicitly Excluded Patterns (Do Not Add to EEMTS)
* **Dynamic Ambient Color Sampling (Spotify-style):** Excluded—would override official EEI brand tokens (`#003595`) and break Dark Mode contrast guarantees.
* **Tinder-Style Swipe-to-Approve Card Stacks:** Excluded—creates accidental-tap risk on high-stakes governance approvals and record deletions.
* **Hidden Slash-Command (`/`) Editors:** Excluded—fieldworkers on mobile need explicit, guided Story Studio archetypes rather than hidden markdown shortcuts.
* **Header Live/Sandbox Environment Switchers:** Excluded—EEMTS manages live operational ministry records with RBAC audit logs; a dual-mode toggle risks accidental sandbox entries.

---

## 9. Screen-by-Screen React Migration

The migration is complete: every pane, overlay, form and the sign-in screen is React, and the former legacy modules run as the TypeScript runtime in `frontend/src/runtime/`. Full playbook: `frontend/README.md` (repository root).

* **Pieces:**
  * `frontend/src/` (React 19 + TypeScript, built by Vite) → `assets/react/eemts-react.min.js` + `.min.css` + content-hashed on-demand ES module chunks in `assets/react/chunks/<name>-<hash>.min.js`.
  * `includes/Frontend/ReactScreens.php`: the screen and feature ids, the bundle tags in `portal-shell.php`, `EEMTS_CONFIG.react` and the service-worker precache list. The legacy UI is gone, so every screen and feature is always on and the tags are always printed: the old `eemts_react_screens` option, its filter and the `?eemts_react=` preview are ignored (they could only produce empty tabs or a blank page with no sign-in). WP Admin → System Health reports a stale saved option and deletes it (`AdminMenu::post_save_react_screens`). Never reintroduce a switch that can turn a screen off.
  * Chunk file names carry a content hash and `vite.config.ts` uses `base: './'`, so a cache can never pair a new entry with an old chunk and preloads resolve inside `assets/react/`. `ReactScreens::chunk_files()` globs the folder; the entry and CSS keep fixed names with `?ver=<version>.<mtime>`.
  * Screen ids = pane ids: `analytics`, `workshops`, `implementations`, `calendar`, `restocks`, `stories`, `admin` → `#pane-<id>`. Keep `ReactScreens::SCREENS` and `frontend/src/screens/index.ts` `SCREEN_IDS` identical (a Vitest contract test enforces it).
  * **Bridge in `runtime/state.ts`:** `window.EEMTS_Legacy` (`getState`, `apiFetch`, `refreshWorkspace`, `renderCurrentViews`, `filterByTimeframe`, `isHfkRecord`, `getCategoryLabels`, `getAnalyticsInput`, and `actions`: the record row actions shared with the legacy tables plus drilldown, nation drill, tab and stories navigation, typed as `LegacyActions` in `frontend/src/legacy.ts`) plus `window` events `eemts:context-ready`, `eemts:data-updated` (end of `renderCurrentViews()`), `eemts:pins-changed` (`EEMTS_togglePinnedRecord`), `eemts:calendar-jump` (global Year / From filter) and the existing `eemts:scope-changed`. `runtime/governance-hub.ts` adds a bridge on `window.EEMTS_GovernanceHub` (React reads its payload and asks it for every change) (`getCurrent`, `getStoryRequest`, `reload`, `setStoryFeatured`, `openStoryManager`, plus `getHistory`, `getLoadState`, `openScope`, `goToCrumb`, `selectProgram`, `openUpcomingEvent` and the modal openers, typed in `frontend/src/governance.ts`) and the `eemts:governance-updated` event. Record forms: `runtime/modals.ts` opens `window.EEMTS_ReactForms` (`openInReact()`), exposes `notifySaved(meta)` for forms saved outside it, and `runtime/ui.ts` exposes `getLanguageCatalog()`. React reads all of these, so do not rename or remove them.
* **Features** (React parts that are not panes): `ReactScreens::FEATURES` = `frontend/src/features.ts` `FEATURE_IDS` (contract-tested), always on, like the screens. `forms` serves the record forms from `frontend/src/forms/` (Workshop, Implementation, Restock, Add Books and HFK Guidance; shared helpers in `forms/common.tsx`, stock rules and the approval delta card in `forms/stock/`); a crashing form closes and shows an error toast with a Reload action; the forms stay registered for the next request.
* **Status:** all seven screens (`analytics`, `workshops`, `implementations`, `calendar`, `restocks`, `stories`, `admin`) are built and always on. The legacy panes, `assets/js` modules and Bootstrap are retired; the bridges now live in the TypeScript runtime (`frontend/src/runtime/`). The React dashboard hosts the Story Coach, Strategic Plan and Identity Wall, and the governance hub hosts the National Stock card, as legacy islands (moved, not copied), so keep their markup and modules until they migrate. The two record tables share `frontend/src/records/`. `stories` and `restocks` both read the governance hub's own scope state through its bridge.
* **Rules for React screens:**
  1. The runtime (`runtime/state.ts`) owns session, filters and data. Read with `useLegacyState(selector)`; call the API through `apiFetch`/`apiPost` from `frontend/src/legacy.ts` (shared auth header, CSRF, offline queue, 401 retry). Never `fetch()` the REST API directly and never mutate legacy state; after a write call `getLegacy().refreshWorkspace()`.
  2. A mounted screen renders into `[data-eemts-react-root]` inside its pane; the pane gets `.eemts-react-owned`, which hides the legacy children. There is no legacy screen to hand back to: every error boundary (screens, sign-in, forms) must render `RecoveryPanel` or a Reload toast from `frontend/src/ui/Recovery.tsx`, never `null`, and a failed chunk download reloads once by itself (`maybeAutoRecover`). If the bundle never starts, the inline `window.EEMTS_recoverReload` / boot fallback in `portal-shell.php` shows a static recovery card. `frontend/tests/recovery.test.tsx` enforces this.
  3. Sections 3, 4, 6 and 8 apply unchanged: `--ee-*` tokens, no accent stripes, no blue focus outlines, 12px/16px radii, dark-mode parity, inline validation, `.eemts-ui-table-wrap` for tables, escaping (React escapes text; never use `dangerouslySetInnerHTML` with server data). Scope any new CSS under the screen's own class. Bootstrap is gone (6.9.2): use the `frontend/src/ui/` primitives, the shell classes in §1 and `tw-` utilities. `frontend/tests/bootstrap-free.test.ts` fails on any Bootstrap class, `data-bs-*` attribute, `*.bs.*` event, `window.bootstrap` or `--bs-*` variable in `frontend/src`, the shell or the portal stylesheets.
  4. Removing a runtime bridge or a shell backing control: first move every reader to React, delete both in the same change, and keep Gate 6 (DOM IDs) green.
  5. Every screen change: `npm run check`, `vendor/bin/phpunit`, commit the rebuilt `assets/react/` files, then `composer build:zip`.
  6. **Brand tokens only (strict).** Every new React component takes its colours, fonts, radii and shadows ONLY from the EEMTS brand tokens in `BRAND_TOKENS.md` (repository root): the `eemts-*` Tailwind tokens in `tailwind.config.js` (`eemts-primary`, `eemts-secondary`, `eemts-accent`, ...), the `--ee-*` CSS variables, or the existing `eemts-*` classes that already use them. Never use Tailwind's default palette (`blue-*`, `sky-*`, `indigo-*`, `gray-*`, `slate-*`, `zinc-*`, `neutral-*`, ...) or a raw hex that is not in `BRAND_TOKENS.md`. A colour the tokens do not cover is added to `BRAND_TOKENS.md` and `tailwind.config.js` first, with its dark-mode value. Tailwind 3.4 runs in the Vite build with the `tw-` prefix, no preflight, and utilities scoped under `.eemts-portal-body`; `frontend/tests/brand.test.ts` enforces all of this.
  7. **Dates and canvas text (6.9.7).** Never read the month or day of a `YYYY-MM-DD` value through `new Date(str)`: it is UTC midnight, so the previous day west of UTC. Use `parseYearMonth()` / `monthNumberOf()` from `screens/analytics/model.ts`, or compare the strings. Text drawn on a canvas (chart legends, labels) is invisible to the page translator: pass it through `tr()` and `requestTranslations()` (`frontend/src/i18n.ts`).
  8. **Shared controls (6.10.0).** Build a segmented control with `Segmented`, a search box with `SearchField`, and a sortable table header with `SortableTh` + `useSort` + `sortRows` (all `frontend/src/ui/`); give every dropdown `useMenu()` (`frontend/src/components/useMenu.ts`: trigger ARIA, arrow keys, focus in on open and back to the trigger on close). Do not bring back the retired `eemts-seg-pill`, `eemts-gauge-tab`, `eemts-lb-sort-btn` or `eemts-view-btn` markup, per-screen search markup, or a hand-written outside-click handler. Phone numbers use `PhoneField` (country code + number, stored as one `+256 700 123 456` string) and email boxes `EmailInput` (6.11.1); whole-number record fields spread `WHOLE_NUMBER` (`forms/common.tsx`). Charts update in place (`ChartCanvas` in `AnalyticsScreen.tsx`), take colours only from `screens/analytics/palette.ts`, and never add people trained to people reached.
  9. **Stories (6.11).** Build every story view (the reader, the Studio preview) with `StoryArticle` (`frontend/src/stories/`), and keep story content (titles, quotes, names, captions, comments) `translate="no"`. Story comments belong to the story's national team: who may comment is decided on the server (`RbacGuard::can_comment_on_story()`), and the client only shows what `can_comment` allows. Comment writes are never queued offline. Cover stories are picked on the server (`RestRoutes::pick_cover_story()`).
