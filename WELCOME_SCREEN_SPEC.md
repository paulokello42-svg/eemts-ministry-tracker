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
| D4 | Clean light-first EEMTS surface (`#f3f5f7` / `#ffffff` light, `#0b1120` borderless dark when OS/user prefers dark) with Video 2's soft central pastel glow and drop → spring-rise → fan-open 3-bar motion deck (section 6). |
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

* **Default Theme:** Light Mode by default (`#f3f5f7` / `#ffffff`), switching to Dark Mode (`#0b1120`) only when
  the user's OS/browser prefers dark (`prefers-color-scheme: dark`) or the user manually selects Dark Mode in
  Profile Preferences. **No grey borders in dark mode** anywhere in EEMTS — borders are light-mode only.
* **Canvas & Atmosphere (Video 2):** Clean luminous light surface with a soft central radial pastel glow
  (`#ebf0f9` / `#fbf6e2` / `#eef5f4` light; subtle `#16223d` dark). No galaxy rings, no floating spheres, no
  people photos.
* **Top Bar:**
  * Inline-start: **Strictly ONE official EE logo** (`src` in light mode, `data-dark-src` in dark mode, with
    `view-transition-name: eemts-auth-logo`).
  * Inline-end: Shared language picker (`>= 48px` hit target, borderless in dark mode).
* **Upper Stage — Video 2 3-Bar Deck (`aria-hidden="true"`, `translate="no"`):**
  * Centered portrait-proportioned deck (`max-width: 440px`) matching Video 2's exact silhouette:
    1. Subtle muted ghost card peeking cleanly behind Bar 1 for tactile card-stack depth.
    2. **Bar 1 (full-width 3-column bar, `16px` radius):** Col 1 **`Active`** *(sub: `Events`)* in EE Blue |
       Col 2 **`Training Events`** *(sub: `Workshops & implementations`)* | Col 3 circular (`42px`) EE Blue
       medallion with an animated Calendar + drawing Checkmark inline SVG.
    3. **Bar 2 (full-width 3-column bar, `16px` radius):** Col 1 **`Live`** *(sub: `4 Tiers`)* in EE Green |
       Col 2 **`Analytics`** *(sub: `Global to local progress`)* | Col 3 circular (`42px`) EE Green medallion
       with an animated rising Bar Chart inline SVG.
    4. **Bar 3 (compact centered EE Gold accent bar, `12px` radius):** Animated Story Book / Sparkle SVG +
       **`Guided`** · **`EE Story Coaching`** on `--ee-gold-soft` (`#fbf6e2` light / `#2b2614` dark).
* **Layout (Video 2 balanced single-column portrait composition on mobile and desktop):**
  * Centered frame (`max-width: 580px`), vertically balanced, padding respects `env(safe-area-inset-*)`;
  * Upper stage: 3-bar animated deck;
  * Lower editorial block: **start-aligned** (`text-align: start`; left in LTR, right in RTL) copy directly
    below the deck with the bottom-anchored official EEMTS primary button.
* **Typography (Open Sans, smooth & clean — preserved verbatim):**
  * Anti-aliased (`-webkit-font-smoothing: antialiased; -moz-osx-font-smoothing: grayscale; text-rendering: optimizeLegibility`).
  * Eyebrow: `clamp(14px, 2vw, 16px)`, weight `500`, letter spacing `.02em`, `--ee-blue`.
  * Headline: `clamp(19px, 4.9vw, 40px)`, **weight `400`** (smooth, clean, editorial), line height `1.18`,
    letter spacing `-0.025em`, `--ee-text`. Both `Evangelism Explosion` and `Ministry Tracking System` sit on
    **two separate rows**, each forced to stay on **one single line** (`white-space: nowrap`).
  * Body: `clamp(15px, 2.2vw, 17px)`, weight `400`, line height `1.62`, `--ee-text` at high contrast. **No
    underline** on `EE stories`.
* **Button (official EEMTS primary button, `BRAND_TOKENS.md §5` — preserved verbatim):**
  * single accessible `<button type="button" className="eemts-btn-primary eemts-welcome-cta">`: `#003595`
    background, `1px solid #00246b` border (borderless in dark mode), `#ffffff` weight `600` label + arrow icon,
    `12px` brand radius, top inset highlight + tinted EE Blue shadow, `#002770` → `#002b7a` hover gradient,
    `scale(0.975)` active press, at least `48px` tall;
  * full width on phones, clean auto width (`min-width: 240px`) from `768px`;
  * no visible focus box on initial programmatic focus (keyboard `Tab` navigation only).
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
| 0 ms | 1650 ms | 3-bar deck (`Training Events`, `Analytics`, `EE Story Coaching`) | Enters from the top and drops in one continuous move toward the lower stage (0–825 ms, `00:03`–`00:04`), rises back into the upper stage with a slight overshoot (825–1390 ms, `00:05`), then settles softly (`00:06`). The drop distance is `clamp(88px, 15vh, 148px)` so short phones never clip. |
| 0 ms | (held) | Ghost peek card | Softly visible (opacity `.45`), tucked behind Bar 1, and drops with the deck. |
| 825 ms | 520–560 ms | Ghost peek card + Bar 2 (`Analytics`) | Fan open from behind Bar 1 as the deck rises (`translateY` + `scale` + `opacity`; peek `.45→.72`). |
| 1120 ms | 440 ms | Bar 3 (`EE Story Coaching`) | Pops cleanly into center beneath Bar 2 as the deck settles. |
| 1380 ms | 380–480 ms | Column 3 animated SVG icons | Calendar checkmark draws (1380 ms), chart bars rise straight up from the baseline (1440 / 1510 / 1580 ms; `transform-box: fill-box`, origin `50% 100%`), story spark pulses from its own centre (1560 ms). |
| 1400 ms | 420 ms | Eyebrow (`Welcome to`) | Tight Video-2 upward glide (`translateY 18px→0`, `opacity 0→1`). |
| 1470 ms | 480 ms | Headline line 1 (`Evangelism Explosion`) | Smooth masked single-line upward rise (`translateY 108%→0`). |
| 1540 ms | 480 ms | Headline line 2 (`Ministry Tracking System`) | Same, tight `70 ms` Video-2 stagger after line 1. |
| 1630 ms | 440 ms | Body copy | Smooth upward glide (`translateY 16px→0`, `opacity 0→1`). |
| 1710 ms | 420 ms | Bottom CTA (`eemts-btn-primary`) | Smooth upward glide (`translateY 18px→0`, `opacity 0→1`). It takes focus when it appears. |
| 2740 ms | 700 ms | Button shine | One soft light sweep across the CTA, **once**. It never loops. |

* **Skip:** a pointer down anywhere on the welcome (except the language picker) or any key during the entrance
  jumps every element to its resting state at once. A press on the button itself (pointer, Enter or Space) does
  **not** skip: it exits straight from the current frame, so there is no one-frame snap before the exit.
* **The button works from the start.** It is in the DOM and keyboard-reachable at 0 ms, even before it is visible.
  Enter or Space activates it at any time.
* **Exit (after the button is pressed), 450 ms:**
  * The welcome content moves `translateY 0→-24px` and `opacity 1→0`.
  * The sign-in card comes in with `translateY 24px→0` and `opacity 0→1`.
  * The single EE logo travels into the card through `document.startViewTransition` with a shared
    `view-transition-name: eemts-auth-logo` set on the logo image itself (`.eemts-welcome-logo-img` →
    `.eemts-auth-custom-logo` / `.eemts-auth-logo-lockup`), never on the full-width brand row, and drawn with
    `object-fit: contain` so it never stretches mid-flight.
  * With View Transitions, only `::view-transition-new(eemts-auth-card)` animates the card; the card itself gets
    no CSS entrance (`is-from-welcome`), so it is never animated twice.
  * Without View Transitions support, the welcome fades out and the card gets the CSS entrance
    (`is-from-welcome is-css-entrance`) with the same timings.
  * After the exit, move focus to the email field, or to the PIN field for a remembered account.
* **Reduced motion** (`prefers-reduced-motion: reduce`): no drop/rise, no icon animation, no drift, no shine,
  no view transition. All content appears with one 150 ms opacity fade. The exit is a 150 ms cross-fade.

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
