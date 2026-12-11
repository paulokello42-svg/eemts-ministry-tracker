# CLAUDE.md — EEMTS Engineering & Design Constitution (Antigravity & Anthropic)

This file is the authoritative instruction set for **Anthropic (Claude Code / Claude Agents)** and **Antigravity (Google Antigravity Agentic IDE)** working on **EEMTS (Evangelism Explosion Ministry Tracking System)** (`eemts-ministry-tracker`). Read and follow every rule below before planning, editing, refactoring, or packaging any file.

---

## 1. System Identity & Technical Architecture

* **Product:** Evangelism Explosion Ministry Tracking System (`eemts-ministry-tracker`) — a multi-tier global ministry operations, analytics, calendar, inventory, governance, and storytelling platform for Evangelism Explosion International (EEI).
* **Current Baseline Version:** `6.8.2` (WordPress Plugin, PSR-4 namespace `EEMTS\*`, zero external PHP Composer runtime dependencies, zero Node/Webpack build-chain requirement).
* **Backend Stack:**
  * **Entrypoint:** `eemts-ministry-tracker.php` (`EEMTS_VERSION`, `EEMTS_PLUGIN_DIR`, `EEMTS_PLUGIN_URL`).
  * **Database:** `includes/Database/Installer.php` — **27 standalone `dbDelta()` tables** (`wp_eemts_*`), mirrored in `uninstall.php`. Every table must use `PRIMARY KEY  (id)` (two spaces) and standalone `CREATE TABLE` statements.
  * **REST API:** `includes/Api/RestRoutes.php` — **68 JSON endpoints** under `/wp-json/eemts/v1/*`, wrapped in `safe_dispatch()` `\Throwable` guards.
  * **Auth & RBAC:** `includes/Auth/SessionManager.php`, `RbacGuard.php`, `UserManager.php` — passwordless authentication (4-digit PIN, WebAuthn Fingerprint/Face ID passkeys, Google Workspace SSO, RFC 6238 TOTP 2FA) and hierarchical RBAC (`Global → Continent → Region → Nation → Zone → Church`).
  * **Storage & Cloud Sync:** `includes/Storage/LocalMediaStore.php` & `DriveBackupWorker.php` — client-compressed media storage + bidirectional Google Drive mirroring.
  * **PWA & Offline Engine:** `includes/Pwa/PwaHandler.php` — dynamic `manifest.json` and Service Worker (`?eemts_pwa=sw`).
* **Frontend Stack:**
  * **Shell:** `templates/portal-shell.php` (full-canvas portal UI; never inject an `ob_start()` regex that strips `//` inside inline `<script>` tags).
  * **Admin:** `includes/Admin/AdminMenu.php` + `assets/css/eemts-admin.css` (`.min.css`).
  * **Libraries:** Bootstrap `5.3.2`, Chart.js `4.4.1`, Lucide Icons `0.469.0`, Open Sans (`400`, `500`, `600`, `700`).
  * **Vanilla ES2022 Modules (11 source + 11 single-line `.min.js`):**
    1. `assets/js/ui.js` (`window.EEMTS_UI` — escaping, toasts, modals, real national flags, QR SVG, `runSpatialAudit()`, `EEMTS_registerModuleVersion()`)
    2. `assets/js/i18n.js` (`window.EEMTS_I18N` — 9-language glossary-locked translation engine)
    3. `assets/js/identity-wall.js` (`window.EEMTS_IdentityWall` — EEI Vision, Mission, Core Values, Beliefs)
    4. `assets/js/offline-queue.js` (`window.EEMTS_Offline` — IndexedDB read cache + offline write sync queue)
    5. `assets/js/story-coach.js` (`window.EEMTS_StoryCoach` — 30 field storytelling playbooks)
    6. `assets/js/stories.js` (`window.EEMTS_Stories` — 10-archetype Story Studio wizard, 2 Tim 2:2 chain builder, consent model)
    7. `assets/js/governance-hub.js` (`window.EEMTS_GovernanceHub` — Global/Continent/Region/Nation hubs, Upcoming Events, Directory, Team, Stories Wall)
    8. `assets/js/calendar-hub.js` (`window.EEMTS_CalendarHub` — Unified Month/Week/Agenda calendar & event pinning)
    9. `assets/js/analytics.js` (`window.EEMTS_Analytics` — Trajectory bars, status/church donuts, 15-segment gauge, Story Tracker, Top 10 Leaderboard)
    10. `assets/js/modals.js` (`window.EEMTS_Modals` — Workshop, Implementation, Restock, Add Books, Guidance modals)
    11. `assets/js/state.js` (Boot orchestrator, `wireAuthControls()`, workspace state, directional sticky filter bar, tables, drilldown drawers, inactivity monitor)

---

## 2. Dual-Agent Execution Rules (Antigravity & Anthropic)

Both **Anthropic (Claude)** and **Antigravity** must adhere to these operational rules on every task:

1. **Inspect Before Editing:** Never guess line numbers, DOM IDs, or function boundaries. Read the target section first and verify exact anchors.
2. **Surgical Edits & Function-Inventory Preservation:**
   * When editing large JS files (`state.js`, `governance-hub.js`, `modals.js`, `stories.js`), **never** replace broad ranges between two distant function names without asserting that 100% of original `function <name>(` declarations remain intact afterward.
3. **Source + Minified Twin Lockstep:**
   * Production templates enqueue `.min.js` and `.min.css` exclusively (`state.min.js`, `eemts-portal.min.css`, etc.).
   * **Every** edit to any `.js` or `.css` source file **must** regenerate its corresponding single-line `.min.js` or `.min.css` file in the same turn. Never ship un-synced `.min.*` files.
4. **Version Lockstep Across 4 Files:**
   * Any release bump must update the exact version string simultaneously in:
     1. `eemts-ministry-tracker.php` (`* Version:` header and `define( 'EEMTS_VERSION', 'X.Y.Z' );`)
     2. `includes/Database/Installer.php` (`private const DB_VERSION = 'X.Y.Z';`)
     3. `README.txt` (`Stable tag: X.Y.Z`)
     4. `CHANGELOG.md` (new top release section)
   * Also update `window.EEMTS_registerModuleVersion('<module>', 'X.Y.Z')` in `ui.js`, `governance-hub.js`, `calendar-hub.js`, and `state.js`.
5. **Exact Archive Structure:**
   * Distributable ZIPs (`eemts-ministry-tracker-vX.Y.Z.zip`) must contain **63 files** rooted under `eemts-ministry-tracker/` (45 base PHP/JS/CSS/doc/root files + 13 single-line `.min.js`/`.min.css` files + 5 EE logo/icon PNGs).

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
  * `700`: Hero greeting title, KPI headline numbers, primary auth headings.
  * `600`: Section/card titles, active tabs, buttons, pill labels.
  * `500`: Secondary labels and table headers.
  * `400`: Body copy and narrative stories.
* **Control Dimensions:** Standardize inputs, selects, and search wrappers to `height: 38px` (`12px` border radius).

### B. Strict Universal Prohibitions (Never Violate)
1. **NO Generic AI Borders or Colored Accent Stripes:**
   * Never put `border-top: 3px solid ...`, `border-left: 3px solid ...`, or heavy outlines on individual event cards, list rows, or calendar agenda rows. Use borderless (`border: 0`), soft-elevated surfaces (`box-shadow: 0 2px 12px rgba(16, 24, 40, 0.045)`).
2. **NO Solid Blue Focus Borders or Outlines:**
   * All `:focus`, `:focus-visible`, and `:focus-within` states across inputs, selects, textareas, and search boxes must keep neutral borders (`border-color: var(--ee-border) !important`) with `box-shadow: none !important; outline: none !important`.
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
* **Mobile-Only Directional Sticky Filter Bar:**
  * Never stick the filter bar on desktop or tablet (`>= 768px`).
  * On mobile (`< 768px`), enable sticky behavior **only** on multi-nation jurisdictions (`Region`, `Continent`, `Global`) and **only** on `Dashboard`, `Workshops`, `Implementations`, and `Region/Continent/Global` tabs: transparent at rest, appearing on a white surface when **scrolling down**, and hiding when **scrolling up**.
* **Authentic Flags & Scope Icons:**
  * Render actual national flags (`flagcdn.com` SVG with `w80` PNG + `flag-icons` fallbacks, cached Cache-First in `PwaHandler.php`).
  * Render realistic multi-layer SVG emblems for **Global** (shaded Earth with continents), **Continent** (continental landmass silhouette), and **Region** (connected multi-nation territory & pin map).
* **Calendar & Upcoming Events:**
  * Upcoming Events shows the 12-month quick-jump bar (no `All` option; current calendar month color-coded in EE Blue), 7-day strip, and borderless event cards without progress bars, `Ongoing` pills, event codes, or program dots.
  * Calendar uses a single-row filter toolbar, right-aligned `+ Add Event`, dot-free event pills, unified Week/Month grid borders, and **Mark as Pinned** on existing events (`POST /calendar/pin-toggle`) rather than standalone pinned-event creation.

---

## 4. Authentication, PWA & Resilience Invariants

1. **0ms Decoupled Login Controls (`wireAuthControls()`):**
   * All login screen listeners (`Continue`, `Verify PIN`, `Verify 2FA`, `Save PIN`, `Fingerprint / Face ID`, `Google SSO`, `Forgot PIN`) must be bound synchronously on `DOMContentLoaded` **before** awaiting `/bootstrap`. Never gate login button bindings behind network responses.
2. **Pre-Paint Session Guard (`html.eemts-session-active`):**
   * `<head>` checks `$server_authed` and `localStorage.eemts_session_expires_at` (`45m` sliding window) before `<body>` paints so refreshes within the safe window never flash `#eemts-auth-screen`.
   * Transient `/bootstrap` network timeouts must **not** wipe a valid `eemts_session_token` unless the server explicitly returns `authenticated: false` (`200 OK`) or `401`/`403`.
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

* **SQL:** Every dynamic query in PHP must use `$wpdb->prepare()` with explicit `%d`, `%s`, or `%f` placeholders.
* **Secrets at Rest:** Encrypt all API keys, SMTP passwords, Service Account JSON, and webhook secrets via `EEMTS\Security\Crypto::encrypt()` / `get_secret_option()`.
* **XSS & Output Escaping:** Escape all HTML attributes and text in PHP (`esc_html`, `esc_attr`, `esc_url`) and in JS (`window.EEMTS_UI.escapeHtml`).
* **Input Validation:** Validate uploaded media binary headers with `finfo` (`LocalMediaStore::detect_safe_mime()`) and enforce consent safeguarding (`yes`, `no`, `context`).

---

## 7. Mandatory Pre-Release Verification Gate

Before delivering any updated plugin ZIP, agents must run an automated verification script confirming **all 7 gates pass with 0 errors**:

1. **Archive Completeness:** Exactly `63` non-empty files under `eemts-ministry-tracker/`.
2. **Version Parity:** `eemts-ministry-tracker.php`, `Installer.php`, `README.txt`, `CHANGELOG.md`, and module version registrations match identically.
3. **SQL & Uninstall Parity:** All `27` `dbDelta()` tables in `Installer.php` match `uninstall.php` with valid `PRIMARY KEY  (id)` syntax.
4. **PHP Syntax & Method Resolution:** Zero unclosed quotes/delimiters, no UTF-8 BOM, and all `\EEMTS\*::method()` / `self::method()` calls resolve to existing methods.
5. **JS Syntax, Function Inventory & Minification Parity:** Balanced brackets/templates/regexes across all `11` source `.js` files, all `11` single-line `.min.js` files, and inline `<script>` blocks, with 100% function-name parity between source and `.min.js`.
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
  * **Bottom-Anchored Ergonomics:** Keep primary mobile tab switching (`#eemts-mobile-bottom-nav`) in the bottom thumb zone (`< 768px`) and pair it with the directional sticky `Filters` bar (`appears on scroll-down, hides on scroll-up` on multi-nation views).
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
