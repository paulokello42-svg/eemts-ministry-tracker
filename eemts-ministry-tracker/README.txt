=== EE Ministry Tracking System (EEMTS) ===
Contributors: Paul Okello
Tags: evangelism explosion, ministry tracking, analytics, leaderboard, strategic plan, inventory, pwa, llm translation
Requires at least: 6.2
Tested up to: 6.7
Requires PHP: 8.1
Stable tag: 6.11.0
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
1. Upload `eemts-ministry-tracker-v6.11.0.zip` via WordPress Admin -> Plugins -> Add New -> Upload Plugin.
2. Activate the plugin. Activation creates all 28 custom database tables, seeds 7 continents, Africa regions, 202 world nations with flags, 14 EE training programs, 12 official EE leadership roles + System Administrator, and creates `/eemts-portal/`.
3. Open WordPress Admin -> EEMTS Portal to upload your logos, favicon, and 512x512 App Icon, configure Authenticated SMTP, verify LLM Translation, and manually authorize affiliated EE leaders.
