# Third-Party Libraries & External Services Notice

The **EE Ministry Tracking System (EEMTS)** incorporates or optionally connects to the following open-source libraries and external services. Each remains subject to its respective license and terms.

## Open-Source Frontend Libraries
1. **Bootstrap 5.3.2** — MIT License (https://getbootstrap.com)
2. **Chart.js 4.6.2** — MIT License (https://www.chartjs.org)
3. **Lucide Icons 0.469.0** — ISC License (https://lucide.dev)
4. **Font Awesome 6.5.1 (Free)** — CC BY 4.0 / SIL OFL / MIT (https://fontawesome.com)
5. **Google Fonts (`Inter`, `Source Serif 4`)** — SIL Open Font License 1.1 (https://fonts.google.com)

## Optional External Sub-Processors (Administrator-Configured)
1. **Authenticated SMTP Mail Provider** (e.g., Google Workspace SMTP, Microsoft 365, Brevo, or Domain SMTP) — Used exclusively to transmit single-use 6-digit OTP verification emails to pre-authorized Evangelism Explosion leaders.
2. **Translation Engine** (Google Gemini API via Google AI Studio, Google Cloud Translation API v2, or self-hosted Ollama endpoint) — Used exclusively when an administrator configures an API key to translate EEMTS interface strings and ministry records into the 9 supported portal languages.
3. **Google Drive API (Service Account)** — Optional secondary cloud backup mirroring local story folders, context logs, and media files to Evangelism Explosion International's designated Drive archive.
