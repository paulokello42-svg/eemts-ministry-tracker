# Welcome Screen Spec (EEMTS 6.9.4 — Synced with R1–R3 Enhancements)

**Status:** approved by the product owner on 2026-12-14 (revised 2026-12-14 after video reference review; synced with live implementation and Audit 1 & 2 R1–R3 production upgrades). Build exactly this. Anything this spec does not cover, or any change to a decision below, needs the product owner's approval first. Do not improvise.

**Read first:** `GEMINI.md`, `eemts-ministry-tracker/CLAUDE.md` (sections 3, 4, 8, 9) and `BRAND_TOKENS.md`.
Where this spec and those files disagree, stop and ask.

---

## 1. Summary

A full-screen animated welcome screen appears before the sign-in form every time someone signs in. Its button
reads **Get Started** on a device that has never signed in, and **Sign In** on a device that has. Pressing it
moves to the sign-in step the portal would have shown anyway (email, or PIN for a remembered account).

## 2. Locked decisions

| # | Decision |
|---|---|
| D1 | The welcome shows **every time** the person signs in, including after signing out and after a session timeout. There is no "seen" flag, no once-per-device rule and no way to switch it off. |
| D2 | There is **no** "About EEMTS" link, replay link or menu entry anywhere. |
| D3 | Button label: **Get Started** for a first-time device, **Sign In** for a returning device (definition in section 5). |
| D4 | Light-first clean upper white canvas (`#ffffff`) rising from an EEI brand blue bottom-up gradient wash (`#f3f7fd` → `#ebf0f9` → `#d6e2f5` with `#b7cbed` bottom-center bloom; `--ee-welcome-bg`) and borderless dark-mode counterpart (`#0b1120` upper canvas rising from `#0f1a33` → `#142447` → `#1a2f5c` with `#254482` bloom) with Video 2's drop → spring-rise → fan-open 3-bar motion deck (section 6). |
| D5 | No on/off setting in WP Admin. PHP changes are strictly limited to static i18n dictionary entries in `includes/I18n/Translator.php` so all welcome and language-picker copy translates across all 9 supported locales. |
| D6 | No new npm dependency. No animation library (no framer-motion, GSAP, Lottie or similar). CSS animations, plus the View Transitions API where the browser has it. |
| D7 | The text is exactly the copy in section 4. |

## 3. When the welcome shows

It shows when `#eemts-auth-screen` starts a sign-in, that is, when `AuthGate` would otherwise open on the
`email` or `pin` step. That includes the first visit, every visit while signed out, after sign-out, and after a
session timeout.

It never shows in these cases:

| Case | How to detect it | What shows instead |
|---|---|---|
| Already signed in | `html.eemts-session-active`, or `/bootstrap` answers authenticated | The workspace, as today. If `/bootstrap` reports authenticated while the welcome is open, leave the welcome the same way a successful sign-in does today. |
| First-setup email link | `?eemts_first_setup=` | The current flow |
| PIN-reset email link | `?eemts_pin_reset=` | `setup-pin`, as today |
| National Director setup or "pending" | Step `nd-wizard` or `ifw-pending` from `/bootstrap` | That step. Those server answers override the welcome even while it is open. |
| Moving between sign-in steps | For example "use another account" from PIN back to email | No welcome. It shows once per sign-in, at the start only. |

The `/bootstrap` session check keeps running in the background while the welcome plays. The welcome must never
delay or block it.

## 4. Copy (exact text)

| Element | Text | Markup |
|---|---|---|
| Eyebrow | *(omitted)* | Not rendered (no `.eemts-welcome-eyebrow`) |
| Headline line 1 | `Evangelism Explosion` | inside one `<h1>`, `.eemts-welcome-line-1` |
| Headline line 2 | `Ministry Tracking System` | same `<h1>` after `<br />`, `.eemts-welcome-line-2` |
| Body | `Manage your ministry activities, track progress, and receive coaching on how to gather, build, and share EE stories.` | `<p>` |
| Button (first time) | `Get Started` | `<button type="button">` + arrow icon |
| Button (returning) | `Sign In` | same button |
| Language picker | `Select Language`, `Language`, `Active` | Shared `AuthLanguagePicker` (`tr(...)` + `requestTranslations(...)`) |
| 3-Bar preview deck | `Active`, `Events`, `Training Events`, `Workshops & implementations`, `Live`, `4 Tiers`, `Analytics`, `National to global impact`, `EE Story Coaching` | Wrapped in `tr(...)` across all 9 locales (with `dir="auto"` on numeric sub-labels for RTL bidi safety) |

* Every string goes through `tr()` from `frontend/src/i18n.ts`, each as one whole string, and `WelcomeScreen` requests missing/custom translations via `requestTranslations(...)` keyed on `locale`. Never split a sentence into translated fragments.
* `AuthLanguagePicker` and `runtime/i18n.ts` pre-seed all 9 canonical locales (`DEFAULT_LOGIN_LOCALES` / `DEFAULT_LOCALES`) before `/bootstrap` settles so early/offline menu opens and returning RTL sessions render in the active locale immediately without flashing English.
* No underline on `EE stories` — render the body copy cleanly without decorative underlines.
* Zero AI-generated default/placeholder copy or fake preview cards anywhere on the welcome screen or in EEMTS.
  Only user-defined / authorized copy and official brand assets are rendered.
* The punctuation is final. Do not add an exclamation mark or emoji, or change the wording.

## 5. Button logic

```ts
// frontend/src/auth/welcome.ts
export const SIGNED_IN_BEFORE_KEY = 'eemts_signed_in_before';

export function isReturningDevice(): boolean {
	try {
		if (localStorage.getItem(SIGNED_IN_BEFORE_KEY) === '1') return true;
		const saved = JSON.parse(localStorage.getItem('eemts_account_configured') || 'null');
		return Boolean(saved && saved.email);
	} catch {
		return false;
	}
}
```

* **Returning device** = this browser has signed in successfully before. The portal cannot know who the person is
  before they type an email, so this is per device and browser, not per person. That is expected.
* Set `localStorage.eemts_signed_in_before = '1'` on **every** successful authentication, whatever the method
  (PIN, passkey, Google, 2FA, first setup). Do it in one place: a listener for `LEGACY_EVENTS.contextReady`
  (`eemts:context-ready`), which fires after an authenticated boot. Do not scatter it across the sign-in handlers.
* Sign-out, session timeout and "use another account" must **not** clear `eemts_signed_in_before`.
* Pressing the button leads to the step `AuthGate` would have chosen without the welcome: `pin` for a remembered
  account, `email` otherwise. The label never changes which step comes next.
* The sign-out notice (`sessionStorage.eemts_signout_notice`) must still appear on the sign-in step after the
  button is pressed. Do not show it on the welcome screen, and do not lose it.

## 6. Look

* **Default Theme:** Light Mode by default (`#ffffff` upper canvas with EEI brand blue bottom-up wash `--ee-welcome-bg`), switching to Dark Mode (`#0b1120` upper canvas with borderless `#0f1a33`–`#1a2f5c` dark EE blue wash) only when the user's OS/browser prefers dark (`prefers-color-scheme: dark`) or the user manually selects Dark Mode in Profile Preferences. **No grey borders in dark mode** anywhere in EEMTS — borders are light-mode only.
* **Canvas & Atmosphere:** EEI brand blue bottom-up gradient wash (`--ee-welcome-wash-top` → `--ee-welcome-wash-mid` → `--ee-welcome-wash-low` → `--ee-welcome-wash-bottom` + bottom-center `--ee-welcome-wash-glow` radial bloom via `--ee-welcome-bg`) inspired by `welcome screen 02`'s bottom-up composition and conformed strictly to `BRAND_TOKENS.md`, painted identically on pre-mount `#eemts-auth-screen` and `.eemts-welcome`, with zero upper blue/gold auras, zero galaxy rings, zero floating spheres, and zero people photos.
* **Top Bar (`max-width: 680px`):**
  * Inline-start: **Strictly ONE official EE logo** (`40px` desktop, `38px` at `max-height: 700px`, `36px` in compact landscape phones; `src` in light mode, `data-dark-src` in dark mode, with `view-transition-name: eemts-auth-logo`, falling back to inline World Fish SVG on `onError`).
  * Inline-end: Shared language picker (`.eemts-welcome-lang-btn`, `>= 48px` hit target, softened light-mode chrome with hover border/background transition, borderless in dark mode, globe icon + 2-letter locale badge `.eemts-welcome-lang-code` in `--ee-fs-xs` weight `600` `--ee-tracking-caps`; mobile RTL/LTR menu renders full-width sheet respecting `env(safe-area-inset-top)`, `body.admin-bar`, logical `transform-origin`, and `useMenu` dynamic `MutationObserver` + fixed clamping).
* **Upper Stage — Video 2 3-Bar Deck (`aria-hidden="true"`, translated via `tr(...)`):**
  * Centered portrait-proportioned deck (`max-width: 440px`) matching Video 2's exact silhouette:
    1. Subtle muted ghost card (`.eemts-welcome-peek`) peeking cleanly behind Bar 1 (`opacity: 0.72 -> 0.42` resting card-stack edge in `--ee-surface` / `--ee-border`, borderless `#131c31` dark).
    2. **Bar 1 (full-width 3-column bar, `16px` radius):** Col 1 **`Active`** *(sub: `Events`)* in EE Blue |
       Col 2 **`Training Events`** *(sub: `Workshops & implementations`)* | Col 3 circular (`42px`) EE Blue
       medallion with an animated Calendar + drawing Checkmark inline SVG.
    3. **Bar 2 (full-width 3-column bar, `16px` radius):** Col 1 **`Live`** *(sub: `4 Tiers`, `dir="auto"`)* in EE Green |
       Col 2 **`Analytics`** *(sub: `National to global impact`)* | Col 3 circular (`42px`) EE Green medallion
       with an animated rising Bar Chart inline SVG.
    4. **Bar 3 (compact centered EE Gold accent bar, `12px` radius):** Animated Story Book / Sparkle SVG +
       **`EE Story Coaching`** on `#fbf6e2` (`#ebd98e` border light / `#2b2614` borderless dark) with RTL-aware glint sweep.
* **Layout (balanced vertical stack on tall desktop, 2-column landscape-phone fit, `admin-bar` aware):**
  * Centered frame (`max-width: 580px`), vertically centered stack (`justify-content: center; gap: clamp(24px, 4.5dvh, 48px)`), padding respects `env(safe-area-inset-*)`, and `body.admin-bar` offsets (`32px` desktop, `46px` `<= 782px`);
  * Upper stage: 3-bar animated deck;
  * Lower editorial block: **start-aligned** (`text-align: start`; left in LTR, right in RTL) copy directly
    below the deck with the start-aligned official EEMTS primary button.
  * Compact landscape phones (`@media (max-height: 500px) and (min-width: 520px)`): 2-column grid (3-bar deck left, headline + body + CTA right) ordered after base rules alongside `@media (max-height: 700px)`.
* **Typography (Open Sans, smooth & clean):**
  * Anti-aliased (`-webkit-font-smoothing: antialiased; -moz-osx-font-smoothing: grayscale; text-rendering: optimizeLegibility`).
  * Headline (`container-type: inline-size` on `.eemts-welcome-editorial`): **weight `400`**, line height `1.18`, letter spacing `var(--ee-tracking-tight)`, `--ee-text`. Line 1 (`Evangelism Explosion`) uses `clamp(15px, 6.3cqw, 35px)` (`line-height: 1.15`) and Line 2 (`Ministry Tracking System`) uses `clamp(12.5px, 5.2cqw, 31px)` (`line-height: 1.2`), with longer-locale rules (`es`, `pt`, `sw`, `fr`, `fr-AF`) + `@container (min-width: 440px)` keeping Line 1 ~2–4px larger on desktop while staying on **two separate single-line rows** (`white-space: nowrap`) with zero clipping down to 320px / 200% zoom.
  * Body: `clamp(14px, 2vw, 16.5px)`, weight `400`, line height `1.56`, `color: var(--ee-muted-text)` at resting `opacity: 1` (never `0.78`), `text-wrap: pretty`. **No underline** on `EE stories`.
  * Deck & CTA tokens: `--ee-fs-xs`, `--ee-fs-sm`, `--ee-fs-md`, `--ee-fs-base`, `--ee-tracking-snug`, `--ee-tracking-caps`.
* **Button (official EEMTS primary button, `BRAND_TOKENS.md §5` — preserved verbatim):**
  * single accessible `<button type="button" className="eemts-btn-primary eemts-welcome-cta">`: `#003595`
    background, `1px solid #00246b` border (borderless in dark mode), `#ffffff` `--ee-fs-base` weight `600` `--ee-tracking-snug` label + arrow icon,
    `12px` brand radius, top inset highlight + tinted EE Blue shadow, `#002770` → `#002b7a` hover gradient (`#001f5c` border light / borderless dark),
    `scale(0.975)` active press, at least `48px` tall;
  * full width (`width: 100%`) on phones (`< 768px`), compact start-aligned (`width: auto; min-width: 240px`) from `768px`;
  * native `:focus-visible` outline (`2px solid var(--ee-text)` light / `#f1f5f9` dark, `outline-offset: 3px`) with `:focus:not(:focus-visible)` suppression.
* **RTL:** logical properties throughout; arrow icon flips in RTL.
* **Brand rule:** colours only from `BRAND_TOKENS.md`. No Tailwind default palette, no `999px` stadium pills,
  no `3px` accent stripes, no grey borders in dark mode, and no hex outside `BRAND_TOKENS.md`.

## 7. Motion

Spring-decelerated easing (`cubic-bezier(0.22, 1, 0.36, 1)`) for single moves. The deck's keyframes set their own
`animation-timing-function` so its speed never jumps: one continuous entry + drop `(.45,0,.55,1)` → a rise that
starts from rest and overshoots `(.4,0,.2,1)` → soft settle `(.45,0,.55,1)`. (An ease-out rebound straight after an
ease-in-out drop was measured to dead-stop at the bottom and then jerk upward, so it is not used.) Animate only `opacity`, `transform`, `clip-path`,
and SVG `stroke-dashoffset`. Never animate `width`, `height`, `top`, `left`, `margin` or `filter`.

| Start | Duration | Element | Motion |
|---|---|---|---|
| 0 ms | 1800 ms | 3-bar deck (`Training Events`, `Analytics`, `EE Story Coaching`) | Enters from the top and drops in one continuous move toward the lower stage, rises back into the upper stage with a slight overshoot, then settles softly (`--eemts-welcome-drop: clamp(72px, 12vh, 124px)`). |
| 920 ms | 560 ms | Ghost peek card | Settles from `0.72` to `0.42` opacity behind Bar 1 as Bar 2 fans open, leaving a whisper-soft card-stack edge at rest. |
| 1050 ms | 700 ms | Bar 2 (`Analytics`) | Fans open cleanly from behind Bar 1 (`translateY` + `scale` + `opacity` + `clip-path`). |
| 1360 ms | 620 ms | Bar 3 (`EE Story Coaching`) | Pops cleanly into center beneath Bar 2 as the deck settles. |
| 1300–1740 ms | 540–600 ms | Column 3 animated SVG icons | Calendar checkmark draws (`1300 ms` / `600 ms`), chart bars rise from baseline (`1420 / 1540 / 1660 ms` / `540 ms`; `transform-box: fill-box`, origin `50% 100%`), story spark pulses from center (`1740 ms` / `580 ms`). |
| 1680 ms | 640 ms | Headline line 1 (`Evangelism Explosion`) | Smooth masked single-line upward rise (`translateY 108%→0`). |
| 1840 ms | 640 ms | Headline line 2 (`Ministry Tracking System`) | Same masked single-line upward rise, `160 ms` after line 1. |
| 2040 ms | 600 ms | Body copy | Smooth upward glide (`translateY 18px→0`, `opacity 0→1`). |
| 2240 ms | 620 ms | Bottom CTA wrap (`eemts-welcome-cta-wrap`) | Smooth upward glide (`translateY 18px→0`, `opacity 0→1`). |
| 1900 ms | 1080 ms | Bar 3 glint sweep | One soft directional light sweep across Bar 3 (`eemtsWelcomeGlint` LTR / `eemtsWelcomeGlintRtl` RTL), **once**. |
| 2860 ms | (instant) | CTA settle & guarded focus | `CTA_APPEAR_MS`: CTA becomes tabbable and receives `focus({ preventScroll: true })` unless `skipped`, `exiting`, `document.visibilityState === 'hidden'`, or user focused elsewhere. |
| 2980 ms | 960 ms | CTA arrow nudge | Gentle single arrow nudge (`eemtsWelcomeArrowNudge` LTR / `eemtsWelcomeArrowNudgeRtl` RTL). |

* **Skip:** a non-touch pointer down anywhere on the welcome (except the language picker or CTA), a touch tap (`< 10px` movement on `pointerup`, ignoring touch-drag/scroll), or a non-modifier, non-shortcut key press during the entrance jumps every element to its resting state at once (`skipped = true`). A press on the button itself (pointer, Enter or Space) does **not** skip: it exits straight from the current frame.
* **No invisible tab stop before reveal (superseding original keyboard-reachable-at-0ms draft):** while `.eemts-welcome-cta-wrap` is `opacity: 0` during the entrance (`!ctaRevealed && !skipped && !reducedMotion`), the CTA carries `tabIndex={-1}` so `Tab` does not land on an invisible control; pressing any non-modifier key (including `Tab`) immediately sets `skipped = true` and removes `tabIndex={-1}` on the same render.
* **Exit (after the button is pressed), 400 ms:**
  * The welcome content moves `translateY 0→-24px` and `opacity 1→0`.
  * The sign-in card comes in with `translateY 24px→0` and `opacity 0→1`.
  * The single EE logo travels into the card through `document.startViewTransition` with a shared
    `view-transition-name: eemts-auth-logo` set on the logo mark itself (`.eemts-welcome-logo-img` →
    `.eemts-auth-custom-logo` / `.eemts-ee-svg-globe`), never on the full-width brand row or lockup wrapper, and drawn with
    `object-fit: contain` so it never stretches mid-flight.
  * With View Transitions, only `::view-transition-new(eemts-auth-card)` animates the card; the card itself gets
    no CSS entrance (`is-from-welcome`), so it is never animated twice.
  * Without View Transitions support, the welcome fades out and the card gets the CSS entrance
    (`is-from-welcome is-css-entrance`) with the same `400 ms` timings.
  * After the exit (cancelled if `eemts:context-ready` fires first), move focus (`{ preventScroll: true }`) to the email field, or to the PIN field for a remembered account.
* **Reduced motion** (`prefers-reduced-motion: reduce`): no drop/rise, no icon animation, no drift, no shine,
  no view transition. Content appears with one `150 ms` opacity fade (`.eemts-welcome-peek` stays at `0.42`). The exit is a `150 ms` cross-fade.

## 8. Accessibility

* The welcome is a `<section>` with `aria-labelledby` pointing to the `<h1>`. All text is real DOM text, present
  from the first render. Never draw text in canvas or SVG.
* Do not use `aria-live` or `role="dialog"`, and do not trap focus.
* Once the button appears at `2860 ms` (`CTA_APPEAR_MS`, or `0 ms` under reduced motion), move focus to it with
  `preventScroll: true`, unless `skipped`, `exiting`, `document.visibilityState === 'hidden'`, or the user has already focused something else.
* Keyboard focus shows native `:focus-visible` outlines (`2px` `--ee-text` light / `#f1f5f9` dark, `outline-offset: 3px`); language menu items expose roving `tabIndex` via `menu.itemProps('menuitemradio')`.
* Contrast: white on `#003595` is about 11:1, and `--ee-muted-text` body copy at `opacity: 1` maintains >= 4.5:1 contrast.
* The layout works at 200% text size and at 320 px wide (via `container-type: inline-size` + `cqw` scaling) as well as landscape phones (`max-height: 500px`), with no horizontal scrolling.
* Hit targets are at least 48 px.

## 9. Files

| File | Change |
|---|---|
| `BRAND_TOKENS.md`, `tailwind.config.js` | Register `Welcome Screen EEI Brand Blue Wash` tokens (`--ee-welcome-wash-*`, `--ee-welcome-bg`, `eemts-welcome-wash-*`, `tw-bg-eemts-welcome-wash`) |
| `frontend/src/auth/welcome.ts` (new) | `SIGNED_IN_BEFORE_KEY`, `isReturningDevice()`, `shouldShowWelcome(initialStep, params)` (pure, so it can be tested) |
| `frontend/src/auth/WelcomeScreen.tsx` (new) | The component. Props: `returning: boolean`, `logoUrl: string`, `onContinue(): void`. Renders the language picker through the same code `AuthGate` uses; do not duplicate the locale logic, and omits obsolete upper `.eemts-welcome-bg` / `.eemts-welcome-aura-*` wrappers. |
| `frontend/src/auth/AuthGate.tsx` | Add `'welcome'` to `AuthStep`. Choose it at start when `shouldShowWelcome()` is true, and remember the step it replaced. `onContinue` moves to that step, using the view transition where supported. Server-driven steps (section 3) override `'welcome'`. Keep the existing `email` / `pin` / `loading` logic unchanged. |
| `frontend/src/auth/mountAuthGate.tsx` or `frontend/src/main.tsx` | One `eemts:context-ready` listener that sets `eemts_signed_in_before = '1'` (section 5) |
| `frontend/src/styles.css` | All CSS under `.eemts-portal-body .eemts-welcome`, unlayered, with keyframes prefixed `eemtsWelcome`. Paint `var(--ee-welcome-bg, ...)` identically on pre-mount `#eemts-auth-screen` (while empty) and `.eemts-welcome`, with obsolete upper `.eemts-welcome-aura*` and `.eemts-welcome-deck-stage::before` removed. |
| `frontend/tests/welcome.test.tsx` (new) | See section 11 (including `--ee-welcome-bg` / `--ee-welcome-wash-*` token parity, pre-mount `#eemts-auth-screen` and `.eemts-welcome` wash assertions, and borderless dark-mode checks) |
| `eemts-ministry-tracker/includes/I18n/Translator.php` | Static translation dictionary entries for welcome and language-picker copy across all 9 supported locales |
| `frontend/src/i18n/tier1-chrome.ts`, `frontend/src/runtime/i18n.ts` | Tier-1 chrome translations (`BODY_COPY`, `'Select Language'`) and pre-bootstrap `DEFAULT_LOCALES` seeding |
| `frontend/src/components/useMenu.ts` | Dynamic `MutationObserver` re-clamp and fixed-position clamping for mobile language sheets |
| `eemts-ministry-tracker/assets/css/eemts-portal.css` (+ `.min.css`) | Declare `--ee-welcome-wash-*` and `--ee-welcome-bg` on `:root` and `html[data-eemts-theme="dark"]`, mobile RTL/LTR `.eemts-lang-menu` sheet fixes, dark mode `.eemts-notif-item` active/hover overrides, and brand tokens on `.eemts-ee-svg-globe` / `.eemts-auth-brand-text` |
| Version and changelog | 6.9.4 in the plugin header, `EEMTS_VERSION`, `Installer::DB_VERSION`, `README.txt` Stable tag, the `runtime/state.ts` module version, and a CHANGELOG section |

Do **not** touch `portal-shell.php`, `ReactScreens.php`, `PwaHandler.php`, `bin/build-plugin-zip.php` or `vite.config.ts`. Do not add a new Vite chunk. The welcome ships inside the existing `auth-gate` chunk, so the packaged ZIP stays at **284 files**.

## 10. Budgets

* The welcome adds at most **6 KB gzip** of JS and CSS together (expanded from 4 KB on 2026-12-14 with product
  owner approval to accommodate the choreographed radial splash and decorative ministry preview stage). Measure
  the `auth-gate` chunk and `eemts-react.min.css` before and after, and report both numbers in the commit message.
* Do not add an image or font request. The logo is inline SVG or the image that is already configured.
* Holds 60 fps on a mid-range Android phone (to check on staging).

## 11. Required tests (Vitest)

`frontend/tests/welcome.test.tsx` must cover:

1. A signed-out first visit shows the welcome with **Get Started**.
2. With `eemts_signed_in_before = '1'`, the button reads **Sign In**.
3. With `eemts_account_configured` holding an email, the button reads **Sign In**.
4. `html.eemts-session-active` means no welcome.
5. `?eemts_first_setup=` and `?eemts_pin_reset=` mean no welcome.
6. `/bootstrap` returning `nd-wizard` or `ifw-pending` replaces the welcome.
7. Pressing the button on a first-time device leads to the `email` step with the email field focused.
8. Pressing the button on a remembered-PIN device leads to the `pin` step with the PIN field focused.
9. The welcome shows again after sign-out (remount with no session) and again after a session timeout.
10. Going from PIN back to email ("use another account") does not show the welcome.
11. `eemts:context-ready` sets `eemts_signed_in_before`, and a sign-out leaves it in place.
12. The sign-out notice appears on the sign-in step after the button is pressed.
13. Under reduced motion (`matchMedia` stub), the welcome gets its reduced-motion class.
14. Enter on the focused button continues, and a key press during the entrance skips to the end state.
15. The text matches section 4 exactly, the `<h1>` holds both headline lines, and there is no "About" link.

Existing guards must stay green: `brand.test.ts`, `bootstrap-free.test.ts`, `recovery.test.tsx` (the welcome
sits inside the auth error boundary), and `contract.test.ts`.

## 12. Definition of done

* [ ] `npm run check` passes, and ``grep -c 'build:`production`' eemts-ministry-tracker/assets/react/eemts-react.min.js`` prints `1`
* [ ] `vendor/bin/phpunit` passes
* [ ] `composer build:zip` builds `dist/eemts-ministry-tracker-v6.9.4.zip` with 284 files, using the default
      wrapped layout. Never use `--flat` for a release.
* [ ] The rebuilt `eemts-ministry-tracker/assets/react/` is committed (`git add -A` on that folder for the hashed chunks)
* [ ] Every item in sections 2 to 11 is met. Report any deviation in the commit message and to the product owner;
      never ship it silently.
* [ ] One commit, with the bundle-size numbers from section 10 and the test count in its message
* [ ] Do not push or deploy until the product owner says so
* [ ] Staging QA still to do (not possible in the dev environment): a phone, a desktop, dark mode, reduced motion,
      one RTL language, first-time vs returning device, sign-out and session timeout
