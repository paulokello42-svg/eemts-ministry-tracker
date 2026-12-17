# Changelog — EE Ministry Tracking System (EEMTS)

**Author:** Paul Okello

## [6.14.1] - 2026-12-17
### Google AI Studio (`gemini-3.5-flash-lite` & Interactions API), Azure AI Translator v3.0, Automatic Failover & 96-Term EEI Glossary Preservation
Modified PHP files: `eemts-ministry-tracker.php`, `includes/I18n/Translator.php`, `includes/Database/Installer.php` (`DB_VERSION` `6.14.1`, idempotent deprecated Gemini model migration via `eemts_gemini_model_migrated_6141`), `includes/Api/RestRoutes.php`, `includes/Api/Controllers/TelemetrySupportController.php`, `includes/Admin/AdminMenu.php`, `includes/Admin/Tabs/TranslationTab.php`, and `includes/Admin/Tabs/OverviewTab.php`.
- **1. Google AI Studio (`gemini-3.5-flash-lite`) Fix & Interactions API Upgrade (`Translator.php`, `Installer.php`):** Replaced the retired `gemini-2.5-flash` default (which caused `models/gemini-2.5-flash` HTTP 404 failures) with `Translator::DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite'`, added `normalize_gemini_model()` and idempotent `migrate_deprecated_gemini_model()` across `Installer::maybe_upgrade()`, `Translator::resolve_gemini_model()`, and `AdminMenu::post_save_translation()`, and upgraded `call_gemini_llm()` to use the `v1beta/interactions` endpoint (`response_format`, `steps`/`outputs`/`candidates` parsing, `status`/`error` detection) with automatic `generateContent` fallback and immediate `401`/`403` auth short-circuiting while preserving custom model overrides, daily budgets, and MySQL caching.
- **2. Azure AI Translator v3.0 Integration (`Translator.php`):** Added `call_azure_translator()` with `Crypto`-encrypted `OPTION_AZURE_KEY` / `EEMTS_TRANSLATE_AZURE_KEY`, optional `Ocp-Apim-Subscription-Region`, strict HTTPS/SSRF-guarded `validate_azure_endpoint()` + `*.cognitiveservices.azure.com` URL normalization, `azure_locale_code()` (`zh` -> `zh-Hans`, `fr-AF` -> `fr`, RTL `ar` preserved), `textType=html`, 40k-character sub-chunking with partial sub-chunk preservation, and zero-transient compliance for unconfigured/unsafe-string paths.
- **3. Bidirectional Automatic Failover & Single-Charge Budget (`Translator.php`):** Added `OPTION_SECONDARY_PROVIDER` (`auto` default pairing Gemini <-> Azure), `OPTION_FAILOVER_ENABLED` (`'1'` default), `get_provider_chain()`, and per-chunk / partial-subset automatic failover on `WP_Error`, HTTP 4xx/5xx/429, malformed JSON, or corrupted token/HTML verification—consuming `consume_translation_budget()` once per missing batch, recording non-secret `TRANSIENT_LAST_STATUS` diagnostics, and caching only verified translations.
- **4. Shared 96-Term EEI Glossary, Acronym, HTML & Placeholder Preservation (`Translator.php`):** Added `protect_text_tokens()`, `restore_protected_text()`, and `verify_restored_translation()` across both Gemini and Azure engines to deterministically shield HTML tags/attributes, format placeholders (`{{name}}`, `{count}`, `%s`, `:count`, without matching percentage strings like `50% done`), EE event codes, URLs, and verbatim EEI proper names/acronyms/years from the 96-term EEI Protected Terminology Glossary (`XEE®`, `EE4G`, `EEI`, `HFK`, `1962`, `1972`, etc.).
- **5. WP Admin Configuration, Diagnostics & REST Status (`AdminMenu.php`, `TranslationTab.php`, `OverviewTab.php`, `RestRoutes.php`, `TelemetrySupportController.php`):** Added primary/secondary/failover engine controls, replace-only encrypted Azure key fields (`_clear` support), SSRF-checked Azure endpoint & `daily_budget` validation, live Provider & Failover Diagnostics card with `auto`/`gemini`/`azure`/`failover` test modes, `GET /eemts/v1/admin/translation/status` (`require_portal_admin`), and non-secret `translateEngine` admin bootstrap metadata.

## [6.14.0] - 2026-12-17
### Map Card Redesign (7-Continent Hues & Geography Sync), 60-Word Story Minimum, Per-Nation Event Card Colours, Hierarchical Story Export API, Dual Cover Stories, Reactive i18n Switching & System/Light Theme Sync (R1–R7)
Modified and added PHP files: `eemts-ministry-tracker.php`, `includes/Database/Installer.php` (`DB_VERSION` `6.14.0`, idempotent `min_words` 30 -> 60 migration for existing `eemts_programs` rows), `includes/Programs/ProgramRegistry.php`, `includes/Stories/StandaloneStories.php`, `includes/Admin/AdminMenu.php`, `includes/Admin/Tabs/ProgramsTab.php`, `includes/Admin/Tabs/AnalyticsTab.php`, `includes/Api/RestRoutes.php`, `includes/Api/Controllers/GisController.php`, `includes/Api/StoryExportKeyManager.php` (added), `includes/Api/Controllers/StoryExportController.php` (added), and `templates/portal-shell.php`.
- **1. R1 — Map Card Audit & Redesign (`SaturationMapCard.tsx`, `GisController.php`, `eemts-portal.css`):** Added 7-continent hue + 3-tier activity shade tokens (`--ee-map-neutral`, `--ee-map-<slug>-mid`, `--ee-map-<slug>-full` with dark-mode counterparts), connected `GisController` to `eemts_continents` / `eemts_regions` via `LEFT JOIN` with `WorldNations` fallback only when unset, wired dashboard `dateFrom` / `dateTo` filters and continent scope sync, added `Upcoming Workshops` as the 5th metric in `nations[]`, `zones[]`, and the inspector card, styled nation/zone cards with a clean light `.eemts-gis-data-card` surface, removed the Layers popover/button, and upgraded continent buttons with swatch dots and an inline activity key.
- **2. R2 — Minimum Story Word Count (`30` -> `60`):** Raised the mandatory minimum story word count to `60` across `ProgramRegistry`, `StandaloneStories::MIN_WORDS`, `RestRoutes`, `AdminMenu`, `ProgramsTab`, `Installer` (idempotent upgrade for `eemts_programs.story_collection_config`), `frontend/src/forms/story/model.ts`, `StoryManagerModal.tsx`, `runtime/stories.ts`, and `docs/USER-GUIDE.md`.
- **3. R3 — Per-Nation Upcoming Events Card Colours (`UpcomingEventsStrip.tsx`, `eemts-portal.css`, `BRAND_TOKENS.md`):** Added 12 deterministic pastel nation card background tokens (`--ee-nat-card-0-bg` .. `--ee-nat-card-11-bg` with dark-mode counterparts) and FNV-1a `nationToneClass()` styling on `.eemts-cal-event-card` and `.eemts-cal-list-row`.
- **4. R4 — Hierarchical Story Export API & WP Admin Key Management (`StoryExportController.php`, `StoryExportKeyManager.php`, `AnalyticsTab.php`, `AdminMenu.php`):** Added read-only `GET /wp-json/eemts/v1/stories/export` (`format=tree|flat`, filters for `continent`, `region`, `nation`, `category`, `program`, `date_from`, `date_to`, `since`, pagination) strictly excluding drafts, unsubmitted events, and `Internal Only` / `consent_status = 'no'` stories; protected with `Crypto`-encrypted WP Admin-managed API keys (`Authorization: Bearer` / `X-EEMTS-API-Key`), Create/Rotate/Revoke handlers, rate limiting, and audit logging.
- **5. R5 — Two Cover Stories (`RestRoutes::pick_cover_stories()`, `StoriesScreen.tsx`, `screens/stories/model.ts`, `styles.css`):** Updated governance and the Story magazine page to render up to 2 distinct cover stories side-by-side on desktop (stacked on mobile, falling back cleanly to 1 when only 1 eligible story exists) and omit both from the Featured and Latest grids below.
- **6. R6 — Fix Translation Language Picker (`runtime/i18n.ts`, `AuthGate.tsx`, `WelcomeScreen.tsx`, chrome & screens):** Fixed `setLocale()` to dispatch `eemts:translations-updated` synchronously, merged `getStaticDictionary(loc)` underneath dynamic translations in `init()`, added `toggleShowOriginal()` / `isShowingOriginal()` synchronization, and subscribed auth/chrome/screen components with `tr(...)` wrapping (including RTL `ar-SA`).
- **7. R7 — Light / System Default Theme & Profile/Topbar Sync (`portal-shell.php`, `runtime/state.ts`, `TopNavbar.tsx`, `ProfileModal.tsx`):** Defaulted theme to `System` (Light unless OS prefers dark mode) without locking `localStorage` on auto-init, tracked live `matchMedia` changes in `System` mode, and synced Topbar toggle and My Profile theme controls via `eemts:theme-changed`.

## [6.13.0] - 2026-12-17
### Mobile Story UX, Custom Fields Table/CSV Parity, Per-Trigger Push, Real Natural Earth Choropleth & 161 Admin-1 Packs, Async Background Jobs, Adaptive `scaleMode`, Playwright CI Suite & Security Hardening (SEC-1..SEC-7)
Modified and added PHP files: `eemts-ministry-tracker.php`, `includes/Admin/AdminMenu.php`, `includes/Api/Controllers/AdminApiController.php`, `includes/Api/Controllers/GisController.php`, `includes/Api/Controllers/ProfileController.php`, `includes/Api/Controllers/ScaleReadController.php`, `includes/Api/RestRoutes.php`, `includes/Auth/UserManager.php`, `includes/CustomFields/CustomFieldRegistry.php`, `includes/Database/Installer.php` (`DB_VERSION` `6.13.0`, `eemts_background_jobs` table, `eemts_zones.geo_code`, `.htaccess` Shield v4), `includes/Database/RollupEngine.php`, `includes/Frontend/ReactScreens.php`, `includes/Geography/JurisdictionManager.php`, `includes/Jobs/BackgroundJobRunner.php` (added), `includes/Jobs/index.php` (added), `includes/Notifications/PushNotificationService.php`, `includes/Pwa/PwaHandler.php`, `templates/portal-shell.php`, `uninstall.php`, `assets/geo/index.php` (added), and `assets/geo/admin1/index.php` (added) (plus 162 bundled `.topo.json` files under `assets/geo/`, bringing `EEMTS_ZIP_EXPECTED_FILES` to `271`).
- **1. Wave E — Mobile Story UX, Cover Photo, Custom Fields Table/CSV Parity & Per-Trigger Push:** Fixed `StandaloneStoryForm` `<fieldset>` / `SelectField` / block `<Label>` mobile clipping down to `360px` (`activeNation` -> `ctx.nation` -> `nations[0]` default), removed the redundant `+ New Story` header button on `StoriesScreen` while placing `"New Field Story"` in desktop `+ New` (`GreetingFilterBar`) and mobile `+ New` (`MobileSheets`), prioritized photo-bearing stories (`CoverStory` via `<StoryMedia />` without orphaned quote glyphs), wired `showInTable` custom fields into `RecordTable` columns/cells and `showInExport` custom fields into client & server `v2` CSV exports, added per-trigger push preferences (`pushMilestones`, `pushRestocks`, `pushOverdue`, `pushWeeklyDigest`) + `"Send test notification"` (`POST /push/test`) + restock/Monday-digest triggers, and added a cross-runtime RFC 8291 PHP-to-Node decryption test.
- **2. Wave F — Real Natural Earth Choropleth, 161 Admin-1 Packs & 2-Row Mobile HUD:** Replaced hand-drawn Bezier shapes with real Natural Earth 110m simplified TopoJSON (`assets/geo/world-countries-110m.topo.json`) and 161 Admin-1 sub-national TopoJSON packs (`assets/geo/admin1/<ISO2>.topo.json`) decoded by zero-dependency `topoDecode.ts` and cached in `EEMTS_GEO_CACHE`; eliminated grey `Unreached` clutter dots and colliding labels; auto-selected the highest-impact active nation (`points DESC`); collapsed the mobile map HUD into 2 clean rows with a scrollable region strip and `Layers` popover; added `eemts_zones.geo_code` + `geoBaseUrl` + `$plugin_origin` CSP `connect-src` + Apache `.htaccess` Security Shield v4 (`(?<!\.topo)\.json$`).
- **3. Wave G — Async Chunked Background Jobs Queue:** Added `eemts_background_jobs` (`34` tables total across `Installer.php`, `uninstall.php`, and `AdminMenu.php`), `BackgroundJobRunner` (Action Scheduler + WP-Cron fallback, atomic SQL claim, 2,000-row keyset streaming formula-safe CSV exports with `showInExport` custom fields, and chunked multi-year `eemts_rollup_monthly` rebuilds), 24h `cleanup_expired()` daily maintenance, REST endpoints (`POST /v2/jobs/export`, `POST /admin/jobs/rebuild-rollups`, `GET /v2/jobs`, `GET /v2/jobs/{uuid}`, `GET /v2/jobs/{uuid}/download`, `POST /v2/jobs/{uuid}/cancel`), and `AdminScreen` `<BackgroundJobsPanel />` + `RecordTable` `"Export All (Background)"` UX.
- **4. Wave H — Adaptive `scaleMode`, Thin `/bootstrap` & 1M-Row Benchmark:** Added adaptive `scaleMode` / `bootstrapMode: 'thin'` (`> 5,000` scoped rows or `?mode=thin`) in `GET /bootstrap`, `scaleClient.ts` (`ETag`/`304` `/v2/rollups/summary` for `AnalyticsScreen` and `/v2/*` keyset cursor pagination for `WorkshopsScreen`, `ImplementationsScreen`, and `StoriesScreen` while keeping instant client-side offline mode for small nations), index-friendly `r.start_date DESC, r.id DESC` ordering, and `bin/bench-million.php` 1M-row MySQL/SQLite `EXPLAIN` + P50/P95/P99 latency verifier.
- **5. Wave I — Real-Browser Playwright CI Suite & Release Lockstep:** Updated `.github/workflows/ci.yml` to run on `[main, master]` with zero-Docker Playwright E2E (`desktop-chrome`, `mobile-touch`, `pwa-capabilities` against `e2e/harness/`) and removed `continue-on-error: true`, and synchronized `6.13.0` across plugin metadata, `Installer::DB_VERSION`, `README.txt`, `CHANGELOG.md`, `package.json`, `state.ts`, and rebuilt `assets/react/`.
- **6. Security Hardening (`SEC-1` through `SEC-7`):**
  - **SEC-1:** Fixed fail-open nation scoping in `ScaleReadController::resolve_scoped_nation_ids()` so non-admin/non-global users with empty allowed nations receive `[]` instead of all active nations, with case-insensitive nation filter matching.
  - **SEC-2:** Hardened `RestRoutes::handle_stream_media()` (nation coverage, zone/church sub-scope via `RbacGuard::can_access_subscope()`, draft owner/editor check) and fixed `'standalone'` lookups in `handle_delete_story_media()` and `story_belongs_to_scope()`.
  - **SEC-3 & SEC-4:** Enforced `allowedChurchIds` / `allowedZoneIds` in `handle_get_church_profile()` and `ctx_covers_nation()` in `handle_toggle_pinned_record()`.
  - **SEC-5:** Added SSRF protections (`redirection => 0`, `reject_unsafe_urls => true`, blocked loopback/unspecified/internal hostnames) in `PushNotificationService` and rate-limited `POST /push/test` (`10/60s`) in `RestRoutes::USER_RATE_LIMITS`.
  - **SEC-6:** Shielded `uploads/eemts-exports/` (`.htaccess` + `index.php`), enforced strict UUID v4 + creator/admin ownership + `realpath()` containment + chunked streaming (`X-Content-Type-Options: nosniff`, `Cache-Control: no-store`), and applied `csv_safe_cell()` server-side across background CSV exports.
  - **SEC-7:** Replaced `SELECT r.*` / `c.*` in `ScaleReadController` with explicit camelCase columns + `customFields`, added `$plugin_origin` to CSP `connect-src`, and exempted `*.topo.json` from `.htaccess` JSON denial in Security Shield v4.

## [6.12.0] - 2026-12-17
### Millions-Scale Architecture, Standalone Field Stories, Custom Fields, Web Push (RFC 8291), Data Quality Scorecard & Gamified GIS Saturation Map
Backend PHP changes: `eemts-ministry-tracker.php`, `includes/Database/Installer.php` (`DB_VERSION` `6.12.0`, 4 new tables + composite indexes + initial rollup reconciliation), `includes/Database/RollupEngine.php`, `includes/CustomFields/CustomFieldRegistry.php`, `includes/Stories/StandaloneStories.php`, `includes/Notifications/PushNotificationService.php`, `includes/Quality/DataQualityEngine.php`, `includes/Api/Controllers/GisController.php`, `includes/Api/Controllers/ScaleReadController.php`, `includes/Api/Controllers/AdminApiController.php`, `includes/Api/Controllers/AuthController.php`, `includes/Api/Controllers/ProfileController.php`, `includes/Api/Controllers/TelemetrySupportController.php`, `includes/Api/RestRoutes.php`, `includes/Admin/AdminMenu.php`, `includes/Admin/SmartImporter.php`, `includes/Admin/Tabs/{BackupTab,BrandingTab,TranslationTab}.php`, `includes/Geography/JurisdictionManager.php`, `includes/Pwa/PwaHandler.php`, `templates/portal-shell.php`, and `uninstall.php`.
- **1. Wave A — Policies, Tab Titles & Uniform Footer:** Refined `PolicyModal` institutional typography and EE-exclusive data protection clauses, added `titleSync.ts` concise workspace/auth/story browser titles, and removed inter-sentence dots in `PortalFooter` (`--ee-fs-xs`).
- **2. Wave B — Standalone Field Stories & Admin Custom Fields:** Added standalone field stories (`/stories/standalone`) independent of workshops/implementations with sub-scope RBAC and Word-count/safeguarding checks, plus an Admin Custom Fields builder and shared `<CustomFieldsSection />` across forms.
- **3. Wave C — Millions-Scale Architecture & Modularization:** Added `eemts_rollup_monthly`, `RollupEngine` O(1) keyset cursors, `v2` paginated/rollup endpoints with ETag 304 and CSV formula neutralization, split monolithic admin/importer/REST controllers, and eliminated remaining `@ts-nocheck`/`@ts-ignore` directives from `frontend/src/runtime/state.ts`.
- **4. Wave D — Web Push, Data Quality Scorecard & GIS Saturation Map Overhaul:** Implemented VAPID P-256 + RFC 8291 `aes128gcm` push notifications, automated anomaly/duplicate-church scoring (`DataQualityEngine`), optional Workshop/Church decimal GPS coordinates (`Permissions-Policy: geolocation=(self)`), and the deeply layered Option A GIS Saturation Map (`SaturationMapCard` on Dashboard + ND National Hub with 12 curved vector landmasses, `--ee-*` brand-strict tier coding, jurisdiction auto-framing, sub-national Zone scoring, thermal Heat Map, Hub-to-Zone Network arcs, clustered Workshop/Church GPS pins, smooth `requestAnimationFrame` camera transitions, and Fullscreen Expand modal).

## [6.11.2] - 2026-12-15
### Stacked 12-month Global Ministry chart, snappy Welcome & UI transitions, record date guards, and security/database integrity hardening
Backend PHP changes: `eemts-ministry-tracker.php`, `includes/Frontend/ReactScreens.php`, `templates/portal-shell.php`, `includes/Api/RestRoutes.php`, `includes/Storage/LocalMediaStore.php`, `includes/Storage/DriveBackupWorker.php`, `includes/Auth/UserManager.php`, `includes/Auth/SessionManager.php`, `includes/Compliance/PrivacyCompliance.php`, `includes/Database/CodeGenerator.php`, `includes/Database/Installer.php`, `includes/Mail/SmtpMailer.php`, `includes/Admin/AdminMenu.php`, plus 21 `index.php` directory-listing guards and `CLAUDE.md` excluded from the release ZIP. No schema change (`DB_VERSION` follows the version).
- **1. Dashboard Global Ministry Chart (`frontend/src/screens/analytics/`):** restored the 12-month (`Jan`–`Dec`) stacked rounded-bar layout (`borderRadius: 10`, `maxBarThickness: 38`) with soft blue tints (`#ebf0f9` / `#b7cbed`, dark `#253452` / `#3a5178`), peak month highlighted in EE Light Blue / EE Blue, consistent legend swatches, and the `<N> peak impact` headline pill.
- **2. Accurate per-chart date caution, CSV 2-digit year fix & navbar avatar fix:** Workshop and Implementation forms and REST routes reject years outside `1960` to `current year + 2`; dashboard out-of-range warnings are now scoped per chart so unplotted `Scheduled`/`Halted` records are never falsely blamed, MySQL `0000-00-00` graduation dates fall back cleanly to `startDate`, each flagged code displays the exact date field and stored value as a selectable link to open the record, `AdminMenu::parse_import_date_php()` normalizes 2-digit spreadsheet years (`15/06/25` → `2025-06-15`) instead of writing year `0025`, and the top navbar reads the signed-in profile photo with an initials fallback on error.
- **3. Worldwide English copy pass:** rewrote all 30 EE Story Coach guides (`storyCoachData.tsx`), Story Studio prompts (`stories.ts`), drawer/navbar/screen tooltips, PWA install guides, and PHP auth/admin/sync messages into clear, international Worldwide English—removing `click`/`clicked` phrasing, idioms, regional slang, and internal `Tier 3` labels.
- **4. Mobile Dashboard Upcoming Events card (`UpcomingEventsStrip.tsx`, `eemts-portal.css`):** below `768px`, hides the 12-month bar, 7-day weekly strip, and `Today` button, placing `List | Carousel`, previous/next arrows, and `Calendar` on one single horizontal row down to `320px`.
- **5. Welcome Screen upgrades (`frontend/src/auth/WelcomeScreen.tsx`, `frontend/src/styles.css`):** fits cleanly within a single `100dvh` viewport on mobile and desktop with serene, unhurried animation pacing (`1800ms` deck drop-rise, `2.86 s` full sequence, `400ms` exit handoff), updated editorial copy (`Manage your ministry activities, track progress, and receive coaching on how to gather, build, and share EE stories.`), balanced single-line `Evangelism Explosion` heading (`+3–4 px` above `Ministry Tracking System`, never wrapping), generous vertical separation anchoring the editorial block calmly near the bottom/footer zone, official `BRAND_TOKENS.md` §5 primary button bevel/border/shadow styling (`#003595` with `#00246b` border and inset top highlight), immediate Bar 1/2 status columns (no blank drop gap), zero idle GPU loops (`will-change`/infinite float removed), `useMenu()` keyboard language picker, `autoComplete="one-time-code"` on the 4-digit PIN field, logo `onError` fallback, and RTL arrow fixes.
- **6. Floating mobile dock, non-sticky mobile header, canvas scroll & button polish (`MobileBottomNav.tsx`, `eemts-portal.css`, `styles.css`):** adopted the floating `20px`-rounded EEI Blue mobile bottom navigation bar (`#003595` light / `#002770` dark) with pure `#ffffff` active ink (no active underline or background fill) and three-dot `More` icon; disabled sticky header on mobile (`< 768px`) so only the bottom dock stays fixed; eliminated post-footer white empty scroll space across devices (`html` canvas background, single scroll root, `100dvh` height, `padding-bottom` home-indicator clearance); removed `button:focus`/`button:focus-visible` from input focus sweeps, added `-webkit-tap-highlight-color: transparent` and `12px` corners across all button families, canvases, and table rows (`tr:hover` gated to `@media (hover: hover) and (pointer: fine)` so touch taps never flash full-row rectangles); deduplicated boot-time `GET /notifications`.
- **7. National Director Governance Hub & Dashboard Strategic Plan Permissions (`RestocksScreen.tsx`, `StockSection.tsx`, `StrategicPlanCard.tsx`, `ManageProgramsModal.tsx`, `TopNavbar.tsx`, `MobileSheets.tsx`):** restricted the Nation/Governance tab strictly to National Directors (hidden in desktop nav & mobile More sheet for non-ND roles with a dedicated access guard on the pane), removed `Upcoming Events` and `Board & Staff Overview` from the page, and elevated **Strategic Planning** and **Material Inventory**; on Dashboard Strategic Plan card, restricted `Add Books`, `Set / Update Plan`, and editing `Offered Programs` to National Directors, National Communications Coordinators, and System Administrators while allowing all other jurisdictions to inspect `Offered Programs` (read-only) and interact with program progress bars.
- **8. Filters, Branded Popovers & `SelectField`, Chart Tooltips, Viewport Clamping, ND Onboarding, Theme Performance, Source Hardening & Google Workspace OAuth (`charts.ts`, `AnalyticsScreen.tsx`, `SelectField.tsx`, `DateField.tsx`, `useMenu.ts`, `NdSetupWizard.tsx`, `AdminScreen.tsx`, `AuthGate.tsx`, `SessionManager.php`, `RestRoutes.php`, `AdminMenu.php`, `ReactScreens.php`, `portal-shell.php`, `eemts-ministry-tracker.php`):**
  - Switched Dashboard Trajectory, Lifecycle Doughnut, Monthly Church Mobilization, and Top EE Programs charts to rich hover/click/tap tooltips (matching Global Ministry behavior instead of opening a drawer) and turned Story Tracker progress bar taps into an inline expandable summary strip.
  - Eliminated grey `:focus`/`:focus-visible`/`:focus-within` borders on all Search and Filter inputs; replaced remaining Bootstrap default radii/chevrons and introduced a branded `SelectField` dropdown primitive for `All Statuses` and Admin filters.
  - Harmonized mobile dock menu card corners (`16px`) and bottom drawer corners to match dashboard cards.
  - Added automatic horizontal and vertical viewport clamping (`clampFloatingElement` / `bindViewportClamp`) across `useMenu()`, `ColumnsMenu`, `SelectField`, `WorldClockControl`, and `DateField` so no menu or filter popup opens outside mobile/tablet viewports.
  - Audited and hardened National Director 3-step onboarding (`NdSetupWizard`, multi-nation routing in `state.ts`, and single-book inventory preservation in `RestRoutes::handle_save_nation_setup()`).
  - Eliminated dark/light transition sluggishness by wrapping theme switches with `eemts-theme-switching`, updating Chart.js instances in place (`chart.update('none')`) without canvas destruction, and removing redundant full-workspace re-renders.
  - Restricted EEMTS plugin source exposure (blocked WP Plugin Editor via `load-plugin-editor.php`, hid `eemts/v1` from unauthenticated `/wp-json/` index responses, hashed shell asset cache-busters via `ReactScreens::asset_version_hash()`, removed `X-Powered-By` / `Link` / developer HTML comments, and added `X-Robots-Tag: noindex`).
  - Upgraded Google Workspace (`@eeworks.org`) OAuth 2.0 Client ID end-to-end: hardened `SessionManager::login_with_google_workspace()` (`iss`/`exp`/`aud`/`hd` checks + `wp_safe_remote_get`), added admin REST routes `GET/POST /admin/google-sso`, upgraded WP Admin Branding validation + origin guide, built `<GoogleWorkspaceSsoCard />` inside portal Admin Console, and upgraded `AuthGate` with singleton GSI loading and `renderButton` / FedCM support.
  - Replaced all raw `<input type="date">` fields with `DateField`, removed duplicate bottom profile card, suppressed mobile table row tap flicker, and made Story Reader comments non-sticky on mobile/tablet.
- **9. Mobile, tablet & desktop smoothness:** eliminated unnecessary full-DOM `translateDomTree(document.body)` scans in `en-US`, removed the `document.body` fallback on the mobile-nav `MutationObserver`, paused `useLegacyState` re-renders on hidden visited tabs (`PaneActiveContext`), skipped redundant Dashboard `renderCurrentViews()` on tab switch, memoized `computeAnalytics()`, removed per-frame React re-renders from `CountUp`, paused hidden 1 s clock ticks on phones, switched tab pane entrance to a compositor-only opacity fade, and removed GPU-heavy `backdrop-filter: blur()` from scrolling chrome bars.
- **10. Security & database integrity hardening:**
  - Closed cross-record/cross-nation story overwrite IDOR in `LocalMediaStore::save_story_bundle()`.
  - Fixed record status-update ownership check in `RestRoutes::handle_record_status_update()` to read `$row['created_by_email']`.
  - Hardened outbound webhooks (`RestRoutes::dispatch_outbound_webhook()`) with `http`/`https` validation, `wp_http_validate_url()`, and `wp_safe_remote_post()`.
  - Restricted `GET /admin/system-logs` to `require_portal_admin` and gated `<SystemLogsCard />` on `ctx?.isAdmin`.
  - Added atomic SQL status guards on restock approvals to prevent concurrent double-crediting, transactional cascade deletes on `handle_delete_record()` (cleaning up stories, media rows/files, comments via `StoryComments::delete_for_stories()`, and multiplication nodes), session & passkey revocation in `PrivacyCompliance::erase_personal_data()`, `zone_id`/`church_id` preservation on auto-scheduled next semesters, nested-transaction fix in CSV import (`CodeGenerator::next_code(..., false)`), MySQL 8 strict-mode `grad_date IS NOT NULL`, `UserManager::get_login_status()` `MAX(logged_at)` fix, and mail-log pruning exclusion for `queued`/`retrying` rows.
  - Excluded `CLAUDE.md` from the release ZIP and added 21 `index.php` silence files across plugin subdirectories (85 files in the release ZIP).

## [6.11.1] - 2026-12-15
### Fuller Welcome sequence, status-first forms, one-footer Story Studio, structured admin access with support actions, Story Coach illustrations and grouped WP Admin
Delivers the P1 and P2 items of the 6.11 UI audit. Backend PHP changes: `includes/Api/RestRoutes.php` (new route, email validation, rate rule), `includes/Admin/AdminMenu.php` (inline icons, grouping), `docs/ADMIN-GUIDE.md`. No schema change (`DB_VERSION` follows the version).
- **1. Welcome Screen (`frontend/src/auth/WelcomeScreen.tsx`):** the entrance plays as one complete sequence of about 3.4 seconds (the deck drops and rises, the bars fan out, the icons draw, Story Coaching pops in with a gold glint, the headline and the button rise). A tap or key skips to the end; reduced motion shows the resting screen. Shorter copy, a larger Story Coaching bar, a solid EE Blue button, and subtitles that wrap on 320px phones.
- **2. Phones and sticky bars:** the hero filter row fits one line down to 320px (Filters shrinks to an icon and count, Install App and Reset become icon buttons, New Record reads "New" at 400px and below). The sticky filter bar and the sticky scope bar are gone on every tab and device.
- **3. Story reader:** from 1024px the story and the comments rail scroll separately, so replies are never cut off.
- **4. Dashboard:** with nothing to plot, the trajectory chart says why and links to Workshops instead of drawing an empty grid. Count axes use whole numbers.
- **5. Record forms (`frontend/src/forms/`):**
  - Status comes first, with a line on what that status will ask for.
  - Workshop and Implementation forms have section headings and an optional **Zone**.
  - Completing a workshop that has no story yet is two steps: **Numbers & materials**, then **Story**. It still saves once, at the end.
  - Phone numbers use one shared field (country code + number, stored as `+256 700 123 456`) and emails a shared email box. Whole-number fields open the numeric keypad and refuse e, +, - and decimals.
  - The server now rejects an invalid coordinator email on zone, church and implementation saves (400 with the field name) instead of silently blanking it.
- **6. Story Studio (`frontend/src/overlays/StoryManagerModal.tsx`):** one footer (Back / Next, Save on the last step; Save appears only when there is something to save). The editor scrolls into view, submitted stories fold while a new one is written, and the open-comment count jumps to the comments. Story types are a radio group (one column on phones, with the description under the chosen type). Cover-ready checklist with a count, and dark-mode rules for the step buttons and the authentic-voice banner.
- **7. Story Coach (`frontend/src/screens/analytics/storyCoachArt.tsx`):** a new illustration for each of the 30 guides, in the brand palette, with side-by-side **Do / Avoid** pairs for the photo and video guides, in light and dark mode.
- **8. Portal Admin tab (`frontend/src/screens/AdminScreen.tsx`, `screens/admin/`):**
  - Roles are checkbox chips; the scope is a picker of places from the user's own geography (Global only for global users), with typed zones and churches kept as chips.
  - The users table has search, sortable columns and **Last sign-in**. **Edit** fills the form (the email stays fixed) and offers **Account help**: resend the welcome email with a new setup link, send a PIN reset link, or reset 2FA (only when it is on). Each action asks first, needs a connection, and is written to the audit log.
  - The audit log filters by person, action and date range, and exports the rows shown as CSV.
  - New API: `POST /admin/users/{id}/support` (user managers, within their own jurisdiction, active users only, 20 per hour per user). `GET /admin/users` also returns `last_login_at` and `totp_enabled`.
- **9. WP Admin (`includes/Admin/AdminMenu.php`):** the Lucide icons are inlined, so admin pages no longer load a script from unpkg. Pages are grouped **Setup**, **People**, **Operations**, **Communications** and **System**, and "4-Tier Geography" / "LLM Translation" read "Geography" / "Translation". **Roles & Users** explains that day-to-day access is managed in the portal; this page keeps roles, capabilities and emergency recovery.
- **10. Other:** the Policies popup has tabs, an "In short" summary and sections on passkeys and story comments. Lucide check, globe and star icons replace the emoji. Dead legacy code removed from `state.ts` and `ui.ts`.
- **11. Development:** 29 tables, 73 endpoints, 65 files in the release ZIP. `CLAUDE.md` covers `PhoneField`, `EmailInput`, `WHOLE_NUMBER`, the admin support route and inline WP Admin icons.
- **To test:**
  - Sign in on a phone and a desktop: the Welcome sequence plays once to the end; the filter row fits at 320px; nothing sticks while scrolling.
  - Complete a workshop with no story: Next: Story, then Back keeps the numbers; save once at the end.
  - Portal Admin tab: Edit a person, Update Access, try each Account help action and find it in the audit log; filter the audit log and export CSV.
  - WP Admin: every icon shows with the browser offline from unpkg; the page groups and the Roles & Users note.

## [6.11.0] - 2026-12-15
### Stories as a magazine, an article reader, comments for the national team, redesigned emails and the new Welcome Screen
Implements `STORIES_MAGAZINE_SPEC.md` (parts A–D) and ships the email redesign, the Welcome Screen and the toast and type fixes committed after 6.10.0. Backend PHP changes: `includes/Api/RestRoutes.php`, `Auth/RbacGuard.php`, `Database/Installer.php` (new table, `DB_VERSION` 6.11.0), new `Stories/StoryComments.php`, `Mail/EmailTemplate.php`, `Compliance/PrivacyCompliance.php`, `Storage/LocalMediaStore.php`, `Storage/DriveBackupWorker.php`, `Admin/AdminMenu.php`, `uninstall.php`.
- **1. Stories tab as a magazine (`frontend/src/screens/StoriesScreen.tsx`, `screens/stories/model.ts`, `frontend/src/styles.css`):**
  - A masthead ("Kenya Stories", with the story count and latest date), one row of controls (story type, search, a **Filters** button with a count) and removable chips for the active filters. Nation, program, media, permission and sort moved into the Filters panel (a bottom sheet on phones).
  - With no filters, the page leads with a **cover story**, then up to three **Featured** stories, then **Latest stories** in a 3 / 2 / 1 column grid (24 at a time). Each story appears once.
  - Cards show a 3:2 photo (or a tan panel with a quote mark), the program and nation, the title, **one** line under it (the quote, else the opening of the story), the author and date, and a label only for "Internal only" or "Conditional" stories. The whole card opens the story. The "Glossary Verified" pill is gone: stories are never machine-translated, so it was not true.
  - **Sync Drive Stories** moved into the Filters panel and shows only to System Administrators and Global leaders.
- **2. Cover story picked on the server (`RestRoutes::pick_cover_story()`, governance payload `storyCover`):** never an "Internal only" story or one with open comments; Featured first, then complete stories (headline, quote and a landscape photo at least 1200px wide), then stories from the last 90 days, then the newest. With no photo that qualifies, the cover is set in type around the quote.
- **3. Story reader (new `frontend/src/overlays/StoryReaderModal.tsx`, `frontend/src/stories/StoryArticle.tsx`, `Lightbox.tsx`):** reading a story opens an article: kicker, headline, byline with reading time, the cover photo, a pull quote, the story in a 600px column, the multiplication chain and the photo gallery. Photos open full screen (arrow keys and swipe; Escape closes the photo first). "More from this workshop" and "More from Kenya" follow the story. On phones the reader fills the screen.
  - Every story has its own address (`#story/workshop/KEN-WS-001/5`): **Share story** copies it, and opening it signs in and shows that story. The browser Back button closes the reader. Links work only for signed-in users who may see the story.
  - Story text is marked `translate="no"`; in other languages a note says stories are shown as written.
  - The Drive folder link and **Sync from Drive** show only to editors of the nation, and the server now refuses a Drive sync from anyone else (403).
  - The Story Studio preview uses the same article, with a **cover-ready** checklist (headline, quote, wide landscape photo, photo permission).
- **4. Comments for the national team (new table `wp_eemts_story_comments`, `Stories/StoryComments.php`, `RbacGuard::can_comment_on_story()`, `frontend/src/stories/CommentsPanel.tsx`, `useStoryComments.ts`):**
  - **Who can comment:** the story's author, the National Director and National Communications Coordinator, the nation's field team (users who edit the nation; LAT- and church-level users for their own LAT or church), communications roles above the nation, and System Administrators. Regional leaders, Continental VPs and Admins, the Continental HFK Project Manager, Global leaders and the President read and share stories but do not see comments.
  - Select words in the story to comment on them (they stay highlighted), or comment on the whole story. Replies, **Resolve** / **Reopen**, and **Show resolved**. People can edit or delete their own comment for 15 minutes; System Administrators can delete any comment. If the words change, the comment shows "On earlier text".
  - Comments show in a 320px panel beside the story on wide screens and in a sheet on phones; the Studio shows them while editing. Cards show "N open comments" to the team.
  - Comments are never queued offline: the box says so and the last loaded comments stay readable.
  - **Email:** the author (and the people in a conversation, on a reply) get "Grace commented on “Story title”", at most one per story per hour, without the comment text. New template **11. Story Review Comment** in the Email Template Studio. The weekly digest adds "Stories with open comments".
  - New API: `GET|POST /stories/{id}/comments`, `POST /stories/comments/{id}/resolve|edit|delete`, limited to 60 writes per hour per user.
- **5. Sharper photos (`LocalMediaStore.php`, `DriveBackupWorker.php`, `Installer.php`):** new photos are kept up to 1600px (was 880px) and their width and height are stored (`eemts_story_media.width`, `height`, filled in for existing photos on upgrade). The oversized-photo optimiser no longer re-compresses the same files. **Note:** photos already reduced to 880px stay that size, so they cannot carry a photo cover until they are uploaded again.
- **6. Privacy (`PrivacyCompliance.php`):** the WordPress export includes a person's stories and story comments. Erasing a person keeps their stories as ministry records but removes their email and name from them, and replaces their comments with "[removed]" by "Former user". Stories and comments are never sent to a translation service.
- **7. Emails redesigned (`Mail/EmailTemplate.php`):** one clean layout for every email (logo, purpose heading, 16px text, a details list, one EEI Blue button, and a footer that says why the reader got it), plain sentence-case subjects, 12px minimum and AA-contrast secondary text, and dark-mode support. Deletion emails name the real host or church; milestone emails mention a story only when there is one.
- **8. Welcome Screen (`frontend/src/auth/WelcomeScreen.tsx`):** a three-bar deck (Training Events, Analytics, EE Story Coaching) drops, rises and fans open above the copy and the primary button, with smooth, continuous motion.
- **9. Fixes:** toasts show again (the toast area is created on first use); the sign-in steps no longer repeat the email address, so the screen never confirms which addresses have accounts; type follows the 6.10 font audit (system fallbacks, 12px minimum, `--ee-fs-*` sizes); record forms load in the background after sign-in, so the first form opens offline.
- **10. Development:** 29 tables, 72 endpoints, 65 files in the release ZIP (new `Stories/StoryComments.php` and the `overlay-story-reader` chunk). New brand token `--ee-comment-highlight`. `CLAUDE.md` §9 rule 9 covers stories.
- **To test:**
  - As a National Director: open Stories, check the cover, Featured and Latest sections, filters and chips; open a story, select words and comment; reply, resolve, edit within 15 minutes; check the author's email.
  - As a regional or continental user: open the same story; there is no comments button and no Drive link; **Share story** copies a link that reopens the story.
  - On a phone: the Filters sheet, the full-screen reader, the comments sheet and swiping through photos.
  - Offline: the comment box says comments need a connection; Workshops and Implementations forms still open.

## [6.10.0] - 2026-12-15
### Shared search, segmented, menu and sortable-table controls; smoother, honest charts; a clearer leaderboard
Delivers the 6.10.0 items of the 6.9.6 UI/UX audit (A3, A5, A6, B3, B4, M1, R1, T1, X1). No backend PHP changes beyond the version bump.
- **1. Charts move instead of flashing (A5, `frontend/src/screens/AnalyticsScreen.tsx`):** a filter change now updates each chart in place (`chart.update()`), so bars and slices animate to their new values instead of the chart being destroyed and redrawn from zero. A chart is created again only when the theme changes. Under the system "reduce motion" setting charts never animate.
- **2. Trained and reached are never added together (A3, `screens/analytics/model.ts`, `charts.ts`, `overlays/RecordDetailDrawer.tsx`):** people trained in workshops and children reached by classes are different units. **Behaviour change:** the hero chart shows them as side-by-side bars (no longer stacked, and no special colour for the peak month, so the legend always matches); the peak month is the one with the most people trained, and its pill reads "25 trained · 10 reached" instead of "35 peak impact"; the Top EE Programs / Top Nations chart shows two series, and its drill-down title gives both numbers. "Reached" still counts the target of a class that is under way, as the Reached KPI and the gauges do.
- **3. Chart colours and data for screen readers (A6, new `screens/analytics/palette.ts`, `BRAND_TOKENS.md`):** one colour per measure in every chart, read from the `--ee-*` tokens with light and dark values (people trained blue, reached light blue, churches trained muted green, launching classes deep green); the gauge uses the same palette. Every chart also carries a visually hidden table with its numbers.
- **4. Leaderboard (R1, `AnalyticsScreen.tsx`, `model.ts`):**
  - One name for the score, **Performance score** (it was Composite Score, Performance Index, INDEX and pts), explained under **How the score works**. The scoring is unchanged.
  - Medals and ranks always follow the score, whatever column the table is sorted by; the podium is always the top three by score and drops the repeated "Rank N".
  - **Non-punitive status:** classes past their graduation date show as an amber "N graduations due" badge, never as a red "−50 pts" penalty; other nations show "On schedule" in both places.
  - The title reads **Top 10 nations**. **CSV change:** the export lists rows in the order shown, its Rank column is the score rank, and its last two columns are renamed `Graduations_Due` and `Performance_Score`.
- **5. Sortable tables (T1, new `frontend/src/ui/SortableHeader.tsx`, `WorkshopsScreen.tsx`, `ImplementationsScreen.tsx`):** click a column header in the Workshops, Implementations or leaderboard table to sort by it, and again to reverse it. Sorting covers every loaded row before paging, numbers sort as numbers, empty values go last, the sorted header announces its direction (`aria-sort`), and the choice is kept for the browser session. The leaderboard's separate sort buttons are gone.
- **6. One segmented control (B3, new `frontend/src/ui/Segmented.tsx`, `frontend/src/styles.css`):** the health-metric tabs, the Calendar event-type tabs and Month / Week / Agenda switch, the List / Carousel switches, the Restocks directory and team-status filters and the Stories type filter share one design with a hover state; arrow keys, Home and End move between options.
- **7. One search box (B4, new `frontend/src/ui/SearchField.tsx`):** the record tables, Restocks directory, Story Coach, Stories, Calendar and command search share one search field with a search icon, a clear (×) button, the neutral focus ring and translated text. The Story Coach placeholder reads "Search guides…", and the Restocks directory and Story Coach no longer refilter on every key press.
- **8. Menus work from the keyboard (M1, new `frontend/src/components/useMenu.ts`):** the language, notifications and account menus, **New Record**, **Columns** and the Calendar's **Add Event** open with Enter or the arrow keys, move focus to their first item, move with the arrow keys, Home, End and the first letter of an item, close on Escape or Tab, and return focus to their button. Menu items are announced as menu items (the Columns list as a group of checkboxes).
- **9. Clearer labels (X1, `AnalyticsScreen.tsx`):** removed the VIEW STORIES button (the corner arrow opens stories), the "N Total" and "N Active" badges and the KPI cards' generic "View details" tooltip; the lifecycle chart's subtitle reads "Classes by status" and the contributors chart's "People trained and reached"; the remaining fixed English text on the dashboard goes through the translator.
- **10. Development:** `e2e/playwright.config.ts` adds GitHub's reporter in CI, so an End-to-end failure appears as a readable annotation on the run. `CLAUDE.md` §9 rule 8 requires the shared controls for new screens.

## [6.9.7] - 2026-12-15
### Correct chart months, visible search focus and disabled states, translated charts, the new Welcome Screen, and a working end-to-end suite
Fixes the five 6.9.7 items of the 6.9.6 UI/UX audit (A1, A2, A4, B1, B2) and the End-to-end CI job. No backend PHP changes beyond the version bump.
- **1. Chart months no longer shift by timezone (A1, `frontend/src/screens/analytics/model.ts`, `overlays/RecordDetailDrawer.tsx`):** months were read with `new Date('YYYY-MM-DD').getMonth()`, which parses a date as UTC midnight, so for viewers west of UTC (the Americas) every record dated on the 1st was counted in the previous month, and 1 January fell into December. Months are now read from the date text (`parseYearMonth()`), in the charts, the peak month and the month drill-down alike.
- **2. Monthly charts no longer add years together (A2, same files, `screens/analytics/charts.ts`):** with **Since YYYY** or **All Years**, March of every year used to be summed into one "Mar" bar. Records inside one calendar year still show Jan–Dec; a longer period shows each month with its year ("Mar 25") up to 24 months, then quarters ("Q1 2025"). Clicking a bar opens exactly that month or quarter. **Behaviour change:** multi-year dashboards show a longer time axis, and the peak month names its year.
- **3. Charts speak the user's language (A4, `charts.ts`, `AnalyticsScreen.tsx`, `frontend/src/i18n.ts`):** axis months follow the interface locale (`Intl.DateTimeFormat`), and the legends, doughnut centre label and chart descriptions go through the translator (`requestTranslations()`, because the page translator never sees text drawn on a canvas). The compare chart lost its grey "No Data" placeholder bar; the empty-state message remains.
- **4. Every search box shows keyboard focus (B1, `assets/css/eemts-portal.css`):** four of the six search fields (record tables, Restocks directory, Stories, and Calendar and Command search in dark mode) showed no focus at all, because earlier override sweeps reset it. All of them now show the 6.9.6 neutral ring; boxes with a search icon carry it on their rounded outline.
- **5. Disabled looks disabled everywhere (B2, `eemts-portal.css`):** only `<Button>` controls dimmed when disabled; pill, icon, arrow, segmented and filter buttons and the search boxes now dim the same way (0.65 opacity, not-allowed cursor, no press animation).
- **6. Welcome Screen and theme (`frontend/src/auth/WelcomeScreen.tsx`, `frontend/src/styles.css`, `eemts-portal.css`, `overlays/ProfileModal.tsx`, `WELCOME_SCREEN_SPEC.md`):** the sign-in Welcome Screen was redesigned (opening reveal, one EE logo in a light motion stage, two-line headline, the standard EEMTS primary button). Dark mode drops grey borders. **My Profile** has Light / Dark / System appearance buttons.
- **7. End-to-end suite fixed (development only, `e2e/`):** the 6.9.6 suite had never passed. Its sign-in skipped the Welcome Screen and clicked **Sign In with PIN** although the PIN field signs in by itself, its sign-out check expected the email field after a reload that returns to the Welcome Screen, and its fixture left Kenya un-set-up, so the fieldworker waited on the "National Director has not set up the nation" screen. The fixture now completes Kenya's setup and fails loudly when seeding fails, and the sign-out test also checks that the server session is gone.

## [6.9.6] - 2026-12-14
### Scope checks, request limits, a script policy, faster data and uploads, and stricter tooling
Fixes the twelve P2 findings of the 6.9.4 readiness audit (`AUDIT_REPORT_6.9.4.md`). Backend PHP changes: `includes/Api/RestRoutes.php`, `Database/Installer.php`, `Storage/LocalMediaStore.php`, `I18n/Translator.php`, `Mail/SmtpMailer.php`, `Admin/AdminMenu.php`, `Frontend/ReactScreens.php`, `templates/portal-shell.php`, plus PHPDoc fixes in `Auth/SessionManager.php`, `Mail/EmailTemplate.php` and `I18n/Translator.php`.
- **1. Featured stories (P2-1, `RestRoutes.php`, `frontend/src/screens/StoriesScreen.tsx`):** only people who manage a nation, region or continent can star or un-star its stories, and only stories from inside that scope can be starred there (`RestRoutes::story_belongs_to_scope()`). Bad input gets 400, other users get 403, and every change is written to the audit log (`STORY_FEATURED` / `STORY_UNFEATURED`). Other users still see which stories are featured, without the star button.
- **2. Request limits and a translation budget (P2-2, `RestRoutes.php`, `Translator.php`, `AdminMenu.php`):**
  - Signed-in requests have per-user limits (per IP when signed out); past one, the request gets 429 `eemts_rate_limited`, which the offline queue retries. Limits: translation 120 per 10 minutes, story saves 60 per hour, Drive sync 20 per hour (sync all: 3 per hour), bug reports 10 per hour, any other change 300 per 5 minutes. Filter: `eemts_user_rate_limit`.
  - At most 20,000 strings a day (UTC) go to the translation provider (option `eemts_translate_daily_budget`, `0` = no limit). Past that, text stays in its original language, the site administrator gets one email a day, and **System Health → Translation Budget** shows *REACHED*.
- **3. Content Security Policy (P2-3, `templates/portal-shell.php`, `Frontend/ReactScreens.php`, `frontend/src/runtime/ui.ts`):** the portal page now sends `script-src` (this site, the plugin's asset host, Chart.js on jsDelivr, Google Sign-In, and a per-request nonce on the two inline scripts), plus `img-src` and `connect-src` allowlists that include the hosts of any branding images. Flag images lost their inline `onerror` handler (blocked by such a policy); one listener now walks the same fallbacks.
- **4. Inventory updates are atomic (P2-4, `RestRoutes.php`, `AdminMenu.php`, `Installer.php`):** stock lines are written with a single `INSERT … ON DUPLICATE KEY UPDATE` (`RestRoutes::upsert_stock_line()`) under a new unique key on nation, program, language and material, so two saves at the same moment can no longer lose one update or create a duplicate line. The upgrade first merges existing duplicate lines by adding their quantities.
- **5. Unique user emails and passkey IDs (P2-5, `Installer.php`, `AdminMenu.php`):** the upgrade removes duplicate passkey rows (keeping the highest signature counter) and collapses duplicate user rows that grant the same access, then makes `users.email` and passkey `credential_id` unique. Emails with two active rows that grant **different** access are not merged automatically (merging could widen access): **System Health → Unique User Emails** lists them; merge them in Roles & Users, then click **Verify & Repair Schema / Indexes**.
- **6. Log retention (P2-6, `Installer.php`, `docs/PRIVACY-AND-TERMS.md`):** daily maintenance deletes audit log rows after 365 days, mail log rows after 90 days (never queued or retrying mail) and usage telemetry after 365 days, at most 5,000 rows per log per day. Override with `EEMTS_AUDIT_RETENTION_DAYS`, `EEMTS_MAIL_RETENTION_DAYS`, `EEMTS_TELEMETRY_RETENTION_DAYS` or the `eemts_log_retention_days` filter (`0` keeps a log forever). System Health lists the periods.
- **7. Faster workspace data (P2-7, `RestRoutes.php`, `frontend/src/runtime/state.ts`, `runtime/dataWindow.ts`, `chrome/chromeHelpers.ts`):**
  - `/data` reads named columns instead of `SELECT *`, filters and pages in SQL (`LIMIT`/`OFFSET` with SQL totals), counts stories only for the rows returned and computes the month rollups in SQL.
  - **Behaviour change:** by default the portal loads the current year and the four before it, plus every record that is still open. When older finished records exist, the Year filter lists their years and its first option reads **Since YYYY** (the period labels say the same instead of "All Time"); choosing an older year or **All Years** loads the full history. Change the window with the `eemts_data_window_years` filter (`0` loads every year); the API also accepts `window=all` and `from_year=YYYY`.
- **8. Story uploads as files (P2-8, `RestRoutes.php`, `LocalMediaStore.php`, `frontend/src/runtime/multipart.ts`, `runtime/state.ts`):** while online, story photos and videos (from Story Studio and the workshop and implementation forms) are sent as `multipart/form-data` and moved into place from PHP's temp file, instead of base64 inside JSON, which needed 3–4 times the file size in server memory. `RestRoutes::unpack_multipart_payload()` restores the usual `stories` structure, so the routes and the offline queue keep their JSON format. The portal falls back to JSON when the files exceed PHP's upload limit (`wp_max_upload_size()`, now in `EEMTS_CONFIG.maxUploadBytes`); a part that fails to arrive is a clear 413. Only real HTTP uploads are ever moved, and upload sizes are measured instead of taken from the request.
- **9. Background jobs (P2-9, `SmtpMailer.php`, `AdminMenu.php`, `docs/ADMIN-GUIDE.md`):** the admin guide has a new "Background Jobs (Server Cron)" section (`DISABLE_WP_CRON` plus a 5-minute server cron), and **System Health → Mail Queue Freshness** shows *DELAYED* when queued mail is more than 15 minutes overdue.
- **10. Static analysis (P2-10, development only):** PHPStan level 5 with WordPress stubs (`composer analyse`, `phpstan.neon.dist`, baseline of 28 existing notices), PHPCS with the WordPress security and database sniffs (`composer lint:php`; `bin/phpcs-baseline.php` fails only on findings beyond `phpcs-baseline.json`), and ESLint with the React hooks rules (`npm run lint`, part of `npm run check`) now run in CI. TypeScript 7 has no compiler API for typescript-eslint, so ESLint parses with Babel and `tsc` remains the type checker. `@ts-nocheck` leaves `runtime/state.ts` in stages: this release's new logic lives in typed modules, and a test stops any other file from opting out and stops `state.ts` from growing.
  - **Fix found by PHPStan:** the workshop save handler held an implementation-only church book custody update whose variables never existed there, so it never ran and logged a PHP warning on every workshop save. It is removed (no change in behaviour); implementation saves do not record church book custody (unchanged).
- **11. Browser end-to-end tests (P2-11, development only, `e2e/`, `.wp-env.json`):** a Playwright suite signs in with a PIN, creates a workshop, saves one offline and checks that the queue syncs it, then signs out, against WordPress in wp-env (`npm run e2e`). CI runs it as a non-blocking job until it has passed on `main`.
- **12. Visible keyboard focus (P2-12, `assets/css/eemts-portal.css`, `BRAND_TOKENS.md`):** inputs, selects and textareas show a solid 2px `--ee-muted` ring on keyboard focus (about 3.8:1 on white; `#94a3b8` in dark mode), meeting WCAG 1.4.11. **Design rule change:** §3B.2 used to say `box-shadow: none`; it now requires this neutral ring on `:focus-visible` (still never blue; mouse focus shows no ring).

## [6.9.5] - 2026-12-14
### Required 2FA for privileged roles, private translation, and automated checks
Fixes the three P1 findings of the 6.9.4 readiness audit (`AUDIT_REPORT_6.9.4.md`).
- **1. Two-step verification is required for privileged roles (`includes/Auth/SessionManager.php`, `RbacGuard.php`, `includes/Api/RestRoutes.php`, `includes/Database/Installer.php`, `frontend/src/auth/AuthGate.tsx`, `overlays/ProfileModal.tsx`):**
  - System Administrators, Global and Continent roles, and anyone who can manage users must use an Authenticator App or a Fingerprint / Face ID passkey. The sign-in context has a new `requiresMfa` flag, and sites can change the rule with the `eemts_require_mfa` filter.
  - If such an account signs in with only its PIN and has no Authenticator App, the set-up step opens straight after the PIN, with no Skip option. Until set-up is finished, the session can only set up 2FA, stay alive or sign out; every other EEMTS route answers 403 `eemts_mfa_enrolment_required`, and `/bootstrap` treats it as signed out. The session table has a new `mfa_pending` column. If the flag cannot be saved, no session is issued.
  - These accounts cannot turn 2FA off in My Profile. An administrator can still use **Reset 2FA**, and the leader sets it up again at their next sign-in.
  - **Fix:** an emailed "Forgot PIN?" reset no longer signs in past an Authenticator App that is turned on. Every sign-in route now goes through the same second-factor check.
  - **Fix:** the 2FA set-up step keeps the sign-in screen visible once the session token is stored. Before, storing the token could hide it behind the portal; this also affected the optional set-up offered when creating a PIN.
  - Note: the first set-up trusts whoever holds the PIN at that moment. Existing sessions keep working until they expire (at most 45 minutes after the upgrade).
- **2. Only interface text goes to machine translation (`frontend/src/runtime/i18n.ts`, `runtime/state.ts`, `includes/I18n/Translator.php`, `docs/PRIVACY-AND-TERMS.md`):**
  - Workshop hosts, churches, places and halt reasons are no longer sent; statuses and programme and material names still are. The page scan no longer collects `.eemts-card-sub` (requester names and notes) and skips anything marked `translate="no"`. Story titles, event titles, leader names and greetings now carry that mark.
  - The server refuses to send text with an email address, phone or ID number, link or social handle, or text longer than 400 characters. That text is shown as entered and never cached.
  - The upgrade empties the translation cache once, deleting results stored by earlier versions.
  - The privacy policy and the admin guide now describe this.
- **3. Automated checks (`.github/workflows/ci.yml`, development only):**
  - Every push and pull request to `main` runs the frontend checks (typecheck, production build, Vitest, production marker, committed bundle up to date), `php -l` and PHPUnit on PHP 8.1 and 8.3, and the self-checking ZIP build, which is kept as a downloadable artifact.
  - To make `main` accept only passing changes, turn on branch protection in the GitHub repository settings.

## [6.9.4] - 2026-12-14
### Official EEMTS icons and safer release ZIPs
- **1. Official icons (`assets/icons/`):**
  - The 7 bundled icons are now the official EEMTS set: a 64×64 badge (favicon and email badge), 250×250 light and dark emblems and logos, and 192×192 / 512×512 app icons for phone home-screen installs. File names are unchanged.
  - The version bump renames the offline cache and changes the `?ver=` on the portal and WP Admin icon URLs, so browsers load the new icons instead of cached ones. Phones that already installed the app update its home-screen icon on their own schedule.
- **2. Release ZIP checks (`bin/build-plugin-zip.php`, development only):**
  - Fixes the `PCLZIP_ERR_BAD_FORMAT (-10) : Invalid archive structure` upload error, which came from replacing icons inside a finished ZIP. To change icons, overwrite the files in `assets/icons/` and run `composer build:zip`.
  - The build checks the icons first: the 7 exact file names, real PNG files, a square badge, and app icons of exactly 192×192 and 512×512. It names any file that fails.
  - Before saving the ZIP, the build checks it the way WordPress will unpack it: ZipArchive's strict consistency check, a PclZip-style header walk, and a byte-for-byte read-back of every file. A ZIP that fails is deleted instead of shipped.

## [6.9.3] - 2026-12-14
### Animated Welcome Screen Before Sign-In
- **1. Full-screen animated welcome screen (`frontend/src/auth/welcome.ts`, `WelcomeScreen.tsx`, `AuthGate.tsx`, `mountAuthGate.tsx`, `styles.css`):**
  - Displays a full-bleed EE Blue (`#003595` → `#002770`) animated welcome screen before every sign-in (initial visit, signed-out visits, after sign-out, and after session timeout), identical in light and dark mode.
  - Shows **Get Started** on first-time devices and **Sign In** on returning devices (`localStorage.eemts_signed_in_before`, set once on `eemts:context-ready` and preserved across sign-out and timeout, or `eemts_account_configured`).
  - Runs `/bootstrap` in the background without blocking, skips automatically for active sessions (`html.eemts-session-active`) and setup/reset email links (`?eemts_first_setup=`, `?eemts_pin_reset=`), and yields immediately to server-driven `nd-wizard` / `ifw-pending` steps.
  - Choreographed CSS entrance (logo stroke draw, masked two-line headline rise, gold underline on `EE stories` in English, single CTA shine sweep, tap/key skip, full `prefers-reduced-motion` opacity fallback, tab-visibility drift pause, RTL support) and View Transitions logo handoff (`view-transition-name: eemts-auth-logo`) with 450 ms fallback cross-fade and automatic focus handoff to the email or PIN input.
  - Preserves `sessionStorage.eemts_signout_notice` so it displays on the sign-in card after advancing from the welcome screen.
- **2. Database & Bundled Logo Defaults:**
  - Removed the invalid `KEY status_retry (status, next_retry_at)` index from `wp_eemts_workshops` DDL with an automated schema regression test (`InstallerSchemaTest`).
  - Defaulted portal and WP Admin logos to the bundled `assets/icons/` assets with automatic light/dark switching while preserving WP Admin Branding overrides.

## [6.9.2] - 2026-12-14
### React-only portal, Bootstrap removed, and blank-screen recovery
- **1. Full React portal (`frontend/src/`, `assets/react/`, `templates/portal-shell.php`):**
  - Every tab pane, modal, drawer, the workspace chrome (top bar, filter bar, scope bar, mobile bottom nav, footer), the sign-in screen with PIN / 2FA onboarding and the National Director setup wizard are React.
  - The seven legacy `assets/js` modules (`ui`, `i18n`, `offline-queue`, `stories`, `governance-hub`, `modals`, `state`) were ported to TypeScript in `frontend/src/runtime/` and run inside the bundle. The shell has no legacy `<script>` tag left and is about 89% smaller.
  - The bundle is split into on-demand ES module chunks. Chart.js loads only when the analytics screen needs it, and the Lucide CDN script was replaced by inline icons.
  - The release ZIP holds 63 files.
- **2. Bootstrap removed (`portal-shell.php`, `assets/css/eemts-portal.css`, `frontend/src/styles.css`, runtime):**
  - The Bootstrap 5.3.2 CDN CSS and JS are gone, and so are the last Bootstrap class names, `data-bs-*` attributes, `shown.bs.tab` listeners and `window.bootstrap` fallbacks. Tabs now use `.eemts-tab-link[aria-controls]` / `.eemts-tab-pane` and the `eemts:tab-shown` event; hidden controls use `.eemts-hidden`.
  - About 96 dead Bootstrap selectors and every `--bs-*` variable were pruned from the portal stylesheet, along with the Bootstrap parity utilities in `styles.css`. The two unused offcanvas sheets were removed from the shell.
  - The new `frontend/tests/bootstrap-free.test.ts` stops any of these from coming back.
- **3. Never a blank portal (`frontend/src/ui/Recovery.tsx`, `mount.tsx`, `auth/`, `forms/FormsHost.tsx`, `portal-shell.php`):**
  - Every error boundary (screens, sign-in, forms) now shows a recovery panel with a Reload action instead of an empty page. A failed chunk download reloads the page once on its own. If the bundle never starts, the shell shows a static recovery card.
  - Every screen is always on (`includes/Frontend/ReactScreens.php`). The old `eemts_react_screens` option, its filter and the `?eemts_react=` preview are ignored because they could only produce an empty portal. WP Admin → System Health reports a stale saved option and deletes it.
- **4. No stale or misrouted chunks after an update (`vite.config.ts`, `includes/Pwa/PwaHandler.php`, `ReactScreens.php`):**
  - Chunk file names carry a content hash. With `base: './'`, module preloads resolve inside `assets/react/` instead of the site root.
  - The service worker precaches with `cache: 'reload'`.
  - The entry, its CSS and `eemts-portal.min.css` are versioned by file modification time.
- **5. Fixes:**
  - When the React confirm dialog was unavailable, `EEMTS_UI.confirm` used to approve automatically. It now asks the browser's native `confirm()` and answers "no" if that fails.
  - The mobile bottom nav observer no longer removes React's active-tab highlight.
  - The dark-mode field error colour now comes from `.eemts-ui-field-error` only.
  - The bug report no longer sends a hard-coded `6.9.1` version.
  - `THIRD-PARTY-NOTICES.md` now lists what actually ships: React, Tailwind CSS, Chart.js 4.4.1, Lucide 0.469.0 and Open Sans. Bootstrap, Font Awesome and the unused fonts were removed.
- **6. Docs:** `CLAUDE.md`, `GEMINI.md`, `BRAND_TOKENS.md` and `frontend/README.md` now describe the React-only, Bootstrap-free portal.

## [6.9.1] - 2026-12-11
### Security & Database Hardening (from AUDIT_REPORT.md: Critical, High, Medium & Low fixes)
- **1. Portal boot script restored (`assets/js/state.js` & `.min.js`):**
  - Removed a duplicated, older dashboard block (`bindCollapsibleSection`, filter drawer, sticky sentinel) that redeclared `const` names and stopped `state.js` / `state.min.js` from parsing.
- **2. Verified WebAuthn passkeys (`includes/Auth/SessionManager.php`, `UserManager.php`, `includes/Api/RestRoutes.php`, `assets/js/state.js`):**
  - Registration now verifies clientDataJSON type, one-time challenge, origin, RP ID hash, UP/UV/AT flags and the attested credential ID, and stores the public key, algorithm and sign counter.
  - The stored public key is decoded on the server from the COSE key inside authenticatorData (ES256 / P-256 and RS256 ≥ 2048-bit); the browser-supplied key is no longer trusted.
  - Sign-in verifies the assertion signature against the stored key and rejects non-increasing sign counters. A credential can never be re-bound to another account.
  - **Breaking:** passkeys enrolled before 6.9.1 had no stored key and are removed on upgrade. Users must re-enroll Fingerprint / Face ID after signing in with their PIN.
- **3. Session & CSRF hardening (`SessionManager.php`, `RestRoutes.php`, `ui.js`, `state.js`, `governance-hub.js`, `stories.js`, `templates/portal-shell.php`):**
  - Sessions moved from one autoloaded option to the new `wp_eemts_sessions` table (indexed, purged daily). Suspending or deleting a user revokes their sessions.
  - Cookie-authenticated REST writes now require a per-session `X-EEMTS-CSRF` token.
  - The session token is held in memory only (`window.EEMTS_Auth`) and is no longer written to `localStorage`. The pre-paint guard uses only the non-secret expiry hint.
  - Sign-out revokes the session server-side first, then purges `eemts-api` and IndexedDB read caches.
- **4. Account enumeration & brute force (`SessionManager.php`):**
  - `/auth/login/initiate` returns the same response for unknown and PIN-enabled emails and no longer exposes names, passkey IDs or 2FA state.
  - Progressive PIN lockout: 5 failures lock for 15 minutes, the next 5 in the same day for 60 minutes, and 15 failures in 24h lock until the emailed "Forgot PIN?" reset. Every lock can be cleared at once by that reset, and passkey sign-in is unaffected.
  - `/auth/pin/forgot` returns the same message for registered and unregistered emails, never exposes SMTP errors (they go to System Logs), is limited to 10 requests per 15 minutes per IP, and throttles both the reset and first-time-setup emails per account.
  - Rate limiting uses `REMOTE_ADDR` unless `EEMTS_TRUSTED_PROXY_HEADER` is defined.
- **5. RBAC (`includes/Auth/RbacGuard.php`, `UserManager.php`, `RestRoutes.php`, `includes/Admin/AdminMenu.php`):**
  - Admin status now comes only from the `can_configure_system` capability or WP `manage_options`, never from role-name substrings.
  - Continental HFK and comms flags require a continent-tier role.
  - Non-admin user managers can only grant roles at or below their own tier, cannot edit themselves, and cannot grant comms rights. Roles that confer user management or system configuration (including by the continental comms/admin naming rule) are assignable only by System Administrators.
  - Grantable scopes are limited to the manager's own authorised nations, regions (region tier and up) and continents (continent tier and up). Previously a nation-level manager could grant the parent continent.
  - Built-in (`is_system`) roles can no longer be overwritten from the portal REST API; they remain editable in WP Admin → EEMTS → Roles & Users.
  - Unknown role names are rejected.
  - Self-service auth endpoints require an authenticated session. Role creation and Google Sheet fetch are admin-only.
  - Drive sync and story archive actions check nation scope. The BI key is accepted only from a header.
- **6. Private story media (`includes/Storage/LocalMediaStore.php`, `RestRoutes.php`):**
  - The story upload folder gets a deny-all `.htaccess`.
  - Media is streamed through the authenticated `GET /media/{id}` route (Range-capable). Consent `no` media is limited to admins and nation editors.
  - Upload filenames use random names.
- **7. Secrets & 2FA (`includes/Security/Crypto.php`, `UserManager.php`, `includes/Database/Installer.php`):**
  - TOTP secrets are encrypted at rest; existing plaintext secrets are migrated.
  - Fixed admin "Reset 2FA" writing to a non-existent column.
  - Crypto logs a caution if OpenSSL is unavailable.
- **8. Database & performance (`Installer.php`, `RestRoutes.php`, `UserManager.php`, `RbacGuard.php`, `PrivacyCompliance.php`, `EmailTemplate.php`):**
  - New `wp_eemts_sessions` table (28 tables total).
  - Passkey `public_key_alg` / `sign_count` columns, `totp_secret` widened to 255, `church_id` indexes on workshops and implementations.
  - Emails are normalised to lowercase so lookups use the index instead of `LOWER(email)`.
  - Role and RBAC context caches.
  - `/governance` responses are cached for 120 s, keyed by user and invalidated on any write.
  - Inventory and story counts use grouped queries instead of per-row loops.
- **9. Output escaping & supply chain (`state.js`, `analytics.js`, `portal-shell.php`, `AdminMenu.php`, `includes/Pwa/PwaHandler.php`):**
  - Escaped year, continent, region, program and role `<option>` templates. The `analytics.js` escape fallback now actually escapes.
  - Added Subresource Integrity to the Bootstrap, Chart.js and Lucide CDN tags (portal and wp-admin).
  - The service-worker API cache is partitioned by an opaque per-user scope and skipped when none is present.
  - Added an SMTP probe admin action (nonce + `manage_options`).
- **10. Import & 2FA correctness (`includes/Admin/AdminMenu.php`, `includes/Auth/UserManager.php`), found by the new unit test suite:**
  - Bulk import no longer rolls invalid dates forward: a US date such as `02/13/2025` imported as 2026-01-02 (month 13 overflowed under `d/m/Y`) and `31/02/2025` as 2025-03-03. Overflowed parses are now rejected so the next format (`m/d/Y`) is tried.
  - TOTP secrets entered in lowercase or with spaces now decode correctly; the base32 decoder stripped lowercase letters before upper-casing.
  - Nation code prefixes (`includes/Database/CodeGenerator.php`): accented names now match the ISO map ("Côte d’Ivoire" → `CIV`, previously `CDI`) because upper-casing is multibyte-aware. This affects only nations without a stored ISO code; existing record codes are unchanged, and other accented names keep the same fallback prefix.
- **12. Refresh sign-out, story media and flags (`assets/js/ui.js`, `assets/js/state.js` & `.min.js`, `includes/Auth/SessionManager.php`, `includes/Storage/LocalMediaStore.php`, `includes/Api/RestRoutes.php`):**
  - Refreshing the portal no longer signs users out on hosts or CDNs that strip the session cookie on `/wp-json/`. The session token is kept in `sessionStorage` for the current tab (cleared on sign-out and when the tab closes; never `localStorage`) and sent as `X-EEMTS-Session`. `/bootstrap` reports `authVia` (`cookie` or `header`) to help diagnose the host.
  - Story photo and video URLs are signed for the viewer's live session (media id + expiry + session), so `<img>`/`<video>` tags load without the cookie. `GET /media/{id}` still applies the viewer's consent and jurisdiction checks, and the URLs stop working when the session ends.
  - After signing in on the page, nation hierarchy, world nations (flags), programs and pinned events are loaded straight away instead of only after a refresh.
  - Nation dropdowns no longer show letter pairs (e.g. "KE") on Windows, which cannot draw flag emoji; image flags are unchanged.
- **13. Screen-by-screen React migration groundwork (`includes/Frontend/ReactScreens.php`, `templates/portal-shell.php`, `includes/Pwa/PwaHandler.php`, `assets/js/state.js` & `.min.js`, new `assets/react/`):**
  - A React 19 layer (built with Vite from `frontend/` at the repository root) can take over individual portal tabs. No screen is enabled yet, so the portal behaves exactly as before and the React bundle is not loaded.
  - Screens are switched on site-wide with the `eemts_react_screens` option or filter, or previewed per page view with `?eemts_react=<ids>|all|off`. A failing React screen hands its tab back to the legacy screen.
  - `state.js` exposes a read-only bridge (`window.EEMTS_Legacy`) and `eemts:context-ready` / `eemts:data-updated` events.
  - The release ZIP now holds 68 files (adds `ReactScreens.php` and the two built React files).
- **14. Workshops tab in React, off by default (`assets/react/`, `assets/js/state.js` & `.min.js`):**
  - The Workshops tab is the first React screen. Preview it with `?eemts_react=workshops`; turn it on for everyone by adding `workshops` to the `eemts_react_screens` option. It shows the same KPIs, overdue / missing-story alerts, search, status filter, pagination, column choices and per-role row actions as the legacy tab.
  - Row actions (complete, edit, stories, verification, Comms review, delete / request / approve / decline deletion, CSV export) now live in one set of named functions in `state.js`, used by both the legacy tables and the React screen through `window.EEMTS_Legacy.actions`. The legacy tables behave as before.
- **15. Implementations tab in React, off by default (`assets/react/`, `assets/js/state.js` & `.min.js`):**
  - Preview with `?eemts_react=implementations`; enable by adding `implementations` to the `eemts_react_screens` option. Same KPIs (with the program category wording), Needs Activation / Pending Graduation / Missing Stories alerts, search (including coordinator), status filter, columns, Graduate button and row actions as the legacy tab.
  - Editing an implementation and its CSV export join the shared actions in `state.js` (`window.EEMTS_Legacy.actions`); the bridge also exposes the category labels.
- **16. Calendar tab in React, off by default (`assets/react/`, `assets/js/state.js` & `.min.js`):**
  - Preview with `?eemts_react=calendar`; enable by adding `calendar` to the `eemts_react_screens` option. Same Month / Week / Agenda views, type / status / search filters, open-schedule gaps, pinning, details modal, quick scheduling on an empty day and "Open in Workshops / Implementations" as the legacy calendar.
  - `state.js` now emits `eemts:pins-changed` after a pin toggle and `eemts:calendar-jump` when the global Year / From filter changes, and exposes pin toggling, add-with-start-date and open-record-in-tab as shared actions. The legacy calendar is unchanged.
- **17. Admin console in React, off by default (`assets/react/`):**
  - Preview with `?eemts_react=admin`; enable by adding `admin` to the `eemts_react_screens` option. Same user access form, users table with revoke, audit log and system logs with level filter as the legacy console.
  - The user form now shows field-level errors (name, email, roles, scope), a Saving... state, the server's error message when a save is refused, and a notice when the save is queued offline. Load failures show in the affected table instead of leaving it empty.
- **18. Dashboard (Analytics) in React, off by default (`assets/react/`, `assets/js/state.js` & `.min.js`):**
  - Preview with `?eemts_react=analytics`; enable by adding `analytics` to the `eemts_react_screens` option. Same KPI cards, trajectory chart, Story Tracker, health gauge and cards, lifecycle / church / contributor charts, drilldowns and Top 10 leaderboard (sort, formula, CSV export, nation drill) as the legacy dashboard. The Story Coach, Strategic Plan and Identity Wall are the legacy sections, placed inside the new layout. Collapsed sections stay collapsed across both versions.
  - In dark mode the gauge and the lifecycle chart's centre number are now light on the dark card (the legacy dashboard drew them dark). Leaderboard rows can be opened from the keyboard.
  - `state.js` builds the dashboard input in one function shared by both versions and exposes it, the drilldown drawer, nation drill, tab switching and the Stories view through `window.EEMTS_Legacy`. The legacy dashboard is unchanged.
- **19. Stories tab in React, off by default (`assets/react/`, `assets/js/governance-hub.js` & `.min.js`):**
  - Preview with `?eemts_react=stories`; enable by adding `stories` to the `eemts_react_screens` option. Same story cards, type / nation / program / media / consent filters, sorting, paging, featured stars, Drive sync, Low-Data Mode media and Story Studio manager as the legacy tab, and jumps from the Dashboard still open the requested kind of story.
  - The story search box now filters as you type (the legacy box did nothing).
  - `governance-hub.js` exposes its current scope data read-only, plus reload, featured-flag and story-manager calls, and dispatches `eemts:governance-updated` after a change. The legacy tabs are unchanged.
- **20. Nation / Region / Continent / Global tab in React, off by default (`assets/react/`, `assets/js/governance-hub.js` & `.min.js`):**
  - Preview with `?eemts_react=restocks`; enable by adding `restocks` to the `eemts_react_screens` option. Same breadcrumbs, hero (flag or scope emblem, status pills, National Director and Edit Status buttons), KPIs, Upcoming Events (month bar, 7-day strip with swipe, carousel and list), Offered Training Programs, directory and annual targets as the legacy tab. The National Stock card is the legacy card, placed inside the new layout. This completes the seven screens.
  - The directory search box now filters as you type (the legacy box did nothing), program wordmarks stay readable in dark mode, and a failed load offers Retry.
  - `governance-hub.js` reports its load state and history, and exposes drill-down, breadcrumb, program filter, event and modal calls for both versions. The legacy tab is unchanged.
- **21. New interface on by default, with an admin switch (`includes/Frontend/ReactScreens.php`, `includes/Admin/AdminMenu.php`):**
  - Every portal tab now uses the new React interface unless an admin chooses otherwise. WP Admin → EEMTS → System Health → **Portal Interface** has one checkbox per tab; unticked tabs go back to the previous interface on the next page load, with no deploy. A saved choice (even all unticked) replaces the default; `wp option delete eemts_react_screens` restores it.
  - The previous interface stays in the portal for this release: an error in a new tab falls back to it automatically, and `?eemts_react=off` shows it for one page view.
- **22. Workshop form in React (`assets/react/`, `assets/js/modals.js`, `ui.js` & `state.js` + `.min.js`):**
  - Add / Edit Workshop opens the new form from every place in the portal (tables, New Record, calendar, record drawer, command palette). Same fields, material labels per program, completion story gate (archetypes, guided beats, dictation, photos, video, consent), confirmations, offline queueing and after-save story prompt as before.
  - Errors now show next to each field instead of as toasts, every field is labelled for screen readers, and a failed save keeps the form open with the server's message.
  - Switchable as "Record forms" in System Health → Portal Interface. If the new form ever fails to open, the previous form opens instead.
- **23. Implementation form in React (`assets/react/`, `assets/js/modals.js` + `.min.js`):**
  - Add / Edit Implementation and the **Graduate** button now open the new form. Same fields, labels per program, source-workshop link, curriculum level, national-stock hint, graduation rules (continue to next semester with auto-scheduling, or a halt reason), the story required before graduation, the three graduation confirmations and offline queueing as before.
  - Errors show next to each field, and a failed save keeps the form open. Covered by the same "Record forms" switch; if the new form fails to open, the previous form opens instead, still set to Graduated when started from the Graduate button.
- **24. Critical fixes from the UI audit (`assets/js/governance-hub.js`, `offline-queue.js`, `state.js` + `.min.js`, `assets/css/eemts-portal.css` + `.min.css`, `assets/react/`, `includes/Mail/EmailTemplate.php`, `SmtpMailer.php`, `includes/Admin/AdminMenu.php`, `includes/Pwa/PwaHandler.php`):**
  - **Safeguarding:** stories saved with conditional consent showed a green "Consent Granted" badge, and the Conditional filter found nothing, on both the Stories tab and the governance Stories Wall. They now show "Conditional".
  - **Offline submissions are no longer lost when a session expires.** Queued workshops, implementations and stories are kept and the queue pauses with "Sign in again to sync N queued offline item(s)"; only submissions the server refuses outright are cleared. Overlapping sync attempts no longer replay an item twice.
  - Sign-in, PIN, passkey and 2FA requests made while offline are refused with a message instead of being stored on the device.
  - The 360° Local Church Profile opens again, and the Hope for Kids approvals list shows the right requests and their codes.
  - Emails: the dark-mode logo shows in delivered emails, and saving a template in the Email Studio no longer replaces the coordinator notes, guidance, deletion reasons or story quotes each email carries. Custom callout text can place them with `{{runtime_callout}}`; otherwise they follow the custom text.
  - Saving a training program keeps its story checklist.
  - The offline copy of the portal is only refreshed from the portal page itself, so visiting other pages of the site can no longer replace it.
  - Dark mode: calendar events no longer flash white on hover, and links, error text, alerts, loading shimmers, callouts and pinned events are readable.
  - At exactly 768px wide the navigation tabs and the Filters drawer content show again. On phones 420px wide or less, the clock, Low-Data and theme buttons move out of the top bar so the profile menu stays on screen; Low-Data and theme are in Search. Low-Data mode now also refreshes the open Nation / Region view.
- **25. React and legacy working together (UI audit P1-1, P1-2, P1-6, P1-7; `assets/js/state.js`, `governance-hub.js`, `i18n.js` + `.min.js`, `assets/react/`):**
  - The sign-in screen no longer fires Nation / Region, Stories and Admin requests that fail before anyone has signed in. Those tabs now load their data the first time they are opened, which also saves data on slow connections.
  - Clicking a row in the Workshops or Implementations table opens the record drawer once, not once per refresh.
  - In languages other than English, page headings and labels no longer freeze on old text (for example the calendar month or the Stories title) and React screens no longer risk breaking when translated. Table headers and section titles on the new screens are translated through the same glossary.
  - When the ministry data cannot be loaded and there is no offline copy, the Dashboard, Workshops, Implementations and Calendar tabs say so and offer Retry, instead of showing "No records yet".
- **26. Smaller fixes from the UI audit (P1-3, P1-4, P1-5, P1-8, P1-9; `assets/js/state.js`, `stories.js` + `.min.js`, `assets/react/`):**
  - Calendar: the **+ Add Event** menu is no longer cut off at the right edge or in short Agenda views.
  - Workshop and Implementation forms: after a failed save, the cursor goes to the first field that needs attention, including the story fields and the "continue to next semester" choice. Photo-only stories now respect the 40 MB limit too.
  - Stories: switching to another Nation / Region clears a nation or program filter picked in the previous one, which had left the page empty with the wrong title.
  - Sign-in: returning to the portal with the browser's Back button no longer fails silently, a remembered account keeps its "Welcome back" greeting, an 8-character backup code typed without its hyphen is no longer sent after its first six characters, and signing in with a PIN keeps the "remember my last view" choice.
  - Story Studio: reopening a story after saving it or deleting a photo shows the latest version, a Drive sync reopens the story with the right permissions, typing in the guided steps saves the local draft, and restoring a draft brings back the chosen story type, subject and guided answers.
- **27. WP Admin and offline-app fixes from the UI audit (P1-12, P1-13; `includes/Admin/AdminMenu.php`, `assets/css/eemts-admin.css` + `.min.css`, `includes/Pwa/PwaHandler.php`, `assets/js/state.js` + `.min.js`):**
  - The webhook signing secret, BI connector key, Google Translate key and Drive service-account JSON are no longer printed into the settings pages. Each field shows only that a value is saved (with its last 4 characters, or the service account's email for Drive); leave it blank to keep the saved value, type a new one to replace it, or tick **Clear saved value**. Saving another setting on the same form no longer risks overwriting a key.
  - Settings that fail now say why: general errors, a failed Google Drive connection test (with Google's reason) and the number of story authors updated from Drive are shown at the top of the page.
  - Data importer: the step bar fits its three steps, the step buttons show their arrow icons at the right size, and language names from the spreadsheet's column headers are shown as text in the preview.
  - Offline app: Bootstrap, Chart.js and Lucide downloaded at install are now used offline; a new React build always refreshes the app's cached files, styles included; and signing out removes the signed-in copy of the portal page from the device as well as the cached ministry data.
- **28. Accessibility fixes from the UI audit (P1-14, first part; `templates/portal-shell.php`, `includes/Admin/AdminMenu.php`, `assets/js/ui.js` + `.min.js`, `assets/css/eemts-portal.css` + `.min.css`, `assets/react/`):**
  - Every field label in the portal forms (110) and the WP Admin settings (66) is now tied to its field, so screen readers read the label and tapping it focuses the field. Groups of choices (continuing to next semester, theme, roles, capabilities, story rules) are announced with their heading.
  - All 26 portal pop-up windows are announced by their title, their close buttons are labelled "Close", the inactivity warning is announced as an alert, and sign-in errors are read out when they appear.
  - Event cards, agenda rows and other clickable cards open with Enter or Space, not only with a mouse or tap.
  - Calendar event-type tabs and the Upcoming Events month bar work like standard tabs: one Tab stop, then arrow keys, Home and End move between them.
  - Admin → User Access on phones shows only the tap-to-pick role chips instead of the chips and the desktop list together.
  - Dark mode: blue filled badges use dark text so their labels stay readable.
- **29. Accessibility fixes from the UI audit (P1-14, second part; `templates/portal-shell.php`, `assets/js/state.js` + `.min.js`):**
  - Search (Ctrl/Cmd + K): screen readers now hear how many results match and which result is highlighted as you move with the arrow keys. Tab goes from the search box straight to Close instead of through every result.
  - Record details panel: closing it returns the cursor to the row or card that opened it, even after the table has refreshed, so keyboard users keep their place. If the panel opened an edit window, the cursor stays in that window. The panel's Back button is now labelled for screen readers.
- **30. Email fixes from the UI audit (P1-15; `includes/Mail/EmailTemplate.php`, `includes/Admin/AdminMenu.php`):**
  - Classic Windows Outlook: emails keep their designed width instead of stretching across the window, text uses Arial instead of Times New Roman, and action buttons show as solid blue buttons rather than plain links.
  - Phones: the label / value detail rows stack under each other on narrow screens (320–480 px) instead of squeezing into two columns, and the action button spans the width.
  - Inbox preview: the line shown under the subject in the inbox is now the email's opening sentence, not the header timestamp. The sign-in code email never shows the code there.
  - WP Admin → Email Templates: the preview keeps the real email (detail rows, plain text and notes) until you edit a field, a custom callout is previewed with the request's own notes exactly as it will be sent, the Plain Text view matches the text part that is sent, and Light / Dark preview uses the email's own dark-mode styles, so what you see is what mail apps show.
- **31. Restock, Add Books and HFK Guidance forms in the new interface (`frontend/src/forms/`, `assets/js/modals.js` + `.min.js`, `includes/Api/RestRoutes.php`):**
  - Request HFK Restock, Add Books to Inventory and the HFK Guidance tool now open in the new interface, like the Workshop and Implementation forms. If the new form cannot load, the previous window opens instead with the same request.
  - Each form shows the nation's current stock of the chosen book and what it will be after the request or decision, so approvers see the effect before they decide. A declined request shows that stock stays the same. If the stock figure cannot be loaded, the form says so instead of showing another nation's numbers.
  - Forms show errors next to the field, move the cursor to the first field that needs attention, warn before closing with unsaved changes, and submit with Ctrl/Cmd + Enter.
  - HFK Guidance: changing the fulfillment pathway replaces the next-steps text only if you have not edited it. Confirm Delivered (which adds stock) and Decline now ask for confirmation first.
  - Fix: when a National Director added books to their own nation and the connection dropped, sending again could add the books twice. A repeated request is now recognised and the books are added once.
- **32. Hope for Kids Restock approvals on the nation page (`assets/js/governance-hub.js` + `.min.js`, `assets/css/eemts-portal.css` + `.min.css`):**
  - The Hope for Kids Restock window on a nation page now has the same actions as the Restocks tab. The nation's National Director can Approve & Forward to the HFK Manager or Deny a new request, and the Continental Hope for Kids Project Manager can Approve & Issue Guidance (or Update Status & Guidance later), which opens the guidance form. Everyone else sees who the request is waiting for.
  - Each request shows who asked and their note. Open requests are listed first, and finished ones no longer show a projected stock change.
  - Approve and Deny ask for confirmation, show Saving... while they run, and refresh the list when done. If the server refuses, the buttons come back with the reason.
  - On phones the action buttons are at least 44 px tall.
- **33. Offline submissions are no longer lost on a bad connection (`assets/js/offline-queue.js` + `.min.js`, `assets/js/state.js` + `.min.js`):**
  - Fix: a workshop, implementation, story or restock saved offline was deleted from the device after three failed sync attempts, even when the only problem was a weak connection or a busy server. It now stays on the device until the server accepts it or refuses it for good, however many tries that takes.
  - Fix: if the connection dropped while queued items were syncing, an item could be sent again under a new request id, so the server could save it twice. It now keeps the same id, and the server recognises the repeat.
  - When the server cannot be reached, sync stops at the first item instead of trying every other item the same way. A server error on one item no longer holds up the others.
  - The sync bar shows why the last attempt failed. A message says how many items stay on the device when some could not be sent.
  - Settings → Sync Now no longer says "Offline queue synchronized" when nothing was sent: it reports the result, says when nothing is waiting, or that you are offline.
- **34. Refused offline items are kept for review (`assets/js/offline-queue.js` + `.min.js`, `assets/js/state.js` + `.min.js`, `templates/portal-shell.php`, `assets/css/eemts-portal.css` + `.min.css`):**
  - When the server refuses something you saved offline (for example a date it does not accept, or a record you no longer have permission to change), it is no longer deleted. It stays on the device, and the sync bar says how many items need review.
  - Review opens a window listing each refused item in plain words (for example "Workshop · KEN-WS-001 · Kenya"), when it was saved and refused, and the server's reason. For each item you can download a copy of everything you entered, try again once the problem is fixed, or discard it after a confirmation.
  - Refused items are not sent again on their own. Signing out still clears them from the device, as before, and the review window says so.
- **35. Phone navigation and sticky bars (P1-11; `templates/portal-shell.php`, `assets/js/state.js` + `.min.js`, `assets/js/governance-hub.js` + `.min.js`, `assets/css/eemts-portal.css` + `.min.css`):**
  - The bottom bar on phones now has five buttons that fit every screen from 320 px: Dashboard, Workshops, a round **+**, Implementations and **More**. It used to try to fit seven and cut off the last ones on 360–375 px phones.
  - **More** opens a sheet with Calendar, the Nation (or Region / Continent) page, Stories and, for administrators, Admin. While one of those is open, More is highlighted. It shows the number of pending restock requests, as the Nation tab does on larger screens.
  - **+** opens a sheet with the create actions your role has: Add Workshop, Add Implementation, Request HFK Restock and Add Books. It is hidden for roles that cannot create anything. Closing a sheet returns the cursor to the button that opened it.
  - The scope bar and the filter bar no longer both stick at the top of the screen on phones. When the filter bar sticks, it takes the scope bar's place.
  - On phones with a home indicator, the page and footer now leave room for it, so the last row is not hidden behind the bottom bar.
- **36. Arabic right-to-left layout (P1-10; `templates/portal-shell.php`, `assets/js/i18n.js` + `.min.js`, `assets/css/eemts-portal.css` + `.min.css`):**
  - In Arabic the portal now uses Bootstrap's right-to-left build, so menus, drawers, spacing, form controls and dropdowns mirror correctly instead of opening off-screen or overlapping. The right build is chosen before the page first appears, so there is no flash of a left-to-right layout, and changing language switches it without the page losing its styling.
  - The portal's own styles follow the reading direction too. This covers spacing next to flags and icons, calendar grid dividers, text alignment in lists and menus, the notification, language, clock and user menus, the password eye button, badges, the sticky first column of record tables on phones, and slide animations.
  - Arrows and chevrons point the way an Arabic reader moves. Email addresses, phone numbers, PINs and codes still read left to right.
- **37. React screens start moving off Bootstrap (step 1 of the phased removal; `assets/react/eemts-react.min.{js,css}`, built from `frontend/`):**
  - React now has its own button and alert components, styled to look exactly like the portal's, and the load-error banner, loading skeletons, the stock approval card and the empty nation badge use them and the portal's brand utilities instead of Bootstrap. Nothing changes on screen; this is the groundwork for removing Bootstrap once every screen and modal has moved.
  - Layout utilities switch at the same screen widths as before, so phone, tablet and desktop layouts stay where they were.
  - A developer check stops new Bootstrap classes from being added to the React screens, so the remaining count can only go down.
- **38. React dialogs no longer use Bootstrap (step 2; `assets/react/`, `assets/js/ui.js`, `state.js`, `i18n.js` + `.min.js`):**
  - The record forms (Workshop, Implementation, Restock, Add Books, HFK Guidance) and the calendar event details open in EEMTS's own dialog, which looks the same as before in light and dark mode, on phones and on wide screens.
  - The page behind an open dialog no longer scrolls, and the content does not jump sideways when the scrollbar hides.
  - Confirmations such as "Discard changes?" still open on top of these dialogs, closing the record drawer while one is open still leaves your place in the dialog, and switching language no longer risks rewriting a dialog's title behind React's back.
- **39. Record form fields no longer use Bootstrap (step 3; `assets/react/`):**
  - The Workshop, Implementation, Restock, Add Books and HFK Guidance forms and their story fields use EEMTS's own labels, inputs, dropdowns, error messages and buttons, styled like before in light and dark mode. Field layouts switch between one and several columns at the same screen widths as before.
  - Invalid fields still show a red border, warning icon and message under the field. In Arabic, dropdown arrows and warning icons now sit on the left, where the text ends, instead of overlapping it.
  - Radio buttons in the Implementation and story consent sections are unchanged for now.

- **40. Workshops and Implementations tables no longer use Bootstrap (step 4; `assets/react/`):**
  - The two record screens, their shared table, column chooser, status filters, pager and row actions use EEMTS's own tables, menus, checkboxes, badges and buttons, styled like before in light and dark mode. On phones the first column still stays in view while the table scrolls, in Arabic too.
  - Story fields in the record forms look as they did before step 3 again: their inputs had picked up the general field padding, corner and text size instead of the Story Studio ones.

- **11. Developer test suite (repository root, not shipped in the ZIP):** PHPUnit 10 + Brain Monkey unit tests (`composer test`) and a packaging script (`composer build:zip`) that excludes `tests/`, `vendor/` and other development files and enforces the 65-file count.

## [6.9.0] - 2026-12-11
### 13 Modern Product & Field-Resilience Additions + CLAUDE.md / UI_UX_REVIEW.md Bundle
- **1. Bottom-Anchored Ergonomics & Mobile Table Sticky Columns (`assets/css/eemts-portal.css` & `.min.css`):**
  - Anchored the first identifier column (`position: sticky; left: 0`) inside mobile `.table-responsive` tables, expanded the mobile Date Range pill to full width (`< 420px`), and enforced `44px` minimum touch targets on mobile action buttons.
- **2. Proportional Visual Timelines & Smart Mobile Calendar Default (`assets/js/calendar-hub.js` & `.min.js`, `assets/css/eemts-portal.css` & `.min.css`):**
  - Added proportional duration bars and explicit open schedule gap indicators (`Open window · N day(s)`) in Calendar Agenda view, and defaulted mobile viewports (`< 640px`) to `Agenda` view on initial load.
- **3. Inline Form Validation & Spinner Submit States (`assets/js/ui.js`, `assets/js/state.js` & `.min.js`, `assets/css/eemts-portal.css` & `.min.css`):**
  - Added `EEMTS_UI.showFieldError()`, `EEMTS_UI.clearFieldErrors()`, and `EEMTS_UI.setSubmitLoading()` across authentication controls and modals so invalid fields show immediate inline feedback and submit buttons display crisp loading spinners.
- **4. Live Surface Pinning on Navigation Tabs (`templates/portal-shell.php`, `assets/js/state.js` & `.min.js`, `assets/css/eemts-portal.css` & `.min.css`):**
  - Surfaced live action counts (`#tab-badge-workshops`, `#tab-badge-implementations`, `#tab-badge-restocks`) directly on top-level navigation tabs.
- **5. 60-Day Material Stock Runway Gauges (`assets/js/state.js` & `.min.js`, `assets/css/eemts-portal.css` & `.min.css`):**
  - Added visual 60-day stock runway bars per program row in `renderInventory()`.
- **6. User-Controlled Low-Data Mode (`templates/portal-shell.php`, `assets/js/ui.js`, `assets/js/state.js`, `assets/js/governance-hub.js` & `.min.js`):**
  - Added a quick **Low-Data Mode** toggle (`#eemts-low-data-toggle-btn`, persisted in `localStorage`) in the top utility bar and Command Palette (`Cmd/Ctrl + K`), deferring heavy story photos/videos behind lightweight tap-to-load cards on metered connections.
- **7. Provenance Pills & Inline Stock Diff Approval Cards (`assets/js/governance-hub.js` & `.min.js`, `assets/css/eemts-portal.css` & `.min.css`):**
  - Added `"Translated · EEI Glossary Verified"` provenance badges on translated stories and side-by-side requested vs. available stock delta cards in Restock approvals.
- **8. Agent Rules & Audit Docs Bundled (`CLAUDE.md`, `UI_UX_REVIEW.md`):**
  - Bundled `CLAUDE.md` and `UI_UX_REVIEW.md` inside the plugin archive for automatic discovery by Antigravity and Claude Code.

## [6.8.2] - 2026-12-09
### Architectural Resilience — Decoupled 0ms Login Button Bindings, Version-Mismatch Auto-Recovery & Safe Portal-Shell Output
- **1. Decoupled 0ms Login Button Bindings (`assets/js/state.js` & `.min.js`):**
  - Extracted all authentication UI listeners (`Continue`, `Verify PIN`, `Verify 2FA`, `Save PIN`, `Fingerprint / Face ID`, `Google SSO`, `Forgot PIN`, eye toggles, and step switchers) into `wireAuthControls()` and bound them synchronously at `DOMContentLoaded` **before** `/bootstrap` is awaited—so login buttons are 100% responsive in `0 ms` regardless of network latency or `/bootstrap` errors.
  - Prevented a timed-out or transiently failed `/bootstrap` request from wiping a valid active `eemts_session_token` unless the server explicitly returns `authenticated: false` (`200 OK`) or `401 Unauthorized`.
- **2. Version-Mismatch Auto-Recovery (`templates/portal-shell.php`, `assets/js/state.js` & `.min.js`, `assets/js/ui.js` & `.min.js`, `assets/js/governance-hub.js` & `.min.js`, `assets/js/calendar-hub.js` & `.min.js`):**
  - Added `version: EEMTS_VERSION` to `window.EEMTS_CONFIG` and `window.EEMTS_registerModuleVersion()` across core modules so any Service Worker or CDN mixed-version skew automatically unregisters stale workers, purges `eemts-*` caches, and performs a single clean cache-busted reload.
- **3. Safe Portal-Shell Output (`templates/portal-shell.php`):**
  - Removed the fragile `ob_start()` regex comment-stripper (`#(?<!:)//[^
]*#`) that could mangle inline `<script>` blocks, preserving clean HTML output without touching inline JavaScript.

## [6.8.1] - 2026-12-09
### Hotfix — Eliminated 'Preparing App Shell...' Hang & Guaranteed 0ms Login-Free Refresh Within Safe Session Window
- **1. Network-First HTML Navigation & Immediate SW Activation (`includes/Pwa/PwaHandler.php`):**
  - Removed stale-first HTML caching (`PORTAL_URL`) from the Service Worker so browser refreshes never serve a cached logged-out login screen or stale script version after a plugin update; added immediate `self.skipWaiting()` on install so new versions activate cleanly.
- **2. Synchronous `<head>` Session Guard (`templates/portal-shell.php`, `assets/css/eemts-portal.css` & `.min.css`):**
  - Added a `0 ms` inline `<head>` session guard (`html.eemts-session-active`) that checks both server session authentication and the 45-minute sliding session window (`eemts_session_expires_at`) before `<body>` paints a single pixel, completely preventing the login screen from flashing on refresh.
- **3. Non-Blocking Boot & Timeout Watchdog (`assets/js/state.js` & `.min.js`, `templates/portal-shell.php`):**
  - Made IndexedDB status rendering non-blocking during boot, added an `8s` `AbortController` timeout on `/bootstrap` with automatic fallback, and added a `<head>` loader watchdog so the app can never stay stuck on `'Preparing App Shell...'`.

## [6.8.0] - 2026-12-09
### Same-Row Filter & Hero Controls, Mobile Directional Sticky Filter, Realistic Scope Emblems, Actual National Flags & Self-Aware Layout Guard
- **1. Same-Row `Filters` + `Install App` + `+ New Record` Alignment & Desktop/Tablet Click Fix (`templates/portal-shell.php`, `assets/css/eemts-portal.css` & `.min.css`):**
  - Unified `Filters` (left) and `Install App` + `+ New Record` (right) inside a single flex row (`.eemts-hero-action-row`) with zero negative-margin overlap so `Filters` works reliably on desktop, tablet, and mobile.
- **2. Mobile-Only Directional Sticky Filter Bar (`assets/js/state.js` & `.min.js`, `assets/css/eemts-portal.css` & `.min.css`):**
  - Disabled sticky behavior on desktop and tablet (`>= 768px`), and configured mobile (`< 768px`) sticky behavior exclusively for multi-nation jurisdictions (`Region`, `Continent`, `Global`) on `Dashboard`, `Workshops`, `Implementations`, and `Region/Continent/Global` tabs: transparent at rest, appearing on a white surface when **scrolling down**, and hiding smoothly when **scrolling up**.
- **3. Realistic Multi-Layer SVG Emblems for Global, Continent & Region (`assets/js/governance-hub.js` & `.min.js`):**
  - Replaced the basic wireframe circle with dedicated realistic SVG emblems for **Global** (shaded Earth with continents & meridians), **Continent** (authentic continental silhouette relief), and **Region** (connected multi-nation territory & hub pins).
- **4. System-Wide Title Redundancy Removal (`templates/portal-shell.php`, `assets/js/governance-hub.js` & `.min.js`):**
  - Removed all duplicate uppercase eyebrow labels above card and modal headings across the entire portal.
- **5. Self-Aware Layout & Spatial Integrity Engine (`window.EEMTS_LayoutGuard` in `assets/js/ui.js` & `.min.js`):**
  - Added an automated runtime layout guard that measures `--eemts-topbar-h`, checks sibling hero controls for bounding-box collisions, and enforces design-system spacing and corner geometry (`16px` cards / `12px` controls) across all viewports.
- **6. Actual / Real National Flags Cached Locally via Service Worker (`assets/js/ui.js`, `assets/js/governance-hub.js`, `assets/js/calendar-hub.js`, `includes/Pwa/PwaHandler.php`):**
  - Restored authentic national flags (`flagcdn.com` SVG with PNG + jsDelivr fallbacks, eager loading, and Cache-First Service Worker persistence).

## [6.7.0] - 2026-12-09
### Zero-Overlap Hero Filter & Action Alignment, True Sticky Mobile Filter Bar (Transparent-to-White), 3-Row Mobile Filter Grid & Dashboard Cleanup
- **1. Fixed Hero Button Alignment (`templates/portal-shell.php`, `assets/css/eemts-portal.css` & `.min.css`):**
  - Replaced the negative-margin overlap with clean CSS Grid alignment so **`Filters`** sits on the left and **`Install App`** + **`+ New Record`** sit on the right with zero overlap on desktop, while **`Install App`** and **`+ New Record`** stay stationary on mobile.
- **2. True Sticky Mobile Filter Bar with Transparent-to-White Transition (`templates/portal-shell.php`, `assets/js/state.js` & `.min.js`, `assets/css/eemts-portal.css` & `.min.css`):**
  - Replaced `overflow-x: hidden` with `overflow-x: clip` on `html, body` (which previously prevented `position: sticky` from firing) and placed `#eemts-main-filter-bar-wrap` at container level with an `IntersectionObserver` sentinel (`#eemts-filter-sticky-sentinel`) so it rests on a **transparent background** and turns **white** (`var(--ee-surface)`) only when snapped sticky to the top on mobile scroll.
- **3. Compact 3-Row Mobile Filter Grid (`assets/css/eemts-portal.css` & `.min.css`):**
  - Arranged the 6 expanded filter controls into a balanced 2-column grid on mobile (`Continent | Region`, `Nation | Program`, `Year | Range`) so all filters fit into 3 crisp rows.
- **4. Removed `'Stewardship & Runway'` and Placeholder `'Global Multiplication Map'` Cards (`templates/portal-shell.php`, `assets/js/state.js` & `.min.js`, `assets/css/eemts-portal.css` & `.min.css`):**
  - Removed both cards completely from the Executive Dashboard and cleaned up all associated JS/CSS rules.

## [6.6.1] - 2026-12-09
### Critical Hotfix — Restored `governance-hub.js` Core Data Loaders (`loadScope`, `apiGet`, `apiPost`) Across All Portal Tabs
- **Root Cause & Fix (`assets/js/governance-hub.js` & `.min.js`):**
  - Restored `loadScope()`, `apiGet()`, `apiPost()`, `parseApiResponse()`, `renderBreadcrumbs()`, `syncNationStockAndHfkButton()`, `initializeEventStrip()`, and `renderProminentProgramLogo()` in `governance-hub.js` after a `v6.6.0` string-replacement boundary accidentally trimmed them and caused `ReferenceError: loadScope is not defined` inside `enterPortal()`, which had blocked `refreshWorkspace()` from loading data across Dashboard, Workshops, Implementations, Calendar, Nation/Region/Continent/Global, Stories, and Inventory tabs.

## [6.6.0] - 2026-12-09
### Dashboard Charts & Progress Restoration, Zero-Focus-Border Sweep, Title Deduplication, Instant 0ms SVG Flags & Google Drive Admin Verification
- **1. Restored All Dashboard Charts, Gauges & Progress Bars (`templates/portal-shell.php`, `assets/js/state.js` & `.min.js`, `includes/Admin/AdminMenu.php`):**
  - Fixed the `state.inventory.byProgram` array extraction in `renderPredictiveIntelligence()` that threw a `TypeError` before `window.EEMTS_Analytics.render()` could draw the trajectory chart, status/church donuts, segmented health gauge, Story Tracker progress bar, and Top 10 Leaderboard.
  - Aligned Chart.js CDN URL across `portal-shell.php` and `AdminMenu.php` to `chart.js@4.4.1` (matching `PwaHandler.php`'s Service Worker cache) so charts load reliably online and offline.
- **2. Zero-Focus-Border Sweep Across All Fields & Search Boxes (`assets/css/eemts-portal.css` & `.min.css`, `assets/css/eemts-admin.css` & `.min.css`):**
  - Eliminated every focus border color change, outline, and box-shadow on `:focus`, `:focus-visible`, and `:focus-within` across all inputs, selects, textareas, search wraps, and modal controls.
- **3. System-Wide Title Deduplication & Streamlined Cards (`templates/portal-shell.php`, `assets/js/governance-hub.js` & `.min.js`, `assets/js/state.js` & `.min.js`):**
  - Removed duplicate eyebrow + heading pairs (`Offered Training Programs`, `{Scope} Stories`, `National Team`, `Board & Staff Overview`, `Annual Strategic Plan`, `Stewardship & Runway`, and `{Scope} Multiplication Map`).
  - Removed the non-actionable `Live Forecast` badge and redundant footer text from the Stewardship & Multiplication cards, harmonizing all badge corners to `12px`.
  - Aligned `Sync Drive Stories` on the exact same row as `{Scope} Stories` and the right-aligned story filter menu.
- **4. Mobile Sticky `Filters` Bar + Stationary `Install App` & `+ New Record` (`templates/portal-shell.php`, `assets/css/eemts-portal.css` & `.min.css`):**
  - Kept `Filters` on the left and `Install App` + `+ New Record` on the right on the same desktop row, while pinning only the `Filters` bar to the top on mobile scroll so `Install App` and `+ New Record` stay neatly in place.
- **5. Instant `0 ms` Offline-Ready Nation SVG Flags (`assets/js/ui.js`, `assets/js/governance-hub.js`, `assets/js/calendar-hub.js` & `.min.js`):**
  - Replaced delayed external `flagcdn.com` image fetches with an instant `0 ms` in-memory SVG flag generator (`window.EEMTS_UI.renderFlagImg()`) that renders crisp vector flags across Windows, macOS, iOS, and Android with zero network latency.
- **6. Google Drive Story Storage Admin Verification & Author Backfill (`includes/Admin/AdminMenu.php`, `includes/Storage/DriveBackupWorker.php`):**
  - Added the live **Universal Google Drive Folder Hierarchy Blueprint**, **Test & Verify Drive Hierarchy** diagnostic check, and **Backfill Real Story Authors** tool under **WP Admin → EEMTS → Cloud Backup**.

## [6.5.0] - 2026-12-09
### Universal Input/Dark-Mode Polish, Jurisdiction-Adaptive Stories, Hierarchical Drive Storage & Cutting-Edge Ministry Intelligence
- **1. Zero Solid Blue Focus Borders & Complete Dark-Mode Contrast Audit (`assets/css/eemts-portal.css` & `.min.css`, `assets/css/eemts-admin.css` & `.min.css`):**
  - Replaced all solid blue focus borders/outlines across inputs, search fields, selects, and textareas with neutral slate focus borders (`#b4bec8` light / `#3b4d70` dark) and fixed every white-background-on-white-font dark mode element.
- **2. Font Thickness & Global Control Padding Harmony (`assets/css/eemts-portal.css` & `.min.css`):**
  - Standardized font-weight hierarchy (`700` display/KPIs, `600` section headings/buttons/pills, `500` sub-labels, `400` body) and uniform `38px` input heights and `16px`/`20px` card/modal padding.
- **3. Jurisdiction-Adaptive Stories Wall, Consistent Search Border & Real Story Author Extraction (`assets/js/governance-hub.js` & `.min.js`, `includes/Api/RestRoutes.php`, `includes/Storage/DriveBackupWorker.php`):**
  - Removed `'Global (GLOBAL)'`, styled `#eemts-gov-story-search` with the exact `1px solid var(--ee-border)` border and `38px` height of adjacent filter fields, made the Stories heading adapt dynamically to the user's jurisdiction (`Uganda Stories`, `East Africa Stories`, `Africa Stories`, or `Global Stories`), and extracted real submitter names (`Submitted By:`) from story text files instead of displaying `'hello'`.
- **4. Universal Hierarchical Google Drive Story Storage (`includes/Storage/DriveBackupWorker.php`, `includes/Admin/AdminMenu.php`):**
  - Enforced deterministic Google Drive hierarchy: `Universal Master Folder → Continent → Region (where applicable) → Nation → Training Program → {EVENT_CODE} - {YYYY-MM-DD}` with Shared Drive support (`supportsAllDrives=true`) and zero duplication.
- **5. Cutting-Edge Platform Capabilities (`templates/portal-shell.php`, `assets/js/state.js` & `.min.js`, `includes/Api/RestRoutes.php`, `includes/Mail/EmailTemplate.php`, `includes/Admin/AdminMenu.php`):**
  - Added **Predictive Ministry Multiplication & Health Forecasting** (graduation/story readiness alerts, 60-day material runway forecasts, and 2 Timothy 2:2 multiplication velocity), an **Interactive Global / Continental / Regional / National Impact Map**, **One-Tap Email Action Deep-Links**, and **Outbound HMAC-SHA256 Webhooks + Read-Only BI Connector (`GET /eemts/v1/bi/summary`)**.

## [6.4.0] - 2026-12-09
### Progressive-Disclosure General Filter Button, Card-Corner Harmonization, Borderless Event Cards & Pin-Existing-Event Workflow
- **1. Collapsible General Filter Button on Hero Action Row (`templates/portal-shell.php`, `assets/js/state.js` & `.min.js`, `assets/css/eemts-portal.css` & `.min.css`):**
  - Replaced the always-expanded filter bar with a sleek **`Filters`** toggle button (`#btn-toggle-general-filters`) positioned on the **left** of the hero action row opposite **`Install App`** and **`+ New Record`** on the right, expanding smoothly via GPU-composited `grid-template-rows` spring choreography and sticking to the top on mobile scroll.
- **2. Card-Corner Design Harmonization (`12px`–`16px`) & Universal Prohibition of Generic AI Borders (`assets/css/eemts-portal.css` & `.min.css`, `assets/js/state.js`, `assets/js/governance-hub.js`, `assets/js/calendar-hub.js`):**
  - Replaced all stadium `999px` capsule backgrounds across filters, segmented controls, badges, month tabs, and search bars with our agreed card corner radius (`12px`–`16px`).
  - Removed all generic top/left colored accent stripes and visible outlines on individual Upcoming Events cards and Calendar Agenda rows, replacing them with clean, borderless, soft-elevated surfaces.
- **3. Upcoming Events & Calendar Refinements (`templates/portal-shell.php`, `includes/Api/RestRoutes.php`, `assets/js/state.js`, `assets/js/governance-hub.js`, `assets/js/calendar-hub.js`):**
  - Removed the redundant `'December 2026'` heading above the color-coded month bar, removed `'All Dates'`, and removed event codes from individual Upcoming Events cards.
  - Replaced standalone pinned-event creation with **`POST /eemts/v1/calendar/pin-toggle`** so authorized leaders can mark any existing Workshop or Implementation as **Pinned** directly from the Calendar Event Inspector or Agenda list.

## [6.3.0] - 2026-12-09
### Minimalist Upcoming Events, Unified Calendar Architecture & Inline Hero Jurisdiction Filter Bar
- **1. Upcoming Events Distraction-Free Refinement (`templates/portal-shell.php`, `assets/js/state.js` & `.min.js`, `assets/js/governance-hub.js` & `.min.js`, `assets/css/eemts-portal.css` & `.min.css`):**
  - Removed the `Month` view toggle and `Dec 6 – Dec 12` range explainer from Upcoming Events, keeping the clean 7-day strip.
  - Removed the `All` tab from the 12-month bar (`January` – `December`) and color-coded the actual current calendar month (`is-current-month`) so leaders always see where they are in the year.
  - Removed the progress bar, `Ongoing` signal pill, and program dot from event cards, replacing heavy full-card fills with crisp white elevated surfaces and subtle semantic top accent borders.
- **2. Calendar View Deduplication, Unified Week/Month Grid & Single-Row Filter Bar (`templates/portal-shell.php`, `assets/js/calendar-hub.js` & `.min.js`, `assets/css/eemts-portal.css` & `.min.css`):**
  - Removed duplicate event count badges, redundant color legend explainers, and dots next to event pills; made the `'DEC 09'` Today Anchor tile clickable to jump straight to Today; pinned `+ Add Event` to the far right of the board header; unified **Week View** grid borders and pill styling with **Month View**; hid the global filter bar on Calendar; and consolidated all Calendar filters into **one single horizontal toolbar row**.
- **3. Inline Hero Jurisdiction & Program Filter Bar (`templates/portal-shell.php`, `assets/js/state.js` & `.min.js`, `assets/css/eemts-portal.css` & `.min.css`):**
  - Replaced the static text Jurisdiction breadcrumb under the greeting with the interactive **Continent · Region · Nation · Program · Year · Date Range** pill filter bar directly in the greeting header.

## [6.2.0] - 2026-12-09
### Upcoming Events & Calendar Executive Polish — Clean Calendar-Based UI, Pastel Color-Coded Task Cards & Smooth Week/Month Flow
- **1. Clean Calendar-Based Date Strip with `Week | Month` Toggle (`templates/portal-shell.php`, `assets/js/state.js` & `.min.js`, `assets/js/governance-hub.js` & `.min.js`, `assets/css/eemts-portal.css` & `.min.css`):**
  - Added a bold active Month/Year header (`December 2026`) + segmented **`Week | Month`** toggle directly above the date strip on both Dashboard and Governance Upcoming Events so leaders can switch effortlessly between the pill-framed 7-day strip and an interactive mini-month calendar grid.
- **2. Pastel Color-Coded Task & Event Cards with White Date Pill & Progress Bar (`assets/js/state.js` & `.min.js`, `assets/js/governance-hub.js` & `.min.js`, `assets/css/eemts-portal.css` & `.min.css`):**
  - Styled Upcoming Events cards with semantic pastel surfaces (**Sky Blue** for Workshops, **Sage Emerald** for Implementations, **Lavender** for Completed/Graduated Milestones, **Warm Peach** for Pinned Special Events), a crisp white date pill (`📅 Dec 9 – 11`), bold 2-line title, concise venue/metric line, and a bottom lifecycle progress bar with percentage.
- **3. Dedicated Calendar Page Executive Upgrade (`templates/portal-shell.php`, `assets/js/calendar-hub.js` & `.min.js`, `assets/css/eemts-portal.css` & `.min.css`):**
  - Added live category counts on filter pills (`All Events (N)`, `Workshops (N)`, `Implementations (N)`, `Pinned Events (N)`), two-tone Date Tile with red/blue month header band, segmented **`Month | Week | Agenda`** switcher, color-coded event pills (including lavender Graduation badges), compact color legend, and mobile-optimized month cells.

## [6.1.0] - 2026-12-08
### Zero-Flash Session Persistence, Default Dashboard Sign-In Landing, Pre-Auth Nonce Fix, Resilient 2FA & 27-Table Schema Alignment
- **1. Eliminated Login Screen Flash on Page Refresh (`templates/portal-shell.php`, `assets/js/state.js` & `.min.js`):**
  - Added server-side session detection (`SessionManager::get_current_email()`) in `portal-shell.php` and active-session cookie/token awareness in `state.js` so refreshing an authenticated session renders the workspace shell at `0 ms` without ever flashing or routing through the login screen.
- **2. Default Dashboard Landing on Sign-In (`assets/js/state.js` & `.min.js`):**
  - Updated `enterPortal()` and `performSignOut()` so every interactive sign-in (PIN, Fingerprint / Face ID, 2FA TOTP, Google Workspace SSO, PIN setup, or PIN reset) always lands on the **Dashboard** (`#tab-btn-analytics`) by default and clears stale `?tab=` parameters.
- **3. Fixed `"Cookie check failed"` Pre-Auth Error (`includes/Api/RestRoutes.php`, `assets/js/state.js` & `.min.js`):**
  - Updated `RestRoutes::allow_otp_session_rest_auth()` to bypass WordPress's `rest_cookie_invalid_nonce` check across all `/eemts/v1/` endpoints and omitted stale `X-WP-Nonce` headers on unauthenticated `/auth/*` requests in `apiFetch()`.
- **4. Resilient Two-Factor Authentication (2FA) (`includes/Auth/SessionManager.php`, `includes/Auth/UserManager.php`, `templates/portal-shell.php`, `assets/js/state.js` & `.min.js`):**
  - Extended `totpToken` validity from 5 to **15 minutes (`900s`)**, validated the 6-digit code *before* consuming `totpToken` (with a 5-attempt lockout), widened TOTP clock-skew tolerance to `±2` steps (`±60s`), and added a live `15:00` countdown badge on the 2FA verification screen.
- **5. Aligned All 27 Database Tables in System Health & Added Composite Indexes (`includes/Admin/AdminMenu.php`, `includes/Database/Installer.php`):**
  - Replaced stale table names (`eemts_stock_ledger`, `eemts_custody_logs`) in System Health with the exact `Installer.php` tables (`eemts_church_custody`, `eemts_multiplication_nodes`) for `27 / 27` (`All OK`) parity and added composite indexes on `eemts_telemetry_events(geo_country, event_at)` and `eemts_mail_logs(status, next_retry_at)`.

## [6.0.0] - 2026-12-08
### Major Admin Intelligence Release — Geo-Location Analytics Fix, 27-Table System Health, Full EEI Translation Glossary & Role/User Access Management
- **1. Fixed Geo-Location Access by Country & Upgraded Admin Analytics (`includes/Geography/WorldNations.php`, `includes/Api/RestRoutes.php`, `includes/Logging/SystemLogger.php`, `includes/Admin/AdminMenu.php`):**
  - Added `WorldNations::get_country_for_timezone()` (130+ IANA timezone mappings) and unified `RestRoutes::resolve_telemetry_geo()` across `/bootstrap`, `/telemetry/track`, and `/telemetry/batch` so Geo-Location Access by Country resolves accurately from edge CDN headers, browser IANA timezones (`Africa/Kampala` → `Uganda`, `America/New_York` → `United States of America`), and assigned leader nations—never falling back to `"Unassigned / Global"` when timezone or nation data exists.
  - Added `SystemLogger::backfill_telemetry_geo()` + one-click **Re-Resolve Geo**, **Countries Reached** KPI, multi-dataset country chart (`Portal Views` + `Active Leaders`), and 1-click country drilldown filtering.
- **2. Upgraded Admin System Health (`includes/Admin/AdminMenu.php`, `includes/Database/Installer.php`):**
  - Expanded System Health verification from 17 to **all 27 custom EEMTS database tables** with live row counts and MySQL index counts (`SHOW INDEX`), added **WP-Cron Background Workers**, **Local Media Storage & Security Shields**, **PHP Memory / Execution / cURL** diagnostics, and a one-click **Verify & Repair Schema / Indexes** action.
- **3. Updated EE Glossary from Official EEI Reference & Upgraded LLM Translation Studio (`includes/I18n/Translator.php`, `includes/Database/Installer.php`, `includes/Admin/AdminMenu.php`):**
  - Integrated all **96 official Evangelism Explosion International glossary entries** (`EEI_Translation_Glossary_Updated`) across all 10 terminology categories, added automatic upgrade seeding from the legacy stub, added a **Searchable EEI Translation Glossary Reference Table**, and added **Reset Glossary to EEI Reference** in WP Admin.
- **4. Upgraded Admin Roles & User Access (`includes/Admin/AdminMenu.php`, `includes/Auth/UserManager.php`):**
  - Added live **Search + Role Filter + Status Filter** on Authorized Leaders, **Security Status Badges** (`PIN Set`, `2FA Active`, `Verified`, `Setup Pending`), one-click **Edit** form pre-fill, **Suspend / Reactivate** toggle, **Reset 2FA** action, and **Delete Custom Role** support.

## [5.9.0] - 2026-12-08
### Admin Dashboard Architecture, Dedicated Email Templates Tab & Light/Dark Preview Fix
- **1 & 4. Renamed WP Admin Menu to `EEMTS` with Full Submenu Dropdown & Separated `Email Templates` from `SMTP Auth` (`includes/Admin/AdminMenu.php`):**
  - Renamed top-level WP Admin menu from `EEMTS Portal` to **`EEMTS`** and registered native WordPress `add_submenu_page()` flyout items for every admin module (**Admin Dashboard**, **Branding & Logos**, **Programs & Materials**, **4-Tier Geography**, **Roles & Users**, **Program Stock**, **Data Importer**, **SMTP Auth**, **Email Templates**, **LLM Translation**, **Cloud Backup**, **System Analytics**, **System Health**, and **System Logs**) with active submenu highlighting.
  - Separated **Email Templates** (`tab=templates`) into its own dedicated screen apart from **SMTP Auth** (`tab=mail`).
- **2, 3 & 5. Fixed Light / Dark Mode Live Email Preview & Hardened All Template Studio Controls (`includes/Mail/EmailTemplate.php`, `includes/Admin/AdminMenu.php`):**
  - Injected a deterministic `<style id="eemts-preview-forced-theme">` override inside the preview iframe (`onload` + on toggle) with `!important` rules and dual Light/Dark EE logo swapping (`ee-logo-light.png` / `ee-logo-dark.png`) so **Light** and **Dark** preview modes switch reliably regardless of host OS color-scheme settings.
  - Added `formnovalidate` on **Reset to Default**, dynamic DOM creation for empty callout/footer blocks during live typing, **Copy HTML** / **Copy Text** buttons, and tab-aware redirects (`return_tab=templates`).
- **6. Admin Dashboard Audit & Quick Configuration Upgrade (`includes/Admin/AdminMenu.php`):**
  - Removed legacy OTP copy from the Admin Dashboard overview tiles and added direct Quick Configuration tiles for **SMTP Auth**, **Email Templates**, **Cloud Backup**, **Branding & Logos**, **Programs & Materials**, **4-Tier Geography**, **Roles & Multi-Role Access**, **Program Stock**, and **LLM Translation & Glossary**.

## [5.8.0] - 2026-12-08
### Emailing Intelligence, Full Email Template Studio & Bidirectional Zero-Duplication Cloud Backup
- **1. Recipient Local Time on All Emails (`includes/Geography/WorldNations.php`, `includes/Mail/EmailTemplate.php`, `includes/Auth/SessionManager.php`, `includes/Api/RestRoutes.php`):**
  - Added `WorldNations::get_timezone_for_nation()` and `EmailTemplate::format_local_timestamp()` so every outbound EEMTS email displays the recipient's local time (e.g., `EAT` for Uganda/Kenya, `EST` for USA, or WordPress site local timezone) instead of hardcoded `UTC`.
- **2. Corrected Technical/Access Support Contact (`includes/Mail/EmailTemplate.php`, `includes/Auth/SessionManager.php`):**
  - Updated Welcome Email, PIN Reset Email, and unauthorized-access security alerts to direct leaders to their **Continental Communications Coordinator or System Administrator** rather than the National Director.
- **3. Removed `'ACCESS GRANTED'` & Redundant Email Eyebrow Badges (`includes/Mail/EmailTemplate.php`):**
  - Removed `'ACCESS GRANTED'` from the Welcome Email and eliminated redundant eyebrow badges across operational templates where the heading and lead message already state the action clearly.
- **4–6. Full-Featured Email Template Studio & Live HTML/Text Preview (`includes/Mail/EmailTemplate.php`, `includes/Admin/AdminMenu.php`, `assets/css/eemts-admin.css` & `.min.css`):**
  - Expanded all 10 system templates to support full customization of **Subject Line**, **Primary Lead Message**, **Callout / Guidance Box**, **Action Button Label**, and **Footer Help Line**, with active-field merge tag insertion, **Light / Dark Mode** preview, **Desktop (560px) / Mobile (375px)** responsive preview, and **HTML / Plain-Text** live switching.
- **7. Bidirectional Zero-Duplication Cloud Backup Connection (`includes/Storage/DriveBackupWorker.php`, `includes/Admin/AdminMenu.php`):**
  - Implemented `DriveBackupWorker::process_story_backup()` and `discover_and_connect_existing_drive()` so Cloud Backup connects directly to the active Google Drive story archive, reuses existing story/event folders without duplicating locations, deduplicates uploaded files by Drive ID and filename/size, and provides live KPI cards + one-click **Auto-Detect & Connect Existing Drive Archive** and **Sync Pending Stories Now** controls in WP Admin.

## [5.7.0] - 2026-12-08
### Security, Emailing & Onboarding Architecture Release — Complete Retirement of Legacy Email OTP
- **1. Retired Legacy Email OTP Endpoints & Methods (`includes/Api/RestRoutes.php`, `includes/Auth/SessionManager.php`):**
  - Retired `POST /eemts/v1/auth/otp/request` and `POST /eemts/v1/auth/otp/verify` with HTTP `410 Gone` directing callers to `/auth/login/initiate`, and removed `send_otp()` and `verify_otp()` from `SessionManager`.
- **2. Removed Dead Email OTP UI Step (`templates/portal-shell.php`, `assets/js/state.js` & `.min.js`):**
  - Removed `#eemts-otp-step-code`, `#eemts-otp-code`, `#eemts-verify-otp-btn`, `#eemts-back-to-email-btn`, and `mode === 'otp'` handlers; 6-digit codes are now used strictly for Authenticator App 2FA when enabled.
- **3. Updated Terms, Privacy & Documentation (`templates/portal-shell.php`, `includes/Compliance/PrivacyCompliance.php`, `SECURITY.md`, `docs/`):**
  - Updated all policy notices, WordPress Privacy Policy Guide disclosures, and user/admin guides to reflect **Welcome Email First-Time Setup Link + 4-Digit Login PIN + Fingerprint / Face ID + Optional 6-Digit Authenticator App 2FA**.
- **4–6. Email Template Studio & WP Admin Mail Console Upgrade (`includes/Mail/EmailTemplate.php`, `includes/Mail/SmtpMailer.php`, `includes/Admin/AdminMenu.php`):**
  - Retired `'otp'` from `get_template_catalog()`, promoted **Welcome & First-Time Access Setup (`'welcome'`)** to Template #1, added customizable **4-Digit Login PIN Reset (`'pin_reset'`)** to the 10-template studio, updated WP Admin Live Mail Test to send the **Welcome & First-Time Setup** email by default, and replaced `'otp'` with `'pin_reset'` in `SmtpMailer` urgent sync purposes.
- **7–9. Smart Forgot-PIN Auto-Setup Fallback, Resend Setup Link & Zero-Tap Auto-Submit (`includes/Auth/SessionManager.php`, `templates/portal-shell.php`, `assets/js/state.js` & `.min.js`):**
  - Automatically sends a fresh **Welcome Email First-Time Setup Link** if an unverified user clicks **Forgot PIN?**, added a 30-second rate-limited **Resend Setup Link** button on `#eemts-login-step-welcome-sent`, and enabled automatic submission on the 4th PIN digit and 6th Authenticator App 2FA digit.
- **10–12. Login Step Spring Choreography, Auth-Success Haptics & Interactive Setup Cards (`templates/portal-shell.php`, `assets/js/state.js` & `.min.js`, `assets/css/eemts-portal.css` & `.min.css`):**
  - Added `eemtsCardSpringIn` transitions across all login steps, triggered `haptic('success')` on verified PIN/Biometric/2FA/Setup completion, and upgraded optional Biometric and 2FA setup checkboxes with `:has(input:checked)` active cards and affordance badges.

## [5.6.0] - 2026-12-08
### Login Screen, Emailing Intelligence & Motion Choreography Release
- **1. Login Screen Greeting, Eye Icon State & Symmetric PIN Centering (`templates/portal-shell.php`, `assets/js/state.js` & `.min.js`, `assets/css/eemts-portal.css` & `.min.css`):**
  - Fixed `updateLoginGreeting()` so returning users see *"Enter your 4-digit Login PIN to access your ministry workspace."* instead of the stale *"Enter the 6-digit verification code sent to your email."* subtitle.
  - Added symmetric `ps-5 pe-5` padding on PIN fields so `••••` dots sit dead-center beside the eye toggle, styled the active account email badge in EE Blue Soft, and aligned the eye icon state (`eye` = Show PIN when masked, `eye-off` = Hide PIN when visible).
- **2. Branded PIN Reset Email Template & Login Language Intelligence (`includes/Mail/EmailTemplate.php`, `includes/Auth/SessionManager.php`, `assets/js/i18n.js` & `.min.js`):**
  - Upgraded `SessionManager::send_pin_reset_link()` to use `EmailTemplate::build_pin_reset_email()` with the official EE World & Fish emblem, adaptive Light/Dark mode styling, and updated verification error copy, and enabled `translateDomTree()` on `#eemts-auth-screen` when switching languages on the login screen.
- **3. Instant Returning-Account Hydration, Error Shake Physics & Tactile Haptics (`assets/js/state.js` & `.min.js`, `assets/css/eemts-portal.css` & `.min.css`):**
  - Rendered remembered returning-account greetings and PIN inputs immediately (`0 ms`) prior to `/bootstrap` network completion, added horizontal spring shake choreography (`eemtsShakeError`) + haptic feedback on invalid PIN/2FA attempts, and added staggered entrance choreography across login and wizard panels.

## [5.5.0] - 2026-12-07
### Login & Setup Screen Hardening — All 10 Audit Fixes Implemented
- **1. Fixed Returning PIN Login Email Reset Race (`assets/js/state.js` & `.min.js`):** Removed the delayed `setTimeout` email wipe when a remembered account or URL setup/reset token is active and preserved saved account restoration across `pageshow`.
- **2. Inline First-Time 2FA QR Code & Verification Step (`templates/portal-shell.php`, `assets/js/state.js` & `.min.js`):** Added `#eemts-login-step-setup-2fa` inside the onboarding card so leaders who opt into Authenticator App 2FA scan the QR code, verify their 6-digit TOTP code, and save their 8 backup recovery codes *before* entering the National Director Setup Wizard or Dashboard.
- **3. Standardized Language Dropdown in National Director Wizard Step 3 (`assets/js/state.js` & `.min.js`):** Replaced the free-text language input with a standardized `.eemts-language-select` catalog selector so opening inventory languages match the national ledger 1:1.
- **4–7. Login Screen Identity Chip, Show/Hide PIN Eye Toggles, Auto-Advance & Keyboard Enter Support (`templates/portal-shell.php`, `assets/js/state.js` & `.min.js`, `assets/css/eemts-portal.css` & `.min.css`):** Added active account email chips on PIN sign-in and PIN setup steps, added Show/Hide PIN eye toggles, enforced live numeric-only input with auto-advance from Choose PIN to Confirm PIN and `Enter` key submission, and matched the skeleton button radius (`10px`).
- **8–10. Wide National Director Wizard (`560px`), Visual Step Progress Bar, Select-All Toggle & Fieldworker Status Re-Check (`templates/portal-shell.php`, `assets/js/state.js` & `.min.js`, `assets/css/eemts-portal.css` & `.min.css`):** Expanded `.eemts-auth-card.is-wizard-wide` to `560px` during the 3-step wizard with responsive `col-12 col-sm-4` inventory rows, added a 3-segment visual progress bar + **Select All** toggle, and added **Check Setup Status** on the Fieldworker pending gate.

## [5.4.0] - 2026-12-07
### Mobile & Header Polish — Full-Coverage Date Selection Pill, Uniform-Height Schedule Controls & Executive Language Popover
- **1. Full-Coverage Mobile Date Selection Pill (`assets/css/eemts-portal.css` & `.min.css`):**
  - Tightened `.eemts-cal-strip-row` and `.eemts-cal-days-grid` mobile gutters (`4px` / `3px`) and sized `.eemts-cal-nav-arrow` to `28px` on `< 768px` screens so each day pill has generous horizontal room and the EE Blue (`#003595`) active background covers `08` and `Today` completely with `12px` card-matched corners.
- **2. Carousel Arrows Moved Next to Calendar Button with Uniform `34px` Button Height (`templates/portal-shell.php`, `assets/js/governance-hub.js` & `.min.js`, `assets/css/eemts-portal.css` & `.min.css`):**
  - Grouped `Today`, `All Dates`, and `List | Carousel` on row 1 (`.eemts-ev-primary-controls`) and moved the carousel scroll arrows (`← →`) onto row 2 right next to `Calendar ↗` (`.eemts-ev-secondary-controls`), enforcing an exact `34px` height across every button in both rows.
- **3. Uniform Executive Language Popover Beneath Header Icons (`templates/portal-shell.php`, `assets/js/i18n.js` & `.min.js`, `assets/css/eemts-portal.css` & `.min.css`):**
  - Replaced the native OS `<select>` overlay on the Globe icon with a custom `.eemts-lang-menu` Bootstrap dropdown (`data-bs-display="static"`) matching the Clock, Notifications, and Profile popovers 1:1 in `16px`-rounded card design and under-header placement so it never covers the header icons.

## [5.3.0] - 2026-12-07
### UI & Mobile Toolbar Fix — Contained List/Carousel Active State, Single-Row Schedule Controls & Compact Mobile Polish
- **1. Contained Active State Inside `.eemts-view-switcher` (`assets/css/eemts-portal.css` & `.min.css`):**
  - Removed `.eemts-view-btn` from the mobile `min-height: 40px` rule that forced the active **Carousel** / **List** highlight box to protrude vertically and horizontally outside its `34px` `.eemts-view-switcher` track, and enforced `min-height: 0 !important; min-width: 0 !important; height: 26px !important; overflow: hidden;`.
- **2. Single-Line `Today`, `All Dates`, `List | Carousel` & Scroll Arrows on Mobile (`templates/portal-shell.php`, `assets/js/governance-hub.js` & `.min.js`, `assets/css/eemts-portal.css` & `.min.css`):**
  - Added `.eemts-ev-controls-row` so `Today`, `All Dates`, `List | Carousel`, and `← →` stay aligned on the same horizontal row on mobile without wrapping `List | Carousel` onto a second line.
- **3. Mobile Day-Strip & Sticky Scope Bar Polish (`assets/css/eemts-portal.css` & `.min.css`):**
  - Refined `.eemts-cal-day-wd` typography on `<= 400px` screens so the `Today` label never crowds neighboring day columns, and compacted `.eemts-sticky-scope-pill` padding on mobile.

## [5.2.0] - 2026-12-07
### UI & Layout Refinement — Uniform Header Icon Popovers, Single-Line Action Buttons, Clean Section Headings & Uniform Schedule Toolbar Height
- **1. Uniform Header Icon Popover Design & Placement (`templates/portal-shell.php`, `assets/css/eemts-portal.css` & `.min.css`):**
  - Added `data-bs-display="static"` on the top-bar Clock, Notifications, and Profile dropdown triggers and unified `.eemts-clock-menu`, `.eemts-notif-menu`, and `.eemts-user-menu` so every header popover shares the same `16px`-rounded executive card appearance and always opens cleanly beneath `#eemts-top-navbar` without ever covering the header icons.
- **2. Single-Line `'Hide Charts'` & Action Buttons (`templates/portal-shell.php`, `assets/css/eemts-portal.css` & `.min.css`, `assets/js/state.js` & `.min.js`):**
  - Enforced single-line layout (`white-space: nowrap; flex-shrink: 0; min-width: max-content;`) across `#btn-toggle-secondary-charts` (`Hide Charts` / `Show Charts`), `#btn-toggle-health-section`, `#btn-toggle-hero-analytics`, `#btn-mobile-filters`, and schedule toolbar buttons, and fixed chevron SVG replacement inside `bindCollapsibleSection()`.
- **3. Removed `'NATIONAL MULTIPLICATION & DISCIPLESHIP INDEX'` Eyebrow (`templates/portal-shell.php`):**
  - Removed the redundant eyebrow line above **Top Performers (Top 10)**.
- **4. Updated `'Ministry Health Indicators'` to `'Ministry Health'` (`templates/portal-shell.php`, `includes/I18n/Translator.php`):**
  - Simplified the section heading and translation keys from `'Ministry Health Indicators'` to **`Ministry Health`**.
- **5. Uniform Vertical Height for List & Carousel Switcher (`assets/css/eemts-portal.css` & `.min.css`):**
  - Standardized `.eemts-view-switcher` (`height: 34px; padding: 3px;`) and `.eemts-view-btn` (`height: 26px; padding: 0 11px;`) to match the exact `34px` height of the adjacent **Today**, **All Dates**, carousel arrow, and **Calendar** buttons across mobile, tablet, and desktop.

## [5.1.0] - 2026-12-07
### UI Consistency & Responsive Polish — Uniform Rounded-Square Header & System Icon Buttons, Single-Line Leaderboard Status Badges & Tablet Layout Suite
- **1. Uniform Rounded-Square Header Icons & System Icon Buttons (`assets/css/eemts-portal.css` & `.min.css`, `assets/css/eemts-admin.css` & `.min.css`):**
  - Standardized `.eemts-icon-circle-btn`, `.eemts-clock-btn`, `.eemts-avatar-pill`, `.eemts-avatar-initials`, `.eemts-avatar-photo`, `.eemts-corner-arrow`, `.eemts-wall-icon-btn`, `.eemts-coach-nav-btn`, `.eemts-cal-nav-arrow`, `.eemts-fp-reset`, `.eemts-cmd-clear-btn`, `.eemts-exec-toast-close`, `.eemts-video-play-circle`, `.eemts-gov-star-btn`, `.eemts-cal-day-badge`, and `.eemts-medal-badge` to match the crisp `12px` rounded-square geometry (`9px` for compact `22px–28px` buttons) of the brand and time icons across the entire system.
- **2. Single-Line Overdue / Healthy Leaderboard Badges & Clean Spacing (`assets/js/analytics.js` & `.min.js`, `assets/css/eemts-portal.css` & `.min.css`):**
  - Wrapped nation badge and `Overdue` / `Healthy` status pills inside a flex gap container (`.eemts-lb-nation-cell`, `gap: 6px 8px`), enforced `white-space: nowrap` and `min-width: max-content` so `3 Overdue (-150)` and `Healthy` always render on a single crisp line with wide horizontal padding, and streamlined mobile leaderboard columns (`< 768px`) to prevent horizontal cramping.
- **3. Comprehensive Tablet Responsive Suite (`768px`–`1199px`) (`assets/css/eemts-portal.css` & `.min.css`):**
  - Updated portrait and mid-width tablets (`768px`–`1100px`) to render the full 7-tab capsule bar on a centered second header row (preventing right-tab clipping), paired the Dashboard right-rail cards (**Story Tracker** + **EE Story Coaching**) side-by-side in a 2-column grid on tablets, and sized `.modal-lg` dialogs cleanly to `min(740px, calc(100vw - 32px))`.

## [5.0.0] - 2026-12-07
### Milestone Release — Unified Card-Matched Capsules Across All Viewports, Spring Physics & Haptics, and Zero-Latency Workshop/Implementation Entry
- **1. Unified Card-Matched Capsules Across All Viewports (`assets/css/eemts-portal.css` & `.min.css`, `assets/js/analytics.js` & `.min.js`):**
  - Replaced all remaining `999px` stadium-oval badges and chips (`.eemts-nation-badge`, `.eemts-badge-red`, `.eemts-badge-blue`, `.eemts-badge-green`, `.eemts-badge-green-soft`, `.eemts-badge-gold`, `.eemts-badge-gray`, `.eemts-soft-badge`, `.eemts-period-chip`, `.eemts-cal-prog-pill`, `.eemts-sticky-scope-pill`, `.eemts-formula-pill`, `.eemts-wall-label-pill`, `.eemts-wall-counter-pill`, `.eemts-coach-pillar-tag`, `.eemts-alert-pill`, `.eemts-role-chip`, `.eemts-coach-chip`, `.eemts-wall-pillar`, `.eemts-chip-pill`, `.eemts-exec-toast-btn`) with unified `10px`–`12px` card-matched corners and generous padding (`5px 11px` / `6px 12px`), keeping `#eemts-story-coverage-pct` (`98% Coverage`) single-line and formatting multi-line overdue badges (`510 Overdue (-25500)`) cleanly across mobile, tablet, and desktop.
- **2. Tactility, Haptics, Spring Physics, Spatial Continuity & Progressive Disclosure (`assets/js/ui.js` & `.min.js`, `assets/js/state.js` & `.min.js`, `assets/css/eemts-portal.css` & `.min.css`):**
  - Added `window.EEMTS_UI.haptic()` (`tap`, `success`, `warning` via `navigator.vibrate`, guarded by `prefers-reduced-motion: no-preference`), spatial spring easing (`--ee-spring: cubic-bezier(0.22, 1, 0.36, 1)`) on modals, dropdowns, drawers, and interactive cards, staggered entrance delays, and smooth progressive disclosure transitions on conditional form sections.
- **3. Zero-Error, Fast Workshop & Implementation Data Entry (`assets/js/modals.js` & `.min.js`, `includes/Api/RestRoutes.php`, `includes/Auth/RbacGuard.php`):**
  - Updated `RbacGuard::can_access_subscope()` so `zoneId = 0` (LAT removed) never blocks legacy zone-scoped users, upgraded `validateAndCollectInlineStory()` to compress photos at `1080px` with live progress feedback (`Compressing photo 1 of N...`), and guarded milestone email dispatch inside `try / catch` so saving a Workshop or Implementation is fast and fault-tolerant.

## [4.9.0] - 2026-12-07
### UI & Notification Polish — Accurate Live Bell Counts, Full-Width Icon-Free Notification Bar, `Ongoing` Status & Inward Capsule Padding
- **1. Accurate Live Notification Bell Count & Dismissed Sync (`includes/Api/RestRoutes.php`, `assets/js/state.js` & `.min.js`, `templates/portal-shell.php`):**
  - Prevented bulk-imported historical records from inflating the bell with 120+ unreviewed items by grouping pending verifications cleanly, synced the bell badge count to the exact remaining active notifications after swipe/dismiss (`0` hides the badge, exact count shown up to `99+`), and added a **Clear All** button in the Notifications header.
- **2. Full-Width Icon-Free Notification Bar Matching Low-Connectivity Saver Design (`assets/js/ui.js` & `.min.js`, `assets/css/eemts-portal.css` & `.min.css`):**
  - Removed the left square icon container from `.eemts-exec-toast` and expanded `#eemts-toast-container` to a full-width horizontal notification bar aligned with `.eemts-container` and the **Low-Connectivity Saver Active** bar design.
- **3. Updated `"Ongoing Now"` to `"Ongoing"` (`assets/js/state.js` & `.min.js`, `assets/js/governance-hub.js` & `.min.js`):**
  - Replaced `"Ongoing Now"` event timing badges with `"Ongoing"` across the Dashboard and Nation / Region / Continent / Global Upcoming Events cards.
- **4. Inward Padding on Segmented Sort & Filter Capsules (`assets/css/eemts-portal.css` & `.min.css`):**
  - Increased inner padding and option spacing on `.eemts-sort-group` (`Index Score`, `Churches`, `Ongoing`, `Graduated`, `Workshops`) and segmented option containers (`padding: 8px 10px`, `gap: 6px`) so active option backgrounds sit comfortably inward without hugging the outer container border.

## [4.8.0] - 2026-12-07
### Complete Removal of LAT (Local Area Team) UI & Full-System Audit
- **Removed LAT (Local Area Team) Selectors & Badges Across Forms, Drawers, Emails & WP Admin (`templates/portal-shell.php`, `assets/js/modals.js` & `.min.js`, `assets/js/state.js` & `.min.js`, `includes/Admin/AdminMenu.php`, `includes/Api/RestRoutes.php`, `includes/Mail/EmailTemplate.php`):**
  - Removed the `LAT (Local Area Team)` dropdowns from the Add/Edit Workshop and Add/Edit Implementation modals (expanding `Location / City` and `Location` to `col-md-6`), suppressed LAT badges in the Record Detail Drawer, removed the `Add Local Area Team — LAT (Tier 5)` card from WP Admin → Geography, and scrubbed `National / General LAT` labels from REST payloads and email templates while preserving Tier 4 Local Church Implementation tracing intact.

## [4.7.0] - 2026-12-07
### UX, Navigation & Story Intelligence Release
- **1. Seamless Zero-Gap Sticky Scope & Filter Bar (`assets/js/state.js` & `.min.js`, `assets/css/eemts-portal.css` & `.min.css`):**
  - Called `syncTopbarHeightVar()` immediately after revealing `#eemts-top-navbar` inside `enterPortal()` and attached a `ResizeObserver` so `--eemts-topbar-h` always matches the exact rendered header height (`top: var(--eemts-topbar-h, 70px)`), eliminating the gap between the header and `.eemts-sticky-scope-bar`.
- **2. Live, Touch-Swipeable EE Notifications (`templates/portal-shell.php`, `assets/js/state.js` & `.min.js`, `includes/Api/RestRoutes.php`, `assets/css/eemts-portal.css` & `.min.css`):**
  - Renamed `"Actionable Notifications"` to **`Notifications`**, added live `30s` background polling + instant bell-open refresh, added horizontal touch swipe-to-dismiss gestures on mobile devices, and upgraded notification copy to authentic, Kingdom-focused Evangelism Explosion terminology.
- **3. System-Wide Dropdown Chevron Spacing Fix (`assets/css/eemts-portal.css` & `.min.css`, `assets/css/eemts-admin.css` & `.min.css`):**
  - Standardized right-hand icon clearance (`padding-right: 2.35rem !important; background-position: right 0.75rem center !important;`) across all `<select>` elements (`form-select`, `eemts-pill-input`, `eemts-fp-select`, `eemts-studio-select`, `eemts-cal-month-select`, and WP Admin selects) so dropdown arrows never overlap option text.
- **4. Activated Featured Story Star Icon (`assets/js/governance-hub.js` & `.min.js`, `includes/Api/RestRoutes.php`, `assets/css/eemts-portal.css` & `.min.css`):**
  - Enabled instant optimistic toggling (`★` gold badge + toast feedback) for `data-feature-story` without wiping active story filters or scroll position, and expanded `/governance/feature-story` permissions for authorized regional/continental/national leaders and communications coordinators.
- **5. Story Dates & Submitter Attribution (`includes/Api/RestRoutes.php`, `assets/js/governance-hub.js` & `.min.js`, `assets/js/stories.js` & `.min.js`):**
  - Hydrated `storyDate` and `submittedBy` on every story card in the **Stories** hub and inside **EE Story Reader**.
- **6. Upgraded EE Story Coach (`assets/js/story-coach.js` & `.min.js`, `assets/css/eemts-portal.css` & `.min.css`):**
  - Removed AI-styled canned buzzwords and static text-box SVGs, added live program & missing-story context intelligence, touch swipe navigation on mobile, directional spring transitions, copyable EE diagnostic interview prompts, and saved field bookmarks.

## [4.6.0] - 2026-12-07
### Critical Fix & Intelligence Upgrade — Governance/Stories Tab Restoration, Biometric Discrepancy-Only 2FA & Role-Aware Device Alerts
- **1 & 4. Restored Nation / Region / Continent / Global & Stories Tabs + Story Card Routing (`assets/js/governance-hub.js` & `.min.js`, `assets/js/state.js` & `.min.js`):**
  - Fixed the `eventContainers.forEach(...)` closing bracket in `governance-hub.js` (`bindEvents()`) that prevented `EEMTS_GovernanceHub` from initializing, restoring full rendering of both `#eemts-governance-root` and `#eemts-stories-hub-root` and adding direct `#tab-btn-stories` fallback routing on all Dashboard Story Card buttons.
- **2. Automatic Fingerprint / Face ID Detection & Discrepancy-Only 2FA (`includes/Database/Installer.php`, `includes/Auth/UserManager.php`, `includes/Auth/SessionManager.php`, `templates/portal-shell.php`, `assets/js/state.js` & `.min.js`):**
  - Automatically displays **Sign in with Fingerprint / Face ID** when platform biometric hardware (`isUserVerifyingPlatformAuthenticatorAvailable`) and an enrolled passkey (local or server-side) are detected.
  - Skips the 2FA TOTP challenge on verified Fingerprint / Face ID sign-ins unless a security discrepancy is detected (changed `/24` IP subnet, changed browser/OS User-Agent signature, or passkey inactive > 30 days).
- **3. Role- & Jurisdiction-Intelligent Device Action Alerts (`assets/js/state.js` & `.min.js`):**
  - Replaced the generic `"Enable Device Action Alerts?"` prompt with `buildContextualAlertPrompt(ctx)` tailored specifically to the user's leadership role(s) and jurisdiction scope (System Admin, Continental/Regional Leader, National Director, National Communications, Fieldworker/Coordinator, or View-Only Observer).
- **5. Live Story Missing-Count Breakdown & Jurisdiction Scope Badge (`assets/js/analytics.js` & `.min.js`, `assets/js/governance-hub.js` & `.min.js`):**
  - Upgraded the Dashboard Story Tracker subtitle to show exact missing workshop vs. implementation story counts and added the active jurisdiction scope pill to the **Stories** tab header.

## [4.5.0] - 2026-12-07
### Architecture & UX Upgrade — Dedicated Stories Tab, Card-Corner Capsules, Centered Mobile Filter Bar, Clickable Refresh Toast & Auto Device Dark Mode
- **1. Vertically Centered Mobile Filter Toggle Strip (`templates/portal-shell.php`, `assets/css/eemts-portal.css` & `.min.css`):** Removed bottom margin offset when `#eemts-context-bar` is collapsed on mobile so `ACTIVE FILTERS & PERIOD` and `Toggle Filters` sit dead-center inside the white sticky bar.
- **2. Card-Matched Corners on All Background Capsules (`assets/css/eemts-portal.css` & `.min.css`):** Updated segmented background containers (`.eemts-sort-group`, `.eemts-seg-pills`, `.eemts-gauge-tabs`, `.eemts-view-switcher`, `.eemts-pill-nav-wrap`, `.eemts-filter-pill`, `.eemts-cal-search-wrap`) from `999px` stadium pills to `16px` card-matched corners (`11px` inner active tabs) across the entire system.
- **3. Dedicated `Stories` Tab/Page Separated from Nation / Region / Continent / Global (`templates/portal-shell.php`, `assets/js/governance-hub.js` & `.min.js`, `assets/js/state.js` & `.min.js`):**
  - Added a dedicated **`Stories`** tab (`#tab-btn-stories` → `#pane-stories` → `#eemts-stories-hub-root`) to the desktop navigation bar and replaced `Profile` with **`Stories`** in the mobile bottom navigation bar while returning the **Profile** button to the mobile top header.
  - Equipped the dedicated **Stories** tab with an advanced multi-facet filter bar (**Search**, **Story Type**, **Nation / Jurisdiction**, **Program**, **Media Type**, **Consent Status**, **Sort**, **Active Filter Reset**, and **Sync Drive Stories**) and linked all Dashboard Story Card actions directly to it.
- **4. Fixed Non-Responsive `"Refresh Now"` Notification Button (`templates/portal-shell.php`, `assets/js/state.js` & `.min.js`, `assets/css/eemts-portal.css` & `.min.css`):** Removed Bootstrap's `toast-container` `pointer-events: none` class from `#eemts-toast-container`, enforced `pointer-events: auto !important` on `.eemts-exec-toast` and `.eemts-exec-toast-btn`, and wired a deterministic Service Worker activation + cache purge + reload sequence on **Refresh Now**.
- **5. Automatic OS / Device Dark-Mode Detection (`templates/portal-shell.php`, `assets/js/state.js` & `.min.js`):** Automatically detects `prefers-color-scheme: dark` on initial visit and responds dynamically to device appearance changes unless the user explicitly selects Light or Dark mode.

## [4.4.0] - 2026-12-07
### Performance & Media Integrity — 4-Layer Story Media Deduplication & Instant Click-to-Play Story Loading
- **1. Eliminated Story Photo & Video Duplication (`includes/Storage/DriveBackupWorker.php`, `includes/Database/Installer.php`, `includes/Api/RestRoutes.php`, `assets/js/stories.js` & `.min.js`):**
  - **Per-Story Ingestion Mutex Lock:** Added `eemts_ingest_lock_{story_id}` transient locking inside `DriveBackupWorker::ingest_story_folder()` so concurrent WP-Cron, batch sync, and manual sync requests can never download and insert the same Drive file simultaneously.
  - **In-Memory File ID Deduplication & File-Size/Stem Guard:** Deduplicated `$files` by Drive file ID before downloading a single byte, and added a secondary check on `(story_id, mime_type, file_size)` and normalized filename stem before inserting into `wp_eemts_story_media`.
  - **Automatic Duplicate Media Purger (`deduplicate_story_media()`):** Automatically removes existing duplicate `wp_eemts_story_media` rows (and deletes orphaned duplicate disk files) on `v4.4.0` DB upgrade, on `Sync Drive Stories`, and inside `GET /stories/{type}/{code}`, plus display-layer deduplication in `RestRoutes.php` and `stories.js`.
- **2. Faster Story Loading Speed (`assets/js/stories.js` & `.min.js`, `assets/js/governance-hub.js` & `.min.js`, `includes/Api/RestRoutes.php`, `assets/css/eemts-portal.css` & `.min.css`):**
  - **Click-to-Play Video Facade (`preload="none"`):** Replaced eager `<video preload="metadata">` tags in both EE Story Reader and Stories Wall with lightweight click-to-play video poster cards (`▶ Play Video`) so multi-megabyte MP4 files consume `0 KB` of mobile data until tapped.
  - **In-Memory Story Reader Cache:** Cached `GET /stories/{type}/{code}` responses in `stories.js` (invalidated automatically on save/sync/delete) for `0 ms` repeat modal opens.
  - **Leaner `/governance` Stories Payload:** Trimmed Stories Wall preview `captionText` to `320` characters (while `GET /stories/{type}/{code}` serves the full story text), cutting `/governance` JSON payload size by ~65%.

## [4.3.0] - 2026-12-07
### Performance, UX & Long-Term System Integrity Release
- **1. Instant "Read Story" Modal Loading (`includes/Api/RestRoutes.php`, `assets/js/stories.js` & `.min.js`):**
  - Removed blocking synchronous Google Drive network downloads from `GET /stories/{type}/{code}` (`handle_get_story()`) so tapping **Read Story** renders immediately (`< 50ms`) from local database records while un-synced Drive folders queue in the background, and made dynamic translation non-blocking inside the Story Reader.
- **2. Fast Compressed Story Photo Thumbnails (`includes/Storage/DriveBackupWorker.php`, `includes/Api/RestRoutes.php`, `assets/js/governance-hub.js` & `.min.js`):**
  - Added automatic server-side image resizing and compression (`max 880px` width, `80%` quality via `wp_get_image_editor()`) when downloading Google Drive images and during batch Drive sync, shrinking multi-megabyte smartphone photos to ~70KB thumbnails, plus `decoding="async"` and `fetchpriority="high"` on top visible cards.
- **3. Executive Push Notification Redesign & Guaranteed "Refresh Now" Reload (`assets/js/ui.js` & `.min.js`, `assets/js/state.js` & `.min.js`, `assets/css/eemts-portal.css` & `.min.css`):**
  - Removed the dark blue side border stripe completely (`border-left: 1px solid var(--ee-border) !important`) so popup notifications match EEMTS's clean card aesthetic, and updated **Refresh Now** to post `SKIP_WAITING`, purge stale `eemts-*` Service Worker caches, and trigger a deterministic `400ms` reload fallback so it is always responsive.
- **4. Card-Matched Jurisdiction Breadcrumb Corners (`assets/css/eemts-portal.css` & `.min.css`):**
  - Updated `.eemts-greeting-breadcrumb` border-radius from `999px` to `16px` (`padding: 8px 14px`) to match `.eemts-card` corners harmoniously across mobile, tablet, and desktop.
- **5. Long-Term Production Database & System Integrity (`includes/Database/Installer.php`):**
  - Added composite/single-column indexes on `wp_eemts_stories(record_code)` and `wp_eemts_audit_logs(logged_at, user_email)` to sustain sub-100ms query performance as multi-nation records scale over years.

## [4.2.0] - 2026-12-07
### Definitive Resolution — Governance Hub HTTP 500 Timeout Fix, `apiPost` Sync Drive Fix & Complete Google Drive Story Text + Media Pipeline
- **1. Eliminated HTTP 500 Timeout on Nation / Region / Continent / Global Page (`includes/Api/RestRoutes.php`):**
  - Removed the blocking 35-folder synchronous Google Drive download loop from `GET /governance` so the Nation/Region/Continent/Global tab renders in < 150ms without ever timing out.
- **2. Fixed `'apiFetch is not defined'` & Added Chunked Progress Sync (`assets/js/governance-hub.js` & `.min.js`, `includes/Api/RestRoutes.php`):**
  - Replaced `apiFetch(...)` with `apiPost(...)` (with `X-EEMTS-Session` and nonce auto-refresh headers) and upgraded `POST /stories/sync-all-drive` to process `5` folders per chunk in an automatic client loop with live progress feedback (`Syncing Drive (5/42)...`) until all un-synced Workshop and Implementation stories are hydrated.
- **3. Definitive Google Drive Written Text + Photo/Video Extraction (`includes/Storage/DriveBackupWorker.php`):**
  - **Prevented Document Thumbnail Hijacking:** Exported Google Docs and probed document candidates as plain text *before* binary image download, and removed the `lh3.googleusercontent.com` document-thumbnail fallback from binary downloads so Google Docs, `.docx`, and `.pdf` files are never saved as cover photos instead of extracting their written story text.
  - **DOM-Based Public Folder Parsing & Multi-File Narrative Selection:** Replaced truncated `</div` regex scraping of `embeddedfolderview` with `\DOMDocument` / `\DOMXPath` extraction (plus `_DRIVE_ivd` fallback), and updated `apply_extracted_drive_text()` to prefer richer story narratives (> 80 chars) over short metadata notes.
  - **Immediate Background Cron Trigger:** Added `spawn_cron()` in `enqueue_folder_ingest()` so imported Drive stories sync automatically in the background even on low-traffic WordPress servers.

## [4.1.0] - 2026-12-07
### Upgrade & Fixes — Push Toast Polish, Active Date Blue Highlight, Dark Filter Transparency, Full 259+ Workshop Stories, Drive Text Sync, Mobile Clock Positioning & QR-Code 2FA
- **1. Border-Free Executive Push Notification Design (`assets/js/ui.js` & `.min.js`, `assets/css/eemts-portal.css` & `.min.css`):** Removed the thick left accent border stripe and bottom edge bar on `.eemts-exec-toast`, replacing them with a uniform hairline border, clean horizontal alignment, and elevated shadow.
- **2. Upcoming Events Active Date Blue Background (`assets/js/state.js`, `assets/js/governance-hub.js`, `assets/css/eemts-portal.css`):** Applied solid EE Blue (`#003595`) active background to Today by default and dynamically to whichever date pill is selected, while keeping a subtle outline ring on Today when viewing another date.
- **3. Removed Dark Blue Boxes Inside Filter Pills (`assets/css/eemts-portal.css` & `.min.css`):** Set `.eemts-fp-select` and `.eemts-fp-date` backgrounds to `transparent` in dark mode so dropdowns and date fields blend seamlessly inside their rounded filter capsules.
- **4. Full Workshop & Implementation Stories Retrieval + Pagination (`includes/Api/RestRoutes.php`, `assets/js/governance-hub.js` & `.min.js`):** Removed the `LIMIT 60` cap in `handle_get_governance()` (which previously truncated older workshop stories behind newer implementation stories) and added 24-card pagination so all 259+ workshop stories and implementation stories display and filter properly.
- **5. Deep Google Drive Text File Extraction for Implementation & Workshop Stories (`includes/Storage/DriveBackupWorker.php`, `includes/Api/RestRoutes.php`):** Expanded text file detection to handle UTF-8 `.txt`/`.md`/`.rtf` files classified as `application/octet-stream` or `text/*`, added `POST /stories/sync-all-drive` and a **Sync Drive Stories** toolbar button, and increased auto-sync batching.
- **6. Mobile Clock Dropdown Viewport Containment (`templates/portal-shell.php`, `assets/css/eemts-portal.css` & `.min.css`):** Added `.eemts-clock-menu` responsive positioning so tapping the mobile clock icon centers the World Clock popover cleanly inside the screen with `14px` margins.
- **7. Comprehensive Two-Factor Authenticator (2FA) Upgrade with Offline QR Code, Backup Codes & Replay Protection (`assets/js/ui.js`, `includes/Auth/UserManager.php`, `includes/Api/RestRoutes.php`, `templates/portal-shell.php`, `assets/js/state.js`):** Added a self-contained ISO/IEC 18004 QR Code SVG generator (zero external API leaks), single-use backup recovery codes, TOTP time-step replay protection, and a PIN-verified Disable 2FA flow tested for Google Authenticator, Microsoft Authenticator, and 1Password.

## [4.0.1] - 2026-12-07
### Fixed — Recursive Google Drive Subfolder Ingestion & .docx/.pdf Text Extraction
- **Multi-Level Google Drive Folder Traversal (`includes/Storage/DriveBackupWorker.php`):** Added breadth-first recursive folder scanning (up to 3 levels deep) inside `ingest_story_folder()` and added `application/vnd.openxmlformats-officedocument.wordprocessingml.document` + `application/pdf` text extraction so nested workshop/church folders retrieve both media and written stories completely.

## [4.0.0] - 2026-12-07
### Major Release — Dark-Mode Login Perfection, Frosted Toast/Push Notifications, Auto-Detected Returning Login, Story Sync & Full-System Audit
- **1. Dark-Mode Login Screen & EE Logo Contrast Fix (`assets/css/eemts-portal.css` & `.min.css`, `templates/portal-shell.php`):**
  - Fixed `.eemts-auth-viewport` dark-mode full-bleed background (`#0b1120`) so no white gradient bleeds behind the dark login card, added light-contrast `.eemts-field-label` (`#e2e8f0`) rules in dark mode, and adapted the inline EE World & Ichthys Fish SVG stroke/fill (`#79b8ff` on `#131c31`) for dark surfaces.
- **2. Executive Push / System Toast Notification Redesign (`assets/js/ui.js` & `.min.js`, `assets/js/state.js` & `.min.js`, `assets/css/eemts-portal.css` & `.min.css`):**
  - Replaced the boxy solid-blue toast with a frosted glassmorphic notification card (`border-radius: 16px`, semantic icon badge, single-line `Refresh Now` pill button, animated countdown bar, hover pause, deduplication by `dedupeKey`, mobile bottom-nav safe-area offset, and spring slide-up motion).
- **3. Auto-Detection of Configured Accounts on Return Visits (`assets/js/state.js` & `.min.js`):**
  - Persists non-sensitive device account setup recognition (`eemts_account_configured`) upon PIN/Biometric/2FA completion so subsequent visits to the portal URL open directly to the **4-Digit Login PIN / Fingerprint** screen (`Welcome back, {FirstName}`) with a one-tap **Switch account** link.
- **4. Story Tracker Dark-Mode Button, `VIEW STORIES` CTA & Direct Workshop/Implementation Routing (`templates/portal-shell.php`, `assets/css/eemts-portal.css`, `assets/js/governance-hub.js`):**
  - Fixed `.eemts-pill-action-btn` dark-mode contrast, updated the CTA label to **`VIEW STORIES`**, and made `EEMTS_GovernanceHub.openStoriesView()` `await loadScope()` before rendering so tapping **Workshops** or **Implementations** story cards opens the exact jurisdiction-filtered stories tab reliably.
- **5. Deep Google Drive Workshop & Implementation Text/Media Story Retrieval (`includes/Storage/DriveBackupWorker.php`, `includes/Api/RestRoutes.php`):**
  - Fixed `$type`/`$code` initialization order in `RestRoutes::handle_save_stories()`, fixed `.docx` MIME matching (`application/vnd.openxmlformats-officedocument.wordprocessingml.document`), added `.pdf` text extraction and recursive subfolder scanning, and fixed stub replacement (`Imported field story/testimony...`) so both Workshop and Implementation stories retrieve full written text alongside photos and videos.
- **6. Separated `Profile` Tab & `Settings` Tab Inside My Profile (`templates/portal-shell.php`, `assets/js/state.js`):**
  - Separated **Profile** and **Settings** into distinct, dedicated tab panels and cards inside `#eemtsProfileModal`.
- **7–10. Full Responsive, Functional, Motion & PWA/Security Hardening (`includes/Pwa/PwaHandler.php`, `assets/css/eemts-portal.css`):**
  - Hardened Service Worker API cache exclusions for auth/profile endpoints, added login step spring transitions, and refined mobile/tablet viewport ergonomics.

## [3.9.1] - 2026-12-07
### Fixed — Post-Audit Refinements
- **Biometric Option Visibility on Non-Biometric Devices (`templates/portal-shell.php`, `assets/js/state.js` & `.min.js`):** Replaced `d-flex` with `d-none` on `#eemts-onboard-biometric-row` initially so Bootstrap's `display: flex !important` never shows the Fingerprint/Face ID enrollment checkbox on devices lacking a platform authenticator.
- **Immediate Email Verification Persistence on Setup Link Click (`includes/Auth/SessionManager.php`):** Persisted `email_verified_at` in `wp_eemts_users` inside `verify_first_time_setup_token()` immediately upon clicking the Welcome Email setup link.
- **Default Landing Scope Preference Enforcement (`includes/Auth/RbacGuard.php`, `assets/js/state.js` & `.min.js`):** Hydrated `preferences` in `RbacGuard::build_context_for_email()` so selecting `"Always Open at Highest Assigned Jurisdiction"` in **Profile → Settings** takes effect automatically on sign-in.
- **Direct Stories Hub Routing from Dashboard Story Tracker (`assets/js/state.js` & `.min.js`):** Routed `btn-jump-stories` and `btn-jump-stories-arrow` directly to `EEMTS_GovernanceHub.openStoriesView('all', scopeType, scopeKey)`.

## [3.9.0] - 2026-12-07
### Major Upgrade — Welcome Email First-Time Setup Link, Profile Settings Tab, Configured-Only Login Methods & Browser/Tablet Ergonomics
- **Welcome Email First-Time Onboarding Link (`includes/Mail/EmailTemplate.php`, `includes/Auth/UserManager.php`, `includes/Auth/SessionManager.php`, `includes/Api/RestRoutes.php`, `assets/js/state.js` & `.min.js`):**
  - Replaced the first-time 6-digit email verification code flow with a single-use, 72-hour **First-Time Setup Link** (`?eemts_first_setup=...`) embedded directly inside the Welcome Email (plus a **Resend Setup Link** button in WP Admin → Roles & User Access).
  - Opening the First-Time Setup Link verifies the leader's email automatically and ushers them through **4-Digit Login PIN** creation and optional **Fingerprint / Face ID** and **Authenticator App 2FA** setup, then routes National Directors (including multi-role National Directors) to the **3-Step Nation Setup Wizard** and all other roles directly to their **Jurisdiction Dashboard**.
- **Strictly Configured-Only Login Methods (`templates/portal-shell.php`, `assets/js/state.js` & `.min.js`):**
  - Hidden unconfigured login methods from the initial sign-in screen so **Fingerprint / Face ID** only appears for accounts with an enrolled passkey on that device, **Google Workspace (`@eeworks.org`)** only appears when configured by the administrator, and **Authenticator App 2FA** only appears for accounts that have activated 2FA.
- **Two-Tab Profile & Settings Hub (`templates/portal-shell.php`, `assets/js/state.js` & `.min.js`, `includes/Auth/UserManager.php`, `includes/Api/RestRoutes.php`):**
  - Upgraded **My Profile** into a two-tab modal (**`Profile`** | **`Settings`**) featuring **4-Digit PIN Change**, **Fingerprint / Face ID Device Management & Revocation**, **Two-Factor Authenticator App (2FA)** setup, **Language & Appearance Mode**, **Default Landing Scope**, **Email Alert Preferences**, and **Offline Queue Sync**.
- **Browser / App Header Clearance & Tablet / Mobile Optimization (`templates/portal-shell.php`, `assets/css/eemts-portal.css` & `.min.css`):**
  - Updated `apple-mobile-web-app-status-bar-style` to `default` and added WordPress admin-bar and safe-area offsets so browser chrome and OS status bars never cover the EEMTS header; refined tablet (`768px–1024px`) navigation and card grids.

## [3.8.0] - 2026-12-07
### Security Hardening — Universal 4-Digit PIN Enforcement (Including @eeworks.org), Authenticator App TOTP 2FA & WebAuthn Challenge Binding
- **Universal 4-Digit Login PIN Requirement Across All Accounts (`includes/Auth/SessionManager.php`, `templates/portal-shell.php`, `assets/js/state.js` & `.min.js`):**
  - Enforced mandatory **4-digit Login PIN** verification on every login—including **Google Workspace (`@eeworks.org`) SSO**—so `@eeworks.org` accounts must first verify Google Workspace ownership and then enter (or set up on first login) their personal 4-digit Login PIN before a session token is issued.
  - Blocked weak/sequential PIN patterns (`0000`–`9999`, `1234`, `4321`, `0123`, `2580`) and enforced IP + email dual rate-limiting alongside 5-attempt 15-minute lockouts.
- **Optional Authenticator App 2FA (RFC 6238 TOTP) (`includes/Auth/UserManager.php`, `includes/Auth/SessionManager.php`, `includes/Api/RestRoutes.php`, `includes/Database/Installer.php`, `templates/portal-shell.php`, `assets/js/state.js` & `.min.js`):**
  - Added `totp_secret` and `totp_enabled` columns on `wp_eemts_users` and built native RFC 6238 HMAC-SHA1 6-digit TOTP verification (`±30s` clock-skew window) compatible with **Google Authenticator**, **Microsoft Authenticator**, and **1Password**, configurable in **My Profile** and challenged after PIN entry when enabled.
- **Cryptographic Server-Side WebAuthn Challenge & Email Binding (`includes/Auth/SessionManager.php`, `includes/Auth/UserManager.php`, `includes/Api/RestRoutes.php`, `assets/js/state.js` & `.min.js`):**
  - Added `/auth/passkey/challenge` issuing single-use 32-byte server nonces (`eemts_webauthn_ch_*`), verified `clientDataJSON.challenge`, `origin`, and `type === 'webauthn.get'`, and bound passkey assertions strictly to the entered email address.
  - Prevented pre-PIN-setup session bypass by issuing a short-lived `pin_setup` token instead of a full portal session until the user completes their 4-digit PIN setup.

## [3.7.0] - 2026-12-07
### Major Upgrade — 4-Digit Login PIN, Fingerprint/Passkey, Google Workspace (@eeworks.org) SSO, Mobile Header & Story Hub
- **Passwordless 4-Digit Login PIN, Forgot PIN, Admin PIN Reset, Fingerprint & Google Workspace (`@eeworks.org`) SSO (`includes/Auth/SessionManager.php`, `includes/Auth/UserManager.php`, `includes/Api/RestRoutes.php`, `includes/Admin/AdminMenu.php`, `templates/portal-shell.php`, `assets/js/state.js` & `.min.js`):**
  - First-time users verify their email via a one-time 6-digit code and immediately configure a **4-digit Login PIN** (`password_hash(..., PASSWORD_DEFAULT)` with 5-attempt lockout). Returning leaders sign in directly with their 4-digit PIN.
  - Added **Forgot PIN?** self-service email reset links (strictly restricted to verified email addresses) and a **Send PIN Reset Link** button in **WP Admin → EEMTS Portal → Roles & User Access**.
  - Added **Fingerprint / Face ID Passkey** authentication (`wp_eemts_user_passkeys`, WebAuthn) for touch-enabled devices and **Continue with Google Workspace (`@eeworks.org`)** OAuth 2.0 / OIDC login.
- **Mobile Single-Row Header, Clock Icon & Docked Filter Bar (`templates/portal-shell.php`, `assets/css/eemts-portal.css` & `.min.css`):**
  - Collapsed the UTC clock pill into a circular clock icon on mobile (`< 768px`), kept the logo and action icons on a single compact row with extra top safe-area breathing room, and docked the filter bar with an opaque surface so no transparent gap appears while scrolling.
- **Dedicated Jurisdiction-Scoped Workshop & Implementation Stories + Advanced Multi-Facet Filters (`templates/portal-shell.php`, `assets/js/governance-hub.js`, `assets/js/state.js`, `includes/Storage/DriveBackupWorker.php`):**
  - Clicking Workshop or Implementation story buttons routes to the jurisdiction-scoped Stories view filtered to **Workshop Stories** or **Implementation Stories**, with advanced search and multi-facet filtering (**Program**, **Story Type**, **Media Type**, **Consent**, and **Sort**).
  - Upgraded `DriveBackupWorker` to extract text from `.txt`, `.md`, `.docx`, and native Google Docs and suppress `"Imported field testimony/story from Google Drive archive..."` stub text; replaced `"testimony"` / `"testimonies"` with `"story"` / `"stories"`.
- **Motion Graphics & Global Neutral Focus Sweep (`assets/css/eemts-portal.css`, `assets/js/state.js`):**
  - Added GPU spring transitions, KPI count-up animations, staggered card entrance choreography, and removed all remaining blue focus outlines (`--bs-focus-ring-color`).
- **Removed National Team & LAT UI (`assets/js/governance-hub.js`, `templates/portal-shell.php`, `includes/Admin/AdminMenu.php`):**
  - Removed National Team and LAT selectors/tabs while preserving Tier 4 Local Church Implementation tracing.

## [3.6.0] - 2026-12-07
### UI/UX Refinement, Story Studio Media Rendering & Executive Copy Polish
- **1. Compact Header Search Icon (`templates/portal-shell.php`):** Converted `#eemts-cmd-search-btn` into a circular `38px` icon button placed directly beside the language globe icon to save top-bar space.
- **2. Removed Blue Focus Borders Across All Search Bars & Form Controls (`assets/css/eemts-portal.css` & `.min.css`, `assets/css/eemts-admin.css` & `.min.css`):** Eliminated blue focus borders/outlines (`#003595` / `var(--ee-blue)`) and double inner input borders across Command Search, Workshops/Implementations/Calendar/Stories search inputs, and form fields, replacing them with calm neutral slate borders and soft elevation shadows.
- **3. EE Story Studio & Stories Wall Media/Text Retrieval & Cards (`includes/Storage/DriveBackupWorker.php`, `includes/Api/RestRoutes.php`, `assets/js/stories.js` & `.min.js`, `assets/js/governance-hub.js` & `.min.js`):**
  - Added automatic batch Drive media & testimony retrieval in `handle_get_governance()` plus a **Sync Drive Stories** action so imported Google Drive stories display their photos/videos and clean testimony text immediately.
  - Stripped raw `HOPE FOR KIDS - STORY CONTEXT ====` metadata headers from extracted Drive text so cards display authentic story text.
  - Upgraded Story Studio and Stories Wall cards to render inline **photos and HTML5 `<video>` players**, **Story Title**, **Pull-Quote (if any)**, and **Story Text**.
- **4. Executive Copy & Terminology Updates (`templates/portal-shell.php`, `assets/js/analytics.js`, `assets/js/state.js`, `assets/js/identity-wall.js`, `assets/js/story-coach.js`):**
  - Updated `'OVERVIEW, TRAJECTORY & FIELD STORIES'` → `'OVERVIEW'`, `'Global Ministry Trajectory'` → `'Global Ministry'` (dynamic by jurisdiction), `'saints'` → `'believers'`, Strategic Plan eyebrow to `'TRAINING EVENTS PROGRESS'`, and `'Ministry Health Indicators • Factual uncapped formulas'` → `'Ministry Health Indicators'`.
  - Removed `'Excludes nations with 0 completed workshops • Click any nation to drill into its dashboard'` and `'Ranked by composite multiplication performance'`.
- **5 & 6. Unbolded & Refined Program + Jurisdiction Breadcrumb (`assets/js/state.js`, `assets/css/eemts-portal.css`):** Unbolded `'All EE Programs • Scope:'` and styled the scope trail (`Global › All Regions › All Nations`) with clean executive pills.

## [3.5.0] - 2026-12-07
### UX, Navigation & Layout Polish
- **1. Streamlined Top Header Actions (`templates/portal-shell.php`, `assets/js/state.js` & `.min.js`):** Removed redundant **Ministry Health Glossary**, **Add Books to Inventory**, and **Request Hope for Kids Restock** circular icon buttons from the top navigation bar (while preserving in-context card buttons).
- **2. Icon-Only Language Selector (`templates/portal-shell.php`, `assets/js/i18n.js` & `.min.js`, `assets/css/eemts-portal.css` & `.min.css`):** Replaced the `icon + language label` pill on both the Login Screen and Portal Top Bar with a compact circular globe icon button (`.eemts-lang-icon-btn`) featuring an accessible native language overlay `<select>` and dynamic tooltip.
- **3. Mobile Header Deduplication (`templates/portal-shell.php`):** Hidden the top-bar User Avatar Dropdown on mobile viewports (`d-none d-md-block`) so the bottom navigation **Profile** icon serves as the single mobile profile entry point.
- **4. Carousel Default for Upcoming Events (`templates/portal-shell.php`, `assets/js/state.js` & `.min.js`):** Set **Carousel** (`dashEvState.viewMode = 'carousel'`) as the default view for the Dashboard Upcoming Events card with horizontal scroll controls enabled on initial render.
- **5. Unified Governance Hub Upcoming Events (`includes/Api/RestRoutes.php`, `assets/js/governance-hub.js` & `.min.js`):** Upgraded the Nation / Region / Continent / Global Upcoming Events card to share the exact design, 12-month bar, 7-day swipeable date strip, `Today` jump button, `List` / `Carousel` switcher (defaulting to **Carousel**), and `Record Detail Drawer` inspection of the Dashboard Upcoming Events card.
- **6. Cleaner Governance Hub Layout (`assets/js/governance-hub.js` & `.min.js`):** Removed the **Deep Ministry Hierarchy (Tiers 5–7)**, **Tier 4 Local Church Book Custody Ledger**, and **National Team Summary** cards from the Nation / Region / Continent / Global tab.
- **7. Polished Command Search & Portal Search Inputs (`templates/portal-shell.php`, `assets/js/state.js` & `.min.js`, `assets/css/eemts-portal.css` & `.min.css`):** Replaced the unpadded `#eemts-cmd-search-input` focus ring in `#eemtsCommandSearchModal` with a spacious `.eemts-cmd-search-box` container (`:focus-within` halo, clear button, proper spacing before `.btn-close`) and standardized internal padding across all portal search bars (`#ws-search`, `#impl-search`, `#eemts-cal-search`, `#eemts-gov-dir-search`, `#eemts-gov-story-search`).

## [3.4.3] - 2026-12-07
### Removed
- **Removed Login/Sign-In & Email Recognition Pills (`templates/portal-shell.php`, `assets/js/state.js` & `.min.js`, `includes/Mail/EmailTemplate.php`):** Removed `#eemts-auth-recognition-pill` (`Returning Leader` / `First-Time Sign-In`) from the login/sign-in screen and removed status badges/pills from all email templates while keeping personalized greeting copy (`Welcome back...` vs. `Welcome...`).

## [3.4.2] - 2026-12-07
### Fixed — Strict First-Time vs. Returning OTP Copy, Universal Inline EE Badge & Webmail Dark-Mode Contrast
- **Strict First-Time vs. Returning `"Welcome back."` Logic (`includes/Auth/UserManager.php`, `includes/Mail/EmailTemplate.php`, `includes/Admin/AdminMenu.php`):**
  - Updated `UserManager::get_login_status()` to check strictly verified sign-ins (`wp_eemts_users.login_count` and `OTP_LOGIN` / `EXTERNAL_LOGIN` audit events) so first-time users never show `"Welcome back."`.
  - Added separate `first_lead` and `lead` fields for Template #1 (`otp`) in WP Admin Template Studio so customizing one never overrides the other.
- **Universal Inline MIME `cid:ee-brand-badge` & Clean MIME Boundaries (`assets/icons/ee-badge.png`, `includes/Mail/SmtpMailer.php`, `includes/Mail/EmailTemplate.php`):**
  - Replaced dual hidden/shown `<img>` tags with a single crisp high-contrast `ee-badge.png` (EE World & Ichthys Fish on EE Blue `#003595`) embedded via PHPMailer `addStringEmbeddedImage()` without conflicting `Content-Type` headers, ensuring the EE logo renders reliably across Gmail, Outlook, Apple Mail, and webmail clients.
- **Prevented Webmail Half-Inverted Dark-Mode Contrast Issues (`includes/Mail/EmailTemplate.php`):**
  - Removed `<meta name="color-scheme" content="light dark">` (which caused Gmail/webmail clients to darken the card background while stripping `<style>` text rules) while preserving full `@media (prefers-color-scheme: dark)` overrides for Apple Mail and iOS Mail.

## [3.4.1] - 2026-12-07
### Fixed & Refined — Inline MIME CID EE Logo Delivery, Minimalist OTP Flow & Zero-Redundancy Email Copy
- **Guaranteed EE Logo Rendering (`includes/Mail/EmailTemplate.php`, `includes/Mail/SmtpMailer.php`):**
  - Attached the official Evangelism Explosion International World & Ichthys Fish logo and emblem PNGs as inline MIME `Content-ID` (`cid:ee-emblem-light`, `cid:ee-logo-light`) attachments in `SmtpMailer` and Base64 data URIs in WP Admin previews so the EE logo always renders immediately—even on staging/firewalled servers or in mail clients that block external images.
- **Streamlined 4-Step 6-Digit OTP Email (`includes/Mail/EmailTemplate.php`):**
  - Removed the `'RETURNING LEADER'` / `'FIRST-TIME ACCESS'` pill header, removed duplicate greeting phrases, and structured the card into 4 crisp elements: **EE Logo** → **`Hello, {{first_name}}`** → **Message** (intelligently tailored for first-time vs. returning users) → **6-Digit Code** → **Footer**.
- **Eliminated Copy & Layout Redundancies Across All 10 Templates (`includes/Mail/EmailTemplate.php`):**
  - Removed repeated headings/labels in key-value tables, removed duplicate plain-text URLs beneath CTA buttons in HTML view, and consolidated the footer into a single attribution band.

## [3.4.0] - 2026-12-06
### Major Polish — Official EE Email Branding, Intelligent First-Time/Returning Recognition, Full Light/Dark Email System & Mobile OTP Ergonomics
- **Official Evangelism Explosion International (EE) Logo in All Email Templates (`assets/icons/ee-logo-light.png`, `ee-logo-dark.png`, `ee-emblem-light.png`, `ee-emblem-dark.png`, `includes/Mail/EmailTemplate.php`):**
  - Bundled high-resolution EE World & Ichthys Fish logo lockups and emblem icons and wired `EmailTemplate.php` to always render the EE Logo (or admin-uploaded custom EE logo) with automatic Light/Dark mode asset swapping—eliminating plain text `"EEMTS"`/`"EE"` fallbacks.
- **Intelligent First-Time vs. Returning User Recognition (`includes/Auth/UserManager.php`, `includes/Auth/SessionManager.php`, `includes/Mail/EmailTemplate.php`, `templates/portal-shell.php`, `assets/js/state.js`):**
  - Upgraded `UserManager::get_login_status()` and `record_login()` to evaluate `wp_eemts_users.login_count`, `last_login_at`, `wp_eemts_audit_logs`, and historical ministry records (`workshops`, `implementations`, `stories`) and auto-persist login counts even for users authorized via `wp_eemts_nations` or WordPress Admin.
  - Tailored both the **6-Digit OTP Verification Email** (`FIRST-TIME ACCESS` vs `RETURNING LEADER` badge, personalized heading/copy, and last sign-in timestamp) and the **Frontend OTP Screen** (`#eemts-auth-recognition-pill`) to recognize first-time vs. returning users automatically.
- **Complete Light & Dark Mode Email Architecture (`includes/Mail/EmailTemplate.php`, `includes/Admin/AdminMenu.php`):**
  - Added `@media (prefers-color-scheme: dark)` plus Outlook `[data-ogsc]` / `[data-ogsb]` rules and dual Light/Dark EE logo swapping across all 10 templates, plus a **First-Time / Returning User** preview toggle in WP Admin Template Studio.
- **Mobile OTP Screen Breathing Room & Clean Serene Surface (`assets/css/eemts-portal.css` & `.min.css`):**
  - Removed the background grid pattern (`26px 26px` linear-gradient lines) from `.eemts-auth-glow` and added safe-area horizontal viewport padding (`max(22px, env(safe-area-inset-*))`) and responsive `.eemts-otp-input` spacing so the OTP card never clips or hangs off mobile edges.

## [3.3.2] - 2026-12-06
### Fixed — Post-Audit Refinements
- **Clean SMTP Socket Lifecycle & Real RFC 5322 Message-ID Capture (`includes/Mail/SmtpMailer.php`):** Disabled persistent `SMTPKeepAlive` across sequential `wp_mail()` calls and explicitly closed any open SMTP socket after dispatch so Primary → Failover SMTP transitions and subsequent WordPress emails never collide on a reused socket; moved `getLastMessageID()` capture after `wp_mail()` so real RFC 5322 Message-IDs are logged in `wp_eemts_mail_logs`.
- **Complete Dark-Mode Preview Rendering in Template Studio (`includes/Admin/AdminMenu.php`):** Updated `setPreviewTheme(true)` in the WP Admin Template Studio preview switcher to style `.eemts-mail-topband`, `.eemts-mail-inset`, `.eemts-mail-footerband`, `.eemts-mail-callout`, `.eemts-mail-text`, and `.eemts-mail-val` across all 10 templates.

## [3.3.1] - 2026-12-06
### Upgraded — Enterprise High-Level SMTP Engine, OTP Copy Polish, Complete Trigger Logic & Live Template Studio
- **High-Level Enterprise SMTP & Asynchronous Queue Engine (`includes/Mail/SmtpMailer.php`, `includes/Database/Installer.php`):**
  - Added Primary + Automatic Failover Secondary SMTP server support (`SMTPKeepAlive` connection pooling, `EHLO` / `STARTTLS` pre-flight diagnostics, automatic exponential-backoff retry queue `eemts_process_mail_queue` every 5 minutes for non-OTP operational notifications while keeping 6-digit OTP sign-in codes immediate/synchronous, and rate-limited failure alerts).
  - Upgraded `wp_eemts_mail_logs` with `status` (`queued` / `sent` / `retrying` / `failed`), `attempts`, `next_retry_at`, and `message_id` tracking.
- **Concise 6-Digit OTP Verification Template (`includes/Mail/EmailTemplate.php`):**
  - Removed redundant `"Don't share this code with anyone! • Expires in 10 minutes"` and `"This is an automated message. Please do not reply."` lines below the 6 digit boxes for an ultra-clean, direct sign-in card.
- **Closed All 3 Scenario & Multi-ND Logic Gaps (`includes/Api/RestRoutes.php`):**
  - Added Stage-1 HFK ND Approval escalation email to the Continental Hope for Kids Project Manager (`action === 'ND Approve'`).
  - Enabled Milestone + Field Story emails whenever a Workshop transitions into `Completed` (both new and edited records).
  - Removed duplicate bug-report email dispatch and added multi-recipient `parse_email_list()` support for comma-separated `nd_email` addresses.
- **Live Keystroke Preview, Light/Dark Mode Toggle & Clickable Merge-Tag Pills (`includes/Admin/AdminMenu.php`):**
  - Upgraded **Email Template Studio** in WP Admin with instant client-side `{{placeholder}}` rendering as you type, a **Light / Dark Preview** switcher on the `<iframe>`, clickable merge-tag insertion chips, and Secondary Failover SMTP configuration.

## [3.3.0] - 2026-12-06
### Major Upgrade — Unified Email Architecture, 10 Automated Ministry Templates & WP Admin Template Studio
- **Redesigned 6-Digit Sign-In Verification Email (`includes/Mail/EmailTemplate.php`):**
  - Updated subject to `"Sign-in verification code - EEMTS"` with clean, concise, direct-to-the-point layout featuring 6 individual rounded digit tiles, centered app icon badge, IP address pill badge, and zero yellow warning callouts.
  - Updated Welcome Email mission copy to `"to serve together toward..."`.
- **Unified Master Frame & 10 Automated Ministry Email Templates (`EmailTemplate.php`, `RestRoutes.php`, `Installer.php`, `SystemLogger.php`):**
  - Built shared light/dark-mode adaptive master layout (`render_layout()`) with tinted top header, timestamp, inset tabular detail cards, EE Blue (`#003595`) CTA + plain-text fallback URL, and dynamic National Director / Support contact block.
  - Wired all 10 automated operational emails: **1) 6-Digit OTP Sign-In**, **2) Leader Welcome & Scope Assignment**, **3) National Setup Completed (Team Unlock)**, **4) Annual Strategic Plan Reminder**, **5) New Material Restock / Local Book Request**, **6) Restock & Guidance Decision**, **7) Record Deletion Request & Resolution**, **8) Milestone Completed / Graduated + Field Story**, **9) Weekly Operational Digest**, and **10) System Health & Bug Alert**.
- **WP Admin Template Studio, Live HTML Preview & Mail Outbox (`includes/Admin/AdminMenu.php`, `includes/Mail/SmtpMailer.php`, `includes/Database/Installer.php`):**
  - Added `wp_eemts_mail_logs` (`26` total `dbDelta()` tables) logging every outbound email with delivery status, transport, duration, and one-click retry.
  - Added interactive Template Customizer & Live HTML Preview iframe under **WP Admin → EEMTS Portal → Email & SMTP Auth** to customize subjects/copy and test-send any of the 10 templates.

## [3.2.5] - 2026-12-06
### Improved — Tactile Motion, Touch Gestures, Drawer Transitions, Stacked Modals & Reduced-Motion Accessibility
- **1. Directional 4-Tier Drawer Transitions & Scroll Reset (`assets/js/state.js`, `assets/js/governance-hub.js`, `assets/css/eemts-portal.css`):**
  - Reset `#eemtsRecordDrawerBody` scroll position to `0` on every tier change and added directional slide-fade animations (`eemtsDrawerForward` on forward drill-down, `eemtsDrawerBack` on Back `←`), plus smooth scope crossfades (`eemtsScopeFadeIn`) when drilling across Governance Hub tiers.
- **2. Touch Swipe Gestures for Drawers & Carousels (`assets/js/state.js`, `assets/js/identity-wall.js`):**
  - Added horizontal touch-swipe gestures (`> 45px` threshold with vertical-scroll protection) to `#eemtsRecordDetailDrawer` (swipe right to dismiss), `#eemts-identity-wall` (swipe left/right between EE identity slides), and `#eemts-dash-upcoming-list` (7-day calendar strip swipe).
- **3. Mobile Touch Targets, Popup Spring Polish & GPU-Only Transitions (`assets/css/eemts-portal.css` & `.min.css`):**
  - Expanded mobile touch targets (`@media (max-width: 767.98px)`) on `.eemts-airy-table .btn-sm`, `.eemts-cal-day-pill`, `.eemts-cal-month-tab`, and `.dropdown-item` to `min-height: 42px`.
  - Replaced all 14 `transition: all` declarations with explicit GPU-friendly properties and added crisp `160ms` pop-in entrance animations (`eemtsMenuPop`, `eemtsModalPop`) on `.dropdown-menu.show` and `.modal.show .modal-dialog`.
- **4. Nested Confirmation Modal Backdrop & Z-Index Elevation (`assets/js/ui.js` & `.min.js`):**
  - Updated `EEMTS_UI.confirmDialog()` to detect open parent modals (`.modal.show`) and elevate `#eemtsConfirmModal` (`z-index: 1085`) and its backdrop (`z-index: 1080`) above parent form modals, resetting cleanly upon close.
- **5. Complete `prefers-reduced-motion` Accessibility (`assets/css/eemts-portal.css` & `.min.css`):**
  - Expanded `@media (prefers-reduced-motion: reduce)` to set `transition-duration: 0.01ms !important` and `animation-duration: 0.01ms !important` across cards, KPIs, buttons, modals, and drawers.

## [3.2.4] - 2026-12-06
### Fixed — Complete Offline Idempotency, EE LAT (Local Area Team) Terminology & Grassroots RBAC Isolation
- **100% Offline Retry Idempotency (`includes/Api/RestRoutes.php`):** Added `check_idempotency_key()` and `store_idempotency_response()` to `handle_save_workshop()` and `check_idempotency_key()` to `handle_save_implementation()`, ensuring every offline-queued write endpoint (`/workshops`, `/implementations`, `/stories`, `/inventory/restock`, `/inventory/add-books`) deduplicates retries cleanly.
- **Official EE LAT (Local Area Teams) Terminology (`UserManager.php`, `Installer.php`, `JurisdictionManager.php`, `AdminMenu.php`, `portal-shell.php`, `modals.js`, `governance-hub.js`):** Standardized sub-national team naming across roles (**LAT Coordinator**), admin builders (**Add LAT (Local Area Team)**), modal selectors (**LAT (Local Area Team)** / **National / General LAT**), and Governance Hub cards while preserving full backward compatibility with existing `zone_id` / `zonal-coordinator` records.
- **Record-Level LAT & Church Write/Approval/Delete Isolation (`includes/Auth/RbacGuard.php`, `includes/Api/RestRoutes.php`):** Added `RbacGuard::can_access_subscope()` and enforced it across workshop/implementation edits, status updates, leadership approvals, and deletion workflows so LAT Coordinators and Church Coordinators can only act within their assigned LAT(s) or Local Church(es).
- **WP Admin `[LAT]` & `[Church]` Scope Selector + Importer Custody Delta Sync (`includes/Admin/AdminMenu.php`):** Exposed `[LAT]` (`lat:{id}`) and `[Church]` (`church:{id}`) options in the WP Admin **Roles & User Access** jurisdiction selector and updated CSV/Sheets deduplicated row imports to recalculate `wp_eemts_church_custody` deltas accurately.

## [3.2.3] - 2026-12-06
### Fixed — Production Real-Use Hardening (4 Field Edge Cases)
- **Server-Side Offline Retry Idempotency (`includes/Api/RestRoutes.php`):** Added `check_idempotency_key()` and `store_idempotency_response()` across all 5 offline-queueable endpoints (`/workshops`, `/implementations`, `/stories`, `/inventory/restock`, `/inventory/add-books`) so flaky 3G retries from IndexedDB never create duplicate records.
- **Grassroots Zone & Church RBAC Filtering (`includes/Auth/RbacGuard.php`, `includes/Api/RestRoutes.php`):** Resolved `allowedZoneIds`, `allowedChurchIds`, `isZoneScoped`, and `isChurchScoped` for `Zonal Coordinator` and `Church Coordinator` roles, filtering `/data` and `/deep-hierarchy` queries strictly to their assigned zone(s) or local church(es) and defaulting new records to their assigned zone/church.
- **Importer Zone, Church & Book Custody Linking (`includes/Admin/AdminMenu.php`):** Updated `post_run_data_import()` so imported Workshops and Implementations automatically resolve `zone_id` and `church_id` via `JurisdictionManager::ensure_church_for_record()` and update `wp_eemts_church_custody` on newly imported implementation stock.
- **Next-Semester Auto-Scheduling Lineage & Curriculum Advancement (`includes/Api/RestRoutes.php`):** Updated `handle_save_implementation()` so auto-scheduled next-semester records inherit `zone_id`, `church_id`, and `source_workshop_code`, advance `curriculum_level_id` to the next progression level in `wp_eemts_program_levels`, and record any issued next-semester books in `wp_eemts_church_custody`.

## [3.2.2] - 2026-12-06
### Fixed
- **Eliminated Duplicate Headline KPIs in Ministry Trajectory Card (`templates/portal-shell.php`, `assets/js/analytics.js` & `.min.js`):** Replaced the redundant `Trained` and `Reached` totals inside `#eemts-trajectory-headlines` (which duplicated the Top 4 KPI Cards immediately above) with distinct trajectory-specific momentum indicators: **Peak Activity Month** (matching the highlighted peak bar in the 12-month chart) and **Workshop Completion Rate** (`%` completed alongside graduation share).

## [3.2.1] - 2026-12-06
### Fixed
- **Workshop Material Language Selector Reset (`assets/js/modals.js` & `.min.js`):** Fixed `openWorkshopModal()` resetting `#impl-language` instead of `#ws-language` so adding a new Workshop always populates the full 75+ ministry language catalog.
- **Dynamic Zone, Source Workshop & Curriculum Level Refresh (`assets/js/modals.js` & `.min.js`):** Bound `change` listeners on `#ws-nation`, `#impl-nation`, and `#impl-program` so Sub-National Zones (`#ws-zone` / `#impl-zone`), Source Training Workshops (`#impl-source-ws`), and Curriculum Progression Levels (`#impl-curriculum-level`) update immediately whenever Nation or Program changes inside a modal.
- **Direct 360° Local Church Profile Bridge (`assets/js/governance-hub.js`, `assets/js/state.js` & `.min.js`):** Exported `EEMTS_GovernanceHub.openChurchProfile(churchId)` and wired `#drawer-open-360-church-btn` in the Record Detail Drawer to invoke it directly so any host church opens its 360° profile regardless of pagination or active scope.

## [3.2.0] - 2026-12-06
### Major UX & Analytics Upgrade — 4-Tier Interactive Card Layering & Progressive Disclosure
- **4-Tier Progressive Drill-Down Engine (`assets/js/state.js`, `assets/js/analytics.js`, `templates/portal-shell.php`):**
  - **Tier 1 → Tier 2 Diagnostic Cohort Drawers:** Made all **Top 4 KPI Cards**, all **4 Ministry Health Breakdown Cards** (*Church Activation*, *Discipleship*, *Church Retention*, *Leader Multiplier*), all **3 Secondary Charts** (*Implementation Lifecycle* slices, *Monthly Church Mobilization* bars, *Top EE Programs / Top Nations* bars), all **Annual Strategic Plan Program Tiles**, and both **Story Tracker Split-Boxes** clickable—opening contextual Slide-Over Cohort Drawers with Back (`←`) breadcrumb history.
  - **Tier 2 → Tier 3 → Tier 4 Deep Action Pathways:**
    - *Church Activation Drawer* lists Trained Churches Awaiting Class Launch with one-click **`+ Launch Class`** and **`360° Church Profile`** triggers.
    - *Discipleship & Retention Drawers* rank graduation rates, highlight overdue classes, group non-continuing classes by obstacle theme, and drill directly into **Record Detail Drawers** and **Story Reader / Story Studio**.
    - *Leader Multiplier Drawer* surfaces top multiplying churches and `2 Timothy 2:2` generational multiplication chains (`Gen 1 → Gen 2 → ...`).
    - *Strategic Plan & Story Coverage Drawers* expose scheduled pipelines, warehouse `TB`/`AB` balances, missing-story queues, and one-click **`+ Schedule Workshop`**, **`+ Add Books`**, **`+ Add Story`**, and **`Read Story`** actions.
    - *Record Detail Drawer* now includes a direct **"View 360° Church Profile →"** link connecting any event card to its host church's multi-semester history and book custody ledger.

## [3.1.0] - 2026-12-06
### Major Release — Deep Layered Architecture (Phases 1 & 2) + 2-Layer Card Stacking Patch
- **Phase 1 — Core Deep Hierarchy (`v3.0.0` Foundation — `Installer.php`, `JurisdictionManager.php`, `UserManager.php`, `RbacGuard.php`, `RestRoutes.php`, `AdminMenu.php`):**
  - Added **Sub-National Zones (`wp_eemts_zones`, Tier 5)** and **Local Church Profiles (`wp_eemts_churches`, Tier 6)** beneath `Global → Continent → Region → Nation`, plus relational foreign keys (`zone_id`, `church_id`, `source_workshop_code`, `curriculum_level_id`) across Workshops and Implementations.
  - Added zero-loss automatic migration seeding a default `National / General Zone` per nation and deduplicating historical church/location records into `wp_eemts_churches` with full historical linkage.
  - Seeded **Zonal Coordinator (`zonal-coordinator`)** and **Church Coordinator (`church-coordinator`)** grassroots roles with cascading RBAC resolution.
  - Added **360° Local Church Profiles** (`GET /church-profile/{id}`), **Sub-National Zone & Church Directory**, and the **Workshop → Implementation Conversion Pipeline** (*Trained — Awaiting Class Launch*) inside the Governance & Stock Hub.
- **Phase 2 — Multi-Level Curriculum Pathways, Local Church Book Custody & Multiplication Trees (`v3.1.0` — `ProgramRegistry.php`, `LocalMediaStore.php`, `RestRoutes.php`, `governance-hub.js`, `modals.js`):**
  - Added **`wp_eemts_program_levels`** defining ordered progression pathways across all 14 EE programs (*Hope for Kids Sem 1 → Sem 2 → Discover Club Level 2*, *Classic EE Sem 1–4 → Certified Trainer*, *XEE® Sem 1–3*, *Share Your Faith → Everyday Evangelism*) with automatic next-level advancement.
  - Added **`wp_eemts_church_custody`** 4-tier material custody tracking (`books_issued`, `books_used`, `books_remaining`) per church, program, and language so leaders see books remaining on hand at a church before issuing new stock.
  - Added **`wp_eemts_multiplication_nodes`** persisting structured `2 Timothy 2:2` generational discipleship chains (`Generation 1–6`) from saved field stories and rendering live multiplication trees in the Governance Hub and 360° Church Profile.
- **Strict 2-Layer Card Hierarchy & Unified Z-Index Ladder (`assets/css/eemts-portal.css` & `.min.css`, `assets/js/state.js`):**
  - Flattened nested `.eemts-mini-kpi` tiles, inline story gate boxes, story beat editors, and podium inner cards into clean Layer 2 borderless inset surfaces so no screen exceeds 2 card layers.
  - Unified `.eemts-dropdown-menu` at `z-index: 1070` and added dynamic `--eemts-topbar-h` height tracking so `.eemts-sticky-scope-bar` docks flush beneath the top navigation bar across all screen sizes and iOS notch heights.

## [2.9.33] - 2026-12-06
### World-Class PWA Upgrade Suite
- **Multi-Tier Service Worker Caching & Non-Disruptive Updates (`includes/Pwa/PwaHandler.php`):**
  - Added Cache-First / Stale-While-Revalidate caching for third-party CDN assets (Bootstrap 5, Google Fonts, Lucide icons) and session-scoped Stale-While-Revalidate caching for read-only `/wp-json/eemts/v1/` API feeds (`data`, `inventory`, `strategic-plan`, `governance`) so repeat and slow-3G loads render instantaneously without leaking user data across sessions.
  - Added `display_override: ["window-controls-overlay", "standalone"]`, 4 home-screen app `shortcuts` (*New Workshop*, *New Implementation*, *Ministry Calendar*, *Governance & Stock*), `notificationclick` deep-linking, and non-disruptive `SKIP_WAITING` update activation (prompting with a **Refresh Now** button instead of reloading mid-session).
- **IndexedDB v2 Read Cache & Story Draft Persistence (`assets/js/offline-queue.js`, `assets/js/state.js`):**
  - Upgraded `eemts_offline_db` to v2 with dedicated `read_cache` and `story_drafts` IndexedDB object stores (with transparent migration from `localStorage`) so large national datasets and offline story drafts work reliably in dead zones.
- **Native OS Integration, App Badging, Web Share & iOS Safe-Area Insets (`assets/js/ui.js`, `assets/js/state.js`, `assets/js/stories.js`, `templates/portal-shell.php`, `assets/css/eemts-portal.css`):**
  - Added `navigator.setAppBadge()` / `navigator.clearAppBadge()` synced with unread actionable notifications, native `navigator.share()` buttons in the Record Detail Drawer and Story Reader, `viewport-fit=cover` + `env(safe-area-inset-top)` padding for iPhone notch / Dynamic Island, `overscroll-behavior-y: none`, and `user-select: none` on UI controls.
- **Contextual Notification Opt-In, Quiet Hours & Shareable Meta Tags (`templates/portal-shell.php`, `assets/js/state.js`):**
  - Added a contextual **Enable Desktop & Mobile Alerts** prompt and **Quiet Hours (21:00–07:00)** toggle inside the Notifications panel, an instant App Shell skeleton loader, shortcut query deep-linking (`?action=new-ws` / `new-impl`), SEO/Open Graph meta tags, and dynamic `document.title` updates.

## [2.9.32] - 2026-12-06
### Fixed & Verified (Re-Audit Completion)
- **Applied Composite `dbDelta()` Indexes (`includes/Database/Installer.php`):** Added `idx_nat_prog_status (nation_id, program_id, status)` and `idx_nat_start (nation_id, start_date)` to `wp_eemts_workshops` and `wp_eemts_implementations`, `idx_prog_created (program_id, created_at)` to `wp_eemts_stories`, `idx_story_cover (story_id, is_cover)` to `wp_eemts_story_media`, and `idx_nat_prog_mat (nation_id, program_id, material_type)` to `wp_eemts_inventory` matching the exact key syntax of `Installer.php`.

## [2.9.31] - 2026-12-06
### Security, Performance & Accessibility Hardening (Post-Audit Patchset)
- **Zero-Trust XML-RPC, Security Headers & Upload Shield (`eemts-ministry-tracker.php`, `templates/portal-shell.php`, `includes/Database/Installer.php`):**
  - Disabled XML-RPC (`xmlrpc_enabled` → `false`) and stripped `pingback.ping` / `system.multicall` methods.
  - Added `Permissions-Policy: camera=(self), microphone=(self), geolocation=()`, `Strict-Transport-Security` (when served over HTTPS), and `Content-Security-Policy` (`frame-ancestors 'self'; object-src 'none'; base-uri 'self'`) headers on the EEMTS portal shell.
  - Upgraded `.htaccess` shields (`EEMTS Security Shield v3`) to block `xmlrpc.php` / sensitive file patterns and enforce `php_flag engine off` inside `wp-content/uploads/eemts-stories/` and `eemts-avatars/`.
- **Database Composite Indexes & Query Optimization (`includes/Database/Installer.php`):**
  - Added composite database indexes (`idx_nat_prog_status`, `idx_nat_start`, `idx_rec_lookup`, `idx_story_cover`) across `wp_eemts_workshops`, `wp_eemts_implementations`, `wp_eemts_stories`, `wp_eemts_story_media`, and `wp_eemts_inventory` to eliminate full-table scans on scope/program filtering and story media lookups.
- **WCAG 2.1 AA Focus Visibility, Modal Escape & Mobile Viewport Accessibility (`assets/css/eemts-portal.css` & `.min.css`, `templates/portal-shell.php`):**
  - Added `:focus-visible` keyboard focus outlines (`2px solid var(--ee-blue)`), a **Skip to Main Content** link (`#eemts-main-content`), ARIA live announcements (`aria-live="polite"`), and `44px` minimum mobile touch targets.
- **Critical Error Alerting & Database Health Check (`includes/Logging/SystemLogger.php`, `includes/Api/RestRoutes.php`):**
  - Added automatic administrator alert dispatch (rate-limited to 1 alert per 15 minutes) whenever `SystemLogger::error()` records a critical database, SMTP, or Drive failure, plus a `/health` diagnostic endpoint for uptime monitors.

## [2.9.30] - 2026-12-06
### Fixed & Improved
- **Current-Day / Current-Week Prioritized Schedule & Adaptive 3.5-Card Carousel (`assets/js/state.js`, `assets/css/eemts-portal.css` & `.min.css`):**
  - Fixed the `06 Today` pill styling so it no longer mimics an active selection until clicked, prioritized events occurring today and in the current 7-day week ahead of distant future dates, excluded stale overdue classes from crowding out current events, and included full years on cross-year date ranges.
  - Tuned `.eemts-cal-events-scroller` breakpoints so standard desktop screens display **3.5 cards** (`3` full cards + `0.5` peeking card with unclipped nation/program pills), ultra-wide screens display **4.5 cards**, laptops display **2.5 cards**, tablets display **1.5 cards**, and mobile displays **1.15 cards**.
- **Immediate Google Drive Story & Photo Display on "Read Story" (`includes/Api/RestRoutes.php`, `includes/Admin/AdminMenu.php`, `assets/js/stories.js`):**
  - Updated `RestRoutes::handle_get_story()` to automatically run `DriveBackupWorker::ingest_story_folder()` on the spot whenever a story with a Google Drive folder link has `0` local media files or placeholder caption text, so clicking **Read Story** or **Stories (1)** immediately displays the synced photo(s) and written testimony on the first click.
  - Added synchronous Drive ingestion during CSV/Google Sheets import (with a safe time budget) plus an embedded Google Drive folder gallery fallback in the Story Reader if a folder is private.

## [2.9.29] - 2026-12-06
### Fixed & Improved
- **WP Admin Stylesheet Minified Bundle (`includes/Admin/AdminMenu.php`, `assets/css/eemts-admin.min.css`):**
  - Added single-line `assets/css/eemts-admin.min.css` and updated `AdminMenu.php` to enqueue it so WP Admin EEMTS Control Panel styles load cleanly under the `.htaccess` unminified-source shield.
- **Dark Mode Top Pill Nav Capsule Fix (`assets/css/eemts-portal.css` & `.min.css`):**
  - Fixed `.eemts-pill-nav-wrap` background in Dark Mode (`#131c31`) so the white outer border ring around `#eemtsMainTabs` is completely eliminated.
- **Borderless, Calm-Typography Upcoming Events Design (`assets/js/state.js`, `assets/css/eemts-portal.css` & `.min.css`):**
  - Removed borders and top/left border accent bars from Upcoming Events cards and list rows, replaced `'Active & Upcoming (X)'` with a clean `'All'` tab, and softened event title typography (`font-weight: 500; font-size: 0.88rem;`).
- **Extension-Agnostic Google Drive Story & Media Sync (`includes/Storage/DriveBackupWorker.php`, `includes/Api/RestRoutes.php`, `assets/js/stories.js`):**
  - Fixed `Synced 0 media file(s) from Google Drive` when Drive files lack visible extensions in their title (such as `IMP-GHN-81...`) or sit inside `Story 01` subfolders by extracting all Drive child IDs, probing image/video binary bytes via `finfo` (`uc?export=download` + `lh3.googleusercontent.com/d/{id}=w1600` fallback) and Google Doc exports (`docs.google.com/document/d/{id}/export?format=txt`), and returning a clear sync status summary.

## [2.9.28] - 2026-12-06
### Fixed & Improved
- **Executive Upcoming Events Card Design (`assets/js/state.js`, `assets/css/eemts-portal.css`):**
  - Eliminated generic `WORKSHOP` / `IMPLEMENTATION` labels and wrapped multi-line status pills on Upcoming Events cards.
  - Prioritized active and upcoming events first, clamped inverted end dates, and redesigned both **List** and **Carousel** cards around concrete ministry data: crisp single-line schedule badge, Event Code pill (`HFK-ETH-25`), Host Church & Location, operational scale (`Churches · Trainees` or `Semester · Target`), Program pill, and SVG Nation badge.
- **Complete System-Wide Dark Mode Sweep (`assets/css/eemts-portal.css`, `assets/js/state.js`, `assets/js/stories.js`):**
  - Fixed Dark Mode contrast across the **EE Identity Wall** (`#eemts-identity-wall-section`), **EE Story Coaching** (`#eemts-story-coach-card` and all category/question pills), **Record Detail Drawer**, **Story Reader / Story Studio**, **Calendar Tab**, **Governance Hub**, and all modals/tables/inputs.
- **Google Drive Story Folder & File Ingestion Fix (`includes/Storage/DriveBackupWorker.php`):**
  - Added `supportsAllDrives=true&includeItemsFromAllDrives=true` to Drive API v3 queries, 1-level subfolder recursion, direct single-file Drive URL support (`/file/d/{id}`), multi-pattern public Google Drive folder HTML parsing (`drive.google.com/drive/folders/{id}` and `embeddedfolderview`), and actionable Service Account sharing guidance.
- **Single-Line Source Compaction & Unminified Source Access Shield (`templates/portal-shell.php`, `includes/Database/Installer.php`, `includes/Pwa/PwaHandler.php`):**
  - Added single-line HTML/inline-script compaction on portal output (`Ctrl+U` renders a single line with zero comments), shipped single-line `.min.js` / `.min.css` bundles, and updated `.htaccess` shields to block direct HTTP access to raw unminified `.js`, `.css`, `.php`, `.md`, and `.txt` source files.

## [2.9.27] - 2026-12-06
### Added & Improved
- **Cross-Platform SVG Nation Badges Everywhere (`assets/js/ui.js`, `analytics.js`, `state.js`, `stories.js`, `eemts-portal.css`):**
  - Added `EEMTS_UI.renderNationBadge()` rendering a styled pill with a crisp `flagcdn.com/{iso2}.svg` image (with PNG/globe fallback) so nation flags display reliably on Windows, macOS, Linux, and mobile across the Top 10 Leaderboard, Top 3 Podium, Workshops & Implementations tables, Restock Queue, Upcoming Events, Slide-Over Detail Drawer, and Story Reader.
- **Upcoming & Active Events List / Carousel Views + Month Strip (`templates/portal-shell.php`, `state.js`, `eemts-portal.css`):**
  - Added a clickable horizontal **Month Bar** (`January`–`December` + `All`) above the 7-day date strip (with **Today** anchored and highlighted) and a **`List` | `Carousel`** view switcher (`List` view renders clean horizontal schedule rows with left program accent bar, date range, location, and SVG nation badge; `Carousel` view renders the adaptive 3–4 card horizontal scroller).
- **Zero-Flash Dark Mode Theme (`templates/portal-shell.php`, `state.js`, `analytics.js`, `eemts-portal.css`):**
  - Added a Sun/Moon theme toggle button in the top navigation bar backed by `localStorage` (`eemts_theme`), a zero-flash `<head>` theme script, full dark-surface CSS token overrides, and dynamic Chart.js dark-mode palette updates.
- **Automated & On-Demand Google Drive Story Folder Ingestion (`DriveBackupWorker.php`, `AdminMenu.php`, `RestRoutes.php`, `stories.js`):**
  - Added `DriveBackupWorker::ingest_story_folder()` to automatically retrieve Google Docs/text testimonies and download images/videos from linked Google Drive story folders into `LocalMediaStore` and `wp_eemts_story_media` on import (plus a one-click **Sync From Drive** button in the Story Studio and Story Reader).

## [2.9.26] - 2026-12-06
### Fixed & Improved
- **Importer UTF-8, Multi-Line CSV & Field-Length Hardening (`includes/Admin/AdminMenu.php`):**
  - Fixed `WordPress database error: Processing the value for the following field failed: language` by transcoding non-UTF-8 CSV encodings (`Windows-1252`, `ISO-8859-1`, `UTF-16`) to clean UTF-8, parsing multi-line quoted cells safely via `php://temp` + `fgetcsv()`, normalizing accented/regional language names (e.g., `Français` → `French`, `Moore` / `Mooré` → `Moore`, `Kiswahili-Congo`), normalizing codes and Excel serial dates, and clamping all `VARCHAR` fields (`language`, `code`, `host`, `church`, `location`, `coord_name`, `coord_phone`, `coord_email`, `semester`) to their exact SQL column limits.
- **Unified All-Languages Selector Across Every Form (`Translator.php`, `RestRoutes.php`, `portal-shell.php`, `state.js`, `modals.js`, `AdminMenu.php`):**
  - Added a centralized 75+ language catalog (`Translator::get_all_ministry_languages()`) and upgraded every language input (Workshop Modal, Implementation Modal, Restock Modal, Add Books Modal, Nation Setup Wizard, and WP Admin Program Stock) to a full language dropdown.
- **Present-First Bidirectional Upcoming Events Timeline & Design (`portal-shell.php`, `state.js`, `eemts-portal.css`):**
  - Anchored the Dashboard Upcoming Events strip on **Today (Present/Current)** with automatic scroll-to-current positioning, a **`Today`** quick-return button, dedicated **`‹` / `›`** horizontal scroll buttons, backward scrolling for previous events, forward scrolling for upcoming events, and executive program-accented cards with a single Nation badge.
- **Source & System Metadata Hardening (`Installer.php`, `RestRoutes.php`, `portal-shell.php`, `eemts-ministry-tracker.php`):**
  - Added `.htaccess` direct-access protection for plugin `.php` files, `.md`/`.txt` docs, and directory listings; stripped internal version/author metadata from `window.EEMTS_CONFIG`; restricted unauthenticated `/bootstrap` responses to minimal login branding; blocked unauthenticated `/wp/v2/users` enumeration; and added `X-Content-Type-Options`, `X-Frame-Options`, and `Referrer-Policy` headers.

## [2.9.25] - 2026-12-06
### Fixed & Improved
- **Content-Aware Multi-Signal Column Mapping Engine (`includes/Admin/AdminMenu.php`):**
  - Replaced single-pass substring matching with a weighted **Header + Sample Data Type Inference** engine across both JavaScript Step 2 and PHP `server_guess_column_map_php()`.
  - Inspects up to 5 sample data rows per column (detecting ISO/DMY dates, email addresses, phone numbers, Google Drive URLs/folder paths, `Yes`/`No` flags, status keywords, event codes like `HFK-*` / `IMP-*`, known nation names, and numeric counts) to disambiguate colliding headers (such as `Start Date` vs. `Graduation Date`, `Coordinator Name` vs. `Coordinator Phone` vs. `Coordinator Email`, `Host Church` vs. `Location`, and `Target` vs. `Enrolled` vs. `Graduated`).
  - Added conflict-free one-to-one assignment so two columns never auto-map to the same target database field unless explicitly overridden by the user, plus confidence badges (`Exact Match`, `Smart Match`, `Data-Inferred`) and a live **Mapped X / Y** counter in Step 2.
  - Synchronized PHP `server_guess_column_map_php()` 1:1 with all 9 datasets (`workshops`, `implementations`, `inventory`, `restocks`, `strategic_plans`, `stories`, `users`, `team`, `profiles_geography`) and all newly added fields (`trainee_paid_books`, `materials_issued_by_national`, `coord_name`, `coord_phone`, `coord_email`, `semester`, `target`, `enrolled`, `graduated`, `continuing`, `reason_text`).

## [2.9.24] - 2026-12-06
### Fixed & Improved
- **Two-Way Nation & Jurisdiction Synchronization (`assets/js/state.js`, `assets/js/governance-hub.js`):**
  - Changing the jurisdiction inside **Governance & Stock** (`loadScope` for Nation, Region, Continent, or Global) now immediately synchronizes the main Dashboard's `Continent`, `Region`, and `Nation` filters and reloads all Dashboard KPIs, charts, strategic plans, and tables for that jurisdiction.
  - Also ensured single-region and single-nation filter dropdowns sync `state.activeRegion` and `state.activeNation` immediately on continent/region selection.
- **`fetchFn is not a function` Fix on Read Story (`assets/js/governance-hub.js`, `assets/js/stories.js`):**
  - Updated **Governance & Stock → Field Stories & Testimonies → Read Story** (`data-open-story-event`) to pass the REST fetch/media/save callbacks and read-only mode to `EEMTS_Stories.openStoryManager()`, and added built-in REST defaults inside `openStoryManager()` so calling it with `(type, code)` never throws `fetchFn is not a function`.
- **Responsive Screen-Adaptive Upcoming Events Grid (`assets/css/eemts-portal.css`):**
  - Replaced fixed-percentage event card widths with a fluid CSS Grid (`grid-auto-flow: column; grid-auto-columns: minmax(250px, 1fr);`) that automatically adapts the visible event cards per row (`4` on wide desktop, `3` on laptop, `2` on tablet, `1` on mobile) while preserving horizontal right-to-left scrolling.
- **Updated Data Importer Schema & Sample Templates (`includes/Admin/AdminMenu.php`):**
  - Aligned the Data Importer's **Workshops** and **Implementations** schemas, Step 2 target database column guide, sample CSV templates, and `HEADER_SYNONYMS` with the updated table fields (`Material Language`, `AB Implementation`, `Books Paid by Trainee`, `Current Semester`, `Coordinator Name / Phone / Email`, `Target`, `Enrolled`, `Graduated`, `ABs Issued / Used`, `Issued by National Ministry (Yes/No)`, `Continuing`, `Notes / Halt Reason`, and `Google Drive Story Folder`).

## [2.9.23] - 2026-12-06
### Fixed & Improved
- **Zero Pre-Graduation Counts & Mandatory Graduation Confirmation (`Installer.php`, `RestRoutes.php`, `AdminMenu.php`, `state.js`, `modals.js`):**
  - Enforced `grad_participants = 0` on all `Scheduled` and `Currently Ongoing` implementations across database upgrade migration, REST save/read endpoints, and CSV/Google Sheets imports (moving any legacy pre-graduation values on `Currently Ongoing` rows into `enrolled_participants`).
  - Updated the **Graduate** action button and Implementation Modal so transitioning an ongoing class to **Graduated** opens the graduation entry flow and requires explicit confirmation of the exact number of graduations entered.
- **Implementations Table `'Trainees'` Header & Drawer `Target / Enrolled / Graduations` Breakdown (`templates/portal-shell.php`, `state.js`):** Simplified the Implementations table column title to **Trainees** (showing the active stage count) while displaying the full **Target / Enrolled / Graduations** breakdown inside the Slide-Over Detail Drawer.
- **Root-Cause Fix for `"Adult"` Label Fallback on Hope for Kids (`assets/js/state.js`, `includes/Database/Installer.php`):** Fixed `getActiveProgram()` so `All Programs` (`activeProgramId === 0`) no longer falls back to `state.programs[0]` (`Classic EE` / `adult`), enabling automatic `Children` category detection across all Dashboard KPIs, charts, gauges, and tables.
- **Horizontal 3–4 Card Upcoming Events Strip & Single Nation Badge (`assets/js/state.js`, `assets/css/eemts-portal.css`):** Redesigned the Dashboard Upcoming Events list into a horizontal right-to-left scrollable strip showing 3–4 cards per row, and replaced empty circular avatar badges with a single clean nation badge (`Flag + Nation`).
- **Full Dashboard Collapsible Analytics Sections (`templates/portal-shell.php`, `assets/js/state.js`):** Added collapse/expand toggles with persisted browser state across all five Dashboard analytics sections (Ministry Trajectory & Story Tracker, Annual Strategic Plan Tracker, Ministry Health & Activation Gauge, Program & Lifecycle Charts, and Top 10 Leaderboard).

## [2.9.22] - 2026-12-06
### Fixed & Improved
- **Smart Program Category Detection (`assets/js/state.js`):** Auto-detects the active program category (`Children` for Hope for Kids / Discover Club, `Teens & Youth` for XEE® / FaithTalks / EE4G, `Adult` for adult tracks, or neutral `Participants` when viewing mixed programs) even when the top filter is set to **All Programs**, removing `"Adult"` labels from Hope for Kids charts, progress bars, KPIs, and table headers.
- **Decoupled Operational `Status` vs. Leadership `Verification` (`templates/portal-shell.php`, `assets/js/state.js`):** Separated execution status (`Scheduled`, `Completed`, `Cancelled` / `Scheduled`, `Currently Ongoing`, `Graduated`, `Halted`) from leadership verification (`Pending Review`, `Approved`, `Flagged`) into a dedicated toggleable **Verification** column and full-width drawer section so badges never clip or collide.
- **Hope for Kids–Aligned Workshop & Implementation Tables, Summary KPIs & Slide-Over Drawers (`templates/portal-shell.php`, `assets/js/state.js`):** Added live summary KPI strips above both tables and surfaced **Material Language**, **TB Used / AB Used / AB Implementation** (HFK) or **National Ministry Books Given / Books Paid by Trainee** (other programs), **Current Semester**, **Coordinator Contact (Name, Phone, Email)**, **Target vs. Graduated**, **ABs Issued / Used** or **Issued by National Ministry (`Yes/No`)**, and **Halt / No-Continue Reason**.
- **Program-Specific Material Capture & Stock Tracking (`includes/Api/RestRoutes.php`, `assets/js/modals.js`, `templates/portal-shell.php`, `includes/Admin/AdminMenu.php`):** Restricted `AB Implementation` and `ABs Issued / ABs Used` to Hope for Kids (`HFK`), captured **Books Paid by Trainee** on non-HFK workshops without reducing national warehouse stock, and captured **Materials Issued by National Ministry (`Yes/No` + Quantity)** on non-HFK implementations so national ministries track all material given, current stock, and `< 15%` restock alerts across every program.

## [2.9.21] - 2026-12-05
### Fixed
- **Refresh & Hard-Refresh Session Persistence (`assets/js/state.js`, `includes/Auth/SessionManager.php`):**
  - Removed the stray `if (!q || ...)` Command Search snippet inside `applySavedScopeToFilters()` that threw `ReferenceError: q is not defined` on page reload and left the login screen visible within the active 30–45-minute session window.
  - Moved `setStoredSessionToken(res.sessionToken)` into `verifyBtn.onclick` (`/auth/otp/verify`) so `X-EEMTS-Session` persists across refreshes and hard-refreshes even when reverse proxies/CDNs strip cookies on `/wp-json/`.
  - Added `HTTP_X_FORWARDED_PROTO === 'https'` detection in `SessionManager::set_auth_cookie()`.
- **Importer Database Validation & Cache Sync (`includes/Admin/AdminMenu.php`, `assets/js/state.js`):**
  - Added UTF-8 BOM stripping in `parse_csv_rows_php()`, `VARCHAR(60)` length clamping on `code`, empty formula-row skipping (when `code`, `host`/`church`, `location`, and `start_date` are all blank), and strict `$wpdb->insert()`/`$wpdb->update()` error checking surfacing `$wpdb->last_error` if any row fails SQL validation.
  - Cleared stale `eemts_read_cache_*` entries on online portal initialization so newly imported Workshops and Implementations appear immediately across Dashboard, Workshops, and Implementations tabs.

## [2.9.20] - 2026-12-05
### Improved
- **Transparent EEMTS Database Column Mapping UI (`includes/Admin/AdminMenu.php`):**
  - Added a live **Target EEMTS Database Columns** schema bar at the top of Step 2 displaying the target database table (`wp_eemts_workshops`, `wp_eemts_implementations`, `wp_eemts_inventory`, etc.) and every EEMTS database column title (`Human Title [db_column]`) with live green checkmarks as columns are matched.
  - Upgraded every Step 2 mapping card to display the spreadsheet column letter (`Col A`, `Col B`, ...), full unwrapped spreadsheet header title, a live **Sample Value** from the first data row, and explicit `Field Title [eemts_table.db_column]` labels inside every dropdown option, with instant live badge/schema updates when manually remapping columns.

## [2.9.19] - 2026-12-05
### Fixed
- **Google Sheets `headers=1` & `gid` Extraction (`includes/Api/RestRoutes.php`):** Added `&headers=1` to the `gviz/tq?tqx=out:csv` Google Sheets fetch URL so Google Visualization no longer concatenates Rows 1–5 banner/KPI text into Row 5 column headers (`Start Date`, `End Date`, `# Churches`, `# Participants`), and added automatic `#gid=` extraction when a direct tab URL is pasted without typing a tab name.
- **Suffix-Priority & Multi-Variant Header Auto-Detection (`includes/Admin/AdminMenu.php`):** Upgraded `guessMappingKey()`, `detectTableHeaderAndData()`, and `server_guess_column_map_php()` to prioritize exact and suffix (`endsWith`) header matches plus explicit variants (`End Dates`, `Churches (# Churches)`, `Trainees (# Participants)`, `# Churches`, `# Participants (Trainees)`), ensuring 100% auto-detection on both **Workshops** and **Implementations** even if banner text precedes the header label.

## [2.9.18] - 2026-12-05
### Fixed
- **Unified Workshop & Implementation Column Mapping (`includes/Admin/AdminMenu.php`):** Added full cross-dataset mapping support for `Start Date`, `End Date` (mapping to `grad_date` on Implementations when `Graduation Date` is absent), `# Churches` / `No. of Churches`, `# Participants (Trainees)` / `Trainees` (mapping to `enrolled_participants` / `target_participants` on Implementations), and `Stories` / `Stories?` Google Drive folder links on both Workshops and Implementations.
- **Google Drive Story Folder Display in Story Studio (`assets/js/stories.js`):** Added a prominent **Open Google Drive Story Folder** link/button in both the Read-Only Story Reader and Interactive EE Story Studio whenever an imported or saved story has a `drive_folder_url`, so Google Drive story folders linked from Workshop/Implementation spreadsheets open directly in one click.
- **Frontend `+ New Record` Dropdown Layering (`assets/css/eemts-portal.css`):** Raised `.eemts-greeting-bar` (`position: relative; z-index: 40;`) and `.eemts-greeting-bar .dropdown-menu` (`z-index: 1060;`) above `.eemts-stagger-2` so the `+ New Record` dropdown renders cleanly in front of the **Upcoming Events** card.

## [2.9.17] - 2026-12-05
### Fixed
- **Persistent Session Survival Across Refresh & Hard-Refresh (`SessionManager.php`, `RestRoutes.php`, `state.js`, `governance-hub.js`):**
  - Added `nocache_headers()` and explicit `Cache-Control: no-store, no-cache, must-revalidate, max-age=0, private` headers on `GET /eemts/v1/bootstrap` (paired with `cache: 'no-store'` in `state.js` and `governance-hub.js`) so browsers and reverse proxies/CDNs never serve a cached `authenticated: false` response after sign-in.
  - Added a durable, autoload-disabled DB session store (`eemts_active_sessions` option) alongside the WordPress transient so object-cache flushes never evict an active session before its 30-minute inactivity timeout.
  - Fixed `SessionManager::set_auth_cookie()` to always bind to `path = '/'` (preventing `COOKIEPATH` subdirectory mismatches) and added `X-EEMTS-Session` header fallback (`eemts_session_token` in `localStorage`, cleared on sign-out or expiry) so reverse proxies or CDNs that strip cookies on `/wp-json/` still preserve active sessions across normal refresh (`F5`) and hard-refresh (`Ctrl+Shift+R`).

## [2.9.16] - 2026-12-05
### Fixed & Improved
- **`INIT` vs. `CURR` Language Recognition & Stock Cleanup (`includes/Admin/AdminMenu.php`):**
  - Updated `normalize_import_language_php()` and `post_cleanup_zero_inventory()` so `CURR <Language>` (e.g. `Curr English`) is recognized as `Current` stock for `<Language>` (e.g. `English (US)`) and purged from `wp_eemts_inventory`, while `INIT <Language>` (e.g. `init English`) is normalized to `<Language>` (`English (US)`) as `Initial` stock.
  - Updated Step 2 Column Mapper pills to clearly label `INIT <Language> TB/AB` as **Init Stock (Auto)** and `CURR <Language> TB/AB` as **Curr Stock (Calc — Ignored)**.
- **Complete Exclusion of Zero-Stock Nations (`includes/Admin/AdminMenu.php`):**
  - Updated both the Data Importer and the **Clean Up Zero Stock & CURR Rows** tool on **WP Admin → Program Stock** to never insert `0`-quantity stock rows and to remove nations with zero stock (`init_qty <= 0`) entirely from `wp_eemts_inventory` so nations add their opening stock during setup or via Admin manual allocation.

## [2.9.15] - 2026-12-05
### Fixed & Improved
- **Applicable-Language Stock Filtering (`includes/Admin/AdminMenu.php`):**
  - Updated both wide-matrix (`Inventory_Master`) and normalized single-row stock imports to evaluate `(nation, program, language)` pairs together across `TB` and `AB`.
  - Languages with `0` on **both** `TB` and `AB` are automatically skipped so nations are never cluttered with non-applicable languages (e.g., Chichewa or Kirundi in Uganda), **except** when a nation currently has no books (`SUM(init_qty) = 0`) in the database—in which case a single baseline `0`-stock entry is recorded.
  - Added automatic cleanup of legacy `0`-only language rows on import (plus a one-click **Clean Up 0-Only Languages** button on **WP Admin → Program Stock**) to remove any non-applicable `0`-stock rows imported earlier.

## [2.9.14] - 2026-12-05
### Fixed & Improved
- **Smart Header-Row Detection for Hope for Kids & Multi-Banner Sheets (`includes/Admin/AdminMenu.php`):** Added automatic header-row scanning across the first 15 rows (both in the browser mapper/preview and server-side PHP importer) so Hope for Kids `Workshop` and `Implementation` sheets—whose headers sit on Row 5 below 4 title/KPI banner rows and above a blank Row 6—detect and auto-map every column cleanly without manual row trimming.
- **Exact Hope for Kids `Workshop` & `Implementation` Mapping (`includes/Admin/AdminMenu.php`):** Added exact mappings for `Event Code`, `Nation (Auto)`, `Start Date`, `End Date`, `Host Church`, `Location`, `# Churches`, `# Participants`, `Material Language`, `Status` (`Confirmed`/`Pending` -> `Scheduled`, `Completed`, `Cancelled`), `TB Used`, `AB Used`, `AB Impl.`, `Stories?` (supporting partial `/folders/...` Drive links and ignoring `TRUE`/`FALSE` checkboxes), and `Notes`, while excluding calculated `TB Total`, `AB Total`, `Month`, `Quarter`, and `Year` columns.
- **Universal Stock Matrix & Single-Column Import Fix (`includes/Admin/AdminMenu.php`):** Expanded `parse_matrix_stock_header_php()` and `isWideInventoryMatrixHeader()` to handle `INIT [Lang] TB/AB`, `Init TB/AB`, `TB/AB ([Lang])`, and fallback `TOTAL INIT TB/AB` when per-language columns are absent, plus server-side auto-map fallback so imported stock immediately appears in both **WP Admin → Program Stock** and the frontend portal.

## [2.9.13] - 2026-12-05
### Fixed & Added
- **Universal 9-Dataset Global & Hope for Kids Data Importer (`includes/Admin/AdminMenu.php`):**
  - Fixed `wp_eemts_inventory` SQL schema bug (removed non-existent `updated_at` column), added automatic `TB` / `AB` material-type normalization, and added `Replace` vs. `Add to Existing` initial stock modes.
  - Added automatic wide-matrix unpivoting for Hope for Kids `Inventory_Master` sheets (`INIT English TB`, `INIT English AB`, `INIT French TB`, `INIT French AB`, etc., while safely skipping calculated `TOTAL INIT` and `TOTAL CURR` columns) as well as multi-program Annual Strategic Plan matrices.
  - Expanded the 4-step guided importer to support all 9 EEMTS datasets with downloadable CSV templates, row-level validation pills, multi-key duplicate prevention, and MySQL transactions: **Workshops**, **Implementations**, **Program Material Stock**, **Restock & Book Requests**, **Annual Strategic Plans**, **Field Stories & Google Drive Media**, **Portal Users & Leadership Roster**, **National Board & Staff Directory**, and **National Profiles & 4-Tier Geography**.
- **Plain-Permalink REST Auth & Immediate Service Worker Upgrade (`includes/Api/RestRoutes.php`, `includes/Pwa/PwaHandler.php`):** Added `rawurldecode()` matching on `REQUEST_URI` for `?rest_route=` sites and immediate `self.skipWaiting()` activation so stale Service Workers upgrade automatically to `v2.9.13`.

## [2.9.12] - 2026-12-05
### Added & Improved
- **Design & Interface Refinements (`portal-shell.php`, `state.js`, `eemts-portal.css`):** Consolidated Hero creation buttons into a single `+ New Record` dropdown, added a persistent floating Sticky Scope & Period Bar on scroll, and added collapsible section toggles for Secondary Charts and the Top 10 Performers Leaderboard.
- **User Experience (UX) Upgrades (`portal-shell.php`, `state.js`, `eemts-portal.css`):** Added a slide-over Record Detail & Approval Drawer when clicking Workshop or Implementation rows and one-click `Clear Search & Filters` actions inside empty table states.
- **System Logic & Scalability (`RestRoutes.php`, `Installer.php`, `eemts-ministry-tracker.php`, `state.js`):** Added SQL-computed monthly rollups and pagination metadata to `GET /eemts/v1/data`, batched telemetry via `navigator.sendBeacon` to `POST /eemts/v1/telemetry/batch`, and scheduled the daily `eemts_daily_maintenance` WP-Cron task.

## [2.9.11] - 2026-12-05
### Fixed
- **Eliminated HTTP 403 Caution Logs (`RestRoutes.php`, `state.js`):** Adjusted `allow_otp_session_rest_auth` hook priority to `120` (after WordPress core's priority-100 cookie check) and added automatic nonce refresh/retry in `apiFetch()`, eliminating `POST /eemts/v1/telemetry/track` (`rest_cookie_invalid_nonce`) 403 logs; aligned `loadAdminConsole()` permission guard with `canAdmin` so non-admin Global Leaders do not fire `GET /eemts/v1/admin/audit-logs` (`rest_forbidden`).

### Added & Hardened
- **Upgraded 4-Step Admin Data Importer (`AdminMenu.php`, `RestRoutes.php`, `DriveBackupWorker.php`, `eemts-admin.css`):** Added guided 4-step wizard UI, downloadable CSV templates, server-side Google Sheets CSV fetcher (with Google OAuth2 service account support), multi-format date parser, multi-key duplicate prevention (by `code` and natural keys), row-level validation badges (`New`, `Update / Deduplicate`, `Error`), transactional batch execution, and Google Drive thumbnail / local media import.
- **Full Local App-Shell PWA Offline Bundle & Background Sync (`PwaHandler.php`, `offline-queue.js`, `state.js`):** Precached all 11 portal JS modules, stylesheet, and icons in the Service Worker for cold-boot offline readiness, added `idempotencyKey` UUIDs and Background Sync (`eemts-sync-queue`), added non-disruptive `SKIP_WAITING` update prompts, and removed heuristic `localStorage` install flags.
- **Security Hardening (`RestRoutes.php`):** Sanitized HTTP 500 error responses in `safe_dispatch()` with correlation reference IDs (`ERR-XXXX`) so internal SQL/file details are logged server-side without leaking to clients.

## [2.9.10] - 2026-12-05
### Fixed & Added
- **Dashboard-Only Greeting Header (`portal-shell.php`, `state.js`):** Restricted `#eemts-greeting-title` to display strictly on the Dashboard tab (`tab-btn-analytics`) and hide automatically on Workshops, Implementations, Calendar, Geographic Ministry, and Admin tabs.
- **Governance REST Nonce & OTP Session Auth (`RestRoutes.php`, `governance-hub.js`):** Added `rest_authentication_errors` OTP session cookie support for `/eemts/v1/*` routes and automatic nonce refresh/retry in `GovernanceHub` so Nation, Region, Continent, and Global pages load reliably without `"Sorry, you are not allowed to do that."`
- **Real Globe Icon for Region / Continent / Global (`governance-hub.js`, `eemts-portal.css`):** Replaced stacked country flags in the Region, Continent, and Global hero badges with a dedicated EEI Globe emblem while keeping real country flags on Nation views.
- **Intelligent Jurisdiction-Aware Table Columns (`portal-shell.php`, `state.js`, `eemts-portal.css`):** Structured Workshops (`Code`, `Program`, `Nation` on multi-nation views, `Dates`, `Host`, `Location`, `Churches`, `Trainees`, `Status`, `Stories`, `Actions`) and Implementations (`Code`, `Program`, `Nation` on multi-nation views, `Dates`, `Host`, `Location`, `Trainees`, `Status`, `Stories`, `Actions`) so `Nation` appears automatically on Region, Continent, and Global scopes and hides on single-Nation scope.
- **Advanced Admin Data Importer (`AdminMenu.php`, `eemts-admin.css`):** Added a `Data Importer` tab in WP Admin supporting Google Sheets URLs / CSV / TSV / pasted rows, legacy Hope for Kids column auto-mapping, interactive column mapping & dry-run preview before import, duplicate-safe upsert, and Google Drive story/media import into `wp_eemts_stories` & `wp_eemts_story_media`.

## [2.9.9] - 2026-12-05
### Fixed & Improved
- **Uniform Editorial Ministry Identity Card (`portal-shell.php`, `identity-wall.js`, `eemts-portal.css`):** Removed unrequested Copy button, progress bar track, and SVG background contours; replaced variable per-slide layouts with a single, clean 3-zone editorial layout featuring `1px` EEI hairlines, a uniform uppercase EEI Blue kicker slot (`VISION`, `MISSION`, `CORE VALUE · <TITLE>`, `OUR BELIEFS`), an opening quotation mark, and consistent Open Sans typography across all 21 statements.
- **Dashboard Cards Live Wiring & Zero-Data Feedback (`state.js`, `analytics.js`, `eemts-portal.css`):** Wired `renderDashboardUpcomingEvents()` and `CalendarHub.refresh()` directly into `renderCurrentViews()` so the Dashboard Upcoming Events strip updates immediately on load and filter changes, and added clean empty-state labels for zero-data charts and unconfigured Strategic Plan cards.
- **WP Admin Real EE Logo Menu Icon (`includes/Admin/AdminMenu.php`):** Connected WP Admin's top-level `EEMTS Portal` sidebar menu icon to the uploaded/linked logo in **Branding & Logos** (`eemts_brand_app_icon` / `eemts_brand_favicon` / `eemts_brand_logo_color`) with crisp `20x20` admin menu styling.
- **Cross-Tab Filter & Search Precision (`portal-shell.php`, `state.js`, `calendar-hub.js`, `governance-hub.js`):** Added a one-click **Reset Filters** button and mobile active-filter badge on the global filter bar, aligned Workshop status options, added the `Dates` column toggle to Implementations, removed the duplicate search trigger on Calendar while syncing top-bar Year/Date filters to Calendar navigation, and added instant search inputs for the Jurisdiction Directory and Stories Wall.

## [2.9.8] - 2026-12-05
### Added & Updated
- **Complete 7-Continent & 5-Region Africa Nations Database (`WorldNations.php`, `Installer.php`, `JurisdictionManager.php`):** Seeded and aligned all 154 nations across Oceania (9), North America (7), Latin America (23), Europe (39), Eurasia (14), Asia (38), and Africa's 5 operational regions (`East Africa`, `Great Lakes`, `West Africa English`, `West Africa French`, and `Southern Africa`), with seamless legacy name migration (`United States of America`, `Czech Republic`, `Bosnia-Herzegovina`, `Macedonia`, `Timor Leste`, `Congo Brazzaville`, `Cote d'Ivoire`).
- **Adaptive Editorial Ministry Identity Card (`identity-wall.js`, `portal-shell.php`, `eemts-portal.css`):** Upgraded the Ministry Identity card so statements take prominent, balanced visual space with 4-tier intelligent typography scaling (`is-display`, `is-prominent`, `is-balanced`, `is-editorial` sentence split), subtle EEI geometric contour lines, pillar progress indicator, and one-click statement copy.
- **Upcoming Events & Calendar Benchmark Refinement (`portal-shell.php`, `state.js`, `calendar-hub.js`, `eemts-portal.css`):** Added quick-jump `Open Calendar` action on the Dashboard Upcoming Events card, `+N` overflow circle badges on the overlapping flag/leader avatar stack, and an inline quick-search focus trigger in the Calendar header bar.

## [2.9.7] - 2026-12-05
### Fixed
- **PHP String Escape Fix (`includes/I18n/Translator.php`):** Escaped the apostrophe in `'Aujourd\'hui'` inside the `fr-AF` and `fr` dictionary arrays (`'Today' => 'Aujourd\'hui'`) that caused a PHP `ParseError` (`unexpected identifier "hui", expecting "]"`) during `/bootstrap`.

## [2.9.6] - 2026-12-04
### Fixed
- **Critical PHP ParseError Fix (`includes/Api/RestRoutes.php`):** Removed accidental backslash escapes (`\$req`) in the `safe_dispatch()` REST route callbacks that caused a site-wide PHP `ParseError` on activation/upgrade, while preserving `did_action( 'init' )` deferral and exception-safe JSON error responses.

## [2.9.5] - 2026-12-04
### Fixed
- **Resolved HTTP 500 on Plugin Upgrade / Portal Load (`eemts-ministry-tracker.php`, `Installer.php`):** Deferred `Installer::ensure_portal_page()` (`get_pages()` / `wp_insert_post()`) until WordPress `init` instead of running on early `plugins_loaded` before `$wp_rewrite` and post types are initialized.
- **Exception-Safe REST API Dispatcher (`RestRoutes.php`):** Wrapped all 45 `/eemts/v1/*` REST callbacks in `RestRoutes::safe_dispatch()` so any runtime error is captured in System Logs and returned as structured JSON rather than an unformatted HTTP 500 page.

## [2.9.4] - 2026-12-04
### Fixed & Improved
- **Dashboard Upcoming Events Placement Isolation (`state.js`):** Scoped `#eemts-dashboard-upcoming-events-section` strictly to the Dashboard tab (`tab-btn-analytics`) so it hides automatically when switching to Workshops, Implementations, Calendar, Geographic Ministry, or Admin tabs.
- **Direct Pin Event & Active-Scope Sync on Calendar Tab (`governance-hub.js`, `calendar-hub.js`, `state.js`):** Added `EEMTS_GovernanceHub.ensureLoaded()`, `canEditCurrentScope()`, and `openPinModal()` so pinning a Special / Ministry Event directly from the Calendar tab works immediately even if the Geographic Ministry tab has not been opened yet, stays synchronized with top-bar jurisdiction changes, and hides the Pin action for read-only users.
- **Multi-Day Event Spanning & Status Filter (`calendar-hub.js`, `eemts-portal.css`):** Expanded multi-day workshops and pinned events across all calendar dates from `startDate` through `endDate` (capped at 14 days for crisp grid legibility), added a `Schedule` status filter (`All` / `Upcoming` / `Completed`), and added one-click `+ Schedule Workshop on <Date>` and `+ Schedule Implementation on <Date>` buttons inside the empty-day modal for authorized editors.
- **Command Search (`Ctrl/Cmd + K`) Calendar & Pinned Events Integration (`state.js`):** Added instant jump to the Calendar page and searchable Pinned Special Events inside `Ctrl/Cmd + K` Command Search.

## [2.9.3] - 2026-12-04
### Added
- **Dedicated Calendar Page / Tab (`portal-shell.php`, `assets/js/calendar-hub.js`, `assets/css/eemts-portal.css`):** Added `Calendar` to the main navigation bar and mobile bottom navigation across all jurisdictions (`Global`, `Continent`, `Region`, `Nation`) with `All Events`, `Workshops`, `Implementations`, and `Pinned Events` filter tabs, instant search, Month/Day badge header, `< Today >` navigation, `Month view` / `Week view` / `Agenda list` switcher, 7-column Mon–Sun calendar grid with color-coded event pills and `+N more` overflow triggers, role-gated `+ Add event` actions, and an interactive event/day inspector modal—while keeping the Admin Console strictly restricted to administrators.
- **Refined Upcoming Events Card (`portal-shell.php`, `state.js`, `governance-hub.js`, `eemts-portal.css`):** Aligned the Upcoming Events card on both the Dashboard and Geographic Ministry pages with the agreed calendar-strip card benchmark, featuring the month selector, 7-day horizontal date strip with EEI Blue active date pill, `...` quick-action menu trigger, white program pill, and overlapping circular flag/leader badges with `+N` overflow pills.

## [2.9.2] - 2026-12-04
### Fixed
- **Frontend Boot & Identity Verification Fix (`assets/js/state.js`):** Marked `initPwa()` as `async function initPwa()` so `await detectInstalledOnThisDevice()` executes cleanly without a JS `SyntaxError` blocking `DOMContentLoaded` on the `'Verifying Identity...'` screen, and hardened `apiFetch()` against non-JSON proxy/server responses.

### Added
- **World-Class Admin System Analytics Charts & CSV Export (`AdminMenu.php`, `eemts-admin.css`, `RestRoutes.php`):** Enqueued Chart.js in WP Admin and built 4 interactive EEI-styled visualizations (Portal Activity & Session Trajectory dual-series bar chart, Device Access Doughnut ring chart, Geo-Location Country horizontal bar chart, and Top Portal Views & Features bar chart), one-click Analytics CSV export, and baseline `/bootstrap` session telemetry.

## [2.9.1] - 2026-12-04
### Added
- **Admin System Analytics (Geo-Location & Device Access) (`Installer.php`, `SystemLogger.php`, `RestRoutes.php`, `AdminMenu.php`, `state.js`):** Added a self-hosted, privacy-safe System Analytics dashboard inside WP Admin tracking active leaders, sessions, tab/feature traffic, privacy-respecting geo-location breakdown (country, region/continent, city, timezone hub), device type (Mobile, Tablet, Desktop), OS, browser, Installed PWA vs. Browser access, and network connectivity.
- **Dashboard Upcoming Events Hero Card (`portal-shell.php`, `state.js`):** Placed the interactive calendar-strip Upcoming Events card at the top of the workspace above the filter bar.
- **Full-Width Annual Strategic Plan Tracker & Paired Identity Wall (`portal-shell.php`, `eemts-portal.css`):** Expanded Annual Strategic Plan Tracker to 100% width directly above the paired Ministry Identity Wall and Church Activation gauge row, and removed the white box behind Identity Wall statements.
- **Intelligent PWA Install Detection (`PwaHandler.php`, `state.js`):** Added `related_applications` to the web manifest and multi-signal install detection (`display-mode: standalone`, `navigator.getInstalledRelatedApps()`, and `appinstalled` / `beforeinstallprompt` state tracking) so `Install App` automatically hides when installed on the current device and reappears if uninstalled.
- **Report a Bug Workflow in My Profile (`portal-shell.php`, `state.js`, `RestRoutes.php`):** Added a working `Report a Bug` button inside My Profile with an executive bug-report modal, automatic environment diagnostics, `POST /eemts/v1/support/bug-report`, System/Audit logging, and SMTP email notification.

### Fixed
- **Gemini 3.5 Flash-Lite & Interactions API Migration (`Translator.php`, `AdminMenu.php`):** Auto-migrated shut-down `gemini-2.5-flash-lite` settings to `gemini-3.5-flash-lite` and routed translation calls through Google AI Studio's Interactions API (`v1beta/interactions`) with automatic `generateContent` fallback.
- **Admin Program Form Streamlining (`AdminMenu.php`):** Removed the redundant `Custom Story Guiding Questions (one per line)` field superseded by EE Story Studio.

## [3.0.0] - 2026-12-04
### Added
- **URL Deep-Linking & Browser Back/Forward (`state.js`, `governance-hub.js`):** Synchronized active workspace tab, geographic scope (`Nation`, `Region`, `Continent`, `Global`), and program filter with URL query parameters via `history.pushState` and `popstate`.
- **Command Search (`Ctrl/Cmd + K`) (`portal-shell.php`, `state.js`):** Added instant global search across Nations, Regions, Continents, Workshops, Implementations, and Training Programs with keyboard arrow and Enter navigation.
- **One-Click Inline Record Status Transitions (`RestRoutes.php`, `state.js`):** Added inline `Complete` (`Scheduled -> Completed`) and `Graduate` (`Currently Ongoing -> Graduated`) quick actions on Workshop and Implementation rows while preserving mandatory story checks.
- **Manual-First Entry Safety, Low-Stock Triage & Dirty-Form Guard (`modals.js`, `state.js`, `governance-hub.js`):** Kept all Workshop and Implementation dates/quantities strictly manual to prevent accidental entries, added real-time read-only stock cap warnings on Implementation materials, linked Low-Stock rows directly to pre-filled Add Books / HFK Restock modals, added `Ctrl/Cmd + Enter` submit shortcuts, and guarded dirty forms against accidental dismissal.
- **100% Monochrome Lucide Icons & Accessibility Polish (`portal-shell.php`, `ui.js`, `state.js`, `eemts-portal.css`):** Removed Font Awesome CDN completely in favor of 100% Lucide line icons, added `:focus-visible` keyboard focus rings, expanded mobile touch targets to 42px–44px, added shimmer loading skeletons, universal `tabular-nums`, `No Target Set` pills, and RTL chevron mirroring.

## [2.9.0] - 2026-12-04
### Added
- **Interactive Calendar-Strip Upcoming Events Card:** Upgraded Upcoming Events with a calendar header, month filter dropdown, interactive 7-day horizontal date strip (`<` / `>`, active EEI Blue date pill, scheduled-event indicators), and soft EEI Light Blue event cards with white program pills and overlapping real nation flags.
- **Strictly ND-Offered Training Programs Logo Showcase:** Filtered the Training Programs card strictly to the programs selected by the National Director (`offered_program_ids`), rendered with generous breathing room and prominent 54px program logos.
- **Unified Light-First Executive Modal System:** Redesigned all 14 portal popups (Add/Edit Workshop, Add/Edit Implementation, Ministry Health Glossary, Story Studio, Playbook, Restock, Add Books, Manage Programs, HFK Guidance, Profile, Strategic Plan, Install Guide, Policies, and Confirmation dialogs) to align with EEMTS's clean light-first executive design language.

### Changed
- **Decluttered Card Surfaces:** Removed redundant instructional card explainers across Dashboard, Workshops, Implementations, National Stock, and Geographic Ministry cards so live data and actions stand out cleanly.

## [2.8.0] - 2026-12-04
### Added
- **Executive Geographic Ministry Pages (Nation, Region, Continent, Global):** Aligned card architecture with the light-first EEMTS executive dashboard system (4 top mini-KPI cards, 20px rounded cards, `↗` quick-action buttons, tabular numerals, and pure Open Sans typography).
- **Real ISO-3166 Flag System:** Replaced synthetic flag artwork with official ISO-3166 flags mapped directly from `WorldNations::all()` (`DRC-East` and `DRC-West` mapped to `CD`) with high-DPI PNG and real Unicode flag fallbacks.
- **Horizontal Training Programs Logo Card:** Placed directly below Upcoming Events with pure training program logos (uploaded official logos or EEI Style Guide program emblems); clicking any logo filters KPIs, Upcoming Events, Annual Targets, National Stock, and Stories Wall to that program only.
- **National Director Profile Button & Modal:** Added a clickable `National Director: <Name>` button (with live profile photo thumbnail) beside `Edit Status & Registration` on the National Ministry card to inspect the National Director's profile and uploaded photo.
- **Live Clickable National Stock Card:** Combined clickable program book balance rows (`Initial Stock` / `Current Stock` / Utilization %) with local book intake, Hope for Kids restock requests, role-gated `Hope for Kids Restock` approvals, and a clickable restock ledger.
- **Live Annual Targets Card:** Populated individual program target progress bars across all active/offered programs with live completion percentages and `Set / Update Plan` integration.

### Changed
- **National Team Cards & Roster:** Refined `National Team` with `Add Board` and `Add Staff` buttons, uncluttered `National Board` and `National Staff` summary cards, and an interactive table with `Current`, `Left`, and `All` status filters.
- **Five Official Multiplying Status Levels:** Standardized options to `Associate Nation`, `Guardian Nation`, `Emerging Nation`, `Growing Nation`, and `Multiplying Nation`.
- **Streamlined Header & Portal Chrome:** Removed `EE. It works!` and redundant headings from the Ministry Identity Wall, softened statement card contrast, made the greeting breadcrumb compact and transparent, upgraded the active main nav pill to a slick light-blue state, and refined the executive footer.

## [2.7.0] - 2026-12-03
### Added — Three-Tier Live Governance Pages (Nation, Region, Continent), Offline SVG Flags, Upcoming Event Carousels & Strict RBAC Isolation
- **New Schema & Auto-Migration (`includes/Database/Installer.php`, `uninstall.php`, `eemts-ministry-tracker.php`):** Added `wp_eemts_scope_profiles` and `wp_eemts_scope_team` tables (`dbDelta()` + uninstall parity) with automatic version migration on `plugins_loaded`.
- **Offline SVG Flags (`includes/Geography/NationFlags.php`):** Added zero-dependency 3:2 SVG flags in Open Sans and official EEI colors for world and EE nations.
- **Three-Tier Governance REST API (`includes/Api/RestRoutes.php`):** Added `/governance`, `/governance/profile`, `/governance/team`, `/governance/team/delete`, and `/governance/feature-story` with strict scope validation so National Directors/Comms manage Nations, Regional Directors manage Regions, and Continental VPs/Comms manage Continents—while Stock & Restock data is strictly confined to Nation scope.
- **Live Governance Hub Controller & Portal Views (`assets/js/governance-hub.js`, `assets/js/state.js`, `templates/portal-shell.php`, `assets/css/eemts-portal.css`):** Repurposed the tab into a dynamic geographic view (`Uganda` / `East Africa` / `Africa`) featuring Upcoming Events carousels across Nation, Region, and Continent, Region/Nation drill-down with breadcrumbs, Stories Wall with Featured pinning, and role-gated HFK Restock Approvals.

## [2.6.8] - 2026-12-03
### Refined — 100% Open Sans Typography, Decluttered Identity Wall ("We believe..."), Relocated Stock with Initial/Current Stock & Full 11-Card Dashboard Upgrade
- **100% Open Sans Only (`assets/css/eemts-portal.css`, `assets/js/analytics.js`, `includes/Mail/EmailTemplate.php`):** Removed DIN, Palatino, and leftover Chart.js `'Inter'` font references across all stylesheets, charts, SVG gauges, and transactional emails—standardizing strictly on **Open Sans** with `font-variant-numeric: tabular-nums` for crisp column alignment.
- **Decluttered Ministry Identity Wall (`assets/js/identity-wall.js`, `templates/portal-shell.php`, `assets/css/eemts-portal.css`):** Replaced the cluttered `Belief 3 of 11 • We Believe` header badge with complete natural `"We believe..."` statements across all 11 Beliefs, an inline Core Value heading only for Core Values, a clean `EE. It works!` top-right motto pill, and a compact footer counter (`Vision`, `Mission`, `Core Value 1 / 8`, `Belief 3 / 11`) matching the **EE Story Coaching** card.
- **Relocated Material Stock to Restock Queue with Separated Book Name & `'Initial Stock'` / `'Current Stock'` (`templates/portal-shell.php`, `assets/js/state.js`, `includes/I18n/Translator.php`):**
  - Removed Material Stock cards from the Main Dashboard so **Annual Strategic Plan (`col-xl-8`, `h-100`)** and **Church Activation (`col-xl-4`, `h-100`)** form a clean, height-matched executive row.
  - Placed **Material Stock Balances by Program** at the top of the **Restock Queue** tab with each book name cleanly separated above **`Initial Stock`** and **`Current Stock`** (translated across all 9 locales), eliminating arbitrary 0-stock `Classic EE` / `Come and See` fallbacks.
- **Full 11-Card Dashboard Connectivity & Integrity Polish (`assets/js/analytics.js`, `assets/js/state.js`, `templates/portal-shell.php`, `assets/css/eemts-portal.css`):**
  - Made the 4 Top KPI cards, Story Tracker Workshop/Implementation split tiles, and Strategic Plan program mini-cards interactive & connected to their tabs/filters, with smart Story Tracker CTA routing.
  - Replaced the Trajectory secondary `0 stories` delta pill with `% graduated`, replaced the mismatched `0% Burned` badge on Top Programs/Nations with `N Active`, removed the unused hidden `#eemtsBurnChart` canvas, replaced legacy `fas fa-triangle-exclamation` with Lucide `alert-triangle`, replaced generic `text-bg-danger` Leaderboard badges with EEI `.eemts-badge-red` / `.eemts-badge-green-soft`, and fixed **Export Top 10 CSV** to honor the active leaderboard sort order.

## [2.6.7] - 2026-12-03
### Refined — Open Sans + DIN Numeric Typography Pairing, Reference Executive Hierarchy & 100% EEI Color Purity
- **Open Sans + DIN Typography Pairing (`assets/css/eemts-portal.css`, `assets/css/eemts-admin.css`, `assets/js/analytics.js`, `assets/js/story-coach.js`, `includes/Mail/EmailTemplate.php`):**
  - Removed all `Arial`, `Helvetica`, and generic `sans-serif` fallbacks across the frontend portal, WP Admin console, SVG diagrams, Chart.js canvases, and OTP/notification email templates.
  - Paired **Open Sans** (`--ee-font-sans`) for all UI prose, titles, navigation, and forms with **DIN** (`--ee-font-din: 'DIN Alternate', 'FF DIN', 'DIN', 'Open Sans'` + `font-variant-numeric: tabular-nums`) for all KPI counters, trajectory headlines, percentage badges, event codes, table numbers, and OTP verification codes.
- **Executive Typographic Hierarchy & Calm Spacing (`assets/css/eemts-portal.css`):**
  - Refined page greeting (`1.56rem`, `600` semibold), card titles (`1rem`, `600` semibold), KPI figures (`1.72rem`, `700` DIN tabular), calm muted table headers (`0.76rem`, `500` medium EEI Gray with `13px × 14px` row padding), and micro delta pills (`0.72rem`, `600` DIN).
- **100% Official EEI Color Purity System-Wide:** Normalized every remaining off-palette shade across CSS, PHP, JS, and email templates strictly to official Evangelism Explosion International tokens (`#003595` EEI Blue, `#002770` EEI Blue Hover, `#4f87a9` EEI Light Blue, `#34635c` / `#81a7a1` EEI Green, `#d3b337` EEI Gold, `#d2cba4` EEI Tan, `#7b858b` EEI Gray, `#c22026` EEI Red, `#231f20` EEI Black, `#ffffff` White, and official EEI soft surface tints).

## [2.6.6] - 2026-12-03
### Refined — Removed All Left Accent Stripes & Slide Shifts for Clean Uniform 1px Card Borders System-Wide
- **Eliminated All Left Accent Bars & Horizontal Slide Shifts (`assets/css/eemts-portal.css`):**
  - Removed the `inset 3px 0 0 var(--ee-blue)` left border bar and `translateX(3px)` horizontal shift on `.eemts-coach-q-item:hover`, `.eemts-coach-q-item.is-open`, and `.eemts-pb-q-card.is-open` so every question card maintains a clean, uniform `1px` border and subtle elevation shadow without any distracting side bar or sliding gap.
  - Audited and removed all matching side-stripe borders across the entire portal—including `.eemts-airy-table tbody tr:hover`, table alert row highlights (`eemts-row-overdue-*`, `eemts-row-missing-story`), `.eemts-beat-card.is-mult-beat`, `.eemts-quote-field-box`, `.eemts-submitted-story-bar`, and `.eemts-reader-quote`—standardizing every card and surface on clean, uniform `1px` rounded borders.

## [2.6.5] - 2026-12-03
### Fixed & Refined — Full Question Card Display (Zero Vertical Clipping), Pure EEI Coaching Palette & Clean Light-Blue Identity Wall
- **Fixed Question Card Vertical Clipping & Scroll Alignment (`assets/css/eemts-portal.css`, `assets/js/story-coach.js`):** Added `flex: 0 0 auto` (`flex-shrink: 0`) and removed `overflow: hidden` on `.eemts-coach-q-item` inside `.eemts-coach-q-list` so every stacked question tile displays its full multi-line question, perfectly centered circular badge, and complete expanded guide panel without clipping, plus automatic smooth scroll-into-view on expand.
- **100% EEI Brand Purity on `EE Story Coaching` (`assets/js/story-coach.js`, `assets/css/eemts-portal.css`, `templates/portal-shell.php`):** Replaced the serif quote SVG with an `'Open Sans', sans-serif` vector speech icon, aligned all SVG and card colors strictly with official EEI palette tokens (`#003595`, `#4f87a9`, `#34635c`, `#81a7a1`, `#d3b337`, `#d2cba4`, `#7b858b`, `#c22026`, `#231f20`, `#ffffff`, `#f8f6ee`, `#eef5f4`, `#ebf0f9`), and applied the `10px` tactile beveled button style to **All 30**.
- **Clean Watermark-Free Ministry Identity Wall Mirroring EE Story Coaching (`templates/portal-shell.php`, `assets/css/eemts-portal.css`):** Removed the `&ldquo;` background watermark completely and structured the Ministry Identity Wall identically to the **EE Story Coaching** card—using **EEI Soft Light Blue (`#edf4f8`)** with an **EEI Light Blue border (`#c5dce9`)**, eyebrow + title + active slide pill header, crisp white statement surface, pillar selector chips, and hairline divider footer.

## [2.6.4] - 2026-12-03
### Fixed & Refined — EE Story Coaching Initialization Fix, Spacious Multi-Line Story Beats & Light Blue Identity Wall
- **Fixed Blank `EE Story Coaching` Card & Next/Prev Controls (`assets/js/state.js`, `assets/js/story-coach.js`):** Wired `window.EEMTS_StoryCoach.init({ advanceSlide })` directly into `enterPortal()` alongside `EEMTS_IdentityWall.init(...)` and added a `DOMContentLoaded` initialization fallback in `story-coach.js` so the Spotlight question, 6 clickable Pillar pills, `<` / `>` navigation, and **All 30** Playbook render reliably on every load.
- **Spacious Multi-Line Guided Beat Fields & EEI Brand Purity (`assets/js/modals.js`, `assets/js/stories.js`, `templates/portal-shell.php`, `assets/css/eemts-portal.css`):**
  - Replaced the cramped single-line 2-column `<input>` fields in the inline Workshop/Implementation Story Gates with full-width (`col-12`), spacious auto-growing multi-line `<textarea rows="3">` beat cards so every question and every word typed is clearly visible.
  - Upgraded the full **EE Story Studio** beat textareas to generous `rows="3"` auto-growing boxes, enforced `10px` beveled button radius on `.btn-sm`, and replaced generic Bootstrap utility badges/surfaces inside EE Story Studio with official EEI-branded badges and `Open Sans` surfaces.
- **Unified Light Blue Ministry Identity Wall (`templates/portal-shell.php`, `assets/css/eemts-portal.css`):** Styled `.eemts-identity-wall` to match the calm, clean card and border design of **EE Story Coaching** (`#f8f6ee` + `#d2cba4`), using **EEI Soft Light Blue (`#edf4f8`)** with an **EEI Light Blue border (`#c5dce9`)**, crisp white pillar/arrow controls, and EEI Blue active states.

## [2.6.3] - 2026-12-03
### Refined — Direct "You"-Focused Action Questions & Clean EEI Supplemental Soft Tan Surface on EE Story Coaching
- **Direct "You"-Focused, Action-Inspiring Questions (`assets/js/story-coach.js`):** Rewrote all 30 EE Story Coaching question titles (and aligned guide body copy) from *"we"* to direct *"you" / "your"* coaching questions so each clickable title personally invites the fieldworker to tap, learn, and apply Evangelism Explosion storytelling, interviewing, smartphone photography/video, and safeguarding practices.
- **Static Official EEI Supplemental Soft Tan Background (`templates/portal-shell.php`, `assets/css/eemts-portal.css`):** Replaced the animated gradient and background orbs on `.eemts-story-coach-card` with a calm, clean **EEI Soft Tan (`#f8f6ee`, `var(--ee-tan-soft)`)** surface bordered in **EEI Tan (`#d2cba4`)**—letting crisp white stacked clickable question tiles stand out clearly while keeping tactile hover glides, spring reveal animations, and EEI Blue active states alive.

## [2.6.2] - 2026-12-03
### Upgraded — 30 Authentic EE-Expert Question Guides, Clickable Pillar-to-Question Reveal UI & Inline Story Gate Parity
- **Authentic Evangelism Explosion Expert Question Curriculum (`assets/js/story-coach.js`):**
  - Expanded **EE Story Coaching** from 22 to **30 guides**, heavily strengthening the two foundational pillars: **Spotting EE Stories (7 guides)** and **Asking the Right Questions (7 guides)**, alongside Authentic Writing (4), Smartphone Photography (6), Smartphone Video (3), and Safeguarding & Consent (3).
  - Rewrote all 30 titles in an authentic **Evangelism Explosion** ministry voice rooted in EE DNA (*clear, concise Gospel communication, OJT where experienced mentors lead inexperienced trainees, Ephesians 4:11–13 equipping the saints, 2 Timothy 2:2 Spiritual Multiplication, relational networks, and God-honoring sincerity*).
- **Interactive Clickable Pillars → Clickable Question Titles → Reveal Guide UX (`assets/js/story-coach.js`, `assets/css/eemts-portal.css`, `templates/portal-shell.php`):**
  - Clicking any Pillar chip on the vertical warm dynamic **EE Story Coaching** card (or inside the **All 30** Playbook modal) exposes that pillar’s **clickable question title tiles**; tapping any question smoothly expands/reveals its custom EEI SVG diagram, coaching lesson, and DO / AVOID box with tactile hover glides, rotating chevrons, and spring entrance animations.
- **Full Inline Story Gate Parity & 9-Locale Dictionary Sync (`templates/portal-shell.php`, `assets/js/modals.js`, `assets/js/stories.js`, `includes/I18n/Translator.php`):**
  - Added the expandable **See Vivid Example** (*Dry Report vs. Living Story*) drawer, live **Visual Multiplication Chain** preview, and 4-pill **Story Vitality Meter** directly inside both inline Workshop (`Completed`) and Implementation (`Graduated`) Story Gates.
  - Seeded all new EE Story Studio & EE Story Coaching core headings into `Translator.php`'s built-in 9-locale dictionary.

## [2.6.1] - 2026-12-03
### Refined — Reworked Dashboard Layout & Breathing Space, Warm EE Gold/Orange Dynamic Coaching Card & End-to-End Story Precision Audit
- **Reworked Dashboard Hierarchy & Spacing (`templates/portal-shell.php`, `assets/css/eemts-portal.css`):**
  - Moved **EE Story Coaching** directly beneath **Story Tracker** in the top Hero Right Rail so story tracking and story coaching flow seamlessly one after the other.
  - Moved the **Church Activation / Segmented Health Gauge** card next to the **Annual Strategic Plan & Stock** section in the second executive row, and refined grid gaps and vertical breathing room across all dashboard tiles for clean visual balance.
- **Dynamic Warm EE Gold & Soft Light Orange-Tan Background (`templates/portal-shell.php`, `assets/css/eemts-portal.css`):** Upgraded the **EE Story Coaching** card with an airy moving pastel gradient (`#fbf3d6` → `#fdedd4` → `#f9f3e4` → `#f8e8c2` → `#fdf2dd`) and two softly drifting warm EE Gold/Orange glow orbs—complementary to the EE Blue Identity Wall—paired with warm deep-gold controls and crisp EEI Black text.
- **End-to-End Story Studio, Coaching & Brand Precision Polish (`stories.js`, `story-coach.js`, `modals.js`, `state.js`, `portal-shell.php`, `eemts-portal.css`):**
  - Removed remaining `Arial`/`Georgia` fallbacks in SVG coaching diagrams and replaced legacy `fas fa-` icons in `portal-shell.php` with monochrome Lucide icons; explicitly overrode Bootstrap `.bg-light` and `.border` utilities with official EEI neutral tokens (`#f7f9fa`, `#e4e8ec`).
  - Added per-photo removal (`×`) before upload, `URL.revokeObjectURL()` cleanup, Voice Dictation auto-stop on modal close, photo-only 40 MB limit checks, blank-caption protection on edits, dynamic inline Subject Role sync when switching programs in Workshop/Implementation modals, Lucide icon refreshes, and live translation sync for the **EE Story Coaching** card and 22-guide Playbook modal.

## [2.6.0] - 2026-12-03
### Added — EE Story Studio, Vertical EE Story Coaching (22 Illustrated Guides), 3-Option Consent & Heartbeat 403 Fix
- **EE Story Studio (`assets/js/stories.js`, `assets/js/modals.js`, `templates/portal-shell.php`, `assets/css/eemts-portal.css`, `includes/Database/Installer.php`, `includes/Storage/LocalMediaStore.php`, `includes/Api/RestRoutes.php`):**
  - Replaced the flat story caption form with the interactive two-pane **EE Story Studio** featuring **10 EE Story Archetypes** (5 Workshop: *Trainee Salvation / New Faith*, *OJT Encounter*, *Gospel Clarity*, *Leader / Pastor Mobilization*, *General Workshop*; 5 Implementation: *Life Transformation*, *Gospel Witness*, *Spiritual Multiplication (2 Tim 2:2)*, *Implementation OJT / Outreach*, *Local Church Renewal*)—freely choosable for Story 01, Story 02, Story 03+ with duplicate archetypes fully supported.
  - Built the interactive **Visual Multiplication Chain Builder** (**Gen 1 → Gen 2 → Gen 3 → Gen 4**) for *Spiritual Multiplication* stories, expandable *"Dry Report vs. Living Story"* visual drawers, **One-Tap Voice Dictation**, **Live Story Preview Card**, **Story Vitality Meter** (*Human Focus*, *Before → After*, *Field Depth*, *Authentic Voice*), **Cover Photo** selection, per-photo captions, **100% authentic human-voice ethos** (zero AI story generation), magazine-style **Read-Only Story Reader**, and publication-ready Google Drive `_Story_Context.txt` briefs.
- **Amended 3-Option Photo/Video & Name Permission / Safeguarding Model (`stories.js`, `modals.js`, `RestRoutes.php`, `LocalMediaStore.php`, `Installer.php`):** Replaced the rigid single checkbox/first-name restriction with a prudent 3-option consent selector (`Yes — Permission Granted`, `No — Keep Private / Internal Only`, `Conditional — Add Permission Context` with required context notes), stored cleanly in `wp_eemts_stories.consent_status` and `consent_notes`.
- **Vertical `EE Story Coaching` Dashboard Card & 22-Guide Playbook (`assets/js/story-coach.js`, `templates/portal-shell.php`, `assets/css/eemts-portal.css`, `assets/js/state.js`):** Added a tall vertical coaching module beside the Annual Strategic Plan featuring **22 illustrated EE field guides** across 6 pillars (*Spotting Stories*, *Questions*, *Authentic Writing*, *Smartphone Photography* — watermarks, natural light, 1–2 m subject-to-wall distance, framing, eye-level angles, action shots — *Smartphone Video*, and *Safeguarding & Consent*), rotating automatically to a fresh guide on every sign-in with `<` / `>` navigation and a full 22-guide Playbook modal.
- **Heartbeat `HTTP 403` & Telemetry Fix (`templates/portal-shell.php`, `includes/Api/RestRoutes.php`, `includes/Logging/SystemLogger.php`, `assets/js/state.js`):** Added `DONOTCACHEPAGE` + `nocache_headers()` to `portal-shell.php`, refreshed `restNonce` automatically on `/bootstrap` and `/auth/heartbeat`, and captured WordPress core REST `code` & `message` details in **System Logs**.

## [2.5.4] - 2026-12-03
### Fixed — Critical PHP ParseError Fix in `EmailTemplate.php` (HTTP 500 on OTP & Mail Self-Test)
- **Fixed Unescaped Single Quotes in `includes/Mail/EmailTemplate.php`:** Escaped `\'Open Sans\'` inside single-quoted PHP HTML strings across `build_otp_email()`, `build_welcome_email()`, and `build_hfk_guidance_email()` (lines 41, 67, 87, 163, 173, 296, 304) that caused a PHP `ParseError` (HTTP 500 on `POST /eemts/v1/auth/otp/request` and WordPress critical error on **Send Live Test OTP Email**).
- **Added Full PHP String/Token Lexer Verification:** Verified all 22 PHP files and all 8 JS modules for string termination, quote escaping, delimiter balance, and valid PHP/JS syntax with zero errors.

## [2.5.3] - 2026-12-03
### Fixed & Refined — 30-Minute Inactivity Timeout, Working Continue Session & Light-First Session Modal
- **Fixed `Continue Session` Redirecting to Login (`includes/Auth/SessionManager.php`, `assets/js/state.js`):**
  - Resolved the root cause where server session transients/cookies expired before the client inactivity prompt appeared (due to heartbeat drift and a narrow 60-second TTL buffer), and stopped the countdown timer immediately upon clicking **Continue Session** to eliminate in-flight expiration race conditions.
  - Increased server transient TTL to `45 minutes` (`2700s`) and sliding browser cookie TTL to `60 minutes` (`3600s`) with unified cookie attributes across `verify_otp()`, `refresh_session()`, and `clear_session()`, added periodic heartbeat synchronization and tab `visibilitychange` handling, and ensured transient network blips do not force sign-out.
- **Increased Inactivity Timeout to 30 Minutes (`SessionManager.php`, `state.js`, `portal-shell.php`, `PrivacyCompliance.php`, `SECURITY.md`, `docs/PRIVACY-AND-TERMS.md`):** Raised `IDLE_LIMIT_MS` / `IDLE_SECONDS` from `15 minutes` to `30 minutes` (`1800s`) with a 60-second confirmation countdown.
- **Redesigned Session Inactivity Modal (`templates/portal-shell.php`, `assets/css/eemts-portal.css`):** Replaced the dark-header/yellow-pill dialog with a clean light-first executive EEI card (`Open Sans`, circular EEI Blue-soft clock medallion, subtle `30 MINUTES INACTIVE` eyebrow, live shrinking EEI Blue countdown bar, and balanced side-by-side `10px` tactile beveled **Sign Out** and **Continue Session** buttons).

## [2.5.2] - 2026-12-03
### Fixed — Complete Workshop & Implementation Module Audit Fixes (3 Critical Bugs + 8 Gaps)
- **Fixed Data-Wiping Story Updates (`includes/Api/RestRoutes.php`, `assets/js/state.js`):** Added a dedicated `POST /stories/{type}/{code}` (`handle_save_stories`) endpoint and routed Story Manager saves through it so adding Story 02+ or editing captions never overwrites parent Workshop or Implementation columns.
- **Fixed Duplicate Next-Semester Implementations on Re-Edit (`includes/Api/RestRoutes.php`, `templates/portal-shell.php`, `assets/js/modals.js`):** Stored `next_semester_code` in the graduated parent implementation's `custom_data_json` so re-editing a graduated implementation never generates duplicate child rows, added the **Next Grad Date** (`#impl-next-dist`) field, and displayed an already-scheduled banner when re-editing.
- **Fixed Child Safeguarding Consent Persistence (`includes/Api/RestRoutes.php`, `includes/Storage/LocalMediaStore.php`):** Forwarded `safeguarding_confirmed` to `LocalMediaStore::save_story_bundle()` across all story-saving paths and preserved existing consent flags when captions are updated.
- **Validation, Single-Book & Read-Only Story Polish (`assets/js/modals.js`, `assets/js/stories.js`, `assets/js/state.js`, `templates/portal-shell.php`, `includes/Api/RestRoutes.php`):**
  - Added date-order checks on Implementations (`gradDate >= startDate`, `nextDist >= nextStart`) both client- and server-side, mandatory **Continuing (Yes/No)** validation on Graduation, and confirmation prompts for zero-count or `Graduated > Enrolled` anomalies.
  - Added true Read-Only mode in `EEMTS_Stories.openStoryManager()` for view-only roles/non-owners and loaded custom program checklists dynamically from `story_collection_config.checklist`.
  - Fixed offline save toasts to accurately report *"Saved offline — queued for automatic sync"*, enforced single-book stock rules server-side (deducting single-book implementation stock from Primary `TB` and showing the Primary book name on Implementation forms), verified existing-row nation permissions on edit, and added the missing `Dates` column (`col-dates`) to `#eemts-implementations-table`.

## [2.5.1] - 2026-12-03
### Refined — Unified Hero Action Trio, Clean Step-by-Step Install App Guide & Consistent Add Labels
- **Matching `Install App` Hero Button (`templates/portal-shell.php`, `assets/css/eemts-portal.css`):** Upgraded `#btn-hero-install-app` to the exact same `eemts-hero-cta-btn` height, `10px` tactile bevel, padding, and icon sizing as the Workshop and Implementation buttons—styled in official **EEI Light Blue (`#4f87a9` Pantone 7697 C)** via `.eemts-btn-light-blue`.
- **Renamed Dashboard CTA Labels (`templates/portal-shell.php`):** Updated **Log Workshop** and **Log Implementation** to **Add Workshop** and **Add Implementation** for complete consistency across the portal.
- **Clean Step-by-Step Install App Guide (`templates/portal-shell.php`, `assets/css/eemts-portal.css`, `assets/js/state.js`):** Replaced the single-paragraph fallback box with numbered EEI-branded step cards tailored to every device and browser (Windows/Mac Chrome, Edge, Safari, Firefox; iOS Safari/non-Safari; Android Chrome/Edge/Samsung/Firefox), added a 1-click **Copy EEMTS Portal Link** button for browsers like Desktop Firefox or iOS Chrome, and sharpened the modal close button contrast.

## [2.5.0] - 2026-12-03
### Fixed & Refined — 100% EEI Style Guide Colors & Typography, Airy Pastel Identity Wall, Fixed PWA Install & Prominent Dashboard Entry Buttons
- **Fixed `Install App` Button & Live `[PWA]` Logging (`assets/js/state.js`):** Fixed a critical bug where `initPwa()` had been trapped inside the unauthorized-email security alert branch of `showAuthError()`, preventing `Install App` from firing or logging for signed-in leaders. Moved `initPwa()` directly into `init()` and `enterPortal()` with full `[PWA]` telemetry (device, browser, HTTPS status, Service Worker state, and native prompt / guide outcome).
- **100% EEI Style Guide Colors & Fonts System-Wide (`assets/css/eemts-portal.css`, `assets/css/eemts-admin.css`, `templates/portal-shell.php`, `includes/Admin/AdminMenu.php`, `assets/js/analytics.js`, `includes/Mail/EmailTemplate.php`):**
  - Replaced `Inter`, `Source Serif 4`, and `Georgia` across the entire portal, WP Admin, charts, and transactional emails with official EEI **Open Sans** typography (plus **Palatino** for editorial quote watermarks).
  - Overrode all Bootstrap 5 default colors (`#0d6efd`, `#198754`, `#dc3545`, `#ffc107`, `#0dcaf0`, `#6c757d`) across `:root` tokens, checkboxes (`.form-check-input:checked` + native `accent-color: #003595`), focus rings, badges, alerts, dropdown active states, and outline buttons strictly with official EEI colors (`#003595`, `#4f87a9`, `#34635c`, `#81a7a1`, `#d3b337`, `#d2cba4`, `#7b858b`, `#c22026`, `#231f20`).
- **Lighter Airy Pastel Dynamic Ministry Identity Wall (`assets/css/eemts-portal.css`):** Refreshed `.eemts-identity-wall` from heavy saturated blue to a calm, light pastel moving gradient (`#d7e6f9` → `#e5eefb` → `#eef4fa` → `#e2eff5` → `#e9edf8`) with softly drifting EEI Light Blue & Muted Green glow orbs, crisp EEI Black typography, and tactile EEI Blue active pillar pills.
- **Prominent Dashboard `Log Workshop` & `Log Implementation` Buttons (`templates/portal-shell.php`, `assets/js/state.js`, `assets/css/eemts-portal.css`):** Added a prominent **Log Implementation** button in distinct **EEI Muted/Classic Green (`#34635c`)** right alongside **Log Workshop** in **EEI Blue (`#003595`)** in the dashboard hero header (both role-gated for entry-authorized roles).
- **Cleaned Portal & Login Footers (`templates/portal-shell.php`):** Removed `"Internal Ministry Use Only • Terms • Privacy • Child Safeguarding"` from the workspace footer (and matching links from the login footnote).

## [2.4.5] - 2026-12-03
### Fixed & Refined — Tactile OTP Screen Buttons, Clean Sign-In Sessions & SMTP Data-Rejection Fix
- **Tactile Beveled OTP Screen Buttons (`assets/css/eemts-portal.css`):** Upgraded `.eemts-auth-submit` (Sign-In, OTP Verification, National Director Setup Wizard, and Waiting Screen buttons) to the exact agreed `10px`-rounded tactile beveled design matching every other button across EEMTS.
- **Clean Sign-In Sessions with Background Returning-User Recognition (`templates/portal-shell.php`, `assets/js/state.js`):**
  - Disabled persistent autofill on `#eemts-otp-email` and `#eemts-otp-code` and added `resetOtpLoginFields()` clearing both inputs on initial load, browser `pageshow` (bfcache restore), step navigation, post-verification, and sign-out.
  - Removed client-side `eemts_last_user_name` localStorage persistence while preserving silent server-side returning-user vs. first-time recognition via `wp_eemts_users.login_count`, plus added `Enter`-key submission and auto-focus on Step 2.
- **Fixed `SMTP Error: Data not accepted.` & Improved Mail Diagnostics (`includes/Mail/SmtpMailer.php`, `includes/Mail/EmailTemplate.php`, `includes/Auth/SessionManager.php`):**
  - Enforced `UTF-8` + `quoted-printable` encoding and aligned envelope `Sender` (`MAIL FROM`) in `SmtpMailer`, wrapped all 3 HTML email templates with RFC 5322-safe CRLF line breaks (`EmailTemplate::wrap_html_lines()`), extracted Gmail's exact `4xx`/`5xx` server rejection line into **System Logs**, and updated the outdated error hint in `SessionManager.php` to point to **Email & SMTP Auth**.
- **Additional Quality Fixes (`assets/js/state.js`, `includes/Api/RestRoutes.php`):** Guarded `[PWA]` client log calls so unauthenticated login visits never trigger `401` console noise on `POST /logs/client`, and tightened `canEditPlan` in `handle_get_strategic_plan()` to strictly respect multi-role National Director scope isolation.

## [2.4.4] - 2026-12-03
### Fixed — Full 42-File Precision & Quality Audit Fixes
- **SQL `$wpdb->prepare()` Safety Fix (`includes/Api/RestRoutes.php`):** Escaped the Hope for Kids `LIKE` filter inside `handle_get_notifications()` using `%s` + `$wpdb->esc_like('hope for kids')` instead of an unescaped `%h` literal inside `$wpdb->prepare()`, preventing a PHP 8.4 `ValueError` for Continental Hope for Kids Project Managers and Admins.
- **Missing `AdminMenu::actor_meta()` Fatal Error Fix (`includes/Admin/AdminMenu.php`):** Implemented `AdminMenu::actor_meta()` called by `post_save_role()` when creating custom roles in WP Admin.
- **OTP Email Undefined `$badge` & True Adaptive Light/Dark Support (`includes/Mail/EmailTemplate.php`):** Removed the dangling `$badge` variable from `$plain_text` in `build_otp_email()`, enabled `<meta name="color-scheme" content="light dark">`, switched outer canvas to transparent/adaptive, and added `@media (prefers-color-scheme: dark)` CSS rules for legible dark-mode rendering.
- **In-Place Program Prefix Editing & Single-Book Polish (`includes/Admin/AdminMenu.php`, `assets/js/state.js`):** Fixed `post_save_program()` to save modified `code_prefix` values in place (with uniqueness collision protection and preserved brand colors), synced `secondary_per_trainee` with the Single-Book checkbox, rendered a clean `Single-Book` badge in the Configured Programs table, and updated Step 3 of the ND Setup Wizard to hide secondary book inputs for single-book programs.
- **Out-of-the-Box Chromium & iOS PWA Install Icons (`assets/icons/eemts-icon-192.png`, `assets/icons/eemts-icon-512.png`, `includes/Pwa/PwaHandler.php`, `templates/portal-shell.php`):** Bundled crisp EEI Blue + White World Fish `192×192` and `512×512` PNG fallback icons so Chromium (`beforeinstallprompt`) and iOS Safari Home Screen installs work immediately even before a custom PNG App Icon is uploaded.
- **Documentation Sync (`docs/ADMIN-GUIDE.md`, `docs/USER-GUIDE.md`):** Synced documentation version to `2.4.4` and updated onboarding/role references.

## [2.4.3] - 2026-12-03
### Fixed — Restored Full `assets/js/state.js` Module (All 47 Functions)
- **Full Portal Controller Restored (`assets/js/state.js`):** Restored the 30 workspace, filtering, table-rendering, strategic plan, profile, and notification functions in `state.js` that were accidentally truncated during the `v2.4.1` regex replacement, bringing `state.js` back to its complete ~111 KB implementation alongside the `v2.4.1`/`v2.4.2` clean OTP greeting and `[PWA]` install diagnostics.

## [2.4.2] - 2026-12-03
### Fixed — Removed Stale `eemts-auth-status-pill` DOM Reference in `state.js`
- **DOM ID Audit Fix (`assets/js/state.js`):** Removed leftover `getElementById('eemts-auth-status-pill')` calls after removing the visible status pill from the OTP login card in `v2.4.1`.

## [2.4.1] - 2026-12-03
### Fixed & Refined — Program Editor, Dynamic Wall Motion, PWA Logging, Clean OTP UI & Adaptive OTP Email
- **Single-Book Field Validation & Program Prefix Editing (`AdminMenu.php`):** Removed `required` from the secondary book input when **Single-Book Program** is enabled, and added `edit_program_id` so changing a program's `code_prefix` updates the existing program in place instead of creating a duplicate.
- **Visible Continuous Gradient Drift on Identity Wall (`portal-shell.php`, `eemts-portal.css`):** Added animated gradient drift (`8s`) plus two counter-drifting luminous color orbs (`7.5s` and `9s`) inside `.eemts-identity-wall` so the background movement is clearly alive and smooth.
- **PWA Install Diagnostics (`state.js`):** Added `[PWA]` system log reporting when `Install App` is clicked, when `beforeinstallprompt` is or isn't yet available on a browser/device, and on app installation.
- **Clean OTP Screen & Adaptive OTP Email (`portal-shell.php`, `EmailTemplate.php`):** Removed visible `First-Time Access` / `Returning Leader` badges from the login card (keeping first-time vs. returning detection in the background), removed the `AUTHORIZED LEADER` badge from OTP emails, and switched the OTP email canvas/card to adaptive styling (`color-scheme: light dark`, `Canvas` background).
- **Telemetry Threshold Tuning (`Translator.php`, `SystemLogger.php`):** Tuned OTP request slow threshold to `2500ms` and translation batch slow threshold to `9000ms` (with `12000ms` route ceiling) to avoid false slow-endpoint noise during external SMTP/LLM calls.

## [2.4.0] - 2026-12-03
### Changed & Added — Dynamic Moving Identity Wall, Single-Book Program Customization & Alive Table/Card Motion
- **Alive Dynamic Gradient & Shimmer on Ministry Identity Wall (`assets/css/eemts-portal.css`):** Upgraded `.eemts-identity-wall` to a smooth, multi-stop flowing blue gradient (`eemtsWallGradientDrift`, 9s cycle across `320%` canvas) paired with a subtle diagonal light-sweep (`eemtsWallLightSweep`, 8.5s cycle) and spring button press states.
- **Single-Book vs. Two-Book Program Customization (`ProgramRegistry.php`, `AdminMenu.php`, `modals.js`, `state.js`):** Added `single_book_only` support so programs that use a single book (such as **Share Your Faith**) hide secondary book inputs and columns cleanly across Admin program settings, Workshop/Implementation forms, Inventory stock cards, Add Books, and Restock modals while two-book programs continue showing both Primary and Secondary books.
- **Clean Executive Table Rows & Alive Micro-Interactions (`assets/css/eemts-portal.css`):** Refined table headers and row hover highlights with smooth transitions, tactile button press feedback, and KPI icon spring hover motion while honoring `prefers-reduced-motion`.

## [2.3.0] - 2026-12-02
### Added & Enforced — National Director 3-Step Setup Wizard, Strict Role Governance & Continental Hope for Kids Logistics Workflow
- **Mandatory 3-Step National Director First-Time Setup (`Installer.php`, `RbacGuard.php`, `RestRoutes.php`, `portal-shell.php`, `state.js`):**
  - Enforced immediately after OTP verification for any National Director (even if holding additional roles simultaneously): **Step 1: Select Offered Training Programs → Step 2: Set Current-Year Training Event Targets → Step 3: Set Initial Book/Material Inventory → Enter Dashboard**.
  - Added mid-year **Offered Programs** management (`POST /nation-programs`) with automatic protection preventing removal of programs that already have historical records, plus nation-level continuity across calendar year rollovers and National Director transitions.
- **IFW & National Coordinator Pre-Setup Gate & Ownership Protections (`RbacGuard.php`, `RestRoutes.php`, `state.js`):**
  - Blocks IFWs and nation-scoped Coordinators with a clear waiting screen until their National Director completes initial setup.
  - Ties dashboard views, KPIs, Strategic Plan progress, and entry forms strictly to ND-selected programs; allows nation-wide read visibility to prevent duplicate church visits while restricting edits strictly to rows personally entered by the user; and routes deletion requests for mandatory ND/National Comms approval with **No Self-Approval** enforced and archived story media locked.
- **Continental Hope for Kids Project Manager & Two-Stage HFK Restock Tool (`UserManager.php`, `RestRoutes.php`, `EmailTemplate.php`, `modals.js`, `state.js`):**
  - Added the **`Continental Hope for Kids Project Manager`** role (`continental-hfk-project-manager`).
  - Restricted external restocking exclusively to **Hope for Kids** (all other programs are restocked locally via **Add Books to Inventory**—direct for NDs, ND-approval-gated for IFWs).
  - Enforced two-stage HFK routing (`IFW -> Pending ND Approval -> Pending Continental HFK Manager`) and built the **Approval & Next-Steps Guidance Tool** (`#eemtsHfkGuidanceModal` + `EmailTemplate::build_hfk_guidance_email()`) so the Continental Hope for Kids Project Manager can approve requests, select fulfillment pathways, issue step-by-step guidance to the nation, and credit inventory idempotently upon delivery.
- **Higher-Tier & Admin Boundaries (`RbacGuard.php`, `RestRoutes.php`, `state.js`):**
  - Strictly isolated multi-role National Director powers to their assigned ND nation(s); enforced view-only access on Regional/Continental VP/Global leader roles (preventing record creation, target setting, or deleting records they did not enter); enabled continent-scoped record/user management for Continental Communications Coordinators/Admins; and preserved full system-wide authority for Global/System Admins.

## [2.2.0] - 2026-12-02
### Changed & Added — Direct OTP-to-Dashboard Entry, Dynamic Moving Blue Identity Wall & Executive Motion System
- **Immediate OTP-to-Dashboard Sign-In (`templates/portal-shell.php`, `assets/js/state.js`):** Removed the intermediate post-OTP jurisdiction picker screen. Leaders now enter the **Dashboard** immediately upon verifying their 6-digit OTP code, landing automatically in their manually assigned jurisdiction while Regional, Continental, and Global leaders can filter or drill down anytime using the dashboard filter bar.
- **Dynamic Moving EEI Blue Gradient & Full-Width Identity Wall (`templates/portal-shell.php`, `assets/css/eemts-portal.css`, `assets/js/identity-wall.js`):**
  - Replaced the static background with a smooth, GPU-composited moving EEI blue gradient (`#00246b` → `#003595` → `#1d59c9` → `#4f87a9`, 14s cycle).
  - Removed the separate top floating eyebrow pill and narrow `820px` width constraint so every Vision, Mission, Core Value, and Belief spans the full width of the wall (`30px 38px 22px` padding) with generous breathing space, and combined the index and title into a single bottom-right pill (`Core Value 1 of 8 • We Have a Mandate`).
- **Executive Spring & Tactile Motion System (`assets/css/eemts-portal.css`, `assets/js/identity-wall.js`, `assets/js/analytics.js`, `assets/js/state.js`):** Added `260ms` slide-fade transitions on the Identity Wall, `450ms` cubic ease-out number count-ups on headline KPIs, `45ms` staggered workspace entrance, `220ms` tab crossfades, diagonal corner-arrow glides, horizontal prev/next icon nudges, autoplay pulse ring, unread notification bell chime, reset-dates spin, and `@media (prefers-reduced-motion: reduce)` accessibility support.

## [2.1.7] - 2026-12-02
### Changed — Restrained EEI Gold & Light Blue Accents on Ministry Identity Wall
- **Ministry Identity Wall Refinement (`assets/css/eemts-portal.css`, `assets/js/identity-wall.js`):** Kept the single clean **EEI Blue (`#003595`)** background and crisp white (`#ffffff`) typography while selectively applying two supplementary EEI colors where they enhance beauty and usability:
  - **EEI Gold (`#d3b337`):** Soft gold accent on the top centered eyebrow badge (`VISION STATEMENT`, `CORE VALUE X OF 8`).
  - **EEI Light Blue (`#4f87a9`):** Interactive pillar and playback control surfaces, active autoplay state indicator (`.is-playing`), card rim, and footer divider—clearly separating clickable controls from the quiet non-interactive title pill.

## [2.1.6] - 2026-12-02
### Changed — Single Clean EEI Blue (#003595) Ministry Identity Wall
- **Ministry Identity Wall Background (`assets/css/eemts-portal.css`, `templates/portal-shell.php`):** Switched the Identity Wall to a single clean, solid **EEI Blue (`#003595` Pantone 661 C)** background without architectural grid lines, paired with crisp white `Inter` typography and frosted-white pillar and playback controls.

## [2.1.5] - 2026-12-02
### Changed — Unified Tactile Beveled Button System (Official EEI Palette)
- **System-Wide Button Redesign (`assets/css/eemts-portal.css`, `assets/css/eemts-admin.css`, `includes/Mail/EmailTemplate.php`):** Replaced flat pill buttons with tactile `10px`-rounded executive buttons featuring subtle vertical luminance gradients, crisp outer borders, subtle top/inner highlight rims, clean icon alignment, and tactile active press depth—strictly colored with the official EEI Palette (**EEI Blue `#003595`** primary, **EEI Muted Green `#34635c`** secondary/implementation, **EEI Red `#c22026`** destructive, and crisp **White-to-Gray `#f3f5f7`** neutral outline).

## [2.1.4] - 2026-12-02
### Added — Automated Leader Welcome & Access Granted Email
- **Minimalist Executive Welcome Email (`includes/Mail/EmailTemplate.php`):** Added `EmailTemplate::build_welcome_email()` using your approved Option 1 layout and custom Evangelism Explosion message, dynamically displaying the leader's **First Name**, **Role(s)**, **Nation / Scope**, **Continent**, a direct **Open EEMTS Portal** button, passwordless 6-digit OTP sign-in instructions, EEI Tan internal-use security callout, and matching plain-text `AltBody`.
- **Automatic Dispatch & Scope Resolution (`includes/Auth/UserManager.php`, `AdminMenu.php`, `RestRoutes.php`, `state.js`):** Automatically resolves any assigned nation, region, continent, or global scope into clean Nation & Continent labels and sends the welcome email via EEMTS's authenticated SMTP engine whenever a leader is granted access (from either WP Admin → Roles & Users or the Frontend Admin Console), logging delivery status in both Audit Logs and System Logs.

## [2.1.3] - 2026-12-02
### Changed & Fixed — 15-Minute Inactivity Prompt & Identity Wall Cleanup
- **15-Minute Sliding Inactivity Session Check (`SessionManager.php`, `RestRoutes.php`, `portal-shell.php`, `state.js`):**
  - Replaced the static 8-hour session with a **15-minute sliding inactivity window** (`POST /wp-json/eemts/v1/auth/heartbeat` silently extends the session while the leader is actively working).
  - After **15 minutes of continuous inactivity**, a clean **"Still working in EEMTS?"** modal pops up with a 60-second countdown allowing the user to click **Continue Session** or **Sign Out** (auto-signing out securely if no response is received).
- **Ministry Identity Wall Background Colors & Logo Cleanup (`portal-shell.php`, `eemts-portal.css`):**
  - Removed the extra ministry logo and World Fish SVG watermark inside the Identity Wall, reinstating the clean typographic quote watermark while keeping the light-first executive background harmonized with the main and supplementary **EEI Color Palette** (`#003595` Blue, `#4f87a9` Light Blue, `#81a7a1` Muted Green, `#d2cba4` Tan, `#7b858b` Gray).

## [2.1.2] - 2026-12-02
### Changed & Fixed — Light-First Identity Wall, Seamless Reload Persistence & Intelligent PWA Install
- **Light-First Executive Ministry Identity Wall (`portal-shell.php`, `eemts-portal.css`, `identity-wall.js`):**
  - Adapted the Identity Wall to a crisp `20px` white card with soft EEI Blue / Muted Green / Tan radial mist, subtle grid, main Ministry Logo + translucent World Fish watermark, and clean **`Inter`** typography matching the rest of EEMTS.
  - Changed autoplay to **PAUSED by default** (showing the Play button until the user opts in) and added persistent slide rotation (`eemts_wall_idx`) so each login/re-login automatically greets the user with the next EE Vision, Mission, Core Value, or Belief.
- **Seamless Page-Reload Session Persistence & Corrected Workspace Picker Copy (`state.js`):**
  - Persisted the leader's selected Continent, Region, Nation, and Training Program per user in `localStorage` so reloading the page within the 8-hour session time-cap lands **directly on the Dashboard** without forcing re-selection.
  - Fixed the jurisdiction picker header copy right after OTP verification to display **`Access Verified` / `Choose your continent, region, nation, and training program to continue.`** instead of asking for an OTP code again.
- **Single Intelligent Cross-Device Install App Control (`portal-shell.php`, `PwaHandler.php`, `state.js`):**
  - Removed the duplicate phone icon from the top navbar, leaving only the single **`Install App`** pill button (now visible on mobile, tablet, and desktop, and auto-hidden once installed).
  - Fixed PWA manifest icon `purpose` entries and root Service Worker scope (`Service-Worker-Allowed: /`), captured `beforeinstallprompt` immediately on load, and added automatic device & browser detection (`iPhone`, `iPad`, `Android Phone/Tablet`, `Windows/Mac Desktop` × `Safari`, `Chrome`, `Edge`, `Samsung Internet`, `Firefox`) with tailored install guidance.

## [2.1.1] - 2026-12-02
### Fixed — Gemini 3.5 Flash-Lite Translation Fix & Faster Indexed JSON Batching
- **Updated Active Gemini API Models (`includes/I18n/Translator.php`):** Switched default model back to Google AI Studio's current active high-throughput model **`gemini-3.5-flash-lite`** (with automatic fallback to `gemini-3.1-flash-lite`, `gemini-3.8-flash`, and `gemini-2.5-flash-lite`) and auto-migrated deprecated/shut-down 2.0/2.5 models (`gemini-2.0-flash`, `gemini-2.5-flash`), resolving empty Gemini responses for `fr-AF` and other locales.
- **2x Faster Indexed JSON Prompting (`includes/I18n/Translator.php`):** Replaced full-sentence JSON keys with compact numeric keys (`"0"`, `"1"`, ...), cutting output tokens in half and eliminating quote/apostrophe key-mismatch failures on 40-string batches.
- **Calibrated Translation Telemetry Threshold (`includes/Logging/SystemLogger.php`):** Raised the slow-endpoint caution threshold specifically for external LLM calls on `POST /eemts/v1/translate` to `4000ms` while keeping `800ms` for all local database endpoints.

## [2.1.0] - 2026-12-02
### Added — Custom App Icon, Child Safeguarding Gate, WordPress Privacy Compliance & EEI Documentation Suite
- **Dedicated `512×512` Mobile & Desktop App Icon Uploader (`AdminMenu.php`, `PwaHandler.php`, `portal-shell.php`, `RestRoutes.php`):** Separated **Mobile & Desktop App Icon (`512×512 PNG`)** from Browser Favicon under **Branding & Logos**, automatically powering Android/Desktop PWA installs and iOS `apple-touch-icon` (with World Fish SVG fallback if blank).
- **Mandatory Child Safeguarding & Media Consent Gate (`Installer.php`, `LocalMediaStore.php`, `RestRoutes.php`, `portal-shell.php`, `modals.js`, `stories.js`):** Added `safeguarding_confirmed` and `safeguarding_confirmed_at` columns to `wp_eemts_stories`, added a mandatory Child Safeguarding, Parental Consent & Restricted-Nation Security checkbox to both inline completion/graduation story gates and Step 2 of the Guided Story Builder, and enforced it client-side and server-side.
- **WordPress Core Privacy Integration & Safe Uninstall (`includes/Compliance/PrivacyCompliance.php`, `uninstall.php`, `AdminMenu.php`):** Added `wp_add_privacy_policy_content()`, Personal Data Exporter, and Personal Data Eraser hooks, plus a safe `uninstall.php` gated behind an explicit opt-in toggle (**OFF by default**) under **System Health → Data Governance**.
- **In-Portal Legal & Governance Modal (`portal-shell.php`, `state.js`):** Added subtle `Internal Terms of Use • Privacy & Storage Notice • Child Safeguarding` links on both the Login Screen and Workspace Footer opening a clean 3-tab policy viewer right inside EEMTS.
- **Complete EEI-Compliant Documentation & Licensing Suite:** Added `LICENSE.txt` (GPLv2), `THIRD-PARTY-NOTICES.md`, `SECURITY.md`, `docs/PRIVACY-AND-TERMS.md`, `docs/ADMIN-GUIDE.md`, and `docs/USER-GUIDE.md` authored to full Evangelism Explosion International ministry, editorial, and strictly internal affiliated-use standards.

## [2.0.0] - 2026-12-02
### Added & Fixed — Installable PWA, Live Translation Fix, Notification Bell, Story Tracker & Layout Polish
- **Installable Progressive Web App (`includes/Pwa/PwaHandler.php`, `portal-shell.php`, `state.js`):** Added dynamic Web App Manifest (`?eemts_pwa=manifest`), Service Worker (`?eemts_pwa=sw`), Apple iOS meta tags & app icon, and a 1-click **Install App** button + iOS Safari installation guide modal so leaders can install EEMTS on Android, iOS, Tablets, and Desktops.
- **Fixed Real-Time LLM Translation (`includes/I18n/Translator.php`, `assets/js/i18n.js`, `AdminMenu.php`):**
  - Replaced invalid default Gemini model (`gemini-3.5-flash-lite`) with active Google AI Studio models (`gemini-2.5-flash-lite` with automatic fallback to `gemini-2.5-flash` and `gemini-2.0-flash`) and logged exact HTTP errors to **System Logs**.
  - Added a **1-Click Test Live Translation** self-test inside **WP Admin → LLM Translation**.
  - Upgraded `EEMTS_I18N.translateDomTree()` to translate all modern executive dashboard titles, KPI captions, Identity Wall slides, filters, and modal headings automatically on language switch.
- **Actionable Notification Bell (`RestRoutes.php`, `portal-shell.php`, `state.js`):** Added a live Notification Bell icon right next to the Profile Avatar Pill powered by `GET /wp-json/eemts/v1/notifications`, alerting National Directors & leaders to pending IFW/Coordinator submissions needing review, pending restocks, missing annual Strategic Plan targets, overdue workshops, pending graduations, and missing stories with 1-click navigation.
- **Dashboard Story Tracker (`portal-shell.php`, `analytics.js`):** Replaced the right-rail Material Supply Status card with a live **Story Tracker** displaying total submitted stories, completion coverage progress bar, and a Workshop vs. Implementation story breakdown.
- **Layout & Typography Refinement (`portal-shell.php`, `eemts-portal.css`, `identity-wall.js`):**
  - Gave the **Greeting & Scope Breadcrumb** section generous breathing room above the Identity Wall.
  - Refined the **Ministry Identity Wall** with crisp `Source Serif 4` typography, centered top eyebrow badge, concise bottom-right title pill, and smooth EEI Blue-to-Muted-Green gradient while keeping all 4 pillar toggles and Prev/Pause/Next controls.
  - Moved the **Filter Bar** cleanly **below the Ministry Identity Wall** with full-width, non-truncating dropdown pills.

## [1.9.1] - 2026-12-02
### Changed — Complete Official EEI Color Palette & Tints Harmony Pass
- **Eliminated All Generic SaaS/Tailwind Colors:** Replaced every generic slate, emerald, bright teal, amber, orange, purple, and red hex across the Frontend Portal (`eemts-portal.css`), Admin Backend (`eemts-admin.css`), Charts (`analytics.js`), JS modules (`state.js`, `ui.js`, `offline-queue.js`, `stories.js`, `modals.js`), and OTP Email (`EmailTemplate.php`) with the official **EEI Communication Style Guide Palette & Tints**.
- **Official EEI Color Mapping Applied:**
  - **Main Three:** EEI Blue (`#003595` Pantone 661 C), EEI Black (`#231f20`), and White (`#ffffff`).
  - **Light Blue (`#4f87a9` Pantone 7697 C & `#edf4f8` tint):** Secondary chart trajectories, ongoing implementation states, progress gradients, and missing-story pills.
  - **Muted Green (`#81a7a1`, deep `#34635c`, soft `#eef5f4` tint):** EE Identity Wall gradient end-stop, positive completion/graduation/active/synced pills, and Implementation action accents.
  - **Gray (`#7b858b` Pantone 430 C & `#f3f5f7` / `#e4e8ec` / `#c7c8ca` / `#939598` tints):** Canvas backdrop, hairline borders, typography hierarchy, and neutral states.
  - **Gold (`#d3b337` & `#fbf6e2` tint):** Restrained strictly to Rank #1 podium/medal, 100% Strategic Plan achievement pill, and caution/pending badges.
  - **Tan (`#d2cba4` & `#f8f6ee` warm tint):** OTP email security callout box, Story Builder 4-step guiding-questions card, Scheduled lifecycle chart slice, and Rank #3 podium medal.

## [1.9.0] - 2026-12-02
### Changed — Executive Admin Backend Redesign & Separated Email/SMTP Module
- **Unified Executive WP Admin Design (`assets/css/eemts-admin.css`, `includes/Admin/AdminMenu.php`):** Redesigned the WordPress Admin backend to match the light-first EEMTS Login Screen and Dashboard aesthetic—cool-mist canvas (`#f3f5fa`), `20px` crisp white cards, EEI Blue (`#003595`) primary accents, monochrome Lucide line icons, modern `10px` rounded form controls, pill buttons, and airy spaced tables (zero cluttered `.nav-tab-wrapper` or `.widefat` defaults).
- **Organized 2-Column SaaS Settings Shell + New Admin Dashboard Overview (`tab=overview`):** Replaced wrapping horizontal tabs with a clean grouped left navigation rail (`Overview`, `Portal Setup`, `Access & Operations`, `Communication & AI`, `Monitoring`) and added a live Admin Dashboard overview with KPI tiles and quick-launch configuration cards.
- **Separated Email & SMTP Authentication (`tab=mail`) from System Health (`tab=diagnostics`):** Moved EEMTS Built-In Authenticated SMTP configuration (with 1-click presets) and Live 6-Digit OTP Delivery Testing into its own dedicated **Email & SMTP Auth** section, leaving **System Health** purely focused on database tables, PHP/MySQL versions, OpenSSL, Fileinfo, and Portal Page status.

## [1.8.3] - 2026-12-02
### Changed — Minimalist OTP Email Polish & Approved Copy
- **Updated OTP Email Copy (`includes/Mail/EmailTemplate.php`):** Implemented exact approved Evangelism Explosion subject (`Your EE Ministry Tracking System sign-in code`), badges (`FIRST-TIME ACCESS` / `AUTHORIZED LEADER`), headings (`Welcome, [Name]` / `Good to see you again, [Name]`), body text, expiration note (`Expires in 10 minutes • Single-use code`), and security notice.
- **Minimalist Executive Email Layout (`includes/Mail/EmailTemplate.php`):** Refined the email to an ultra-clean white card (`520px`, `16px` radius, `44px 40px` padding) with lighter, balanced typography (`22px` semibold heading, `14.5px` regular copy, `30px` semibold EEI Blue code on a borderless `#f3f5f8` surface), subtle security callout box, automated-message note, and hairline divider footer.

## [1.8.2] - 2026-12-02
### Changed — Executive Email Redesign & Primary Inbox Optimization
- **Redesigned OTP & Test Email Template (`includes/Mail/EmailTemplate.php`):** Replaced the heavy blue header box with a light-first executive email card matching EEMTS's Aura Login Screen and Dashboard DNA—cool-mist outer canvas (`#f3f5fa`), `20px` crisp white card (`#ffffff`) with explicit light-mode protection, soft EE Blue radial mist header, custom uploaded Ministry Logo, refined pill badge (`FIRST-TIME ACCESS` / `SIGN-IN VERIFICATION`), clean copy, easy-to-select 6-digit code pill, and quiet outside footnote.
- **Primary / Important Inbox Deliverability (`includes/Mail/SmtpMailer.php`):** Added automatic `multipart/alternative` plain-text `AltBody` alongside HTML, clean `Auto-Submitted: auto-generated` transactional headers, and concise OTP-first subject lines (`482910 is your EEMTS sign-in code`) optimized for Gmail/Outlook Primary & Important inbox placement.

## [1.8.1] - 2026-12-02
### Added & Fixed — Built-In Authenticated SMTP & Complete Mail Telemetry
- **Built-In Authenticated SMTP Engine (`includes/Mail/SmtpMailer.php`, `AdminMenu.php`):** Added native EEMTS-scoped authenticated SMTP (`phpmailer_init` applied strictly during EEMTS sends with zero conflicts on other WordPress plugins), including 1-click presets for **Gmail / Google Workspace**, **Microsoft 365**, **Brevo**, and **cPanel Domain Mail**, TLS (587) / SSL (465) encryption, and AES-256-CBC encrypted SMTP password storage (with optional `EEMTS_SMTP_PASSWORD` `wp-config.php` constant).
- **100% Real-Time Mail Logging (`SmtpMailer.php`, `SessionManager.php`, `SystemLogger.php`):** Fixed the silent-logging gap where successful or unauthenticated `wp_mail()` handoffs and Admin Test Emails did not write to `wp_eemts_system_logs`. Every OTP send, rate-limit event, and Admin Test Email now logs to **9. System Logs** (`category: mail`) with transport details, response latency, error message, and redacted PHPMailer SMTP conversation transcripts.
- **Live On-Screen SMTP Debug Transcript (`AdminMenu.php`):** Running **Send Live Test OTP Email** under **8. System Health & Diagnostics** now displays the exact transport, latency, link to **9. System Logs**, and an expandable live SMTP server transcript.

## [1.8.0] - 2026-12-01
### Added
- **Dedicated EEMTS-Only System Logs & Performance Telemetry (`includes/Logging/SystemLogger.php`, `Installer.php`, `AdminMenu.php`, `RestRoutes.php`, `state.js`):**
  - Added 17th database table `wp_eemts_system_logs` (`dbDelta()` compliant) with automatic 30-day / 5,000-row retention pruning.
  - Added **Tab 9: System Logs** in WP Admin plus an in-portal **System Logs & Performance Telemetry** viewer inside the Admin Console.
  - Tracks **Performance** (REST API response times in ms, peak memory in MB, LLM translation latency, Google Drive backup sync speed), **Errors** (`wp_mail()` failures, Drive/LLM API errors, DB sequence rollbacks, HTTP 5xx, and uncaught EEMTS frontend JS errors via `POST /logs/client`), **Cautions** (slow endpoints exceeding configurable threshold, unauthorized login attempts, 5-attempt OTP lockouts, rejected/oversized media uploads, HTTP 4xx), and **Info** events—strictly scoped to EEMTS only.
  - Added level/category/keyword filters, configurable slow-endpoint threshold & Verbose Performance Mode toggle, 1-click CSV export, Prune >30 Days, and Clear All Logs controls.

## [1.7.0] - 2026-12-01
### Added & Improved
- **Editable Nations in 4-Tier Geography (`AdminMenu.php`):** Added a one-click **Edit** button next to **Deactivate / Activate** on every nation row in `3. 4-Tier Geography`, pre-populating Continent, Region, World Nation, ISO-3, National Director Name/Email, and National Communications Coordinator Name/Email with a `Cancel Edit` control.
- **Multi-Role Access Assignment (`Installer.php`, `UserManager.php`, `RbacGuard.php`, `AdminMenu.php`, `portal-shell.php`, `state.js`):** Expanded user roles from single-select to multi-role checkboxes (WP Admin) and multi-select (Frontend Admin Console), widened `wp_eemts_users.role` to `VARCHAR(255)`, and updated `RbacGuard` to merge capabilities, highest hierarchy tier, and comms/strategic-plan permissions across all assigned roles.
- **Reliable OTP Email Delivery, Self-Test & Security Notification (`SessionManager.php`, `RestRoutes.php`, `AdminMenu.php`, `portal-shell.php`, `state.js`):**
  - Added configurable Sender Name & `From:` Email headers (`wp_mail()`), real-time `wp_mail_failed` error capture, `OTP_SENT` / `OTP_MAIL_ERROR` audit logging, and a **1-Click Send Test OTP Email** self-test in WP Admin.
  - Added a prominent **Security Notification — Unauthorized Email** alert on the login screen (HTTP `403` + `UNAUTHORIZED_LOGIN_ATTEMPT` audit log) whenever an unregistered email attempts access.
- **Separated WP Admin Tabs (`AdminMenu.php`):** Split Tab 6 cleanly into three dedicated tabs: **6. LLM Translation**, **7. Cloud Backup**, and **8. System Health & Diagnostics**.
- **First-Access vs. Returning-User Login Screen (`Installer.php`, `UserManager.php`, `SessionManager.php`, `portal-shell.php`, `state.js`):** Added `login_count` and `last_login_at` tracking so the login screen dynamically distinguishes between first-time access (`Welcome, [Name]!` + `First-Time Access` badge) and returning leaders (`Welcome back, [Name]!` + `Returning Leader` badge), with matching first-time vs. returning OTP email greetings.

## [1.6.1] - 2026-12-01
### Fixed & Added
- **Exact HFK Training Event Lifecycle (`portal-shell.php`, `modals.js`, `Installer.php`, `RestRoutes.php`, `state.js`):**
  - Updated Workshop / Clinic statuses to **`Scheduled`**, **`Confirmed`**, **`Ongoing`**, **`Completed`**, and **`Cancelled`** (with Implementation statuses **`Scheduled`**, **`Currently Ongoing`**, **`Graduated`**, **`Halted`**).
  - Enforced the **Mandatory Story Gatekeeper BEFORE Submission** (both client-side in `modals.js` and server-side in `RestRoutes.php`): moving a Workshop to **`Completed`** or an Implementation to **`Graduated`** reveals the inline 3-step Guided Story Builder directly inside the modal and blocks submission until at least 1 written story (minimum 30 words) and at least 1 photo are provided (optional separate video field; existing stories on file are preserved without overwriting Story 01).
- **Custom WordPress Admin Dashboard Icon (`AdminMenu.php`):** Replaced the generic globe dashicon with a custom Evangelism Explosion **World Fish** inline SVG icon next to **EEMTS Portal** in the WordPress Admin sidebar.
- **Updated Plugin Description (`eemts-ministry-tracker.php`, `README.txt`):** Refined the official WordPress plugin description.
- **Consistent Modal Visual Styling (`eemts-portal.css`):** Unified all modal inputs and selects with the modern `10px` rounded `#d0d5dd` border and EE Blue focus ring matching the Login Screen and Executive Dashboard.

## [1.6.0] - 2026-12-01
### Added
- **Official EE Leadership & Ministry Roles (`UserManager.php`, `RbacGuard.php`):** Seeded all 12 official EE roles (`Implementation Fieldworker (IFW)`, `Volunteer`, `Hope for Kids Coordinator`, `National Communications Coordinator`, `Regional Coordinator`, `National Director`, `Regional Director`, `Continental Communications Coordinator`, `Continental Vice President`, `Global Leader`, `President`, `Chief Communications Officer`) plus `System Administrator` and full custom-role creation.
- **Complete World Nations Catalog + Country Flags (`includes/Geography/WorldNations.php`, `AdminMenu.php`, `ui.js`, `state.js`, `analytics.js`):** Added all 202 world nations (including `DRC-East` & `DRC-West`) with ISO-2, ISO-3, E.164 dialing codes, and country flags displayed everywhere across WP Admin and the portal (dropdowns, tables, Top 3 Podium, Top 10 Leaderboard, Strategic Plan, and Profile).
- **Self-Service User Profile (`portal-shell.php`, `RestRoutes.php`, `UserManager.php`, `LocalMediaStore.php`):** Added `My Profile` modal with `finfo`-verified profile photo upload (auto-compressed client-side), First & Last Name, selectable Nation with flag, Role, Email Address, and Phone Number with selectable international country dialing code + flag.
- **4-Tier Geography Leadership Fields (`AdminMenu.php`, `JurisdictionManager.php`):** Updated `Place Nation in Region` to select from all world nations (auto-filling ISO-3 & continent) and require **National Director Name** & **Email**, plus optional **National Communications Coordinator Name** & **Email**.
- **Annual Strategic Plan Module & Live Progress Tracker (`Installer.php`, `RestRoutes.php`, `portal-shell.php`, `state.js`):** Added `wp_eemts_strategic_plans` table (16 tables total), National Director annual planned-events entry modal across all active training programs, missing-target prompt, and live 4-tier rollup progress tracker directly on the Dashboard for National Directors, Regional Directors, Continental Vice Presidents, Global Leaders, and President.
- **3-Step Guided Story Builder (`stories.js`, `modals.js`):** Automatically launches when marking a Workshop `Completed` (or via Stories button), guiding users through Step 1 (Written Testimony with 4 guiding questions + auto-compiler + word count — **Required**), Step 2 (Photo Upload with live thumbnails + auto-compression — **Required**), and Step 3 (Separate Video Upload field — **Optional**).
- **Always-Visible Live World Clock (`portal-shell.php`, `state.js`):** Displays live ticking time with timezone chip on both desktop and mobile plus a click-to-open **Global EE World Clock** popover (UTC, East/West Africa, USA HQ, Europe, Asia, Oceania).
- **Mobile-First Bottom Navigation & Low-Connectivity Mode (`eemts-portal.css`, `offline-queue.js`, `ui.js`):** Added a sticky mobile bottom navigation bar (`<= 768px`), collapsible mobile filter drawer, `44px` touch targets, automatic client-side photo compression (`1600px` JPEG) for 2G/3G networks, offline read-cache for viewing dashboards without internet, and one-click manual sync banner.

## [1.5.0] - 2026-12-01
### Changed — Unified Light-First Executive Design System Across Entire Portal
- **Unified Floating Pill Top Bar (`portal-shell.php`, `eemts-portal.css`):** Replaced stacked navbar and boxed tabs with a single clean top header featuring the EE Logo on the left, a centered floating pill capsule for primary navigation (`Dashboard`, `Workshops`, `Implementations`, `Restocks`, `Admin`), and circular monochrome line-icon controls + user avatar dropdown on the right.
- **Crisp Monochrome Line Icons (`Lucide Icons`):** Adopted uniform `1.75px`-stroke Lucide line icons across navigation, KPI cards, `↗` corner quick-action buttons, health indicators, and table actions.
- **Personal Time-Aware Greeting & Sleek Filter Pill Strip (`state.js`, `portal-shell.php`):** Added dynamic `Good morning / afternoon / evening, [Name]!` greeting paired with compact white pill filters for `Continent → Region → Nation`, `Training Program`, `Year`, and `Date Range`.
- **70/30 Executive Dashboard Hero Layout (`analytics.js`, `portal-shell.php`):**
  - Left Column (70%): 4 minimalist KPI cards + primary **12-Month Ministry Trajectory** rounded stacked bar chart (EEI Blue `#003595` & soft tint `#dce6f7`) highlighting the peak month with dual headline metrics.
  - Right Rail (30%): **Material Supply & Runway Status** progress card + interactive **15-Segment Semi-Circle SVG Gauge** (`Activation`, `Discipleship`, `Retention` switcher) with dual bottom counters (`Ongoing` vs. `Graduated`).
- **Consistent Airy Design Across All Data Tabs:** Standardized `20px`-rounded solid white containers, airy row spacing, pill inputs/buttons, and full responsiveness from `320px` mobile to `2560px` ultrawide screens.

## [1.4.0] - 2026-12-01
### Changed — Visual Redesign & Branding Customisation
- **Eliminated AI-Default Styling:** Stripped heavy colored top/left card stripes, loud yellow/gold buttons, boxy borders, and mid-page floating footers across WP Admin and the frontend portal. Replaced with refined EEI Blue (`#003595`) primary anchors, crisp white elevated surfaces, generous spacing, and Inter + Lora editorial typography.
- **Bespoke Full-Viewport Login Screen (`portal-shell.php`, `eemts-portal.css`):** Redesigned the OTP login screen with a full-height clean neutral canvas, floating language switcher, subtle EE Blue grid-mist card header, centered custom Ministry Logo, clean spacious inputs, and zero navbar/footer clutter during sign-in.
- **Refined Portal Navbar & EE Identity Wall:** Modeled the workspace top bar after the clean HFK aesthetic (solid EEI Blue bar, white logo + title, frosted glass clock pill with auto-detected timezone chip, crisp white language & user pills) and upgraded the EE Identity Wall to a smooth EE Blue-to-Teal gradient banner with translucent quote watermark, centered serif italicized quote, crisp white bottom-right label pill, and subtle 4-pillar controls (`Vision`, `Mission`, `Core Values`, `Beliefs`).
- **Full Logo, Favicon & Program Media Customisation (`AdminMenu.php`, `RestRoutes.php`, `portal-shell.php`):** Added **Tab 1: Branding & Logos** in WP Admin with native WordPress Media Library uploaders for Portal Name, Organization Name, Ministry Color Logo (Login Screen), Navbar White Logo, Browser Favicon, and per-program logos.
- **Full-Screen Responsive Layout:** Implemented a `min-height: 100vh` flex shell anchoring the footer cleanly at the bottom on ultrawide monitors while adapting seamlessly down to `320px` mobile screens.

## [1.3.2] - 2026-12-01
### Fixed
- **WordPress `dbDelta()` Activation & Upgrade Compliance (`includes/Database/Installer.php`):** Updated all 15 `CREATE TABLE` statements to enforce WordPress `dbDelta()`'s strict two-space syntax (`PRIMARY KEY  (id)`), preventing silent schema diff mismatches or `Multiple primary key defined` SQL errors during plugin re-activation or future upgrades.

## [1.3.1] - 2026-12-01
### Security
- **OTP Brute-Force Lockout (`SessionManager.php`):** Automatically invalidates the 6-digit OTP code and logs an `OTP_LOCKOUT` audit event after 5 failed verification attempts.
- **Authenticated `/translate` Endpoint (`RestRoutes.php`):** Restricted `POST /wp-json/eemts/v1/translate` to authenticated EEMTS sessions so unauthenticated traffic cannot consume Gemini/Google API quotas.
- **Nation-Scoped Story RBAC (`RestRoutes.php`):** Added strict parent-record nation verification on `GET /stories/{type}/{code}` and `DELETE /stories/media/{media_id}` to prevent cross-nation IDOR access.
- **Stored XSS Prevention (`assets/js/ui.js`, `state.js`, `analytics.js`, `stories.js`, `modals.js`):** Added `EEMTS_UI.escapeHtml()` and escaped all user-entered fields rendered into DOM tables, podiums, modals, and audit logs.
- **Binary MIME Verification & Upload Guards (`LocalMediaStore.php`):** Replaced client-trusted MIME checks with server-side `finfo` binary byte inspection + extension sanitization, and auto-wrote `.htaccess` & `index.php` execution guards inside `wp-content/uploads/eemts-stories/`.
- **Encrypted Secret Storage at Rest (`includes/Security/Crypto.php`, `AdminMenu.php`, `Translator.php`, `DriveBackupWorker.php`):** Added AES-256-CBC + HMAC-SHA256 authenticated encryption (`enc:v1:`) for Gemini/Google API keys and Google Drive Service Account JSON stored in `wp_options`, plus optional `wp-config.php` constant overrides (`EEMTS_TRANSLATE_API_KEY`, `EEMTS_DRIVE_SERVICE_JSON`).

### Added & Improved
- **Branded EEI Toast Notifications & Confirmation Modal (`assets/js/ui.js`, `portal-shell.php`):** Replaced all native browser `alert()` and `confirm()` dialogs across the entire portal.
- **25-Row Table Pagination & Column Customisation (`state.js`, `portal-shell.php`):** Added 25-row pagination controls and user-toggleable column visibility (`localStorage`) on both Workshops and Implementations tables.
- **Actionable Overdue Lifecycle Alert Banners (`state.js`, `eemts-portal.css`):** Added clickable filter pills and left-bordered row highlights for Overdue Workshops, Needs Activation, Pending Graduation, and Missing Stories.
- **Interactive Story Quality Checklist & Live Counters (`stories.js`):** Rendered the active program's 4-step WHO/WHAT/HOW/WHAT checklist, live 30-word counter badge, and live 40MB file-size meter inside the Story Manager modal.
- **WP Admin One-Click Edit & Activate/Deactivate (`AdminMenu.php`):** Added one-click Edit pre-population for Programs and Activate/Deactivate controls on Programs and Nations tables.
- **Chart.js Label Translation (`analytics.js`):** Wired chart dataset and lifecycle status labels into `EEMTS_I18N.d()`.

## [1.3.0] - 2026-12-01
### Added
- **Intelligent LLM Translation Engine (`includes/I18n/Translator.php`, `includes/Admin/AdminMenu.php`, `assets/js/i18n.js`):**
  - Added plug-and-play translation provider selection in WP Admin: **Gemini Free Tier LLM** (default `gemini-3.5-flash-lite`, configurable to `gemini-3.8-flash` or any Gemini model), **Google Cloud Translation v2**, and **Self-Hosted Ollama / OpenAI-Compatible Endpoint**.
  - Added an editable **EE Protected Terminology Glossary** and **EE LLM System Prompt** in WP Admin enforcing Evangelism Explosion program names (`Hope for Kids`, `XEE®`, `EE4G`, `FaithTalks`, `Classic EE`, `OJT`, `Teacher's Book`, `Activity Book`), EEI reverence capitalization (`God`, `Jesus`, `Holy Spirit` / `He`, `Gospel`, `Scripture`, `Word`), and regional dialect fluency (`African French` vs. `European French`, `English UK` vs. `English US`, `Swahili`, `Spanish`, `Portuguese`, `Mandarin`, and `Arabic` RTL).
  - Added one-click **Flush Translation Cache** button and live cache row counter in WP Admin Diagnostics.
  - Added zero-cost **Chrome/Edge Built-In Browser Translator API** client fallback when no server API key is configured.
- **100% Full-Portal Translation Sweep (`assets/js/i18n.js`, `assets/js/stories.js`, `assets/js/state.js`):**
  - Added non-destructive DOM tree translation (`translateDomTree()`) covering all workspace tabs, KPI cards, Health Indicators, Ministry Health Glossary modal, Add/Edit Workshop, Implementation & Restock modals, and the 21-slide EE Identity Wall while preserving original strings (`data-eemts-orig`) for instant **Show Original / Translated** toggling.
  - Wired Story Manager (`stories.js`) so submitted field testimonies display a translated reading preview in the user's selected language without altering the coordinator's original editable caption.

## [1.2.0] - 2026-12-01
### Added
- **World-Standard Core Analytics Suite (`assets/js/analytics.js`, `templates/portal-shell.php`, `assets/css/eemts-portal.css`):**
  - Upgraded to Chart.js 4.6.2 (latest stable) with a complete 5-chart executive grid: 12-Month Ministry Trajectory Area Line Chart, Implementation Lifecycle Doughnut Chart with center metric, Monthly Church Mobilization Dual Bar Chart, Crash-Proof Material Burn & Runway Doughnut Chart, and Program/Nation Impact Horizontal Bar Chart.
  - Added Global Time & Date Range Filter Bar (All Years / Year selector + Custom Start/End Date Range + quick reset) filtering tables, KPIs, Health Indicators, all 5 charts, and the Leaderboard in real time.
  - Added 6 Executive Volume KPI Cards with EEI brand icon medallions and contextual completion/coverage sub-metrics.
  - Upgraded the 4 Split-Panel Ministry Health Indicators with factual uncapped math: Church Activation + **Avg. Days-to-Launch Velocity**, Audience Discipleship Rate, Church Retention + **Primary Obstacle Keyword Classifier**, and Leader Multiplier (ROI) + **Material Efficiency Ratio**.
  - Added the interactive **Ministry Health Glossary Modal** explaining every metric formula and leadership action signal.
- **World-Standard Top 10 Performers Leaderboard:**
  - Added Top 3 Visual Podium Cards (Gold #1, Silver #2, Bronze #3) with one-click drill-down into that nation's data.
  - Added interactive Top 10 ranked table with relative score progress bars, sortable column pills, strict 0-completed-workshop exclusion, composite weighted scoring (`Churches Impl. × 100 + Ongoing × 10 + Graduated × 5 + Completed WS × 1 − Overdue Graduations × 50`), overdue red alert flags with penalty breakdown tooltips, Scoring Methodology legend, and one-click CSV export.
- **Full-System Translation Engine (Static UI + Identity Wall + Cached Dynamic Data Translation):**
  - Added `wp_eemts_translation_cache` database table and `POST /wp-json/eemts/v1/translate` endpoint with configurable Google Cloud Translation API integration in WP Admin.
  - Expanded 9-locale static dictionary across all portal labels, analytics headings, modals, and status badges, plus non-destructive dynamic translation for user-entered text (hosts, churches, locations, testimonies, halt/cancel reasons) with a **"Show Original / Translated"** toggle.

### Changed
- **Mandatory 6-Digit Email OTP Access Only:** Eliminated signup and removed WordPress auto-login bypass on the frontend portal. Only authorized users granted access by leadership can request and verify a 6-digit security code sent to their registered email (with rate-limiting and 8-hour HttpOnly session cookies).
- **Removed `"EE. It works!"`** across the portal navbar, portal footer, WP Admin header, and OTP email templates.

## [1.1.0] - 2026-12-01
### Added
- Complete Add/Edit Workshop and Implementation modals (`assets/js/modals.js`) wired to per-program custom material names, books-per-trainee ratios, dynamic category terminology (`Children`, `Teens & Youth`, `Adult`), date/trainee validation, and graduation semester continuation.
- Complete Request Restock modal and Logistics Restock Approval Queue (`Pending Review` -> `In Production` -> `Confirmed Delivery` adding strictly to `init_qty`).
- Full in-portal Admin Console tab (manage custom roles, users, and audit logs) and comprehensive 5-tab WP Admin Customizer (`Programs & Materials`, `4-Tier Geography`, `Roles & Users`, `Inventory & Restocks`, `Drive Backup & Diagnostics`).
- Auto-creation of the full-canvas `EEMTS Ministry Portal` WordPress page on plugin activation with strict theme header/footer override.
- Built-in plugin diagnostic checks verifying tables, 4-tier geography, programs, and backup readiness.

## [1.0.11] - 2026-12-01
### Changed
- Removed Statement of Faith Preamble from the rotating EE Identity Wall.
- Presented Vision (1), Mission (1), Core Values (8), and Beliefs (11) individually (21 slides total) with an always-visible 4-pillar active indicator bar (`Vision` | `Mission` | `Core Values` | `Beliefs`), item counter badge, and italicized DNA typography.

## [1.0.10] - 2026-12-01
### Fixed
- Expanded Statement of Faith into all 11 individual beliefs verbatim from the EEI Africa Ministry Statement of Faith document.

## [1.0.9] - 2026-12-01
### Added
- Integrated official EEI Africa Ministry Core Values (all 8) and Statement of Faith into `assets/js/identity-wall.js`.

## [1.0.8] - 2026-12-01
### Changed
- Replaced generic colors with the official EEI Communication Style Guide palette (Pantone 661 C `#003595`, Light Blue `#4f87a9`, Gold `#d3b337` / `#ffe383`, Muted Green `#81a7a1`, Classic Green `#436a3d`, Slate Gray `#7b858b`), Palatino/Open Sans typography, upper-right World Fish icon, program-specific color accents, and the official slogan `EE. It works!`.

## [1.0.7] - 2026-12-01
### Added
- Theme-overriding `templates/portal-shell.php`, scoped `assets/css/eemts-portal.css`, and modular frontend JS (`i18n.js`, `state.js`, `stories.js`, `analytics.js`, `offline-queue.js`).

## [1.0.6] - 2026-12-01
### Added
- Per-program material naming and books-per-trainee ratios in `ProgramRegistry.php`.
- 4-tier per-program stock rollup endpoint (`GET /wp-json/eemts/v1/inventory`) and row-deletion endpoint (`DELETE /wp-json/eemts/v1/records/{type}/{code}`).

## [1.0.4] - 2026-12-01
### Added
- Complete `/wp-json/eemts/v1/*` REST API controller (`RestRoutes.php`) and WP Admin Customizer (`AdminMenu.php`).

## [1.0.3] - 2026-12-01
### Changed
- Upgraded geography and RBAC to a full 4-tier hierarchy (`Global -> Continent -> Region -> Nation`).
- Added primary local story storage (`LocalMediaStore.php`) and asynchronous Google Drive secondary backup (`DriveBackupWorker.php`).

## [1.0.1] - 2026-12-01
### Added
- MySQL transaction-locked sequential `CodeGenerator.php`, `JurisdictionManager.php`, 9-locale `Translator.php`, `SessionManager.php`, `RbacGuard.php`, and database-backed `UserManager.php`.

## [1.0.0] - 2026-12-01
### Added
- Initial EEMTS plugin architecture, relational `dbDelta()` database schema, 7 continents (`DRC-East` & `DRC-West` in Africa), and 14 pre-seeded EE training programs across Children, Teens & Youth, and Adult categories.
