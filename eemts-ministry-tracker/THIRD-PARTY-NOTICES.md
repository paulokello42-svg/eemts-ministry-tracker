# Third-Party Libraries & External Services Notice

The **EE Ministry Tracking System (EEMTS)** incorporates or optionally connects to the following open-source libraries and external services. Each remains subject to its respective license and terms.

## Open-Source Frontend Libraries
1. **React 19 / React DOM 19** — MIT License (https://react.dev). Bundled in `assets/react/`.
2. **Tailwind CSS 3.4** — MIT License (https://tailwindcss.com). Only its generated utility CSS ships, in `assets/react/eemts-react.min.css`.
3. **Chart.js 4.4.1** — MIT License (https://www.chartjs.org). Loaded on demand from jsDelivr with Subresource Integrity.
4. **Lucide Icons 0.469.0** — ISC License (https://lucide.dev). The portal inlines Lucide glyphs; WP Admin loads the library from unpkg with Subresource Integrity.
5. **Google Fonts (`Open Sans`)** — SIL Open Font License 1.1 (https://fonts.google.com)

## Optional External Sub-Processors (Administrator-Configured)
1. **Authenticated SMTP Mail Provider** (e.g., Google Workspace SMTP, Microsoft 365, Brevo, or Domain SMTP) — Used exclusively to transmit single-use 6-digit OTP verification emails to pre-authorized Evangelism Explosion leaders.
2. **Translation Engine** (Google Gemini API via Google AI Studio, Google Cloud Translation API v2, or self-hosted Ollama endpoint) — Used exclusively when an administrator configures an API key to translate EEMTS interface strings and ministry records into the 9 supported portal languages.
3. **Google Drive API (Service Account)** — Optional secondary cloud backup mirroring local story folders, context logs, and media files to Evangelism Explosion International's designated Drive archive.
