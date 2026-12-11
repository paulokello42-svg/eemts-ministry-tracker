# UI_UX_REVIEW.md — EEMTS Screen-by-Screen UI/UX Audit & Modernization Report

**System Audited:** EE Ministry Tracking System (`eemts-ministry-tracker` `v6.8.2`)  
**Viewports Evaluated:** Desktop (`1440×900`), Tablet (`768×1024`), Mobile (`390×844` — iOS/Android PWA)  
**Themes Evaluated:** Light Mode (EEI Brand Daylight) & Dark Mode (`data-eemts-theme="dark"`)

---

## 1. Executive Summary

EEMTS `v6.8.2` delivers a cohesive, distraction-free ministry intelligence experience with strong mobile resilience (`0 ms` decoupled login bindings, IndexedDB offline queuing, `Ctrl/Cmd + K` command search, and a right-hand multi-layer inspector drawer). This audit identifies remaining usability bottlenecks, layout polish items, and targeted modernization opportunities across all 8 core screens.

---

## 2. Screen-by-Screen Findings & Recommendations

### Screen 1: Passwordless Authentication (`#eemts-auth-screen`)
* **Strengths:** Clean centered card, returning-leader greeting, 4-digit PIN auto-advance, WebAuthn Fingerprint/Face ID passkey support, Google Workspace SSO, and 15-minute TOTP 2FA with live countdown.
* **Usability Bottlenecks & Fixes:**
  * *Inline Validation:* Currently, invalid email or mismatched PIN errors render in a single top alert box (`#eemts-auth-error`). Add field-level inline error messages directly below `#eemts-otp-email`, `#eemts-login-pin-input`, and `#eemts-confirm-pin-input` with `aria-invalid="true"` and `aria-describedby`.
  * *Biometric Prompt Clarity:* When `eemts_passkey_cred_id` is stored locally, display a subtle device label (e.g., *"Touch ID / Face ID ready on this device"*) beneath the biometric button.

### Screen 2: Executive Dashboard (`#pane-analytics`)
* **Strengths:** Same-row `Filters` (left) + `Install App` / `+ New Record` (right), mobile directional sticky filter bar, 4 minimalist KPI cards, rounded stacked trajectory chart, Story Tracker, EE Story Coaching card, and Top 10 Leaderboard.
* **Usability Bottlenecks & Fixes:**
  * *Mobile Filter Drawer Density:* On `< 375px` phones, the 2-column filter grid's `Range` cell (`filter-date-from` + `filter-date-to`) can feel tight. Span `.eemts-filter-pill-range` across both columns (`grid-column: 1 / -1`) on `< 420px` screens so both date pickers have full touch width.
  * *Data-Saver Toggle Visibility:* Surface a quick **Low-Data Mode** toggle in the top utility bar or profile menu for fieldworkers on metered 2G/3G networks, deferring high-res media thumbnails until tapped.

### Screen 3: Workshops (`#pane-workshops`) & Implementations (`#pane-implementations`)
* **Strengths:** Smart alert filter pills (`Overdue`, `Missing Stories`, `Needs Activation`, `Pending Graduation`), inline status progression, search + column visibility toggles, and slide-over Record Inspector Drawer.
* **Usability Bottlenecks & Fixes:**
  * *Mobile Table Scanning:* On mobile (`< 768px`), horizontal scrolling across 8–10 columns requires extra effort to see status and quick-action buttons. Make the first column (`Code / Host / Church`) sticky-left (`position: sticky; left: 0`) inside `.table-responsive` so context stays anchored while scrolling horizontally.
  * *Form Loading & Validation:* Ensure modal submit buttons (`#ws-save-btn`, `#impl-save-btn`) show a spinner icon alongside `"Saving..."` and highlight missing required fields inline before submitting.

### Screen 4: Unified Ministry Calendar (`#pane-calendar`)
* **Strengths:** Single-row filter toolbar (`All Events`, `Workshops`, `Implementations`, `Pinned Events` + Status + Search), clickable `Today` anchor tile, unified Week/Month grid borders, borderless Agenda rows, and 1-click **Mark as Pinned** on existing events.
* **Usability Bottlenecks & Fixes:**
  * *Mobile Month Grid Readability:* On `< 576px` screens, 7-column month cells compress event titles to 3–4 characters. Automatically default mobile viewports (`< 640px`) to **Agenda** or **Week** view on initial open (while keeping **Month** selectable) for effortless thumb scanning.

### Screen 5: Nation / Region / Continent / Global Governance Hub (`#pane-restocks`)
* **Strengths:** Realistic multi-layer SVG scope emblems (Global Earth, Continental silhouette, Regional territory pins), authentic cached national flags, clickable KPI cards, Upcoming Events strip, Offered Training Programs logo strip, Jurisdiction Directory, and Board/Staff Team cards.
* **Usability Bottlenecks & Fixes:**
  * *Inline Approval Diffs:* In the HFK Restock Approval queue, display requested vs. available national stock side-by-side inside the approval card so National Directors can approve or adjust quantities in one tap without opening a separate inventory tab.

### Screen 6: Field Stories & EE Story Studio (`#pane-stories` & `#eemtsStoryModal`)
* **Strengths:** Jurisdiction-adaptive `{Scope} Stories` heading, row-aligned `Sync Drive Stories` + category pills, real submitter attribution parsed from story text files, 10 guided Story Studio archetypes, live split-screen preview, client-side photo compression, and 3-tier safeguarding consent.
* **Usability Bottlenecks & Fixes:**
  * *Translation Provenance Pill:* When a story caption is translated via the 9-language AI engine, display a subtle `"Translated (EEI Glossary Verified)"` pill next to `"Show Original"` so readers know the original testimony is preserved intact.

### Screen 7: Material Inventory & Restock Ledger
* **Strengths:** Program-by-program Teacher Book (TB) and Activity Book (AB) balances with low-stock indicators and audit trail.
* **Modernization Opportunity:** Add a visual **60-Day Stock Runway** indicator bar per program row based on scheduled upcoming classes so National Directors spot restock needs before stock hits zero.

### Screen 8: WP Admin Console (`includes/Admin/AdminMenu.php`)
* **Strengths:** Isolated `.eemts-adm-wrap` styling that avoids WordPress core CSS collisions, `27 / 27` System Health table verification, Universal Google Drive folder hierarchy verification, and BI/Webhook configuration.
* **Usability Bottlenecks & Fixes:**
  * *Inline Form Feedback:* Replace full-page redirect query notices (`?updated=1`) on settings saves with non-intrusive dismissible notices and inline validation on SMTP port, Google Drive Master Folder ID, and Webhook URL fields.

---

## 3. Prioritized Modernization Roadmap (Next Release `v6.9.0`)

| Priority | Enhancement | Target Files | Impact |
| :--- | :--- | :--- | :--- |
| **P1** | **Inline Field Validation + Spinner Submit States** across all auth & record modals | `modals.js`, `stories.js`, `state.js`, `eemts-portal.css` | Eliminates form submission ambiguity on mobile & slow connections |
| **P1** | **Sticky First Column on Mobile Tables + Full-Width Mobile Date Range Pill** | `eemts-portal.css` | Improves mobile table readability and `< 375px` filter ergonomics |
| **P2** | **User-Controlled Low-Data Mode Toggle** (defers high-res story images/videos until tapped) | `state.js`, `stories.js`, `governance-hub.js`, `portal-shell.php` | Cuts mobile data usage by ~75% in low-bandwidth regions |
| **P2** | **Mobile Calendar Smart Default (`Agenda` on `< 640px`)** | `calendar-hub.js` | Makes mobile schedule scanning immediate without horizontal scrolling |
| **P3** | **Inline Restock Quantity Diff Cards & Translation Provenance Badges** | `governance-hub.js`, `stories.js`, `i18n.js` | Faster leadership approvals and clear AI vs. human content provenance |

---

## 4. Antigravity Live Browser Walkthrough Prompt

Copy and paste the prompt below into **Antigravity** to run an interactive headless/live browser pass across every EEMTS screen and append live DOM/screenshot findings to this file:

```text
Walk through every screen of the EEMTS portal (/eemts-portal/) and WP Admin (/wp-admin/admin.php?page=eemts-dashboard) in your browser at three viewport sizes: Desktop (1440x900), Tablet (768x1024), and Mobile (390x844), testing both Light Mode and Dark Mode.

Inspect in order:
1. Login screen (Email -> PIN -> 2FA / Passkey states)
2. Executive Dashboard (Filters drawer, directional mobile sticky bar, KPIs, Trajectory chart, Story Tracker, Leaderboard)
3. Workshops & Implementations tabs (mobile table responsiveness, Record Detail Drawer, Add/Edit modal inline validation & loading states)
4. Calendar tab (Month, Week, Agenda views, Event Details modal, Mark as Pinned)
5. Nation / Region / Continent / Global Governance tab (scope emblems, real flags, Upcoming Events strip, Directory, Team)
6. Stories tab & EE Story Studio modal (search bar, Sync Drive Stories, split-screen preview, media upload)
7. WP Admin EEMTS tabs (System Health 27/27 tables, Cloud Backup Drive hierarchy)

Check every rule in CLAUDE.md (especially Section 3B Universal Prohibitions and Section 8 UI & UX Standards). Append any new visual defects, overflow issues, contrast gaps, or interaction bottlenecks with exact selectors and proposed CSS/JS fixes to UI_UX_REVIEW.md.
```
