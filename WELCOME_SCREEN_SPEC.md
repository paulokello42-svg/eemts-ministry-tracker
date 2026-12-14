# Welcome Screen Spec (EEMTS 6.9.4)

**Status:** approved by the product owner on 2026-12-14 (revised 2026-12-14 after video reference review). Build exactly this. Anything this spec does not
cover, or any change to a decision below, needs the product owner's approval first. Do not improvise.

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
| D4 | Opens with a brief (~650 ms) **EE Blue (`#003595` → `#002770`) radial logo reveal** that unveils a **clean light/dark-aware EEMTS surface** (`#f3f5f7` light / `#0b1120` dark) with a soft EE Blue ambient glow behind the hero preview stage (section 6). |
| D5 | No on/off setting in WP Admin, and no PHP change of any kind. |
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
| Eyebrow | `Welcome to` | `<p>` |
| Headline line 1 | `Evangelism Explosion` | inside one `<h1>`, with a line break between the two lines |
| Headline line 2 | `Ministry Tracking System` | same `<h1>` |
| Body | `This platform helps you manage and track your ministry activities, and coaches you to gather, build and share EE stories.` | `<p>` |
| Button (first time) | `Get Started` | `<button type="button">` + arrow icon |
| Button (returning) | `Sign In` | same button |

* Every string goes through `tr()` from `frontend/src/i18n.ts`, each as one whole string. Never split a
  sentence into translated fragments.
* The gold underline (section 6) is purely visual, drawn on a `<span>` around the words `EE stories` in English.
  If a translation does not contain those exact words, draw no underline. Never break the translated sentence to
  place it.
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

* **Opening reveal (radial splash):** starts on a full-bleed EE Blue (`#003595` → `#002770`) curtain with the
  EE World Fish emblem inside a crisp white circular disc; the disc radially expands to unveil the main canvas
  while the brand mark settles into the header. Skipped immediately on tap/key or under `prefers-reduced-motion`.
* **Canvas & ambient glow:** clean light/dark-aware EEMTS surface (`--ee-bg`: `#f3f5f7` light, `#0b1120` dark),
  with soft radial EE Blue and Gold ambient glows (`opacity` 6–12%) drifting gently on a 20 s loop behind the
  upper preview stage. Pause drift when the tab is hidden (`document.visibilityState`) and under reduced motion.
* **Layout (2-zone vertical split on mobile, balanced 2-column hero on desktop `>= 900px`):**
  * padding respects `env(safe-area-inset-*)`;
  * top bar: brand logo (`view-transition-name: eemts-auth-logo`) at top-inline-start and shared language picker
    (`>= 48px` hit target) at top-inline-end;
  * **Upper zone (~50–55% height on phones / inline-end column on desktop):** choreographed, decorative
    (`aria-hidden="true"`) EEMTS ministry UI preview stage — borderless soft-elevated preview cards (`16px`
    radius, `--ee-surface` light / `#131c31` dark, no colored accent stripes), a gold-tinted milestone pill
    (`12px` radius), and a symmetrical floating arc of 5 circular brand medallions anchored by the EE World Fish
    emblem;
  * **Lower zone (~45% height on phones / inline-start column on desktop):** **start-aligned** (`text-align: start`;
    left in LTR, right in RTL) editorial copy column (`max-width: 520px`) with the bottom-anchored CTA;
  * gaps: eyebrow to headline `8px`, headline to body `14px`, body to CTA `28px`.
* **Text & underline:**
  * Eyebrow: `clamp(13px, 2vw, 16px)`, weight 600, letter spacing `.04em`, `--ee-blue` (`#003595` light / `#5896ff` dark).
  * Headline: `clamp(28px, 6.2vw, 46px)`, weight 800, line height 1.12, `--ee-text` (`#231f20` light / `#f1f5f9` dark).
  * Body: `clamp(15px, 2.3vw, 18px)`, weight 400, line height 1.6, max width `36em`, `--ee-text` at high contrast
    (>= 4.5:1 in both light and dark mode).
  * Underline: `--ee-gold` (`#d3b337`), 3 px under `EE stories` (English only, section 4).
* **Button (official EEMTS primary button, `BRAND_TOKENS.md §5`):**
  * single accessible `<button type="button" className="eemts-btn-primary eemts-welcome-cta">` using the official
    EEMTS primary button styling: `#003595` background, `1px solid #00246b` border, `#ffffff` weight `700` label +
    arrow icon, `12px` brand button radius (`--ee-pill-radius`), `inset 0 1px 0 rgba(255, 255, 255, 0.28)` top
    highlight + tinted EE Blue drop shadow, `#002770` → `#002b7a` hover gradient with `#001f5c` border, at least
    `48px` tall;
  * full width on phones, auto width (`min-width: 240px`) from `768px`;
  * pressed state: `scale(0.975)`;
  * no blue focus ring (CLAUDE.md §3B): show focus with a `2px` high-contrast neutral outline (`var(--ee-text)`)
    offset `3px`, using `:focus-visible` only.
* **Logo:**
  * Uses the active theme logo (`src` in light mode, `data-dark-src` in dark mode) if configured on
    `.eemts-auth-custom-logo`; otherwise the built-in EE World Fish SVG lockup.
* **Type:** Open Sans only.
* **RTL:** use logical properties throughout (`text-align: start`, `padding-inline`, `inset-inline`, `margin-block`).
  The arrow icon flips in RTL.
* **Brand rule:** colours only from `BRAND_TOKENS.md`. No Tailwind default palette, no `999px` stadium pills,
  no `3px` accent stripes on cards, and no hex value outside `BRAND_TOKENS.md` (`frontend/tests/brand.test.ts` enforces this).

## 7. Motion

One easing everywhere: `cubic-bezier(.2,.8,.2,1)`. Animate only `opacity`, `transform` and `clip-path`. Never
animate `width`, `height`, `top`, `left`, `margin` or `filter`.

| Start | Duration | Element | Motion |
|---|---|---|---|
| 0 ms | n/a | Blue splash curtain | Already painted (`#003595` → `#002770`) with centered white emblem disc. No white flash. |
| 160 ms | 520 ms | Radial logo reveal | Centered disc radially expands (`scale` / `clip-path`) and curtain fades `1→0`, unveiling the EEMTS canvas. |
| 400 ms | 500 ms | Preview card 1 (Workshop) | Glides into upper stage (`translateY(-22px) scale(.94) → 0`, `opacity 0→1`). |
| 520 ms | 500 ms | Preview card 2 (Implementation) | Glides into upper stage (`translateY(-16px) scale(.94) → 0`, `opacity 0→1`). |
| 640 ms | 460 ms | Milestone pill | Pops softly into place (`translateY(12px) scale(.92) → 0`, `opacity 0→1`). |
| 720 ms | 520 ms | 5-emblem arc | Medallions fan out smoothly into their symmetrical arc (`translateY(20px) scale(.86) → 0`, staggered `45 ms`). |
| 820 ms | 400 ms | Eyebrow | Opacity `0→1`, `translateY 12px→0`. |
| 920 ms | 500 ms | Headline line 1 | Masked rise: inside `overflow:hidden` wrapper, `translateY 100%→0`. |
| 1040 ms | 500 ms | Headline line 2 | Same, `120 ms` after line 1. |
| 1200 ms | 400 ms | Body | Opacity `0→1`, `translateY 12px→0`. |
| 1380 ms | 500 ms | Gold underline | Scale X `0→1` from inline-start (only when drawn, section 4). |
| 1320 ms | 350 ms | Bottom CTA (`eemts-btn-primary`) | Opacity `0→1`, `translateY 16px→0`. |
| 2500 ms | 700 ms | Button shine | One soft light sweep across the CTA, **once**. It never loops. |

* **Skip:** a pointer down anywhere on the welcome (except the language picker) or any key during the entrance
  immediately dismisses the splash curtain and jumps every element to its end state at once. A press on the button
  itself both skips and activates it.
* **The button works from the start.** It is in the DOM and keyboard-reachable at 0 ms, even before it is visible.
  Enter or Space activates it at any time.
* **Exit (after the button is pressed), 450 ms:**
  * The welcome content moves `translateY 0→-24px` and `opacity 1→0`.
  * The sign-in card comes in with `translateY 24px→0` and `opacity 0→1`.
  * The logo appears to travel into the card through `document.startViewTransition` with a shared
    `view-transition-name: eemts-auth-logo`.
  * Without View Transitions support, cross-fade with the same timings.
  * After the exit, move focus to the email field, or to the PIN field for a remembered account.
* **Reduced motion** (`prefers-reduced-motion: reduce`): no splash curtain, no movement, no drift, no shine, no view
  transition. All content appears with one 150 ms opacity fade. The exit is a 150 ms cross-fade.

## 8. Accessibility

* The welcome is a `<section>` with `aria-labelledby` pointing to the `<h1>`. All text is real DOM text, present
  from the first render. Never draw text in canvas or SVG.
* Do not use `aria-live` or `role="dialog"`, and do not trap focus.
* Once the button appears at 1300 ms (or immediately under reduced motion), move focus to it with
  `preventScroll: true`, unless the user has already focused something else.
* Contrast: white on `#003595` is about 11:1, and the 80% eyebrow must stay at or above 4.5:1. Verify both.
* The layout works at 200% text size and at 320 px wide, with no horizontal scrolling.
* Hit targets are at least 48 px.

## 9. Files

| File | Change |
|---|---|
| `frontend/src/auth/welcome.ts` (new) | `SIGNED_IN_BEFORE_KEY`, `isReturningDevice()`, `shouldShowWelcome(initialStep, params)` (pure, so it can be tested) |
| `frontend/src/auth/WelcomeScreen.tsx` (new) | The component. Props: `returning: boolean`, `logoUrl: string`, `onContinue(): void`. Renders the language picker through the same code `AuthGate` uses; do not duplicate the locale logic. |
| `frontend/src/auth/AuthGate.tsx` | Add `'welcome'` to `AuthStep`. Choose it at start when `shouldShowWelcome()` is true, and remember the step it replaced. `onContinue` moves to that step, using the view transition where supported. Server-driven steps (section 3) override `'welcome'`. Keep the existing `email` / `pin` / `loading` logic unchanged. |
| `frontend/src/auth/mountAuthGate.tsx` or `frontend/src/main.tsx` | One `eemts:context-ready` listener that sets `eemts_signed_in_before = '1'` (section 5) |
| `frontend/src/styles.css` | All CSS under `.eemts-portal-body .eemts-welcome`, unlayered, with keyframes prefixed `eemtsWelcome`. Add one rule giving `#eemts-auth-screen` the welcome's background while it holds no content yet, so the screen never flashes white while the sign-in chunk loads. |
| `frontend/tests/welcome.test.tsx` (new) | See section 11 |
| Version and changelog | 6.9.4 in the plugin header, `EEMTS_VERSION`, `Installer::DB_VERSION`, `README.txt` Stable tag, the `runtime/state.ts` module version, and a CHANGELOG section |

Do **not** touch any PHP file, `portal-shell.php`, `ReactScreens.php`, `PwaHandler.php`,
`bin/build-plugin-zip.php` or `vite.config.ts`. Do not add a new Vite chunk. The welcome ships inside the
existing `auth-gate` chunk, so the ZIP stays at **63 files**.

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
* [ ] `composer build:zip` builds `dist/eemts-ministry-tracker-v6.9.4.zip` with 63 files, using the default
      wrapped layout. Never use `--flat` for a release.
* [ ] The rebuilt `eemts-ministry-tracker/assets/react/` is committed (`git add -A` on that folder for the hashed chunks)
* [ ] Every item in sections 2 to 11 is met. Report any deviation in the commit message and to the product owner;
      never ship it silently.
* [ ] One commit, with the bundle-size numbers from section 10 and the test count in its message
* [ ] Do not push or deploy until the product owner says so
* [ ] Staging QA still to do (not possible in the dev environment): a phone, a desktop, dark mode, reduced motion,
      one RTL language, first-time vs returning device, sign-out and session timeout
