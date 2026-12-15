/**
 * The portal's font stack for text drawn outside CSS (Chart.js canvases, inline SVG labels).
 * Keep it identical to --ee-font-sans in eemts-portal.css: Open Sans first, then system fonts,
 * so text never falls back to the browser default (usually Times) before the web font loads.
 */
export const FONT_STACK = "'Open Sans', system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif";
