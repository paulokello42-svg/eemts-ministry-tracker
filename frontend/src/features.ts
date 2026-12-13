/**
 * React features that are not tab panes. Each id is switched like a screen (EEMTS_CONFIG.react.screens,
 * the eemts_react_screens option and ?eemts_react=) and must match ReactScreens::FEATURES in PHP.
 *
 * - `forms`: the record forms (window.EEMTS_ReactForms), opened through EEMTS_Modals.
 */
export const FEATURE_IDS = ['forms'] as const;
export type FeatureId = (typeof FEATURE_IDS)[number];
