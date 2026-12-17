=== EE Ministry Tracking System (EEMTS) ===
Contributors: Paul Okello
Tags: evangelism explosion, ministry tracking, analytics, leaderboard, strategic plan, inventory, pwa, llm translation
Requires at least: 6.2
Tested up to: 6.7
Requires PHP: 8.1
Stable tag: 6.14.1
License: GPLv2 or later
License URI: https://www.gnu.org/licenses/old-licenses/gpl-2.0.html

Evangelism Explosion International's strictly internal global ministry intelligence portal for tracking training workshops, local church implementations, annual strategic plans, material inventory, and field testimonies across 4 tiers (Global, Continent, Region, Nation) with PIN, Fingerprint / Face ID passkey and TOTP 2FA security, Child Safeguarding consent, installable PWA, offline low-connectivity support, and 9-language LLM translation.

== Description ==
The EE Ministry Tracking System (EEMTS) is built exclusively for internal use by Evangelism Explosion International (EEI) and its officially affiliated national, regional, and continental ministries. Access is granted strictly after manual administrative verification.

Full documentation included inside the plugin package:
* `docs/USER-GUIDE.md` — Ministry Leader Quick-Start Guide (all 12 EE leadership roles)
* `docs/ADMIN-GUIDE.md` — Administrator Deployment, Security & Governance Handbook
* `docs/PRIVACY-AND-TERMS.md` — EEI Internal Privacy Policy, Terms of Use & Child Safeguarding Policy
* `SECURITY.md` — Security Architecture & Responsible Vulnerability Reporting
* `LICENSE.txt` & `THIRD-PARTY-NOTICES.md` — GPLv2 License & Open-Source Attributions

== Installation ==
1. Upload `eemts-ministry-tracker-v6.14.1.zip` via WordPress Admin -> Plugins -> Add New -> Upload Plugin.
2. Activate the plugin. Activation creates all 34 custom database tables, seeds 7 continents, Africa regions, 202 world nations with flags, 14 EE training programs, 12 official EE leadership roles + System Administrator, and creates `/eemts-portal/`.
3. Open WordPress Admin -> EEMTS Portal to upload your logos, favicon, and 512x512 App Icon, configure Authenticated SMTP, verify LLM Translation, and manually authorize affiliated EE leaders.

== Changelog ==

= 6.14.1 =
* Google AI Studio (Gemini) Upgrade & Fix: Switched default Gemini model from retired `gemini-2.5-flash` (HTTP 404) to `gemini-3.5-flash-lite` with automatic option migration (`Installer::maybe_upgrade()` & `Translator::normalize_gemini_model()`), added Interactions API (`v1beta/interactions`) with `steps`/`outputs` parsing and `generateContent` fallback while preserving custom model overrides, daily budgets, and MySQL translation caching.
* Azure AI Translator v3.0 & Automatic Failover: Integrated Azure AI Translator v3.0 with `Crypto`-encrypted API keys, SSRF-guarded endpoint validation, `zh-Hans`/`fr-AF`/`ar` locale mapping, and bidirectional automatic failover between Google AI Studio and Azure AI Translator (without double-charging daily budgets).
* 96-Term EEI Glossary, HTML & Placeholder Preservation: Added shared token protection/restoration and verification across both Gemini and Azure engines preserving the official 96-term EEI Protected Terminology Glossary, EEI acronyms (`XEE®`, `EE4G`, `HFK`, `EEI`), event codes, URLs, format placeholders, and HTML tags/attributes.
* WP Admin & REST Diagnostics: Added primary/secondary/failover engine settings, replace-only encrypted Azure credentials, live provider diagnostics & interactive test modes (`auto`, `gemini`, `azure`, `failover`) in WP Admin (`TranslationTab.php`), and `GET /eemts/v1/admin/translation/status`.

= 6.14.0 =
* Map Card Redesign (R1): 7-continent hue + 3-tier activity shade coding (neutral light tint for 0 activity, medium tint for workshops only, full shade for workshops + active churches), WP Admin Geography (`eemts_continents` / `eemts_regions`) backend sync with `WorldNations` fallback, dashboard `dateFrom`/`dateTo` filter wiring, `Upcoming Workshops` 5th metric, clean light nation data card, improved continent buttons, and Layers popover removal.
* Minimum Story Word Count (R2): Raised mandatory story length from 30 to 60 words across frontend forms, Story Studio, backend validation, WP Admin defaults, user guide, and an idempotent `6.14.0` program config migration.
* Per-Nation Upcoming Events Cards (R3): Deterministic 12-tone pastel background tokens (light and dark mode) for nation cards in `UpcomingEventsStrip`.
* Story Export API & Key Management (R4): Read-only `GET /eemts/v1/stories/export` (`format=tree|flat`, filters, pagination, strict exclusion of drafts, unsubmitted events, and `Internal Only` / `consent_status = 'no'` stories) protected by WP Admin-managed, `Crypto`-encrypted, rotatable/revocable API keys, rate limiting, and audit logging.
* Dual Cover Stories (R5): Story magazine page displays up to 2 distinct cover stories side-by-side on desktop (stacked on mobile, graceful 1-story fallback) and omits both from the Featured and Latest grids below.
* Translation & Theme Fixes (R6–R7): Immediate reactive UI updates (including RTL `ar-SA`) when switching languages in the translation picker, and `System` default theme (Light unless OS prefers dark mode) with live OS theme tracking and Topbar/Profile sync without `localStorage` lock-in.

= 6.13.0 =
* Wave E: Mobile Story form layout fixes (`SelectField` & `fieldset` clipping resolved at 360px-430px), `+ New` -> `New Field Story` menu placement, Cover Story photo priority, Custom Fields dynamic table columns & CSV export parity, and per-trigger Web Push notification preferences + `/push/test` dispatch.
* Wave F: Real Natural Earth 110m country choropleth map (`world-countries-110m.topo.json`), 161 Admin-1 TopoJSON packs (`assets/geo/admin1/`), highest-impact default nation selection, 2-row mobile map HUD, Apache `.htaccess` shield v4 `.topo.json` exemption, and `eemts_zones.geo_code`.
* Wave G: Async chunked background job queue (`eemts_background_jobs`, `BackgroundJobRunner`) for 2,000-row keyset formula-safe CSV exports and multi-year `eemts_rollup_monthly` rebuilds with shielded export downloads and 24h expiry cleanup.
* Wave H: Adaptive `scaleMode` / thin `/bootstrap` (>5,000 scoped rows), `v2/*` keyset-paginated screens (`WorkshopsScreen`, `ImplementationsScreen`, `StoriesScreen`) and `/v2/rollups/summary` `AnalyticsScreen`, plus 1M-row `EXPLAIN` & latency benchmark (`bin/bench-million.php`).
* Wave I: Zero-Docker Playwright multi-project CI suite (`desktop-chrome`, `mobile-touch`, `pwa-capabilities`) and CI workflow updates.
* Security Hardening (SEC-1 through SEC-7): Closed nation-scope fail-open in `ScaleReadController`, story media stream/delete sub-scope & draft protections, church profile sub-scope enforcement, pinned record nation checks, SSRF/rate-limit hardening on push endpoints, shielded export downloads with CSV formula escaping, and explicit column lists on `v2` queries.
