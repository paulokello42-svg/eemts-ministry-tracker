# EEMTS v6.9.0 — Security, Performance, Structure & UI/UX Audit

**Scope:** `eemts-ministry-tracker/` at commit `f48a584`. This is a static review of all PHP (about 18k lines), JS (about 15k lines source), CSS and templates.
**Method:** code reading plus scripted scans of every REST route, `$wpdb` call, admin-post handler, `innerHTML` sink, `<label>`/`<button>`/modal and CSS focus rule.
**Not done:** no runtime or penetration testing; PHP is not installed on the audit machine. The exploit paths below are traced through code, not executed. **No code was changed.**

All paths below are relative to `eemts-ministry-tracker/`.

---

## 1. Summary

| Priority | Meaning | Count |
|---|---|---|
| **P0 — Critical** | Fix before the next deploy | 3 |
| **P1 — High** | Fix in the next release | 7 |
| **P2 — Medium** | Schedule soon | 18 |
| **P3 — Low** | Hygiene and debt | 8 |

**The three P0s:**
1. **SEC-01:** passkey ("Fingerprint / Face ID") login never verifies a cryptographic signature. Anyone who knows the email of a user with a registered passkey can sign in as that user.
2. **SEC-02:** continental admins and custom user-manager roles can escalate to System Administrator, and can overwrite any existing user record.
3. **BUG-01:** `assets/js/state.js` and the shipped `state.min.js` contain a `SyntaxError`, so the portal's boot script does not run.

**What is already solid:**
- **SQL:** every dynamic SQL value goes through `$wpdb->prepare()`, and `IN (...)` lists use generated placeholders.
- **Admin forms:** all 40 working `admin_post_*` handlers check both `current_user_can('manage_options')` and a nonce.
- **Uploads:** checked with `finfo` against a strict MIME allowlist, with `.htaccess` and `index.php` guards.
- **Stored secrets:** encrypted with AES-256-CBC plus an encrypt-then-MAC check.
- **Sessions:** tokens are stored only as hashes, in an HttpOnly cookie.
- **Security headers:** the portal sends `X-Frame-Options`, `frame-ancestors`, HSTS and `nosniff`.
- **2FA and PINs:** TOTP has replay protection, and weak PINs are rejected.
- **PHP output:** escaping in templates and admin is consistent.
- **Responsive tables:** every portal table and 11 of 12 admin tables are wrapped for horizontal scroll.
- **DOM IDs:** no duplicates, and all 579 `getElementById` references resolve.

---

## 2. P0 — Critical

### SEC-01 · Passkey login accepts forged assertions (authentication bypass)
- **Where:**
  - `includes/Auth/SessionManager.php:490-536` (`verify_webauthn_assertion`)
  - `includes/Auth/UserManager.php:770-833` (`evaluate_passkey_assertion`)
  - `includes/Api/RestRoutes.php:837-843`
- **Problem:** The server only checks four things:
  1. The `clientDataJSON` that the client sends has `type: webauthn.get`.
  2. It contains a challenge the server issued.
  3. Its `origin` starts with the site host.
  4. The `credentialId` exists in `eemts_user_passkeys`.

  It never receives or checks `authenticatorData` or `signature`, and the stored `public_key` is never used. Every one of those inputs can be produced without the user's device:
  - `POST /auth/login/initiate` (public) returns `passkeyCredentialIds` for any registered email (`SessionManager.php:241-248`).
  - `POST /auth/passkey/challenge` (public) returns a fresh challenge.
  - `clientDataJSON` is plain base64 JSON that anyone can write.
- **Impact:** Full account takeover of any user who has a passkey and **no TOTP**. The "discrepancy" check only asks for TOTP if TOTP is already enabled (`SessionManager.php:520-533`). Admin and Global accounts are included.
- **Fix:**
  1. Short term: disable `/auth/passkey/verify` (return 410) and hide the biometric button until the fix ships.
  2. Implement real WebAuthn verification:
     - Store the COSE public key at registration, and verify the attestation, or at minimum parse `attestationObject` server-side instead of trusting a client-supplied `publicKey`.
     - On login, verify `signature` over `authenticatorData || SHA-256(clientDataJSON)` with that key (`openssl_verify`).
     - Check that the `rpIdHash` matches the site and that the user-present/user-verified flags are set.
     - Enforce that `signCount` only increases.

     A vetted library is safer than hand-rolled code, for example `web-auth/webauthn-lib` or `lbuchs/WebAuthn` vendored under `includes/`.
  3. Stop returning credential IDs from `/auth/login/initiate` before the PIN step, or return them only together with the challenge.
  4. Compare origins exactly (`hash_equals($expected_origin, $origin)`), not with a `stripos` prefix match: `https://site.org.evil.com` currently passes (`SessionManager.php:507-511`).

### SEC-02 · Privilege escalation through user and role management
- **Where:**
  - `includes/Api/RestRoutes.php:3340-3375` (`handle_save_user`) and `3409-3418` (`handle_create_role`)
  - `includes/Api/RestRoutes.php:608-615` (`require_user_manager`)
  - `includes/Auth/UserManager.php:117-179` and `250-383`
  - `includes/Auth/RbacGuard.php:216-218`
- **Problem:** Admin status comes from matching substrings in role *names*: `global admin`, `system admin`, or exactly `administrator`. The continental restriction in `handle_save_user` only rejects role strings containing `global`, `system admin` or `president`. That leaves four escalation paths:
  1. **Exact role name:** a continental admin can assign the role `Administrator`. It passes the blacklist, and `RbacGuard` turns it into `isAdmin = true`. `upsert_user` never checks that the role exists.
  2. **Custom roles:** `create_role` only needs `require_user_manager`, with no ceiling on `scope_level` or capabilities. It can create a global-scope role with every capability, or **overwrite an existing role's capabilities**, because a matching slug triggers an `UPDATE`.
  3. **Overwriting existing users:** `upsert_user` matches on email and overwrites the existing row. The continental check validates only the *new* scope, not who the target user currently is, so a continental admin can rewrite a Global admin's record or reactivate users.
  4. **Custom-role managers:** `require_user_manager` also passes for any user whose custom role has `can_manage_users = true`. For those users `isContinentalCommsOrAdmin` is false, so **none** of the continental restrictions in `handle_save_user`/`handle_delete_user` apply.
- **Impact:** Any continental admin, or any holder of a custom role with `can_manage_users`, can become a System Administrator. That gives full data access, user control, and the ability to delete data.
- **Fix:**
  - Decide admin and scope from structured fields (`is_system` roles, a `capabilities_json` flag, `scope_level`), never from substrings of role names.
  - In `upsert_user`, reject role names that don't exist.
  - Enforce a "no granting above yourself" rule on scope rank, capabilities, and the target user's *current* scope.
  - Restrict `create_role` (and role overwrites) to `isAdmin`, and block edits to `is_system` roles.
  - Remove the `capabilities['can_manage_users']` shortcut from `require_user_manager`, or apply the same ceiling checks to it.
  - Ignore the client-supplied `is_comms` field unless the actor is an admin.

### BUG-01 · `state.js` / `state.min.js` fail to parse
- **Where:** `assets/js/state.js:4598` and `:4731`: `const bindCollapsibleSection` is declared twice in the same scope. The same error is in `state.min.js`.
- **Impact:** `node --check` reports `SyntaxError: Identifier 'bindCollapsibleSection' has already been declared`. Browsers reject the whole script, so the boot orchestrator (login wiring, workspace, tables, filters) never runs and users see only the 6-second watchdog fallback.
- **Fix:** Merge the two definitions into one, regenerate `state.min.js`, and add `node --check` over every `assets/js/*.js` file as a release gate (see CS-04).

---

## 3. P1 — High

### SEC-03 · 4-digit PIN guessing, lockout abuse and account enumeration
- **Where:**
  - `includes/Auth/SessionManager.php:206-215` (IP limiter) and `277-320` (PIN login)
  - `SessionManager.php:217-252` (`initiate_login`)
- **Problem:**
  - **Guessable PIN:** there are only 10,000 PINs. Each account allows 5 attempts per 15 minutes, which is about 480 guesses a day, so a targeted account has roughly a 50% chance of falling in about 10 days. A single correct guess is a full login whenever TOTP is off.
  - **Lockout abuse:** the same per-account lockout lets anyone lock out any user, including admins, indefinitely.
  - **Shared IP limit behind a proxy:** the IP limiter keys on `REMOTE_ADDR`. Behind Cloudflare or another reverse proxy, all users share one edge IP, so the limit becomes site-wide.
  - **Account enumeration:** `/auth/login/initiate` tells an unregistered email apart from a registered one ("not registered"). For registered users it also returns `firstName`, `hasPasskey`, `totpEnabled` and passkey credential IDs.
- **Fix:**
  - Require TOTP or a passkey for Admin, Global and Continental roles, or move to a 6-digit PIN.
  - Add a per-account daily cap that escalates to an email-link reset.
  - Make lockout progressive (exponential backoff) rather than a hard lock that anyone can trigger.
  - Read the real client IP from a trusted, configurable header.
  - Return the same response for registered and unregistered emails, and send credential IDs only together with the challenge.

### SEC-04 · Missing object-level authorization on story and Drive endpoints
- **Where:** `includes/Api/RestRoutes.php`:
  - `2936` `handle_sync_story_drive`: any authenticated user, any record, any nation.
  - `2869` `handle_sync_all_stories_drive`: any authenticated user starts a sync across up to 600 stories, with one `COUNT(*)` query per story plus Google Drive API calls.
  - `3297` `handle_toggle_story_archive`: checks the Comms role but not the nation scope.
- **Impact:** Users can act on, or overload, records outside their jurisdiction, and the sync-all route is an easy resource-exhaustion vector.
- **Fix:** Look up the record's nation and check it with `RbacGuard::can_edit_nation()` / `collect_allowed_nations()`. Restrict sync-all to `isAdmin`/`isGlobal`, and rate-limit it.

### SEC-05 · Safeguarded field media is publicly reachable
- **Where:** `includes/Storage/LocalMediaStore.php:90-97` and `205-223`. Files go under `wp-content/uploads/…/{Nation}/{CODE - date}/Story-N/` with names built from `{record_code}_{time()}_{idx}_{stem}`.
- **Problem:** Story photos and videos, which may show children under the Child Safeguarding policy, are served directly by the web server. Only `Options -Indexes` stands in the way. Record codes appear throughout the UI and the timestamps can be guessed, and nginx ignores `.htaccess` entirely.
- **Fix:**
  - Store media outside the web root, or in a deny-all directory.
  - Serve it through an authenticated, scope-checked REST or `template_redirect` endpoint, or use random 128-bit filenames at minimum.
  - Honor `consent = no` by never exposing those files.

### SEC-06 · Session token readable by JS, and no CSRF token
- **Where:** `assets/js/state.js:189-211`, `governance-hub.js:168` and `stories.js:306` store the token in `localStorage.eemts_session_token`. `SessionManager.php:28-36` accepts it as an `X-EEMTS-Session` header.
- **Problem:**
  - **Readable token:** the HttpOnly cookie is undermined because the same bearer token sits in `localStorage`, where any XSS can steal it (see SEC-09).
  - **No CSRF check:** the only CSRF defense is `SameSite=Lax`. The `X-WP-Nonce` the client sends is never verified for EEMTS auth, and sibling subdomains count as "same-site".
- **Fix:**
  - Rely on the HttpOnly cookie alone. If the header fallback must stay for proxies that strip cookies, keep the token in memory only.
  - For state-changing routes, require a custom header or a per-session CSRF token that the server verifies, for example an HMAC of the session hash.

### BUG-02 · Missing `post_probe_smtp` handler
- **Where:** `includes/Admin/AdminMenu.php:63` hooks `admin_post_eemts_probe_smtp` to `[__CLASS__, 'post_probe_smtp']`, but that method doesn't exist. The form that posts to it is at `:2082`.
- **Impact:** Clicking "Probe SMTP" in WP Admin causes a fatal `TypeError` (invalid callback).
- **Fix:** Add the handler (capability check, nonce check, then `SmtpMailer::probe_smtp_endpoint()` at `SmtpMailer.php:110`, then redirect with the result), or remove the form and the hook.

### UX-01 · No visible keyboard focus on form fields (WCAG 2.4.7)
- **Where:**
  - `assets/css/eemts-portal.css:4044-4051` adds a `:focus-visible` outline, but `:5708`, `:8033` and `:8172` then force `outline: none; box-shadow: none; border-color: neutral !important` on every `input`, `select` and `textarea`, including `:focus-visible`.
  - `assets/css/eemts-admin.css:886` does the same for admin screens.
- **Impact:** Keyboard and switch users can't see which field is active in the portal or the admin. This fails WCAG 2.4.7 (Focus Visible, Level AA).
- **Note:** CLAUDE.md §3B.2 *mandates* this styling, so fixing it requires amending that rule. That decision belongs to the project owner.
- **Recommended amendment:** keep `:focus` (mouse) neutral, but on `:focus-visible` show a brand-neutral ring, for example `box-shadow: 0 0 0 3px rgba(123,133,139,.35)` in light mode and a slate ring in dark mode. That still honors "no solid blue focus border".

### UX-02 · Form labels not linked to their fields
- **Where:**
  - `templates/portal-shell.php`: 143 `<label>` elements, only 9 with `for=`.
  - `includes/Admin/AdminMenu.php`: 102 labels, only 19 with `for=`.
  - Examples: `ws-search` and `ws-status-filter` (portal), and the program material inputs at `AdminMenu.php:983-986`.
- **Impact:** Screen readers announce most fields with no name, and clicking a label doesn't focus its field.
- **Fix:** Add `for`/`id` pairs, or `aria-label` on filter and search controls that have no visible label. Each field in a composite row needs its own label.

---

## 4. P2 — Medium

### Security
| ID | Where | Issue | Fix |
|---|---|---|---|
| SEC-07 | `includes/Auth/UserManager.php:914-945` | TOTP secrets are stored in plaintext in `eemts_users.totp_secret`. | Wrap them with `Crypto::encrypt()`/`decrypt()`, and migrate existing rows in `maybe_upgrade`. |
| SEC-08 | `templates/portal-shell.php:65-66, 2555-2557`, `AdminMenu.php:78-81` | Bootstrap, Chart.js and Lucide load from jsDelivr/unpkg without Subresource Integrity (`integrity` hashes), so a compromised CDN gets full access to the portal. | Add `integrity` + `crossorigin="anonymous"`, or bundle the libraries locally. Also add a `script-src` allowlist to the CSP. |
| SEC-09 | `assets/js/state.js:426, 442, 512, 1775`, `analytics.js:195` | Continent, region, program and **role names** are inserted into `<option>` HTML without escaping. `sanitize_text_field` strips tags but keeps quotes, so a crafted role name can break out of the attribute. The `esc` fallback in `analytics.js` returns raw strings. | Use `EEMTS_UI.escapeHtml` everywhere, or build options with `new Option(text, value)`. |
| SEC-10 | `assets/js/state.js:3976-3980`, `includes/Pwa/PwaHandler.php:250-262` | Logout clears the token *before* calling `/auth/logout`, so on cookie-stripping proxies the server session survives. The service-worker API cache (`/data`, `/governance`, `/inventory`) and the IndexedDB read cache are not purged, so data remains on shared devices. | Call logout first, then clear `caches` entries whose names start with `eemts-api`, plus the IndexedDB stores. |
| SEC-11 | `includes/Api/RestRoutes.php:561-606` | `fetch-gsheet` attaches the Drive **service-account** bearer token to any sheet ID a user manager supplies, so they can read any sheet shared with the service account. | Use an allowlist of sheet IDs, or fetch without the token. Restrict the route to admins. |
| SEC-12 | `includes/Api/RestRoutes.php:5768-5771` | The BI key is accepted as the `?bi_key=` query parameter, so it leaks into access logs and browser history. | Accept the header only. |
| SEC-13 | `includes/Api/RestRoutes.php:62-203` | 24 routes use `__return_true` and authenticate inside the handler. That is correct today, but one forgotten check becomes a vulnerability. | Give each route a real `permission_callback`. Keep `__return_true` only for genuine pre-auth routes. |

### Performance
| ID | Where | Issue | Fix |
|---|---|---|---|
| PERF-01 | `includes/Auth/RbacGuard.php:25+`, `RestRoutes.php:550, 608, 615` | `build_context_for_email()` runs **at least twice per request** (permission callback, then `current_context()`). Each run loads every nation, zone, church and role row. | Memoize per request in a static array keyed by email, and cache the geography tree in a transient that is cleared on admin edits. |
| PERF-02 | `includes/Auth/SessionManager.php:42-61` | All sessions (up to 500) live in **one** option that is rewritten every 60 seconds per active user. That means heavy write load, and lost updates under concurrency, which silently drop sessions. | Store one row per session in a `wp_eemts_sessions` table (token_hash PK, email, expires_at) or in transients only, with cleanup in daily cron. |
| PERF-03 | `includes/Api/RestRoutes.php:1293-1497` | `/data` returns **every** workshop and implementation in scope (`SELECT w.*`, `i.*`, including LONGTEXT JSON columns) with no year window or paging. Line 1358 counts stories across the whole table on every call. | Select only the columns you need, add a year window and pagination, and scope the story counts to the codes returned. |
| PERF-04 | `RestRoutes.php:4607-5517` | `/governance` makes about 55 `$wpdb` calls and caches nothing. | Cache it per scope in a transient (5–10 minutes) and clear it on writes. |
| PERF-05 | `RestRoutes.php:1555-1566, 2891, 3046, 4011-4015` | N+1 queries: 4 aggregate queries per program in inventory, a `COUNT(*)` per story in sync-all and get-story, and per-nation lookups in notifications. | Use `GROUP BY program_id, material_type` or `GROUP BY story_id` and join the results in PHP. |
| PERF-06 | `includes/Database/Installer.php:311, 329, 364`, about 21 `LOWER(email)` lookups | `eemts_users.email` is not `UNIQUE`, and `LOWER(email) = %s` can't use the index. `workshops.church_id` and `implementations.church_id` have no index (church profile query at `RestRoutes.php:1180-1200`). `SHOW TABLES LIKE` runs on every passkey or log call. | Normalize emails to lowercase on write, use `UNIQUE KEY email`, and query `email = %s`. Add `KEY church_id` to both tables. Drop the per-call `SHOW TABLES` checks, because `maybe_upgrade` already guarantees the schema. |
| PERF-07 | `includes/Storage/LocalMediaStore.php:13, 76-83` | Uploads of up to 40 MB arrive as base64 inside JSON. Peak memory is roughly 3–4× the file size (raw body, decoded array, binary), so shared hosts hit `memory_limit` on video. | Use `multipart/form-data` with `$request->get_file_params()`, or chunked uploads. |
| PERF-08 | `includes/Admin/AdminMenu.php:149-200` | The admin page loads users, programs, the tree, zones, mail logs and log stats for **every** tab, though only one tab renders. | Load data inside each tab's branch. |

### UI/UX
| ID | Where | Issue | Fix |
|---|---|---|---|
| UX-03 | `templates/portal-shell.php` (26 modals) | Only 2 of 26 modals have `aria-labelledby`. Nine `btn-close` buttons (lines 1484, 1682, 1963, 2015, 2067, 2091, 2150, 2385, 2453) have no `aria-label`. | Add `aria-labelledby="<title id>"` to each modal and `aria-label="Close"` to each close button. |
| UX-04 | `assets/js/*.js` | Form errors appear almost only in toasts: 70 error toasts, but just 5 uses of `is-invalid`, `invalid-feedback` or `aria-invalid` in total. `governance-hub.js` and `calendar-hub.js` submit without "Saving…" states. This misses CLAUDE.md §8A.1. | Add a shared `EEMTS_UI.fieldError(input, msg)` helper (sets `is-invalid`, `aria-invalid`, `aria-describedby`, and an inline message) and a `withSubmitLock(btn, label, fn)` helper, then adopt them form by form. |
| UX-05 | `assets/css/eemts-portal.css` | 13 interactive controls are smaller than the 44 px touch target CLAUDE.md requires: `.eemts-ev-dot-btn` 7×7, `.eemts-nd-btn-avatar` 22×22, `.eemts-cmd-clear-btn` 24×24, `.eemts-mic-btn`/`.eemts-gov-star-btn` 28×28, `.eemts-wall-icon-btn`/`.eemts-coach-nav-btn` 31×31, `.eemts-pin-eye-btn` 32×32, and `.eemts-icon-circle-btn` 34×34. | Keep the visual size but enlarge the hit area (padding, or a `::before` with `inset: -8px`) under `@media (pointer: coarse)`. |

---

## 5. P3 — Low and structural

| ID | Where | Issue | Recommendation |
|---|---|---|---|
| CS-01 | `RestRoutes.php` (5,808 lines), `AdminMenu.php` (6,295), `state.js` (6,053), `portal-shell.php` (2,935) | Single-file "god objects" make review, ownership and safe editing hard. The `state.js` duplicate declaration (BUG-01) is a symptom. | Split by domain: `Api/AuthRoutes`, `Api/RecordRoutes`, `Api/StoryRoutes`, `Api/GovernanceRoutes`, `Api/AdminRoutes`; admin tabs as `Admin/Tabs/*.php` partials; `state.js` into boot, auth, tables and filters scripts. Keep the IIFE/global pattern so load order stays explicit. |
| CS-02 | `RbacGuard.php:180-235`, `RestRoutes.php:3346` | Roles, comms, HFK and continental status are all inferred from role-name substrings (`strpos($r_low, 'comm')`, etc.). Renaming a role silently changes permissions. This is the root cause of SEC-02. | Move to explicit capability flags in `eemts_roles.capabilities_json`, plus one `RbacGuard::authorize($ctx, $action, $nation)` gate used by every handler. |
| CS-03 | Build process | `.min.js`/`.min.css` are produced by hand with no syntax gate, which is how BUG-01 shipped. | Add a small committed script (Node with `terser`/`csso`, or a PowerShell wrapper) that minifies and runs `node --check`, and make it Gate 5 in CLAUDE.md §7. |
| CS-04 | Tests | There are no automated tests. Auth and RBAC are the highest-risk areas. | Start with PHPUnit and WP test-suite cases for `RbacGuard::build_context_for_email`, `handle_save_user` ceilings, PIN lockout and WebAuthn verification. |
| CS-05 | `README.txt` | The README says activation creates "17 tables" (there are 27), tells users to upload `v2.7.0.zip`, and describes "6-digit OTP security" (retired). `SessionManager.php:96` has the same stale OTP docblock. | Update the README and docblocks. |
| CS-06 | `AdminMenu.php:81` | Chart.js is registered with version `'4.6.2'` but loads the `4.4.1` URL, which confuses cache-busting. | Use `'4.4.1'`. |
| CS-07 | `Security/Crypto.php:30-33` | If OpenSSL is missing, `encrypt()` silently stores plaintext. Rotating WordPress salts makes every stored secret unreadable, with no warning. | Fail loudly in the admin UI. Document salt rotation, or support an `EEMTS_ENC_KEY` constant. |
| UX-06 | `assets/css/eemts-portal.css` (8,571 lines, 770 `!important`, about 45 version-labelled override blocks) and the admin page | Each release layers a new "sweep" over the old rules instead of editing them, so specificity battles make every UI rule fragile (UX-01 is an example). The admin screen is also not wrapped in WordPress's `.wrap`, so core and plugin admin notices render out of place. | Consolidate the overrides into their component sections over time and set a budget for `!important`. Wrap admin output in `<div class="wrap eemts-adm-wrap">`. |

---

## 6. Recommended fix order

1. **Hotfix (P0):**
   - SEC-01: disable passkey verify now, then implement real verification.
   - SEC-02: role and user ceilings, plus `create_role` restricted to admins.
   - BUG-01: fix `state.js` and regenerate `state.min.js`.
   - Release as 6.9.1.
2. **Next release (P1):** BUG-02, SEC-04, SEC-03, SEC-05, SEC-06, plus UX-01 (needs the CLAUDE.md §3B.2 amendment) and UX-02.
3. **Hardening sprint (P2):**
   - First PERF-01 and PERF-02, which affect every request.
   - Then SEC-07 through SEC-13.
   - Then PERF-03 through PERF-08 and UX-03 through UX-05.
4. **Ongoing (P3):** CS-02 together with SEC-02's long-term fix, CS-03 before the next minified release, then CS-01, CS-04 and UX-06 step by step.

**Before shipping any of these fixes:** CLAUDE.md's release gate expects 65 files in the ZIP. This report sits at the repository root on purpose, so it doesn't change that count.
