# EEMTS 6.9.4: Industry-Grade Readiness Audit

**Date:** 2026-12-14 · **Code audited:** `master` at `1784a4f` (plugin 6.9.4) · **Earlier audit:** `AUDIT_REPORT.md` (6.9.0)

## 1. Verdict

EEMTS is close to industry grade at the code level, but not yet at the delivery and privacy level.

- **Strong:** the security basics are sound.
  - Database access has no SQL injection path.
  - Output is escaped everywhere it is rendered.
  - Sessions, tokens and secrets are handled correctly.
  - No dependency has a known vulnerability.
  - Almost every finding from the 6.9.0 audit is fixed.
- **Not yet:** three gaps stand between EEMTS and confident production use. Each is fixable in a single release.
  1. **Personal data goes to Google AI.** For non-English users, testimonies and people's names are sent to Google AI translation without a disclosure (P1-1).
  2. **Privileged accounts lack strong sign-in.** Admin and Global accounts can be protected by nothing more than a 4-digit PIN (P1-2).
  3. **Checks are manual.** Nothing checks a commit automatically; every gate depends on someone running it by hand (P1-3).

**Recommendation:** keep EEMTS in staging and UAT until P1-1 and P1-2 are fixed, then go live with a controlled rollout while P1-3 and the P2 items follow.

## 2. Scorecard

| Area | Rating | Basis |
|---|---|---|
| Injection (SQL) | Strong | A parser check of every `$wpdb` query found 0 unprepared queries built from user input. All `IN (…)` lists use placeholders. |
| Cross-site scripting | Strong | All PHP output is escaped. All 29 runtime `innerHTML` sites write either fixed text or escaped data. The 3 `dangerouslySetInnerHTML` uses render only app-generated SVG or static text. |
| Authentication and sessions | Good | PINs are hashed with `password_hash`. Tokens come from `random_bytes` and are stored hashed. Cookies are HttpOnly and Secure. CSRF tokens are enforced on every REST write. Lockout is progressive. Weak point: P1-2. |
| Authorization (RBAC) | Good | 61 of the 76 route handlers (on 69 routes) are gated by a permission callback. The other 15 are sign-in steps plus the BI feed, which has its own key check. Nation scope is checked on record writes. One gap: P2-1. |
| Secrets and encryption | Strong | AES-256-CBC with HMAC. Every secret can be overridden from `wp-config.php`. TOTP secrets are encrypted. |
| Admin forms (WP Admin) | Strong | All 42 admin form handlers check both a nonce and a capability. |
| File uploads | Good | The file type is read from the file's bytes, the extension comes from an allowlist, and file names are random 128-bit values in a deny-all folder. Weak point: P2-8. |
| Dependencies | Strong | `npm audit` and `composer audit` report 0 vulnerabilities. CDN scripts carry SRI hashes. |
| Privacy and safeguarding | Needs work | WordPress export and erase tools are registered. Gaps: P1-1 and P2-6. |
| Browser hardening | Needs work | `nosniff`, frame and HSTS headers are set. The CSP does not limit scripts (P2-3). |
| Data integrity | Needs work | Record codes use row locks. The stock ledger and user emails are not protected against duplicates or races (P2-4, P2-5). |
| Performance and scale | Needs work | Governance data is cached. `/data` and uploads do not scale (P2-7, P2-8). |
| Reliability and operations | Needs work | System Health and logs exist. The mail queue depends on WP-Cron, and upgrades run without a lock (P2-9, P3-1). |
| Accessibility | Good | The shared modal traps focus, closes on Escape and restores focus. Form fields have a faint focus ring (P2-12). There are no automated accessibility tests. |
| Engineering and delivery | Gap | 449 JavaScript tests and 360 PHP tests exist, but nothing runs them automatically (P1-3). There is no static analysis or browser end-to-end testing (P2-10, P2-11). |
| Packaging and release | Strong | The ZIP builder self-checks its output, the icon check blocks bad icons, and version numbers are bumped in lockstep. |

## 3. P1: fix before production

### P1-1 · Personal data and testimonies sent to Google AI on language switch
- **Where:**
  - `frontend/src/runtime/i18n.ts:202-239`: `translateDomTree` collects `.eemts-wall-text` (story wall text), `.eemts-card-sub` (requester names and notes) and card titles.
  - `frontend/src/runtime/state.ts:1567-1575`: `translateActiveRecords` adds host churches, locations and halt reasons.
  - Both go through `includes/Api/RestRoutes.php:750` to `includes/I18n/Translator.php:1149`, which calls Gemini or Google Translate.
- **Problem:**
  - Every user who picks a language other than English sends testimonies, people's names and record details to Google's AI services.
  - The translations are then stored in `eemts_translation_cache`.
  - Stories fall under the Child Safeguarding policy.
  - The privacy policy and the user's consent do not cover this processing.
- **Fix:**
  - Translate interface text only: the dictionary, headings and labels. Never send record or story content.
  - If translating content is wanted, make it a per-user opt-in with a clear notice. Update `docs/PRIVACY-AND-TERMS.md` and use a Google service covered by a data processing agreement.
  - Purge content entries from `eemts_translation_cache`.

### P1-2 · Privileged accounts can rely on a 4-digit PIN alone
- **Where:**
  - `includes/Auth/UserManager.php:716, 763`: PINs must be exactly 4 digits.
  - 2FA (TOTP) is optional for every role. No code requires it.
- **Problem:**
  - Admin, Global and Continent accounts and user managers can see and change the whole ministry's data.
  - Progressive lockout limits online guessing to about 15 tries a day, but a stolen or shared PIN is still a complete login.
  - Industry practice for these roles is mandatory multi-factor authentication.
- **Fix:**
  - Require TOTP or a passkey for System Administrators, Global and Continent roles, and anyone who can manage users. Prompt them to enrol at next sign-in.
  - Consider 6-digit PINs for all users.

### P1-3 · No automated checks on commits
- **Where:** the repository has no CI configuration. `npm run check`, `vendor/bin/phpunit` and `composer build:zip` run only when someone remembers to run them.
- **Problem:**
  - Commits reach `main` unchecked, and so far every release has depended on someone running the gates by hand.
  - The broken 6.9.3 ZIP that failed in WordPress is the kind of problem an automated pipeline catches.
- **Fix:**
  - Add a GitHub Actions workflow on push and pull request to `main`: `npm ci`, `npm run check`, `composer install`, `vendor/bin/phpunit`, then `composer build:zip`, keeping the ZIP as a build artifact.
  - Turn on branch protection so `main` only accepts changes that pass.

## 4. P2: fix in the next releases

| ID | Where | Problem | Fix |
|---|---|---|---|
| P2-1 | `RestRoutes.php:6038-6085` `handle_toggle_featured_story` | Any user who can enter records, or any leader or comms user, can add or remove featured stories on **any** scope: another nation, a continent, or global. `scopeType` is not validated and the change is not audited. Only stories within that scope are shown, so nothing leaks, but other scopes' pages can be altered. | Allow only `can_manage_governance_scope()` or comms users within that scope. Validate `scopeType`, check that the story belongs to the scope, and write an audit entry. |
| P2-2 | `RestRoutes.php:750` (`/translate`), media upload, bug report, Drive sync | Only sign-in routes are rate-limited. Any signed-in user can drive unlimited paid Gemini or Translate calls (150 strings per call) and repeated 40 MB uploads. | Add per-user rate limits and a daily translation budget. Alert admins when the budget is reached. |
| P2-3 | `templates/portal-shell.php:26` | The CSP sets only `frame-ancestors`, `object-src` and `base-uri`. It has no `script-src`, so it gives no protection against injected scripts. | Add `script-src 'self'` with a nonce for the inline boot scripts, plus `connect-src` and `img-src` allowlists. Self-hosting Chart.js and fonts (P3-6) makes this simpler. |
| P2-4 | `RestRoutes.php:2148` `credit_inventory_qty`; `Installer.php:552` | Stock credits read the quantity, add to it in PHP and write it back, so two approvals at the same moment lose one update. The inventory table has no unique key on (nation, program, language, material type), so duplicate stock lines can appear. | Deduplicate, then add a `UNIQUE KEY`. Use `INSERT … ON DUPLICATE KEY UPDATE init_qty = init_qty + %d`. |
| P2-5 | `Installer.php:383` (`eemts_users`), `:825` (`eemts_user_passkeys`) | `email` has an index but not a unique one, so two accounts can share an email and sign-in becomes ambiguous. `credential_id` is not unique either; code prevents rebinding, but the database does not. | Run a deduplication migration, then add `UNIQUE KEY email` and `UNIQUE KEY credential_id`. |
| P2-6 | Daily maintenance (`Installer::run_daily_maintenance`); `SystemLogger.php:19` | System logs are pruned after 30 days, but **audit logs** and the **mail log** (recipient addresses, subjects) are never pruned. | Add configurable retention, for example 365 days for audit and 90 days for mail, and state it in the privacy policy. |
| P2-7 | `RestRoutes.php:1437-1650` `handle_get_data` | It runs `SELECT w.*` and `i.*` over every record in scope, including large JSON columns, then pages the results in PHP (`:1641`). Response time and memory grow with total data, and Global users load everything. | Page in SQL with `LIMIT`/`OFFSET`, add a default year window, and select only the columns the screens use. |
| P2-8 | `LocalMediaStore.php:14, 374` | Uploads of up to 40 MB arrive as base64 inside JSON, so peak memory is about 3–4 times the file size. Videos fail on typical shared hosting. | Use `multipart/form-data` (`get_file_params()`) or chunked uploads. |
| P2-9 | `SmtpMailer.php:47-48`; `DriveBackupWorker.php:30, 46` | The mail queue (every 5 minutes) and Drive jobs run on WP-Cron, which only fires when the site gets visits. On quiet sites, queued email and backups are delayed. | Document a real server cron (`DISABLE_WP_CRON` plus a system cron) in `docs/ADMIN-GUIDE.md`. Show a System Health warning when queued mail is more than 15 minutes old. |
| P2-10 | Tooling; `frontend/src/runtime/state.ts:1` | There is no PHPStan, PHPCS (WordPress Coding Standards) or ESLint. `state.ts` (2,795 lines, the core portal state) starts with `// @ts-nocheck`, so strict TypeScript skips it. | Add PHPStan (level 5 or higher with WordPress stubs), PHPCS-WPCS and ESLint to CI. Remove `@ts-nocheck` in stages. |
| P2-11 | `frontend/tests/` (jsdom only) | No test runs in a real browser against WordPress. Sign-in, the welcome screen, forms, offline sync and the PWA are verified only by hand, using the tester checklist. | Add a small Playwright suite on `wp-env`: sign in, create a record, the offline queue, then sign out. Run it in CI. |
| P2-12 | `assets/css/eemts-portal.css:3326-3331, 4312-4317` | The keyboard focus ring on inputs, selects and textareas is `rgba(123,133,139,.28)`, about 1.4:1 contrast on white. WCAG 1.4.11 needs 3:1, so keyboard users can barely see which field is active. | Use a ring of at least 3:1, for example `0 0 0 2px var(--ee-muted)`, in both light and dark mode. |

## 5. P3: improve over time

| ID | Where | Issue | Recommendation |
|---|---|---|---|
| P3-1 | `Installer.php:32-55` `maybe_upgrade` | After every version bump, migrations run inside an ordinary user request, with no lock, so concurrent requests can run them twice. | Take a short transient or `GET_LOCK` lock, and run heavy steps (media deduplication) in cron. |
| P3-2 | `RestRoutes.php` (6,210 lines), `AdminMenu.php` (6,565 lines), `eemts-portal.css` (7,111 lines, 656 `!important`) | Very large files make review and safe changes hard. `AdminMenu.php:192-196` still loads users, programs and the tree for every admin tab. | Split routes by domain and admin tabs into partials, load each tab's data inside that tab, and set an `!important` budget. |
| P3-3 | `eemts-ministry-tracker.php:5`; `README.txt:5` | The plugin description still advertises "6-digit OTP security", which was retired. "Tested up to: 6.7" is out of date. | Update both on the next release. |
| P3-4 | Activation | Multisite is not handled: network activation creates tables only for the main site. | Block network activation with a clear message, or document single-site only. |
| P3-5 | `SessionManager.php:1070` | Google sign-in accepts any verified `@eeworks.org` email even when Google's `hd` (Workspace domain) claim is missing. | Require `hd === 'eeworks.org'`. |
| P3-6 | `portal-shell.php:103-105`; `AdminMenu.php:90-94`; Chart.js; flag images | Google Fonts, jsDelivr, unpkg and flagcdn are runtime dependencies. They can be slow or blocked in some regions and they receive visitors' IP addresses. | Self-host Open Sans, Chart.js, Lucide and the flag images. |
| P3-7 | `Security/Crypto.php:14` | The encryption key comes from the WordPress salts. Rotating the salts silently makes the stored SMTP, Drive and translation secrets unreadable. | Support an `EEMTS_ENC_KEY` constant and add a System Health check that flags secrets it can't decrypt. |
| P3-8 | `RestRoutes.php:6156` | The webhook signature covers the body but has no timestamp, so a captured call can be replayed. | Sign `timestamp.body` and send `X-EEMTS-Timestamp`. |
| P3-9 | `assets/react/` | About 150 KB gzipped loads before the first screen (`shared-core` 72 KB plus `vendor-react` 67 KB), out of 269 KB in total. That is acceptable but heavy on 3G. | Split `shared-core` by screen and keep the sign-in path minimal. |
| P3-10 | `frontend/src` | 156 form fields, of which about 100 have an explicit label link or `aria-label`. There are no automated accessibility checks. | Add `axe-core` checks to the component tests, then fix the fields it reports. |

## 6. Status of the 6.9.0 audit findings

| Finding | Status |
|---|---|
| SEC-01 passkey bypass, SEC-02 privilege escalation, BUG-01, BUG-02 | Fixed in 6.9.1 |
| SEC-04 object authorization, SEC-05 public media, SEC-06 token and CSRF | Fixed (scope checks, private media route, in-memory token plus CSRF header) |
| SEC-07 to SEC-12 | Fixed (TOTP encrypted, SRI, escaping, logout purge, Sheet fetch admin-only, BI key header-only) |
| SEC-13 `__return_true` routes | Resolved: the 15 remaining are sign-in steps plus BI, which checks its key |
| SEC-03 PIN guessing | Partly fixed (progressive lockout, no enumeration). 4-digit PIN remains: see P1-2 |
| PERF-01, 02, 04, 05 | Fixed (context cache, sessions table, governance cache, grouped queries) |
| PERF-06 email index | Partly fixed (lowercase lookups). Not unique: see P2-5 |
| PERF-03 `/data`, PERF-07 base64 uploads | Open: see P2-7, P2-8 |
| PERF-08 admin loads all tabs | Open: see P3-2 |
| UX-01 focus, UX-02 labels | Partly fixed (focus visible, more labels). See P2-12, P3-10 |
| UX-03 modals, UX-04 inline errors | Fixed by the shared React `Modal` and field errors (`aria-invalid` in 22 places) |
| CS-01 large files, UX-06 CSS overrides | Open: see P3-2 |
| CS-02 role-name inference | Partly fixed (admin from capability only) |
| CS-03 build gate, CS-04 no tests | Fixed (Vite build, 449 JavaScript and 360 PHP tests). Automation open: see P1-3 |
| CS-05 stale README, CS-07 crypto fallback | Partly fixed. See P3-3, P3-7 |
| UX-05 touch targets | Not re-checked in this audit |

## 7. Suggested order

1. **6.9.5, before going live:** P1-1, P1-2, P2-1, P2-12, P3-3.
2. **In parallel, no release needed:** P1-3 (CI and branch protection), then P2-10 and P2-11 inside CI.
3. **6.10:** P2-2 through P2-9.
4. **Ongoing:** P3 items, starting with P3-1, P3-6 and P3-7.

## 8. Method and limits

- **Checked:**
  - Static review of all 25,556 lines of plugin PHP and 29,943 lines of TypeScript, with parser-based scans of SQL calls, PHP output, admin form handlers and REST permission callbacks.
  - Targeted reading of sign-in, RBAC, upload, crypto, privacy, schema and data-flow code.
  - `npm audit` and `composer audit`.
  - Bundle size measurement.
  - Re-checking the 6.9.0 findings.
- **Not done:**
  - A live penetration test.
  - Load testing.
  - Testing on a real WordPress site or in a browser.
  - Checking colour contrast beyond the focus ring.
  - Legal review of the privacy terms.

  The tester checklist covers the manual browser pass. A load test is advisable before national rollouts.
