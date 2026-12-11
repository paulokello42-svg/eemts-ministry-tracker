# Security & Data Protection Policy — EE Ministry Tracking System (EEMTS)

**Classification:** Internal Ministry Platform — Authorized Evangelism Explosion Affiliates Only  
**Organization:** Evangelism Explosion International (EEI)  
**International Headquarters:** 10 Misty Valley Parkway, Arden, NC 28704, USA  
**Security & Communications Contact:** communications@eeworks.org  

---

## 1. Strictly Internal Access Model
EEMTS is **not** a public-facing application. It is designed exclusively for individuals officially affiliated with Evangelism Explosion International (EEI) and its recognized national, regional, and continental ministries.
- **No Public Registration:** Self-signup is disabled at both the UI and REST API layers.
- **Manual Verification:** Every account must be manually verified and provisioned by an authorized System Administrator, Global Leader, or Continental Vice President (or registered as a National Director / National Communications Coordinator under 4-Tier Geography).
- **Unauthorized Attempt Logging:** Any email address not present in the EEMTS database is immediately blocked with an HTTP `403` Security Notification and recorded in `wp_eemts_audit_logs` (`UNAUTHORIZED_LOGIN_ATTEMPT`) and `wp_eemts_system_logs`.

## 2. Technical Security Controls
- **Welcome Setup Link, 4-Digit PIN, Biometric Passkeys & Optional 2FA:** First-time leaders onboard via a single-use Welcome Email setup link; returning leaders sign in via PBKDF2/bcrypt-hashed 4-digit PIN, WebAuthn Fingerprint / Face ID, or Google Workspace SSO, with optional RFC 6238 Authenticator App 2FA and sent via authenticated SMTP, valid for 10 minutes, rate-limited (30s cooldown), and invalidated after 5 failed attempts.
- **HTTP-Only Session Cookies:** Authenticated sessions use `HttpOnly`, `SameSite=Lax`, and `Secure` (over HTTPS) tokens stored as SHA-256 hashes in WordPress transients (30-minute sliding inactivity timeout with Continue / Sign Out prompt).
- **4-Tier Role-Based Access Control (RBAC):** Every REST endpoint enforces server-side jurisdiction (`Global -> Continent -> Region -> Nation`), multi-role capability checks, and program scoping.
- **Encryption at Rest:** Sensitive credentials (SMTP Password, Gemini/Translation API Key, Google Drive Service Account JSON) are encrypted with **AES-256-CBC + HMAC-SHA256** (`enc:v1:`) using WordPress's unique `AUTH_KEY`/`SECURE_AUTH_KEY` salts, and also support `wp-config.php` constants (`EEMTS_SMTP_PASSWORD`, `EEMTS_TRANSLATE_API_KEY`, `EEMTS_DRIVE_SERVICE_JSON`).
- **Media Upload Hardening:** Uploaded photos, videos, and profile avatars undergo server-side binary magic-byte inspection (`finfo`) against a strict allowlist, 40MB/5MB size caps, and `.htaccess` / `index.php` execution guards inside `wp-content/uploads/eemts-stories/` and `wp-content/uploads/eemts-avatars/`.
- **Child Safeguarding & Restricted-Access Nation Protection:** Story uploads require explicit confirmation of parental/guardian consent for minors and remind leaders in sensitive nations to omit surnames and identifiable locations.
- **Telemetry & Audit Accountability:** All administrative actions, approvals, and EEMTS-only errors/cautions are logged with automatic 30-day / 5,000-row retention pruning and automatic redaction of SMTP authentication credentials.

## 3. Responsible Vulnerability Reporting
If you discover a potential security vulnerability, unauthorized access vector, or sensitive-nation data exposure in EEMTS, **do not disclose it publicly**. Report it immediately to your National/Continental Administrator and **communications@eeworks.org** with steps to reproduce so EEI's technical team can respond promptly.
