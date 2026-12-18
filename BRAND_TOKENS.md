# EEMTS Brand Tokens

The brand identity in use in the EEMTS portal today, taken from the shipped code:

- `eemts-ministry-tracker/assets/css/eemts-portal.css` (the `:root` tokens, badges, buttons and the dark theme);
- `eemts-ministry-tracker/assets/css/eemts-admin.css` (WP Admin);
- `eemts-ministry-tracker/templates/portal-shell.php` (fonts, logo and header).

`tailwind.config.js` exposes these values as `eemts-*` utilities. React components use only these tokens (see the rule in `eemts-ministry-tracker/CLAUDE.md` §9 and `GEMINI.md`).

If a value here and the CSS ever disagree, the CSS is what ships. Update this file and `tailwind.config.js` in the same change as the CSS.

## 1. Colours

### Brand palette (light theme, `:root` in `eemts-portal.css`)

| Tailwind token | CSS variable | Hex | Use |
|---|---|---|---|
| `eemts-primary` | `--ee-blue` | `#003595` | EEI Blue (Pantone 661 C). Primary buttons, links, headings accents, active states, chart highlight. |
| `eemts-primary-hover` | `--ee-blue-hover` | `#002770` | Primary hover and link hover. |
| `eemts-primary-pressed` | none | `#00246b` | Primary button border. |
| `eemts-primary-tint` | `--ee-blue-tint` | `#d6e2f5` | Bar and track tint, secondary chart bars. |
| `eemts-primary-soft` | `--ee-blue-soft` | `#ebf0f9` | Soft blue surfaces and delta pills, outline-button hover. |
| `eemts-secondary` | `--ee-light-blue` | `#4f87a9` | EE Light Blue (Pantone 7697 C). Light-blue buttons, info, secondary chart series. |
| `eemts-accent` | `--ee-gold` | `#d3b337` | EEI Gold (Pantone 7752 C). Milestones, pinned and featured highlights, warnings. |
| `eemts-accent-soft` | `--ee-gold-soft` | `#fbf6e2` | Gold badge background. |
| `eemts-comment-highlight` | `--ee-comment-highlight` | `#fbf6e2` | Story comment highlight behind commented text (6.11). |
| `eemts-accent-border` | none | `#ebd98e` | Gold badge border. |
| `eemts-green` | `--ee-muted-green-deep` / `--ee-classic-green` | `#34635c` | Classic green: success, graduated, green buttons. |
| `eemts-green-muted` | `--ee-muted-green` | `#81a7a1` | EEI muted green, chart series. |
| `eemts-green-soft` | `--ee-muted-green-soft` | `#eef5f4` | Soft green badge background. |
| `eemts-green-border` | none | `#b7d2ce` | Soft green badge border. |
| `eemts-tan` | `--ee-tan` | `#d2cba4` | EEI Tan: Story Coaching editorial card. |
| `eemts-tan-soft` | `--ee-tan-soft` | `#f8f6ee` | Soft tan surface. |
| `eemts-gray` | `--ee-gray` | `#7b858b` | EEI Gray (Pantone 430 C). |
| `eemts-danger` | `--ee-danger` | `#c22026` | Errors, destructive actions, halted and cancelled records. |
| `eemts-danger-soft` | none | `#fdf0f0` | Red badge background. |
| `eemts-danger-border` | none | `#f2c2c4` | Red badge border. |

### Neutrals and surfaces

| Tailwind token | CSS variable | Light | Dark (`html[data-eemts-theme="dark"]`) |
|---|---|---|---|
| `eemts-bg` | `--ee-bg` | `#f3f5f7` | `#0b1120` |
| `eemts-surface` | `--ee-surface` | `#ffffff` | `#131c31` |
| `eemts-surface-hover` | none | `#f3f5f7` | `#18233c` |
| `eemts-input` | none | `#ffffff` | `#0f172a` |
| `eemts-border` | `--ee-border` | `#e4e8ec` | `#253452` |
| `eemts-border-strong` | none | `#c7c8ca` | `#253452` (button and pill-input border) |
| `eemts-text` | `--ee-text` | `#231f20` | `#f1f5f9` |
| `eemts-muted` | `--ee-muted` | `#7b858b` | `#94a3b8` (also placeholders in dark mode). Icons, borders and the focus ring only, not text: 3.77:1 on white. |
| `eemts-muted-text` | `--ee-muted-text` | `#5f686d` | `#94a3b8`. All secondary text (sub-titles, captions, table sub-lines, chart axes): 5.69:1 on white, 5.21:1 on `#f3f5f7`. |

### Dark theme brand values

These are set on `html[data-eemts-theme="dark"]`, which also declares `color-scheme: dark`.

| Variable | Dark value |
|---|---|
| `--ee-blue` | `#5896ff` |
| `--ee-blue-hover` | `#7aabff` |
| `--ee-blue-tint` | `rgba(88, 150, 255, 0.24)` |
| `--ee-blue-soft` | `rgba(88, 150, 255, 0.16)` |
| `--ee-light-blue` | `#6bb0d9` |
| `--ee-muted-green` | `#88b8b1` |
| `--ee-muted-green-deep` | `#8ad8cc` |
| `--ee-muted-green-soft` | `rgba(136, 184, 177, 0.16)` |
| `--ee-gray` | `#94a3b8` |
| `--ee-gold` | `#e6c64c` |
| `--ee-gold-soft` | `rgba(211, 179, 55, 0.16)` |
| `--ee-comment-highlight` | `rgba(211, 179, 55, 0.16)` |
| `--ee-tan` | `#3a4663` |
| `--ee-tan-soft` | `#172036` |

The Tailwind colours that have a CSS variable resolve through it (`var(--ee-blue, #003595)`), so they switch to the dark values automatically. The ones without a variable are literal hex and need an explicit `dark` counterpart in the component's CSS (CLAUDE.md §3B.5).

Bootstrap was removed in 6.9.2, so there are no `--bs-*` overrides any more: components read the `--ee-*` variables directly (`frontend/tests/bootstrap-free.test.ts` keeps `--bs-*` out of the portal stylesheets).

### WP Admin (`eemts-admin.css`, scoped to `.eemts-adm-wrap`)

`--ee-blue #003595`, `--ee-blue-hover #002770`, `--ee-blue-soft #ebf0f9`, `--ee-border #e4e8ec`, `--ee-text #231f20`, `--ee-muted #7b858b`, `--ee-green #34635c` on `--ee-green-bg #eef5f4`, `--ee-amber #231f20` on `--ee-amber-bg #fbf6e2`, `--ee-red #c22026` on `--ee-red-bg #fdf0f0`.

### Chart series (`frontend/src/screens/analytics/palette.ts`)

One colour per measure, the same in every chart (6.10.0). `palette.ts` reads the `--ee-*` variable where there is one and falls back to these values.

| Measure | Light | Dark |
|---|---|---|
| People trained (`--ee-blue`) | `#003595` | `#5896ff` |
| People reached (`--ee-light-blue`) | `#4f87a9` | `#6bb0d9` |
| Hero trajectory stacked rest — reached (`--ee-blue-soft` / dark border) | `#ebf0f9` | `#253452` |
| Hero trajectory stacked rest — trained | `#b7cbed` | `#3a5178` |
| Churches trained (`--ee-muted-green`) | `#81a7a1` | `#88b8b1` |
| Launching classes (`--ee-muted-green-deep`) | `#34635c` | `#8ad8cc` |

Lifecycle doughnut, in order Scheduled, Ongoing, Graduated, Halted: `#d2cba4`, `#4f87a9`, `#81a7a1`, `#c22026` (dark: `#d2cba4`, `#6bb0d9`, `#88b8b1`, `#c22026`); empty ring `#f3f5f7` / `#253452`.

Gauge: lit `#003595` / `#5896ff`, unlit `#e6edf5` / `#253452`.

Tooltip border: `#e4e8ec` light, `#263352` dark.

### 7-Continent Map Hue & Activity Shade Tokens (`SaturationMapCard.tsx`, R1)

Each of the 7 EE continents has a distinct hue with three semantic activity shades: neutral (`0` workshops & `0` active churches), medium tint (workshops only or partial presence), and full shade (both workshops and active churches). Declared on `:root` and `html[data-eemts-theme="dark"]` in `eemts-portal.css` and exposed as `eemts-map-*` utilities in `tailwind.config.js`.

| Continent | Tailwind token | CSS variable | Light | Dark (`html[data-eemts-theme="dark"]`) |
|---|---|---|---|---|
| Neutral (zero activity) | `eemts-map-neutral` | `--ee-map-neutral` | `#eef2f6` | `#1e293b` |
| Africa (workshops only) | `eemts-map-africa-mid` | `--ee-map-africa-mid` | `#84b8af` | `#2b6b62` |
| Africa (workshops + active churches) | `eemts-map-africa-full` | `--ee-map-africa-full` | `#2c6e63` | `#4fb3a2` |
| Asia (workshops only) | `eemts-map-asia-mid` | `--ee-map-asia-mid` | `#7ea2dc` | `#2a4d8f` |
| Asia (workshops + active churches) | `eemts-map-asia-full` | `--ee-map-asia-full` | `#003595` | `#5896ff` |
| Eurasia (workshops only) | `eemts-map-eurasia-mid` | `--ee-map-eurasia-mid` | `#9c96d4` | `#433e7a` |
| Eurasia (workshops + active churches) | `eemts-map-eurasia-full` | `--ee-map-eurasia-full` | `#544aa6` | `#8b83e6` |
| Europe (workshops only) | `eemts-map-europe-mid` | `--ee-map-europe-mid` | `#8db9d1` | `#2c5670` |
| Europe (workshops + active churches) | `eemts-map-europe-full` | `--ee-map-europe-full` | `#356f91` | `#6bb0d9` |
| Latin America (workshops only) | `eemts-map-latin-america-mid` | `--ee-map-latin-america-mid` | `#e2ca76` | `#6e5a1d` |
| Latin America (workshops + active churches) | `eemts-map-latin-america-full` | `--ee-map-latin-america-full` | `#b58918` | `#e6c64c` |
| North America (workshops only) | `eemts-map-north-america-mid` | `--ee-map-north-america-mid` | `#de8b8e` | `#6e292d` |
| North America (workshops + active churches) | `eemts-map-north-america-full` | `--ee-map-north-america-full` | `#a82429` | `#e05c61` |
| Oceania (workshops only) | `eemts-map-oceania-mid` | `--ee-map-oceania-mid` | `#7dc4cc` | `#225c63` |
| Oceania (workshops + active churches) | `eemts-map-oceania-full` | `--ee-map-oceania-full` | `#1e7b85` | `#4cc2cf` |
| Map Metrics Data Card Surface | `eemts-gis-data-bg` | `--ee-gis-data-bg` | `#ebf0f9` | `#18233c` |

### Borderless Ministry Map Continent Button Palettes (`SaturationMapCard.tsx`, 6.14.1)

Borderless (`border: 0`), dot-free continent filter buttons with distinct soft-tinted rest surfaces (WCAG AA `>= 4.5:1` dark ink) elevating to solid brand fills when selected (with high-contrast white / dark-navy ink).

| Continent / Scope | Class / Token Prefix | Rest Bg (Light / Dark) | Rest Ink (Light / Dark) | Active Bg (Light / Dark) | Active Ink (Light / Dark) |
|---|---|---|---|---|---|
| Global (`ALL`) | `eemts-gis-chip--all` | `#eef2f6` / `#1e293b` | `#231f20` / `#f1f5f9` | `#231f20` / `#5896ff` | `#ffffff` / `#0f172a` |
| Africa | `eemts-gis-chip--africa` | `#eef5f4` / `#122925` | `#2c6e63` / `#8ad8cc` | `#2c6e63` / `#4fb3a2` | `#ffffff` / `#0f172a` |
| Asia | `eemts-gis-chip--asia` | `#ebf0f9` / `#15223b` | `#003595` / `#9db8ec` | `#003595` / `#5896ff` | `#ffffff` / `#0f172a` |
| Eurasia | `eemts-gis-chip--eurasia` | `#f3effd` / `#201a38` | `#544aa6` / `#c9c2f5` | `#544aa6` / `#8b83e6` | `#ffffff` / `#0f172a` |
| Europe | `eemts-gis-chip--europe` | `#eef4f7` / `#16232d` | `#356f91` / `#9ad0ef` | `#356f91` / `#6bb0d9` | `#ffffff` / `#0f172a` |
| Latin America | `eemts-gis-chip--latin-america` | `#fbf6e2` / `#2b2614` | `#7a5a08` / `#f0dc8a` | `#8f6a0b` / `#e6c64c` | `#ffffff` / `#0f172a` |
| North America | `eemts-gis-chip--north-america` | `#fdf0f0` / `#2b171d` | `#a82429` / `#f5a3a7` | `#a82429` / `#e05c61` | `#ffffff` / `#0f172a` |
| Oceania | `eemts-gis-chip--oceania` | `#edf6f8` / `#13272c` | `#1e7b85` / `#8ee0e8` | `#1e7b85` / `#4cc2cf` | `#ffffff` / `#0f172a` |

### Per-Nation Upcoming Events Card Palettes (`UpcomingEventsStrip.tsx`, R3)

Twelve deterministic soft pastel card background tokens (`eemts-nat-tone-0`..`11`), declared on `:root` and `html[data-eemts-theme="dark"]` in `eemts-portal.css` (borderless `border: 0 !important;`).

| Tone index | Class | CSS variable | Light | Dark (`html[data-eemts-theme="dark"]`) |
|---|---|---|---|---|
| `0` | `eemts-nat-tone-0` | `--ee-nat-card-0-bg` | `#eef5ff` | `#15223b` |
| `1` | `eemts-nat-tone-1` | `--ee-nat-card-1-bg` | `#edf7f3` | `#122925` |
| `2` | `eemts-nat-tone-2` | `--ee-nat-card-2-bg` | `#f3effd` | `#201a38` |
| `3` | `eemts-nat-tone-3` | `--ee-nat-card-3-bg` | `#fdf4e7` | `#2b2114` |
| `4` | `eemts-nat-tone-4` | `--ee-nat-card-4-bg` | `#fdf0f2` | `#2b171d` |
| `5` | `eemts-nat-tone-5` | `--ee-nat-card-5-bg` | `#eff6ee` | `#15281c` |
| `6` | `eemts-nat-tone-6` | `--ee-nat-card-6-bg` | `#edf6f8` | `#13272c` |
| `7` | `eemts-nat-tone-7` | `--ee-nat-card-7-bg` | `#fef2ea` | `#2d1e15` |
| `8` | `eemts-nat-tone-8` | `--ee-nat-card-8-bg` | `#eff1fc` | `#181d38` |
| `9` | `eemts-nat-tone-9` | `--ee-nat-card-9-bg` | `#f8f5ea` | `#262315` |
| `10` | `eemts-nat-tone-10` | `--ee-nat-card-10-bg` | `#eef4f7` | `#16232d` |
| `11` | `eemts-nat-tone-11` | `--ee-nat-card-11-bg` | `#f7effb` | `#261933` |

### Welcome Screen EEI Brand Blue Wash (`WelcomeScreen.tsx`, `WELCOME_SCREEN_SPEC.md` §6)

Bottom-up EEI Brand Blue gradient wash behind the pre-sign-in welcome screen (`--ee-welcome-bg` on `:root` and `html[data-eemts-theme="dark"]` in `eemts-portal.css`, exposed via `eemts-welcome-wash-*` and `tw-bg-eemts-welcome-wash` in `tailwind.config.js`). Keeps `#ffffff` (light) / `#0b1120` (dark) across the upper `0%–54%` canvas and blooms upward from `54%–100%` using official EEI blue washes with WCAG AA contrast across `.eemts-welcome-body`.

| Tailwind token | CSS variable | Light (`:root`) | Dark (`html[data-eemts-theme="dark"]`) | Purpose |
|---|---|---|---|---|
| `eemts-welcome-wash-top` | `--ee-welcome-wash-top` | `#ffffff` | `#0b1120` | Welcome screen upper canvas (`0%–54%`) |
| `eemts-welcome-wash-mid` | `--ee-welcome-wash-mid` | `#f3f7fd` | `#0f1a33` | Welcome screen mid-screen soft EE blue mist transition (`72%`) |
| `eemts-welcome-wash-low` | `--ee-welcome-wash-low` | `#ebf0f9` | `#142447` | Welcome screen lower editorial EE blue soft wash (`86%`) |
| `eemts-welcome-wash-bottom` | `--ee-welcome-wash-bottom` | `#d6e2f5` | `#1a2f5c` | Welcome screen bottom-edge EE blue tint base (`100%`) |
| `eemts-welcome-wash-glow` | `--ee-welcome-wash-glow` | `#b7cbed` | `#254482` | Welcome screen bottom-center radial EE blue bloom |
| `tw-bg-eemts-welcome-wash` (`backgroundImage`) | `--ee-welcome-bg` | Composite bottom-up radial + linear EE blue wash | Composite bottom-up radial + linear dark EE blue wash | Full welcome canvas background |

## 2. Status badges

All badges: `inline-flex`, `0.72rem`, line height `1.2`, padding `4px 10px`, radius `12px`, tabular numerals.

| Class | Background | Border | Text | Weight |
|---|---|---|---|---|
| `eemts-badge-blue` | `#003595` | none | `#ffffff` | 700 |
| `eemts-badge-green` | `#34635c` | none | `#ffffff` | 700 |
| `eemts-badge-green-soft` | `#eef5f4` | `#b7d2ce` | `#34635c` | 600 |
| `eemts-badge-gold` | `#fbf6e2` | `#ebd98e` | `#5f686d` | 700 |
| `eemts-badge-gray` | `#eef1f4` | `#e4e8ec` | `#5f686d` | 700 |
| `eemts-badge-red` | `#fdf0f0` | `#f2c2c4` | `#c22026` | 700 |
| `eemts-soft-badge` | `#f3f5f7` | `#e4e8ec` | `#231f20` | 600 (`0.74rem`) |

Record statuses use these classes:

| Record | Status | Badge |
|---|---|---|
| Workshop | Scheduled, Currently Ongoing | `eemts-badge-blue` |
| Workshop | Completed | `eemts-badge-green-soft` |
| Workshop | Cancelled | `eemts-badge-red` |
| Implementation | Scheduled | `eemts-soft-badge` |
| Implementation | Currently Ongoing | `eemts-badge-blue` |
| Implementation | Graduated | `eemts-badge-green-soft` |
| Implementation | Halted | `eemts-badge-red` |
| Story consent | Granted / Conditional / Internal only | `eemts-badge-green-soft` / `eemts-badge-gold` / `eemts-badge-red` |
| Leaderboard graduation status | On schedule / N graduations due (never shown as a penalty) | `eemts-badge-green-soft` / `eemts-badge-gold` |

Delta pills: `eemts-delta-blue` (`#ebf0f9` on `#003595`) and `eemts-delta-green` (`#eef5f4` on `#34635c`).

Dark-mode tints for the React-only tinted badges (`frontend/src/styles.css`: the delete-request badge and the admin log-level badges), so their light tints never sit on a dark card:

| Tone | Light background / text | Dark background | Dark text | Dark border |
|---|---|---|---|---|
| Danger | `#fdf0f0` / `#c22026` | `#2a1518` | `#f5a3a7` | `#5c2328` |
| Caution | `#fbf6e2` / `#231f20` | `#2b2614` | `#f0dc8a` | none |
| Blue | `#ebf0f9` / `#003595` | `#16223d` | `#9db8ec` | none |
| Green | `#eef5f4` / `#34635c` | `#14272a` | `#9fd0c7` | none |

React form fields and alerts (`frontend/src/ui/`, matching the portal's modal fields and `.alert-*` overrides):

* Controls: `#ffffff` on `--ee-border`, `--ee-text` text; focus keeps the `--ee-border` border; keyboard focus (`:focus-visible`) adds a neutral 2px `--ee-muted` ring for 3:1 contrast (§3B.2, 6.9.6). Dark: `#0f172a` on `#253452` with `#f1f5f9` text, focus border `#3b4d70`. Invalid border `rgba(194, 32, 38, 0.55)`; the select chevron and invalid icon are inline SVGs in `#343a40` / `#cbd5e1` (dark) and `#c22026`.
* Danger buttons: solid `#c22026`; outline `#ffffff`→`#fdf6f6` on `#f2c2c4` with `--ee-danger` text, filling `#c22026` on hover (dark `#2a1518` on `#5c2328` with `#f5a3a7` text).
* Success alert: `--ee-muted-green-soft` on `#b7d2ce` with `#34635c` text; dark `#14272a` on `#253452` with `#9fd0c7` text.

## 3. Typography

- **Family:** Open Sans, loaded from Google Fonts with weights 400, 500, 600 and 700 in use (800 is loaded but retired) (`--ee-font-sans`).
- **Fallback:** `--ee-font-sans` is `'Open Sans', system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif`; text drawn outside CSS (Chart.js, inline SVG) uses the same stack from `frontend/src/ui/font.ts` (`FONT_STACK`). Never name Open Sans alone (`frontend/tests/typography.test.ts`).
- **Size scale:** every fixed font size is one of eight steps, as `--ee-fs-*` variables (portal and admin) and `tw-text-fs-*` utilities (size only, no line height). Nothing smaller than 12px; fluid `clamp()` sizes are allowed only for display text (the welcome screen headline and the Identity Wall quote).

| Step | Size | Typical use |
|---|---|---|
| `--ee-fs-xs` | 12px (`0.75rem`) | Eyebrows, badges, pills, table sub-lines, captions |
| `--ee-fs-sm` | 13px (`0.8125rem`) | Secondary text, card sub-titles, labels |
| `--ee-fs-md` | 14px (`0.875rem`) | Body text in cards, tables and forms |
| `--ee-fs-base` | 16px (`1rem`) | Card titles, inputs, the wordmark |
| `--ee-fs-lg` | 18px (`1.125rem`) | Section and modal titles |
| `--ee-fs-xl` | 22px (`1.375rem`) | Page titles, mid-size numbers (Tailwind `text-xl`) |
| `--ee-fs-2xl` | 28px (`1.75rem`) | KPI numbers, sign-in heading (Tailwind `text-2xl`) |
| `--ee-fs-display` | 40px (`2.5rem`) | Decorative display (the Identity Wall quote mark) |

- **700:** headline and KPI numbers, the greeting, sign-in headings, the PIN digits, and the `EEMTS` wordmarks (`.eemts-brand-name`, `.eemts-auth-brand-text`). Nothing is heavier than 700.
- **600:** card, section, modal and page titles, active tabs, buttons, pills, badges, eyebrows, initials and step numbers.
- **500:** secondary labels, table headers.
- **400:** body copy and stories.
- **Letter-spacing:** three tokens only. `--ee-tracking-tight` (−0.02em) for titles and numbers at 22px and up and the wordmarks; `--ee-tracking-snug` (−0.01em) for 16–18px titles; `--ee-tracking-caps` (+0.06em) for uppercase labels and eyebrows. Everything else uses the font's own spacing. Only the PIN digits keep a wider, functional spacing.
- **Line breaks:** titles use `text-wrap: balance` and body text `text-wrap: pretty` (`frontend/src/styles.css`), so no title ends on a single short word and no paragraph ends on a lone word.
- **No italics:** Open Sans italic is not loaded, so never set `font-style: italic` or `tw-italic` (the browser would slant the upright letters).
- **Card title:** `--ee-fs-base`, 600, `--ee-tracking-snug`.
- **Numbers** use tabular figures (`font-variant-numeric: tabular-nums`).

## 4. Shape, elevation and motion

| Token | Value | Use |
|---|---|---|
| `rounded-eemts-card` | `16px` (`--ee-card-radius`) | Cards (`.eemts-card`). Modals use `20px`. |
| `rounded-eemts-pill` | `12px` (`--ee-pill-radius`) | Badges, pills, chips, inputs, buttons, search boxes. |
| `rounded-eemts-group` | `14px` | Segmented groups (`.eemts-seg-pills`, `.eemts-sort-group`, `.eemts-gauge-tabs`). |
| `rounded-eemts-seg` | `8px` | Buttons inside a segmented group. |
| `rounded-eemts-circle` | `50%` | Circular icon buttons and indicator dots only. |
| `h-eemts-control` | `38px` | Inputs, selects, search wrappers. |
| `shadow-eemts-card` | `0 6px 20px rgba(16, 24, 40, 0.035)` | Card at rest. |
| `shadow-eemts-card-hover` | `0 10px 26px rgba(0, 53, 149, 0.06)` | Card hover (border becomes `#c5d6ee`). |
| `shadow-eemts-soft` | `0 2px 12px rgba(16, 24, 40, 0.045)` | Borderless event cards and list rows. |
| `ease-eemts-spring` | `cubic-bezier(0.22, 1, 0.36, 1)` | Press and hover transitions. |
| `ease-eemts-standard` | `cubic-bezier(0.2, 0, 0, 1)` | Standard transitions. |

Pressed buttons scale to `0.975`, with no motion under `prefers-reduced-motion`.

**Never use** these values:

- a `999px` radius (stadium pills);
- `3px` accent stripes on cards or rows;
- a blue focus border or outline. Focus keeps the neutral border (`outline: none`); keyboard focus on fields shows a neutral 2px `--ee-muted` ring (`box-shadow: 0 0 0 2px var(--ee-muted)`), never blue (6.9.6, WCAG 1.4.11).

## 5. Buttons

| Class | Background | Border | Text | Hover |
|---|---|---|---|---|
| `eemts-btn-primary` (and `.btn-primary`) | `#003595` | `1px #00246b` | `#ffffff` | `#002770` → `#002b7a` gradient, border `#001f5c` |
| `eemts-btn-outline` (and `.btn-outline-secondary`, `.btn-light`) | `#ffffff` → `#f3f5f7` gradient | `1px #c7c8ca` | `#231f20` | `#ffffff` → `#ebf0f9`, border and text `#003595` |
| `eemts-btn-light-blue` | `#356f91` | `1px #356f91` | `#ffffff` | `#2a5a77` |
| `eemts-btn-green` (and `.btn-success`) | `#34635c` | `1px #34635c` | `#ffffff` | `#81a7a1` → `#34635c` gradient |
| `.btn-danger` | `#c22026` | `1px #c22026` | `#ffffff` | deeper shadow |
| `eemts-pill-action-btn` | `#ffffff` → `#f3f5f7` gradient | `1px #c7c8ca` | `#231f20`, `0.84rem` 600 | radius `12px`, padding `10px 16px` |

Every button also has an inset top highlight, `inset 0 1px 0 rgba(255, 255, 255, 0.28)`, plus a small tinted drop shadow in its own colour.

## 6. Logo and header

- **Topbar** (`#eemts-top-navbar`, sticky): the logo sits on the left in `.eemts-brand-link`.
  - If the `eemts_brand_logo_color` option is set, the logo is that image (`.eemts-topbar-custom-logo`, height `36px`, max width `165px`, `object-fit: contain`).
  - Otherwise it is the inline **EEI World Fish** SVG mark, drawn in `#003595` with a white fish, at 32×32. It sits in `.eemts-brand-mark`: a 40×40 tile with a white background, a `1px #e4e8ec` border and a 12px radius; dark mode uses `#18233c` with a `#2a3b5e` border. From `xl` up, the `EEMTS` wordmark (`.eemts-brand-name`) follows it.
- **Sign-in card:** the same option logo (`.eemts-auth-custom-logo`, max `52px` × `220px`), or the World Fish mark at 42×42 with the `EEMTS` wordmark (`.eemts-auth-logo-lockup`).
- **White logo:** the `eemts_brand_logo_white` option holds a white version for dark surfaces.
- **Favicon default:** an EEI Blue disc (`#003595`) with a white ring and fish.
- **Text options:** the portal title defaults to "EE Ministry Tracking System" (`eemts_brand_portal_title`) and the organisation to "Evangelism Explosion International" (`eemts_brand_org_name`).
- **Program brand colours:** each program's `data_collection_config` sets `brand_primary` (default `#003595`) and `brand_accent` (default `#d3b337`). The active program's primary becomes `--ee-active-accent`.
- **Scope emblems** (governance hub hero, `governance-hub.js` / `RestocksScreen`): fixed illustrations, drawn the same in both themes.
  - Continent: a `#ebf0f9` tile with a `#cfe0f5` border and `#d6e2f5` grid lines; the landmass is a `#003595` → `#34635c` gradient with a white outline.
  - Region: a `#eef5f4` tile with a `#cde3df` border, a dashed `#81a7a1` route, `#003595` links and pins in `#003595`, `#34635c` and `#d3b337`.
  - Global: an ocean gradient `#3b82f6` → `#003595` → `#001f5c`, land in `#52b788` and `#74c69d`, a `#93c5fd` rim and white gloss lines.
  These colours belong to the emblems only; never use them for UI surfaces, text or controls.
