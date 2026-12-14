# Evangelism Explosion International — EEMTS Internal Privacy Policy, Terms of Use & Child Safeguarding Policy

**Effective Date:** December 2026  
**Platform:** EE Ministry Tracking System (EEMTS)  
**Scope:** Strictly Internal Use — Affiliated Evangelism Explosion Leaders, Staff, and Ministry Partners Only  
**Data Controller:** Evangelism Explosion International (EEI), 10 Misty Valley Parkway, Arden, NC 28704, USA  
**Contact:** communications@eeworks.org  

---

## 1. Who We Are & Purpose of EEMTS
**Evangelism Explosion International (EEI)** is an interdenominational Christian ministry founded by Dr. D. James Kennedy to equip believers worldwide to share the Gospel of Jesus Christ and multiply disciples through local churches.

- **Our Vision:** *Every nation equipping every people group and every age group to witness to every person.*
- **Our Mission:** *EE exists to glorify God by equipping believers to multiply in and through local churches worldwide for friendship, evangelism, discipleship, and healthy growth.*

The **EE Ministry Tracking System (EEMTS)** is EEI's internal ministry intelligence platform used to steward training workshops, local church implementations, annual strategic plans, ministry materials, and testimonies of how God is working across our four operational tiers: **Global, Continent, Region, and Nation**.

---

## 2. Strictly Internal Access & Terms of Use
1. **Affiliated Personnel Only:** EEMTS is exclusively for internal ministry use. Only individuals officially affiliated with Evangelism Explosion International—or formally partnered with a recognized EE national, regional, or continental ministry—are permitted to access this system.
2. **Manual Verification Requirement:** Public signup is disabled. Access is granted solely after manual verification of a leader's identity, ministry role, and geographic jurisdiction by an authorized EEI Administrator, Global Leader, or Continental Vice President.
3. **Account Stewardship:** You are responsible for safeguarding your email inbox and personal 4-digit Login PINs or Welcome Setup links. Never share an OTP code or active session with another person.
4. **Confidentiality of Ministry Data:** All training records, church contacts, national strategic plans, leader directories, and testimonies stored in EEMTS are confidential ministry assets of Evangelism Explosion International. Authorized users may not sell, redistribute, or publish EEMTS data outside approved EEI ministry and communications channels.
5. **Accuracy & Integrity:** Leaders agree to enter truthful, factual training and implementation figures, honoring EEI's Core Value of maintaining integrity in all reporting before God and one another.
6. **Suspension or Revocation:** When a leader's affiliation with Evangelism Explosion concludes or changes, Administrators reserve the right to revoke or adjust EEMTS access immediately.

---

## 3. Internal Privacy Policy
### 3.1 Information We Collect
We collect only the personal and ministry data necessary to verify affiliated users and coordinate global evangelism and discipleship:
- **Leader Identity & Profile:** Full name, first and last name, registered email address, nation, assigned EE leadership role(s), jurisdiction scope, optional phone number (with country code), optional profile photograph, and login timestamps.
- **Ministry Activity Records:** Training workshops/clinics, local church implementation details, local coordinator contact information (name, phone, email), material allocations, restock requests, and annual National Director strategic plans.
- **Testimonies & Media:** Written impact stories, photographs, optional testimony videos, and timestamped Child Safeguarding & Media Consent confirmations.
- **Security & Telemetry Logs:** Audit logs of sign-ins, approvals, and administrative updates (`wp_eemts_audit_logs`), plus EEMTS-only error and performance telemetry (`wp_eemts_system_logs`, auto-pruned after 30 days).
- **How Long Logs Are Kept (6.9.6+):** audit logs are deleted after 365 days, email logs (recipients, subjects and message bodies) after 90 days, and portal usage telemetry after 365 days. Your Administrator can change these periods. Machine-translation results contain only interface text.

### 3.2 How We Use This Information
- Authenticate affiliated leaders securely via Welcome Setup links, 4-digit Login PINs, and Authenticator App two-step verification (2FA). 2FA is required for System Administrators, Global and Continent roles, and anyone who can manage users, and optional for everyone else.
- Measure global and national ministry health (Church Activation, Audience Discipleship, Church Retention, Leader Multiplier, and Annual Strategic Plan progress).
- Equip EEI Communications teams to steward verified stories that glorify God and inform prayer and Ministry Partner Development (MPD).
- Ensure reliable platform performance, offline syncing in low-connectivity regions, and security auditing.

### 3.3 External Sub-Processors & Cross-Border Transfers
Because Evangelism Explosion serves across more than 200 nations, authorized data may be processed securely across borders strictly through administrator-configured services:
- **Authenticated SMTP Provider:** Transmits Welcome Setup links, PIN reset links, and ministry notifications.
- **Translation Engine (Optional):** Translates **interface text only** (headings, labels, statuses, and programme and material names) into 9 supported languages (English, French, Spanish, Portuguese, Swahili, Arabic, Chinese, Russian, Indonesian), and caches those translations in EEMTS's database. Since version 6.9.5, people's names, churches, places, notes, and stories are **never** sent to the translation provider: they are shown as entered. As a safeguard, EEMTS also refuses to send any text that contains an email address, phone number, link, or social handle, or that is longer than 400 characters. Translations cached by earlier versions were deleted on upgrade to 6.9.5.
- **Google Drive Secondary Backup (Optional):** Mirrors local story folders and media files to EEI's secure Google Drive archive.

### 3.4 Strictly Necessary Cookies & Offline Browser Storage
EEMTS does **not** use advertising cookies, behavioral analytics, or third-party tracking scripts. It uses only strictly necessary browser storage:
- `eemts_auth_token` — HTTP-only session cookie (30-minute sliding inactivity timeout) maintaining verified sign-in.
- `localStorage` — Stores selected display language, table preferences, and cached dashboard snapshots for offline viewing.
- `IndexedDB` — Stores offline field submissions securely until internet connectivity resumes.

### 3.5 Your Data Rights
Affiliated users may update their personal profile directly inside EEMTS (**My Profile**), or request an export or erasure of their personal profile data at any time through their Administrator (via WordPress **Tools → Export/Erase Personal Data**) or by emailing **communications@eeworks.org**. Aggregate historical ministry counts (churches trained, participants reached) are retained in anonymized form to preserve organizational accountability.

---

## 4. Child Safeguarding, Media Consent & Restricted-Access Nations Policy
Evangelism Explosion International is committed to protecting the dignity, privacy, and safety of every child, youth, and adult reached through our ministries—including **Hope for Kids (HFK)**, **Kids EE**, **EE For Generations (EE4G)**, and **Faith Talks**.

1. **Mandatory Parental/Guardian Consent:** Before uploading any identifiable photograph, video, or testimony involving a child or minor (under 18, or the applicable age of majority in your nation), the submitting leader **must** obtain verifiable parental or legal guardian consent and check the mandatory **Child Safeguarding & Media Consent** box in EEMTS. Each confirmation is timestamped and stored alongside the story record.
2. **Restricted-Access & Sensitive Nations:** When reporting from regions where believers face opposition or security risks:
   - Use **first names or initials only** (never full legal names or family surnames).
   - Avoid uploading photos showing identifiable church exteriors, street signs, or faces of individuals who have not given explicit safety clearance.
   - Omit sensitive street addresses in story captions.
3. **Editorial & Communications Stewardship:** Stories shared publicly by EEI Communications follow the official *EEI Communication Style Guide* and may be edited for clarity, length, or security redaction while remaining faithful to the original testimony.
