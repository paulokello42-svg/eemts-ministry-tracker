# EE Ministry Tracking System (EEMTS) — Administrator Deployment & Governance Handbook

**Version:** 2.7.0  
**Audience:** EEI System Administrators, Global Leaders, Continental Vice Presidents, and IT Stewards  
**Platform Policy:** Strictly Internal Use — Manual Verification Required for All Accounts  

---

## 1. Ministry Overview & Architecture
The **EE Ministry Tracking System (EEMTS)** is a self-contained WordPress plugin built for **Evangelism Explosion International (EEI)** to unify global reporting across **4 operational tiers** (`Global -> Continent -> Region -> Nation`), all active EE training programs, annual strategic plans, material supply chains, and field testimonies.

- **Server Requirements:** WordPress `6.2+`, PHP `8.1+` (tested on PHP `8.4`), MySQL / MariaDB (`mysqlnd`), OpenSSL extension (required for AES-256-CBC secret encryption and Google Drive JWT), and Fileinfo (`finfo`) extension (required for binary media verification).
- **Database Footprint:** 17 custom `wp_eemts_*` tables managed via WordPress `dbDelta()`, isolated from standard WordPress posts/pages.
- **Full-Canvas Portal:** Activation automatically creates `/eemts-portal/`, overriding the active WordPress theme header/footer so leaders experience a distraction-free, installable Progressive Web App (PWA).

---

## 2. Installation & Initial Verification
1. In **WordPress Admin → Plugins → Add New Plugin → Upload Plugin**, upload `eemts-ministry-tracker-v2.7.0.zip` and activate.
2. Open **EEMTS Portal** in the left WordPress Admin sidebar (marked with the EE World Fish icon).
3. Navigate to **System → System Health** and verify:
   - All **17 / 17** `wp_eemts_*` database tables show **OK**.
   - **Full-Canvas Portal Page** shows a live `/eemts-portal/` link.
   - **OpenSSL** and **Fileinfo** show **Active**.

---

## 3. Step-by-Step Configuration Checklist

### A. Setup → Branding & Logos
Upload your official EEI or national ministry assets via the native WordPress Media Library:
- **Portal Name & Organization Name:** Defaults to *EE Ministry Tracking System* / *Evangelism Explosion International*.
- **Ministry Logo (Color / Blue):** Displayed on the Login Screen, Portal Header, Admin Header, and Welcome & system emails.
- **Browser Favicon:** `32×32` or `64×64` PNG/SVG/ICO for browser tabs.
- **Mobile & Desktop App Icon (`512×512 PNG`):** Dedicated square icon with ~12% padding used when leaders install EEMTS on Android, iOS Home Screen, tablets, and desktops.

### B. Setup → Programs & Materials
EEMTS ships pre-seeded with 14 official EE training programs (including *Hope for Kids*, *Classic EE*, *Everyday Evangelism*, *Share Your Faith Workshop*, *XEE®*, *Kids EE*, *EE For Generations (EE4G)*, *Faith Talks*, *Weavers*, *Prison EE*, *Deaf EE*, *Glasses for Missions*, *EE Changemakers*, and *Equip America*).
- Click **Edit** on any program to customize its logo, material names (e.g., *Teacher's Book (TB)*, *Activity Book (AB)*), single-book vs. two-book mode (e.g., *Share Your Faith*), per-trainee consumption ratios, minimum story word count, or custom guiding questions.

### C. Setup → Geography
- Manage **Continents (Tier 2)**, **Regions (Tier 3)**, and **Nations (Tier 4)** using the built-in catalog of **202 world nations with country flags** (including *DRC-East* and *DRC-West*).
- Every nation requires a **National Director Name** and **National Director Email**, with optional **National Communications Coordinator Name** and **Email**. Existing nations can be edited anytime via the **Edit** button.

### D. People → Roles & Users (Manual Verification Protocol)
**Who owns access (6.11.1):** day-to-day access lives in the portal's **Admin** tab: grant and edit access, revoke it, resend a welcome email, send a PIN reset link or reset 2FA, and see each person's last sign-in. Use this WP Admin page for roles and their capabilities, and for emergency recovery when no one can sign in to the portal.

Because EEMTS is strictly for **internal affiliated use**, Administrators must verify a leader's official Evangelism Explosion affiliation before granting access:
1. Open **People → Roles & Users** (or the portal's **Admin** tab).
2. Enter the leader's **Full Name** and **Authorized Email**.
3. Check **one or more roles** from the 13 official EE leadership roles (including *Continental Hope for Kids Project Manager*) (*Implementation Fieldworker (IFW)*, *Volunteer*, *Hope for Kids Coordinator*, *National Communications Coordinator*, *Regional Coordinator*, *National Director*, *Regional Director*, *Continental Communications Coordinator*, *Continental Vice President*, *Global Leader*, *President*, *Chief Communications Officer*) or create custom roles with granular capabilities.
4. Assign **Jurisdiction Scope(s)** (Global, Continent, Region, or Nation) and **Program Access**, then click **Save User Access**.

### E. Communications → Email & SMTP Auth
1. Select **EEMTS Built-In Authenticated SMTP (Recommended)** and click your provider preset (**Gmail / Google Workspace**, **Microsoft 365**, **Brevo**, or **cPanel Mail**).
2. Use a dedicated system sender mailbox (e.g., `eemts@eeworks.org`) rather than a personal account. For Google Workspace, generate a 16-character **Google App Password**.
3. Ensure your domain DNS has valid **SPF**, **DKIM**, and **DMARC** records so Welcome Setup and PIN reset emails land in the Primary / Important inbox.
4. Click **Send Live Test Welcome Email** and inspect the live SMTP transcript and **System → System Logs** (`category: mail`).

### F. Communications → Translation
1. Select **Gemini Free Tier LLM** (default model `gemini-2.5-flash-lite` with automatic fallback), **Google Cloud Translation v2**, or **Self-Hosted Ollama**.
2. Paste your API key (encrypted at rest) and review the **EE Protected Terminology Glossary** so official EE acronyms (`TB = Teacher's Book`, `XEE®`, `OJT`, `HFK`, `EE4G`) are never mistranslated.
3. Click **Test Live Translation** to confirm live French translation before rolling out to global users.
4. **Daily budget (6.9.6+):** EEMTS sends at most **20,000 strings a day** (UTC) to the translation provider. Past that, untranslated text stays in its original language until the next day, the site administrator gets one email, and **System → System Health → Translation Budget** shows *REACHED*. Change the budget with the `eemts_translate_daily_budget` option (for example `wp option update eemts_translate_daily_budget 50000`; `0` removes the limit).
5. **Privacy (6.9.5+):** only interface text is sent for translation. Names, churches, places, notes, and stories are never sent, and text containing an email address, phone number, link, or social handle, or longer than 400 characters, is refused by the server and shown in its original language.

### G. System → Cloud Backup (Optional)
Primary story files are always stored immediately on your WordPress server (`wp-content/uploads/eemts-stories/`). To mirror story folders and media asynchronously to Google Drive, enable secondary backup, enter your Master Drive Folder ID, and paste your Google Service Account JSON (ensure the Drive folder is shared as Editor with the service account email).

### H. Background Jobs (Server Cron)
EEMTS sends queued email every 5 minutes and runs Google Drive backups and daily maintenance through WP-Cron. WP-Cron only runs when someone visits the site, so on a quiet site email and backups can wait for hours. **System → System Health → Mail Queue Freshness** shows *DELAYED* when queued mail is more than 15 minutes overdue.

For dependable timing, turn off the visit-triggered runner and call WP-Cron from the server every 5 minutes:
1. In `wp-config.php`, above "That's all, stop editing":
   ```php
   define( 'DISABLE_WP_CRON', true );
   ```
2. Add one server cron entry (cPanel → **Cron Jobs**, or `crontab -e` as the web user). Use either line:
   ```bash
   */5 * * * * cd /path/to/wordpress && wp cron event run --due-now --quiet
   */5 * * * * curl -fsS "https://your-site.example.org/wp-cron.php?doing_wp_cron" > /dev/null 2>&1
   ```
3. After 15 minutes, check that **Mail Queue Freshness** shows *OK* and **WP-Cron** lists upcoming EEMTS events.

---

## 4. Security Hardening & Data Governance
- **Required Two-Step Verification (6.9.5+):** System Administrators, Global and Continent roles, and anyone who can manage users must use an Authenticator App (or sign in with a Fingerprint / Face ID passkey). If such an account signs in with only its PIN and has no Authenticator App yet, EEMTS shows the set-up step straight after the PIN. The portal stays closed until set-up is finished, and these accounts cannot turn 2FA off. If a leader loses their phone, reset their 2FA from the portal's **Admin** tab (Edit → Account help → Reset 2FA) or in **People → Roles & Users**; they set it up again at their next sign-in. To change who must use 2FA, add a filter in a small site plugin:
  ```php
  add_filter( 'eemts_require_mfa', function ( bool $required, array $facts ) {
      return $required || (int) ( $facts['scopeTier'] ?? 0 ) >= 2; // e.g. also require it for Region roles
  }, 10, 2 );
  ```
- **Move Secrets to `wp-config.php` (Optional Extra Hardening):**
  ```php
  define( 'EEMTS_SMTP_PASSWORD', 'your-smtp-app-password' );
  define( 'EEMTS_TRANSLATE_API_KEY', 'your-gemini-api-key' );
  define( 'EEMTS_DRIVE_SERVICE_JSON', '{"type":"service_account",...}' );
  ```
- **Reverse Proxy / CDN Client IP (6.9.1+):** PIN and login rate limits use `REMOTE_ADDR` by default. If WordPress sits behind Cloudflare or a load balancer, tell EEMTS which header carries the real client IP (only set this when the proxy always overwrites that header):
  ```php
  define( 'EEMTS_TRUSTED_PROXY_HEADER', 'HTTP_CF_CONNECTING_IP' ); // or 'HTTP_X_FORWARDED_FOR'
  ```
- **Private Story Media (6.9.1+):** Story photos and videos in `wp-content/uploads/eemts-stories/` are served only through the authenticated `/wp-json/eemts/v1/media/{id}` route. Apache honours the deny-all `.htaccess` EEMTS writes there automatically. **On nginx, add this rule** to your server block:
  ```nginx
  location ^~ /wp-content/uploads/eemts-stories/ { deny all; return 403; }
  ```
- **Passkeys After Upgrading to 6.9.1:** Fingerprint / Face ID passkeys enrolled before 6.9.1 cannot be cryptographically verified and are removed during the upgrade. Users sign in with their 4-digit PIN and re-enroll from **My Profile → Enable on This Device**.
- **WordPress Privacy Tools:** EEMTS registers automatically with **WP Admin → Settings → Privacy → Policy Guide** and **Tools → Export/Erase Personal Data**.
- **Safe Uninstall Protection:** Under **System → System Health → Data Governance**, *"Delete all EEMTS database tables and settings if plugin is uninstalled"* is **unchecked by default** to prevent accidental loss of global ministry records during updates.
- **Content Security Policy (6.9.6+):** the portal page allows scripts only from your site, the plugin's asset URL, Chart.js on jsDelivr and Google Sign-In, and inline scripts only with a per-request nonce. Images and network requests are limited to your site, the flag CDNs and Google. If you serve plugin files or uploads from a separate CDN host, use the **Branding & Logos** image URLs (their hosts are allowed automatically) and check the browser console for `Content-Security-Policy` messages after enabling the CDN.
- **Request Limits (6.9.6+):** signed-in users get `429 Too Many Requests` past these limits (per user, or per IP when signed out): translation 120 per 10 minutes, story saves 60 per hour, Google Drive sync 20 per hour (sync all: 3 per hour), bug reports 10 per hour, and any other change 300 per 5 minutes. The offline queue retries a 429 automatically. To change one, filter `eemts_user_rate_limit` (`int $max, string $rule`; return `0` to turn that rule off).
- **Story Uploads (6.9.6+):** photos and videos are sent as normal file uploads (multipart), not inside JSON, so they no longer need 3–4 times their size in server memory. The portal uses this whenever the files fit your PHP `upload_max_filesize` and `post_max_size`; larger sets fall back to the old method. To allow videos up to the 40 MB story limit, set both to at least `48M`.
- **Workspace Data Window (6.9.6+):** the portal loads the current year and the four before it, plus every record that is still open. Older years appear in the **Year** filter; choosing one (or **All Years**) loads the full history. Change the window with the `eemts_data_window_years` filter (`0` always loads every year).
- **Log Retention (6.9.6+):** the daily maintenance job deletes audit log rows after **365 days**, mail log rows after **90 days** (queued and retrying mail is never deleted) and usage telemetry after **365 days**. System logs are kept 30 days. Change a period in `wp-config.php` (`0` keeps that log forever):
  ```php
  define( 'EEMTS_AUDIT_RETENTION_DAYS', 730 );
  define( 'EEMTS_MAIL_RETENTION_DAYS', 60 );
  define( 'EEMTS_TELEMETRY_RETENTION_DAYS', 365 );
  ```
- **Unique Emails, Passkeys and Stock Lines (6.9.6+):** the 6.9.6 upgrade merges duplicate stock lines (adding their quantities), removes duplicate passkey rows and collapses duplicate user rows that grant the same access, then adds unique keys. If one email has two active rows with **different** roles or areas, nothing is merged: **System Health → Unique User Emails** shows *MERGE NEEDED* and lists the emails. Merge each one in **Roles & Users**, then click **Verify & Repair Schema / Indexes** to add the key.
- **Database Backups:** Schedule automated daily MySQL backups of all `wp_eemts_*` tables and `wp-content/uploads/eemts-stories/` through your hosting control panel.
