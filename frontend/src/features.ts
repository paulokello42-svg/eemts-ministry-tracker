/**
 * React features that are not tab panes. Like the screens they are always on (EEMTS_CONFIG.react.screens
 * lists them), and the ids must match ReactScreens::FEATURES in PHP.
 *
 * - `forms`: the record forms (window.EEMTS_ReactForms), opened through EEMTS_Modals.
 */
export const FEATURE_IDS = ['forms'] as const;
export type FeatureId = (typeof FEATURE_IDS)[number];
